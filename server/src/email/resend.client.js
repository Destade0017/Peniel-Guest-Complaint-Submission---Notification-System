import { Resend } from "resend";
import { env } from "../config/env.js";

let resendInstance = null;

function getResendClient() {
  if (!env.RESEND_API_KEY) {
    return null;
  }
  if (!resendInstance) {
    resendInstance = new Resend(env.RESEND_API_KEY);
  }
  return resendInstance;
}

function classifyResendError(error) {
  const statusCode = Number(error?.statusCode || error?.status || 0);
  const name = String(error?.name || "RESEND_ERROR");

  if (name === "TimeoutError" || name === "AbortError") {
    return {
      retryable: true,
      code: "RESEND_TIMEOUT",
      message: "Email provider request timed out.",
    };
  }

  // Rate limits, server errors, and network/timeout errors are retryable
  const retryable =
    statusCode === 429 ||
    statusCode >= 500 ||
    statusCode === 0 ||
    name === "rate_limit_exceeded" ||
    name === "internal_server_error" ||
    name === "application_error";

  const code = statusCode ? `RESEND_${statusCode}` : name.slice(0, 64);
  const message = String(error?.message || "Email provider request failed").slice(0, 240);

  return { retryable, code, message };
}

/**
 * Send an internal notification email through Resend.
 * Intentionally omits Reply-To per MVP policy.
 * Enforces an explicit AbortSignal timeout strictly below NOTIFICATION_LEASE_MS.
 */
export async function sendResendEmail({
  to,
  cc,
  subject,
  html,
  text,
  idempotencyKey,
  timeoutMs = env.RESEND_TIMEOUT_MS,
  clientOverride,
}) {
  const client = clientOverride || getResendClient();
  if (!client) {
    return {
      ok: false,
      retryable: false,
      errorCode: "RESEND_NOT_CONFIGURED",
      errorMessage: "RESEND_API_KEY is not configured.",
    };
  }

  try {
    const payload = {
      from: env.EMAIL_FROM,
      to: [to],
      ...(cc.length > 0 ? { cc } : {}),
      subject,
      html,
      text,
    };

    const options = {
      ...(idempotencyKey ? { idempotencyKey } : {}),
      signal: AbortSignal.timeout(timeoutMs),
    };
    const { data, error } = await client.emails.send(payload, options);

    if (error) {
      const classified = classifyResendError(error);
      return {
        ok: false,
        retryable: classified.retryable,
        errorCode: classified.code,
        errorMessage: classified.message,
      };
    }

    return {
      ok: true,
      providerMessageId: data?.id || null,
    };
  } catch (err) {
    const classified = classifyResendError(err);
    return {
      ok: false,
      retryable: classified.retryable,
      errorCode: classified.code,
      errorMessage: classified.message,
    };
  }
}
