# Testing Guide

## Backend Automated Tests (Jest + Supertest + MongoDB Memory Server)

Backend tests run against an isolated in-memory MongoDB instance (`mongodb-memory-server`) with collections cleared between every test case—never touching production or Atlas databases.

Run all backend tests:
```bash
cd backend
npm test
```

### Covered Scenarios
- `tests/auth.test.js`:
  - First-admin bootstrap token enforcement and single-initialization guard
  - Valid & invalid login, HTTP-only cookie issuance, CSRF enforcement on mutations
  - Server-side JWT revocation on logout
  - Role-based authorization (`ENGINEER` vs `MANAGER`/`ADMIN`)
  - Cross-organization isolation (`Org A` cannot read `Org B` users)
- `tests/alerts.test.js`:
  - Rejection of browser JWTs and invalid keys on `/api/v1/alerts/ingest`
  - Service creation & API key generation
  - Payload validation errors
  - Alert ingestion, `sourceEventId` idempotency, fingerprint deduplication, severity escalation on duplicate, and raw `AlertEvent` preservation
  - Concurrent duplicate alert ingestion safety (`Promise.all` burst -> 1 Alert group, 8 events)
- `tests/incidents.test.js`:
  - Deterministic priority calculation (`P1`–`P4`) with explanations
  - Alert correlation into existing open incidents and priority upgrade
  - Assignment recommendations prioritizing service owner and low workload
  - Controlled lifecycle (`OPEN -> ACKNOWLEDGED -> IN_PROGRESS -> RESOLVED`) and rejection of invalid state transitions
  - Concurrent incident correlation safety (`Promise.all` burst -> 1 Incident)
- `tests/escalation_dashboard.test.js`:
  - Escalation eligibility by acknowledgement timeout
  - Duplicate escalation prevention per `(incidentId, level)`
  - Stopping escalation once incident is acknowledged
  - Internal notification delivery and mark-read flow
  - Dashboard real DB aggregations, unresolved vs resolved metric accuracy, date-range filtering, and org scoping
  - `ActivityLog` immutability enforcement

## Frontend Automated Tests (Vitest + React Testing Library)

Run all frontend tests:
```bash
cd frontend
npm test
```

### Covered Scenarios (`src/tests/app.test.jsx`)
- Unauthenticated redirect to `/login` and login submission flow
- Role-protected routing (`/users` restricted from `ENGINEER`)
- Manual alert submission workflow
- API error handling, retry recovery, and incident acknowledgement action
