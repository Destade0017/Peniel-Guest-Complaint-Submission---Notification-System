-- M6c: Add awaitingGuestCommunication, Management-controlled escalation fields,
-- nullable Complaint.trackingTokenExpiresAt, FKs, indexes, and Complaint_escalation_integrity_chk.
-- Additive and backward-compatible; preserves all existing rows and timestamps without backfill.

ALTER TABLE "Complaint"
  ALTER COLUMN "trackingTokenExpiresAt" DROP NOT NULL,
  ADD COLUMN "awaitingGuestCommunication" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "escalationRequestedAt" TIMESTAMP(3),
  ADD COLUMN "escalationReason" TEXT,
  ADD COLUMN "escalationRequestedByAccountId" TEXT,
  ADD COLUMN "escalationAcknowledgedAt" TIMESTAMP(3),
  ADD COLUMN "escalationAcknowledgedByAccountId" TEXT;

ALTER TABLE "Complaint"
  ADD CONSTRAINT "Complaint_escalationRequestedByAccountId_fkey"
  FOREIGN KEY ("escalationRequestedByAccountId") REFERENCES "StaffAccount"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Complaint"
  ADD CONSTRAINT "Complaint_escalationAcknowledgedByAccountId_fkey"
  FOREIGN KEY ("escalationAcknowledgedByAccountId") REFERENCES "StaffAccount"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE INDEX "Complaint_awaitingGuestCommunication_status_idx"
  ON "Complaint"("awaitingGuestCommunication", "status");

CREATE INDEX "Complaint_escalationRequestedAt_escalationAcknowledgedAt_idx"
  ON "Complaint"("escalationRequestedAt", "escalationAcknowledgedAt");

ALTER TABLE "Complaint"
  ADD CONSTRAINT "Complaint_escalation_integrity_chk"
  CHECK (
    (
      "escalationRequestedAt" IS NULL
      AND "escalationReason" IS NULL
      AND "escalationRequestedByAccountId" IS NULL
      AND "escalationAcknowledgedAt" IS NULL
      AND "escalationAcknowledgedByAccountId" IS NULL
    )
    OR
    (
      "escalationRequestedAt" IS NOT NULL
      AND "escalationRequestedByAccountId" IS NOT NULL
      AND "escalationReason" IS NOT NULL
      AND length(trim("escalationReason")) > 0
      AND (
        ("escalationAcknowledgedAt" IS NULL
         AND "escalationAcknowledgedByAccountId" IS NULL)
        OR
        ("escalationAcknowledgedAt" IS NOT NULL
         AND "escalationAcknowledgedByAccountId" IS NOT NULL)
      )
    )
  );
