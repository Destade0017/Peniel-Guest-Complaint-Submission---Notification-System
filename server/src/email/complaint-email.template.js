import { getCategoryLabel } from "../config/complaint-routing.js";
import { env } from "../config/env.js";

export function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

/**
 * Format a UTC Date into a human-readable string in Africa/Lagos (WAT) timezone.
 */
export function formatLagosTimestamp(dateInput, timeZone = env.EMAIL_TIMEZONE) {
  const date = dateInput instanceof Date ? dateInput : new Date(dateInput);
  const formatted = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).format(date);

  return `${formatted} (${timeZone})`;
}

/**
 * Build subject, escaped HTML body, and plain-text fallback for an internal complaint notification.
 */
export function buildComplaintEmail(complaint, { timeZone = env.EMAIL_TIMEZONE } = {}) {
  const categoryLabel = getCategoryLabel(complaint.category);
  const submittedAt = formatLagosTimestamp(complaint.createdAt, timeZone);
  const subject = `New Guest Complaint ${complaint.reference} — ${categoryLabel}`;

  const text = [
    `New Guest Complaint Notification — Peniel Serviced Apartments`,
    ``,
    `Reference: ${complaint.reference}`,
    `Submitted At: ${submittedAt}`,
    `Category: ${categoryLabel}`,
    ``,
    `Guest Details`,
    `-------------`,
    `Full Name: ${complaint.guestName}`,
    `Apartment / Room: ${complaint.roomNumber}`,
    `Phone: ${complaint.phone}`,
    `Email: ${complaint.email}`,
    ``,
    `Complaint Details`,
    `-----------------`,
    `Subject: ${complaint.subject}`,
    ``,
    complaint.description,
  ].join("\n");

  const htmlDescription = escapeHtml(complaint.description).replaceAll("\n", "<br />");

  const html = `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>${escapeHtml(subject)}</title>
  </head>
  <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif; color: #1f2937; line-height: 1.5; margin: 0; padding: 24px; background-color: #f9fafb;">
    <div style="max-width: 640px; margin: 0 auto; background-color: #ffffff; border: 1px solid #e5e7eb; border-radius: 8px; overflow: hidden;">
      <div style="background-color: #111827; color: #ffffff; padding: 20px 24px;">
        <h1 style="margin: 0; font-size: 18px; font-weight: 600;">New Guest Complaint</h1>
        <p style="margin: 6px 0 0; font-size: 14px; color: #d1d5db;">Peniel Serviced Apartments &bull; Internal Notification</p>
      </div>
      <div style="padding: 24px;">
        <table style="width: 100%; border-collapse: collapse; margin-bottom: 20px; font-size: 14px;">
          <tr>
            <td style="padding: 6px 0; color: #6b7280; width: 160px;">Reference</td>
            <td style="padding: 6px 0; font-weight: 600;">${escapeHtml(complaint.reference)}</td>
          </tr>
          <tr>
            <td style="padding: 6px 0; color: #6b7280;">Submitted At</td>
            <td style="padding: 6px 0;">${escapeHtml(submittedAt)}</td>
          </tr>
          <tr>
            <td style="padding: 6px 0; color: #6b7280;">Category</td>
            <td style="padding: 6px 0; font-weight: 600;">${escapeHtml(categoryLabel)}</td>
          </tr>
        </table>

        <h2 style="font-size: 15px; margin: 0 0 10px; border-bottom: 1px solid #e5e7eb; padding-bottom: 6px;">Guest Details</h2>
        <table style="width: 100%; border-collapse: collapse; margin-bottom: 20px; font-size: 14px;">
          <tr>
            <td style="padding: 5px 0; color: #6b7280; width: 160px;">Full Name</td>
            <td style="padding: 5px 0;">${escapeHtml(complaint.guestName)}</td>
          </tr>
          <tr>
            <td style="padding: 5px 0; color: #6b7280;">Apartment / Room</td>
            <td style="padding: 5px 0;">${escapeHtml(complaint.roomNumber)}</td>
          </tr>
          <tr>
            <td style="padding: 5px 0; color: #6b7280;">Phone</td>
            <td style="padding: 5px 0;">${escapeHtml(complaint.phone)}</td>
          </tr>
          <tr>
            <td style="padding: 5px 0; color: #6b7280;">Email</td>
            <td style="padding: 5px 0;">${escapeHtml(complaint.email)}</td>
          </tr>
        </table>

        <h2 style="font-size: 15px; margin: 0 0 10px; border-bottom: 1px solid #e5e7eb; padding-bottom: 6px;">Complaint Details</h2>
        <p style="margin: 0 0 10px; font-size: 14px;"><strong>Subject:</strong> ${escapeHtml(complaint.subject)}</p>
        <div style="background-color: #f9fafb; border: 1px solid #e5e7eb; border-radius: 6px; padding: 14px; font-size: 14px; white-space: normal;">
          ${htmlDescription}
        </div>
      </div>
    </div>
  </body>
</html>`;

  return { subject, html, text };
}
