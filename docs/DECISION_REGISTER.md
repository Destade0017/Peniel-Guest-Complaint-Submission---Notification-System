# Business & Technical Decision Register — v2.1 (2026-12-15)

**Status:** Reflects decisions explicitly approved on 2026-12-15 (Task 06).
**Rule:** Items labelled **[C] Approved** are binding requirements. Items labelled **[R] Recommended default (NOT APPROVED)** are engineering recommendations only and must not be treated as approved without explicit sign-off. Items labelled **[Q] Open — Business Input Required** cannot be assumed or invented.

---

## 1. Approved Decisions **[C]**

All 14 decisions below were explicitly approved by the product owner on 2026-12-15.

### 1.1 Database Foundation

| ID | Approved Decision | Source |
|---|---|---|
| **Q-16** | Existing `SUBMITTED` complaints return to Management review at cut-over. Preserve their former department in `suggestedDepartmentKey` and clear the active assignment (`departmentKey = null`). | Task 06 approval |
| **Q-2** | Front Desk is **not** an assignable operational department. It remains in the organisational department list (`isAssignable = false`) while its permissions come from the `FRONT_DESK` staff role. | Task 06 approval |
| **Q-13** | No ordinary hard deletion of complaints, history, or audit records (`ON DELETE RESTRICT`). Preserve audit and history records. Support controlled anonymisation of guest personal information. **Retention periods remain undecided** (see §2, Q-13b). | Task 06 approval |
| **MIG-1** | Existing `ComplaintUpdate` rows are backfilled with `visibility = GUEST_VISIBLE`, because they were already visible to guests. | Task 06 approval |
| **TECH-1** | Approve a `Department` database model with `isActive` and `isAssignable` (plus `isLegacy` for historical preservation) properties. | Task 06 approval |
| **DB-1** | `Notification` records may relate to a complaint, a feedback record, or **neither** (for account-related events such as password reset notices). A notification may not link to both a complaint and a feedback record simultaneously. | Task 06 approval |
| **AUTH-1** | Approve session revocation (via `tokenVersion` on password change/reset/deactivation), login lockout after repeated failures, and forced password change (`mustChangePassword`) after administrative reset. | Task 06 approval |

### 1.2 Permissions, Communication & Feedback

| ID | Approved Decision | Source |
|---|---|---|
| **Q-14a** | Departments write **internal notes only**. Front Desk and Management control all guest-visible communications and guest-visible updates. | Task 06 approval |
| **Q-14b** | Departments see guest **name, room, and block** on complaints assigned to them, but **not** guest phone, email, or guest communication history. | Task 06 approval |
| **Q-14c** | Departments lose operational access to a complaint once it is reassigned away. Management and Front Desk retain full visibility. | Task 06 approval |
| **Q-10** | Keep automatic **submission confirmation** email to guests. Stop all automatic progress and status emails. Front Desk and Management handle all subsequent guest communication. | Task 06 approval |
| **Q-11** | Management receives new complaint notifications upon submission. The assigned department is notified only after Management approves assignment. | Task 06 approval |
| **Q-6** | Replace manual reference-plus-email tracking lookup with **secure tracking-link recovery by email** (sends a fresh/valid tracking link to the email on file without exposing complaint data directly in the response). | Task 06 approval |
| **Q-5** | Anonymous feedback is allowed. Contact details (name, email, phone), room/block, and rating are optional. Use a controlled feedback topic list. (Exact final topic list confirmation remains open under Q-5b if changes from the proposed 6 topics are needed.) | Task 06 approval |

---

## 2. Remaining Unresolved Decisions

None of the items below are approved. They are grouped by whether they require **direct business input** or have a **safe non-blocking recommended default** supported by existing requirements.

### 2.1 Requires Direct Business Input **[Q]**

