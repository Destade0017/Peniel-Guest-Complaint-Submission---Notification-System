# Product Requirements Document (PRD) — Authoritative

**Product:** Peniel Guest Complaints & Feedback Management System
**Status:** Requirements baseline v2.1 (2026-12-15, aligned with `DECISION_REGISTER.md`). Supersedes PRD v1 (MVP "submission & notification only") and `docs/SCOPE.md`.
**Companion documents:** `DECISION_REGISTER.md`, `PERMISSIONS.md`, `WORKFLOW.md`, `ARCHITECTURE.md`, `DATABASE_DESIGN.md`, `MIGRATION_PLAN.md`, `ACCEPTANCE_CRITERIA.md`.

## 0. How to read this document

Every requirement carries one label:

| Label | Meaning |
|---|---|
| **[C]** Confirmed | Explicitly decided by the product owner. Must be implemented. |
| **[E]** Existing | Already implemented and verified in the audit; preserved unless a [C] item changes it. |
| **[R]** Recommended | Engineering recommendation. **Not approved** until moved to [C]. |
| **[Q-n]** Open | Unresolved business decision. See §14. Do not implement a guess. |

If this document conflicts with code, the code is wrong unless the item is [R] or [Q]. If it conflicts with another document, this PRD wins for product rules, `PERMISSIONS.md` wins for access rules and `WORKFLOW.md` wins for state transitions.

## 1. Product overview

Peniel Serviced Apartments needs one system where guests report complaints and give feedback, and staff manage complaints through a Management-controlled workflow to an approved resolution.

- **[C]** Two distinct experiences on one backend and one database:
  - **Public Guest Portal:** complaint submission, feedback submission, secure complaint tracking.
  - **Internal Staff Portal:** authenticated access for Management, Front Desk and departments.
- **[C]** Guests never access staff functionality and never need staff accounts.

## 2. Goals

1. Every valid complaint and feedback item is persisted before any notification is attempted. **[E][C]**
2. Management reviews every new complaint and approves its assignment to a department. **[C]**
3. Departments work only on complaints assigned to them and propose resolutions; only Management closes. **[C]**
4. Front Desk owns guest communication, with full complaint visibility but no administrative powers. **[C]**
5. Guests can follow progress securely without seeing internal discussion. **[C]**
6. Every staff action is attributable to the shared account and role that performed it. **[C]**

## 3. Non-goals (this release)

**[C]** No public staff registration. No individual employee accounts. **[R]** No chat, uploads, SMS/WhatsApp, AI classification, multi-property support, urgency selection or classification, Redis/queues or microservices. (Urgency exclusion carried over from v1 **[E]**; re-confirm in **[Q-15]**.)

## 4. Users and roles

| Role | Description | Source |
|---|---|---|
| Guest | Unauthenticated public user | [C] |
| MANAGEMENT | Shared account(s) with full operational oversight and administration | [C] |
| FRONT_DESK | Shared account; full complaint visibility; guest communication | [C] |
| DEPARTMENT | One shared account per department; works on assigned complaints | [C] |

Detailed access rules are in `PERMISSIONS.md`.

## 5. Departments

**[C]** Target department list (display names):

PPCM · Operations · IT · Security · Accounts · Audit · Food and Beverage · Laundry · Housekeeping · Facility · Front Desk

- **[C]** The meaning of "PPCM" and its routing categories are **not** defined here. See **[Q-1]**.
- **[C]** Front Desk remains in the organisational department list but is **not** an assignable operational department (`isAssignable = false`, **Q-2**). Its permissions come from the `FRONT_DESK` staff role.
- **[E]** Legacy department keys in code and data: `MAINTENANCE, HOUSEKEEPING, RESERVATIONS, FINANCE, OPERATIONS, SECURITY, FACILITIES`.
- **[C]** Legacy departments are not silently mapped. Historical assignments are preserved. The mapping is **[Q-3]**; the procedure is in `MIGRATION_PLAN.md`.
- **[C]** Departments are stored in a `Department` database model with `isActive` and `isAssignable` properties (**TECH-1**).
- **[E]** Department and department-head email addresses live in one server-side configuration and are never exposed to the client.

## 6. Guest Portal

### 6.1 Complaint submission

