# Migration Plan — Data Preservation, Order & Rollback

Labels: **[C]** confirmed · **[R]** recommended · **[Q-n]** open (`PRD.md` §14). Nothing here is to be executed until approved.

## 1. Principles **[C]**

1. No existing record is deleted or silently changed. Historical department keys and history rows keep their original values.
2. Legacy departments are **not** silently mapped to new departments. Any remapping uses an explicit, approved mapping table (Q-3).
3. Migrations are additive first, then backfill, then constraint tightening, then removal of retired values in a later release.
4. A production backup is taken before every deploy that includes a migration or backfill.

## 2. Pre-migration checks **[R]**

Read-only counts on the **production** database (production has not been inspected):
- Complaints by `departmentKey` and `status`; rows with `status = RESOLVED`.
- Complaints with no status history; legacy md5 token hashes (32-char).
- Notifications with empty `toEmail` or raw tokens in `payload`.
- Distinct `category` values against the current config.
- Staff accounts by role and department.

## 3. Migration order **[R]**

| Step | Migration / script | Content | Reversible by |
|---|---|---|---|
| M1 | Enum additions (own migration, as Postgres requires) | `ComplaintStatus` + ASSIGNED, RESOLUTION_SUBMITTED, REJECTED; roles + FRONT_DESK; new notification types | Values unused, left in place |
| M2 | Additive tables & columns | Department, ComplaintAssignment, ComplaintResolution, GuestCommunication, StaffAlert, Feedback, FeedbackActivity, AuditEvent; new nullable columns on Complaint, StaffAccount, ComplaintUpdate, StatusHistory, Notification | Down-SQL drops new objects |
| M3 | Department seed (script, idempotent) | 11 organisational departments (`FRONT_DESK` marked `isAssignable = false`, **Q-2**) + every legacy key in use (`isLegacy = true`, `isAssignable = false`) | Delete seeded rows not referenced |
| M4 | Backfill (script, idempotent, `--dry-run` prints counts) | See §4 | Backfill log + backup |
| M5 | Constraint tightening | FKs to Department; partial unique indexes; `ON DELETE RESTRICT`; check constraints | Down-SQL restores previous constraints |
| M6 | Code release using new workflow | Old endpoints kept as aliases for one release | Redeploy previous release (schema is backward compatible) |
| M7 | Later release: retire `RESOLVED` | Recreate enum without RESOLVED once no rows or code use it | Requires backup restore; do last |

## 4. Backfill rules

| Data | Rule | Status |
|---|---|---|
| `suggestedDepartmentKey` | Copy from current `departmentKey` for every complaint | C (Q-16) |
| SUBMITTED complaints | Return to Management review: preserve former department in `suggestedDepartmentKey` and clear `departmentKey = null` | **C (Q-16)** |
| IN_PROGRESS complaints | Keep `departmentKey`; create one ComplaintAssignment marked "legacy (pre-approval workflow)", actor SYSTEM | R |
| RESOLVED complaints | → RESOLUTION_SUBMITTED + one PENDING ComplaintResolution from `resolutionSummary` | R (dev has 0) |
| CLOSED complaints | Keep; create a closed legacy assignment row | R |
| Legacy department keys | Keep as is. Remap open complaints **only** via approved mapping (Q-3), each remap writing an assignment row and an audit event `LEGACY_DEPARTMENT_REMAP` | C / Q-3 |
| Existing ComplaintUpdate rows | `visibility = GUEST_VISIBLE` (guests already saw them) | **C (MIG-1)** |
| Complaints with no status history | Add one SYSTEM row "legacy record — history not captured"; do not invent past transitions | R (MIG-4) |
| Legacy md5 token hashes | Leave as is (unusable, harmless); guest recovery (Q-6) or staff regeneration issues a fresh SHA-256 token | R (MIG-3) |
| Raw tokens in notification payloads | Clearing them is a data change — only with explicit approval | R (MIG-2, needs approval) |
| Block | Legacy complaints stay NULL | C |
| Staff accounts | Unchanged; new Front Desk account provisioned by Management after release | R |

## 5. Rollback strategy **[R]**

- Every migration ships with reviewed down-SQL (Prisma has no automatic down migrations).
- Backups: `pg_dump` before M2, M4, M5 and M7; restore tested on staging.
- M1–M5 are backward compatible with the current code, so the app can be rolled back without reverting schema.
- Backfill scripts log every changed row id to allow targeted reversal.

## 6. Verification

- Rehearse on a copy of production data (staging) before production.
- Row counts per table identical before and after (except new rows).
- Running backfill twice changes nothing.
- Existing test suite still passes; new migration tests pass.
