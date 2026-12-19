# SignalOps Architecture

## 1. Layered Backend Design

SignalOps separates responsibilities cleanly across layers inside `backend/src/`:

1. **Routes (`routes/`)**: Declare HTTP paths, apply authentication/authorization middleware, rate limiters, and Zod validators.
2. **Controllers (`controllers/`)**: Extract validated parameters (`req.body`, `req.query`, `req.params`, `req.organizationId`, `req.user`), invoke services, and format uniform `{ success, message, data }` responses.
3. **Services (`services/`)**: Encapsulate all domain logic—authentication, deduplication, deterministic priority scoring, incident correlation, lifecycle transitions, escalation evaluation, notifications, audit logging, and dashboard aggregations.
4. **Models (`models/`)**: Define Mongoose schemas, field validation, references, and compound/partial unique indexes.
5. **Jobs (`jobs/`)**: Run background escalation evaluation on a configurable interval with overlap protection and graceful shutdown hooks.

## 2. Primary Business Workflow

```text
Monitoring Source (X-Service-Key)
  -> POST /api/v1/alerts/ingest
  -> Zod Payload Validation + Active Service & Org Verification
  -> Idempotency Check (IngestIdempotency unique index on org + service + sourceEventId)
  -> SHA-256 Fingerprint Deduplication (Alert partial unique index on open dedup window)
  -> AlertEvent Append (preserves every raw occurrence)
  -> Incident Correlation (atomic upsert on org + service + env + isCorrelating)
  -> Deterministic Priority Engine (P1-P4 + explanation)
  -> Responder Assignment (workload + service owner recommendations)
  -> Lifecycle Workflow: OPEN -> ACKNOWLEDGED -> IN_PROGRESS -> RESOLVED
  -> Escalation Scheduler (evaluates unacknowledged OPEN incidents)
  -> Internal Notifications & Immutable ActivityLog
  -> Dashboard Aggregations (MongoDB pipelines)
```

## 3. Concurrency & Atomicity Strategy

- **Idempotency**: `IngestIdempotency` enforces a unique index on `(organizationId, serviceId, sourceEventId)`. Concurrent retries with the same `sourceEventId` collide on insert (`E11000`), wait briefly for the winning request to complete, and return the original result without incrementing `occurrenceCount`.
- **Alert Deduplication**: `Alert` uses a unique partial index on `(organizationId, serviceId, fingerprint, isOpenForDedup)` where `isOpenForDedup: true`. Concurrent identical alerts execute atomic `findOneAndUpdate(..., { upsert: true })` with duplicate-key retry so exactly one Alert group is created and `occurrenceCount` increments safely.
- **Incident Correlation**: `Incident` uses a unique partial index on `(organizationId, serviceId, environment, isCorrelating)` where `isCorrelating: true`, paired with atomic `Counter` sequence increments (`INC-XXXX`).

## 4. Correlation Algorithm Limitations

- Correlation groups alerts sharing `(organizationId, serviceId, environment)` while an open incident's `correlationWindowExpiresAt` has not elapsed.
- Concurrent unrelated faults on the exact same service and environment within the correlation window are grouped into the active incident for that service/environment.
- Cross-service causal correlation (e.g., upstream database outage causing downstream API alerts) is intentionally deferred to a future service-dependency graph module.

## 5. Horizontal Scaling Considerations

The escalation scheduler (`backend/src/jobs/escalationScheduler.js`) prevents overlapping runs within one Node.js process via an `isRunning` flag, and `EscalationEvent` enforces a unique `(incidentId, level)` index in MongoDB. Before running multiple backend replicas in production, move escalation checks to a dedicated worker with a distributed lease lock (e.g., MongoDB TTL lease document or Redis/BullMQ queue) to avoid redundant policy scans across instances.
