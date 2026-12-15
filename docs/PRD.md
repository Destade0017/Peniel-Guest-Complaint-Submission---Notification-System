# Product Requirements Document (PRD) — Authoritative

**Product:** Peniel Guest Complaints & Feedback Management System
**Status:** Requirements baseline v2.0 (2026-12-15). Supersedes PRD v1 (MVP "submission & notification only") and `docs/SCOPE.md`.
**Companion documents:** `PERMISSIONS.md`, `WORKFLOW.md`, `ARCHITECTURE.md`, `DATABASE_DESIGN.md`, `MIGRATION_PLAN.md`, `ACCEPTANCE_CRITERIA.md`.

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
- **[C]** Front Desk is a **role**. Whether it is also an **assignable department** is **[Q-2]**.
- **[E]** Legacy department keys in code and data: `MAINTENANCE, HOUSEKEEPING, RESERVATIONS, FINANCE, OPERATIONS, SECURITY, FACILITIES`.
- **[C]** Legacy departments are not silently mapped. Historical assignments are preserved. The mapping is **[Q-3]**; the procedure is in `MIGRATION_PLAN.md`.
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
- **[C]** Feedback kinds: general feedback, suggestions, compliments. Topics include facilities, accommodation, food, staff and services.
- **[C]** Block is **not assumed** mandatory for feedback. Which fields are optional or required (name, contact details, room, block, rating, anonymous allowed) is **[Q-5]**.
- **[R]** The guest sees an on-screen confirmation with a feedback reference. No feedback tracking.

### 6.3 Complaint tracking

- **[C]** Tracking uses secure, unguessable tokens. A reference number alone is never authentication.
- **[C]** Tokens can expire and can be revoked or regenerated by authorised staff.
- **[C]** Guests see status, guest-visible updates and the approved resolution only. Internal notes, audit records, staff identities beyond role labels, and assignment internals are never exposed.
- **[E]** Tokens are 256-bit, stored only as SHA-256 hashes, with a default 90-day expiry.
- **[Q-6]** Whether the existing **reference + email** manual lookup is kept, replaced or removed.
- **[R]** Submit the token in a request body, not the URL path, so it cannot appear in access logs (audit finding S1).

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

### 10.2 Automatic guest emails (conflict, needs decision)
- **[E]** Current code automatically emails guests on submission (confirmation and tracking link), every status change, and every progress update, including updates posted by departments.
- **[C]** Departments must not email guests. Automatic emails triggered by a department's action therefore **conflict** with confirmed rules and must not continue in the new workflow.
- **[Q-10]** Which automatic guest emails, if any, remain (for example the submission confirmation and the closure notice).

### 10.3 Internal notifications
- **[E]** New complaint email: department in To, department head and all management recipients in CC, sent from the outbox after commit.
- **[C]** With Management-approved assignment, **who is emailed at submission versus at assignment** is **[Q-11]**.
- **[C]** Front Desk receives internal notifications when departments submit updates. **[R]** In-app alerts first; email optional.
- **[E]** Emails are never sent before the record is saved. An email-provider failure never loses a complaint.

## 11. Authentication and account management

- **[C]** Shared accounts per department or role, each with unique credentials. No public registration.
- **[C]** Management controls provisioning, activation, deactivation and password resets.
- **[C]** Strong password policy **[E]**: ≥12 characters with upper case, lower case, a digit and a symbol.
- **[C]** Secure password rotation. **[R]** Rotation or reset invalidates existing sessions.
- **[C]** Backend-enforced role and department permissions.
- **[E]** JWT bearer authentication, 12h expiry, account re-checked on every request.
- **[R]** Login lockout after repeated failures, forced password change after reset, httpOnly-cookie sessions (**[Q-12]**).

## 12. Audit history and data retention

- **[C]** Audit records identify the **shared account and role**, the action, the record and the timestamp. They never claim to identify an individual employee.
- **[C]** Covered actions: submission, review, assignment and reassignment, status transitions, internal notes, proposed resolutions, approvals and returns, rejections, guest emails, escalation requests, feedback actions, account administration and login events.
- **[C]** Audit records are never exposed to guests.
- **[R]** Append-only (no edit or delete via the application).
- **[Q-13]** Retention periods for complaints, feedback, guest personal data and audit records, and whether deletion or anonymisation is ever required.

## 13. Security, privacy and architecture expectations

Summarised here; normative detail is in `ARCHITECTURE.md` and `ACCEPTANCE_CRITERIA.md`.
- **[C]** Preserve Node.js/Express, PostgreSQL/Prisma, React/Vite (JavaScript/JSX, no TypeScript), the transactional outbox and Resend. No Redis, microservices or new infrastructure without a demonstrated need.
- **[E]** Server-side validation everywhere; secrets only in environment; CORS restricted to the client origin; Helmet; rate limiting.
- **[C]** Internal notes never reach guest responses or guest emails.
- **[C]** Local test results are not evidence of production readiness.

## 14. Open business decisions (must be answered before the related build phase)

| ID | Question | Blocks |
|---|---|---|
| Q-1 | What is PPCM, and which categories route to PPCM, IT, Audit, Food and Beverage and Laundry? | Routing config, seed |
| Q-2 | Is Front Desk also an assignable department (e.g. check-in issues)? | Department seed, permissions |
| Q-3 | Mapping for legacy keys MAINTENANCE, RESERVATIONS, FINANCE, FACILITIES, and for open complaints that use them | Migration |
| Q-4 | Does the guest category list change, and what is the category → suggested department mapping? | Routing config |
| Q-5 | Feedback fields: anonymous allowed? Contact, room or block required? Rating? Final topic list? | Feedback model |
| Q-6 | Keep, replace or remove manual reference + email tracking lookup? | Tracking API |
| Q-7 | Reporting scope for this release | Reporting |
| Q-8 | Definition of "awaiting guest communication" | Front Desk queue |
| Q-9 | What Management does with an escalation request; any response-time policy? | Escalation |
| Q-10 | Which automatic guest emails remain (confirmation, closure, rejection, none)? | Notifications |
| Q-11 | At submission, who is emailed (Management only, or suggested department too)? Is To/CC = department/head/management applied at assignment? | Notifications |
| Q-12 | Session storage: keep the bearer token in localStorage or move to an httpOnly cookie? | Auth |
| Q-13 | Data retention and deletion policy | Schema delete rules |
| Q-14 | Can departments publish guest-visible updates, or only Front Desk and Management? May departments see guest contact details and communication history? Does a department keep read-only access after reassignment away? | Permissions |
| Q-15 | Re-confirm: no urgency/priority field in this release | Form |
| Q-16 | Existing SUBMITTED complaints at cut-over: send back to Management review or treat as already assigned? | Migration |
| Q-17 | Tracking token lifetime after closure or rejection | Tracking |
| Q-18 | Should the guest see the rejection reason? | Tracking, emails |