| ID | Topic / Original Question | Implications | Recommended Default *(not approved)* | Blocks DB? |
|---|---|---|---|---|
| **Q-1** | What is PPCM, and which categories route to PPCM, IT, Audit, Food and Beverage, and Laundry? | Determines server-side routing config (`complaint-routing.js`) and suggested departments. PPCM's meaning and routing **must not be invented**. | Seed `PPCM`, `IT`, `AUDIT`, `FOOD_AND_BEVERAGE`, `LAUNDRY` by name only with no auto-routed categories until defined. | **No** for schema; **Yes** for routing config |
| **Q-3** | Mapping for legacy department keys (`MAINTENANCE`, `RESERVATIONS`, `FINANCE`, `FACILITIES`) and open complaints using them. | Determines how open legacy complaints transition to the 11 new departments without rewriting history. | Keep legacy keys as `isLegacy = true, isAssignable = false` rows; Management manually reassigns open legacy complaints through the normal audited workflow (no silent automatic remap). | **No** for schema; **Backfill** if scripted remap wanted |
| **Q-4** | Does the guest category list change, and what is the category → suggested department mapping? | Current 9 categories point to legacy keys. Changing categories affects guest form options and suggested routing. | Keep the 9 existing categories until Q-1 and Q-3 are answered; update mappings in one server config file once confirmed. | No (config) |
| **Q-7** | Reporting scope for this release. | Determines which reporting endpoints, SQL aggregates, and dashboard views are built in Phase 8/9. | Simple operational counts by status, department, block, and complaint age (no BI/export engine). | No |
| **Q-9** | What Management does with an escalation request; any response-time (SLA) policy? | Determines whether escalation is a flag + alert or requires SLA timers, overdue states, and reminders. | Escalation sets `escalationRequestedAt`, creates a Management alert, and writes an audit event; no SLA timer until Peniel defines one. | No |
| **Q-13b** | Data retention periods for complaints, feedback, guest PII, and audit records (follow-up to approved Q-13). | Determines when controlled PII anonymisation runs and whether automated retention jobs are needed. | No automated purge/anonymisation job in this release; support manual Management-triggered anonymisation once retention periods are set. | No (schema includes anonymisation fields) |
| **Q-18** | Should the guest see the rejection reason? | Determines whether the internal `rejectionReason` is hidden and whether a separate guest-safe rejection note is needed. | Keep internal `rejectionReason` staff-only; Front Desk/Management communicate any guest-facing explanation via guest email or a guest-visible update. | No |

### 2.2 Non-Blocking Workflow, Permission, Migration & Tech Recommendations **[R — NOT APPROVED]**

Existing confirmed requirements support a safe default for each item below. **None are approved until explicitly confirmed.**

