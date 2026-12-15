# Acceptance Criteria — Measurable Requirements

Each criterion must be proven by an automated test unless marked **(manual)**. "Passed" means the test was actually run. Local results are not production readiness. Labels follow `PRD.md`; criteria that depend on an open question are marked with its ID and are not testable until it is resolved.

## AC-1 Data integrity
1. A valid complaint is persisted, with a unique reference and a hashed tracking token, before any email attempt.
2. An email-provider failure (timeout, 5xx, 4xx) never removes or rolls back a complaint or feedback record.
3. Concurrent conflicting workflow actions on one complaint: exactly one succeeds, the other gets a conflict error.
4. Migrations: row counts preserved; backfill idempotent; legacy department keys unchanged unless mapped per approved Q-3.

## AC-2 Guest Portal
1. Complaint submission rejects a missing or invalid Block (values other than Elim, Bethany, Ebenezer) with a field error, on the server.
2. Client-supplied department, recipients, status, reference or timestamps are ignored.
3. Feedback can be submitted anonymously on its own page with optional contact details/rating and a controlled topic, and is stored separately from complaints (**Q-5**).
4. Tracking with a valid token returns status, guest-visible updates and the approved resolution only.
5. Tracking responses never contain internal notes, audit data, staff account ids or emails, recipient addresses, or assignment internals (asserted by field whitelist tests).
6. Expired, revoked or regenerated-away tokens return the same generic "invalid or expired" response; manual reference+email lookup is replaced by secure tracking-link recovery by email without leaking complaint existence (**Q-6**).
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
3. Reject and return require a reason; propose requires a summary.
4. A complaint cannot reach CLOSED without an APPROVED resolution by a Management account.
5. Reassignment closes the previous assignment and opens a new one; history shows both.

## AC-5 Feedback workflow
1. Allowed feedback transitions succeed; others are rejected.
2. Every feedback change writes a feedback activity row and an audit event.
3. All departments and Management can view feedback.

## AC-6 Communications & notifications
1. A guest email composed by Front Desk or Management creates exactly one communication record and one outbox row, even if the request is repeated with the same idempotency key.
2. Delivery status shown to staff is queued, sent or failed; the last-communication date updates only on SENT.
3. A department note creates a Front Desk alert and no guest email.
4. Guests receive an automatic submission confirmation email only; no automatic progress or status emails are sent (**Q-10**).
5. Management receives new complaint notifications upon submission; the assigned department is notified only after Management approves assignment (**Q-11**).
6. **(manual)** One real email per release is received in a real inbox from the staging environment.
7. *(Conditional on PERM-5 approval)* Failed notifications are visible to Management and can be retried.

## AC-7 Authentication & accounts
1. No public registration endpoint exists.
2. Management can create, activate, deactivate and reset shared accounts; each action is audited.
3. Passwords failing the policy are rejected on create, reset and change.
4. After a password reset, change or deactivation, previously issued tokens are rejected (**AUTH-1**).
5. Repeated failed logins lock the account for a configured period, and administrative password resets require a password change on next login (**AUTH-1**).

## AC-8 Audit
1. Every action listed in PRD §12 produces an audit event with account, role, action, entity and timestamp.
2. No application endpoint updates or deletes audit events; ordinary hard deletion is prevented (`ON DELETE RESTRICT`, **Q-13**).
3. Audit events are never returned by public endpoints.
4. Audit wording never claims an individual identity.

## AC-9 Security & configuration
1. In production, startup fails if a required secret is missing or an active department uses placeholder recipients.
2. Error responses never contain stack traces or internal messages.
3. Rate limits apply to complaint submit, feedback submit, tracking, login and guest-email send.
4. CORS allows only the configured client origin.

## AC-10 Release readiness (manual)
1. Migrations rehearsed on a production-like copy.
2. Health check passes on staging; real email verified; rollback rehearsed.
3. All open questions blocking the released features are resolved and recorded in `PRD.md`.
