# Product Requirements Document (PRD) — Authoritative

**Product:** Peniel Guest Complaints & Feedback Management System
**Status:** Requirements baseline v2.2 (2026-12-15, aligned with `DECISION_REGISTER.md` v2.2). Supersedes PRD v1 (MVP "submission & notification only") and `docs/SCOPE.md`.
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

**[C]** No public staff registration. No individual employee accounts. No guest-selected urgency or priority field (**Q-15**). No automatic deletion or anonymisation in v1 (**Q-13**). No advanced analytics, staff performance rankings, or automated SLA reporting in v1 (**Q-7**, **Q-9**). **[R]** No uploads, SMS/WhatsApp, AI classification, multi-property support, Redis/queues, or microservices. *(Historical note: the earlier **[R]** recommendation "No chat" is superseded solely for complaint-scoped internal staff conversation by **COMM-1 / COMM-2 [C]**; see `DECISION_REGISTER.md`.)*

## 4. Users and roles

| Role | Description | Source |
|---|---|---|
| Guest | Unauthenticated public user | [C] |
| MANAGEMENT | Shared account(s) with full operational oversight and administration | [C] |
| FRONT_DESK | Shared account; full complaint visibility; guest communication | [C] |
| DEPARTMENT | One shared account per department; works on assigned complaints | [C] |

Detailed access rules are in `PERMISSIONS.md`.

## 5. Departments

**[C]** Target department list (11 organisational departments):

PPCM (People, Process and Culture Management) · Operations · IT · Security · Accounts · Audit · Food and Beverage · Laundry · Housekeeping · Facility · Front Desk

- **[C]** **PPCM** means **People, Process and Culture Management** (**Q-1**). PPCM and Audit are ordinary operational departments with the same baseline permissions as other departments.
- **[C]** Front Desk remains in the 11-department organisational list but is **not** an assignable operational department (`isAssignable = false`, **Q-2**). Its permissions come from the `FRONT_DESK` staff role.
- **[E]** Legacy department keys in code and data: `MAINTENANCE, HOUSEKEEPING, RESERVATIONS, FINANCE, OPERATIONS, SECURITY, FACILITIES`.
- **[C]** Legacy departments and original legacy complaint categories are preserved without silent mapping (**Q-3**). Open legacy complaints are manually reviewed and reassigned by Management; closed and rejected historical complaints are not altered merely to fit new categories.
- **[C]** Departments are stored in a `Department` database model with `isActive` and `isAssignable` properties (**TECH-1**).
- **[E]** Department and department-head email addresses live in one server-side configuration and are never exposed to the client.

### 5.1 Approved Complaint Categories & Suggested Departments **[C, Q-4]**

Categories **suggest** a department only; they never auto-assign. Management retains final assignment and reassignment authority. Staff conduct complaints always suggest **PPCM** regardless of the employee's department.

| Complaint category | Suggested department |
|---|---|
| Room Cleanliness & Housekeeping | Housekeeping |
| Maintenance & Facilities | Facility |
| Food & Dining | Food and Beverage |
| Laundry Services | Laundry |
| Staff Conduct & Professionalism | PPCM |
| Security & Safety | Security |
| Internet & Technology | IT |
| Billing & Payments | Accounts |
| Reservations & Accommodation | Operations |
| General Service & Operations | Operations |
| Suspected Irregularities | Audit |
| Other / Not Listed | None (Management review) |

## 6. Guest Portal

### 6.1 Complaint submission

| Field | Rule | Source |
|---|---|---|
| Full name | Required, trimmed, 2–100 chars | [E] |
| Apartment/room number | Required, ≤30 chars | [E] |
| **Block** | Required for new complaints; one of **Elim, Bethany, Ebenezer**; validated on the server | [C] |
| Phone | Required, 7–20 chars, ≥7 digits | [E] |
| Email | Required, valid, ≤254 | [E] |
| Category | Required; must match one of the 12 approved server categories (§5.1) | [C, Q-4] |
| Subject | Required, 3–150 | [E] |
| Description | Required, 10–3000, plain text | [E] |

