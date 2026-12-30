# Acceptance Criteria — Measurable Requirements

Each criterion must be proven by an automated test unless marked **(manual)**. "Passed" means the test was actually run. Local results are not production readiness. Labels follow `PRD.md`; criteria that depend on an open question are marked with its ID and are not testable until it is resolved.

## AC-1 Data integrity
1. A valid complaint is persisted, with a unique reference and a hashed tracking token, before any email attempt.
2. An email-provider failure (timeout, 5xx, 4xx) never removes or rolls back a complaint or feedback record.
3. Concurrent conflicting workflow actions on one complaint: exactly one succeeds, the other gets a conflict error.
4. Migrations: row counts preserved; backfill idempotent; legacy department keys and legacy complaint categories preserved without silent remapping or fabricated history (**Q-3**, **MIG-4**).

## AC-2 Guest Portal
1. Complaint submission rejects a missing or invalid Block (values other than Elim, Bethany, Ebenezer) with a field error, on the server.
2. Client-supplied department, recipients, status, reference or timestamps are ignored.
3. Feedback can be submitted anonymously on its own page with optional contact details/rating and one of the 8 approved topics (**Q-5 / Q-5b**), returning an on-screen confirmation and reference with no feedback tracking or automatic emails (**FB-1**).
4. Tracking with a valid token returns status, guest-visible updates and the approved resolution only; tracking links remain valid while active and expire 30 days after closure or rejection (**Q-17**).
5. Tracking responses never contain internal notes, internal rejection reasons (**Q-18**), audit data, staff account ids or emails, recipient addresses, or assignment internals (asserted by field whitelist tests).
6. Expired, revoked, or regenerated-away tokens return the same generic "invalid or expired" response; legacy MD5 hashes cannot be used as secure credentials (**MIG-3**); manual lookup is replaced by secure email recovery (**Q-6**).
7. Tracking tokens never appear in application logs.
8. Guest UI contains no link to or code path that calls staff endpoints successfully.

## AC-3 Permissions (generated role × endpoint test matrix per `PERMISSIONS.md`)
1. Every cell in the matrix has a test asserting allow (2xx) or deny (403/404).
2. A department cannot list, view or act on a complaint not currently assigned to it, loses operational access immediately after reassignment (**Q-14c**), and never sees guest phone, email, or communication history (**Q-14b**).
3. Front Desk can view every complaint in full but receives 403 on assign, reassign, reject, approve, return, close and account administration, and cannot be assigned complaints (**Q-2**).
4. Departments receive 403 on guest-email endpoints, guest-visible update creation (**Q-14a**), and any transition to ASSIGNED, CLOSED or REJECTED.
5. Unauthenticated requests to staff and admin endpoints receive 401.

## AC-4 Complaint workflow (per `WORKFLOW.md`)
1. Each allowed transition T1–T8 succeeds for the permitted actor and writes status history and an audit event.
2. Every other from/to/actor combination is rejected.
3. Reject (`SUBMITTED` only, **W-1**) and return require a reason; propose requires a summary. `CLOSED` and `REJECTED` cannot be reopened (**W-2**).
4. A complaint cannot reach `CLOSED` without an `APPROVED` resolution by a Management account; Management cannot self-propose and approve a departmental resolution (**PERM-3**).
5. Reassignment closes the previous assignment and opens a new one; history shows both.
6. Front Desk and Management can add notes, post guest-visible updates, and send guest emails after `CLOSED` or `REJECTED` without reopening the complaint (**WF-4**).

## AC-5 Feedback workflow
1. Management and Front Desk can transition feedback through `NEW → REVIEWED → ACTION_REQUIRED → COMPLETED → ARCHIVED`; Management can archive directly and alone can reopen archived feedback (**W-3**, **PERM-1**, **PERM-2**).
2. Departments can view all feedback and add internal notes, but receive `403` when attempting to change feedback statuses (**PERM-2**).
3. Every feedback status change and note writes a `FeedbackActivity` row and an `AuditEvent`.

## AC-6 Communications & notifications
1. A guest email composed by Front Desk or Management creates exactly one communication record and one outbox row, even if repeated with the same idempotency key.
2. Delivery status shown to staff is queued, sent or failed; `lastGuestCommunicationAt` updates and `awaitingGuestCommunication` clears only on `SENT`.
3. `awaitingGuestCommunication` is triggered by meaningful progress/resolution events and **never** by ordinary internal notes; dismissal by Front Desk or Management is audited (**Q-8**).
4. Guests receive an automatic submission confirmation email only; no automatic progress or status emails are sent (**Q-10**).
5. Management receives new complaint notifications upon submission; the assigned department is notified only after Management approves assignment (**Q-11**).
6. **(manual)** One real email per release is received in a real inbox from the staging environment.
7. Failed notifications are visible to Management and can be manually retried by Management only (**PERM-5**); automatic worker retries remain active.
8. Management receives internal notifications when Front Desk submits a Management Attention Request (with no automatic reassignment, status/priority change, or invented SLA deadlines). Formal Management escalation endpoints and UI are removed (**`ESC-REMOVE`**), while historical database records remain intact.

## AC-7 Authentication & accounts
1. No public registration endpoint exists.
2. Management can create, activate, deactivate and reset shared accounts; each action is audited.
3. Passwords failing the policy are rejected on create, reset and change.
4. After a password reset, change or deactivation, previously issued tokens are rejected (**AUTH-1**).
5. Repeated failed logins lock the account for a configured period, and administrative password resets require a password change on next login (**AUTH-1**).

## AC-8 Audit
1. Every action listed in PRD §12 produces an audit event with account, role, action, entity and timestamp.
2. Application-level and PostgreSQL-level safeguards prevent ordinary modification or deletion of `AuditEvent` records (verified by automated DB tests); `ON DELETE RESTRICT` prevents ordinary hard deletion (**Q-13**, **C8**). Management alone can read audit logs (**PERM-5**).
3. Audit events are never returned by public endpoints.
4. Audit wording never claims an individual identity.

## AC-9 Security, reporting & configuration
1. In production, startup fails if a required secret is missing or an active department uses placeholder recipients.
2. Error responses never contain stack traces or internal messages.
3. Rate limits apply to complaint submit, feedback submit, tracking, login and guest-email send; CSP protections are configured (**Q-12**).
4. CORS allows only the configured client origin.
5. Management reporting returns complaints by status/department/block/age and feedback volume/topics/status with date-range filtering and CSV export (**Q-7**).

## AC-10 Release readiness (manual)
1. Migrations rehearsed on a production-like copy.
2. Health check passes on staging; real email verified; rollback rehearsed.
3. All open questions blocking the released features are resolved and recorded in `PRD.md`.
