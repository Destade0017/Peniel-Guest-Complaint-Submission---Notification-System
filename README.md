# Peniel Guest Complaint Management System

A guest-facing complaint submission, tracking, and staff resolution system for Peniel Serviced Apartments. Guests submit a complaint once, receive a unique reference and secure tracking link, and can follow progress until resolution. Authorized Peniel department staff and management log in to manage, update, resolve, and close complaints.

## Product objective

Make it easy for guests to report service issues, track progress transparently, and ensure the right Peniel department is notified and accountable for resolution.

## MVP behaviour

1. A guest opens the public complaint form and submits all required details with a category.
2. The backend validates the submission, generates a unique reference and secure tracking token, and saves the complaint with status `SUBMITTED`.
3. The backend resolves the category to a configured department and queues:
   - An internal email to the department (`To`) with the department head and management (`CC`).
   - A guest confirmation email containing the reference number and a secure tracking link.
4. The website displays confirmation with the reference number and tracking link.
5. Guests can track their complaint via the **secure tracking link** or **manual lookup** (reference + email verification).
6. Authorized department staff and management log in to view complaints, add guest-facing progress updates, and transition statuses (`SUBMITTED` -> `IN_PROGRESS` -> `RESOLVED` -> `CLOSED`).
7. Meaningful status changes, progress updates, resolution, and closure queue asynchronous guest email notifications.

## MVP boundaries

Included:
- Public complaint form (no guest account required).
- Required guest name, apartment/room number, phone, email, category, subject, and description.
- Nine configurable complaint categories and centralized server-side department routing.
- Four complaint statuses (`SUBMITTED`, `IN_PROGRESS`, `RESOLVED`, `CLOSED`) with status history.
- Guest complaint tracking via secure high-entropy token link and manual reference + email lookup.
- Shared departmental and management staff accounts with JWT authentication and RBAC.
- Department dashboard (isolated to own department) and Management dashboard (all departments).
- Guest-facing progress updates and resolution notes.
- Asynchronous Resend email notifications (department/management alerts + guest confirmation, updates, resolution, closure).
- Basic spam/rate protection, logging, automated tests, and deployment configuration.

Excluded:
- Guest accounts or guest self-registration.
- Individual staff accounts or public staff registration.
- Guest-to-staff live chat, guest resolution approval, or reopening workflows.
- Guest-selected urgency or automatic urgency classification.
- Analytics dashboards, AI classification, file uploads, SMS/WhatsApp, or multi-property support.

## Implemented stack

| Layer | Choice | Reason |
|---|---|---|
| Frontend | React + Vite + JavaScript (JSX) | Small, fast public form; separate from API |
| Styling | Tailwind CSS v4 | Consistent responsive UI without a large component framework |
| Backend | Node.js 26.12.1 + Express 5 + JavaScript ES Modules | Familiar, maintainable API on Active LTS |
| Validation | Zod | Explicit runtime schemas for env config and request validation |
| Database | PostgreSQL | Reliable relational storage for complaints and notification outbox records |
| ORM | Prisma ORM 7 (`@prisma/adapter-pg`) | Typed database access and SQL migrations |
| Email | Resend official Node.js SDK | Transactional email API with idempotency and structured errors |
| Testing | Vitest + Supertest | Unit and HTTP/DB integration tests |
| Frontend tests | Vitest + React Testing Library | Verify form behaviour, validation, and confirmation states |
| Hosting | Vercel (frontend) + Render (API + worker) + managed PostgreSQL (Neon or Render) | Straightforward deployment separation |

## Repository structure

```text
peniel-guest-complaints/
├── README.md
├── AGENTS.md
├── .gitignore
├── .env.example
├── docs/
│   ├── PRD.md
│   ├── SCOPE.md
│   ├── ARCHITECTURE.md
│   ├── DATA_AND_API.md
│   ├── SECURITY_AND_QUALITY.md
│   └── IMPLEMENTATION_PLAN.md
├── client/
└── server/
```

The exact folder structure may be refined during project setup, but keep frontend and backend responsibilities separate.

## Local setup

Prerequisites:
- Node.js 26 LTS (`>=26.0.0`).
- npm.
- Local PostgreSQL database (plus a separate test database for integration tests).
- Resend API key for real email delivery (optional for local API/UI testing; required in production).

