-- M8: Add complaint-scoped shared internal conversation (ComplaintMessage),
-- composite assignment FK preventing cross-complaint period references,
-- integrity checks C9-C10, and PostgreSQL append-only immutability triggers.
--
-- Additive migration: does not alter or remove any historical Complaint,
-- ComplaintAssignment, ComplaintUpdate, or GuestCommunication records.

-- Support composite FK (assignmentId, complaintId) -> ComplaintAssignment(id, complaintId)
CREATE UNIQUE INDEX "ComplaintAssignment_id_complaintId_key"
  ON "ComplaintAssignment" ("id", "complaintId");

-- Create ComplaintMessage table
CREATE TABLE "ComplaintMessage" (
  "id" TEXT NOT NULL,
  "complaintId" TEXT NOT NULL,
  "assignmentId" TEXT,
  "authorAccountId" TEXT NOT NULL,
  "authorRole" "StaffRole" NOT NULL,
  "authorDepartmentKey" TEXT,
  "authorLabel" TEXT NOT NULL,
  "body" TEXT NOT NULL,
  "clientRequestId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "ComplaintMessage_pkey" PRIMARY KEY ("id")
);

-- Uniqueness & indexes
CREATE UNIQUE INDEX "ComplaintMessage_authorAccountId_clientRequestId_key"
  ON "ComplaintMessage" ("authorAccountId", "clientRequestId");

CREATE INDEX "ComplaintMessage_complaintId_createdAt_id_idx"
  ON "ComplaintMessage" ("complaintId", "createdAt", "id");

CREATE INDEX "ComplaintMessage_complaintId_assignmentId_createdAt_id_idx"
  ON "ComplaintMessage" ("complaintId", "assignmentId", "createdAt", "id");

CREATE INDEX "ComplaintMessage_assignmentId_idx"
  ON "ComplaintMessage" ("assignmentId");

-- Foreign keys (all ON DELETE RESTRICT)
ALTER TABLE "ComplaintMessage"
  ADD CONSTRAINT "ComplaintMessage_complaintId_fkey"
  FOREIGN KEY ("complaintId") REFERENCES "Complaint"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "ComplaintMessage"
  ADD CONSTRAINT "ComplaintMessage_assignmentId_complaintId_fkey"
  FOREIGN KEY ("assignmentId", "complaintId") REFERENCES "ComplaintAssignment"("id", "complaintId") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "ComplaintMessage"
  ADD CONSTRAINT "ComplaintMessage_authorAccountId_fkey"
  FOREIGN KEY ("authorAccountId") REFERENCES "StaffAccount"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "ComplaintMessage"
  ADD CONSTRAINT "ComplaintMessage_authorDepartmentKey_fkey"
  FOREIGN KEY ("authorDepartmentKey") REFERENCES "Department"("key") ON DELETE RESTRICT ON UPDATE CASCADE;

-- C9: Author role / department / assignment-period snapshot consistency
ALTER TABLE "ComplaintMessage"
  ADD CONSTRAINT "ComplaintMessage_author_role_dept_chk"
  CHECK (
    (
      "authorRole" = 'DEPARTMENT'::"StaffRole"
      AND "authorDepartmentKey" IS NOT NULL
      AND "assignmentId" IS NOT NULL
    )
    OR (
      "authorRole" IN ('MANAGEMENT'::"StaffRole", 'FRONT_DESK'::"StaffRole")
      AND "authorDepartmentKey" IS NULL
    )
  );

-- C10: Non-empty trimmed body capped at 2000 characters
ALTER TABLE "ComplaintMessage"
  ADD CONSTRAINT "ComplaintMessage_body_length_chk"
  CHECK (length(btrim("body")) >= 1 AND length("body") <= 2000);

-- Append-only immutability trigger (matches m6a AuditEvent pattern; ERRCODE '55000')
-- Rollback SQL (non-destructive; preserves rows):
--   DROP TRIGGER IF EXISTS "ComplaintMessage_prevent_update_delete_trg" ON "ComplaintMessage";
--   DROP TRIGGER IF EXISTS "ComplaintMessage_prevent_truncate_trg" ON "ComplaintMessage";
--   DROP FUNCTION IF EXISTS prevent_complaint_message_mutation();
CREATE OR REPLACE FUNCTION prevent_complaint_message_mutation()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'ComplaintMessage records are append-only and cannot be modified, deleted, or truncated (attempted %).',
    TG_OP
    USING ERRCODE = '55000';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS "ComplaintMessage_prevent_update_delete_trg" ON "ComplaintMessage";
CREATE TRIGGER "ComplaintMessage_prevent_update_delete_trg"
BEFORE UPDATE OR DELETE ON "ComplaintMessage"
FOR EACH STATEMENT
EXECUTE FUNCTION prevent_complaint_message_mutation();

DROP TRIGGER IF EXISTS "ComplaintMessage_prevent_truncate_trg" ON "ComplaintMessage";
CREATE TRIGGER "ComplaintMessage_prevent_truncate_trg"
BEFORE TRUNCATE ON "ComplaintMessage"
FOR EACH STATEMENT
EXECUTE FUNCTION prevent_complaint_message_mutation();
