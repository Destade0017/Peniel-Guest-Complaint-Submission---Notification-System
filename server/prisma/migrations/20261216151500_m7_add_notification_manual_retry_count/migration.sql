-- M7: Persist manual retry generation counter on Notification for distinct Resend idempotency keys
ALTER TABLE "Notification"
ADD COLUMN "manualRetryCount" INTEGER NOT NULL DEFAULT 0;
