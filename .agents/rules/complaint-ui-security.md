---
description: Security, privacy, RBAC, and mutation-safety governance for the Staff Complaint Detail experience and related staff workflow components.
---

# Security-Sensitive Complaint UI Governance

Applies to `frontend/staff/src/pages/StaffComplaintDetailPage.jsx`, `frontend/staff/src/components/complaints/*`, `frontend/staff/src/pages/StaffDashboardPage.jsx`, and `frontend/staff/src/pages/StaffFeedbackDetailPage.jsx`.

Visual and layout refactoring (including reorganizing complaint detail into a 2-column desktop workspace) must **never** weaken any security, privacy, RBAC, or mutation boundary below.

## 1. Internal vs. Guest-Visible Separation
- Maintain unmistakable visual and semantic separation between **Internal Notes** (`INTERNAL`, staff-only) and **Guest-Visible Progress Updates** (`GUEST_VISIBLE`) or **Guest Communications** (email thread).
- Never merge internal notes into the guest communication thread or style them ambiguously so staff could accidentally send internal commentary to a guest.
- Internal rejection reasons and internal notes must never be surfaced in guest-facing components or Guest Portal views.

## 2. Role-Specific Permission Boundaries
- **`MANAGEMENT`:**
  - May assign or reject `SUBMITTED` complaints, reassign `ASSIGNED`/`IN_PROGRESS` complaints (never while a resolution is pending), approve or return `RESOLUTION_SUBMITTED` resolutions, perform permitted legacy `RESOLVED -> CLOSED`, send guest communications, dismiss awaiting-communication, acknowledge escalations, manage tracking tokens, anonymise eligible terminal complaints (`>= 12 months`), and access `/accounts` and `/notifications`.
  - Must **never** be offered controls to self-propose a departmental resolution (PERM-3).
- **`FRONT_DESK`:**
  - Sees all complaints and guest contact details, sends guest communications (including on terminal `CLOSED`/`REJECTED` complaints without reopening), dismisses awaiting-communication, requests Management attention, manages tracking tokens, and updates feedback status.
  - Must **never** see Management-only controls (assign, reassign, reject, approve/return resolution, anonymise) or Department-only work/resolution controls, and must remain blocked from `/accounts` and `/notifications`.
- **`DEPARTMENT`:**
  - Sees only complaints currently assigned to its department, starts work (`ASSIGNED -> IN_PROGRESS`), adds internal notes, submits resolution proposals, and views feedback with internal notes only.
  - Must **never** see guest email, guest phone, `ComplaintGuestCommunicationPanel`, `ComplaintTrackingControls`, `ComplaintAnonymisationPanel`, or any Management/Front Desk controls — even defensively if unexpected fields appear in payloads.

## 3. Guest PII & Anonymised Complaint Protections
- Never render guest contact fields (`email`, `phone`, `toEmail`) for `DEPARTMENT` users on list or detail views.
- When a complaint is anonymised (`isAnonymised` / anonymised timestamp present), keep guest communication and tracking-token controls disabled/hidden and never expose redacted guest identity fields.
- Never log guest PII, message bodies, tracking tokens, or JWT bearer tokens to `console.*`, URLs, or browser storage.

## 4. Mutation Safety, Idempotency & Confirmations
- Preserve the cross-complaint race guard (`activeComplaintIdRef` in `StaffComplaintDetailPage.jsx`) so navigating from Complaint A to Complaint B while a mutation is in flight never overwrites B's state, alerts, or form inputs.
- Preserve single-flight submission locks (`submitting`/pending state) across all workflow forms to prevent duplicate mutations.
- Preserve content-bound `clientRequestId` idempotency snapshots (`{ id, ...normalizedPayload }`) in `ComplaintGuestCommunicationPanel.jsx` and `ComplaintEscalationPanel.jsx` (reuse on ambiguous network/5xx retry for identical content; regenerate if content changes; clear on confirmed success or `duplicate: true`).
- Preserve explicit confirmation dialogs (`ConfirmDialog`) for irreversible or high-impact actions: Reject Complaint, Revoke/Regenerate Tracking Token, Permanent PII Anonymisation, and Staff Account Deactivation/Password Reset.
- Preserve `401` session-expiry logout handling, `403` inline permission feedback (without forced logout), and `409` conflict refresh behaviour.