- **[C]** Legacy complaints may keep a null Block.
- **[E]** The server never trusts client-supplied department, recipient, reference, status or timestamp values.
- **[E]** On success the website shows a confirmation with the reference number and a secure tracking link. The confirmation means *saved*, not *emailed*.
- **[E]** IP rate limiting, body size limit and safe error messages.

### 6.2 Feedback submission

- **[C]** A dedicated Feedback page, separate from complaints, with its own data model, lifecycle, activity history and staff section.
- **[C]** Feedback kinds: general feedback, suggestions, compliments. Approved controlled feedback topics (8, **Q-5 / Q-5b**): **Facilities, Accommodation, Food, Staff, Services, Security, Overall Experience, Other**. Feedback topics do **not** automatically assign feedback to departments.
- **[C]** Anonymous feedback is allowed. Contact details (name, email, phone), room/block and rating are optional (**Q-5**).
- **[C]** Guests receive an on-screen confirmation and unique feedback reference. No feedback tracking portal, tracking link, or automatic progress emails (**FB-1**).

### 6.3 Complaint tracking

- **[C]** Tracking uses secure, unpredictable bearer tokens for now, protected against exposure through logs, referrers, and other avoidable leakage, alongside Content Security Policy protections (**Q-6 / Q-12**). A reference number alone is never authentication.
- **[C]** Tracking links remain valid while complaints are active and **expire 30 days after closure or rejection** (**Q-17**).
- **[C]** **Management alone** can revoke and regenerate tracking tokens; regenerating a token invalidates the previous token. Front Desk and Departments cannot manage tracking tokens (**PERM-4**, updated Phase S4H-2).
- **[C]** Guests see status, guest-visible updates and the approved resolution only. Internal notes, internal rejection reasons (**Q-18**), audit records, staff identities beyond role labels, and assignment internals are never exposed.
- **[C]** Replace manual reference + email lookup with **secure tracking-link recovery by email** (**Q-6**).
- **[C]** Legacy MD5 tracking hashes are preserved but never treated as modern secure credentials; guests require a new secure tracking link via the approved recovery process (**MIG-3**).
- **[R]** Submit the token in a request body (`POST /api/v1/tracking/view`), not the URL path, so it cannot appear in access logs (audit finding S1).

## 7. Staff Portal

- **[C]** Separate, authenticated area. No staff links or data in the Guest Portal.
- **[C]** Dashboards: Management, Front Desk, department, feedback, guest communication, reporting and administration.
- Management dashboard **[C]**: review queue (SUBMITTED), resolutions awaiting approval, all complaints, feedback, accounts, configuration.
- Front Desk dashboard **[C]**: all complaints, internal notifications of departmental updates, complaints awaiting guest communication, last communication date, communication history, and Management attention requests.
- Department dashboard **[C]**: complaints currently assigned to the department; feedback.
- Reporting **[C, Q-7]** (Management): complaints by status, department, block, and age; feedback volume, topics, and status distribution; date-range filtering; and CSV export. Excludes advanced analytics, staff performance rankings, and automated SLA reporting in v1.

## 8. Complaint workflow (summary)

**[C]** `SUBMITTED → ASSIGNED → IN_PROGRESS → RESOLUTION_SUBMITTED → CLOSED`, plus `REJECTED`. Management assigns, reassigns, rejects (with a recorded reason), approves or returns resolutions, and closes. Departments start work, communicate internally via the complaint **Internal Conversation** (`ComplaintMessage`), and propose resolutions (new private `ComplaintUpdate` `INTERNAL` notes are retired per **COMM-7**). Full rules are in `WORKFLOW.md`.

## 9. Feedback workflow (summary)

**[C]** Separate lifecycle: `NEW → REVIEWED → ACTION_REQUIRED → COMPLETED → ARCHIVED` (**W-3**). Management and Front Desk change statuses; Management can archive directly and alone can reopen archived feedback; departments view feedback and add internal notes only (**PERM-1 / PERM-2**). Compliments and suggestions are never forced through complaint resolution. Details are in `WORKFLOW.md`.

## 10. Communications and notifications

