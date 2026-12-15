# AI Agent / Developer Instructions

## Mission

Build the Peniel Guest Complaints & Feedback Management System exactly as defined in the authoritative project documentation (requirements baseline v2.2, 2026-12-15).

## Mandatory reading

Before making changes, read:
1. `README.md`
2. `docs/PRD.md` (authoritative product rules, open questions in §14)
3. `docs/DECISION_REGISTER.md` (approved decisions and remaining open items)
4. `docs/PERMISSIONS.md`
5. `docs/WORKFLOW.md`
6. `docs/ARCHITECTURE.md`
7. `docs/DATABASE_DESIGN.md`
8. `docs/MIGRATION_PLAN.md`
9. `docs/ACCEPTANCE_CRITERIA.md`

`docs/SCOPE.md`, `docs/DATA_AND_API.md`, `docs/SECURITY_AND_QUALITY.md` and `docs/IMPLEMENTATION_PLAN.md` are superseded v1 documents kept for history.

Requirement labels: [C] confirmed, [E] existing, [R] recommended (not approved), [Q-n] open. Never implement [R] or [Q-n] items without explicit approval.

## Non-negotiable product rules

- Two experiences on one backend and database: a public Guest Portal (complaint, feedback, secure tracking) and an authenticated Staff Portal. Guests never access staff functionality.
- Complaint fields full name, room/apartment, Block (Elim, Bethany, Ebenezer), phone, email, category, subject and description are compulsory for new complaints; legacy complaints may have a null Block.
- Do not include guest-selected urgency or priority fields (Q-15).
- Save every complaint and feedback record before any email delivery.
- Complaint lifecycle: SUBMITTED -> ASSIGNED -> IN_PROGRESS -> RESOLUTION_SUBMITTED -> CLOSED, plus REJECTED (from SUBMITTED only, W-1). CLOSED and REJECTED are terminal and cannot be reopened (W-2). Only Management assigns, reassigns, rejects, approves or returns resolutions, and closes. Management cannot self-propose and approve a departmental resolution (PERM-3).
- Departments see only complaints currently assigned to them, add internal notes and propose resolutions. Departments never email guests or manage tracking tokens.
- Front Desk sees all complaints in full and communicates with guests (including post-closure/rejection without reopening, WF-4), but has no Management-only powers.
- Internal notes and internal rejection reasons are never exposed to guests (Q-18).
- Feedback is a separate feature (`NEW -> REVIEWED -> ACTION_REQUIRED -> COMPLETED -> ARCHIVED`); Management and Front Desk change statuses, Management alone can archive directly or reopen archived feedback, and departments view and add internal notes only.
- Shared staff accounts only; no public registration; Management controls accounts. Audit records identify the shared account and role, never an individual, and are protected at both application and PostgreSQL levels.
- Preserve legacy departments and legacy complaint categories without silent mapping or fabricating historical records (Q-3, MIG-4).
- Keep automatic guest submission confirmation email; stop all automatic progress and status emails (Q-10). Management receives new complaint notifications upon submission; the assigned department is notified only after Management approves assignment (Q-11).

## Technical rules

- Use the stack selected in README and ARCHITECTURE.
- Keep category and recipient routing in one server-side configuration.
- Never hardcode recipient logic across controllers.
- Validate on the server even if the client validates.
- Never trust client-supplied recipient, department, reference, or timestamp values.
- Keep secrets out of source control and frontend bundles.
- Use migrations for schema changes.
- Add tests for business rules and failure cases.
- Keep email-provider failures from deleting or losing a complaint.
- Do not add Redis/BullMQ or microservices without explicit approval.

## Working method

- Work on one narrow task at a time.
- Before editing, inspect the existing repository and report relevant files and current state.
- State the task goal, files likely to change, constraints, and acceptance checks.
- Do not rewrite unrelated code.
- Do not install packages without explaining why they are needed.
- Do not run destructive commands or reset databases without explicit approval.
- After implementation, report changed files, decisions, tests actually run, and any outstanding risks.
- If documentation and code conflict, stop and identify the conflict rather than silently choosing.
- Ask concise questions when a business rule is genuinely missing; do not invent Peniel policies.

## Definition of success

The system meets `docs/ACCEPTANCE_CRITERIA.md`: records are never lost, Management controls assignment and closure, permissions are enforced on the backend, guests never see internal data, and every staff action is attributable to a shared account. Local tests alone never establish production readiness.
