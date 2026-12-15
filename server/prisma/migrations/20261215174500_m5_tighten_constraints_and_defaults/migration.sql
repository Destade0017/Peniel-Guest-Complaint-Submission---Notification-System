-- M5: Tighten ComplaintUpdate.visibility default to INTERNAL + NOT NULL,
-- add Department and new model FKs, switch child FKs from CASCADE to RESTRICT,
-- and apply approved custom SQL constraints C1-C7 (C8 deferred).

-- Tighten ComplaintUpdate.visibility (safe after M4a backfill & Deploy 1)
ALTER TABLE "ComplaintUpdate"
  ALTER COLUMN "visibility" SET DEFAULT 'INTERNAL',
  ALTER COLUMN "visibility" SET NOT NULL;

-- Switch existing child FKs from CASCADE to RESTRICT (Q-13)
ALTER TABLE "Notification" DROP CONSTRAINT "Notification_complaintId_fkey";
ALTER TABLE "Notification"
  ADD CONSTRAINT "Notification_complaintId_fkey"
  FOREIGN KEY ("complaintId") REFERENCES "Complaint"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "ComplaintUpdate" DROP CONSTRAINT "ComplaintUpdate_complaintId_fkey";
ALTER TABLE "ComplaintUpdate"
  ADD CONSTRAINT "ComplaintUpdate_complaintId_fkey"
  FOREIGN KEY ("complaintId") REFERENCES "Complaint"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "ComplaintStatusHistory" DROP CONSTRAINT "ComplaintStatusHistory_complaintId_fkey";
ALTER TABLE "ComplaintStatusHistory"
  ADD CONSTRAINT "ComplaintStatusHistory_complaintId_fkey"
  FOREIGN KEY ("complaintId") REFERENCES "Complaint"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Add Department and actor/entity foreign keys (all ON DELETE RESTRICT)
ALTER TABLE "Complaint"
  ADD CONSTRAINT "Complaint_suggestedDepartmentKey_fkey"
  FOREIGN KEY ("suggestedDepartmentKey") REFERENCES "Department"("key") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Complaint"
  ADD CONSTRAINT "Complaint_departmentKey_fkey"
  FOREIGN KEY ("departmentKey") REFERENCES "Department"("key") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Complaint"
  ADD CONSTRAINT "Complaint_anonymisedByAccountId_fkey"
  FOREIGN KEY ("anonymisedByAccountId") REFERENCES "StaffAccount"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "StaffAccount"
  ADD CONSTRAINT "StaffAccount_departmentKey_fkey"
  FOREIGN KEY ("departmentKey") REFERENCES "Department"("key") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "ComplaintAssignment"
  ADD CONSTRAINT "ComplaintAssignment_complaintId_fkey"
  FOREIGN KEY ("complaintId") REFERENCES "Complaint"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "ComplaintAssignment"
  ADD CONSTRAINT "ComplaintAssignment_fromDepartmentKey_fkey"
  FOREIGN KEY ("fromDepartmentKey") REFERENCES "Department"("key") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "ComplaintAssignment"
  ADD CONSTRAINT "ComplaintAssignment_toDepartmentKey_fkey"
  FOREIGN KEY ("toDepartmentKey") REFERENCES "Department"("key") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "ComplaintAssignment"
  ADD CONSTRAINT "ComplaintAssignment_assignedByAccountId_fkey"
  FOREIGN KEY ("assignedByAccountId") REFERENCES "StaffAccount"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "ComplaintResolution"
  ADD CONSTRAINT "ComplaintResolution_complaintId_fkey"
  FOREIGN KEY ("complaintId") REFERENCES "Complaint"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "ComplaintResolution"
  ADD CONSTRAINT "ComplaintResolution_submittedByAccountId_fkey"
  FOREIGN KEY ("submittedByAccountId") REFERENCES "StaffAccount"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "ComplaintResolution"
  ADD CONSTRAINT "ComplaintResolution_reviewedByAccountId_fkey"
  FOREIGN KEY ("reviewedByAccountId") REFERENCES "StaffAccount"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "ComplaintUpdate"
  ADD CONSTRAINT "ComplaintUpdate_authorAccountId_fkey"
  FOREIGN KEY ("authorAccountId") REFERENCES "StaffAccount"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "ComplaintStatusHistory"
  ADD CONSTRAINT "ComplaintStatusHistory_actorAccountId_fkey"
  FOREIGN KEY ("actorAccountId") REFERENCES "StaffAccount"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "GuestCommunication"
  ADD CONSTRAINT "GuestCommunication_complaintId_fkey"
  FOREIGN KEY ("complaintId") REFERENCES "Complaint"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "GuestCommunication"
  ADD CONSTRAINT "GuestCommunication_sentByAccountId_fkey"
  FOREIGN KEY ("sentByAccountId") REFERENCES "StaffAccount"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Native Prisma composite FK ensuring GuestCommunication.notificationId belongs to the same complaint