| Field | Rule | Source |
|---|---|---|
| Full name | Required, trimmed, 2–100 chars | [E] |
| Apartment/room number | Required, ≤30 chars | [E] |
| **Block** | Required for new complaints; one of **Elim, Bethany, Ebenezer**; validated on the server | [C] |
| Phone | Required, 7–20 chars, ≥7 digits | [E] |
| Email | Required, valid, ≤254 | [E] |
| Category | Required; must match a server-approved category | [E] (list may change, [Q-4]) |
| Subject | Required, 3–150 | [E] |
| Description | Required, 10–3000, plain text | [E] |

- **[C]** Legacy complaints may keep a null Block.
- **[E]** The server never trusts client-supplied department, recipient, reference, status or timestamp values.
- **[E]** On success the website shows a confirmation with the reference number and a secure tracking link. The confirmation means *saved*, not *emailed*.
- **[E]** IP rate limiting, body size limit and safe error messages.

### 6.2 Feedback submission

- **[C]** A dedicated Feedback page, separate from complaints, with its own data model, lifecycle, activity history and staff section.
- **[C]** Feedback kinds: general feedback, suggestions, compliments. Uses a controlled feedback topic list covering facilities, accommodation, food, staff, services and other (**Q-5**; exact final topic list confirmation under **[Q-5b]**).
- **[C]** Anonymous feedback is allowed. Contact details (name, email, phone), room/block and rating are optional (**Q-5**).
- **[R]** The guest sees an on-screen confirmation with a feedback reference. No feedback tracking (**FB-1**).

### 6.3 Complaint tracking

- **[C]** Tracking uses secure, unguessable tokens. A reference number alone is never authentication.
- **[C]** Tokens can expire and can be revoked or regenerated by authorised staff.
- **[C]** Guests see status, guest-visible updates and the approved resolution only. Internal notes, audit records, staff identities beyond role labels, and assignment internals are never exposed.
- **[E]** Tokens are 256-bit, stored only as SHA-256 hashes, with a default 90-day expiry.
- **[C]** Replace manual reference + email lookup with **secure tracking-link recovery by email** (**Q-6**).
- **[R]** Submit the token in a request body, not the URL path, so it cannot appear in access logs (audit finding S1).
- **[Q-17]** Tracking-token lifetime after closure or rejection (currently 90 days from submission **[E]**).

## 7. Staff Portal

- **[C]** Separate, authenticated area. No staff links or data in the Guest Portal.
- **[C]** Dashboards: Management, Front Desk, department, feedback, guest communication, reporting and administration.
- Management dashboard **[C]**: review queue (SUBMITTED), resolutions awaiting approval, all complaints, feedback, accounts, configuration.
- Front Desk dashboard **[C]**: all complaints, internal notifications of departmental updates, complaints awaiting guest communication, last communication date, communication history, escalation requests.
- Department dashboard **[C]**: complaints currently assigned to the department; feedback.
- Reporting **[C]** (scope per **[Q-7]**). **[R]** Initial reporting = counts by status, department, block and age.

## 8. Complaint workflow (summary)

**[C]** `SUBMITTED → ASSIGNED → IN_PROGRESS → RESOLUTION_SUBMITTED → CLOSED`, plus `REJECTED`. Management assigns, reassigns, rejects (with a recorded reason), approves or returns resolutions, and closes. Departments start work, add internal notes and propose resolutions. Full rules are in `WORKFLOW.md`.

## 9. Feedback workflow (summary)

**[C]** Separate lifecycle, proposed `NEW → REVIEWED → ACTION_REQUIRED → COMPLETED → ARCHIVED`. Compliments and suggestions are never forced through complaint resolution. Details and open points are in `WORKFLOW.md`.

## 10. Communications and notifications

### 10.1 Guest communication
- **[C]** Front Desk and Management can compose and send custom emails to the guest about a complaint and review communication history.
- **[C]** Departments cannot email guests.
- **[C]** The system shows the last guest communication date and identifies complaints awaiting guest communication. The definition of "awaiting" is **[Q-8]**.
- **[C]** Front Desk can request Management escalation. What happens after the request is **[Q-9]**.
- **[R]** Sends are idempotent (one email per compose action), use the existing outbox with retries, and show *queued / sent / failed*, never "delivered".

