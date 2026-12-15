> **SUPERSEDED (2026-12-15).** This document describes the v1 MVP and the current implementation only. Authoritative requirements are in `PRD.md`, `PERMISSIONS.md`, `WORKFLOW.md`, `ARCHITECTURE.md`, `DATABASE_DESIGN.md`, `MIGRATION_PLAN.md` and `ACCEPTANCE_CRITERIA.md`. Kept for historical reference.

# Security, Privacy, Testing & Engineering Guidelines

## 1. Security principles

This is a public endpoint and must be treated as exposed to spam and malicious input.

- Validate every field on the server with Zod.
- Use an allowlist for complaint categories.
- Trim strings and enforce maximum lengths.
- Limit JSON body size.
- Apply IP-based rate limiting to complaint submission.
- Configure CORS to the known client origin; do not use wildcard CORS with credentials.
- Use Helmet or equivalent secure HTTP headers.
- Keep database URLs, JWT secrets, and email API keys in environment secrets.
- Enforce password policy (minimum 12 characters, uppercase, lowercase, number, special character) for all shared staff accounts.
- Require explicit `SEED_PASSWORD_*` variables for all 8 shared accounts in production; never use hardcoded fallback passwords.
- Rotate shared account passwords via `POST /api/v1/auth/change-password` (note: changing a shared department password affects all staff using that account).
- Never put recipient addresses or provider credentials in frontend code.
- Never expose stack traces or internal errors in API responses.
- Do not trust client-supplied department keys, recipient addresses, timestamps, or reference numbers.
- Use HTTPS in production.
- Keep dependencies updated and remove unused packages.

## 2. Privacy

The form collects guest contact details and complaint content. Treat these as personal information.

- Display a short privacy notice explaining that the information is used to handle the complaint and shared with relevant Peniel personnel.
- Collect only fields needed to investigate and respond.
- Do not log full complaint descriptions, guest phone numbers, or guest email addresses in routine application logs.
- Restrict production database access to authorised operators.
- Agree a retention period with Peniel before launch; do not invent a legal or operational retention policy.
- Do not include guest details in analytics or third-party tracking tools.
- Ensure the internal notification email is sent only to approved Peniel recipients.

## 3. Email safety and reliability

- Use a verified sender domain before production.
- Keep the Resend API key on the backend only.
- Set a stable sender name such as `Peniel Guest Support`.
- Escape guest-provided content before inserting it into HTML email templates.
- Include a plain-text email alternative.
- Never use guest input in `To`, `CC`, `BCC`, or `From` headers.
- Build recipient lists only from server-side routing configuration.
- Use Resend's official SDK and inspect its returned `error` as well as `data`.
- Use idempotency keys for notification retries where supported.
- Retry only transient failures such as rate limiting and provider/server errors; do not endlessly retry invalid recipient or authentication errors.
- Record attempts and final state in the database.
- A saved complaint remains saved even if email delivery fails.

## 4. Logging and monitoring

Log:
- Request correlation ID.
- Complaint reference.
- Notification ID.
- Notification state transitions.
- Sanitized error category/code.
- Worker startup/shutdown and unexpected worker failure.

Do not log:
- API keys or database credentials.
- Full request bodies.
- Full guest phone/email details.
- Full complaint descriptions unless explicitly required for a protected diagnostic process.

Because there is no staff dashboard in MVP, Peniel must nominate an operator/developer who can monitor failed notifications through hosting logs and the database. This is an operational dependency.

## 5. Testing strategy

### Unit tests
- Each category maps to the correct department.
- Department head is always included in CC.
- Every management recipient is always included in CC.
- Department address is the primary To recipient.
- Unknown category is rejected.
- Required field and length validation works.
- Reference generator produces expected format and handles collisions.

### API integration tests
- Valid complaint creates a database record.
- Valid complaint creates a notification job.
- Invalid complaint creates neither.
- Response contains a reference only after persistence.
- Database failure does not return success.
- Email provider failure does not delete the complaint.
- API never returns internal recipient addresses or secrets.

### Frontend tests
- All required fields are visible and labelled.
- Category list loads and can be selected.
- Invalid form shows helpful errors.
- Submit button is disabled while pending.
- Success view displays the returned reference.
- Server failure does not show a false success state.

### End-to-end test
Use a test database and Resend test/sandbox approach where available. Before launch, send one real test complaint to Peniel-approved test addresses and verify To/CC, subject, formatting, and delivery.

## 6. Quality gates

Before merging a task:
- TypeScript type-check passes.
- Lint passes.
- Relevant tests pass.
- Database migrations are reviewed.
- No secrets are present in the diff.
- No unrelated files or features were changed.
- README and relevant docs are updated when behaviour or setup changes.

## 7. Accessibility and usability

- Use semantic form elements and labels.
- All controls must be keyboard accessible.
- Provide visible focus indicators.
- Associate validation messages with fields.
- Announce submission result accessibly.
- Use sufficient contrast and readable text sizes.
- Do not rely on colour alone to communicate errors.
- Keep the form usable on narrow mobile screens.

## 8. AI coding agent rules

- Read README, PRD, SCOPE, ARCHITECTURE, DATA_AND_API, and this file before coding.
- Work in small, explicitly approved tasks.
- Do not write the entire application in one pass.
- Do not add features outside MVP.
- Do not add Redis, BullMQ, authentication, dashboards, uploads, or urgency logic.
- Do not change the chosen stack without explaining a concrete reason and receiving approval.
- Preserve the API contract unless a documented change is approved.
- Do not invent Peniel departments or real email addresses.
- Use `.example` placeholders until real addresses are supplied.
- Ask before running destructive database commands or deleting data.
- Explain architectural decisions and trade-offs.
- Never claim tests passed unless they were actually run.
