> **SUPERSEDED (2026-12-15).** This document describes the v1 MVP and the current implementation only. Authoritative requirements are in `PRD.md`, `PERMISSIONS.md`, `WORKFLOW.md`, `ARCHITECTURE.md`, `DATABASE_DESIGN.md`, `MIGRATION_PLAN.md` and `ACCEPTANCE_CRITERIA.md`. Kept for historical reference.

# Project Scope, Constraints & Acceptance Criteria

## 1. MVP scope

### In scope
- Public guest complaint form (no guest login required).
- Nine configurable complaint categories with centralized server-side department routing.
- PostgreSQL persistence through Prisma (`Complaint`, `StaffAccount`, `ComplaintUpdate`, `ComplaintStatusHistory`, `Notification`).
- Unique complaint reference (`PEN-YYYYMMDD-XXXXXX`) and secure high-entropy guest tracking token (stored hashed).
- Guest tracking via secure tracking link OR manual lookup (reference + email verification).
- Four complaint statuses: `SUBMITTED`, `IN_PROGRESS`, `RESOLVED`, `CLOSED`.
- Shared departmental staff accounts and a management account with password hashing, JWT auth, and strict RBAC.
- Department dashboard (own department only), complaint detail/update view, and management dashboard (all departments).
- Guest-facing progress updates and resolution information.
- Transactional outbox + background worker sending Resend emails to:
  - Department (`To`) + department head & management (`CC`) on new complaints.
  - Guests on submission confirmation (with tracking link), meaningful status changes, progress updates, resolution, and closure.

### Out of scope
- Guest accounts or guest registration.
- Individual staff accounts or public staff registration.
- Guest-to-staff messaging / live chat.
- Guest resolution approval or reopening workflows.
- Urgency selection or automatic urgency classification.
- Analytics dashboards, reporting, or AI classification.
- File/photo uploads.
- WhatsApp, SMS, Slack, or push notifications.
- Multi-property support.

## 2. Constraints

- Department names and recipient addresses are configurable via environment variables / central routing config.
- `.example` email addresses cannot receive real email; production requires a verified Resend sender domain.
- Management recipients must be configurable as a list.
- No secrets or production staff credentials may be committed to source control.
- Guests must never see internal staff details, other guests' complaints, or internal-only data.

## 3. Definition of done

- [x] Guest can load and complete the complaint form on mobile and desktop.
- [x] All required fields are validated in the browser and on the server with Zod.
- [x] Unknown categories are rejected; routing is server-controlled.
- [x] Valid submission creates complaint, status history, and outbox notification(s) atomically.
- [x] Guest receives on-screen reference + tracking link and a confirmation email with the tracking link.
- [x] Guest can track complaint via secure token link or manual reference + email lookup without leaking existence.
- [x] Staff can log in with shared departmental or management credentials.
- [x] Department accounts can only view/update their own department's complaints; management can view/manage all.
- [x] Staff/management can add guest-facing progress updates, mark `RESOLVED` with resolution notes, and management can mark `CLOSED`.
- [x] Meaningful updates/status changes queue asynchronous guest email notifications.
- [x] Automated tests cover submission, routing, auth, RBAC isolation, tracking security, status transitions, updates, outbox/retries, and frontend flows.
