# Database Design — Phase 2A Implemented Foundation & Phase 2B Planned Extensions

Labels: **[C]** confirmed (`DECISION_REGISTER.md` v2.2) · **[E]** implemented & verified locally in Phase 2A (2026-12-15) · **[R]** technical recommendation (not yet implemented) · **[Q-n]** open.
Supersedes the data-model section of `DATA_AND_API.md`.

## 1. Phase 2A Implemented 12-Model Foundation **[E]**

Phase 2A implemented and verified the 12-model foundation locally (`M1`, `M2`, `M5`, `M3`, `M4a`):
`Department`, `Complaint`, `StaffAccount`, `ComplaintAssignment`, `ComplaintResolution`, `ComplaintUpdate`, `ComplaintStatusHistory`, `GuestCommunication`, `Feedback`, `FeedbackActivity`, `AuditEvent`, `Notification`.

- All child FKs use `ON DELETE RESTRICT` (zero remaining `CASCADE` FKs).
- Custom PostgreSQL constraints **C1–C7** and the native Prisma composite FK `(notificationId, complaintId)` on `GuestCommunication` are active in local dev and test DBs.
- Known historical dev data issues remain preserved untouched: 9/14 legacy MD5 token hashes (**MIG-3**), 8 complaints without pre-v1 status history (**MIG-4**), 5 notification payloads with raw tokens (pending **MIG-2** dry-run audit). Production has not been inspected.

## 2. Target Model Reference (Phase 2A Implemented + Phase 2B Planned Additions)

```mermaid
erDiagram
  Department ||--o{ Complaint : "current assignment (nullable)"
  Department ||--o{ StaffAccount : "department accounts"
  Complaint ||--o{ ComplaintAssignment : "assignment history"
  Complaint ||--o{ ComplaintUpdate : "notes and updates"
  Complaint ||--o{ ComplaintStatusHistory : "status history"
  Complaint ||--o{ ComplaintResolution : "proposals"
  Complaint ||--o{ GuestCommunication : "guest emails"
  Complaint ||--o{ Notification : "outbox"
  Feedback ||--o{ FeedbackActivity : "activity"
  Feedback ||--o{ Notification : "outbox"
  GuestCommunication ||--|| Notification : "delivered by (composite FK)"
  StaffAccount ||--o{ AuditEvent : "actor"
```

### 2.1 Implemented Phase 2A Entities **[E]**

| Entity | Status | Implemented Fields & Constraints |
|---|---|---|
| **Department** | Implemented **[E][C]** | `key` PK, `name @unique`, `isActive`, `isAssignable`, `isLegacy`, `sortOrder` (**TECH-1**). Seeded with 11 organisational departments (`FRONT_DESK` with `isAssignable = false`, **Q-2**) + discovered legacy keys (`isActive = true, isAssignable = false, isLegacy = true`). |
| **Complaint** | Implemented **[E][C]** | `block` (`ELIM`/`BETHANY`/`EBENEZER`, nullable for legacy); `suggestedDepartmentKey?` (**Q-16**); nullable `departmentKey?` (FK → Department); nullable `guestName?`/`roomNumber?`/`phone?`/`email?` + `anonymisedAt?` + `anonymisedByAccountId?` + **C7** (**Q-13** schema prep); `rejectionReason?`, `rejectedAt?`; `trackingTokenRevokedAt?`; `lastGuestCommunicationAt?`; existing `resolutionSummary?`, `resolvedAt?`, `closedAt?`; `version`. |
| Enums | Implemented **[E][C]** | `ComplaintStatus` (+`ASSIGNED`, `RESOLUTION_SUBMITTED`, `REJECTED`; `RESOLVED` retained temporarily); `StaffRole` (+`FRONT_DESK`); `HistoryActorRole` (+`FRONT_DESK`, `ANONYMOUS`); `NotificationType` (+8 v2 types); `ComplaintBlock`, `ResolutionDecisionStatus`, `UpdateVisibility`, `UpdateKind`, `FeedbackKind`, `FeedbackStatus`. |
| **StaffAccount** | Implemented **[E][C]** | `tokenVersion`, `failedLoginCount`, `lockedUntil?`, `mustChangePassword` (**AUTH-1**), `passwordChangedAt?`, `lastLoginAt?`, `deactivatedAt?`; FK `departmentKey → Department`; **C6** (`DEPARTMENT` requires `departmentKey`, `MANAGEMENT`/`FRONT_DESK` require `null`). |
| **ComplaintAssignment** | Implemented **[E][C]** | `complaintId`, `fromDepartmentKey?`, `toDepartmentKey`, **`assignedByAccountId` (NOT NULL)**, `assignedByLabel`, `reason?`, `assignedAt`, `endedAt?`. **C2** partial unique index (`endedAt IS NULL`). |
| **ComplaintResolution** | Implemented **[E][C]** | `complaintId`, `summary`, **`submittedByAccountId` (NOT NULL)**, `submittedByLabel`, `submittedAt`, `status` (`PENDING`/`APPROVED`/`RETURNED`), `reviewedByAccountId?`, `reviewedByLabel?`, `reviewNote?`, `reviewedAt?`. **C3** partial unique index (`status = 'PENDING'`) + **C4** review-state check. |
| **ComplaintUpdate** | Implemented **[E][C]** | `visibility` (`INTERNAL`/`GUEST_VISIBLE`, default `INTERNAL`, existing rows `GUEST_VISIBLE` via **MIG-1**), `kind` (`NOTE`/`ACTION_TAKEN`/`PROGRESS`), `authorAccountId?`. |
| **ComplaintStatusHistory** | Implemented **[E][C]** | `actorAccountId?`, `changedByRole` (`HistoryActorRole`), `ON DELETE RESTRICT`. |
| **GuestCommunication** | Implemented **[E][C]** | `complaintId`, `sentByAccountId`, `sentByRole`, `sentByLabel`, `toEmail`, `subject`, `bodyText`, `clientRequestId`, `notificationId @unique`; `@@unique([sentByAccountId, clientRequestId])`; native composite FK `(notificationId, complaintId) → Notification(id, complaintId)`. |
| **Notification** | Implemented **[E][C]** | Nullable `complaintId?`, nullable `feedbackId?`, `dedupeKey? @unique`, `@@unique([id, complaintId])`; **C1** check (`NOT (complaintId IS NOT NULL AND feedbackId IS NOT NULL)`, **DB-1**). |
| **Feedback** & **FeedbackActivity** | Implemented **[E][C]** | `Feedback`: `reference`, `kind`, server-validated `topic String` (8 approved topics, **Q-5b**), `message`, optional `rating` (**C5** 1–5), optional contact/`block`, `status` (`NEW`..`ARCHIVED`), anonymisation prep fields, `version`. `FeedbackActivity`: `feedbackId`, `actorAccountId?`, `actorRole`, `actorLabel`, `action`, `fromStatus?`, `toStatus?`, `note?`. |
| **AuditEvent** | Implemented **[E][C]** | `actorAccountId?`, `actorRole` (incl. `ANONYMOUS`), `actorLabel`, `action`, `entityType`, `entityId`, `metadata`, `requestId?`, `createdAt`. |

