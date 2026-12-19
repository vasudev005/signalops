# Database Design

SignalOps uses MongoDB with Mongoose schemas and strict tenant isolation (`organizationId` on every tenant-owned collection).

## Collections & Key Indexes

## Local Demo Dataset

Run `npm run seed:demo` from `backend/` with `MONGODB_URI` configured to populate the `acme-sre` demo organization. The repeatable seed includes seven Indian-name users across the `ADMIN`, `MANAGER`, and `ENGINEER` roles, four services, representative alert and incident records covering all lifecycle statuses, and an escalation policy. It uses the normal alert-ingestion and incident-transition services so demo activity appears in dashboards, audit logs, notifications, and service health.

Set `SEED_DEFAULT_PASSWORD` before running the command to choose the shared demo-account password. Without it, a strong random password is generated and printed for that run. Rerunning the seed refreshes demo account profile/password fields but does not reset incident states already changed through the UI. The script refuses to run with `NODE_ENV=production`.

### 1. `organizations`
- Fields: `name`, `slug` (unique), `status` (`ACTIVE` | `SUSPENDED`), `settings` (`deduplicationWindowMinutes`, `correlationWindowMinutes`, `defaultAckTimeoutMinutes`).
- Indexes: `{ slug: 1 }` (unique), `{ status: 1 }`.

### 2. `users`
- Fields: `organizationId`, `name`, `email` (unique), `passwordHash` (`select: false`), `role` (`ADMIN` | `MANAGER` | `ENGINEER`), `status` (`ACTIVE` | `INACTIVE`), `jobTitle`, `skills`, `tokenVersion`, `lastLoginAt`.
- Indexes: `{ email: 1 }` (unique), `{ organizationId: 1, role: 1, status: 1 }`, `{ organizationId: 1, status: 1 }`.

### 3. `revokedtokens`
- Fields: `jti` (unique), `userId`, `organizationId`, `expiresAt`.
- Indexes: `{ jti: 1 }` (unique), `{ expiresAt: 1 }` (TTL `expireAfterSeconds: 0`).

### 4. `counters`
- Fields: `organizationId`, `key`, `seq`.
- Indexes: `{ organizationId: 1, key: 1 }` (unique) for atomic `INC-XXXX` numbering.

### 5. `services`
- Fields: `organizationId`, `name`, `description`, `environment`, `criticality`, `ownerId`, `status`, `ingestKeyPrefix`, `ingestKeyHash` (`select: false`), `ingestKeyLastRotatedAt`.
- Indexes: `{ organizationId: 1, name: 1 }` (unique), `{ ingestKeyHash: 1 }` (unique), `{ organizationId: 1, status: 1, environment: 1 }`, `{ organizationId: 1, ownerId: 1 }`.

### 6. `alerts`
- Fields: `organizationId`, `serviceId`, `environment`, `title`, `description`, `source`, `alertType`, `severity`, `fingerprint`, `status`, `occurrenceCount`, `firstSeenAt`, `lastSeenAt`, `latestOccurredAt`, `latestSourceEventId`, `dedupWindowExpiresAt`, `isOpenForDedup`, `incidentId`, `createdBy`.
- Indexes:
  - `{ organizationId: 1, serviceId: 1, fingerprint: 1, isOpenForDedup: 1 }` (unique partial index where `isOpenForDedup: true`)
  - `{ organizationId: 1, createdAt: -1 }`, `{ organizationId: 1, lastSeenAt: -1 }`, `{ organizationId: 1, status: 1, severity: 1 }`, `{ organizationId: 1, incidentId: 1 }`.

### 7. `alertevents` & `ingestidempotencies`
- `alertevents` stores every incoming alert occurrence (never embedded as unbounded arrays on `Alert`).
- Indexes: `{ organizationId: 1, alertId: 1, ingestedAt: -1 }`, `{ organizationId: 1, serviceId: 1, sourceEventId: 1 }` (unique partial index for string `sourceEventId`).
- `ingestidempotencies` enforces `{ organizationId: 1, serviceId: 1, sourceEventId: 1 }` (unique) with 30-day TTL.

### 8. `incidents`
- Fields: `organizationId`, `incidentNumber`, `title`, `description`, `serviceId`, `environment`, `severity`, `priority`, `priorityReason`, `status`, `assignedTo`, `acknowledgedBy`, `acknowledgedAt`, `inProgressBy`, `inProgressAt`, `resolvedBy`, `resolvedAt`, `resolutionNotes`, `alertCount`, `totalAlertOccurrences`, `lastActivityAt`, `correlationWindowExpiresAt`, `isCorrelating`, `escalationPolicyId`, `escalationLevel`, `lastEscalatedAt`.
- Indexes:
  - `{ organizationId: 1, incidentNumber: 1 }` (unique)
  - `{ organizationId: 1, serviceId: 1, environment: 1, isCorrelating: 1 }` (unique partial index where `isCorrelating: true`)
  - `{ organizationId: 1, status: 1, priority: 1, createdAt: -1 }`, `{ organizationId: 1, assignedTo: 1, status: 1 }`, `{ status: 1, escalationLevel: 1, createdAt: 1 }`.

### 9. `escalationpolicies` & `escalationevents`
- `escalationpolicies`: `{ organizationId: 1, name: 1 }` (unique), `{ organizationId: 1, isActive: 1, serviceId: 1 }`.
- `escalationevents`: `{ incidentId: 1, level: 1 }` (unique) prevents duplicate escalations per level.

### 10. `notifications` & `activitylogs`
- `notifications`: `{ organizationId: 1, recipientId: 1, isRead: 1, createdAt: -1 }`.
- `activitylogs`: Immutable via Mongoose pre-hooks blocking `update*`, `replaceOne`, and `delete*` operations. Indexed by `{ organizationId: 1, createdAt: -1 }`, `{ organizationId: 1, resourceType: 1, resourceId: 1, createdAt: -1 }`, `{ organizationId: 1, action: 1, createdAt: -1 }`.
