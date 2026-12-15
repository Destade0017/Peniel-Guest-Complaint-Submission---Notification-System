-- M2: Additive v2 foundation enums, tables, nullable columns, and indexes.
-- ComplaintUpdate.visibility uses a temporary DEFAULT 'GUEST_VISIBLE' (nullable)
-- during Deploy 1 so existing rows and old v1 writers remain guest-visible.
-- Department FKs and RESTRICT/CHECK constraints are applied in M5 after M3 & M4a.

-- CreateEnum
CREATE TYPE "ComplaintBlock" AS ENUM ('ELIM', 'BETHANY', 'EBENEZER');

-- CreateEnum
CREATE TYPE "ResolutionDecisionStatus" AS ENUM ('PENDING', 'APPROVED', 'RETURNED');

-- CreateEnum
CREATE TYPE "UpdateVisibility" AS ENUM ('INTERNAL', 'GUEST_VISIBLE');

-- CreateEnum
CREATE TYPE "UpdateKind" AS ENUM ('NOTE', 'ACTION_TAKEN', 'PROGRESS');

-- CreateEnum
CREATE TYPE "FeedbackKind" AS ENUM ('GENERAL', 'SUGGESTION', 'COMPLIMENT');

-- CreateEnum
CREATE TYPE "FeedbackStatus" AS ENUM ('NEW', 'REVIEWED', 'ACTION_REQUIRED', 'COMPLETED', 'ARCHIVED');

-- AlterTable Complaint
ALTER TABLE "Complaint"
  ALTER COLUMN "guestName" DROP NOT NULL,
  ALTER COLUMN "roomNumber" DROP NOT NULL,
  ALTER COLUMN "phone" DROP NOT NULL,
  ALTER COLUMN "email" DROP NOT NULL,
  ALTER COLUMN "departmentKey" DROP NOT NULL,
  ADD COLUMN "block" "ComplaintBlock",
  ADD COLUMN "suggestedDepartmentKey" TEXT,
  ADD COLUMN "trackingTokenRevokedAt" TIMESTAMP(3),
  ADD COLUMN "rejectionReason" TEXT,
  ADD COLUMN "rejectedAt" TIMESTAMP(3),
  ADD COLUMN "lastGuestCommunicationAt" TIMESTAMP(3),
  ADD COLUMN "anonymisedAt" TIMESTAMP(3),
  ADD COLUMN "anonymisedByAccountId" TEXT,
  ADD COLUMN "version" INTEGER NOT NULL DEFAULT 1;

-- AlterTable StaffAccount
ALTER TABLE "StaffAccount"
  ADD COLUMN "tokenVersion" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN "failedLoginCount" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "lockedUntil" TIMESTAMP(3),
  ADD COLUMN "mustChangePassword" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "passwordChangedAt" TIMESTAMP(3),
  ADD COLUMN "lastLoginAt" TIMESTAMP(3),
  ADD COLUMN "deactivatedAt" TIMESTAMP(3);

-- AlterTable ComplaintUpdate (temporary DEFAULT 'GUEST_VISIBLE', nullable until M5)
ALTER TABLE "ComplaintUpdate"
  ADD COLUMN "authorAccountId" TEXT,
  ADD COLUMN "visibility" "UpdateVisibility" DEFAULT 'GUEST_VISIBLE',
  ADD COLUMN "kind" "UpdateKind" NOT NULL DEFAULT 'NOTE';

-- AlterTable ComplaintStatusHistory
ALTER TABLE "ComplaintStatusHistory"
  ADD COLUMN "actorAccountId" TEXT;

-- AlterTable Notification
ALTER TABLE "Notification"
  ALTER COLUMN "complaintId" DROP NOT NULL,
  ADD COLUMN "feedbackId" TEXT,
  ADD COLUMN "dedupeKey" TEXT;

-- CreateTable Department
CREATE TABLE "Department" (
  "key" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "isAssignable" BOOLEAN NOT NULL DEFAULT true,
  "isLegacy" BOOLEAN NOT NULL DEFAULT false,
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "Department_pkey" PRIMARY KEY ("key")
);

-- CreateTable ComplaintAssignment
CREATE TABLE "ComplaintAssignment" (
  "id" TEXT NOT NULL,
  "complaintId" TEXT NOT NULL,
  "fromDepartmentKey" TEXT,
  "toDepartmentKey" TEXT NOT NULL,
  "assignedByAccountId" TEXT NOT NULL,
  "assignedByLabel" TEXT NOT NULL,
  "reason" TEXT,
  "assignedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "endedAt" TIMESTAMP(3),

  CONSTRAINT "ComplaintAssignment_pkey" PRIMARY KEY ("id")
);

-- CreateTable ComplaintResolution
CREATE TABLE "ComplaintResolution" (
  "id" TEXT NOT NULL,
  "complaintId" TEXT NOT NULL,
  "summary" TEXT NOT NULL,
  "submittedByAccountId" TEXT NOT NULL,
  "submittedByLabel" TEXT NOT NULL,
  "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "status" "ResolutionDecisionStatus" NOT NULL DEFAULT 'PENDING',
  "reviewedByAccountId" TEXT,
  "reviewedByLabel" TEXT,
  "reviewNote" TEXT,
  "reviewedAt" TIMESTAMP(3),

  CONSTRAINT "ComplaintResolution_pkey" PRIMARY KEY ("id")
);

