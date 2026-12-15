> **SUPERSEDED (2026-12-15).** This document describes the v1 MVP and the current implementation only. Authoritative requirements are in `PRD.md`, `PERMISSIONS.md`, `WORKFLOW.md`, `ARCHITECTURE.md`, `DATABASE_DESIGN.md`, `MIGRATION_PLAN.md` and `ACCEPTANCE_CRITERIA.md`. Kept for historical reference.

# Implementation Plan

Build in small phases. Do not start the next phase until the current phase is reviewed and its acceptance checks pass.

## Phase 0 — Confirm project inputs
- Confirm the final project name and repository.
- Confirm the proposed categories and mapping are acceptable as temporary defaults.
- Confirm no guest email acknowledgement, no urgency, no dashboard, and no authentication.
- Record placeholder recipients in one server-side configuration.
- Confirm the production sender domain will be available before launch.

**Exit criteria:** requirements and scope are approved.

## Phase 1 — Project foundation
- Create client and server applications.
- Configure TypeScript, formatting, linting, and test runners.
- Add environment variable validation.
- Add health endpoint.
- Configure local PostgreSQL and Prisma 7.
- Add initial migration.

**Exit criteria:** both applications run locally; API connects to the database; health check works.

## Phase 2 — Data model and validation
- Implement Complaint and Notification models.
- Implement category allowlist and central routing configuration.
- Implement Zod submission schema.
- Add reference number generator.
- Add repository/service boundaries only where useful.

**Exit criteria:** unit tests prove validation, mapping, and reference uniqueness behaviour.

## Phase 3 — Complaint API
- Implement category-list endpoint.
- Implement complaint submission endpoint.
- Save complaint and notification job in one database transaction.
- Return `201` and reference after commit.
- Add centralized error handling and rate limiting.

**Exit criteria:** API integration tests cover valid, invalid, unknown category, and database failure cases.

## Phase 4 — Email notification
- Configure Resend client.
- Create escaped HTML and plain-text templates.
- Implement recipient resolution: department To; department head + management CC.
- Implement notification worker and bounded retry handling.
- Persist attempts, state, and provider message ID.
- Add idempotency to retry sends where supported.

**Exit criteria:** tests verify exact recipient rules; a controlled test email is received by test recipients.

## Phase 5 — Guest-facing form
- Build responsive form with all required fields.
- Load categories from API.
- Add client-side validation for usability.
- Submit to API and handle loading/errors.
- Display website-only success state with reference.
- Ensure no guest confirmation email is triggered.

**Exit criteria:** frontend tests and manual mobile/desktop checks pass.

## Phase 6 — End-to-end verification
- Test all nine category routes.
- Verify management and department head are CC'd every time.
- Simulate provider failure and verify complaint remains saved.
- Test rate limiting and malformed input.
- Verify logs do not expose guest personal information or secrets.
- Run a real test using approved Peniel addresses.

**Exit criteria:** all acceptance criteria in `SCOPE.md` pass.

## Phase 7 — Deployment
- Provision managed PostgreSQL.
- Deploy API and worker as an always-on Node service.
- Configure environment secrets.
- Deploy Vite client.
- Configure production CORS origin.
- Configure and verify sender domain in Resend.
- Apply migrations using the approved production migration process.
- Submit a production smoke-test complaint to approved internal test recipients.

**Exit criteria:** production smoke test passes and Peniel confirms routing recipients.

## First implementation task

Do not begin with the form UI. First scaffold the repository and backend foundation, validate environment configuration, connect PostgreSQL, and establish the Prisma schema/migration workflow. This reduces the chance of building a frontend against an unstable API contract.