### 1. Backend (`server/`)

```bash
cd server
cp .env.example .env   # Fill in DATABASE_URL, CLIENT_ORIGIN, EMAIL_FROM, MANAGEMENT_CC_EMAILS
npm install
npx prisma migrate dev
npx prisma generate
npm run dev
```

Run backend tests (against your test PostgreSQL database):

```bash
cd server
DATABASE_URL="postgresql://USER@localhost:5435/peniel_complaints_test?schema=public" npm test
```

### 2. Frontend (`client/`)

```bash
cd client
cp .env.example .env   # Set VITE_API_BASE_URL (default http://localhost:5004)
npm install
npm run dev
```

Run frontend tests and production build:

```bash
cd client
npm test
npm run build
```

## Deployment

- **Database:** Provision managed PostgreSQL (Neon or Render PostgreSQL) and copy the connection string into `DATABASE_URL`.
- **Staff Accounts:** Provision the 8 shared staff accounts (`management@peniel.example` and `<department>@peniel.example` for `maintenance`, `housekeeping`, `reservations`, `finance`, `operations`, `security`, `facilities`) using `npm run prisma:seed` inside `server/`. In `NODE_ENV=production`, all 8 `SEED_PASSWORD_*` variables are required and must meet the password policy (min 12 chars, upper/lower/number/special). Because these are shared departmental accounts, changing a password via `POST /api/v1/auth/change-password` updates access for everyone using that account.
- **Backend (Render):** Use the included `render.yaml` blueprint (root directory: `server`, build: `npm ci && npx prisma generate`, pre-deploy: `npx prisma migrate deploy`, start: `npm start`, health check: `/api/v1/health`). Use an **always-on** instance plan so the in-process notification worker stays active for retries. Configure `NODE_ENV=production`, `CLIENT_ORIGIN`, `DATABASE_URL`, `RESEND_API_KEY`, `EMAIL_FROM`, `MANAGEMENT_CC_EMAILS`, and real `DEPT_*_EMAIL` / `DEPT_*_HEAD_EMAIL` addresses in Render environment secrets.
- **Frontend (Vercel):** Deploy `client/` (using `client/vercel.json`) with `VITE_API_BASE_URL` pointing to the deployed Render API URL.
- **Email (Resend):** Verify Peniel's production sender domain in Resend and run one end-to-end smoke test to Peniel-approved internal addresses before launch.

## Environment variables

See `.env.example` for the required names. Never commit real secrets.

## Important operational note

The complaint must be committed to the database before email delivery is attempted. An email-provider outage must never erase a complaint. Record each notification's state and provide a recoverable retry mechanism (see `docs/ARCHITECTURE.md`). The guest-facing confirmation means **the complaint was saved**, not that every email has already reached an inbox.

## Documentation index

> The sections above describe the **current implementation**. The target system (Guest Portal + Staff Portal, Management-approved workflow, feedback, Front Desk communication) is defined in the authoritative documents below and is **not yet implemented**.

Authoritative (requirements baseline v2.2):
- [Product requirements and remaining open items](docs/PRD.md)
- [Decision register](docs/DECISION_REGISTER.md)
- [Permissions](docs/PERMISSIONS.md)
- [Complaint and feedback workflows](docs/WORKFLOW.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Database design](docs/DATABASE_DESIGN.md)
- [Migration plan](docs/MIGRATION_PLAN.md)
- [Acceptance criteria](docs/ACCEPTANCE_CRITERIA.md)

Superseded (v1, historical): [Scope](docs/SCOPE.md), [Data and API](docs/DATA_AND_API.md), [Security and quality](docs/SECURITY_AND_QUALITY.md), [Implementation plan](docs/IMPLEMENTATION_PLAN.md)

## Source documentation

- [Node.js release schedule](https://github.com/nodejs/Release)
- [Express 5 release](https://expressjs.com/2024/10/15/v5-release.html)
- [Prisma PostgreSQL quickstart](https://www.prisma.io/docs/prisma-orm/quickstart/postgresql)
- [Prisma release status](https://www.prisma.io/docs/orm/release-status)
- [Resend Node.js SDK](https://github.com/resend/resend-node)
- [Resend guide for Express](https://resend.com/express)
