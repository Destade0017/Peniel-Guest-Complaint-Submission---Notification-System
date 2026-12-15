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
  const blockLabel = complaint.block || "Not specified";
  const suggestedLabel = complaint.suggestedDepartmentKey || "Management Review (No automatic suggestion)";
  const subject = `New Guest Complaint ${complaint.reference} — ${categoryLabel}`;

  const text = [
    `New Guest Complaint Notification — Peniel Serviced Apartments`,
    ``,
    `Reference: ${complaint.reference}`,
    `Submitted At: ${submittedAt}`,
    `Block: ${blockLabel}`,
    `Category: ${categoryLabel}`,
    `Suggested Department: ${suggestedLabel}`,
    `Status: Awaiting Management Review & Assignment`,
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

function wrapGuestEmail({ title, intro, complaint, bodyHtml, bodyText, trackingUrl }) {
  const categoryLabel = getCategoryLabel(complaint.category);
  const trackingSectionText = trackingUrl
    ? `\nTrack your complaint online:\n${trackingUrl}\n`
    : `\nYou can track your complaint anytime using reference ${complaint.reference} and your email address.\n`;

  const trackingSectionHtml = trackingUrl
    ? `<div style="margin-top: 20px; text-align: center;">
         <a href="${escapeHtml(trackingUrl)}" style="display: inline-block; background-color: #111827; color: #ffffff; text-decoration: none; padding: 10px 18px; border-radius: 6px; font-size: 14px; font-weight: 600;">Track Your Complaint</a>
       </div>`
    : "";

  const text = [
    `Peniel Serviced Apartments — ${title}`,
    ``,
    `Hello ${complaint.guestName},`,
    ``,
    intro,
    ``,
    `Reference: ${complaint.reference}`,
    `Category: ${categoryLabel}`,
    `Subject: ${complaint.subject}`,
    bodyText ? `\n${bodyText}` : "",
    trackingSectionText,
  ]
    .filter(Boolean)
    .join("\n");

  const html = `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>${escapeHtml(title)}</title>
  </head>
  <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif; color: #1f2937; line-height: 1.5; margin: 0; padding: 24px; background-color: #f9fafb;">
    <div style="max-width: 600px; margin: 0 auto; background-color: #ffffff; border: 1px solid #e5e7eb; border-radius: 8px; overflow: hidden;">
      <div style="background-color: #111827; color: #ffffff; padding: 20px 24px;">
        <h1 style="margin: 0; font-size: 18px; font-weight: 600;">${escapeHtml(title)}</h1>
        <p style="margin: 6px 0 0; font-size: 14px; color: #d1d5db;">Peniel Serviced Apartments</p>
      </div>
      <div style="padding: 24px; font-size: 14px;">
        <p style="margin: 0 0 12px;">Hello ${escapeHtml(complaint.guestName)},</p>
        <p style="margin: 0 0 16px;">${escapeHtml(intro)}</p>
        <div style="background-color: #f9fafb; border: 1px solid #e5e7eb; border-radius: 6px; padding: 14px; margin-bottom: 16px;">
          <p style="margin: 0 0 6px;"><strong>Reference:</strong> ${escapeHtml(complaint.reference)}</p>
          <p style="margin: 0 0 6px;"><strong>Category:</strong> ${escapeHtml(categoryLabel)}</p>
          <p style="margin: 0;"><strong>Subject:</strong> ${escapeHtml(complaint.subject)}</p>
        </div>
        ${bodyHtml || ""}
        ${trackingSectionHtml}
      </div>
    </div>
  </body>
</html>`;

  return { html, text };
}

export function buildNotificationEmail(notification, { timeZone = env.EMAIL_TIMEZONE } = {}) {
  const { complaint, feedback, type, payload } = notification;
  const data = payload && typeof payload === "object" ? payload : {};

  if (type === "INTERNAL_FEEDBACK_RECEIVED") {
    if (!feedback) {
      throw new Error("Feedback record is required for INTERNAL_FEEDBACK_RECEIVED notification.");
    }
    const submittedAt = formatLagosTimestamp(feedback.createdAt, timeZone);
    const subject = `New Guest Feedback ${feedback.reference} — ${feedback.kind}`;
    const text = [
      `New Guest Feedback — Peniel Serviced Apartments`,
      ``,
      `Reference: ${feedback.reference}`,
      `Kind: ${feedback.kind}`,
      `Topic: ${feedback.topic}`,
      `Submitted At: ${submittedAt}`,
      ``,
      feedback.message,
    ].join("\n");
    const html = `<!DOCTYPE html><html lang="en"><body><h1>New Guest Feedback (${escapeHtml(feedback.reference)})</h1><p><strong>Kind:</strong> ${escapeHtml(feedback.kind)} | <strong>Topic:</strong> ${escapeHtml(feedback.topic)}</p><p>${escapeHtml(feedback.message).replaceAll("\n", "<br />")}</p></body></html>`;
    return { subject, html, text };
  }

  if (type === "ACCOUNT_PASSWORD_RESET") {
    const accountLabel = String(data.displayName || "Peniel Staff Account");
    const subject = `Staff Account Security Notice — Peniel Serviced Apartments`;
    const bodyMessage = String(
      data.message || "Your Peniel staff account password has been reset by Management. You will be required to set a new password at next login."
    );
    const text = `${accountLabel}\n\n${bodyMessage}`;
    const html = `<!DOCTYPE html><html lang="en"><body><h1>Account Security Notice</h1><p>${escapeHtml(accountLabel)}</p><p>${escapeHtml(bodyMessage).replaceAll("\n", "<br />")}</p></body></html>`;
    return { subject, html, text };
  }

  if (!complaint) {
    throw new Error(`Complaint record is required for ${type} notification.`);
  }

  switch (type) {
    case "GUEST_CONFIRMATION": {
      const subject = `Complaint Received [${complaint.reference}] — Peniel Serviced Apartments`;
      const { html, text } = wrapGuestEmail({
        title: "Complaint Received",
        intro: "Thank you for contacting Peniel Serviced Apartments. Your complaint has been received and assigned to the responsible team.",
        complaint,
        trackingUrl: data.trackingUrl,
      });
      return { subject, html, text };
    }

    case "GUEST_STATUS_UPDATE": {
      const statusLabel = String(data.toStatus || complaint.status).replaceAll("_", " ");
      const subject = `Complaint Update [${complaint.reference}] — Status: ${statusLabel}`;
      const { html, text } = wrapGuestEmail({
        title: `Status Updated: ${statusLabel}`,
        intro: `Your complaint status has been updated to ${statusLabel}.`,
        complaint,
        bodyText: `Updated at: ${formatLagosTimestamp(notification.createdAt, timeZone)}`,
        bodyHtml: `<p style="margin: 0;"><strong>Updated at:</strong> ${escapeHtml(formatLagosTimestamp(notification.createdAt, timeZone))}</p>`,
      });
      return { subject, html, text };
    }

    case "GUEST_PROGRESS_UPDATE": {
      const subject = `Progress Update on Complaint [${complaint.reference}]`;
      const updateMessage = String(data.message || "");
      const { html, text } = wrapGuestEmail({
        title: "Progress Update",
        intro: `Our team has added a new update regarding your complaint:`,
        complaint,
        bodyText: `Update (${data.authorLabel || "Peniel Team"}):\n${updateMessage}`,
        bodyHtml: `<div style="background-color: #f9fafb; border-left: 3px solid #111827; padding: 12px 14px; margin: 12px 0;">
          <p style="margin: 0 0 4px; font-size: 12px; color: #6b7280;">${escapeHtml(data.authorLabel || "Peniel Team")}</p>
          <p style="margin: 0;">${escapeHtml(updateMessage).replaceAll("\n", "<br />")}</p>
        </div>`,
      });
      return { subject, html, text };
    }

    case "GUEST_RESOLVED": {
      const subject = `Complaint Resolved [${complaint.reference}] — Peniel Serviced Apartments`;
      const summary = String(data.resolutionSummary || complaint.resolutionSummary || "");
      const { html, text } = wrapGuestEmail({
        title: "Complaint Resolved",
        intro: "Your complaint has been marked as resolved by our team.",
        complaint,
        bodyText: `Resolution Details:\n${summary}`,
        bodyHtml: `<div style="background-color: #ecfdf5; border: 1px solid #a7f3d0; border-radius: 6px; padding: 14px;">
          <p style="margin: 0 0 6px; font-weight: 600; color: #065f46;">Resolution Details</p>
          <p style="margin: 0;">${escapeHtml(summary).replaceAll("\n", "<br />")}</p>
        </div>`,
      });
      return { subject, html, text };
    }

    case "GUEST_CLOSED": {
      const subject = `Complaint Closed [${complaint.reference}] — Peniel Serviced Apartments`;
      const { html, text } = wrapGuestEmail({
        title: "Complaint Closed",
        intro: "Your complaint has now been formally closed. Thank you for staying with Peniel Serviced Apartments.",
        complaint,
      });
      return { subject, html, text };
    }

    case "INTERNAL_COMPLAINT_SUBMITTED_MGMT":
    case "INTERNAL_NEW_COMPLAINT":
    default:
      return buildComplaintEmail(complaint, { timeZone });
  }
}
