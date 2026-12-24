# Complaint & Feedback Workflows — Authoritative

Labels: **[C]** confirmed · **[E]** existing · **[R]** recommended · **[Q-n]** open (see `PRD.md` §14).

## 1. Complaint states **[C]**

| State | Meaning |
|---|---|
| SUBMITTED | Received from guest; awaiting Management review |
| ASSIGNED | Management approved the assignment to a department |
| IN_PROGRESS | Department is working on it (also the state after a resolution is returned) |
| RESOLUTION_SUBMITTED | Department proposed a resolution; awaiting Management approval |
| CLOSED | Management approved the resolution (terminal) |
| REJECTED | Management rejected the complaint with a recorded reason (terminal) |

**[E]** Current code uses `SUBMITTED, IN_PROGRESS, RESOLVED, CLOSED`. `RESOLVED` is retired by the migration (`MIGRATION_PLAN.md`).

```mermaid
stateDiagram-v2
  [*] --> SUBMITTED: Guest submits
  SUBMITTED --> ASSIGNED: Management approves and assigns
  SUBMITTED --> REJECTED: Management rejects (reason)
  ASSIGNED --> IN_PROGRESS: Department starts work
  ASSIGNED --> ASSIGNED: Management reassigns (reason)
  IN_PROGRESS --> ASSIGNED: Management reassigns (reason)
  IN_PROGRESS --> RESOLUTION_SUBMITTED: Department proposes resolution
  RESOLUTION_SUBMITTED --> CLOSED: Management approves
  RESOLUTION_SUBMITTED --> IN_PROGRESS: Management returns (reason)
  CLOSED --> [*]
  REJECTED --> [*]
```

## 2. Transition rules

| # | From → To | Actor | Required input | Source |
|---|---|---|---|---|
| T1 | (new) → SUBMITTED | Guest | Valid form incl. Block | C |
| T2 | SUBMITTED → ASSIGNED | MANAGEMENT | Active, assignable department; optional note | C |
| T3 | SUBMITTED → REJECTED | MANAGEMENT | Reason (required) | C |
| T4 | ASSIGNED → IN_PROGRESS | DEPARTMENT (assigned); MANAGEMENT [R] | — | C |
| T5 | ASSIGNED/IN_PROGRESS → ASSIGNED (other dept) | MANAGEMENT | New department, reason | C |
| T6 | IN_PROGRESS → RESOLUTION_SUBMITTED | DEPARTMENT (assigned) only (**PERM-3**) | Resolution summary | C |
| T7 | RESOLUTION_SUBMITTED → CLOSED | MANAGEMENT | Optional note | C |
| T8 | RESOLUTION_SUBMITTED → IN_PROGRESS | MANAGEMENT | Reason (required) | C |

Rules:
- **[C]** No other transitions. Departments can never reach `ASSIGNED`, `CLOSED`, or `REJECTED`, or skip `RESOLUTION_SUBMITTED`. Management cannot directly propose a departmental resolution and approve its own proposal (**PERM-3**). Front Desk performs **no** status transitions.
- **[C]** Management can reject complaints **only** while they are `SUBMITTED` (**W-1**). Internal rejection reasons remain private (**Q-18**).
- **[C]** `CLOSED` and `REJECTED` are terminal states. Complaints cannot be reopened (**W-2**). Recurring issues require a new complaint (which may reference a previous complaint).
- **[C]** Every transition is atomic: state change, status history, assignment/resolution record, audit event, and any outbox rows in one database transaction, guarded by optimistic concurrency (`version`).

## 3. Non-transition complaint actions

