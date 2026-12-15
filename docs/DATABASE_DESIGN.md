# Database Design — Foundation Decisions Approved (Schema Review Pending)

Labels: **[C]** confirmed (see `DECISION_REGISTER.md`) · **[E]** existing (verified in schema and local dev DB, 2026-12-15) · **[R]** recommended (not approved) · **[Q-n]** open (`PRD.md` §14).
Supersedes the data-model section of `DATA_AND_API.md`.

## 1. Existing schema **[E]**

| Model | Notes |
|---|---|
| Complaint | Guest fields; `category`, `departmentKey` (free text, required); `status` (SUBMITTED, IN_PROGRESS, RESOLVED, CLOSED); `resolutionSummary`, `resolvedAt`, `closedAt`; `trackingTokenHash` (unique), `trackingTokenExpiresAt`; `reference` (unique) |
| StaffAccount | `email` (unique), `passwordHash`, `role` (DEPARTMENT, MANAGEMENT), `departmentKey?` (no FK), `displayName`, `isActive` |
| ComplaintUpdate | `message`, `authorRole`, `authorLabel`; all treated as guest-visible |
| ComplaintStatusHistory | `fromStatus?`, `toStatus`, `changedByRole` (SYSTEM, DEPARTMENT, MANAGEMENT), `changedByLabel`, `note?` |
| Notification | Required `complaintId`; `type` (6 values); `toEmail`, `ccEmails[]`, `payload` JSON; `status` (PENDING, PROCESSING, SENT, FAILED), attempts, backoff and provider fields |

Constraints: only 3 foreign keys (update, history and notification → complaint), all `ON DELETE CASCADE`. No check constraints. No actor foreign keys.

Known data issues (dev DB): 9/14 complaints have legacy md5 token hashes (untrackable); 8 complaints have no status history; 5 notification payloads contain raw tracking tokens; 1 notification has an empty `toEmail`.

## 2. Target model **[R]**

