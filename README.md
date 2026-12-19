# SignalOps — Intelligent Incident & Alert Triage Platform

SignalOps is a production-oriented incident and alert management platform built for software engineering, SRE, and operations teams. It provides authenticated alert ingestion, concurrency-safe deduplication, rule-based deterministic triage, incident correlation, controlled lifecycle workflows, SLA escalation, internal notifications, immutable audit logging, and real-time operational reporting backed by MongoDB.

---

## Core Capabilities

- **Multi-Tenant Organization Isolation**: Every tenant-owned record carries an indexed `organizationId` enforced by backend query scoping and object ownership verification.
- **Role-Based Access Control (`ADMIN`, `MANAGER`, `ENGINEER`)**: HTTP-only cookie JWT authentication with double-submit CSRF protection, `bcryptjs` password hashing, token revocation (`RevokedToken` + `tokenVersion`), and `BOOTSTRAP_TOKEN`-gated first-admin initialization.
- **Service Registry & Per-Service API Keys**: Register monitored services by environment (`DEVELOPMENT`, `STAGING`, `PRODUCTION`) and criticality (`CRITICAL`, `HIGH`, `MEDIUM`, `LOW`), assign service owners, and issue/rotate SHA-256-hashed service ingestion keys.
- **Alert Ingestion & Idempotency**: External monitoring systems authenticate via `X-Service-Key` to `POST /api/v1/alerts/ingest` (browser JWTs are rejected). `sourceEventId` idempotency prevents duplicate processing on retries or concurrent bursts.
- **Alert Deduplication Engine**: Computes a SHA-256 fingerprint from `(organizationId, serviceId, environment, source, alertType/title)` and atomically increments `occurrenceCount` inside a configurable deduplication window while retaining every raw event in `AlertEvent`.
- **Incident Correlation & Deterministic Triage**: Correlates related alerts within a configurable window into unique `INC-XXXX` incidents using atomic counters and partial unique indexes, and assigns `P1`–`P4` priorities with explicit explanations.
- **Incident Lifecycle & Workload Assignment**: Enforces `OPEN -> ACKNOWLEDGED -> IN_PROGRESS -> RESOLVED` transitions, recommends responders by active workload and service ownership, and records resolution notes.
- **Escalation Engine & Internal Notifications**: Evaluates unacknowledged `OPEN` incidents against configurable multi-level policies via a non-overlapping backend scheduler (`escalationScheduler.js`) with unique `(incidentId, level)` guarantees.
- **Immutable Audit Trail & Operational Dashboard**: Persists tamper-resistant `ActivityLog` entries and computes real MongoDB aggregations for KPIs, response times, distributions, trends, and service health.

---

## Technology Stack

- **Frontend**: React 18, Vite, JavaScript, Tailwind CSS, React Router DOM, Axios, Recharts, Lucide React, Vitest + React Testing Library
- **Backend**: Node.js, Express.js, Mongoose (MongoDB Atlas), JWT (`jsonwebtoken`), `bcryptjs`, `zod`, `helmet`, `cors`, `cookie-parser`, `express-rate-limit`, `dotenv`
- **Testing**: Jest, Supertest, `mongodb-memory-server`, Vitest, JSDOM

---

## Folder Structure

```text
signalops/
├── backend/
│   ├── src/
│   │   ├── config/          # Environment parsing and MongoDB connection
│   │   ├── controllers/     # Thin HTTP request/response handlers
│   │   ├── jobs/            # Non-overlapping escalation scheduler
│   │   ├── middleware/      # JWT/CSRF auth, service key auth, rate limits, errors
│   │   ├── models/          # Mongoose schemas and indexes
│   │   ├── routes/          # Versioned /api/v1 Express routers
│   │   ├── scripts/         # initAdmin.js and seedDemo.js CLI scripts
│   │   ├── services/        # Business logic (dedup, correlation, triage, escalation)
│   │   ├── utils/           # Constants, crypto, errors, pagination, responses
│   │   ├── validators/      # Zod request validation schemas
│   │   ├── app.js           # Express application setup
│   │   └── server.js        # HTTP server & graceful shutdown
│   ├── tests/               # Jest + Supertest integration & unit suites
│   ├── .env.example
│   └── package.json
├── frontend/
│   ├── src/
│   │   ├── components/      # Shared UI badges, modals, headers, pagination, states
│   │   ├── context/         # AuthContext and ToastContext
│   │   ├── layouts/         # Responsive AppLayout sidebar & header
│   │   ├── pages/           # 15 full-featured operational pages
│   │   ├── services/        # Centralized Axios client and API domain modules
│   │   ├── tests/           # Vitest + React Testing Library tests
│   │   ├── utils/           # Date, duration, and error formatters
│   │   └── App.jsx
│   ├── .env.example
│   └── package.json
├── docs/
│   ├── ARCHITECTURE.md
│   ├── API.md
│   ├── DATABASE.md
│   ├── SECURITY.md
│   ├── TESTING.md
│   └── SignalOps.postman_collection.json
├── README.md
└── .gitignore
```