### 10.2 Automatic guest emails **[C]**
- **[C]** Keep automatic **submission confirmation** email to guests (with the tracking link) (**Q-10**).
- **[C]** Stop all automatic progress and status emails. Front Desk and Management handle all subsequent guest communication (**Q-10**).

### 10.3 Internal notifications **[C]**
- **[C]** Management receives new complaint notifications upon submission (**Q-11**).
- **[C]** The assigned department is notified only after Management approves assignment (**Q-11**).
- **[C]** Front Desk receives internal notifications when departments submit updates. **[R]** In-app alerts first; email optional.
- **[C]** Notifications may relate to a complaint, a feedback record, or neither for account-related events (**DB-1**).
- **[E]** Emails are never sent before the record is saved. An email-provider failure never loses a complaint.

## 11. Authentication and account management

- **[C]** Shared accounts per department or role, each with unique credentials. No public registration.
- **[C]** Management controls provisioning, activation, deactivation and password resets.
- **[C]** Strong password policy **[E]**: ≥12 characters with upper case, lower case, a digit and a symbol.
- **[C]** Secure password rotation, session revocation on password change/reset/deactivation, login lockout after repeated failures, and forced password change after administrative reset (**AUTH-1**).
- **[C]** Backend-enforced role and department permissions.
- **[E]** JWT bearer authentication, 12h expiry, account re-checked on every request.
- **[Q-12]** Session storage: keep JWT bearer in `localStorage` or move to an `httpOnly` cookie.

## 12. Audit history and data retention

- **[C]** Audit records identify the **shared account and role**, the action, the record and the timestamp. They never claim to identify an individual employee.
- **[C]** Covered actions: submission, review, assignment and reassignment, status transitions, internal notes, proposed resolutions, approvals and returns, rejections, guest emails, escalation requests, feedback actions, account administration and login events.
- **[C]** Audit records are never exposed to guests.
- **[C]** No ordinary hard deletion. Preserve audit and history records (`ON DELETE RESTRICT`). Support controlled anonymisation of guest personal information (**Q-13**).
- **[R]** Append-only audit events (no edit or delete via the application).
- **[Q-13b]** Retention periods for complaints, feedback, guest personal data and audit records remain undecided.

## 13. Security, privacy and architecture expectations

Summarised here; normative detail is in `ARCHITECTURE.md` and `ACCEPTANCE_CRITERIA.md`.
- **[C]** Preserve Node.js/Express, PostgreSQL/Prisma, React/Vite (JavaScript/JSX, no TypeScript), the transactional outbox and Resend. No Redis, microservices or new infrastructure without a demonstrated need.
- **[E]** Server-side validation everywhere; secrets only in environment; CORS restricted to the client origin; Helmet; rate limiting.
- **[C]** Internal notes never reach guest responses or guest emails.
- **[C]** Local test results are not evidence of production readiness.

## 14. Open business decisions (see `DECISION_REGISTER.md` for full status & recommended defaults)

*Approved on 2026-12-15 (moved to [C]): Q-2, Q-5 (core fields), Q-6, Q-10, Q-11, Q-13 (no hard deletes + controlled anonymisation), Q-14a/b/c, Q-16, TECH-1, DB-1, AUTH-1, MIG-1.*

| ID | Question | Blocks |
|---|---|---|
| Q-1 | What is PPCM, and which categories route to PPCM, IT, Audit, Food and Beverage and Laundry? | Routing config |
| Q-3 | Mapping for legacy keys MAINTENANCE, RESERVATIONS, FINANCE, FACILITIES, and for open complaints that use them | Backfill (if scripted) |
| Q-4 | Does the guest category list change, and what is the category → suggested department mapping? | Routing config |
| Q-5b | Confirm the controlled feedback topic list | Feedback config |
| Q-7 | Reporting scope for this release | Reporting |
| Q-8 | Definition of "awaiting guest communication" | Front Desk queue |
| Q-9 | What Management does with an escalation request; any response-time policy? | Escalation |
| Q-12 | Session storage: keep the bearer token in localStorage or move to an httpOnly cookie? | Auth |
| Q-13b | Data retention periods for complaints, feedback, guest PII and audit records | Retention policy |
| Q-15 | Re-confirm: no urgency/priority field in this release | Form |
| Q-17 | Tracking token lifetime after closure or rejection | Tracking |
| Q-18 | Should the guest see the rejection reason? | Tracking, emails |
