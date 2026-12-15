-- M6b: Add escalation notification type.
-- Keep this in its own migration.

ALTER TYPE "NotificationType"
ADD VALUE IF NOT EXISTS 'INTERNAL_COMPLAINT_ESCALATED';