### 2.2 Future Additive Schema Changes Required by Phase 2B Approvals (NOT YET IMPLEMENTED)

| Addition | Authorising Decision | Purpose |
|---|---|---|
| `Complaint.awaitingGuestCommunication Boolean @default(false)` (+ index) | **[C, Q-8]** | Tracks complaints awaiting guest communication (triggered by meaningful progress/resolution events, never ordinary internal notes; cleared on `SENT` email or audited dismissal). |
| Deprecated escalation columns on `Complaint` (`escalationRequestedAt`, `escalationReason`, `escalationRequestedByAccountId`, `escalationAcknowledgedAt`, `escalationAcknowledgedByAccountId`) & `NotificationType.INTERNAL_COMPLAINT_ESCALATED` | **[DEPRECATED — ESC-REMOVE]** | Formal escalation removed from active APIs/UI. Columns, FKs, index, `Complaint_escalation_integrity_chk`, and enum value are retained non-destructively to preserve historical records. `INTERNAL_COMPLAINT_ESCALATED` continues to carry active `MANAGEMENT_ATTENTION_REQUEST` notifications and historical `FORMAL_ESCALATION` outbox records. |
| PostgreSQL `BEFORE UPDATE OR DELETE` trigger on `"AuditEvent"` (**C8**) | **[C, Audit protection]** | Database-level protection against ordinary modification/deletion of audit records (tested; does not stop privileged DBAs). |
| `Complaint.trackingTokenExpiresAt` nullable (or active-vs-terminal expiry alignment) | **[C, Q-17]** | Phase 2A retained `trackingTokenExpiresAt DateTime` (`NOT NULL` from v1). Supporting *"valid while active; expire 30 days after closure or rejection"* cleanly requires making `trackingTokenExpiresAt` nullable (`NULL` while active, set to `now + 30d` on `CLOSED`/`REJECTED`) or enforcing expiry only on terminal complaints. |
| Optional `StaffAlert` table | **[R, ALERT-MECHANISM]** | Deferred from Phase 2A; add only if in-app alert persistence is chosen alongside/instead of email notifications. |
| Dedicated `ComplaintMessage` table | **[C policy / R schema — COMM-2, COMM-3, COMM-4]** | Preferred architecture (NOT YET IMPLEMENTED) to store shared complaint-scoped internal conversation messages separately from `ComplaintUpdate` private internal notes and `GuestCommunication` emails, preserving `ON DELETE RESTRICT`, shared-account attribution, and strict assignment-period visibility for `DEPARTMENT`. Technical schema details (assignment-period linkage, `replyTo`, `clientRequestId` idempotency, retention/audit metadata, terminal-state rules, and polling cursor/indexes) are deferred to **Phase S3** (`COMM-S3-DESIGN`). |

### 2.3 Relationship Rules **[E][C]**

- `Complaint.departmentKey` mirrors the current active assignment; `ComplaintAssignment` holds full history. Legacy `IN_PROGRESS`/`CLOSED` rows with `0` assignment rows remain supported without fabricating history (**MIG-4**).
- `Complaint.resolutionSummary` holds only the Management-approved resolution text; proposals and returns live in `ComplaintResolution`.
- `GuestCommunication` ↔ `Notification` is 1:1 via native composite FK `(notificationId, complaintId)`.
- All child tables use `ON DELETE RESTRICT` (**Q-13**); controlled PII anonymisation clears guest contact columns (`C7`) while preserving history and audit rows.

## 3. Remaining Open Database Items

- `Q-13b` (automated retention schedule — post-v1), `ALERT-MECHANISM` (`StaffAlert` vs email for internal alerts), and `MIG-2` dry-run audit before any historical payload redaction. See `DECISION_REGISTER.md` §3.
