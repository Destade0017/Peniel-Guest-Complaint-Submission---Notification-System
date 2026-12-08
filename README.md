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

## Recommended stack

| Layer | Choice | Reason |
|---|---|---|
| Frontend | React + Vite + TypeScript | Small, fast public form; separate from API |
| Styling | Tailwind CSS | Consistent responsive UI without a large component framework |
| Backend | Node.js 24 LTS + Express 5 + TypeScript | Familiar, maintainable API; Node 24 is an LTS line |
| Validation | Zod | One explicit schema for request validation |
| Database | PostgreSQL | Reliable relational storage for complaints, routing, and delivery records |
| ORM | Prisma ORM 7 | Typed database access and migrations; use stable v7, not v8 release candidate |
| Email | Resend official Node.js SDK | Transactional email API with clear delivery errors |
| Testing | Vitest + Supertest | Unit and HTTP integration tests |
| Frontend tests | React Testing Library | Verify form behaviour and confirmation |
| Hosting | Vercel (frontend) + Render (API) + managed PostgreSQL (Neon or Render) | Straightforward deployment separation |

Use a currently supported Node.js LTS release. As of December 2026, Node 26 is Active LTS and Node 24 is Maintenance LTS; Node 24 is selected here for ecosystem maturity and broad compatibility. Re-check the official schedule when implementation begins.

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
- Node.js 24 LTS (or another supported LTS confirmed against dependencies).
- npm.
- PostgreSQL database.
- Resend account/API key for real email delivery.

Once the application has been scaffolded, document exact commands in this section. Do not invent commands before package scripts exist.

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
