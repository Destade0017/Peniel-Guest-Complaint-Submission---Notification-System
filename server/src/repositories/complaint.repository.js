import prisma from "../db/prisma.js";

/**
 * Persist a complaint, its initial status history, and its initial outbox notifications atomically.
 */
export async function createComplaintWithNotification({
  complaintData,
  internalNotification,
  guestConfirmationNotification,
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
        type: "INTERNAL_NEW_COMPLAINT",
        toEmail: internalNotification.toEmail,
        ccEmails: internalNotification.ccEmails,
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

    return { complaint, notification, guestNotification };
  });
}
