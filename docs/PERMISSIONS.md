# Permissions & Access Boundaries — Authoritative

Labels: **[C]** confirmed · **[E]** existing · **[R]** recommended (not approved) · **[Q-n]** open (see `PRD.md` §14).

## 1. Principles

1. **[C]** Every permission is enforced by the backend. The UI only hides controls.
2. **[C]** A department's access is decided by the complaint's **current assignment**, not by its category.
3. **[C]** Guests never reach staff endpoints. Public endpoints return guest-safe projections only.
4. **[R]** Permissions are defined in one server-side map (role × action) and checked in middleware (role) **and** in the service (record scope).
5. **[R]** Out-of-scope records return `404` to departments (no existence leak); forbidden actions on visible records return `403`.

## 2. Roles

| Role | Account model |
|---|---|
| MANAGEMENT | Shared account(s) **[C]** (how many Management accounts: [R] at least one) |
| FRONT_DESK | Shared account **[C]** (permissions come from the `FRONT_DESK` role; Front Desk is not an assignable operational department, **Q-2**) |
| DEPARTMENT | One shared account per assignable operational department **[C]**, bound to one department. PPCM (People, Process and Culture Management) and Audit have the same baseline permissions as other departments (**Q-1**) |

## 3. Complaint permission matrix

| Capability | MANAGEMENT | FRONT_DESK | DEPARTMENT | Source |
|---|:-:|:-:|:-:|---|
| List and view **all** complaints (full record: guest details, notes, history, communications, resolution) | ✅ | ✅ | ❌ | C |
| View complaints **currently assigned** to own department | ✅ | n/a (sees all; not assignable, Q-2) | ✅ | C |
| View guest name, room, and block on assigned complaints | ✅ | ✅ | ✅ (Q-14b) | C |
| View guest phone, email, and communication history | ✅ | ✅ | ❌ (Q-14b) | C |
| Approve assignment / assign / reassign | ✅ | ❌ | ❌ | C |
| Reject complaint (SUBMITTED only, reason required) | ✅ | ❌ | ❌ | C (W-1) |
| Start work (ASSIGNED → IN_PROGRESS) | ✅ (R) | ❌ | ✅ assigned | C (R for Mgmt) |
| Add new private `ComplaintUpdate` internal note / action taken | ❌ retired | ❌ retired | ❌ retired | C (COMM-7) |
| View historical private `ComplaintUpdate` internal notes & Management Attention Requests | ✅ | ✅ | Own historical notes only (no MGMT/FD notes or attention requests) | C (COMM-4, COMM-7) |
| View shared **Internal Conversation** (`ComplaintMessage`) history | ✅ (all periods) | ✅ (all periods) | ✅ (own **active** assignment period only) | C (COMM-2, COMM-3) |
| Post shared **Internal Conversation** message (non-guest-visible, no email/flag trigger) | ✅ | ✅ | ✅ assigned (terminal rules finalised in S3) | C (COMM-2) |
| View prior assignment period's shared messages after reassignment | ✅ | ✅ | ❌ (backend-enforced) | C (COMM-3) |
| Publish guest-visible update (incl. post-close for Mgmt/FD) | ✅ | ✅ | ❌ (Q-14a) | C (Q-14a, WF-4) |
| Submit proposed resolution | ❌ (PERM-3) | ❌ | ✅ assigned | C (PERM-3) |
| Approve or return proposed resolution | ✅ | ❌ | ❌ | C |
| Close complaint | ✅ (via approval only) | ❌ | ❌ | C |
| Compose / send guest email (incl. post-close/reject) | ✅ | ✅ | ❌ | C (WF-4) |
| Dismiss `awaitingGuestCommunication` flag (audited) | ✅ | ✅ | ❌ | C (Q-8) |
| Submit Front Desk Management Attention Request (internal intervention; not status/priority change) | ❌ (views history) | ✅ | ❌ | C (ESC-REMOVE) |
| Regenerate / revoke guest tracking token | ✅ | ❌ | ❌ | C (PERM-4, Phase S4H-2) |
| Access after reassignment away | ✅ (all) | ✅ (all) | ❌ (Q-14c) | C |

## 4. Feedback permission matrix **[C, PERM-1 / PERM-2 / W-3]**

| Capability | MANAGEMENT | FRONT_DESK | DEPARTMENT | Source |
|---|:-:|:-:|:-:|---|
| View all feedback | ✅ | ✅ | ✅ | C |
| Add internal feedback notes | ✅ | ✅ | ✅ | C |
| Update feedback status (`NEW → REVIEWED → ACTION_REQUIRED → COMPLETED → ARCHIVED`) | ✅ | ✅ | ❌ | C |
| Archive feedback directly (e.g. `NEW → ARCHIVED`) | ✅ | ❌ | ❌ | C (W-3) |
| Reopen archived feedback | ✅ | ❌ | ❌ | C (W-3) |

## 5. Administration

| Capability | MANAGEMENT | FRONT_DESK | DEPARTMENT | Source |
|---|:-:|:-:|:-:|---|
| Create / activate / deactivate shared accounts | ✅ | ❌ | ❌ | C |
| Reset another account's password | ✅ | ❌ | ❌ | C |
| Change own password | ✅ | ✅ | ✅ | E |
| Change system configuration (departments, categories) | ✅ | ❌ | ❌ | C |
| View audit log | ✅ | ❌ | ❌ | C (PERM-5) |
| Modify or delete audit records | ❌ | ❌ | ❌ | C (C8) |
| View / manually retry failed notifications | ✅ | ❌ | ❌ | C (PERM-5) |
| Initiate controlled PII anonymisation *(backend API retained; not exposed in Staff Portal UI per Phase S4G)* | ✅ | ❌ | ❌ | C (Q-13) |
| Management reporting & CSV export | ✅ | ❌ | ❌ | C (Q-7) |

## 6. Guest (public) access

| Capability | Source |
|---|---|
| Submit complaint, submit feedback | C |
| View own complaint with a valid, unexpired, unrevoked tracking token (active while open; expires 30 days after closure/rejection): status, guest-visible updates, approved resolution | C (Q-17) |
| Secure tracking-link recovery by email (replaces manual reference + email lookup; required for legacy MD5 hashes) | C (Q-6, MIG-3) |
| Never: internal notes, internal rejection reasons (Q-18), audit records, assignment history internals, staff account identifiers, recipient addresses | C |

## 7. Shared-account accountability limits **[C]**

- Actions are recorded as "performed by account *X* (role *R*)". The system must not claim an individual performed them.
- Individual accountability depends on Peniel's operational controls (shift logs, password custody, rotation when staff leave).
- **[C]** A password change, administrative reset, or deactivation immediately ends every active session of that account (**AUTH-1**).