-- CreateTable GuestCommunication
CREATE TABLE "GuestCommunication" (
  "id" TEXT NOT NULL,
  "complaintId" TEXT NOT NULL,
  "sentByAccountId" TEXT NOT NULL,
  "sentByRole" "StaffRole" NOT NULL,
  "sentByLabel" TEXT NOT NULL,
  "toEmail" TEXT NOT NULL,
  "subject" TEXT NOT NULL,
  "bodyText" TEXT NOT NULL,
  "clientRequestId" TEXT NOT NULL,
  "notificationId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "GuestCommunication_pkey" PRIMARY KEY ("id")
);

-- CreateTable Feedback
CREATE TABLE "Feedback" (
  "id" TEXT NOT NULL,
  "reference" TEXT NOT NULL,
  "kind" "FeedbackKind" NOT NULL,
  "topic" TEXT NOT NULL,
  "message" TEXT NOT NULL,
  "rating" INTEGER,
  "guestName" TEXT,
  "email" TEXT,
  "phone" TEXT,
  "roomNumber" TEXT,
  "block" "ComplaintBlock",
  "status" "FeedbackStatus" NOT NULL DEFAULT 'NEW',
  "anonymisedAt" TIMESTAMP(3),
  "anonymisedByAccountId" TEXT,
  "version" INTEGER NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "Feedback_pkey" PRIMARY KEY ("id")
);

-- CreateTable FeedbackActivity
CREATE TABLE "FeedbackActivity" (
  "id" TEXT NOT NULL,
  "feedbackId" TEXT NOT NULL,
  "actorAccountId" TEXT,
  "actorRole" "HistoryActorRole" NOT NULL,
  "actorLabel" TEXT NOT NULL,
  "action" TEXT NOT NULL,
  "fromStatus" "FeedbackStatus",
  "toStatus" "FeedbackStatus",
  "note" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "FeedbackActivity_pkey" PRIMARY KEY ("id")
);

-- CreateTable AuditEvent
CREATE TABLE "AuditEvent" (
  "id" TEXT NOT NULL,
  "actorAccountId" TEXT,
  "actorRole" "HistoryActorRole" NOT NULL,
  "actorLabel" TEXT NOT NULL,
  "action" TEXT NOT NULL,
  "entityType" TEXT NOT NULL,
  "entityId" TEXT NOT NULL,
  "metadata" JSONB,
  "requestId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "AuditEvent_pkey" PRIMARY KEY ("id")
);

-- Drop redundant index superseded by Complaint_status_createdAt_idx
DROP INDEX IF EXISTS "Complaint_status_idx";

-- CreateIndex
CREATE UNIQUE INDEX "Department_name_key" ON "Department"("name");
CREATE INDEX "Department_isActive_isAssignable_sortOrder_idx" ON "Department"("isActive", "isAssignable", "sortOrder");

CREATE INDEX "Complaint_status_createdAt_idx" ON "Complaint"("status", "createdAt");
CREATE INDEX "Complaint_block_idx" ON "Complaint"("block");

CREATE INDEX "StaffAccount_isActive_idx" ON "StaffAccount"("isActive");

CREATE INDEX "ComplaintAssignment_complaintId_assignedAt_idx" ON "ComplaintAssignment"("complaintId", "assignedAt");
CREATE INDEX "ComplaintAssignment_toDepartmentKey_endedAt_idx" ON "ComplaintAssignment"("toDepartmentKey", "endedAt");

CREATE INDEX "ComplaintResolution_complaintId_submittedAt_idx" ON "ComplaintResolution"("complaintId", "submittedAt");
CREATE INDEX "ComplaintResolution_status_submittedAt_idx" ON "ComplaintResolution"("status", "submittedAt");

CREATE INDEX "ComplaintUpdate_complaintId_visibility_createdAt_idx" ON "ComplaintUpdate"("complaintId", "visibility", "createdAt");

CREATE UNIQUE INDEX "GuestCommunication_notificationId_key" ON "GuestCommunication"("notificationId");
CREATE UNIQUE INDEX "GuestCommunication_sentByAccountId_clientRequestId_key" ON "GuestCommunication"("sentByAccountId", "clientRequestId");
CREATE UNIQUE INDEX "GuestCommunication_notificationId_complaintId_key" ON "GuestCommunication"("notificationId", "complaintId");
CREATE INDEX "GuestCommunication_complaintId_createdAt_idx" ON "GuestCommunication"("complaintId", "createdAt");

CREATE UNIQUE INDEX "Feedback_reference_key" ON "Feedback"("reference");
CREATE INDEX "Feedback_status_createdAt_idx" ON "Feedback"("status", "createdAt");
CREATE INDEX "Feedback_kind_status_idx" ON "Feedback"("kind", "status");
CREATE INDEX "Feedback_topic_idx" ON "Feedback"("topic");

CREATE INDEX "FeedbackActivity_feedbackId_createdAt_idx" ON "FeedbackActivity"("feedbackId", "createdAt");

CREATE INDEX "AuditEvent_entityType_entityId_createdAt_idx" ON "AuditEvent"("entityType", "entityId", "createdAt");
CREATE INDEX "AuditEvent_actorAccountId_createdAt_idx" ON "AuditEvent"("actorAccountId", "createdAt");
CREATE INDEX "AuditEvent_createdAt_idx" ON "AuditEvent"("createdAt");

CREATE UNIQUE INDEX "Notification_dedupeKey_key" ON "Notification"("dedupeKey");
CREATE UNIQUE INDEX "Notification_id_complaintId_key" ON "Notification"("id", "complaintId");
CREATE INDEX "Notification_feedbackId_idx" ON "Notification"("feedbackId");