### 10.1 Guest communication
- **[C]** Front Desk and Management can compose and send custom emails to the guest about a complaint (including after `CLOSED` or `REJECTED`, without reopening the complaint, **WF-4**) and review communication history.
- **[C]** Departments cannot email guests.
- **[C]** Internal rejection reasons are private; guest-facing explanations must be written separately as guest-visible updates or guest communications (**Q-18**).
- **[C]** The system tracks `lastGuestCommunicationAt` and an `awaitingGuestCommunication` flag visible to Front Desk and Management (**Q-8**): meaningful progress updates or resolution events can trigger it; **ordinary internal notes must not trigger it**; successful guest communication clears it; Front Desk or Management can dismiss it when unnecessary (audited).
- **[C, ESC-REMOVE]** No formal Peniel complaint-resolution SLA exists, and Management formal escalation/acknowledgement has been removed (**`ESC-REMOVE`**, superseding **Q-9**). Front Desk may send **Management Attention Requests** as an internal intervention mechanism (not a status or priority change), notifying Management without automatic reassignment, disciplinary action, invented deadlines, or guest-facing resolution promises. Historical `Complaint.escalation*` database fields and `INTERNAL_COMPLAINT_ESCALATED` notification records remain retained non-destructively as deprecated history.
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

### 10.4 Staff Communication Workspace **[C, Phase S2 & S5B–S5D — COMM-1 to COMM-7]**
- **[C, COMM-1]** On the Staff Complaint Details page, provide one floating **Messages** launcher opening a compact, Apple-inspired floating communication panel styled with the Botanical Alabaster design system and minimal controls. The panel contains two distinct sections: **Internal Conversation** and **Guest Email**.
- **[C, COMM-2]** **Internal Conversation:** One shared, WhatsApp-like conversation per complaint where `MANAGEMENT`, `FRONT_DESK`, and the currently assigned `DEPARTMENT` participate according to their permissions, supporting short conversational messages, replies, and persistent history. Messages are attributable to shared staff accounts and roles (never individual employees) and must **never** send guest emails or trigger `awaitingGuestCommunication` (**Q-8**, **Q-10**).
- **[C, COMM-3]** **Assignment-period visibility (backend-enforced):** `MANAGEMENT` and `FRONT_DESK` view the complete conversation history across all assignments. The currently assigned `DEPARTMENT` sees only messages created during its **own active assignment period**. Upon reassignment, the previous department loses access, and the newly assigned department cannot view messages from prior assignment periods.
- **[C, COMM-4 / COMM-7]** **Distinction across communication & history record types:**
  1. **Internal Conversation (`ComplaintMessage`):** Sole channel for new staff-to-staff complaint discussion inside the floating **Messages** workspace.
  2. **Historical private internal notes (`ComplaintUpdate`, `INTERNAL`):** Creation is retired (**COMM-7**) in both UI and `addComplaintProgressUpdate()`. Existing historical rows remain preserved read-only under existing privacy boundaries.
  3. **Guest-visible tracking updates (`ComplaintUpdate`, `GUEST_VISIBLE`):** Active for `MANAGEMENT` and `FRONT_DESK` only (including `CLOSED`/`REJECTED` per **WF-4** and **Q-18** rejection explanations); shown on the guest tracking page without sending an automatic email.
  4. **Management Attention Requests:** Active Front Desk → Management internal intervention notes created via `requestManagementAttention()` (`[Management Attention Request]` prefix), displayed solely inside `ManagementAttentionPanel` for `MANAGEMENT` and `FRONT_DESK`. Separate from removed formal escalation.
  5. **Guest Email (`GuestCommunication`):** Separate section inside the floating **Messages** panel; strictly `MANAGEMENT` and `FRONT_DESK` only.
  6. **Feedback internal notes (`FeedbackActivity`):** Separate feedback feature; completely unaffected by **COMM-7**.
- **[C, COMM-5]** **Guest Email:** Remains a separate section inside the same floating panel, reusing existing composition, history, validation, idempotency, and outbox notification behaviour. Accessible strictly to `MANAGEMENT` and `FRONT_DESK`; `DEPARTMENT` never sees Guest Email controls, history, or guest contact information (**Q-14b**).
- **[C, COMM-6]** **Automatic updates:** Use lightweight HTTP polling only while the panel is open and the browser tab is visible, preserving unsent drafts during refreshes. No WebSockets, Redis, or additional real-time infrastructure.

