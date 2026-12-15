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
| FRONT_DESK | Shared account **[C]** (new role; does not exist in code today) |
| DEPARTMENT | One shared account per department **[C]**, bound to one department |

## 3. Complaint permission matrix

| Capability | MANAGEMENT | FRONT_DESK | DEPARTMENT | Source |
|---|:-:|:-:|:-:|---|
| List and view **all** complaints (full record: guest details, notes, history, communications, resolution) | ✅ | ✅ | ❌ | C |
| View complaints **currently assigned** to own department | ✅ | ✅ | ✅ | C |
| View guest contact details on assigned complaints | ✅ | ✅ | **Q-14** | C/Q |
| Approve assignment / assign / reassign | ✅ | ❌ | ❌ | C |
| Reject complaint (reason required) | ✅ | ❌ | ❌ | C |
| Start work (ASSIGNED → IN_PROGRESS) | ✅ | ❌ | ✅ assigned | C (R for Mgmt) |
| Add internal note / action taken | ✅ | ✅ | ✅ assigned | C |
| Publish guest-visible update | ✅ | ✅ | **Q-14** | Q |
| Submit proposed resolution | ✅ (R) | ❌ | ✅ assigned | C |
| Approve or return proposed resolution | ✅ | ❌ | ❌ | C |
| Close complaint | ✅ (via approval only) | ❌ | ❌ | C |
| Compose / send guest email | ✅ | ✅ | ❌ | C |
| View guest communication history | ✅ | ✅ | **Q-14** | C/Q |
| Request Management escalation | n/a | ✅ | ❌ (R) | C |
| Regenerate / revoke guest tracking token | ✅ | ✅ (R) | ❌ | C/R |
| Access after reassignment away | — | — | **Q-14** ([R] none) | Q |

## 4. Feedback permission matrix

| Capability | MANAGEMENT | FRONT_DESK | DEPARTMENT | Source |
|---|:-:|:-:|:-:|---|
| View all feedback | ✅ | ✅ (R) | ✅ | C (Front Desk: R) |
| Change feedback status / add notes | ✅ | ✅ (R) | ✅ (R) | R |
| Reopen archived feedback | ✅ | ❌ (R) | ❌ (R) | R |

> "All departments and Management can view guest feedback" is **[C]**. Front Desk access to feedback and who may change feedback status are **[R]** and need approval.

## 5. Administration

| Capability | MANAGEMENT | FRONT_DESK | DEPARTMENT | Source |
|---|:-:|:-:|:-:|---|
| Create / activate / deactivate shared accounts | ✅ | ❌ | ❌ | C |
| Reset another account's password | ✅ | ❌ | ❌ | C |
| Change own password | ✅ | ✅ | ✅ | E |
| Change system configuration (departments, categories) | ✅ | ❌ | ❌ | C |
| View audit log | ✅ (R) | ❌ | ❌ | R |
| View / retry failed notifications | ✅ (R) | ❌ | ❌ | R |
| Reports | ✅ | Q-7 | Q-7 | C/Q |

## 6. Guest (public) access

| Capability | Source |
|---|---|
| Submit complaint, submit feedback | C |
| View own complaint with a valid, unexpired, unrevoked tracking token: status, guest-visible updates, approved resolution | C |
| Manual lookup by reference + email | E, under review (Q-6) |
| Never: internal notes, audit records, assignment history internals, staff account identifiers, recipient addresses | C |

## 7. Shared-account accountability limits **[C]**

- Actions are recorded as "performed by account *X* (role *R*)". The system must not claim an individual performed them.
- Individual accountability depends on Peniel's operational controls (shift logs, password custody, rotation when staff leave).
- **[R]** A password reset or deactivation immediately ends every active session of that account.