| ID | Topic / Original Question | Implications | Recommended Default *(not approved)* | Blocks DB? |
|---|---|---|---|---|
| **Q-8** | Definition of "awaiting guest communication". | Drives the Front Desk queue filter and `awaitingGuestCommunication` flag. Because Q-10 stopped automatic status/progress emails, Front Desk needs a clear signal when staff progress has not yet been communicated. | Flag `true` when a complaint is assigned, a department adds an internal note, a resolution is proposed, or the complaint is closed/rejected after the last `SENT` guest email; clear when a guest email is `SENT` or Front Desk explicitly marks communication handled. | No (boolean column exists) |
| **Q-17** | Tracking-token lifetime after closure or rejection. | Balances guest convenience with limiting long-term exposure of tracking links. | Keep 90-day default from submission, or shorten to 30 days after `CLOSED`/`REJECTED`; staff can regenerate if needed. | No (existing `trackingTokenExpiresAt`) |
| **W-1** | May Management reject a complaint after it has been assigned? | Determines whether `ASSIGNED → REJECTED` and `IN_PROGRESS → REJECTED` are valid transitions and whether open assignments/resolutions must be closed on rejection. | Disallow post-assignment rejection (allow `SUBMITTED → REJECTED` only). After assignment, Management reassigns or closes via resolution. | No |
| **W-2** | Are `CLOSED` or `REJECTED` complaints ever reopened? | Affects terminal-state guarantees, reporting counts, and whether a `REOPENED` state is needed. | No reopening. Terminal states stay terminal; a recurring issue is logged as a new complaint. | No |
| **W-3** | Approve feedback workflow shortcuts (`NEW → ARCHIVED` directly; reopen from `ARCHIVED` by Management only)? | Without `NEW → ARCHIVED`, ordinary compliments require 4 status clicks. | Allow `NEW → ARCHIVED` directly and restrict `ARCHIVED → REVIEWED` reopen to `MANAGEMENT`. | No |
| **WF-4** | Are internal notes and guest emails allowed on `CLOSED` or `REJECTED` complaints? | Existing code blocks updates after `CLOSED`. Under Q-10, Front Desk must be able to email the guest *after* Management closes or rejects a complaint. | Allow `FRONT_DESK` and `MANAGEMENT` to add internal notes and send guest emails on `CLOSED`/`REJECTED` complaints for closure/follow-up communication. Block `DEPARTMENT` accounts once terminal. | No |
| **PERM-1** | Front Desk access to feedback. | Confirmed rule states "all departments and Management can view guest feedback" without explicitly naming Front Desk. | Allow `FRONT_DESK` to view and act on feedback alongside departments and Management. | No |
| **PERM-2** | Who may change feedback status and add feedback notes? | Restricting to Management creates a bottleneck for routine compliments and suggestions. | Allow `MANAGEMENT`, `FRONT_DESK`, and `DEPARTMENT` to transition `NEW → REVIEWED → ACTION_REQUIRED → COMPLETED → ARCHIVED` and add notes; restrict reopen to `MANAGEMENT`. | No |
| **PERM-3** | May Management start work and propose resolutions? | Management both proposing and approving a resolution is self-approval, weakening the two-step control. | Allow `MANAGEMENT` to start work if needed, but do **not** allow Management to self-propose a resolution for its own approval (or require explicit override audit if ever needed). | No |
| **PERM-4** | May Front Desk regenerate or revoke guest tracking tokens? | Front Desk handles guest communication and lost-link requests. | Allow `FRONT_DESK` and `MANAGEMENT` to regenerate/revoke tracking tokens (every action audited). Deny `DEPARTMENT`. | No |
| **PERM-5** | Audit log read access and failed-notification retry permissions. | Operational administration scope. | Restrict both to `MANAGEMENT` only. | No |
| **MIG-2** | Removal of raw tracking tokens from existing `Notification.payload` rows (5 dev rows affected). | Data modification on existing outbox records. Leaving raw tokens in `payload` weakens token hashing. | Approve a one-time backfill scrub replacing `trackingUrl` token query values with `[REDACTED]` in historical `Notification.payload` rows. | **Backfill** (not schema) |
| **MIG-3** | Legacy MD5 tracking hash treatment (9 of 14 dev complaints have 32-char legacy MD5 hashes and cannot be tracked). | Bulk regenerating tokens would require emailing guests unexpectedly. | Leave legacy MD5 hashes untouched; if a guest requests tracking recovery (Q-6) or staff regenerates a token, replace with a fresh SHA-256 token. | No |
| **MIG-4** | Synthetic history records for legacy complaints missing `ComplaintStatusHistory` (8 dev rows). | Timeline queries otherwise see complaints with zero history rows. | Insert one synthetic `SYSTEM` row (`toStatus = SUBMITTED`, note `"Legacy record — initial history not captured"`) without inventing intermediate transitions. | **Backfill** (not schema) |
| **TECH-2** | Adopting `react-router-dom` for the expanded Guest + Staff SPA. | Adds one frontend dependency (requires approval per `AGENTS.md`). Avoids fragile manual `pushState` routing across 10+ staff/guest routes. | Approve `react-router-dom` before Phase 7/8 frontend work begins. | No |

