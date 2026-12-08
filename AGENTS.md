# AI Agent / Developer Instructions

## Mission

Build the Peniel Guest Complaint Submission & Notification System exactly as defined in the project documentation.

## Mandatory reading

Before making changes, read:
1. `README.md`
2. `docs/PRD.md`
3. `docs/SCOPE.md`
4. `docs/ARCHITECTURE.md`
5. `docs/DATA_AND_API.md`
6. `docs/SECURITY_AND_QUALITY.md`
7. `docs/IMPLEMENTATION_PLAN.md`

## Non-negotiable product rules

- Guest submits one public complaint form.
- Guest full name, room/apartment number, phone, email, category, subject, and description are compulsory.
- Use the nine proposed categories as initial configurable placeholders.
- Do not include urgency selection or urgency classification.
- Save complaint before email delivery.
- Route to the responsible department.
- Department address goes in To.
- Relevant department head and all configured management recipients go in CC on every complaint.
- Guest sees confirmation on the website with a reference number.
- Do not send the guest an email.
- No dashboard, authentication, status tracking, escalation, analytics, uploads, or integrations in MVP.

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

A valid guest complaint is persisted, assigned a unique reference, routed to the correct department, and emailed to that department with its head and management CC'd. The website confirms receipt. No extra MVP features are added.