---

## Setup & Installation

### 1. Prerequisites
- Node.js v18+ (tested on Node v26.14.0)
- npm v9+
- A MongoDB Atlas cluster (or MongoDB 6+ replica set / standalone instance)

### 2. Backend Setup

```bash
cd backend
npm install
cp .env.example .env
```

Configure `backend/.env` with your real values:
- `MONGODB_URI`: MongoDB Atlas connection string
- `JWT_SECRET`: Random secret (32+ characters)
- `BOOTSTRAP_TOKEN`: Random secret (16+ characters) for initial admin creation
- `CORS_ORIGIN`: Frontend origin (e.g. `http://localhost:5173`)

### 3. Initialize First Admin & Optional Demo Data

Option A — CLI initialization (recommended for production):
```bash
cd backend
INIT_ADMIN_EMAIL=admin@company.com INIT_ADMIN_PASSWORD="StrongPassword!1" npm run init-admin
```

Option B — Seed a complete multi-role demo organization:
```bash
cd backend
SEED_DEFAULT_PASSWORD="DemoPassword!1" npm run seed:demo
```

PowerShell equivalent:
```powershell
Set-Location backend
$env:SEED_DEFAULT_PASSWORD = "DemoPassword!1"
npm run seed:demo
```

The demo seed creates `ADMIN`, `MANAGER`, and `ENGINEER` accounts with Indian names, four monitored services, incidents in each lifecycle state, alerts, and an escalation policy. Sign in with any account below and the password supplied as `SEED_DEFAULT_PASSWORD`:

| Role | Demo email |
|---|---|
| Admin | `aanya.sharma@signalops.local` |
| Manager | `rohan.mehta@signalops.local` |
| Manager | `kavya.iyer@signalops.local` |
| Engineer | `aarav.joshi@signalops.local` |
| Engineer | `ananya.desai@signalops.local` |
| Engineer | `ishaan.kapoor@signalops.local` |
| Engineer | `meera.iyer@signalops.local` |

If `SEED_DEFAULT_PASSWORD` is omitted, the seeder generates and prints a strong password for that run. Re-running the command is safe: seed records are reused, while demo account profiles and passwords are refreshed. Demo seeding is disabled when `NODE_ENV=production`; do not use demo credentials for real users.

Option C — Web bootstrap: If zero `ADMIN` users exist in MongoDB, `/login` displays a first-admin setup form requiring `BOOTSTRAP_TOKEN`.

### 4. Frontend Setup

```bash
cd frontend
npm install
cp .env.example .env
```

### 5. Running the Application

Start Backend:
```bash
cd backend
npm run dev   # development with nodemon
# or: npm start
```

Start Frontend:
```bash
cd frontend
npm run dev
```

Open `http://localhost:5173` in your browser.

---

## Documentation Index

- [Architecture Overview](docs/ARCHITECTURE.md)
- [REST API Reference](docs/API.md)
- [Database Schema & Indexes](docs/DATABASE.md)
- [Security Architecture](docs/SECURITY.md)
- [Testing Guide](docs/TESTING.md)
- [Postman Collection](docs/SignalOps.postman_collection.json)

---

## Deployment Notes

- **Backend (Render / Railway / Fly.io / ECS / VM)**: Set `NODE_ENV=production`, `COOKIE_SECURE=true`, `COOKIE_SAME_SITE=strict` (or `none` if frontend & backend are on separate domains over HTTPS), `CORS_ORIGIN=https://app.yourdomain.com`, `MONGODB_URI`, and `JWT_SECRET`. Start with `npm start` and monitor `/api/v1/health`.
- **Frontend (Vercel / Netlify / Cloudflare Pages / S3+CloudFront)**: Set `VITE_API_BASE_URL=https://api.yourdomain.com/api/v1` and run `npm run build`, serving `frontend/dist/`.
- **MongoDB Atlas**: Enable network IP allowlists or VPC peering, use least-privilege database user credentials, and ensure TLS is enabled.

---

## Known Limitations & Out-of-Scope Items

1. **Single-Instance Escalation Scheduler**: The built-in `setInterval` escalation scheduler uses an in-process mutex (`isRunning`) suitable for single-instance deployments. Horizontal multi-instance scaling requires a distributed lock or external job queue (see `docs/ARCHITECTURE.md`).
2. **External Notification Channels**: Notifications are persisted and surfaced in-app (`Notification` model). External email (SMTP/SES), SMS (Twilio), or Slack/PagerDuty webhook delivery is intentionally out of scope until real provider credentials are integrated.
3. **Deterministic Triage Only**: Priority assignment (`P1`–`P4`) uses deterministic rules (`priorityEngine.js`) rather than LLM/AI root cause analysis.
4. **Correlation Window Model**: Correlation groups open incidents by `(organizationId, serviceId, environment)` within `correlationWindowMinutes`. Cross-service dependency graph correlation is out of scope for v1.
