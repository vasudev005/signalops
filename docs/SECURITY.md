# Security Architecture

## 1. Authentication & Session Revocation
- **Password Storage**: Passwords are validated for complexity (10+ characters, uppercase, lowercase, digit, special character) via Zod and hashed using `bcryptjs` (cost factor 12 in runtime, 8 in test). `passwordHash` is excluded from queries by default (`select: false`).
- **JWT & HTTP-Only Cookies**: JWTs are signed with `JWT_SECRET` (minimum 32 characters) and delivered in an `HttpOnly`, `SameSite` cookie (`signalops_token`) with expiry (`JWT_EXPIRES_IN`).
- **Server-Side Revocation**:
  - `POST /api/v1/auth/logout` stores the token's unique `jti` in the TTL-indexed `revokedtokens` collection.
  - Password changes, role modifications, and account deactivations increment `User.tokenVersion`, immediately invalidating all existing tokens for that user.

## 2. CSRF Protection
- Cookie-authenticated mutating requests (`POST`, `PATCH`, `PUT`, `DELETE`) verify that the `X-CSRF-Token` request header matches the `signalops_csrf` cookie using `crypto.timingSafeEqual`.

## 3. Multi-Tenant Organization Isolation
- Every tenant-owned query scopes explicitly by `req.organizationId` derived from the verified authenticated user or service credential—never from client-supplied `organizationId` fields.
- Object-level references (`ownerId`, `assigneeId`, `serviceId`, `targetUserIds`) are validated to belong to the caller's `organizationId` before association.

## 4. Machine-to-Machine Ingestion Auth
- `POST /api/v1/alerts/ingest` rejects user JWT sessions and requires a per-service `X-Service-Key` (`sops_svc_...`).
- Only the SHA-256 hash (`ingestKeyHash`, `select: false`) is stored in MongoDB; plaintext keys are displayed once upon service creation or key rotation.
- Ingestion verifies that the authenticated service matches `payload.serviceId`, is `ACTIVE`, and belongs to an `ACTIVE` organization.

## 5. HTTP Hardening & Input Validation
- `helmet` sets security HTTP headers.
- Strict `cors` origin allowlisting from `CORS_ORIGIN` with `credentials: true`.
- `express-rate-limit` protects login, bootstrap, password change, and alert ingestion endpoints.
- `express.json({ limit: '256kb' })` caps payload size.
- `mongoose.set('strictQuery', true)` + Zod validation prevent unexpected query operator injection and malformed payloads.
- `auditService.sanitizeMetadata()` redacts sensitive keys (`password`, `token`, `secret`, `apiKey`, `cookie`, etc.) before writing `ActivityLog` records.
- `ActivityLog` pre-hooks prevent modification or deletion of audit entries.
