# Migration Plan — Data Preservation, Order & Rollback

Labels: **[C]** confirmed · **[E]** implemented locally in Phase 2A (production untouched) · **[R]** recommended · **[Q-n]** open (`DECISION_REGISTER.md` v2.2). Production has **not** been inspected or migrated.

## 1. Principles **[C]**

1. No existing record is deleted or silently changed. Historical department keys, legacy complaint categories, and history rows keep their original values.
2. Legacy departments and legacy complaint categories are **not** silently mapped or guessed (**Q-3**). Open legacy complaints are manually reviewed and reassigned by Management; closed and rejected historical complaints are not altered merely to fit new categories.
3. Do **not** fabricate historical assignment, resolution, staff-action, or timestamp records (**MIG-4**).
4. Migrations are additive first, then approved backfill, then constraint tightening, then retirement of `RESOLVED` in a later release.
5. A verified `pg_dump` production backup and non-production restore check are mandatory before any production migration.

## 2. Pre-migration checks **[R]**

Read-only counts on the **production** database (production has not been inspected):
- Complaints by `departmentKey` and `status`; rows with `status = RESOLVED`.
- Complaints with no status history; legacy md5 token hashes (32-char).
- Notifications with empty `toEmail` or raw tokens in `payload`.
- Distinct `category` values against the current config.
- Staff accounts by role and department.

## 3. Migration order

| Step | Migration / script | Status | Content |
|---|---|---|---|
| M1 | `20261215174000_m1_add_v2_enum_values` | **[E]** local | `ComplaintStatus` (+ASSIGNED, RESOLUTION_SUBMITTED, REJECTED); `StaffRole` (+FRONT_DESK); `HistoryActorRole` (+FRONT_DESK, ANONYMOUS); `NotificationType` (+8 v2 types). |
| M2 | `20261215174100_m2_add_v2_foundation_tables_and_columns` | **[E]** local | 7 new tables (`Department`, `ComplaintAssignment`, `ComplaintResolution`, `GuestCommunication`, `Feedback`, `FeedbackActivity`, `AuditEvent`); new nullable columns; `ComplaintUpdate.visibility` nullable with temporary `DEFAULT 'GUEST_VISIBLE'`. No `Department` FKs yet. |
| M3 | `server/prisma/seed-departments.js` | **[E]** local | Canonical-first idempotent seed (`update: {}`): 11 organisational departments (`FRONT_DESK` `isAssignable = false`) + discovered legacy keys (`isActive = true, isAssignable = false, isLegacy = true`). |
| M4a | `server/prisma/backfill-phase2a.js` (`--dry-run` first) | **[E]** local | Approved one-time pre-v2 backfill: `Q-16` (`SUBMITTED` only) + `MIG-1` (`ComplaintUpdate.visibility`). |
| Deploy 1 | Compatibility backend | **[E]** local | Backend `GUEST_VISIBLE` filter + revoked-token rejection + null-safe notification worker before M5. |
| M5 | `20261215174500_m5_tighten_constraints_and_defaults` | **[E]** local | `ComplaintUpdate.visibility SET DEFAULT 'INTERNAL', SET NOT NULL`; `Department` FKs; `CASCADE → RESTRICT`; constraints **C1–C7** + native composite FK on `GuestCommunication`. |
| M6 | Future Phase 3/4 additive migration | **[C]** pending | Add `Complaint.awaitingGuestCommunication` (**Q-8**), escalation fields (**Q-9**), PostgreSQL `AuditEvent` update/delete trigger (**C8**), and `trackingTokenExpiresAt` active/30-day alignment (**Q-17**). |
| M7 | Later release: retire `RESOLVED` | **[R]** future | Recreate enum without `RESOLVED` once no rows or code use it. |

## 4. Data Preservation & Backfill Rules **[C]**

| Data | Rule | Status |
|---|---|---|
| `SUBMITTED` complaints | Return to Management review: `suggestedDepartmentKey = COALESCE(suggestedDepartmentKey, departmentKey)`, `departmentKey = NULL` | **C (Q-16)** — implemented in M4a |
| `IN_PROGRESS` & `CLOSED` complaints | Keep `departmentKey` and `suggestedDepartmentKey = NULL`; **do not** fabricate `ComplaintAssignment` or `ComplaintResolution` rows | **C (Q-16, MIG-4)** |
| Legacy categories & legacy department keys | Preserve original categories and keys; Management manually reviews and reassigns open legacy complaints; do not alter closed/rejected rows | **C (Q-3)** |
| Existing `ComplaintUpdate` rows | `visibility = GUEST_VISIBLE` | **C (MIG-1)** — implemented in M4a |
| Complaints missing `ComplaintStatusHistory` | Leave empty; **do not** fabricate synthetic history rows | **C (MIG-4)** *(supersedes v2.1 synthetic-row recommendation)* |
| Legacy MD5 tracking hashes | Preserve as-is; never treat as modern secure credentials; require new secure link via approved recovery (`Q-6`) | **C (MIG-3)** |
| Raw tokens in historical `Notification.payload` | Audit first and produce a dry-run report; **no redaction until dry-run is reviewed and explicitly approved** | **Q (MIG-2 gated)** |
| Block | Legacy complaints stay `NULL` | **C** |
| Staff accounts | Unchanged; legacy accounts remain linked to `isLegacy = true` departments until Management retires them | **C (Q-3)** |

## 5. Rollback & Recovery Boundaries

- M1 PostgreSQL enum additions cannot be dropped via `ALTER TYPE`.
- After M4a transforms live data or v2 traffic writes new records, destructive down-SQL would erase real data. Recovery requires restoring the verified pre-migration `pg_dump` backup (prior to live v2 writes) or forward-fixing.

## 6. Verification

- Rehearse on a copy of production data (staging) before production.
- Row counts per table identical before and after (except new rows).
- Running backfill twice changes nothing.
- Existing test suite still passes; new migration tests pass.
