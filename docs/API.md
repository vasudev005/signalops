# SignalOps REST API Reference

Base URL: `/api/v1`

## Response Envelope

**Success**
```json
{
  "success": true,
  "message": "Operation completed successfully",
  "data": {}
}
```

**Error**
```json
{
  "success": false,
  "message": "A useful error description",
  "code": "VALIDATION_ERROR"
}
```

State-changing authenticated requests (`POST`, `PATCH`, `PUT`, `DELETE`) using cookie authentication require the `X-CSRF-Token` header matching the `signalops_csrf` cookie.

---

## Authentication (`/auth`)
- `GET /auth/bootstrap-status` — Returns `{ needsBootstrap: boolean }`.
- `POST /auth/bootstrap` — Initializes first organization and `ADMIN` user when zero admins exist. Requires `BOOTSTRAP_TOKEN` via `X-Bootstrap-Token` header or `bootstrapToken` body field.
- `POST /auth/login` — Authenticates email/password; sets `signalops_token` (HttpOnly) and `signalops_csrf` cookies and returns `{ user, organization, csrfToken }`.
- `POST /auth/logout` — Revokes token `jti` in `RevokedToken` and clears cookies.
- `GET /auth/me` — Returns current authenticated user, organization, and CSRF token.
- `PATCH /auth/change-password` — Validates current password, hashes new password, increments `tokenVersion`.

## Organizations (`/organizations`)
- `GET /organizations/current` — Returns current tenant organization.
- `PATCH /organizations/current` (`ADMIN`) — Updates organization name and dedup/correlation/ack settings.

## Users (`/users`)
- `GET /users` (`ADMIN`, `MANAGER`) — Paginated user list with `role`, `status`, `search` filters.
- `POST /users` (`ADMIN`) — Creates `ADMIN`, `MANAGER`, or `ENGINEER` in current organization.
- `GET /users/engineers` — Lists responders with live `activeIncidents`, `criticalActiveIncidents`, and `resolvedIncidents` workload counts.
- `GET /users/:id` — Returns organization-scoped user profile.
- `PATCH /users/:id` (`ADMIN`) — Updates name, role, status, skills, or password; revokes active sessions on deactivation or role/password change.

## Services (`/services`)
- `GET /services` — Paginated service list (`environment`, `criticality`, `status`, `search`).
- `POST /services` (`ADMIN`, `MANAGER`) — Registers service and returns one-time plaintext `ingestKey`.
- `GET /services/:id` — Returns service details and open incident/active alert counts.
- `PATCH /services/:id` (`ADMIN`, `MANAGER`) — Updates service metadata, owner, or status.
- `DELETE /services/:id` (`ADMIN`, `MANAGER`) — Soft-deactivates service (`status: INACTIVE`) while preserving incident history.
- `POST /services/:id/rotate-key` (`ADMIN`, `MANAGER`) — Rotates `ingestKey` and returns the new plaintext key once.

## Alerts (`/alerts`)
- `POST /alerts/ingest` (`X-Service-Key` required; user JWT rejected) — Validates payload, checks service/org active status and key ownership, enforces `sourceEventId` idempotency, deduplicates by fingerprint, creates `AlertEvent`, and correlates into `Incident`.
- `POST /alerts/manual` (Authenticated User + CSRF) — Submits a manual alert from the UI.
- `GET /alerts` — Paginated alert groups (`serviceId`, `environment`, `severity`, `status`, `search`, `from`, `to`).
- `GET /alerts/:id` — Alert group details.
- `GET /alerts/:id/events` — Paginated raw `AlertEvent` occurrences for an alert group.

## Incidents (`/incidents`)
- `GET /incidents` — Paginated incidents (`serviceId`, `assignedTo`, `environment`, `severity`, `priority`, `status`, `search`, `from`, `to`).
- `GET /incidents/:id` — Incident details, correlated alerts, alert events, escalation history, and immutable activity timeline.
- `GET /incidents/:id/recommendations` — Workload- and service-owner-ranked responder recommendations.
- `PATCH /incidents/:id/assign` — Assigns or reassigns responder.
- `PATCH /incidents/:id/acknowledge` — Transitions `OPEN -> ACKNOWLEDGED`.
- `PATCH /incidents/:id/status` — Transitions `ACKNOWLEDGED -> IN_PROGRESS`.
- `PATCH /incidents/:id/resolve` — Transitions `IN_PROGRESS -> RESOLVED` with required `resolutionNotes`.

## Escalations (`/escalation-policies`, `/escalations`)
- `GET /escalation-policies` — Lists organization escalation policies.
- `POST /escalation-policies` (`ADMIN`, `MANAGER`) — Creates policy with ack timeout and level targets.
- `PATCH /escalation-policies/:id` (`ADMIN`, `MANAGER`) — Updates or activates/disables policy.
- `POST /escalations/check` (`ADMIN`, `MANAGER`) — Triggers immediate escalation evaluation for the current organization.

## Dashboard, Notifications, Audit & System
- `GET /dashboard/stats` — Real DB metrics (`summary`, `methodology`, `distributions`, `serviceHealth`) filtered by `from`, `to`, `serviceId`, `environment`.
- `GET /dashboard/trends` — Time-bucketed counts of created incidents, resolved incidents, and alert events.
- `GET /notifications` — User's notifications + `unreadCount`.
- `PATCH /notifications/:id/read` — Marks single notification read.
- `PATCH /notifications/read-all` — Marks all notifications read.
- `GET /activity-logs` — Paginated immutable audit log viewer.
- `GET /health` — Database connection status and uptime check.
