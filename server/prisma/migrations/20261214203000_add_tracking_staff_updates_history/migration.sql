-- CreateEnum
CREATE TYPE "ComplaintStatus" AS ENUM ('SUBMITTED', 'IN_PROGRESS', 'RESOLVED', 'CLOSED');

-- CreateEnum
CREATE TYPE "StaffRole" AS ENUM ('DEPARTMENT', 'MANAGEMENT');

-- CreateEnum
CREATE TYPE "HistoryActorRole" AS ENUM ('SYSTEM', 'DEPARTMENT', 'MANAGEMENT');

-- CreateEnum
CREATE TYPE "NotificationType" AS ENUM (
  'INTERNAL_NEW_COMPLAINT',
  'GUEST_CONFIRMATION',
  'GUEST_STATUS_UPDATE',
  'GUEST_PROGRESS_UPDATE',
  'GUEST_RESOLVED',
  'GUEST_CLOSED'
);

-- AlterTable Complaint (safely backfill any existing dev rows)
ALTER TABLE "Complaint"
  ADD COLUMN "status" "ComplaintStatus" NOT NULL DEFAULT 'SUBMITTED',
  ADD COLUMN "resolutionSummary" TEXT,
  ADD COLUMN "resolvedAt" TIMESTAMP(3),
  ADD COLUMN "closedAt" TIMESTAMP(3),
  ADD COLUMN "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ADD COLUMN "trackingTokenExpiresAt" TIMESTAMP(3) NOT NULL DEFAULT (CURRENT_TIMESTAMP + INTERVAL '90 days'),
  ADD COLUMN "trackingTokenHash" TEXT;

UPDATE "Complaint"
SET "trackingTokenHash" = md5("id" || ':' || "reference" || ':' || random()::text)
WHERE "trackingTokenHash" IS NULL;

ALTER TABLE "Complaint"
  ALTER COLUMN "trackingTokenHash" SET NOT NULL,
  ALTER COLUMN "updatedAt" DROP DEFAULT,
  ALTER COLUMN "trackingTokenExpiresAt" DROP DEFAULT;

-- AlterTable Notification
ALTER TABLE "Notification"
  ADD COLUMN "type" "NotificationType" NOT NULL DEFAULT 'INTERNAL_NEW_COMPLAINT',
  ADD COLUMN "payload" JSONB;

-- CreateTable StaffAccount
CREATE TABLE "StaffAccount" (
  "id" TEXT NOT NULL,
  "email" TEXT NOT NULL,
  "passwordHash" TEXT NOT NULL,
  "role" "StaffRole" NOT NULL,
  "departmentKey" TEXT,
  "displayName" TEXT NOT NULL,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "StaffAccount_pkey" PRIMARY KEY ("id")
);

-- CreateTable ComplaintUpdate
CREATE TABLE "ComplaintUpdate" (
  "id" TEXT NOT NULL,
  "complaintId" TEXT NOT NULL,
  "authorRole" "StaffRole" NOT NULL,
  "authorLabel" TEXT NOT NULL,
  "message" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "ComplaintUpdate_pkey" PRIMARY KEY ("id")
);

-- CreateTable ComplaintStatusHistory
CREATE TABLE "ComplaintStatusHistory" (
  "id" TEXT NOT NULL,
  "complaintId" TEXT NOT NULL,
  "fromStatus" "ComplaintStatus",
  "toStatus" "ComplaintStatus" NOT NULL,
  "changedByRole" "HistoryActorRole" NOT NULL,
  "changedByLabel" TEXT NOT NULL,
  "note" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "ComplaintStatusHistory_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Complaint_trackingTokenHash_key" ON "Complaint"("trackingTokenHash");
CREATE INDEX "Complaint_departmentKey_status_idx" ON "Complaint"("departmentKey", "status");
CREATE INDEX "Complaint_status_idx" ON "Complaint"("status");
CREATE UNIQUE INDEX "StaffAccount_email_key" ON "StaffAccount"("email");
CREATE INDEX "StaffAccount_role_departmentKey_idx" ON "StaffAccount"("role", "departmentKey");
CREATE INDEX "ComplaintUpdate_complaintId_createdAt_idx" ON "ComplaintUpdate"("complaintId", "createdAt");
CREATE INDEX "ComplaintStatusHistory_complaintId_createdAt_idx" ON "ComplaintStatusHistory"("complaintId", "createdAt");

-- AddForeignKey
ALTER TABLE "ComplaintUpdate" ADD CONSTRAINT "ComplaintUpdate_complaintId_fkey" FOREIGN KEY ("complaintId") REFERENCES "Complaint"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ComplaintStatusHistory" ADD CONSTRAINT "ComplaintStatusHistory_complaintId_fkey" FOREIGN KEY ("complaintId") REFERENCES "Complaint"("id") ON DELETE CASCADE ON UPDATE CASCADE;
