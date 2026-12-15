import prisma from "../db/prisma.js";
import {
  AUDIT_ACTIONS,
  AUDIT_ENTITY_TYPES,
  SYSTEM_ACTOR,
  recordAuditEvent,
} from "../services/audit.service.js";

/**
 * Persist a complaint, its initial status history, its Management + guest confirmation
 * outbox notifications, and its COMPLAINT_SUBMITTED AuditEvent atomically.
 * Never creates a ComplaintAssignment or populates departmentKey on submission.
 */
export async function createComplaintWithNotification({
  complaintData,
  managementNotification,
  guestConfirmationNotification,
  requestId,
  auditRecorder = recordAuditEvent,
}) {
  return prisma.$transaction(async (tx) => {
    const complaint = await tx.complaint.create({
      data: complaintData,
    });

    await tx.complaintStatusHistory.create({
      data: {
        complaintId: complaint.id,
        fromStatus: null,
        toStatus: "SUBMITTED",
        changedByRole: "SYSTEM",
        changedByLabel: "System",
        note: "Complaint submitted by guest.",
      },
    });

    const notification = await tx.notification.create({
      data: {
        complaintId: complaint.id,
        type: "INTERNAL_COMPLAINT_SUBMITTED_MGMT",
        toEmail: managementNotification.toEmail,
        ccEmails: managementNotification.ccEmails,
        status: "PENDING",
        attempts: 0,
      },
    });

    const guestNotification = await tx.notification.create({
      data: {
        complaintId: complaint.id,
        type: "GUEST_CONFIRMATION",
        toEmail: guestConfirmationNotification.toEmail,
        ccEmails: [],
        payload: guestConfirmationNotification.payload,
        status: "PENDING",
        attempts: 0,
      },
    });

    await auditRecorder(tx, {
      actor: SYSTEM_ACTOR,
      action: AUDIT_ACTIONS.COMPLAINT_SUBMITTED,
      entityType: AUDIT_ENTITY_TYPES.COMPLAINT,
      entityId: complaint.id,
      metadata: {
        reference: complaint.reference,
        block: complaint.block,
        category: complaint.category,
        suggestedDepartmentKey: complaint.suggestedDepartmentKey,
      },
      requestId,
    });

    return { complaint, notification, guestNotification };
  });
}
