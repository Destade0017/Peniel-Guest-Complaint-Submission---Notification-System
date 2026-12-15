import { z } from "zod";
import prisma from "../db/prisma.js";
import { getCategoryLabel } from "../config/complaint-routing.js";
import { hashTrackingToken, isTerminalComplaintStatus } from "../utils/tracking-token.js";
import { AppError } from "../utils/app-error.js";

const manualLookupSchema = z.object({
  reference: z.string().trim().min(4, "Complaint reference is required.").max(40),
  email: z.string().trim().toLowerCase().email("Valid email address is required."),
});

const GUEST_TRACKING_SELECT = Object.freeze({
  reference: true,
  subject: true,
  category: true,
  status: true,
  createdAt: true,
  resolutionSummary: true,
  resolvedAt: true,
  closedAt: true,
  trackingTokenExpiresAt: true,
  trackingTokenRevokedAt: true,
  updates: {
    where: { visibility: "GUEST_VISIBLE" },
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      authorLabel: true,
      message: true,
      createdAt: true,
    },
  },
});

function toGuestTrackingView(complaint) {
  return {
    reference: complaint.reference,
    subject: complaint.subject,
    category: complaint.category,
    categoryLabel: getCategoryLabel(complaint.category),
    status: complaint.status,
    createdAt: complaint.createdAt,
    resolutionSummary: complaint.resolutionSummary,
    resolvedAt: complaint.resolvedAt,
    closedAt: complaint.closedAt,
    updates: (complaint.updates || []).map((u) => ({
      id: u.id,
      authorLabel: u.authorLabel,
      message: u.message,
      createdAt: u.createdAt,
    })),
  };
}

export async function trackByToken(rawToken) {
  const token = String(rawToken || "").trim();
  if (!token || token.length < 16) {
    throw new AppError("Tracking link is invalid or has expired.", 404);
  }

  const tokenHash = hashTrackingToken(token);
  const complaint = await prisma.complaint.findUnique({
    where: { trackingTokenHash: tokenHash },
    select: GUEST_TRACKING_SELECT,
  });

  const now = new Date();
  const isTerminal = complaint ? isTerminalComplaintStatus(complaint.status) : false;
  const isExpired =
    isTerminal &&
    complaint.trackingTokenExpiresAt !== null &&
    complaint.trackingTokenExpiresAt <= now;

  if (!complaint || complaint.trackingTokenRevokedAt || isExpired) {
    throw new AppError("Tracking link is invalid or has expired.", 404);
  }

  return toGuestTrackingView(complaint);
}

export async function trackByReferenceAndEmail(rawInput) {
  const parsed = manualLookupSchema.safeParse(rawInput ?? {});
  if (!parsed.success) {
    throw new AppError("Please enter both a valid reference number and email address.", 400);
  }

  const reference = parsed.data.reference.toUpperCase();
  const email = parsed.data.email;

  const complaint = await prisma.complaint.findUnique({
    where: { reference },
    select: {
      ...GUEST_TRACKING_SELECT,
      // Selected solely for internal comparison; never exposed in toGuestTrackingView()
      email: true,
    },
  });

  // Return identical generic error whether reference or email is wrong (or anonymised)
  if (!complaint || !complaint.email || complaint.email.toLowerCase() !== email) {
    throw new AppError("No complaint matched the provided reference and email.", 404);
  }

  return toGuestTrackingView(complaint);
}
