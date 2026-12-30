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

function buildStaffPortalUrl() {
  const base = String(env.CLIENT_ORIGIN || "").replace(/\/+$/, "");
  return base ? `${base}/staff` : "";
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
            <td style="padding: 6px 0; color: #6b7280;">Block</td>
            <td style="padding: 6px 0;">${escapeHtml(blockLabel)}</td>
          </tr>
          <tr>
            <td style="padding: 6px 0; color: #6b7280;">Category</td>
            <td style="padding: 6px 0; font-weight: 600;">${escapeHtml(categoryLabel)}</td>
          </tr>
          <tr>
            <td style="padding: 6px 0; color: #6b7280;">Suggested Department</td>
            <td style="padding: 6px 0;">${escapeHtml(suggestedLabel)}</td>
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

    case "INTERNAL_COMPLAINT_ASSIGNED": {
      const categoryLabel = getCategoryLabel(complaint.category);
      const assignedDept = String(data.departmentKey || complaint.departmentKey || "Assigned Department");
      const assignedByLabel = String(data.assignedByLabel || "Peniel Management");
      const assignedAt = formatLagosTimestamp(
        data.assignedAt || notification.createdAt || new Date(),
        timeZone
      );
      const blockLabel = complaint.block || "Not specified";
      const roomLabel = complaint.roomNumber || "Not specified";
      const guestName = complaint.guestName || "Not specified";
      const reason = data.reason ? String(data.reason) : "";
      const staffPortalUrl = buildStaffPortalUrl();
      const subject = `Complaint Assigned [${complaint.reference}] — ${categoryLabel}`;

      const textLines = [
        `Complaint Assignment Notice — Peniel Serviced Apartments`,
        ``,
        `Reference: ${complaint.reference}`,
        `Assigned Department: ${assignedDept}`,
        `Assigned By: ${assignedByLabel}`,
        `Assigned At: ${assignedAt}`,
        `Category: ${categoryLabel}`,
        `Block: ${blockLabel}`,
        `Apartment / Room: ${roomLabel}`,
        `Guest Name: ${guestName}`,
        ...(reason ? [`Assignment Note: ${reason}`] : []),
        ``,
        `Subject: ${complaint.subject}`,
        ``,
        complaint.description,
        ...(staffPortalUrl ? [``, `Open Staff Portal: ${staffPortalUrl}`] : []),
      ];

      const htmlDescription = escapeHtml(complaint.description).replaceAll("\n", "<br />");
      const htmlReasonRow = reason
        ? `<tr><td style="padding: 5px 0; color: #6b7280;">Assignment Note</td><td style="padding: 5px 0;">${escapeHtml(reason)}</td></tr>`
        : "";
      const htmlPortalLink = staffPortalUrl
        ? `<div style="margin-top: 20px;"><a href="${escapeHtml(staffPortalUrl)}" style="display: inline-block; background-color: #111827; color: #ffffff; text-decoration: none; padding: 10px 16px; border-radius: 6px; font-size: 14px; font-weight: 600;">Open Staff Portal</a></div>`
        : "";

      const html = `<!DOCTYPE html>
<html lang="en">
  <head><meta charset="utf-8" /><title>${escapeHtml(subject)}</title></head>
  <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif; color: #1f2937; line-height: 1.5; margin: 0; padding: 24px; background-color: #f9fafb;">
    <div style="max-width: 640px; margin: 0 auto; background-color: #ffffff; border: 1px solid #e5e7eb; border-radius: 8px; overflow: hidden;">
      <div style="background-color: #111827; color: #ffffff; padding: 20px 24px;">
        <h1 style="margin: 0; font-size: 18px; font-weight: 600;">Complaint Assigned</h1>
        <p style="margin: 6px 0 0; font-size: 14px; color: #d1d5db;">Peniel Serviced Apartments &bull; Department Assignment</p>
      </div>
      <div style="padding: 24px; font-size: 14px;">
        <table style="width: 100%; border-collapse: collapse; margin-bottom: 18px;">
          <tr><td style="padding: 5px 0; color: #6b7280; width: 165px;">Reference</td><td style="padding: 5px 0; font-weight: 600;">${escapeHtml(complaint.reference)}</td></tr>
          <tr><td style="padding: 5px 0; color: #6b7280;">Assigned Department</td><td style="padding: 5px 0; font-weight: 600;">${escapeHtml(assignedDept)}</td></tr>
          <tr><td style="padding: 5px 0; color: #6b7280;">Assigned By</td><td style="padding: 5px 0;">${escapeHtml(assignedByLabel)}</td></tr>
          <tr><td style="padding: 5px 0; color: #6b7280;">Assigned At</td><td style="padding: 5px 0;">${escapeHtml(assignedAt)}</td></tr>
          <tr><td style="padding: 5px 0; color: #6b7280;">Category</td><td style="padding: 5px 0;">${escapeHtml(categoryLabel)}</td></tr>
          <tr><td style="padding: 5px 0; color: #6b7280;">Block</td><td style="padding: 5px 0;">${escapeHtml(blockLabel)}</td></tr>
          <tr><td style="padding: 5px 0; color: #6b7280;">Apartment / Room</td><td style="padding: 5px 0;">${escapeHtml(roomLabel)}</td></tr>
          <tr><td style="padding: 5px 0; color: #6b7280;">Guest Name</td><td style="padding: 5px 0;">${escapeHtml(guestName)}</td></tr>
          ${htmlReasonRow}
        </table>
        <p style="margin: 0 0 10px;"><strong>Subject:</strong> ${escapeHtml(complaint.subject)}</p>
        <div style="background-color: #f9fafb; border: 1px solid #e5e7eb; border-radius: 6px; padding: 14px;">${htmlDescription}</div>
        ${htmlPortalLink}
      </div>
    </div>
  </body>
</html>`;

      return { subject, html, text: textLines.join("\n") };
    }

    case "INTERNAL_RESOLUTION_SUBMITTED": {
      const categoryLabel = getCategoryLabel(complaint.category);
      const assignedDept = String(data.departmentKey || complaint.departmentKey || "Unassigned");
      const submittedByLabel = String(data.submittedByLabel || "Assigned Department");
      const submittedAt = formatLagosTimestamp(
        data.submittedAt || notification.createdAt || new Date(),
        timeZone
      );
      const summary = String(data.resolutionSummary || data.summary || complaint.resolutionSummary || "");
      const staffPortalUrl = buildStaffPortalUrl();
      const subject = `Resolution Proposed [${complaint.reference}] — Management Review Required`;

      const textLines = [
        `Proposed Resolution Submitted — Peniel Serviced Apartments`,
        ``,
        `Reference: ${complaint.reference}`,
        `Category: ${categoryLabel}`,
        `Assigned Department: ${assignedDept}`,
        `Submitted By: ${submittedByLabel}`,
        `Submitted At: ${submittedAt}`,
        `Subject: ${complaint.subject}`,
        ``,
        `Proposed Resolution Summary:`,
        summary,
        ...(staffPortalUrl ? [``, `Review in Staff Portal: ${staffPortalUrl}`] : []),
      ];

      const htmlSummary = escapeHtml(summary).replaceAll("\n", "<br />");
      const htmlPortalLink = staffPortalUrl
        ? `<div style="margin-top: 20px;"><a href="${escapeHtml(staffPortalUrl)}" style="display: inline-block; background-color: #111827; color: #ffffff; text-decoration: none; padding: 10px 16px; border-radius: 6px; font-size: 14px; font-weight: 600;">Review in Staff Portal</a></div>`
        : "";

      const html = `<!DOCTYPE html>
<html lang="en">
  <head><meta charset="utf-8" /><title>${escapeHtml(subject)}</title></head>
  <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif; color: #1f2937; line-height: 1.5; margin: 0; padding: 24px; background-color: #f9fafb;">
    <div style="max-width: 640px; margin: 0 auto; background-color: #ffffff; border: 1px solid #e5e7eb; border-radius: 8px; overflow: hidden;">
      <div style="background-color: #111827; color: #ffffff; padding: 20px 24px;">
        <h1 style="margin: 0; font-size: 18px; font-weight: 600;">Resolution Proposed for Approval</h1>
        <p style="margin: 6px 0 0; font-size: 14px; color: #d1d5db;">Peniel Serviced Apartments &bull; Management Review</p>
      </div>
      <div style="padding: 24px; font-size: 14px;">
        <table style="width: 100%; border-collapse: collapse; margin-bottom: 18px;">
          <tr><td style="padding: 5px 0; color: #6b7280; width: 165px;">Reference</td><td style="padding: 5px 0; font-weight: 600;">${escapeHtml(complaint.reference)}</td></tr>
          <tr><td style="padding: 5px 0; color: #6b7280;">Category</td><td style="padding: 5px 0;">${escapeHtml(categoryLabel)}</td></tr>
          <tr><td style="padding: 5px 0; color: #6b7280;">Assigned Department</td><td style="padding: 5px 0; font-weight: 600;">${escapeHtml(assignedDept)}</td></tr>
          <tr><td style="padding: 5px 0; color: #6b7280;">Submitted By</td><td style="padding: 5px 0;">${escapeHtml(submittedByLabel)}</td></tr>
          <tr><td style="padding: 5px 0; color: #6b7280;">Submitted At</td><td style="padding: 5px 0;">${escapeHtml(submittedAt)}</td></tr>
        </table>
        <p style="margin: 0 0 10px;"><strong>Subject:</strong> ${escapeHtml(complaint.subject)}</p>
        <div style="background-color: #f9fafb; border: 1px solid #e5e7eb; border-radius: 6px; padding: 14px;">
          <p style="margin: 0 0 6px; font-weight: 600;">Proposed Resolution Summary</p>
          <p style="margin: 0;">${htmlSummary}</p>
        </div>
        ${htmlPortalLink}
      </div>
    </div>
  </body>
</html>`;

      return { subject, html, text: textLines.join("\n") };
    }

    case "INTERNAL_RESOLUTION_RETURNED": {
      const categoryLabel = getCategoryLabel(complaint.category);
      const assignedDept = String(data.departmentKey || complaint.departmentKey || "Assigned Department");
      const reviewedByLabel = String(data.reviewedByLabel || "Peniel Management");
      const reviewedAt = formatLagosTimestamp(
        data.reviewedAt || notification.createdAt || new Date(),
        timeZone
      );
      const reviewNote = String(data.reviewNote || data.reason || "");
      const staffPortalUrl = buildStaffPortalUrl();
      const subject = `Resolution Returned [${complaint.reference}] — Further Action Required`;

      const textLines = [
        `Proposed Resolution Returned — Peniel Serviced Apartments`,
        ``,
        `Reference: ${complaint.reference}`,
        `Category: ${categoryLabel}`,
        `Assigned Department: ${assignedDept}`,
        `Returned By: ${reviewedByLabel}`,
        `Returned At: ${reviewedAt}`,
        `Subject: ${complaint.subject}`,
        ``,
        `Management Review Note:`,
        reviewNote,
        ...(staffPortalUrl ? [``, `Open Staff Portal: ${staffPortalUrl}`] : []),
      ];

      const htmlNote = escapeHtml(reviewNote).replaceAll("\n", "<br />");
      const htmlPortalLink = staffPortalUrl
        ? `<div style="margin-top: 20px;"><a href="${escapeHtml(staffPortalUrl)}" style="display: inline-block; background-color: #111827; color: #ffffff; text-decoration: none; padding: 10px 16px; border-radius: 6px; font-size: 14px; font-weight: 600;">Open Staff Portal</a></div>`
        : "";

      const html = `<!DOCTYPE html>
<html lang="en">
  <head><meta charset="utf-8" /><title>${escapeHtml(subject)}</title></head>
  <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif; color: #1f2937; line-height: 1.5; margin: 0; padding: 24px; background-color: #f9fafb;">
    <div style="max-width: 640px; margin: 0 auto; background-color: #ffffff; border: 1px solid #e5e7eb; border-radius: 8px; overflow: hidden;">
      <div style="background-color: #111827; color: #ffffff; padding: 20px 24px;">
        <h1 style="margin: 0; font-size: 18px; font-weight: 600;">Proposed Resolution Returned</h1>
        <p style="margin: 6px 0 0; font-size: 14px; color: #d1d5db;">Peniel Serviced Apartments &bull; Further Action Required</p>
      </div>
      <div style="padding: 24px; font-size: 14px;">
        <table style="width: 100%; border-collapse: collapse; margin-bottom: 18px;">
          <tr><td style="padding: 5px 0; color: #6b7280; width: 165px;">Reference</td><td style="padding: 5px 0; font-weight: 600;">${escapeHtml(complaint.reference)}</td></tr>
          <tr><td style="padding: 5px 0; color: #6b7280;">Category</td><td style="padding: 5px 0;">${escapeHtml(categoryLabel)}</td></tr>
          <tr><td style="padding: 5px 0; color: #6b7280;">Assigned Department</td><td style="padding: 5px 0; font-weight: 600;">${escapeHtml(assignedDept)}</td></tr>
          <tr><td style="padding: 5px 0; color: #6b7280;">Returned By</td><td style="padding: 5px 0;">${escapeHtml(reviewedByLabel)}</td></tr>
          <tr><td style="padding: 5px 0; color: #6b7280;">Returned At</td><td style="padding: 5px 0;">${escapeHtml(reviewedAt)}</td></tr>
        </table>
        <p style="margin: 0 0 10px;"><strong>Subject:</strong> ${escapeHtml(complaint.subject)}</p>
        <div style="background-color: #fef3c7; border: 1px solid #fcd34d; border-radius: 6px; padding: 14px;">
          <p style="margin: 0 0 6px; font-weight: 600; color: #92400e;">Management Review Note</p>
          <p style="margin: 0;">${htmlNote}</p>
        </div>
        ${htmlPortalLink}
      </div>
    </div>
  </body>
</html>`;

      return { subject, html, text: textLines.join("\n") };
    }

    case "GUEST_CUSTOM_MESSAGE": {
      const customSubject = String(payload?.subject || "").trim();
      const bodyText = String(payload?.bodyText || "").trim();
      if (!customSubject || !bodyText) {
        throw new Error("GUEST_CUSTOM_MESSAGE requires payload.subject and payload.bodyText.");
      }

      const subject = customSubject.includes(complaint.reference)
        ? customSubject
        : `[${complaint.reference}] ${customSubject}`;
      const guestGreeting = complaint.guestName ? `Dear ${complaint.guestName},` : "Dear Guest,";
      const htmlBody = escapeHtml(bodyText).replace(/\n/g, "<br />");

      const text = [
        guestGreeting,
        "",
        `Regarding your complaint reference ${complaint.reference}:`,
        "",
        bodyText,
        "",
        "Warm regards,",
        "Peniel Serviced Apartments Guest Relations",
      ].join("\n");

      const html = `<!doctype html>
<html>
  <body style="font-family: Arial, sans-serif; color: #1f2937; line-height: 1.6;">
    <div style="max-width: 600px; margin: 0 auto; border: 1px solid #e5e7eb; border-radius: 8px; overflow: hidden;">
      <div style="background: #111827; color: #ffffff; padding: 18px 24px;">
        <h2 style="margin: 0; font-size: 18px;">Peniel Serviced Apartments</h2>
        <p style="margin: 4px 0 0; font-size: 13px; color: #d1d5db;">Reference: ${escapeHtml(complaint.reference)}</p>
      </div>
      <div style="padding: 24px;">
        <p style="margin-top: 0;">${escapeHtml(guestGreeting)}</p>
        <div style="margin: 16px 0; padding: 14px; background: #f9fafb; border: 1px solid #e5e7eb; border-radius: 6px;">
          <p style="margin: 0;">${htmlBody}</p>
        </div>
        <p style="margin-bottom: 0; font-size: 13px; color: #4b5563;">
          Warm regards,<br />
          Peniel Serviced Apartments Guest Relations
        </p>
      </div>
    </div>
  </body>
</html>`;

      return { subject, html, text };
    }

    // Active Front Desk MANAGEMENT_ATTENTION_REQUEST emails share this notification type
    // with deprecated historical FORMAL_ESCALATION records retained for safe retry/rendering.
    case "INTERNAL_COMPLAINT_ESCALATED": {
      const escalationReason = String(payload?.escalationReason || "").trim();
      if (!escalationReason) {
        throw new Error("INTERNAL_COMPLAINT_ESCALATED requires payload.escalationReason.");
      }

      const eventKind = typeof payload?.eventKind === "string" ? payload.eventKind.trim() : "";
      if (eventKind !== "FORMAL_ESCALATION" && eventKind !== "MANAGEMENT_ATTENTION_REQUEST") {
        throw new Error(
          "INTERNAL_COMPLAINT_ESCALATED requires payload.eventKind to be FORMAL_ESCALATION or MANAGEMENT_ATTENTION_REQUEST."
        );
      }

      const isAttentionRequest = eventKind === "MANAGEMENT_ATTENTION_REQUEST";
      const audience = payload?.audience === "DEPARTMENT" ? "DEPARTMENT" : "MANAGEMENT";
      const escalatedByLabel = String(
        payload?.escalatedByLabel || (isAttentionRequest ? "Front Desk" : "Management")
      ).trim();
      const departmentName = String(
        payload?.departmentName || complaint.departmentKey || "Unassigned"
      ).trim();
      const categoryLabel = getCategoryLabel(complaint.category);
      const subject = isAttentionRequest
        ? `[Management Attention Requested] [${complaint.reference}] ${complaint.subject}`
        : `[Escalation] [${complaint.reference}] ${complaint.subject}`;

      const bannerTitle = isAttentionRequest
        ? `Front Desk Attention Request — ${complaint.reference}`
        : `Complaint Escalation — ${complaint.reference}`;
      const actorFieldLabel = isAttentionRequest ? "Requested By" : "Escalated By";
      const reasonHeading = isAttentionRequest ? "Attention Request Reason" : "Escalation Reason";

      const textLines = [
        isAttentionRequest
          ? "Front Desk Management-Attention Request (Not a Formal Escalation)"
          : `Complaint Escalation Notice (${audience === "DEPARTMENT" ? "Department Action Required" : "Management Copy"})`,
        `Reference: ${complaint.reference}`,
        `Status: ${complaint.status}`,
        `Department: ${departmentName}`,
        `Category: ${categoryLabel}`,
        `Guest: ${complaint.guestName || "Guest"}`,
        `Room / Block: ${complaint.roomNumber || "N/A"}${complaint.block ? ` (${complaint.block})` : ""}`,
        `${actorFieldLabel}: ${escalatedByLabel}`,
        "",
        `${reasonHeading}:`,
        escalationReason,
      ];

      const htmlReason = escapeHtml(escalationReason).replace(/\n/g, "<br />");
      const headerBg = isAttentionRequest ? "#b45309" : "#991b1b";
      const boxBg = isAttentionRequest ? "#fffbeb" : "#fef2f2";
      const boxBorder = isAttentionRequest ? "#fde68a" : "#fecaca";
      const html = `<!doctype html>
<html>
  <body style="font-family: Arial, sans-serif; color: #1f2937; line-height: 1.5;">
    <div style="max-width: 640px; margin: 0 auto; border: 1px solid ${boxBorder}; border-radius: 8px; overflow: hidden;">
      <div style="background: ${headerBg}; color: #ffffff; padding: 18px 24px;">
        <h2 style="margin: 0; font-size: 18px;">${escapeHtml(bannerTitle)}</h2>
        <p style="margin: 4px 0 0; font-size: 13px; color: #fef3c7;">Department: ${escapeHtml(departmentName)} &bull; Status: ${escapeHtml(complaint.status)}</p>
      </div>
      <div style="padding: 20px 24px;">
        <p style="margin: 0 0 8px;"><strong>Category:</strong> ${escapeHtml(categoryLabel)}</p>
        <p style="margin: 0 0 8px;"><strong>Guest:</strong> ${escapeHtml(complaint.guestName || "Guest")} &bull; <strong>Room:</strong> ${escapeHtml(complaint.roomNumber || "N/A")}${complaint.block ? ` (${escapeHtml(complaint.block)})` : ""}</p>
        <p style="margin: 0 0 12px;"><strong>${escapeHtml(actorFieldLabel)}:</strong> ${escapeHtml(escalatedByLabel)}</p>
        <div style="background: ${boxBg}; border: 1px solid ${boxBorder}; border-radius: 6px; padding: 12px;">
          <p style="margin: 0 0 6px; font-weight: 600;">${escapeHtml(reasonHeading)}</p>
          <p style="margin: 0;">${htmlReason}</p>
        </div>
      </div>
    </div>
  </body>
</html>`;

      return { subject, html, text: textLines.join("\n") };
    }

    case "INTERNAL_COMPLAINT_SUBMITTED_MGMT":
    case "INTERNAL_NEW_COMPLAINT":
      return buildComplaintEmail(complaint, { timeZone });

    default:
      throw new Error(`Unsupported notification type: ${String(type || "UNKNOWN")}`);
  }
}
