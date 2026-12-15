> **SUPERSEDED (2026-12-15).** This document describes the v1 MVP and the current implementation only. Authoritative requirements are in `PRD.md`, `PERMISSIONS.md`, `WORKFLOW.md`, `ARCHITECTURE.md`, `DATABASE_DESIGN.md`, `MIGRATION_PLAN.md` and `ACCEPTANCE_CRITERIA.md`. Kept for historical reference.

# Data Model & API Contract

## 1. Data model

### Complaint
- `id`: UUID PK
- `reference`: String unique (`PEN-YYYYMMDD-XXXXXX`)
- `trackingTokenHash`: String unique (SHA-256 hash of high-entropy tracking token)
- `trackingTokenExpiresAt`: DateTime
- `guestName`, `roomNumber`, `phone`, `email`: String
- `category`: String (server allowlist)
- `departmentKey`: String (resolved server-side)
- `subject`: String
- `description`: Text
- `status`: Enum (`SUBMITTED`, `IN_PROGRESS`, `RESOLVED`, `CLOSED`), default `SUBMITTED`
- `resolutionSummary`: String? (set when marked `RESOLVED`)
- `resolvedAt`: DateTime?
- `closedAt`: DateTime?
- `createdAt`, `updatedAt`: DateTime (UTC)

### StaffAccount
- `id`: UUID PK
- `email`: String unique
- `passwordHash`: String (bcrypt)
- `role`: Enum (`DEPARTMENT`, `MANAGEMENT`)
- `departmentKey`: String? (required for `DEPARTMENT`, null for `MANAGEMENT`)
- `displayName`: String
- `isActive`: Boolean
- `createdAt`, `updatedAt`: DateTime

### ComplaintUpdate
- `id`: UUID PK
- `complaintId`: UUID FK -> `Complaint.id`
- `authorRole`: Enum (`DEPARTMENT`, `MANAGEMENT`)
- `authorLabel`: String (e.g., `"Maintenance Department"` or `"Management"`)
- `message`: Text (guest-facing progress update)
- `createdAt`: DateTime

### ComplaintStatusHistory
- `id`: UUID PK
- `complaintId`: UUID FK -> `Complaint.id`
- `fromStatus`: Enum? (`SUBMITTED | IN_PROGRESS | RESOLVED | CLOSED`)
- `toStatus`: Enum (`SUBMITTED | IN_PROGRESS | RESOLVED | CLOSED`)
- `changedByRole`: Enum (`SYSTEM`, `DEPARTMENT`, `MANAGEMENT`)
- `changedByLabel`: String
- `note`: String?
- `createdAt`: DateTime

### Notification
- `id`: UUID PK
- `complaintId`: UUID FK -> `Complaint.id`
- `type`: Enum (`INTERNAL_NEW_COMPLAINT`, `GUEST_CONFIRMATION`, `GUEST_STATUS_UPDATE`, `GUEST_PROGRESS_UPDATE`, `GUEST_RESOLVED`, `GUEST_CLOSED`)
- `toEmail`: String
- `ccEmails`: String[]
- `payload`: Json? (snapshot of update/status context at queue time)
- `status`: Enum (`PENDING`, `PROCESSING`, `SENT`, `FAILED`)
- `attempts`: Int
- `nextAttemptAt`: DateTime?
- `providerMessageId`: String?
- `lastErrorCode`, `lastErrorMessage`: String?
- `sentAt`, `createdAt`, `updatedAt`: DateTime

## 2. Public & Guest Tracking API

- `GET /api/v1/health` — DB health check.
- `GET /api/v1/complaints/categories` — Returns 9 public categories `{ data: [{ key, label }] }`.
- `POST /api/v1/complaints` — Creates complaint (`201`) with `{ message, data: { reference, trackingToken, trackingUrl } }`.
- `GET /api/v1/tracking/token/:token` — Verifies token hash & expiry; returns guest-safe complaint view (reference, subject, categoryLabel, status, createdAt, resolutionSummary, resolvedAt, updates).
- `POST /api/v1/tracking/lookup` — Body `{ reference, email }`; returns identical generic `404` if either reference or email does not match.

## 3. Staff & Management API (JWT Bearer Auth)

- `POST /api/v1/auth/login` — Body `{ email, password }`; returns `{ token, user: { id, email, role, departmentKey, displayName } }`.
- `GET /api/v1/auth/me` — Returns authenticated staff account profile.
- `GET /api/v1/staff/complaints` — Lists complaints (filtered to `user.departmentKey` for `DEPARTMENT`; all or optional `?departmentKey=&status=` for `MANAGEMENT`).
- `GET /api/v1/staff/complaints/:id` — Complaint detail with updates & status history (enforces department isolation).
- `PATCH /api/v1/staff/complaints/:id/status` — Transitions status (`SUBMITTED -> IN_PROGRESS`, `IN_PROGRESS -> RESOLVED` with `resolutionSummary`, `RESOLVED -> CLOSED` for `MANAGEMENT` only).
- `POST /api/v1/staff/complaints/:id/updates` — Adds a guest-facing progress update and queues `GUEST_PROGRESS_UPDATE` email.
