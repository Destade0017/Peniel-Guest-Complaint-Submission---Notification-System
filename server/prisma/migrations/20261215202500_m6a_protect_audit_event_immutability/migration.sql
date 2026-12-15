-- M6a: Protect AuditEvent records against ordinary UPDATE, DELETE, and TRUNCATE operations.
--
-- Behaviour:
--   - INSERT remains unaffected (standalone or inside transactions).
--   - BEFORE UPDATE OR DELETE (FOR EACH STATEMENT) rejects all UPDATE/DELETE statements,
--     even when 0 rows match.
--   - BEFORE TRUNCATE (FOR EACH STATEMENT) rejects TRUNCATE statements.
--   - Raises PostgreSQL exception ERRCODE '55000' (object_not_in_prerequisite_state).
--
-- Privilege boundary:
--   - Protects against ordinary application and SQL mutations.
--   - A sufficiently privileged DBA or table owner can still explicitly disable or drop
--     triggers; this is an operational safeguard, not cryptographic immutability.
--
-- Explicit rollback SQL (non-destructive; preserves all AuditEvent rows):
--   DROP TRIGGER IF EXISTS "AuditEvent_prevent_update_delete_trg" ON "AuditEvent";
--   DROP TRIGGER IF EXISTS "AuditEvent_prevent_truncate_trg" ON "AuditEvent";
--   DROP FUNCTION IF EXISTS prevent_audit_event_mutation();

CREATE OR REPLACE FUNCTION prevent_audit_event_mutation()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'AuditEvent records are append-only and cannot be modified, deleted, or truncated (attempted %).',
    TG_OP
    USING ERRCODE = '55000';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS "AuditEvent_prevent_update_delete_trg" ON "AuditEvent";
CREATE TRIGGER "AuditEvent_prevent_update_delete_trg"
BEFORE UPDATE OR DELETE ON "AuditEvent"
FOR EACH STATEMENT
EXECUTE FUNCTION prevent_audit_event_mutation();

DROP TRIGGER IF EXISTS "AuditEvent_prevent_truncate_trg" ON "AuditEvent";
CREATE TRIGGER "AuditEvent_prevent_truncate_trg"
BEFORE TRUNCATE ON "AuditEvent"
FOR EACH STATEMENT
EXECUTE FUNCTION prevent_audit_event_mutation();
