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
| T6 | IN_PROGRESS → RESOLUTION_SUBMITTED | DEPARTMENT (assigned); MANAGEMENT [R] | Resolution summary | C |
| T7 | RESOLUTION_SUBMITTED → CLOSED | MANAGEMENT | Optional note | C |
| T8 | RESOLUTION_SUBMITTED → IN_PROGRESS | MANAGEMENT | Reason (required) | C |

Rules:
- **[C]** No other transitions. Departments can never reach ASSIGNED, CLOSED or REJECTED, or skip RESOLUTION_SUBMITTED. Front Desk performs **no** status transitions.
- **[R]** REJECTED from states other than SUBMITTED (for example after assignment) is not allowed unless approved. See open point W-1.
- **[R]** Reopening CLOSED or REJECTED complaints is not supported. See W-2.
- **[R]** Every transition is atomic: state change, status history, assignment/resolution record, audit event and any outbox rows in one database transaction, guarded by an optimistic version check so concurrent actions cannot both succeed.

## 3. Non-transition complaint actions

| Action | Actors | Effect | Source |
|---|---|---|---|
| Internal note / action taken | MGMT, FD, assigned DEPT | Stored as INTERNAL; never guest-visible; Front Desk alerted when a department writes | C |
| Guest-visible update | MGMT, FD (not DEPT, Q-14a) | Shown on tracking page; no automatic email (Q-10) | C |
| Guest email | MGMT, FD | Recorded in communication history; delivered via outbox; updates last-communication date when sent | C |
| Escalation request | FD | Recorded; Management alerted; follow-up per Q-9 | C |
| Regenerate / revoke tracking token | MGMT, FD (R, PERM-4) | Old token stops working | C/R |

Allowed in which states: notes and guest emails in any state ([R] including CLOSED/REJECTED, for follow-up communication); departments only while the complaint is assigned to them and not terminal.

## 4. Feedback lifecycle (proposed) **[C as proposal]**

| State | Meaning |
|---|---|
| NEW | Received |
| REVIEWED | Read by staff |
| ACTION_REQUIRED | Needs follow-up |
| COMPLETED | Follow-up done |
| ARCHIVED | Filed (terminal for normal use) |

```mermaid
stateDiagram-v2
  [*] --> NEW
  NEW --> REVIEWED
  NEW --> ARCHIVED: e.g. simple compliment
  REVIEWED --> ACTION_REQUIRED
  REVIEWED --> ARCHIVED
  ACTION_REQUIRED --> COMPLETED
  COMPLETED --> ARCHIVED
  ARCHIVED --> REVIEWED: Management reopen (R)
```

- **[C]** Feedback never enters the complaint workflow and has no Management approval gate.
- **[R]** The direct NEW → ARCHIVED shortcut and Management-only reopen need approval (W-3).
- **[R]** Each change writes a feedback activity record and an audit event.

## 5. Open workflow points

| ID | Question |
|---|---|
| W-1 | May Management reject a complaint after it has been assigned? |
| W-2 | Are CLOSED or REJECTED complaints ever reopened? |
| W-3 | Approve the feedback shortcuts (NEW → ARCHIVED; reopen by Management only)? |
| WF-4 | Allow internal notes and guest emails from Front Desk/Management after CLOSED/REJECTED? |
| PERM-3 | Disallow Management from self-proposing resolutions? |
| Q-8, Q-9, Q-17, Q-18 | See `DECISION_REGISTER.md` and `PRD.md` §14 |