| Action | Actors | Effect | Source |
|---|---|---|---|
| Historical private internal note (`ComplaintUpdate`, `INTERNAL`) | Read-only (creation retired for all roles) | Historical rows preserved read-only under existing privacy rules; new creation blocked in UI and `addComplaintProgressUpdate()` | C (COMM-4, COMM-7) |
| Shared internal conversation message (`ComplaintMessage`) | MGMT, FD (all periods); currently assigned DEPT (own active assignment period; read-only on final `CLOSED` assignment) | Separate from `ComplaintUpdate`; shared-account attributed; never sends guest emails or triggers `awaitingGuestCommunication`; backend-enforced reassignment privacy (**COMM-2**, **COMM-3**) | C (COMM-2, COMM-3, COMM-7) |
| Management Attention Request | FD only (`requestManagementAttention()`) | Persists `[Management Attention Request]` `INTERNAL` note + `INTERNAL_COMPLAINT_ESCALATED` notification + audit event; displayed solely inside `ComplaintEscalationPanel` for `MANAGEMENT` and `FRONT_DESK` | C (Q-9, COMM-7) |
| Guest-visible update (`ComplaintUpdate`, `GUEST_VISIBLE`) | MGMT, FD (any state, incl. post-close/reject) | Shown on tracking page; no automatic email (**Q-10**); used for guest-facing rejection explanations (**Q-18**) | C (Q-14a, WF-4, COMM-7) |
| Guest email (`GuestCommunication`) | MGMT, FD (any state, incl. post-close/reject) | Recorded in communication history; delivered via outbox; clears `awaitingGuestCommunication` and updates `lastGuestCommunicationAt` on `SENT`; does **not** reopen terminal complaints | C (WF-4, Q-8, COMM-5) |
| Dismiss `awaitingGuestCommunication` | MGMT, FD | Clears flag when guest communication is unnecessary; recorded in `AuditEvent` | C (Q-8) |
| Escalation flag | FD, MGMT | Flags complaint for Management review and notifies Management; no automatic reassignment, disciplinary action, or invented SLA deadline | C (Q-9) |
| Regenerate / revoke tracking token | MGMT only (not FD or DEPT) | Invalidates previous token; active while open, expires 30 days after `CLOSED`/`REJECTED` | C (PERM-4, Q-17, Phase S4H-2) |

Allowed in which states **[C, WF-4, COMM-7]**: Front Desk and Management may post guest-visible updates and send guest emails in any state including `CLOSED` and `REJECTED` (without reopening the complaint). New private `ComplaintUpdate` `INTERNAL` notes are retired for all roles (**COMM-7**); staff-to-staff internal discussion uses `ComplaintMessage` (**Internal Conversation**). Feedback internal notes (`FeedbackActivity`, §4 below) are unchanged.

## 4. Feedback lifecycle **[C, W-3, PERM-1, PERM-2]**

| State | Meaning |
|---|---|
| NEW | Received |
| REVIEWED | Read by staff |
| ACTION_REQUIRED | Needs follow-up |
| COMPLETED | Follow-up done |
| ARCHIVED | Filed (reopenable by Management only) |

```mermaid
stateDiagram-v2
  [*] --> NEW
  NEW --> REVIEWED: Management / Front Desk
  NEW --> ARCHIVED: Management direct archive
  REVIEWED --> ACTION_REQUIRED: Management / Front Desk
  REVIEWED --> ARCHIVED: Management / Front Desk
  ACTION_REQUIRED --> COMPLETED: Management / Front Desk
  COMPLETED --> ARCHIVED: Management / Front Desk
  ARCHIVED --> REVIEWED: Management only (reopen)
```

- **[C]** Feedback never enters the complaint workflow, has no Management approval gate, and topics do not auto-assign feedback to departments.
- **[C]** Management and Front Desk change feedback statuses; Management can archive directly and alone can reopen archived feedback (**W-3**).
- **[C]** Departments can view all feedback and add internal notes, but cannot change feedback statuses (**PERM-2**).
- **[C]** Every status change and note writes a `FeedbackActivity` record and an `AuditEvent`.

## 5. Remaining Open Workflow Points

None for core complaint/feedback transitions. See `DECISION_REGISTER.md` §3 for non-workflow gated items (`Q-13b`, `MIG-2`, `TECH-2`, `ALERT-MECHANISM`, optional `ESCALATION-THRESHOLD`).