ALTER TABLE "GuestCommunication"
  ADD CONSTRAINT "GuestCommunication_notificationId_complaintId_fkey"
  FOREIGN KEY ("notificationId", "complaintId") REFERENCES "Notification"("id", "complaintId") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Feedback"
  ADD CONSTRAINT "Feedback_anonymisedByAccountId_fkey"
  FOREIGN KEY ("anonymisedByAccountId") REFERENCES "StaffAccount"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "FeedbackActivity"
  ADD CONSTRAINT "FeedbackActivity_feedbackId_fkey"
  FOREIGN KEY ("feedbackId") REFERENCES "Feedback"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "FeedbackActivity"
  ADD CONSTRAINT "FeedbackActivity_actorAccountId_fkey"
  FOREIGN KEY ("actorAccountId") REFERENCES "StaffAccount"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "AuditEvent"
  ADD CONSTRAINT "AuditEvent_actorAccountId_fkey"
  FOREIGN KEY ("actorAccountId") REFERENCES "StaffAccount"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Notification"
  ADD CONSTRAINT "Notification_feedbackId_fkey"
  FOREIGN KEY ("feedbackId") REFERENCES "Feedback"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Custom SQL constraints C1-C7 (C8 AuditEvent trigger explicitly deferred)

-- C1: Notification cannot link to both Complaint and Feedback (DB-1)
ALTER TABLE "Notification"
  ADD CONSTRAINT "Notification_single_parent_chk"
  CHECK (NOT ("complaintId" IS NOT NULL AND "feedbackId" IS NOT NULL));

-- C2: At most one active assignment per complaint (endedAt IS NULL)
CREATE UNIQUE INDEX "ComplaintAssignment_one_active_per_complaint_idx"
  ON "ComplaintAssignment" ("complaintId")
  WHERE "endedAt" IS NULL;

-- C3: At most one PENDING resolution per complaint
CREATE UNIQUE INDEX "ComplaintResolution_one_pending_per_complaint_idx"
  ON "ComplaintResolution" ("complaintId")
  WHERE "status" = 'PENDING'::"ResolutionDecisionStatus";

-- C4: Resolution review state & actor integrity
ALTER TABLE "ComplaintResolution"
  ADD CONSTRAINT "ComplaintResolution_review_state_chk"
  CHECK (
    (
      "status" = 'PENDING'::"ResolutionDecisionStatus"
      AND "reviewedByAccountId" IS NULL
      AND "reviewedByLabel" IS NULL
      AND "reviewNote" IS NULL
      AND "reviewedAt" IS NULL
    )
    OR
    (
      "status" IN ('APPROVED'::"ResolutionDecisionStatus", 'RETURNED'::"ResolutionDecisionStatus")
      AND "reviewedByAccountId" IS NOT NULL
      AND "reviewedByLabel" IS NOT NULL
      AND "reviewedAt" IS NOT NULL
      AND (
        "status" <> 'RETURNED'::"ResolutionDecisionStatus"
        OR ("reviewNote" IS NOT NULL AND length(trim("reviewNote")) > 0)
      )
    )
  );

-- C5: Optional Feedback rating bounded 1-5 (Q-5)
ALTER TABLE "Feedback"
  ADD CONSTRAINT "Feedback_rating_range_chk"
  CHECK ("rating" IS NULL OR ("rating" >= 1 AND "rating" <= 5));

-- C6: StaffAccount role/department consistency (Q-2)
ALTER TABLE "StaffAccount"
  ADD CONSTRAINT "StaffAccount_role_dept_chk"
  CHECK (
    ("role" = 'DEPARTMENT'::"StaffRole" AND "departmentKey" IS NOT NULL)
    OR ("role" IN ('MANAGEMENT'::"StaffRole", 'FRONT_DESK'::"StaffRole") AND "departmentKey" IS NULL)
  );

-- C7: Complaint PII anonymisation integrity (Q-13 schema prep)
ALTER TABLE "Complaint"
  ADD CONSTRAINT "Complaint_anonymisation_integrity_chk"
  CHECK (
    "anonymisedAt" IS NULL
    OR (
      "guestName" IS NULL
      AND "roomNumber" IS NULL
      AND "phone" IS NULL
      AND "email" IS NULL
      AND "anonymisedByAccountId" IS NOT NULL
    )
  );
