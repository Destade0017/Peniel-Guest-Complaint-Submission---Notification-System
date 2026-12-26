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
| Hosting | Vercel (three independent frontend projects: Guest Care, Guest Portal, Staff Portal), Render always-on web service (API + worker), managed PostgreSQL |

**[C]** No Redis, BullMQ, microservices, separate apps or new infrastructure without a demonstrated requirement.

## 2. System shape

```mermaid
flowchart TB
  subgraph FE["Independent Vercel Frontend Projects"]
    GC["Guest Care (frontend/guest-care)<br/>support.penielapartments.com (planned)<br/>Static gateway · zero API calls"]
    GP["Guest Portal (frontend/guest)<br/>guest.penielapartments.com<br/>Complaint, feedback, tracking"]
    SP["Staff Portal (frontend/staff)<br/>staff.penielapartments.com<br/>Authenticated workspace"]
    SH["Shared resources (frontend/shared)<br/>Design tokens & UI primitives<br/>(build-time import only)"]
  end
  subgraph API["Express API + worker (Render, single service)"]
    PUB["Public routes (rate-limited, no auth)"]
    STF["Staff routes (JWT + permission checks)"]
    ADM["Admin routes (Management only)"]
    DOM["Domain rules: workflow + permissions"]
    AUD["Audit service (append-only)"]
    OUT["Notification outbox + worker"]
  end
  GC -. "links to workflows" .-> GP
  GC -. "footer-only Staff Login link" .-> SP
  SH -. "imported at build time" .-> GC
  SH -. "imported at build time" .-> GP
  SH -. "imported at build time" .-> SP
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

- **Guest Care (`frontend/guest-care/`):** Public-facing static hospitality landing page with no backend API calls (`connect-src 'none'`) and no guest authentication. Links directly to the Guest Portal's complaint submission, tracking, and feedback workflows (with discreet footer-only Staff Login). It is a static entry point only and does not replace or modify backend complaint-management functionality. Planned independent Vercel deployment to `support.penielapartments.com` *(built and audited locally; not yet deployed or domain-connected)*.
- **Guest Portal (`frontend/guest/`):** Existing functional guest complaint submission, secure tracking, and feedback application. Remains the destination for all guest workflows and the backend `CLIENT_ORIGIN`. Deployed independently to `guest.penielapartments.com`.
- **Staff Portal (`frontend/staff/`):** Existing authenticated staff application for Management, Front Desk, and Departments. Remains completely separate from public Guest Care and Guest Portal. Deployed independently to `staff.penielapartments.com`.
- **Shared resources (`frontend/shared/`):** Approved shared design tokens (`tokens.css`), UI primitives, `BrandLogo`, and HTTP client imported at build time by the independent frontend applications. **Must not be treated as a fourth deployable application** and must not hold portal-specific business logic or auth state.
- **[C]** One backend and one database serve both functional portals (`frontend/guest/` and `frontend/staff/`); `frontend/guest-care/` makes no backend calls. Legacy `client/` is retained as a read-only migration baseline.
- **[C, TECH-2]** Custom History API routing is used in the portals; adopt `react-router-dom` **only** if a documented technical need justifies the change (no dependency change authorised yet).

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
| D7 | Internal and guest-visible updates are distinguished by an explicit visibility field; public projections whitelist fields. Application-level retirement (**COMM-7**) rejects new `INTERNAL` creation inside `addComplaintProgressUpdate()` while keeping the schema and historical `INTERNAL` rows intact (and `requestManagementAttention()` continues writing `[Management Attention Request]` rows directly) | C |
| D8 | Guest emails composed by staff go through the same outbox, with a client-supplied idempotency key for duplicate protection | C (mechanism R) |
| D9 | Audit events are protected against ordinary modification and deletion via both application-level and PostgreSQL-level safeguards (tested), without claiming triggers stop privileged DBAs (`ON DELETE RESTRICT`, Q-13, C8) | C *(trigger pending Phase 3 migration)* |
| D10 | Departments are stored in a `Department` database table (`isActive`, `isAssignable`, `isLegacy`, TECH-1); recipient addresses stay in env/config | C *(implemented in Phase 2A)* |
| D11 | Complaint-scoped shared internal conversation uses a dedicated `ComplaintMessage` model separate from `ComplaintUpdate` historical private notes, with backend-enforced assignment-period visibility for `DEPARTMENT` and visibility-aware HTTP polling (no WebSockets/Redis). `ComplaintMessage` is the sole channel for new staff-to-staff internal complaint communication (**COMM-7**) | C *(implemented in Phase S3B / S4C; `INTERNAL` retirement enforced in Phase S5B–S5D)* |

## 5. Notifications

- **[E]** Outbox types today: internal new complaint, guest confirmation, guest status, progress, resolved and closed updates.
- **[C]** Keep automatic submission confirmation email to guests; stop all automatic progress and status emails (**Q-10**). Front Desk and Management handle subsequent guest communication.
- **[C]** Management receives new complaint notifications upon submission; the assigned department is notified only after Management approves assignment (**Q-11**).
- **[C]** Front Desk receives internal notifications of departmental updates. **[R]** Implemented as in-app alerts stored in the database; email copies optional.
- **[C]** Outbox extended so notifications may link to a complaint, a feedback record, or neither for account events (**DB-1**); **[R]** add a unique dedupe key.
- **[C]** Management can view and manually retry `FAILED` notifications (`PERM-5`); automatic notification-worker retries remain enabled.
- **[C]** A mocked test passing is not evidence that email delivery works. Real delivery is verified per environment.

## 6. Security architecture

| Area | Existing [E] | Required / recommended |
|---|---|---|
| Input validation | Zod on every endpoint; category allowlist; 16 kb body limit | [C] Block and feedback validated on the server |
| Authentication | bcrypt; JWT 12h; account re-checked per request; production refuses the default secret | [C] session revocation (`tokenVersion`), login lockout, forced password change after reset (**AUTH-1**); [C] bearer-token auth for now + CSP, reconsider `httpOnly` cookies when shared custom-domain infra supports it (**Q-12**); [R] JWT secret ≥32 chars |
| Authorization | Role middleware + department scope check | [C] full matrix in `PERMISSIONS.md`, enforced server-side |
| Tracking tokens | 256-bit, SHA-256 at rest | [C] active while open, expire 30 days after closure/rejection (**Q-17**); [C] revoke/regenerate by Management only (**PERM-4**, Phase S4H-2); [C] replace manual lookup with secure email recovery (**Q-6**); [C] protect against log/referrer leakage + CSP; [R] token in body not URL path |
| Rate limiting | In-memory per IP on submit, login, tracking | [R] also feedback submit and guest-email send; [C] per-account login lockout (**AUTH-1**) |
| Logging | JSON logs with request id; no stack traces to clients | [C] protect tracking tokens from log leakage; never log secrets, tokens, or unnecessary guest PII |
| CORS/headers | Dual-origin CORS (`CLIENT_ORIGIN` + `STAFF_CLIENT_ORIGIN`); Helmet; per-app Vercel CSP headers | [C] strict CSP enforced on `frontend/guest/vercel.json`, `frontend/staff/vercel.json`, and zero-API `connect-src 'none'` CSP on `frontend/guest-care/vercel.json` (**Q-12**); `support.penielapartments.com` is **not** added to backend CORS |
| Audit protection | `ON DELETE RESTRICT` implemented in Phase 2A | [C] Management-only read (**PERM-5**); application-level + PostgreSQL-level safeguards against ordinary update/delete (tested; does not stop privileged DBAs) |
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
| Admin | `/admin/accounts` (create, activate, deactivate, reset password), `/admin/departments`, `/admin/notifications` (failed/retry, **PERM-5**), `/admin/audit` (**PERM-5**), `/admin/reports/summary` + CSV export (**Q-7**) |

Authorization for each endpoint follows `PERMISSIONS.md`.

## 8. Deployment **[E]**

- **Backend (`render.yaml`):** Starter (always-on) plan, `npm ci && npx prisma generate`, pre-deploy `prisma migrate deploy`, health check `/api/v1/health`. `CLIENT_ORIGIN` must remain `https://guest.penielapartments.com` (never changed to `support.penielapartments.com`) so emailed tracking links (`buildTrackingUrl()`) and Guest Portal CORS remain intact; `STAFF_CLIENT_ORIGIN` targets `https://staff.penielapartments.com`.
- **Three independent Vercel frontend projects** (`frontend/shared/` is imported at build time and is not deployed separately; Vercel builds require **Include source files outside of the Root Directory in the Build Step = ON**):
  - **Guest Portal:** `frontend/guest/` (`frontend/guest/vercel.json`) → `https://guest.penielapartments.com`.
  - **Staff Portal:** `frontend/staff/` (`frontend/staff/vercel.json`) → `https://staff.penielapartments.com`.
  - **Guest Care Landing Page *(planned deployment — not yet live or domain-connected)*:** `frontend/guest-care/` (`frontend/guest-care/vercel.json`), Vercel project `peniel-guest-care`, Framework `Vite`, Root Directory `frontend/guest-care`, Install `npm ci`, Build `npm run build`, Output `dist`, Node `22.x`, production env vars `VITE_GUEST_PORTAL_URL=https://guest.penielapartments.com` and `VITE_STAFF_PORTAL_URL=https://staff.penielapartments.com`. Target domain `https://support.penielapartments.com` must be attached using only the exact DNS records provided by Vercel at connection time.
- **[C]** Production readiness requires staging/live verification (real email delivery, migrations on a production-like copy, HTTPS/DNS/CSP checks), not only local tests.
