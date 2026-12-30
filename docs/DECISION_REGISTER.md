# Business & Technical Decision Register — v2.2 (2026-12-15)

**Status:** Consolidates all decisions explicitly approved in **Task 06** (database foundation, core permissions & notifications), **Phase 2A** (schema & migration implementation), and **Phase 2B** (business & workflow finalisation).
**Rule:** Items labelled **[C] Approved** are binding requirements. Items labelled **[R] Technical Recommendation (NOT APPROVED)** or **[Q] Open** must not be implemented without explicit sign-off. Superseded recommendations are preserved for history and marked **[SUPERSEDED]**.

---

## 1. Approved Decisions **[C]**

### 1.1 Database Foundation & Core Architecture (Approved — Task 06 & Phase 2A)

| ID | Approved Decision | Source |
|---|---|---|
| **Q-16** | Existing `SUBMITTED` complaints return to Management review at cut-over (`departmentKey = null`, former department preserved in `suggestedDepartmentKey`). `IN_PROGRESS`, `CLOSED`, and other statuses are not altered. *(Implemented locally in Phase 2A M4a.)* | Task 06 / Phase 2A |
| **Q-2** | Front Desk remains in the 11-department organisational list (`isAssignable = false`), is **not** an assignable operational department, and receives its permissions from the `FRONT_DESK` staff role. *(Implemented in Phase 2A M3.)* | Task 06 / Phase 2B |
| **Q-13** | No ordinary hard deletion of complaints, history, or audit records (`ON DELETE RESTRICT`). Preserve audit records and operational history. Support controlled Management-initiated PII anonymisation *(backend API/policy retained; not exposed in Staff Portal UI per Phase S4G)*. No automatic deletion or anonymisation in v1. **Automated retention periods remain open (`Q-13b`).** | Task 06 / Phase 2B |
| **MIG-1** | Existing `ComplaintUpdate` rows are classified as `GUEST_VISIBLE` because they were previously visible to guests. *(Implemented locally in Phase 2A M2/M4a/M5.)* | Task 06 / Phase 2A |
| **TECH-1** | `Department` database model with `isActive` and `isAssignable` (plus `isLegacy` for historical preservation). *(Implemented in Phase 2A.)* | Task 06 / Phase 2A |
| **DB-1** | `Notification` records may relate to a complaint, a feedback record, or **neither** (for account-related events), never both simultaneously. *(Implemented in Phase 2A C1.)* | Task 06 / Phase 2A |
| **AUTH-1** | Session revocation (`tokenVersion` on password change/reset/deactivation), login lockout after repeated failures, and forced password change (`mustChangePassword`) after administrative reset. *(Schema implemented in Phase 2A; service enforcement pending Phase 3.)* | Task 06 / Phase 2A |

### 1.2 Departments & Complaint Routing (Approved — Phase 2B)

