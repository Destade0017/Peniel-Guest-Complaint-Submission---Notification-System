import prisma from "../db/prisma.js";
import {
  AUDIT_ACTIONS,
  AUDIT_ENTITY_TYPES,
  SYSTEM_ACTOR,
  recordAuditEvent,
} from "../services/audit.service.js";

/**
 * Persist a guest feedback record, its initial FeedbackActivity, its Management-only
 * INTERNAL_FEEDBACK_RECEIVED outbox notification, and its FEEDBACK_SUBMITTED AuditEvent atomically.
 * Never links to a Complaint and never queues guest or department notifications.
 */
export async function createFeedbackWithNotification({
  feedbackData,
  managementNotification,
  requestId,
  auditRecorder = recordAuditEvent,
  notificationCreator = (tx, data) => tx.notification.create({ data }),
}) {
  return prisma.$transaction(async (tx) => {
    const feedback = await tx.feedback.create({
      data: feedbackData,
    });

    const activity = await tx.feedbackActivity.create({
      data: {
        feedbackId: feedback.id,
        actorAccountId: null,
        actorRole: "SYSTEM",
        actorLabel: "System",
        action: "FEEDBACK_SUBMITTED",
        fromStatus: null,
        toStatus: "NEW",
        note: "Feedback submitted by guest.",
      },
    });

    const notification = await notificationCreator(tx, {
      complaintId: null,
      feedbackId: feedback.id,
      type: "INTERNAL_FEEDBACK_RECEIVED",
      toEmail: managementNotification.toEmail,
      ccEmails: managementNotification.ccEmails,
      payload: managementNotification.payload,
      status: "PENDING",
      attempts: 0,
    });

    await auditRecorder(tx, {
      actor: SYSTEM_ACTOR,
      action: AUDIT_ACTIONS.FEEDBACK_SUBMITTED,
      entityType: AUDIT_ENTITY_TYPES.FEEDBACK,
      entityId: feedback.id,
      metadata: {
        reference: feedback.reference,
        kind: feedback.kind,
        topic: feedback.topic,
        hasRating: feedback.rating !== null,
        isAnonymous: !feedback.guestName && !feedback.email && !feedback.phone,
      },
      requestId,
    });

    return { feedback, activity, notification };
  });
}
