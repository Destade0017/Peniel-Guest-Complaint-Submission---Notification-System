import prisma from "../db/prisma.js";

/**
 * Persist a complaint and its initial PENDING notification outbox record atomically.
 */
export async function createComplaintWithNotification({ complaintData, notificationData }) {
  return prisma.$transaction(async (tx) => {
    const complaint = await tx.complaint.create({
      data: complaintData,
    });

    const notification = await tx.notification.create({
      data: {
        complaintId: complaint.id,
        toEmail: notificationData.toEmail,
        ccEmails: notificationData.ccEmails,
        status: "PENDING",
        attempts: 0,
      },
    });

    return { complaint, notification };
  });
}
