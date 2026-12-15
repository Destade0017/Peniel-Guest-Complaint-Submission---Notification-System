# Architecture — Authoritative

Labels: **[C]** confirmed · **[E]** existing (verified in audit 2026-12-15) · **[R]** recommended, not approved · **[Q-n]** open (`PRD.md` §14).
Supersedes ARCHITECTURE v1, which described a TypeScript file layout that was never used, and the security sections of `SECURITY_AND_QUALITY.md`.

## 1. Stack **[C][E]**

| Layer | Technology |
|---|---|
| Frontend | React 19 + Vite 6, **JavaScript/JSX** (no TypeScript), Tailwind 4 |
| Backend | Node.js (engines ≥26), Express 5, ES Modules |
| Validation | Zod 4 |
| Database | PostgreSQL + Prisma 7 (`@prisma/adapter-pg`), SQL migrations |
| Auth | bcryptjs password hashes, JWT (HS256) |
| Email | Resend via a transactional outbox table and an in-process worker |
| Tests | Vitest + Supertest (server, real PostgreSQL test DB); Vitest + Testing Library (client) |
| Hosting | Vercel (SPA), Render always-on web service (API + worker), managed PostgreSQL |

**[C]** No Redis, BullMQ, microservices, separate apps or new infrastructure without a demonstrated requirement.

## 2. System shape

```mermaid
flowchart TB
  subgraph SPA["React SPA (Vercel)"]
    GP["Guest Portal: complaint, feedback, tracking"]
    SP["Staff Portal: /staff/* (authenticated)"]
  end
  subgraph API["Express API + worker (Render, single service)"]
    PUB["Public routes (rate-limited, no auth)"]
    STF["Staff routes (JWT + permission checks)"]
    ADM["Admin routes (Management only)"]
    DOM["Domain rules: workflow + permissions"]
    AUD["Audit service (append-only)"]
    OUT["Notification outbox + worker"]
  end
  GP --> PUB
  SP --> STF
  SP --> ADM
  PUB --> DOM
  STF --> DOM
  ADM --> DOM
  DOM --> AUD
  DOM --> OUT
  OUT --> RS["Resend"]
  DOM --> DB[("PostgreSQL")]
```

- **[C]** One backend and one database serve both portals.
- **[E]** One SPA bundle. **[R]** Separate guest and staff layouts; lazy-load `/staff/*`; no staff link in the guest navigation.
- **[R]** Adding `react-router-dom` for the larger staff portal needs explicit approval (dependency rule in AGENTS.md).

## 3. Backend layering **[E]** (extend, do not rewrite)

`routes → controllers (thin) → services (business logic, Zod) → Prisma`, with `config/` (env and routing), `middlewares/`, `workers/`, `email/`, `utils/`.

**[R]** Additions:
- `domain/complaint-workflow.js` — pure transition table and guards, unit-testable.
- `domain/permissions.js` — the single role × action map.
- `services/audit.service.js` — writes audit events inside the caller's transaction.
- Feedback, guest-communication and admin-account services alongside the existing services.
- One shared Zod-error formatter (removes four existing copies).

## 4. Key design decisions

| # | Decision | Status |
|---|---|---|
| D1 | Complaint is saved before any email; email failure never loses data | E, C |
| D2 | Category → department routing and recipient addresses live in one server-side configuration; client never supplies routing | E, C |
| D3 | Transactional outbox: business change and notification rows commit together; worker claims rows with `FOR UPDATE SKIP LOCKED`, lease reclaim, bounded backoff, Resend idempotency key | E |
| D4 | Worker runs in-process in the always-on web service (single instance) | E; R to keep |
| D5 | Management-approved assignment: category gives a *suggested* department; the *assigned* department is set only by Management | C |
| D6 | Every state change is one transaction writing entity, history, audit event and outbox rows, with optimistic concurrency | R |
| D7 | Internal and guest-visible updates are distinguished by an explicit visibility field; public projections whitelist fields | C (field design R) |
| D8 | Guest emails composed by staff go through the same outbox, with a client-supplied idempotency key for duplicate protection | C (mechanism R) |
| D9 | Audit events are append-only and never cascade-deleted (`ON DELETE RESTRICT`, Q-13) | C (mechanism R) |
| D10 | Departments become a database table (`isActive`, `isAssignable`, `isLegacy`, TECH-1); recipient addresses stay in env/config | C |

