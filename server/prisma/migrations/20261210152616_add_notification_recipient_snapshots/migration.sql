-- AlterTable
ALTER TABLE "Notification"
  ADD COLUMN "ccEmails" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN "toEmail" TEXT NOT NULL DEFAULT '';

-- Remove temporary defaults so future inserts always provide recipient snapshots
ALTER TABLE "Notification"
  ALTER COLUMN "ccEmails" DROP DEFAULT,
  ALTER COLUMN "toEmail" DROP DEFAULT;