Principle: extend the 5 existing models; add only tables that hold new information.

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
  Complaint ||--o{ StaffAlert : "alerts"
  Feedback ||--o{ FeedbackActivity : "activity"
  Feedback ||--o{ Notification : "outbox"
  GuestCommunication ||--|| Notification : "delivered by"
  StaffAccount ||--o{ AuditEvent : "actor"
```

### 2.1 New and changed entities

| Entity | Type | Fields / changes |
|---|---|---|
| **Department** | New **[C]** | `key` PK, `name`, `isActive`, `isAssignable`, `isLegacy`, `sortOrder` (**TECH-1**). Seeded with the 11 organisational departments (`FRONT_DESK` with `isAssignable = false`, **Q-2**) **and** all legacy keys (`isLegacy = true`, `isAssignable = false`) |
| **Complaint** | Modified **[C/R]** | + `block` enum `ELIM/BETHANY/EBENEZER` (nullable; required by API for new rows) **[C]**; + `suggestedDepartmentKey` (from category / former dept for legacy `SUBMITTED`, **Q-16**) **[C]**; `departmentKey` → **nullable**, meaning the current assignment, FK → Department **[C]**; + `rejectionReason`, `rejectedAt` **[C]**; + `trackingTokenRevokedAt` **[C]**; + `lastGuestCommunicationAt` **[C]**; + `awaitingGuestCommunication` **[R]**; + `escalationRequestedAt` **[C]**; + `anonymisedAt`, `anonymisedByAccountId` (controlled PII anonymisation, **Q-13**) **[C]**; + `version` int **[R]** |
| ComplaintStatus enum | Modified **[C]** | + `ASSIGNED`, `RESOLUTION_SUBMITTED`, `REJECTED`; `RESOLVED` retired after migration |
| StaffRole / HistoryActorRole | Modified **[C]** | + `FRONT_DESK` |
| **StaffAccount** | Modified **[C]** | + `tokenVersion`, `passwordChangedAt`, `mustChangePassword`, `failedLoginCount`, `lockedUntil` (**AUTH-1**), `lastLoginAt` **[R]**; FK `departmentKey` → Department (**TECH-1**) |
| **ComplaintAssignment** | New **[C/R]** | `complaintId`, `departmentKey`, `assignedByAccountId?`, `note`, `assignedAt`, `endedAt?`. Partial unique index: one open row per complaint |
| **ComplaintUpdate** | Modified **[C/R]** | + `visibility` (`INTERNAL`, `GUEST_VISIBLE`) **[C, Q-14a/MIG-1]**; + `kind` (`NOTE`, `ACTION_TAKEN`, `PROGRESS`) **[R]**; + `authorAccountId?` **[R]** |
| **ComplaintStatusHistory** | Modified **[R]** | + `actorAccountId?` |
| **ComplaintResolution** | New **[C/R]** | `complaintId`, `summary`, `submittedByAccountId`, `status` (`PENDING`, `APPROVED`, `RETURNED`), `reviewedByAccountId?`, `reviewNote?`, timestamps. Partial unique index: one PENDING per complaint |
| **GuestCommunication** | New **[C/R]** | `complaintId`, `subject`, `body`, `toEmail` snapshot, `sentByAccountId`, `clientRequestId`, `notificationId` (unique). Unique `(sentByAccountId, clientRequestId)` |
| **Notification** | Modified **[C/R]** | `complaintId` → nullable; + `feedbackId?`; check constraint: `NOT ("complaintId" IS NOT NULL AND "feedbackId" IS NOT NULL)` so notifications may link to a complaint, a feedback record, or neither for account events (**DB-1**) **[C]**; + `dedupeKey` unique **[R]**; new types for Management review, assignment, resolution submitted, Front Desk alert, guest custom message, tracking-link recovery, feedback received, and account events |
| **StaffAlert** | New **[R]** | `targetRole`, `targetDepartmentKey?`, `complaintId?`, `feedbackId?`, `type`, `message`, `acknowledgedAt?`, `acknowledgedByAccountId?` |
| **Feedback** | New **[C]** | `reference` unique (`FB-YYYYMMDD-XXXXXX`), `kind`, controlled `topic`, `message`, optional `guestName`, `email`, `phone`, `roomNumber`, `block`, `rating` (**Q-5**), `status`, timestamps |
| **FeedbackActivity** | New **[C/R]** | `feedbackId`, `actorAccountId`, `action`, `fromStatus?`, `toStatus?`, `note?`, `createdAt` |
| **AuditEvent** | New **[C/R]** | `actorAccountId?`, `actorRole`, `actorLabel` (snapshot), `action`, `entityType`, `entityId`, `metadata` JSON (no secrets or tokens), `requestId`, `createdAt` |

### 2.2 Relationship rules **[R]**

- `Complaint.departmentKey` is the fast "current assignment" used by permission checks; `ComplaintAssignment` holds the full history. Both are written in the same transaction.
- `Complaint.resolutionSummary` holds only the **approved** resolution text (guest-facing). Proposals and returns live in `ComplaintResolution`.
- `GuestCommunication` ↔ `Notification` is 1:1; delivery status is read from the outbox, not duplicated.
- Every actor reference stores an account FK **and** a label snapshot. It identifies the shared account, never a person.
- History, audit, communication, resolution and assignment tables use `ON DELETE RESTRICT` **[C, Q-13]**. Complaints are never ordinarily hard-deleted; controlled PII anonymisation is supported on the complaint/feedback record while preserving audit and history rows.

### 2.3 Indexes **[R]**

Complaint `[departmentKey, status]` (keep), `[status, createdAt]`, `[block]`; ComplaintAssignment `[complaintId, assignedAt]`; ComplaintResolution `[complaintId, status]`; GuestCommunication `[complaintId, createdAt]`; StaffAlert `[targetRole, acknowledgedAt]`; Feedback `[status, createdAt]`; FeedbackActivity `[feedbackId, createdAt]`; AuditEvent `[entityType, entityId, createdAt]`, `[actorAccountId, createdAt]`; Notification `[status, nextAttemptAt]` (keep).

## 3. Deliberately not added

A separate notes table (extend ComplaintUpdate instead), an escalation table (timestamp + audit event + alert), category tables (categories stay in config), per-recipient delivery tables.

## 4. Remaining open items (non-blocking for schema foundation)

Q-3 (legacy mapping for backfill), Q-5b (confirm controlled feedback topic list), Q-13b (retention periods), MIG-2/MIG-4 (backfill rules). See `DECISION_REGISTER.md`.