## 5. Notifications

- **[E]** Outbox types today: internal new complaint, guest confirmation, guest status, progress, resolved and closed updates.
- **[C]** Keep automatic submission confirmation email to guests; stop all automatic progress and status emails (**Q-10**). Front Desk and Management handle subsequent guest communication.
- **[C]** Management receives new complaint notifications upon submission; the assigned department is notified only after Management approves assignment (**Q-11**).
- **[C]** Front Desk receives internal notifications of departmental updates. **[R]** Implemented as in-app alerts stored in the database; email copies optional.
- **[C]** Outbox extended so notifications may link to a complaint, a feedback record, or neither for account events (**DB-1**); **[R]** add a unique dedupe key.
- **[R]** Management can view and retry FAILED notifications (**PERM-5**).
- **[C]** A mocked test passing is not evidence that email delivery works. Real delivery is verified per environment.

## 6. Security architecture

| Area | Existing [E] | Required / recommended |
|---|---|---|
| Input validation | Zod on every endpoint; category allowlist; 16 kb body limit | [C] Block and feedback validated on the server |
| Authentication | bcrypt; JWT 12h; account re-checked per request; production refuses the default secret | [C] session revocation (`tokenVersion`), login lockout, forced password change after reset (**AUTH-1**); [R] JWT secret ≥32 chars; [Q-12] cookie sessions |
| Authorization | Role middleware + department scope check | [C] full matrix in `PERMISSIONS.md`, enforced server-side |
| Tracking tokens | 256-bit, SHA-256 at rest, 90-day expiry | [C] revoke/regenerate; [C] replace manual lookup with secure email recovery (**Q-6**); [R] token in body not URL path; never store raw token in notification payloads |
| Rate limiting | In-memory per IP on submit, login, tracking | [R] also feedback submit and guest-email send; per-account login lockout |
| Logging | JSON logs with request id; no stack traces to clients | [R] redact token-bearing paths; never log secrets, tokens or full guest PII |
| CORS/headers | Single `CLIENT_ORIGIN`; Helmet; basic Vercel headers | [R] add a CSP on the SPA |
| Audit protection | none | [R] append-only, Management-only read, no cascade delete |
| Configuration | Env validated at startup | [R] in production, refuse to start if any active department uses placeholder (`example.com`) recipients |

Known findings to fix (from audit): tokens logged via URL path (High); raw tracking URL stored in notification payloads (High); department-triggered automatic guest emails and department self-resolve (High); silent `example.com` fallback recipients (High); sessions survive password change; no lockout; status update race; cascade deletes on history (Medium).

## 7. API surface (target, summary) **[R]**

Existing endpoints remain as compatibility aliases for one release.

| Area | Endpoints |
|---|---|
| Public | `GET /public/meta`; `POST /complaints`; `POST /feedback`; `POST /tracking/view`; `POST /tracking/recover` (Q-6, replaces `/tracking/lookup`) |
| Auth | `POST /auth/login`, `GET /auth/me`, `POST /auth/change-password` |
| Complaints (staff) | `GET /staff/complaints`, `GET /staff/complaints/:id`, `POST …/assign`, `…/reject`, `…/start`, `…/notes`, `…/resolution`, `…/resolution/approve`, `…/resolution/return`, `…/escalation`, `GET/POST …/communications`, `POST …/tracking-token` |
| Alerts | `GET /staff/alerts`, `POST /staff/alerts/:id/ack` |
| Feedback (staff) | `GET /staff/feedback`, `GET /staff/feedback/:id`, `POST …/transition`, `POST …/notes` |
| Admin | `/admin/accounts` (create, activate, deactivate, reset password), `/admin/departments`, `/admin/notifications` (failed/retry), `/admin/audit`, `/admin/reports/summary` |

Authorization for each endpoint follows `PERMISSIONS.md`.

## 8. Deployment **[E]**

- `render.yaml`: starter (always-on) plan, `npm ci && npx prisma generate`, pre-deploy `prisma migrate deploy`, health check `/api/v1/health`.
- `client/vercel.json`: SPA rewrite plus basic security headers.
- **[R]** `render.yaml` env list updated for the approved department set (after Q-1/Q-3).
- **[C]** Production readiness requires staging verification (real email delivery, migrations on a production-like copy), not only local tests.
