# Phase 2B — Business Decisions & Workflow Finalisation Review

**Status:** Read-only decision review (2026-12-15). **No recommendations in this document are approved** until explicitly confirmed by the project owner.
**Baseline:** Builds on Phase 2A (12-model database foundation complete & verified locally) and `docs/DECISION_REGISTER.md` v2.1.

### Classification Legend
- **BUSINESS DECISION** — Requires explicit policy approval from the project owner; engineering must not invent Peniel policy.
- **TECHNICAL RECOMMENDATION** — Can be assessed on engineering, security, and operational merits (still requires sign-off before building).
- **IMPLEMENTATION DETAIL** — Can be finalised during implementation without changing product behaviour.

---

## A. Department Structure & Complaint Routing

> **Practical Routing Model (preserving Management authority):** Guest categories only produce a **server-side `suggestedDepartmentKey`** (a hint for Management's review queue). Every new complaint enters `SUBMITTED` with `departmentKey = null`; Management retains 100% authority to accept the suggestion or assign any active, assignable department.

### Q-1 — PPCM Meaning & Routing for New Departments
- **Classification:** **BUSINESS DECISION**
- **Plain English:** What does **PPCM** stand for at Peniel, and which guest complaint categories should suggest routing to PPCM, IT, Audit, Food and Beverage, and Laundry?
- **Why it matters:** `server/src/config/complaint-routing.js` currently maps categories only to the 7 legacy departments. Without knowing what PPCM handles and which categories map to the 5 new departments, suggested routing is incomplete.
- **Missing information:** Full meaning/scope of PPCM; Peniel's approved category-to-department mapping for PPCM, IT, Audit, Food and Beverage, and Laundry; production email addresses for all 11 departments.
- **Options:**
  1. **Option 1 (Define now):** Project owner provides PPCM's scope and category mappings before Phase 2B routing config is updated.
     - *Pros:* Accurate suggestions from day one; cleaner Management review queue.
     - *Cons:* Blocks routing-config update until answered.
  2. **Option 2 (Defer auto-suggestions for new departments):** Seed all 11 departments as assignable (`FRONT_DESK` non-assignable); keep PPCM/IT/Audit/F&B/Laundry manually selectable by Management during review without auto-routed categories until defined.
     - *Pros:* Does not block Phase 2B workflow implementation; Management can still assign any complaint to any of the 10 assignable departments.
     - *Cons:* Management must pick those departments manually rather than accepting a suggestion.
- **Recommended option:** **Option 1** before production launch; **Option 2** is safe if you want Phase 2B backend work to start immediately.
- **Reason:** Because Management approves every assignment anyway, manual selection works immediately without inventing Peniel policies.
- **Dependencies & effects:** Config (`complaint-routing.js`, `env.js`, `render.yaml`); no schema change required (`Department` already exists). Tightly coupled with **Q-3** and **Q-4**.
- **Must settle before implementation?** **No** for Phase 2B workflow engine; **Yes** before finalising `complaint-routing.js` and production `render.yaml`.

### Q-3 — Mapping Legacy Departments & Existing Open Complaints
- **Classification:** **BUSINESS DECISION**
- **Plain English:** How should the 4 retired legacy department keys (`MAINTENANCE`, `RESERVATIONS`, `FINANCE`, `FACILITIES`) and any open complaints under them be handled?
- **Why it matters:** Phase 2A preserved legacy keys as `isLegacy = true, isAssignable = false` so zero history was lost. Open `IN_PROGRESS` complaints under legacy keys (2 `MAINTENANCE` in dev; production uninspected) need a clear operational path.
- **Options:**
  1. **Option 1 (Manual Management reassignment):** Keep legacy keys non-assignable; Management manually reassigns any open legacy complaints to canonical departments through the normal audited UI/API, then deactivates legacy staff accounts.
     - *Pros:* Zero silent mapping; every reassignment has a Management actor and reason; no custom remap script needed.
     - *Cons:* Requires a few minutes of Management effort if production has open legacy complaints.
  2. **Option 2 (Approved scripted remap):** Project owner signs off on an explicit mapping table (e.g. `MAINTENANCE → FACILITY`, `FINANCE → ACCOUNTS`), and a one-time audited script remaps open legacy complaints.
     - *Pros:* Faster if production has many open legacy complaints.
     - *Cons:* Requires inspecting production first and approving an exact mapping table; adds one-time script complexity.
- **Recommended option:** **Option 1** (unless production preflight reveals dozens of open legacy complaints).
- **Reason:** Safest, simplest, preserves historical keys untouched, and leaves a real Management audit trail.
- **Dependencies & effects:** None on schema (already supports legacy departments); affects Phase 2B ops runbook and `seed-staff.js` transition.
- **Must settle before implementation?** **No** for Phase 2B code; **Yes** before production cutover.

### Q-4 — Guest Complaint Category List & Suggested-Department Mapping
- **Classification:** **BUSINESS DECISION**
- **Plain English:** Should the 9 existing guest complaint categories stay as they are, or be updated to match the 11 new departments (e.g. adding Wi-Fi/IT, Food & Beverage, Laundry, PPCM categories)?
- **Why it matters:** Guests pick from this dropdown on the public complaint form, and the backend uses it to populate `suggestedDepartmentKey`.
- **Options:**
  1. **Option 1 (Keep 9 existing categories, remap suggestions to canonical departments):** Keep labels familiar to guests; point suggestions to canonical keys (`FACILITY`, `HOUSEKEEPING`, `ACCOUNTS`, `OPERATIONS`, `SECURITY`).
     - *Pros:* Zero frontend change; historical category keys stay consistent.
     - *Cons:* Guests have no dedicated category for IT/Wi-Fi, Food & Beverage, Laundry, or PPCM.
  2. **Option 2 (Expand category list to cover new departments):** Add guest-friendly categories for IT/Wi-Fi, Food & Beverage, Laundry, and PPCM (once Q-1 is defined).
     - *Pros:* Better guest UX and cleaner Management triage.
     - *Cons:* Requires business approval of exact labels; depends on Q-1.
- **Recommended option:** **Option 2** once Q-1 is answered (keeping legacy category keys readable for historical complaints).
- **Reason:** Hospitality guests frequently report Wi-Fi, dining, and laundry issues; a central config allowlist makes adding categories trivial while preserving old keys for display.
- **Dependencies & effects:** `server/src/config/complaint-routing.js` and `GET /api/v1/complaints/categories` (frontend already loads categories dynamically from API). No schema change.
- **Must settle before implementation?** **No** for backend workflow; **Yes** before Phase 7 Guest Portal launch.

---

## B. Feedback Management

### Q-5b — Controlled Feedback Topic List
- **Classification:** **BUSINESS DECISION**
- **Plain English:** What exact list of topics should guests choose from when submitting feedback?
- **Why it matters:** `Q-5` approved a controlled topic list. Phase 2A stored `Feedback.topic` as a server-validated `String` specifically so topics live in one central server config file without DDL migrations.
- **Missing information:** Confirmation of whether the 6 proposed topics (`Facilities`, `Accommodation`, `Food & Beverage`, `Staff & Service`, `Cleanliness / Housekeeping`, `Other` — or `FACILITIES`, `ACCOMMODATION`, `FOOD`, `STAFF`, `SERVICES`, `OTHER`) match Peniel's hospitality operations.
- **Options:**
  1. **Option 1 (Approve proposed 6 topics):** `FACILITIES`, `ACCOMMODATION`, `FOOD`, `STAFF`, `SERVICES`, `OTHER`.
     - *Pros:* Simple, matches PRD §6.2 directly, easy for guests on mobile.
     - *Cons:* Broad buckets (e.g., Wi-Fi/IT and Laundry fall under `FACILITIES` or `SERVICES`).
  2. **Option 2 (Custom Peniel list):** Project owner provides a tailored list (e.g. adding `WIFI_IT`, `LAUNDRY`, `CHECKIN_FRONT_DESK`).
     - *Pros:* Aligns with Peniel's 11 departments.
     - *Cons:* Longer dropdown for guests.
- **Recommended option:** **Option 1** (easy to expand later in config because `Feedback.topic` is a validated `String`).
- **Reason:** Matches PRD §6.2 without overcomplicating the guest form.
- **Dependencies & effects:** New `server/src/config/feedback-config.js`, `GET /api/v1/public/meta`, `POST /api/v1/feedback`, Guest Feedback form. Zero schema change.
- **Must settle before implementation?** **Yes** before implementing Phase 5 (Feedback API & UI).

### W-3 — Feedback Lifecycle Shortcuts
- **Classification:** **BUSINESS DECISION**
- **Plain English:** Should staff be able to move a simple compliment straight from `NEW → ARCHIVED` (skipping `REVIEWED`/`ACTION_REQUIRED`/`COMPLETED`), and should only Management be able to reopen an `ARCHIVED` feedback item back to `REVIEWED`?
- **Why it matters:** Hospitality feedback includes many one-line compliments ("Great stay!"). Forcing 4 status transitions per compliment creates busywork.
- **Options:**
  1. **Option 1 (Allow `NEW → ARCHIVED` and `REVIEWED → ARCHIVED`; Management-only `ARCHIVED → REVIEWED` reopen):**
     - *Pros:* One-click archiving for compliments; prevents accidental un-archiving by non-Management.
     - *Cons:* Slightly more edges in the transition table.
  2. **Option 2 (Strict linear `NEW → REVIEWED → ARCHIVED` with no reopen):**
     - *Pros:* Simpler rules; guarantees every item is explicitly marked reviewed first.
     - *Cons:* Extra click for every compliment; mistakes cannot be undone.
- **Recommended option:** **Option 1**.
- **Reason:** Directly supports the confirmed rule *"Do not force ordinary compliments or suggestions through a heavy workflow"* while keeping `FeedbackActivity` + `AuditEvent` logging on every transition.
- **Dependencies & effects:** `domain/feedback-workflow.js`, `POST /api/v1/staff/feedback/:id/transition`, Feedback UI. No schema change (`FeedbackStatus` enum already has all 5 values).
- **Must settle before implementation?** **Yes** before Phase 5 (Feedback workflow).

### PERM-1 — Front Desk Access to Feedback
- **Classification:** **BUSINESS DECISION**
- **Plain English:** Can the `FRONT_DESK` role view (and act on) guest feedback?
- **Why it matters:** Confirmed rules state *"all departments and Management can view guest feedback"* without explicitly mentioning Front Desk. Front Desk is the primary guest-facing team.
- **Options:**
  1. **Option 1 (Front Desk has full feedback view & status/note access, matching departments):**
     - *Pros:* Front Desk sees guest compliments and service suggestions; consistent RBAC.
     - *Cons:* Slightly broader access (low risk since feedback is already visible to all departments).
  2. **Option 2 (Front Desk read-only on feedback, or no access):**
     - *Pros:* Tighter separation.
     - *Cons:* Odd operational gap when Front Desk interacts most with guests.
- **Recommended option:** **Option 1**.
- **Reason:** Front Desk is an internal hospitality team and already has higher visibility than departments on complaints.
- **Dependencies & effects:** `domain/permissions.js`, `/api/v1/staff/feedback` middleware, Front Desk dashboard nav. No schema change.
- **Must settle before implementation?** **Yes** before Phase 3/5 RBAC matrix.

### PERM-2 — Who May Change Feedback Status & Add Notes
- **Classification:** **BUSINESS DECISION**
- **Plain English:** Which roles can transition feedback statuses (`NEW → REVIEWED → ACTION_REQUIRED → COMPLETED → ARCHIVED`) and add internal feedback notes?
- **Why it matters:** Decides whether Management is a bottleneck for routine feedback triage.
- **Options:**
  1. **Option 1 (All staff roles — Management, Front Desk, Departments — can transition and add notes; Management-only reopen):**
     - *Pros:* Fast triage; departments can mark actioned feedback `COMPLETED` with a note.
     - *Cons:* Any department can archive a feedback item (mitigated by `FeedbackActivity` + `AuditEvent` attribution and Management reopen).
  2. **Option 2 (Management & Front Desk can transition; Departments view + add notes only):**
     - *Pros:* Prevents one department from archiving feedback relevant to another department.
     - *Cons:* Management/Front Desk must update statuses after departments act.
  3. **Option 3 (Management only for status changes; others read-only):**
     - *Pros:* Maximum central control.
     - *Cons:* High Management workload.
- **Recommended option:** **Option 2** (or **Option 1** if Peniel prefers decentralised triage).
- **Reason:** Because all departments share one feedback list, Option 2 prevents one department from prematurely archiving feedback meant for another department while still letting departments record notes.
- **Dependencies & effects:** `domain/permissions.js`, `POST /api/v1/staff/feedback/:id/transition` and `/notes`. No schema change.
- **Must settle before implementation?** **Yes** before Phase 5 (Feedback API).

### FB-1 — Feedback Guest Confirmation & Tracking Scope
- **Classification:** **BUSINESS DECISION**
- **Plain English:** After submitting feedback, does the guest receive an on-screen confirmation with a reference number (`FB-YYYYMMDD-XXXXXX`) and **no** feedback tracking page or automatic email?
- **Why it matters:** Feedback can be anonymous (no email address), so guest tracking tokens and confirmation emails do not naturally apply.
- **Options:**
  1. **Option 1 (On-screen confirmation + reference only; no guest tracking, no guest email):**
     - *Pros:* Works seamlessly for anonymous feedback; keeps scope lean.
     - *Cons:* Guests who leave an email don't receive a receipt email.
  2. **Option 2 (Send thank-you email if guest optionally provided an email):**
     - *Pros:* Polished guest touch.
     - *Cons:* Extra email template + outbox volume for unverified optional emails (spam amplification risk on public form).
- **Recommended option:** **Option 1**.
- **Reason:** Prevents using the public anonymous feedback form to spam arbitrary email addresses, while still giving a clear on-screen reference.
- **Dependencies & effects:** `POST /api/v1/feedback`, Guest Feedback confirmation screen. No schema change.
- **Must settle before implementation?** **Yes** before Phase 5 (Feedback API).

---

## C. Complaint Workflow

### Q-8 — Definition of "Awaiting Guest Communication"
- **Classification:** **BUSINESS DECISION** (with **TECHNICAL RECOMMENDATION** for implementation)
- **Plain English:** Exactly when should a complaint appear in Front Desk's "Awaiting Guest Communication" queue, and what clears it?
- **Why it matters:** Because `Q-10` stopped automatic status and progress emails, Front Desk relies on this queue to know which guests are waiting for an update.
- **Options:**
  1. **Option 1 (Event-driven flag on `Complaint` — `awaitingGuestCommunication Boolean`):** Set `true` when Management assigns, a department adds an internal note, a resolution is proposed, or Management closes/rejects a complaint; cleared automatically when a `GuestCommunication` notification reaches `SENT` **or** when Front Desk/Management explicitly marks "No guest update needed" (audited).
     - *Pros:* Fast indexed query; handles internal notes that don't actually require emailing the guest (via dismiss).
     - *Cons:* Requires adding one nullable/defaulted boolean column in a small Phase 2B migration.
  2. **Option 2 (Computed dynamically from timestamps):** Compare `MAX(statusHistory.createdAt, updates.createdAt)` against `lastGuestCommunicationAt` in SQL.
     - *Pros:* Zero schema change.
     - *Cons:* Cannot dismiss noise (e.g. a minor internal note permanently flags the complaint until an email is sent); heavier query.
- **Recommended option:** **Option 1**.
- **Reason:** Operational hospitality teams need to distinguish "needs a guest update" from "internal housekeeping chatter handled without emailing the guest".
- **Dependencies & effects:** Small additive migration (`Complaint.awaitingGuestCommunication Boolean @default(false)` + index) if Option 1 is approved; Front Desk dashboard filter; `POST /staff/complaints/:id/communication-handled`. Depends on **Q-10** (approved) and **WF-4**.
- **Must settle before implementation?** **Yes** before Phase 6 (Front Desk communication queue).

### Q-9 — Escalation Behaviour & SLA Policy
- **Classification:** **BUSINESS DECISION**
- **Plain English:** When Front Desk clicks "Request Management Escalation" on a complaint, what happens next — and does Peniel have a defined response-time SLA?
- **Why it matters:** `PRD §10.1` confirms Front Desk can request escalation, but `escalationRequestedAt` was intentionally deferred from Phase 2A until behaviour is defined.
- **Options:**
  1. **Option 1 (Lightweight escalation flag + Management alert/email + audit; no SLA timer):** Front Desk enters an escalation reason → sets `escalationRequestedAt`, writes `AuditEvent`, queues an internal Management notification, and surfaces the complaint in Management's dashboard; Management can acknowledge/clear the escalation with a note. No invented SLA timers.
     - *Pros:* Simple, auditable, fits hospitality operations without arbitrary timers.
     - *Cons:* No automatic overdue reminders.
  2. **Option 2 (Full SLA tracking with deadlines & overdue reminders):** Peniel defines exact SLA hours (e.g., 2h/24h) and automated reminder notifications.
     - *Pros:* Enforces formal response times.
     - *Cons:* Requires Peniel to define official SLA policy first; adds scheduling complexity.
- **Recommended option:** **Option 1** (until Peniel formally defines SLA hours).
- **Reason:** Follows `AGENTS.md` ("do not invent Peniel policies") while fully delivering Front Desk's confirmed escalation capability.
- **Dependencies & effects:** Small additive migration (`escalationRequestedAt`, optional `escalationAcknowledgedAt`, or `StaffAlert` table); `POST /staff/complaints/:id/escalation`; Management dashboard badge.
- **Must settle before implementation?** **Yes** before Phase 4/6 escalation endpoint.

### Q-15 — Re-confirm Exclusion of Priority / Urgency Field
- **Classification:** **BUSINESS DECISION**
- **Plain English:** Confirm that complaints still do **not** have a guest-selected or staff-assigned urgency/priority field in this release.
- **Why it matters:** `AGENTS.md` and PRD v1 excluded urgency; confirming avoids scope creep.
- **Options:**
  1. **Option 1 (Keep excluded — no urgency field):**
     - *Pros:* Faster guest form; guests don't mark everything "Urgent"; zero schema/UI changes.
     - *Cons:* Staff triage by submission time, category, and escalation requests rather than priority tags.
  2. **Option 2 (Add staff-only priority set by Management):**
     - *Pros:* Helps sort large backlogs.
     - *Cons:* Adds schema column, UI filters, and policy definitions (Low/Medium/High criteria).
- **Recommended option:** **Option 1**.
- **Reason:** Matches existing confirmed rules and keeps intake friction low; Management escalation (Q-9) already handles urgent items.
- **Dependencies & effects:** None if Option 1.
- **Must settle before implementation?** **No** (defaults to existing exclusion unless changed).

### Q-18 — Guest-Facing Rejection Explanation
- **Classification:** **BUSINESS DECISION**
- **Plain English:** When Management rejects a complaint (with a required internal `rejectionReason`), should that internal reason ever be shown directly to the guest on the tracking page?
- **Why it matters:** Staff internal reasons (e.g. *"Duplicate of PEN-123; guest already refunded at desk"*) may contain internal notes inappropriate for public display.
- **Options:**
  1. **Option 1 (Keep `rejectionReason` strictly internal; staff communicate guest-safe wording via guest email or a guest-visible update):**
     - *Pros:* Zero risk of leaking internal phrasing; consistent with `Q-10` (no automatic status emails) and `Q-14a`.
     - *Cons:* Guest sees status `REJECTED` on tracking until Front Desk/Management posts a guest-visible update or sends an email.
  2. **Option 2 (Add a separate optional `guestRejectionMessage` field displayed on tracking):**
     - *Pros:* Guest immediately sees a polite explanation on the tracking page.
     - *Cons:* Extra field on Management's rejection form.
- **Recommended option:** **Option 1** (with Front Desk/Management able to post a `GUEST_VISIBLE` update or send a custom email using **WF-4**).
- **Reason:** Simplest, zero new columns, and keeps all guest-facing wording deliberately authored.
- **Dependencies & effects:** `tracking.service.js` projection (`rejectionReason` excluded); `POST /staff/complaints/:id/reject`; interacts with **WF-4**.
- **Must settle before implementation?** **Yes** before Phase 4 rejection endpoint.

### W-1 — Rejection After Assignment
- **Classification:** **BUSINESS DECISION**
- **Plain English:** Can Management reject a complaint **only** while it is `SUBMITTED`, or also after it has been `ASSIGNED` or moved to `IN_PROGRESS`?
- **Why it matters:** Sometimes an issue only proves invalid or out-of-scope after a department inspects the room (e.g. guest already checked out and issue was unrelated to Peniel).
- **Options:**
  1. **Option 1 (`SUBMITTED → REJECTED` only):**
     - *Pros:* Cleanest state machine; no need to close active assignments or pending resolutions on rejection.
     - *Cons:* If a department discovers an invalid complaint after assignment, Management must either close it via a resolution proposal or leave it open.
  2. **Option 2 (Allow Management to reject from `SUBMITTED`, `ASSIGNED`, or `IN_PROGRESS`, with required reason):**
     - *Pros:* Reflects real hotel operations when inspection reveals a complaint is duplicate/invalid.
     - *Cons:* Transaction must also set `endedAt = now` on any active `ComplaintAssignment` and mark any `PENDING` resolution invalid (or forbid rejection while `RESOLUTION_SUBMITTED`).
- **Recommended option:** **Option 1** for simplicity, or **Option 2** (from `SUBMITTED`, `ASSIGNED`, `IN_PROGRESS` — not `RESOLUTION_SUBMITTED`) if Peniel expects post-inspection rejections.
- **Reason:** Option 1 is cleanest and matches `WORKFLOW.md` §2; Option 2 is easy to add atomically if needed.
- **Dependencies & effects:** `domain/complaint-workflow.js`, `POST /staff/complaints/:id/reject`, assignment invariant checks. No schema change.
- **Must settle before implementation?** **Yes** before Phase 4 workflow engine.

### W-2 — Reopening `CLOSED` or `REJECTED` Complaints
- **Classification:** **BUSINESS DECISION**
- **Plain English:** Once Management closes or rejects a complaint, is it permanently terminal, or can Management reopen it?
- **Why it matters:** Affects reporting accuracy, assignment history invariants, and whether a `REOPENED` transition exists.
- **Options:**
  1. **Option 1 (Strictly terminal — no reopening):** Recurring issues are logged as a new complaint (referencing the old one in notes if helpful).
     - *Pros:* Clean audit trail, accurate closure metrics, simple workflow.
     - *Cons:* If Management closes by mistake, a new complaint must be created.
  2. **Option 2 (Management-only reopen with required reason):** Moves `CLOSED → ASSIGNED` or `SUBMITTED`, clearing `closedAt`.
     - *Pros:* Recovers from accidental closure.
     - *Cons:* Complicates `resolvedAt`/`closedAt` semantics, reporting, and tracking UX.
- **Recommended option:** **Option 1**.
- **Reason:** Prevents audit/reporting distortion; Management already reviews proposals before closing, making accidental closure rare.
- **Dependencies & effects:** `domain/complaint-workflow.js`, `Complaint` closure invariants. No schema change.
- **Must settle before implementation?** **Yes** before Phase 4 workflow engine.

### WF-4 — Notes & Guest Emails After `CLOSED` or `REJECTED`
- **Classification:** **BUSINESS DECISION**
- **Plain English:** Can Front Desk and Management still add internal notes, post guest-visible updates, and send guest emails *after* a complaint is `CLOSED` or `REJECTED`? (Existing v1 code blocks updates on `CLOSED` complaints.)
- **Why it matters:** Because `Q-10` stopped automatic closure emails, **Front Desk must be able to email the guest after Management approves closure** to inform the guest their complaint is resolved and closed!
- **Options:**
  1. **Option 1 (Allow `FRONT_DESK` and `MANAGEMENT` to add internal notes, guest-visible updates, and send guest emails on `CLOSED`/`REJECTED` complaints; block `DEPARTMENT` once terminal):**
     - *Pros:* Essential for Front Desk to communicate closure/rejection to guests under `Q-10` and record follow-up.
     - *Cons:* Changes existing v1 guard (`existing.status === "CLOSED"` block in `staff-complaint.service.js`).
  2. **Option 2 (Block all notes and emails after `CLOSED`/`REJECTED`):**
     - *Pros:* Preserves v1 guard.
     - *Cons:* **Breaks `Q-10` operationally** — Front Desk would be unable to email guests about closure!
- **Recommended option:** **Option 1** (strongly recommended).
- **Reason:** Directly required for `Q-10` to work in real hospitality operations.
- **Dependencies & effects:** `staff-complaint.service.js`, `guest-communication.service.js`, `domain/permissions.js`, tests. No schema change.
- **Must settle before implementation?** **Yes** before Phase 4/6.

---

## D. Guest Communication & Tracking

> **Confirmed Baseline (unchanged):** Guests receive an automatic submission confirmation email with tracking link (`Q-10`); automatic progress/status emails are stopped (`Q-10`); Departments never email guests or publish guest-visible updates (`Q-14a`); Management and Front Desk own all subsequent guest communication, recorded in `GuestCommunication` + `AuditEvent`; manual reference+email lookup is replaced by secure email recovery (`Q-6`).

### Q-17 — Tracking-Token Lifetime After Closure or Rejection
- **Classification:** **BUSINESS DECISION**
- **Plain English:** How long should a guest's tracking link remain valid after a complaint is `CLOSED` or `REJECTED` (currently 90 days from submission)?
- **Why it matters:** Limits long-term exposure of tracking links while letting guests read their final resolution.
- **Options:**
  1. **Option 1 (Keep 90 days from submission; optionally cap at 30 days after `CLOSED`/`REJECTED`, whichever is sooner, with regeneration available):**
     - *Pros:* Predictable exposure window; staff can regenerate if a guest returns later.
     - *Cons:* Slight logic on closure/rejection (`trackingTokenExpiresAt = min(current, now + 30d)`).
  2. **Option 2 (Keep existing 90 days from submission unchanged):**
     - *Pros:* Zero extra logic; already implemented (`TRACKING_TOKEN_TTL_DAYS=90`).
     - *Cons:* A complaint closed on day 2 stays trackable for 88 more days.
- **Recommended option:** **Option 1** (30 days post-closure/rejection cap) or **Option 2** (simplest).
- **Reason:** Both are safe; Option 1 tightens privacy slightly with two lines of code and zero schema changes.
- **Dependencies & effects:** `tracking-token.js`, closure/rejection transaction. No schema change (`trackingTokenExpiresAt` already exists).
- **Must settle before implementation?** **No** (safe to default to 90 days and tighten if desired).

### Q-12 — Staff Session Storage (`localStorage` JWT vs `httpOnly` Cookie)
- **Classification:** **TECHNICAL RECOMMENDATION**
- **Plain English:** Should the Staff Portal keep storing its JWT bearer token in `localStorage` (with approved `AUTH-1` server-side `tokenVersion` revocation + CSP) or migrate to an `httpOnly` cookie?
- **Why it matters:** `localStorage` tokens can be read if an XSS vulnerability ever occurs; `httpOnly` cookies cannot be read by JavaScript, but cross-origin Vercel (`*.vercel.app`) ↔ Render (`*.onrender.com`) cookies require `SameSite=None; Secure`, explicit CORS `credentials: true`, CSRF token protection, and are blocked by some mobile/Safari privacy settings unless a shared custom domain (e.g. `app.peniel.com` + `api.peniel.com`) is configured.
- **Options:**
  1. **Option 1 (Keep JWT Bearer in `localStorage` for now + add `AUTH-1` `tokenVersion` revocation + strict CSP on Vercel):**
     - *Pros:* Works reliably across Vercel + Render without custom-domain or third-party-cookie breakage; zero CSRF surface.
     - *Cons:* Vulnerable if XSS is introduced (mitigated by React auto-escaping + CSP).
  2. **Option 2 (Migrate to `httpOnly; Secure; SameSite=Strict` cookie + CSRF protection):**
     - *Pros:* Immune to token theft via XSS.
     - *Cons:* Requires custom same-site domain for Vercel & Render + CSRF middleware + client auth refactor.
- **Recommended option:** **Option 1** until Peniel configures a shared custom domain for frontend and API.
- **Reason:** Avoids Safari/iOS third-party cookie login failures on separate Vercel/Render domains while `AUTH-1` + CSP significantly strengthen security.
- **Dependencies & effects:** `server/src/app.js` (CORS), `auth.js`, `client/src/api/complaints.js`, `client/vercel.json`. No schema change.
- **Must settle before implementation?** **Yes** before Phase 3 Auth implementation.

### PERM-4 — Who Can Regenerate or Revoke Guest Tracking Access
- **Classification:** **BUSINESS DECISION**
- **Plain English:** Should Front Desk be allowed to revoke and regenerate a guest's tracking link (in addition to Management)?
- **Why it matters:** Guests who lose their tracking link or report a shared link contact Front Desk first.
- **Options:**
  1. **Option 1 (`MANAGEMENT` and `FRONT_DESK` can revoke/regenerate, every action audited; `DEPARTMENT` denied):**
     - *Pros:* Front Desk resolves guest support requests immediately without escalating to Management.
     - *Cons:* One additional sensitive action for the shared Front Desk account (fully audited).
  2. **Option 2 (`MANAGEMENT` only):**
     - *Pros:* Tighter control.
     - *Cons:* Front Desk must escalate every lost tracking link.
- **Recommended option:** **Option 1**.
- **Reason:** Aligns directly with Front Desk's confirmed ownership of guest communication, and pairs cleanly with `Q-6` self-service email recovery.
- **Dependencies & effects:** `domain/permissions.js`, `POST /api/v1/staff/complaints/:id/tracking-token`. No schema change (`trackingTokenRevokedAt` already exists).
- **Must settle before implementation?** **Yes** before Phase 3/6.

---

## E. Security, Administration & Audit

### PERM-3 — Management's Ability to Start Work & Propose Resolutions
- **Classification:** **BUSINESS DECISION**
- **Plain English:** Can a `MANAGEMENT` account start work (`ASSIGNED → IN_PROGRESS`) or submit a proposed resolution (`IN_PROGRESS → RESOLUTION_SUBMITTED`), or should proposing resolutions be strictly restricted to the assigned `DEPARTMENT`?
- **Why it matters:** If Management can both propose *and* approve a resolution, the two-step Management-approval control can be self-approved by one account.
- **Options:**
  1. **Option 1 (Management can start work if stepping in, but CANNOT self-propose resolutions — departments propose, Management approves/returns):**
     - *Pros:* Strictly preserves separation of duties (two-step control).
     - *Cons:* If a department account is unavailable, Management must reassign or have the department log in to submit the proposal.
  2. **Option 2 (Management can start work AND propose/approve with explicit `MANAGEMENT_OVERRIDE` audit flag):**
     - *Pros:* Operational escape hatch if a department is unreachable.
     - *Cons:* Weakens strict two-step enforcement.
- **Recommended option:** **Option 1** (note: `docs/PERMISSIONS.md` §3 already recommends `❌` for Management proposing, while `docs/WORKFLOW.md` §2 still lists `MANAGEMENT [R]` — see Conflict C-3 below).
- **Reason:** Keeps the approved Management-approval control unambiguous and tamper-proof.
- **Dependencies & effects:** `domain/permissions.js`, `domain/complaint-workflow.js`. No schema change.
- **Must settle before implementation?** **Yes** before Phase 4 workflow engine.

### PERM-5 — Audit-Log Access & Manual Notification Retry Permissions
- **Classification:** **BUSINESS DECISION** (security oversight vs. operational convenience)
- **Plain English:** Should `MANAGEMENT` have read-only access to the `AuditEvent` log and a manual "Retry failed notification" action for permanently `FAILED` outbox emails?
- **Why it matters:** Separates two things: (1) **Security requirement:** audit visibility for Management to review shared-account activity; (2) **Operational convenience:** retrying an email that failed due to a temporary Resend outage or misconfigured API key after the issue is fixed. (Automatic background worker retries already run independently.)
- **Options:**
  1. **Option 1 (Approve both for `MANAGEMENT` only; deny `FRONT_DESK` and `DEPARTMENT`; every manual retry is itself audited):**
     - *Pros:* Management can investigate incidents and recover failed emails without direct DB access.
     - *Cons:* Two small Management admin endpoints (`/admin/audit`, `/admin/notifications/:id/retry`).
  2. **Option 2 (Approve `MANAGEMENT` audit-log read only; keep notification retries automatic-only):**
     - *Pros:* Smaller admin surface.
     - *Cons:* Permanently `FAILED` notifications require developer SQL intervention to retry.
- **Recommended option:** **Option 1**.
- **Reason:** Practical for a hospitality business running on Render without a DBA on call; strictly scoped to `MANAGEMENT` and audited.
- **Dependencies & effects:** `GET /api/v1/admin/audit`, `GET /api/v1/admin/notifications`, `POST /api/v1/admin/notifications/:id/retry`. No schema change.
- **Must settle before implementation?** **Yes** before Phase 3/6 admin endpoints.

### TECH-2 — Frontend Routing (`react-router-dom`)
- **Classification:** **TECHNICAL RECOMMENDATION**
- **Plain English:** Should we install `react-router-dom` in `client/` instead of continuing to maintain manual `window.history.pushState` routing inside `App.jsx`?
- **Why it matters:** `AGENTS.md` requires explaining and approving new packages. The frontend is expanding from 4 screens to two full portals (Guest: Complaint, Feedback, Tracking; Staff: Login, Management Dashboard, Front Desk Dashboard, Department Dashboard, Complaint Detail, Feedback, Accounts, Audit/Reports).
- **Options:**
  1. **Option 1 (Install `react-router-dom` with lazy-loaded `/staff/*` routes):**
     - *Pros:* Clean route guards, nested portal layouts (strict Guest/Staff separation), URL params, and standard React testing patterns.
     - *Cons:* Adds one well-maintained frontend dependency.
  2. **Option 2 (Keep manual `pushState` routing in `App.jsx`):**
     - *Pros:* Zero added dependencies.
     - *Cons:* Fragile URL parsing, harder nested layouts and route guards across 10+ screens.
- **Recommended option:** **Option 1**.
- **Reason:** High maintainability payoff for one standard dependency; directly supports clean Guest vs. Staff portal separation.
- **Dependencies & effects:** `client/package.json`, `client/src/App.jsx`, frontend portal refactor (Phase 7/8). Zero backend/schema effect.
- **Must settle before implementation?** **No** for backend Phase 2B–6; **Yes** before Phase 7/8 frontend work.

### MIG-2 — Scrubbing Raw Tracking Tokens from Historical `Notification.payload` Rows
- **Classification:** **TECHNICAL RECOMMENDATION** (Security hygiene — requires data-modification approval)
- **Plain English:** 5 historical `Notification` rows in the local dev DB (production uninspected) store raw `trackingUrl` strings containing live `token=` values inside `Notification.payload`. Should a one-time cleanup script redact those tokens?
- **Why it matters:** Storing raw tokens in `Notification.payload` undermines hashing `trackingTokenHash` (audit finding S2). (New v2 notifications will never persist raw tokens in `payload`.)
- **Options:**
  1. **Option 1 (Approve one-time `--dry-run` scrub script replacing `token=...` with `[REDACTED]` in `SENT`/`FAILED` historical payloads):**
     - *Pros:* Closes historical token exposure in DB backups and admin queries.
     - *Cons:* Modifies historical outbox JSON rows.
  2. **Option 2 (Leave historical rows untouched; fix only new notifications):**
     - *Pros:* Zero data modification.
     - *Cons:* Historical live tokens remain readable in DB until they expire (up to 90 days).
- **Recommended option:** **Option 1**.
- **Reason:** High security gain, tiny risk (only touches already-`SENT`/`FAILED` payloads).
- **Dependencies & effects:** Standalone cleanup script (not part of Prisma migrations).
- **Must settle before implementation?** **No** for Phase 2B code; **Yes** before running production cleanup.

### MIG-3 — Legacy 32-Character MD5 Tracking Token Hashes
- **Classification:** **TECHNICAL RECOMMENDATION**
- **Plain English:** 9 of 14 complaints in local dev have legacy 32-char MD5 `trackingTokenHash` values created by v1 migration 3, making them untrackable by link. Leave them as-is?
- **Why it matters:** Bulk-regenerating tokens would require emailing guests unexpectedly about old complaints.
- **Options:**
  1. **Option 1 (Leave untouched; if a guest uses `Q-6` email recovery or staff regenerates a link, overwrite with a fresh SHA-256 token):**
     - *Pros:* Zero unsolicited emails; zero risk; lazy self-healing when needed.
     - *Cons:* Guests with old complaints must use recovery/staff help if they ever try to track.
  2. **Option 2 (Bulk regenerate and email guests):**
     - *Pros:* All rows have SHA-256 hashes immediately.
     - *Cons:* Confusing unsolicited emails to past guests.
- **Recommended option:** **Option 1**.
- **Reason:** Safe, non-disruptive, and cleanly solved by approved `Q-6` email recovery.
- **Dependencies & effects:** None.
- **Must settle before implementation?** **No**.

### MIG-4 — Synthetic Initial History Row for Legacy Complaints Missing `ComplaintStatusHistory`
- **Classification:** **TECHNICAL RECOMMENDATION**
- **Plain English:** 8 legacy complaints in local dev (created before v1 migration 3) have zero `ComplaintStatusHistory` rows. Should we leave their history empty or insert one synthetic `SYSTEM` row?
- **Why it matters:** Timeline displays need consistent handling when a legacy complaint has no history rows.
- **Options:**
  1. **Option 1 (Leave empty — handle gracefully in UI/API as "Pre-history legacy record", matching Phase 2A's no-fabrication principle):**
     - *Pros:* Zero fabricated rows; strictly consistent with Phase 2A's decision not to fabricate assignment/resolution rows.
     - *Cons:* UI must display an empty-state note for those 8 legacy complaints.
  2. **Option 2 (Insert one `SYSTEM` row `"Legacy record — initial history not captured"`):**
     - *Pros:* Every complaint has at least 1 history row.
     - *Cons:* Manufactures a synthetic timestamp/row that wasn't originally recorded.
- **Recommended option:** **Option 1** (revised from earlier Task 05 recommendation to stay 100% consistent with Phase 2A's "no fabricated history" principle).
- **Reason:** Honest data; trivial 1-line UI fallback.
- **Dependencies & effects:** None.
- **Must settle before implementation?** **No**.

---

## F. Data Retention & Reporting

### Q-7 — Reporting Scope for This Release
- **Classification:** **BUSINESS DECISION**
- **Plain English:** What reports/metrics does Management (and optionally Front Desk) need in this release?
- **Why it matters:** Reporting can easily balloon into a full BI project if unbounded.
- **Options:**
  1. **Option 1 (Operational summary only — Management):** Counts by status, department, block (`Elim`/`Bethany`/`Ebenezer`), and complaint age buckets (e.g. `<24h`, `1–3d`, `3–7d`, `>7d`), plus feedback counts by status/kind/topic, via `GET /api/v1/admin/reports/summary`.
     - *Pros:* Fast SQL aggregates on existing indexes; covers daily hospitality oversight; zero extra dependencies.
     - *Cons:* No CSV/PDF export or custom date-range charts yet.
  2. **Option 2 (Operational summary + CSV export + date-range filter):**
     - *Pros:* Easy to drop into monthly hotel management decks.
     - *Cons:* Requires careful CSV formula-injection sanitisation and PII scoping.
- **Recommended option:** **Option 1** for initial v2 release (with optional date-range query params).
- **Reason:** Delivers immediate operational visibility with minimal complexity; CSV export can be added cleanly in Phase 9 if needed.
- **Dependencies & effects:** `GET /api/v1/admin/reports/summary` (Management-only by default; clarify if Front Desk needs summary counts too). No schema change.
- **Must settle before implementation?** **No** for Phase 2B–6; **Yes** before Phase 8/9 reporting UI.

### Q-13b — Data Retention Periods & Anonymisation Policy
- **Classification:** **BUSINESS DECISION**
- **Plain English:** How long should Peniel keep identifiable guest personal data on complaints and feedback before controlled PII anonymisation is permitted, and how long should anonymised operational/audit records be retained?
- **Why it matters:** `Q-13` approved no ordinary hard deletion (`ON DELETE RESTRICT`) and schema prep for controlled PII anonymisation, but **retention periods remain undecided**, and Phase 2A documented that full PII anonymisation also spans `GuestCommunication`, `Notification` payloads, free-text fields, `Feedback`, logs, and backups.
- **Missing information:** Peniel's legal/NDPR retention periods for hospitality guest records, financial/audit records, and whether anonymisation will be Management-triggered on request (e.g. guest erasure request) or schedule-based.
- **Options:**
  1. **Option 1 (Defer automated retention jobs; retain records indefinitely for now; define retention periods before building a controlled Management anonymisation workflow):**
     - *Pros:* Preserves full operational and audit value; avoids premature or incomplete PII deletion.
     - *Cons:* Guest PII remains in DB until policy is set and anonymisation workflow is built.
  2. **Option 2 (Approve a formal retention schedule now — e.g. anonymise guest PII 12–24 months after closure while keeping anonymised complaint/audit records for 5+ years — and scope a dedicated anonymisation task later):**
     - *Pros:* Clear compliance posture aligned with Nigerian Data Protection Act (NDPA) principles.
     - *Cons:* Requires formal sign-off from Peniel leadership/legal.
- **Recommended option:** **Option 1** for Phase 2B implementation, paired with Peniel leadership setting formal NDPA retention periods (**Option 2**) before any anonymisation endpoint is built.
- **Reason:** Deleting or partially anonymising hospitality records without an approved retention policy creates both audit and legal risk.
- **Dependencies & effects:** Schema prep (`anonymisedAt`, `anonymisedByAccountId`, nullable contact fields, constraint C7) is already in place; no automated jobs or endpoints built until approved.
- **Must settle before implementation?** **No** for Phase 2B–8; **Yes** before building any anonymisation endpoint or retention job.

---

## G. Dependencies Between Decisions

```mermaid
flowchart LR
  Q1["Q-1 (PPCM & new dept routing)"] --> Q4["Q-4 (Category list)"]
  Q3["Q-3 (Legacy dept mapping)"] --> Q4
  Q10["Q-10 (No auto status emails - APPROVED)"] --> WF4["WF-4 (Post-close notes/emails)"]
  Q10 --> Q8["Q-8 (Awaiting guest comms)"]
  WF4 --> Q18["Q-18 (Guest rejection reason)"]
  W1["W-1 (Post-assign rejection)"] --> W2["W-2 (Reopening)"]
  PERM1["PERM-1 (Front Desk feedback)"] --> PERM2["PERM-2 (Feedback transitions)"]
  W3["W-3 (Feedback shortcuts)"] --> PERM2
  Q5b["Q-5b (Feedback topics)"] --> FB1["FB-1 (No feedback tracking)"]
```

- **`Q-1` + `Q-3` → `Q-4`:** Updating `complaint-routing.js` cleanly depends on knowing PPCM's scope and whether categories expand.
- **`Q-10` (approved) → `WF-4` + `Q-8`:** Stopping automatic closure/status emails makes **WF-4** (allowing Front Desk/Management post-close emails) operationally mandatory and defines why **Q-8** matters.
- **`WF-4` → `Q-18`:** Keeping `rejectionReason` internal works cleanly only if Front Desk/Management can send a guest-safe email or update on a `REJECTED` complaint (`WF-4`).
- **`PERM-1` + `W-3` → `PERM-2`:** Feedback permission checks depend on whether Front Desk participates and whether `NEW → ARCHIVED` / Management-only reopen apply.

---

## H. Documentation Conflicts Discovered (Reported Only — Not Modified)

| # | Conflict | Files Involved |
|---|---|---|
| **DC-1** | `DATABASE_DESIGN.md:46` marks `escalationRequestedAt` as `[C]` (confirmed), whereas `DECISION_REGISTER.md` lists `Q-9` as open (`[Q]`) and Phase 2A deferred `escalationRequestedAt`. | `docs/DATABASE_DESIGN.md`, `docs/DECISION_REGISTER.md` |
| **DC-2** | `DATABASE_DESIGN.md:46,56`, `DECISION_REGISTER.md:60,95`, and `MIGRATION_PLAN.md:26` still reference `awaitingGuestCommunication` and `StaffAlert` as included in the foundation, whereas Phase 2A deferred both pending `Q-8`/`Q-9`. | `docs/DATABASE_DESIGN.md`, `docs/DECISION_REGISTER.md`, `docs/MIGRATION_PLAN.md` |
| **DC-3** | `WORKFLOW.md:42` lists `MANAGEMENT [R]` as allowed to propose resolutions (`T6`), whereas `PERMISSIONS.md:33` lists `❌ (R, PERM-3)` for Management proposing resolutions. | `docs/WORKFLOW.md`, `docs/PERMISSIONS.md` |
| **DC-4** | `MIGRATION_PLAN.md:37` states `suggestedDepartmentKey` is copied for *"every complaint"*, whereas approved `Q-16` / Phase 2A M4a restricted it strictly to `SUBMITTED` complaints with non-null `departmentKey`. Also `DATABASE_DESIGN.md:50` lists `ComplaintAssignment.assignedByAccountId?` as nullable, whereas Phase 2A made it `NOT NULL`. | `docs/MIGRATION_PLAN.md`, `docs/DATABASE_DESIGN.md` |
| **DC-5** | `ACCEPTANCE_CRITERIA.md` (`AC-6.3`, `AC-8.2`, `AC-9.3`) states requirements for Front Desk alerts, append-only audit enforcement, and expanded rate limits without noting their underlying mechanisms (`StaffAlert`, `C8`) are still `[R]`/deferred. | `docs/ACCEPTANCE_CRITERIA.md`, `docs/DECISION_REGISTER.md` |

---

## I. Suggested Implementation Sequence After Approval

1. **Doc Sync (tiny follow-up):** Record your approvals from this review in `docs/DECISION_REGISTER.md` and fix conflicts DC-1 through DC-5.
2. **Phase 3 — Auth, RBAC, Account Admin & Audit:** Implement `AUTH-1` (`tokenVersion`, lockout, `mustChangePassword`), `FRONT_DESK` role, central `domain/permissions.js`, Management `/admin/accounts` API, `AuditEvent` service (with `ANONYMOUS` on `LOGIN_FAILED`), and `PERM-5` (if approved).
3. **Phase 4 — Complaint Workflow & Block Field:** Implement required `block` (`Elim`/`Bethany`/`Ebenezer`) on `POST /api/v1/complaints`, Management review/assign/reassign/reject (`W-1`, `W-2`, `Q-18`), department start-work/internal-notes/propose-resolution (`PERM-3`), Management approve/return, optimistic concurrency (`version`), and escalation (`Q-9`).
4. **Phase 5 — Feedback Workflow:** Implement `POST /api/v1/feedback` (`Q-5b`, `FB-1`) and staff `Feedback` / `FeedbackActivity` endpoints (`W-3`, `PERM-1`, `PERM-2`).
5. **Phase 6 — Guest Communications, Tracking Recovery & Notifications:** Implement `GuestCommunication` compose/send with `clientRequestId` idempotency (`WF-4`, `Q-8`), stop automatic progress/status emails (`Q-10`), move department notifications to Management assignment (`Q-11`), implement `POST /tracking/view` (body token + log redaction) + `Q-6` email recovery + `PERM-4` token regeneration (`Q-17`), and fail-fast production recipient validation.
6. **Phase 7 — Public Guest Portal:** Separate guest layout (`TECH-2` if approved), add Block field, Guest Feedback page, updated Tracking & Recovery pages.
7. **Phase 8 — Internal Staff Portal:** Management, Front Desk, and Department dashboards, Feedback section, Account Admin, and Reports (`Q-7`).
8. **Phase 9 — Security Hardening, Production Preflight & Launch:** CSP, pagination, production preflight queries, optional approved cleanups (`MIG-2`), staging real-email verification, and two-deploy rollout.
