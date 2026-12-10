# Peniel Guest Complaint Submission & Notification System

A lightweight guest-facing complaint form for Peniel Serviced Apartments. Guests submit a complaint once; the backend stores it and routes an email notification to the responsible department, that department's head, and Peniel management.

## Product objective

Make it easy for guests to report service issues and ensure the right Peniel people are notified without manual forwarding.

## MVP behaviour

1. A guest opens the public complaint form.
2. The guest provides all required details and selects a complaint category.
3. The backend validates the submission, generates a unique reference, and saves the complaint.
4. The backend resolves the category to a configured department.
5. The system emails the department as the primary recipient and CCs the department head and management.
6. The website displays a successful submission confirmation and reference number.

**The guest does not receive an email.** Confirmation is shown on the website only.

## MVP boundaries

Included:
- Public complaint form.
- Required guest name, apartment/room number, phone, email, category, subject, and description.
- The nine proposed complaint categories in `docs/PRD.md`.
- Server-side validation, database persistence, unique reference number.
- Configurable department routing and recipient addresses.
- Email notification to department + department head + management.
- Website success and error states.
- Basic spam/rate protection, logging, tests, and deployment configuration.

Excluded:
- Guest accounts or authentication.
- Staff accounts, admin dashboard, or internal portal.
- Guest email acknowledgement.
- Guest-selected urgency or automatic urgency classification.
- Complaint status tracking, assignment workflow, escalation, analytics, reports.
- File uploads and attachments.
- WhatsApp/SMS notifications.
- AI classification or AI-generated replies.
- Multi-property or multi-tenant support.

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
- **Backend (Render):** Use the included `render.yaml` blueprint (root directory: `server`, build: `npm ci && npx prisma generate`, pre-deploy: `npx prisma migrate deploy`, start: `npm start`, health check: `/api/v1/health`). Use an **always-on** instance plan so the in-process notification worker stays active for retries. Configure `NODE_ENV=production`, `CLIENT_ORIGIN`, `DATABASE_URL`, `RESEND_API_KEY`, `EMAIL_FROM`, `MANAGEMENT_CC_EMAILS`, and real `DEPT_*_EMAIL` / `DEPT_*_HEAD_EMAIL` addresses in Render environment secrets.
- **Frontend (Vercel):** Deploy `client/` (using `client/vercel.json`) with `VITE_API_BASE_URL` pointing to the deployed Render API URL.
- **Email (Resend):** Verify Peniel's production sender domain in Resend and run one end-to-end smoke test to Peniel-approved internal addresses before launch.

## Environment variables

See `.env.example` for the required names. Never commit real secrets.

## Important operational note

The complaint must be committed to the database before email delivery is attempted. An email-provider outage must never erase a complaint. Record each notification's state and provide a recoverable retry mechanism (see `docs/ARCHITECTURE.md`). The guest-facing confirmation means **the complaint was saved**, not that every email has already reached an inbox.

## Documentation index

- [Product requirements](docs/PRD.md)
- [Project scope and acceptance criteria](docs/SCOPE.md)
- [Architecture and design decisions](docs/ARCHITECTURE.md)
- [Data model and API contract](docs/DATA_AND_API.md)
- [Security, quality, and testing guidelines](docs/SECURITY_AND_QUALITY.md)
- [Implementation plan](docs/IMPLEMENTATION_PLAN.md)

## Source documentation

- [Node.js release schedule](https://github.com/nodejs/Release)
- [Express 5 release](https://expressjs.com/2024/10/15/v5-release.html)
- [Prisma PostgreSQL quickstart](https://www.prisma.io/docs/prisma-orm/quickstart/postgresql)
- [Prisma release status](https://www.prisma.io/docs/orm/release-status)
- [Resend Node.js SDK](https://github.com/resend/resend-node)
- [Resend guide for Express](https://resend.com/express)
