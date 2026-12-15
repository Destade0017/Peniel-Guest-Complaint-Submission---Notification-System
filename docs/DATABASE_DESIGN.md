# Database Design — Proposed (not yet approved for implementation)

Labels: **[E]** existing (verified in schema and local dev DB, 2026-12-15) · **[R]** recommended · **[Q-n]** open (`PRD.md` §14).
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
| **Department** | New | `key` PK, `name`, `isActive`, `isAssignable`, `isLegacy`, `sortOrder`. Seeded with the 11 target departments **and** all legacy keys (`isLegacy`, not assignable) |
| **Complaint** | Modified | + `block` enum `ELIM/BETHANY/EBENEZER` (nullable; required by API for new rows); + `suggestedDepartmentKey` (from category); `departmentKey` → **nullable**, meaning the current assignment, FK → Department; + `rejectionReason`, `rejectedAt`; + `trackingTokenRevokedAt`; + `lastGuestCommunicationAt`; + `escalationRequestedAt`; + `version` int |
| ComplaintStatus enum | Modified | + `ASSIGNED`, `RESOLUTION_SUBMITTED`, `REJECTED`; `RESOLVED` retired after migration |
| StaffRole / HistoryActorRole | Modified | + `FRONT_DESK` |
| **StaffAccount** | Modified | + `tokenVersion`, `passwordChangedAt`, `mustChangePassword`, `failedLoginCount`, `lockedUntil`, `lastLoginAt`; FK `departmentKey` → Department |
| **ComplaintAssignment** | New | `complaintId`, `departmentKey`, `assignedByAccountId?`, `note`, `assignedAt`, `endedAt?`. Partial unique index: one open row per complaint |
| **ComplaintUpdate** | Modified | + `visibility` (`INTERNAL`, `GUEST_VISIBLE`); + `kind` (`NOTE`, `ACTION_TAKEN`, `PROGRESS`); + `authorAccountId?` |
| **ComplaintStatusHistory** | Modified | + `actorAccountId?` |
| **ComplaintResolution** | New | `complaintId`, `summary`, `submittedByAccountId`, `status` (`PENDING`, `APPROVED`, `RETURNED`), `reviewedByAccountId?`, `reviewNote?`, timestamps. Partial unique index: one PENDING per complaint |
| **GuestCommunication** | New | `complaintId`, `subject`, `body`, `toEmail` snapshot, `sentByAccountId`, `clientRequestId`, `notificationId` (unique). Unique `(sentByAccountId, clientRequestId)` |
| **Notification** | Modified | `complaintId` → nullable; + `feedbackId?`; + `dedupeKey` unique; new types for Management review, assignment, resolution submitted, Front Desk alert, guest custom message and feedback received; check: exactly one of complaint/feedback (or neither for account events, [R]) |
| **StaffAlert** | New | `targetRole`, `targetDepartmentKey?`, `complaintId?`, `feedbackId?`, `type`, `message`, `acknowledgedAt?`, `acknowledgedByAccountId?` |
| **Feedback** | New | `reference` unique (`FB-YYYYMMDD-XXXXXX`), `kind`, `topic`, `message`, optional guest fields and `block` (per Q-5), `status`, timestamps |
| **FeedbackActivity** | New | `feedbackId`, `actorAccountId`, `action`, `fromStatus?`, `toStatus?`, `note?`, `createdAt` |
| **AuditEvent** | New | `actorAccountId?`, `actorRole`, `actorLabel` (snapshot), `action`, `entityType`, `entityId`, `metadata` JSON (no secrets or tokens), `requestId`, `createdAt` |

### 2.2 Relationship rules **[R]**

- `Complaint.departmentKey` is the fast "current assignment" used by permission checks; `ComplaintAssignment` holds the full history. Both are written in the same transaction.
- `Complaint.resolutionSummary` holds only the **approved** resolution text (guest-facing). Proposals and returns live in `ComplaintResolution`.
- `GuestCommunication` ↔ `Notification` is 1:1; delivery status is read from the outbox, not duplicated.
- Every actor reference stores an account FK **and** a label snapshot. It identifies the shared account, never a person.
- History, audit, communication, resolution and assignment tables use `ON DELETE RESTRICT`. Complaints are not hard-deleted (pending Q-13).

### 2.3 Indexes **[R]**

Complaint `[departmentKey, status]` (keep), `[status, createdAt]`, `[block]`; ComplaintAssignment `[complaintId, assignedAt]`; ComplaintResolution `[complaintId, status]`; GuestCommunication `[complaintId, createdAt]`; StaffAlert `[targetRole, acknowledgedAt]`; Feedback `[status, createdAt]`; FeedbackActivity `[feedbackId, createdAt]`; AuditEvent `[entityType, entityId, createdAt]`, `[actorAccountId, createdAt]`; Notification `[status, nextAttemptAt]` (keep).

## 3. Deliberately not added

A separate notes table (extend ComplaintUpdate instead), an escalation table (timestamp + audit event + alert), category tables (categories stay in config), per-recipient delivery tables.

## 4. Open items

Q-2 (Front Desk as department), Q-3 (legacy mapping), Q-5 (feedback fields), Q-13 (retention and delete rules), Q-16 (existing SUBMITTED rows).