## 11. Authentication and account management

- **[C]** Shared accounts per department or role, each with unique credentials. No public registration.
- **[C]** Management controls provisioning, activation, deactivation and password resets.
- **[C]** Strong password policy **[E]**: ≥12 characters with upper case, lower case, a digit and a symbol.
- **[C]** Secure password rotation, session revocation on password change/reset/deactivation, login lockout after repeated failures, and forced password change after administrative reset (**AUTH-1**).
- **[C]** Backend-enforced role and department permissions.
- **[E]** JWT bearer authentication, 12h expiry, account re-checked on every request.
- **[C]** Use bearer-token authentication for now with CSP and `AUTH-1` session revocation; `httpOnly` cookie authentication can be reconsidered when shared custom-domain infrastructure supports it (**Q-12**).

## 12. Audit history and data retention

- **[C]** Audit records identify the **shared account and role**, the action, the record and the timestamp. They never claim to identify an individual employee.
- **[C]** Covered actions: submission, review, assignment and reassignment, status transitions, internal notes, proposed resolutions, approvals and returns, rejections, guest emails, Management attention requests (and historical escalation records), feedback actions, account administration and login events.
- **[C]** Audit records are never exposed to guests.
- **[C]** No ordinary hard deletion and no automatic deletion or anonymisation in v1 (**Q-13**). Controlled PII anonymisation remains supported at the backend/database policy level while preserving audit records and operational history *(not exposed as a Staff Portal UI control per Phase S4G)*.
- **[C]** Audit records are protected against ordinary modification and deletion via **both application-level and PostgreSQL-level safeguards** (tested), without claiming database triggers prevent privileged database administrators from modifying records (**PERM-5 / C8**).
- **[C]** Management alone can view audit logs (**PERM-5**).
- **[Q-13b]** Automated retention rules must wait for Peniel's formal retention policy and applicable data-protection requirements.

## 13. Security, privacy and architecture expectations

Summarised here; normative detail is in `ARCHITECTURE.md` and `ACCEPTANCE_CRITERIA.md`.
- **[C]** Preserve Node.js/Express, PostgreSQL/Prisma, React/Vite (JavaScript/JSX, no TypeScript), the transactional outbox and Resend. No Redis, microservices or new infrastructure without a demonstrated need.
- **[E]** Server-side validation everywhere; secrets only in environment; CORS restricted to the client origin; Helmet; rate limiting.
- **[C]** Internal notes never reach guest responses or guest emails.
- **[C]** Local test results are not evidence of production readiness.

## 14. Remaining Open Decisions (see `DECISION_REGISTER.md` v2.2)

*All core product, routing, workflow, permission, tracking, reporting, and legacy-handling decisions (`Q-1` through `Q-18`, `W-1`–`W-3`, `WF-4`, `PERM-1`–`PERM-5`, `FB-1`, `MIG-1`/`MIG-3`/`MIG-4`, `TECH-1`, `DB-1`, `AUTH-1`) are now approved **[C]**.*

| ID | Question / Gated Item | Blocks |
|---|---|---|
| Q-13b | Peniel's formal data-retention periods for automated retention rules (no automatic deletion/anonymisation in v1) | Post-v1 automated retention |
| MIG-2 (Redaction) | Dry-run audit of historical `Notification.payload` rows is approved; actual redaction requires review and explicit approval of the dry-run report | Historical payload redaction |
| TECH-2 | Inspect existing frontend routing first; adopt `react-router-dom` only if a documented technical need justifies it | Phase 7/8 frontend routing |
| PROD-ENV | Production email addresses for the 10 assignable departments and read-only production DB preflight | Production launch |
| ESCALATION-THRESHOLD | *(Superseded by `ESC-REMOVE`)* Formal escalation removed; no internal escalation threshold planned | — |
| ALERT-MECHANISM | Technical choice of email outbox vs `StaffAlert` table (or both) for internal Front Desk / Management notifications | Phase 4/6 notification design |
| COMM-S3-DESIGN | Technical design of `ComplaintMessage` (assignment-period linkage, reassignment-history filtering incl. legacy complaints, idempotency, retention/audit, terminal-state rules, and polling endpoint design) | Phase S3 backend & schema design |
