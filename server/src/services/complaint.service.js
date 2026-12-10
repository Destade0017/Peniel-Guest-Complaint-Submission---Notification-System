import { resolveRouting } from "../config/complaint-routing.js";
import { validateComplaintInput } from "../validators/complaint.schema.js";
import { createComplaintWithNotification } from "../repositories/complaint.repository.js";
import { generateComplaintReference } from "../utils/reference-number.js";
import { AppError } from "../utils/app-error.js";
import { logger } from "../utils/logger.js";

const MAX_REFERENCE_RETRIES = 5;

let notificationTrigger = null;

export function registerNotificationTrigger(fn) {
  notificationTrigger = fn;
}

/**
 * Validate, route, and persist a guest complaint with its outbox notification.
 */
export async function submitComplaint(
  rawInput,
  {
    requestId,
    referenceGenerator = generateComplaintReference,
    persist = createComplaintWithNotification,
  } = {}
) {
  const validation = validateComplaintInput(rawInput);
  if (!validation.success) {
    throw new AppError("Please correct the highlighted fields.", 400, validation.errors);
  }

  const data = validation.data;
  const routing = resolveRouting(data.category);
  if (!routing) {
    throw new AppError("Please correct the highlighted fields.", 400, {
      category: "Select a valid complaint category.",
    });
  }

  let saved = null;
  for (let attempt = 1; attempt <= MAX_REFERENCE_RETRIES; attempt += 1) {
    const reference = referenceGenerator();
    try {
      saved = await persist({
        complaintData: {
          reference,
          guestName: data.guestName,
          roomNumber: data.roomNumber,
          phone: data.phone,
          email: data.email,
          category: data.category,
          departmentKey: routing.departmentKey,
          subject: data.subject,
          description: data.description,
        },
        notificationData: {
          toEmail: routing.to,
          ccEmails: routing.cc,
        },
      });
      break;
    } catch (error) {
      const isUniqueReferenceCollision =
        error?.code === "P2002" &&
        (Array.isArray(error?.meta?.target)
          ? error.meta.target.includes("reference")
          : String(error?.meta?.target || "").includes("reference"));

      if (isUniqueReferenceCollision && attempt < MAX_REFERENCE_RETRIES) {
        logger.warn("reference_collision_retrying", { requestId, attempt });
        continue;
      }
      throw error;
    }
  }

  logger.info("complaint_persisted", {
    requestId,
    reference: saved.complaint.reference,
    notificationId: saved.notification.id,
    departmentKey: routing.departmentKey,
  });

  if (typeof notificationTrigger === "function") {
    try {
      notificationTrigger();
    } catch {
      // Never let a background worker trigger affect an already-persisted complaint
    }
  }

  return {
    reference: saved.complaint.reference,
  };
}