### 2.3 Minor Carry-Over Items (tracked for completeness)

| ID | Topic | Recommended Default *(not approved)* | Blocks DB? |
|---|---|---|---|
| **Q-12** | Session storage: keep JWT bearer in `localStorage` or move to `httpOnly` cookie? | Keep JWT bearer + `tokenVersion` revocation (AUTH-1) + CSP initially; revisit `httpOnly` cookie if API moves to same-site subdomain. | No |
| **Q-15** | Re-confirm: no urgency/priority field in this release. | Keep excluded (existing v1 rule). | No |
| **FB-1** | Guest receives on-screen feedback reference; no guest tracking for feedback. | Approve (keeps feedback lightweight). | No |
| **Q-5b** | Confirm the controlled feedback topic list. | `FACILITIES`, `ACCOMMODATION`, `FOOD`, `STAFF`, `SERVICES`, `OTHER`. | No (enum or config) |

---

## 3. Approval Summary for Next Database-Design Review

All **database foundation blockers** from v2.0 are now resolved and approved:

1. **`Department` table (`TECH-1`, `Q-2`):** Add `Department` (`key`, `name`, `isActive`, `isAssignable`, `isLegacy`, `sortOrder`). Seed all 11 organisational departments with `FRONT_DESK` marked `isAssignable = false`, plus legacy keys marked `isLegacy = true, isAssignable = false`.
2. **Complaint assignment & Block (`Q-16`, `Q-14c`, confirmed Block):** Add nullable `block` enum (`ELIM`, `BETHANY`, `EBENEZER`), `suggestedDepartmentKey`, nullable `departmentKey` (FK → `Department`, cleared for existing `SUBMITTED` rows), `ComplaintAssignment` history table, `ComplaintResolution` proposal/review table, `version` for optimistic concurrency, and controlled PII anonymisation metadata (`anonymisedAt`, `anonymisedByAccountId`) to satisfy `Q-13`.
3. **Delete protection & audit (`Q-13`):** Switch child FKs (`ComplaintUpdate`, `ComplaintStatusHistory`, `ComplaintAssignment`, `ComplaintResolution`, `GuestCommunication`, `Notification`) to `ON DELETE RESTRICT` and add append-only `AuditEvent`.
4. **Update visibility (`Q-14a`, `MIG-1`):** Add `visibility` (`INTERNAL` / `GUEST_VISIBLE`) and `authorAccountId` to `ComplaintUpdate`; backfill existing updates to `GUEST_VISIBLE`.
5. **Notifications (`DB-1`, `Q-10`, `Q-11`, `Q-6`):** Make `Notification.complaintId` nullable, add nullable `feedbackId`, add `dedupeKey`, and enforce a check constraint preventing both `complaintId` and `feedbackId` from being non-null at once (allowing complaint, feedback, or neither for account events). Add `GuestCommunication` and `StaffAlert`.
6. **Staff account security (`AUTH-1`, `Q-2`):** Add `FRONT_DESK` to `StaffRole` and `HistoryActorRole`. Add `tokenVersion`, `passwordChangedAt`, `mustChangePassword`, `failedLoginCount`, `lockedUntil`, `lastLoginAt` to `StaffAccount` and FK `departmentKey → Department`.
7. **Feedback (`Q-5`):** Add `Feedback` (required `reference`, `kind`, `topic`, `message`, `status`; optional `guestName`, `email`, `phone`, `roomNumber`, `block`, `rating`) and `FeedbackActivity`.

**Ready for database-design review:** Yes. Schema design and additive migrations can now be reviewed without waiting on `Q-1`, `Q-3`, `Q-4`, `Q-7`, `Q-9`, or `Q-13b`. Before running the **data backfill script**, confirm `MIG-2`, `MIG-4`, and whether `Q-3` will be manual reassignment or scripted remap.