| ID | Approved Decision | Source |
|---|---|---|
| **Q-1** | **PPCM** means **People, Process and Culture Management**. PPCM is an ordinary operational department with the same baseline permissions as other departments. Audit also remains an ordinary department. There are 11 departments (including non-assignable Front Desk). | Phase 2B approval |
| **Q-4** | Approved 12 guest complaint categories and their suggested departments (suggestions only; Management retains final assignment/reassignment authority):<br>• Room Cleanliness & Housekeeping → `HOUSEKEEPING`<br>• Maintenance & Facilities → `FACILITY`<br>• Food & Dining → `FOOD_AND_BEVERAGE`<br>• Laundry Services → `LAUNDRY`<br>• Staff Conduct & Professionalism → `PPCM` *(always suggests PPCM regardless of the employee's department)*<br>• Security & Safety → `SECURITY`<br>• Internet & Technology → `IT`<br>• Billing & Payments → `ACCOUNTS`<br>• Reservations & Accommodation → `OPERATIONS`<br>• General Service & Operations → `OPERATIONS`<br>• Suspected Irregularities → `AUDIT`<br>• Other / Not Listed → `null` *(no automatic suggestion; Management review)* | Phase 2B approval |
| **Q-3** | Preserve original legacy complaint categories and historical department keys. Open legacy complaints are manually reviewed and reassigned by Management. Do **not** automatically guess new categories for legacy records, and do **not** alter closed or rejected historical complaints merely to fit new categories. | Phase 2B approval |

### 1.3 Feedback Management (Approved — Task 06 & Phase 2B)

| ID | Approved Decision | Source |
|---|---|---|
| **Q-5 / Q-5b** | Anonymous feedback is allowed; rating and contact details are optional. Controlled feedback topics (8): **Facilities, Accommodation, Food, Staff, Services, Security, Overall Experience, Other**. Feedback topics do **not** automatically assign feedback to departments. | Task 06 / Phase 2B |
| **W-3** | Approved feedback lifecycle: `NEW → REVIEWED → ACTION_REQUIRED → COMPLETED → ARCHIVED`. Management can archive feedback directly (e.g. `NEW → ARCHIVED`). Management alone can reopen archived feedback; Front Desk cannot reopen archived feedback. | Phase 2B approval |
| **PERM-1 / PERM-2** | Management and Front Desk can view all feedback and update feedback statuses. All departments can view feedback and add internal notes, but **cannot** change feedback statuses. Only Management can reopen archived feedback. | Phase 2B approval |
| **FB-1** | Guests receive an on-screen confirmation and unique feedback reference. No feedback tracking portal, tracking link, or automatic progress emails. | Phase 2B approval |

### 1.4 Complaint Workflow, Communication & Escalation (Approved — Task 06 & Phase 2B)

| ID | Approved Decision | Source |
|---|---|---|
| **Q-14a** | Departments write internal notes only. Front Desk and Management control all guest-visible updates and guest communications. | Task 06 / Phase 2B |
| **Q-14b** | Departments see guest name, room, and block on complaints currently assigned to them, but **not** guest phone, email, or guest communication history. | Task 06 |
| **Q-14c** | Departments lose operational access to a complaint once reassigned away. Management and Front Desk retain full visibility. | Task 06 / Phase 2B |
| **Q-10** | Keep automatic submission confirmation email to guests. Stop all automatic progress and status emails. Front Desk and Management handle subsequent guest communication. | Task 06 / Phase 2B |
| **Q-11** | Management receives new complaint notifications upon submission. The assigned department is notified only after Management approves assignment. | Task 06 |
| **W-1** | Management can reject complaints **only** while they are `SUBMITTED`. | Phase 2B approval |
| **W-2** | `CLOSED` and `REJECTED` are terminal states. Complaints cannot be reopened. Recurring issues require a new complaint (which may reference a previous complaint). | Phase 2B approval |
| **Q-15** | No guest-selected urgency or priority field. | Phase 2B approval |
| **PERM-3** | Management cannot directly propose a departmental resolution and approve its own proposal. Departments propose resolutions; Management reviews and approves or returns them. | Phase 2B approval |
| **WF-4** | Front Desk and Management can communicate with guests and add notes after `CLOSED` or `REJECTED`. Post-closure communication does **not** reopen the complaint. Departments cannot communicate directly with guests. | Phase 2B approval |
| **Q-18** | Internal rejection reasons are private. Guest-facing explanations must be separately written as guest-visible updates or guest communications. | Phase 2B approval |
| **Q-8** | Introduce an `awaitingGuestCommunication` flag visible to Front Desk and Management. Meaningful progress updates or resolution events can trigger it; **ordinary internal notes must not trigger it**. Successful guest communication clears it; Front Desk or Management can dismiss it when communication is unnecessary, and every dismissal must be recorded in the audit trail. *(Requires a future additive migration.)* | Phase 2B approval |
| **Q-9** | **[SUPERSEDED by `ESC-REMOVE`]** Originally approved Management-controlled formal escalation without SLAs; formal escalation is now removed from the active system while Front Desk **Management Attention Requests** remain active separately. | Phase 2B approval *(superseded)* |
| **ESC-REMOVE** | **Remove formal complaint escalation; preserve Front Desk Management Attention Requests.** Management formal escalation/acknowledgement actions, badges, timeline events, API routes (`/escalate`, `/escalation/acknowledge`), and active exposure of `Complaint.escalation*` fields are removed. Front Desk **Management Attention Requests** (`POST /request-management-attention`, `ManagementAttentionPanel.jsx`) remain active solely as an internal intervention mechanism (not a status or priority change). Historical `Complaint.escalation*` columns, FKs, index, `Complaint_escalation_integrity_chk`, `AuditEvent` history, and `NotificationType.INTERNAL_COMPLAINT_ESCALATED` enum/outbox rows are retained non-destructively as deprecated historical structures. Operations Overview replaces `Escalated` with **Pending Review** (`RESOLUTION_SUBMITTED`). | Owner decision (2026-12-30) |

### 1.5 Tracking, Auth, Security, Audit & Reporting (Approved — Task 06 & Phase 2B)

| ID | Approved Decision | Source |
|---|---|---|
| **Q-6 / Q-12** | Use secure, unpredictable bearer-token tracking links for now (with revocation, log/referrer leakage protection, and CSP); replace manual reference+email lookup with secure tracking-link recovery by email. `HttpOnly` cookie authentication can be reconsidered when shared custom-domain infrastructure supports it. | Task 06 / Phase 2B |
| **Q-17** | Tracking links remain valid while complaints are active, and expire **30 days after closure or rejection**. *(Requires schema/service alignment with existing `trackingTokenExpiresAt`; see `DATABASE_DESIGN.md`.)* | Phase 2B approval |
| **PERM-4** | **Management alone** can revoke and regenerate tracking tokens; regenerating a token invalidates the previous token. Front Desk and Departments cannot manage tracking tokens. *(Updated in Phase S4H-2; supersedes Phase 2B Front Desk tracking-token permission.)* | Phase 2B / Phase S4H-2 approval |
| **PERM-5 / C8** | Management alone can view audit logs and manually retry failed notifications (automatic notification-worker retries remain enabled). Audit records must be protected against ordinary modification and deletion via **both application-level and PostgreSQL-level safeguards** (tested), without claiming triggers stop privileged database administrators. *(PostgreSQL trigger requires a future additive migration.)* | Phase 2B approval |
| **Q-7** | Management reporting in v1 includes: complaints by status, department, block, and age; feedback volume, topics, and status distribution; date-range filtering; and CSV export. Exclude advanced analytics, staff performance rankings, and automated SLA reporting from v1. | Phase 2B approval |
| **MIG-3** | Preserve legacy MD5 tracking hashes. Do not treat them as modern secure credentials or silently convert them; require a new secure tracking link through the approved recovery process where legacy tracking cannot be supported securely. | Phase 2B approval |
| **MIG-4** | Do **not** fabricate historical assignment, resolution, staff-action, or timestamp records. Preserve existing historical data and distinguish it from activity recorded by the upgraded system. | Phase 2B approval |

### 1.6 Communication Workspace & Internal Conversation (Approved — Phase S2, 2026-12-21)

| ID | Approved Decision | Source |
|---|---|---|
| **COMM-1** | Complaint details provides a single floating **Messages** button opening a compact, Apple-inspired, Botanical Alabaster floating communication panel with two sections: **Internal Conversation** and **Guest Email** (minimal controls; no unnecessary tabs/menus). | Phase S2 approval |
| **COMM-2** | One shared internal conversation per complaint supporting WhatsApp-like bubbles, replies, short conversational messages, and persistent history for `MANAGEMENT`, `FRONT_DESK`, and the currently assigned `DEPARTMENT`. Attribution uses shared staff accounts/roles only (never individual employees). Internal messages never send guest emails or trigger `awaitingGuestCommunication` (**Q-8**, **Q-10**). | Phase S2 approval |
| **COMM-3** | **Backend-enforced assignment-period visibility:** `MANAGEMENT` and `FRONT_DESK` see the full conversation history across reassignments. The currently assigned `DEPARTMENT` sees only messages created during its own active assignment period. Reassigned-away departments lose access; newly assigned departments cannot see prior assignment periods' messages. | Phase S2 approval |
| **COMM-4** | Existing `ComplaintUpdate` private internal notes (including `MANAGEMENT`/`FRONT_DESK` notes and `FRONT_DESK` Management Attention Requests) and `GUEST_VISIBLE` progress updates remain strictly separate from shared conversation messages. Existing `ComplaintUpdate` visibility rules must **not** be weakened. A dedicated **`ComplaintMessage`** model is the preferred architecture (implemented in Phase S3B). | Phase S2 approval |
| **COMM-5** | **Guest Email** remains a separate section inside the floating panel, reusing existing composition, history, validation, idempotency, and outbox delivery behaviour. Strictly `MANAGEMENT` and `FRONT_DESK` only; `DEPARTMENT` receives neither access nor guest contact PII (**Q-14b**). | Phase S2 approval |
| **COMM-6** | Automatic message updates use lightweight HTTP polling only while the communication panel is open and the browser tab is visible, preserving unsent drafts across refreshes. No WebSockets, Redis, or extra real-time infrastructure. | Phase S2 approval |
| **COMM-7** | **Retire new private complaint internal notes:** New `ComplaintUpdate` rows with `visibility: "INTERNAL"` (or omitted visibility) are retired in both the Complaint Details UI and `addComplaintProgressUpdate()` (no schema change). Shared **Internal Conversation** (`ComplaintMessage`) inside the floating **Messages** workspace is the sole channel for new staff-to-staff internal complaint communication. Existing historical `INTERNAL` rows remain preserved read-only under existing privacy boundaries. `GUEST_VISIBLE` tracking updates remain available to `MANAGEMENT` and `FRONT_DESK` only (including `CLOSED`/`REJECTED` per **WF-4**/**Q-18**). Front Desk → Management Attention Requests remain active via `requestManagementAttention()` and are displayed exclusively inside `ManagementAttentionPanel` (for both `MANAGEMENT` and `FRONT_DESK`). Feedback internal notes (`FeedbackActivity`) are unaffected. | Phase S5B–S5D approval |

### 1.7 Public Guest Care Landing Page & Multi-Frontend Architecture (Approved — Phases 0–5A, 2026-12-26)

| ID | Approved Decision | Source |
|---|---|---|
| **GC-1** | **Standalone Guest Care Landing Page:** `frontend/guest-care/` is a standalone, static, zero-backend-API (`connect-src 'none'`) public hospitality landing page that introduces Peniel Guest Care and links directly to the existing Guest Portal complaint submission, tracking, and feedback workflows (with discreet footer-only Staff Login). It does not replace the Guest Portal or alter backend complaint-management functionality. | Guest Care Phase 0–R3 approval |
| **GC-2** | **Independent Vercel Projects & `support.penielapartments.com`:** Operate three separate frontend applications as independent Vercel projects: `frontend/guest-care/` (`peniel-guest-care`, planned `https://support.penielapartments.com` — not yet deployed or domain-connected), `frontend/guest/` (`https://guest.penielapartments.com`), and `frontend/staff/` (`https://staff.penielapartments.com`). Backend `CLIENT_ORIGIN` remains `https://guest.penielapartments.com` so emailed tracking links and Guest Portal CORS stay intact; `support.penielapartments.com` is not added to backend CORS. | Guest Care Phase 0 / 5A audit |
| **GC-3** | **Shared Frontend Resources:** `frontend/shared/` contains approved shared design tokens (`tokens.css`), UI primitives, `BrandLogo`, and HTTP client imported at build time by the independent frontend applications. It is **not** a fourth deployable application and must not hold portal-specific business logic or auth state. Independent Vercel builds require **Include source files outside of the Root Directory in the Build Step = ON**. | Guest Care Phase 2 / 5A audit |
| **GC-4** | **Temporary Stock Photography Policy:** Until authentic Peniel photography is available, three verified genuine camera photographs from Unsplash (`aPD1yNUYP0w`, `mVLMZiILyxM`, `3yXmsLghPX4`, Unsplash License, locally hosted WebP + JPEG) are approved strictly as **temporary stock imagery** in `frontend/guest-care/`, documented in `frontend/guest-care/src/assets/temp-stock/STOCK_MANIFEST.md` and `frontend/guest-care/src/config/mediaAssets.js`. None depict actual Peniel properties, and **all three must be replaced with authentic Peniel photography once available**. *(Visible on-page disclosure remains an open launch prerequisite — see `GC-STOCK-DISCLOSURE` in §3.)* | Guest Care Phase R1 approval |

---

## 2. Superseded Prior Recommendations **[SUPERSEDED]**

| ID | Earlier Recommendation (v2.1) | Replaced By (v2.2 / Phase S2) |
|---|---|---|
| **PRD §3 (v2.2) "No chat"** | **[R]** Recommending no chat functionality in the system. | **Partially superseded by Phase S2 `COMM-1` / `COMM-2` [C]:** Complaint-scoped shared internal staff conversation (`MANAGEMENT`, `FRONT_DESK`, currently assigned `DEPARTMENT`) is now approved. External chat channels (SMS/WhatsApp), uploads, AI classification, multi-property, Redis, and microservices remain out of scope. |
| **MIG-4 (v2.1)** | Inserting a synthetic `SYSTEM` `"Legacy record"` status-history row for legacy complaints. | **Superseded by Phase 2B MIG-4 [C]:** Do not fabricate historical records. |
| **PERM-2 (v2.1)** | Allowing all staff roles (including departments) to change feedback statuses. | **Superseded by Phase 2B PERM-2 [C]:** Management and Front Desk change statuses; departments view and add internal notes only. |
| **Q-8 (v2.1)** | Triggering `awaitingGuestCommunication` on every departmental internal note. | **Superseded by Phase 2B Q-8 [C]:** Meaningful progress/resolution events trigger it; ordinary internal notes must not trigger it. |
| **Q-7 (v2.1)** | Excluding CSV export and date-range filtering from v1 reporting. | **Superseded by Phase 2B Q-7 [C]:** Date-range filtering and CSV export are included in v1 Management reporting. |
| **Q-14a (v2.2)** | Departments write `ComplaintUpdate` internal notes; Front Desk and Management control guest-visible updates and guest communications. | **Partially revised by Phase S5B–S5D `COMM-7` [C]:** New `ComplaintUpdate` `INTERNAL` notes are retired for all roles; `ComplaintMessage` (**Internal Conversation**) is the sole channel for new staff-to-staff complaint communication. Front Desk and Management continue to exclusively control `GUEST_VISIBLE` updates and guest communications, and historical `INTERNAL` notes remain read-only. |
| **PERM-4 (v2.2 / Phase 2B)** | Allowing both Management and Front Desk to revoke and regenerate guest tracking tokens. | **Superseded by Phase S4H-2 `PERM-4` [C]:** **Management alone** may revoke or regenerate guest tracking tokens. `FRONT_DESK` and `DEPARTMENT` are denied at route, service, and UI layers. |
| **Q-9 (Formal escalation)** | Management-controlled formal complaint escalation and acknowledgement workflow (`/escalate`, `/escalation/acknowledge`, `Formal Escalation` panel, `Escalated` badges/KPI/tab). | **Superseded by `ESC-REMOVE` [C]:** Formal escalation is removed from the active API and Staff Portal UI. Front Desk **Management Attention Requests** remain active separately in `ManagementAttentionPanel`, and legacy DB/outbox structures are retained non-destructively as deprecated history. |
| **Single-SPA topology (v2.2 / `client/vercel.json`)** | Serving Guest and Staff experiences from a single React SPA bundle deployed from `client/`. | **Superseded by `GC-2` / `GC-3` [C]:** Three independent Vercel frontend projects (`frontend/guest-care/`, `frontend/guest/`, `frontend/staff/`) sharing build-time resources from `frontend/shared/`. Legacy `client/` is retained read-only. |

---

## 3. Remaining Unresolved Decisions **[Q / R — NOT APPROVED]**

| ID | Status | Topic & What Remains Unresolved | Blocks |
|---|---|---|---|
| **Q-13b** | **[Q] Open** | Formal Peniel data-retention periods and legal/NDPA retention schedule for automated retention rules. *(Manual Management-initiated anonymisation is approved, but no automated retention/deletion runs in v1.)* | Automated retention jobs (post-v1) |
| **MIG-2 (Redaction)** | **[Q] Gated** | Auditing historical `Notification.payload` rows for raw tracking tokens and producing a dry-run report is approved; **actual redaction is NOT approved** until the dry-run report is reviewed and explicitly approved. | Historical payload redaction |
| **TECH-2** | **[R] Gated** | Frontend routing: inspect existing routing implementation first; retain it if it cleanly supports Guest Portal + Staff Portal, and adopt `react-router-dom` **only** if a documented technical need justifies it. No dependency change is authorised yet. | Phase 7/8 frontend routing |
| **PROD-ENV** | **[Q] Open** | Production `DEPT_*_EMAIL` / `DEPT_*_HEAD_EMAIL` addresses for all 10 assignable departments and read-only production database preflight inspection. | Production deployment |
| **ESCALATION-THRESHOLD** | **[SUPERSEDED]** | Formal escalation removed under **`ESC-REMOVE`**; no internal escalation threshold is planned. | — |
| **ALERT-MECHANISM** | **[R] Technical** | Whether Front Desk departmental-update notifications and Management escalation notifications use email outbox rows, a `StaffAlert` DB table, or both (Phase 2A deferred `StaffAlert`). | Phase 4/6 notification design |
| **COMM-S3-DESIGN** | **[Q] Phase S3** | Unresolved technical design for `ComplaintMessage`: (1) representing and linking assignment periods to messages (`assignmentId` FK vs timestamp window), (2) enforcing assignment-history visibility in backend queries (incl. legacy complaints with zero assignment rows), (3) `clientRequestId` idempotency and rate limiting, (4) message retention, immutability, and `AuditEvent` payload policy, (5) terminal-complaint (`CLOSED`/`REJECTED`) read/write rules per role, and (6) lightweight incremental polling endpoint contract (`after` cursor, limits, pagination, `replyTo` structure). | Phase S3 backend & schema design |
| **GC-STOCK-DISCLOSURE** | **[Q] Open** | **Visible on-page stock-imagery disclosure for `frontend/guest-care/`:** Three temporary Unsplash photographs (`aPD1yNUYP0w`, `mVLMZiILyxM`, `3yXmsLghPX4`) are currently used; none depict actual Peniel properties, and their sources, licences, and temporary status are documented in `frontend/guest-care/src/assets/temp-stock/STOCK_MANIFEST.md`. Visible on-page illustrative-image notices were deliberately removed following the owner's earlier preference (`eb3d6ae`), so **visible on-page disclosure is currently absent**. Public deployment still requires an explicit decision to (a) restore subtle visible disclosure, (b) replace the images with authentic Peniel photography, or (c) formally accept the risk of launching without visible disclosure. **No owner waiver is recorded as approved.** | Public deployment of `support.penielapartments.com` |
