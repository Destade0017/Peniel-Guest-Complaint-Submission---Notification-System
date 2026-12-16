import { resolveManagementRecipients } from "../config/complaint-routing.js";
import { validateFeedbackInput } from "../validators/feedback.schema.js";
import { createFeedbackWithNotification } from "../repositories/feedback.repository.js";
import { generateFeedbackReference } from "../utils/feedback-reference.js";
import { AppError } from "../utils/app-error.js";
import { logger } from "../utils/logger.js";

const MAX_REFERENCE_RETRIES = 5;

let feedbackNotificationTrigger = null;

export function registerFeedbackNotificationTrigger(fn) {
  feedbackNotificationTrigger = fn;
}

/**
 * Validate and persist a guest feedback submission with its Management-only outbox
 * notification, initial activity, and FEEDBACK_SUBMITTED audit event.
 * Never creates a tracking token, department assignment, or guest email.
 */
export async function submitFeedback(
  rawInput,
  {
    requestId,
    referenceGenerator = generateFeedbackReference,
    persist = createFeedbackWithNotification,
    auditRecorder,
    notificationCreator,
  } = {}
) {
  const validation = validateFeedbackInput(rawInput);
  if (!validation.success) {
    throw new AppError("Please correct the highlighted fields.", 400, validation.errors);
  }

  const data = validation.data;
  const managementRecipients = resolveManagementRecipients();

  let saved = null;
  for (let attempt = 1; attempt <= MAX_REFERENCE_RETRIES; attempt += 1) {
    const reference = referenceGenerator();
    try {
      saved = await persist({
        feedbackData: {
          reference,
          kind: data.kind,
          topic: data.topic,
          message: data.message,
          rating: data.rating,
          guestName: data.guestName,
          email: data.email,
          phone: data.phone,
          roomNumber: data.roomNumber,
          block: data.block,
          status: "NEW",
        },
        managementNotification: {
          toEmail: managementRecipients.to,
          ccEmails: managementRecipients.cc,
          payload: {
            kind: data.kind,
            topic: data.topic,
            ...(requestId ? { requestId } : {}),
          },
        },
        requestId,
        ...(auditRecorder ? { auditRecorder } : {}),
        ...(notificationCreator ? { notificationCreator } : {}),
      });
      break;
    } catch (error) {
      const isUniqueReferenceCollision =
        error?.code === "P2002" &&
        (Array.isArray(error?.meta?.target)
          ? error.meta.target.includes("reference")
          : String(error?.meta?.target || "").includes("reference") ||
            String(error?.message || "").includes("reference") ||
            Array.isArray(error?.meta?.driverAdapterError?.cause?.constraint?.fields) &&
              error.meta.driverAdapterError.cause.constraint.fields.includes("reference"));

      if (isUniqueReferenceCollision && attempt < MAX_REFERENCE_RETRIES) {
        logger.warn("feedback_reference_collision_retrying", { requestId, attempt });
        continue;
      }
      throw error;
    }
  }

  logger.info("feedback_persisted", {
    requestId,
    reference: saved.feedback.reference,
    notificationId: saved.notification.id,
    kind: saved.feedback.kind,
    topic: saved.feedback.topic,
  });

  if (typeof feedbackNotificationTrigger === "function") {
    try {
      feedbackNotificationTrigger();
    } catch {
      // Never let a background worker trigger affect an already-persisted feedback record
    }
  }

  return {
    reference: saved.feedback.reference,
    status: saved.feedback.status,
    createdAt: saved.feedback.createdAt,
  };
}
