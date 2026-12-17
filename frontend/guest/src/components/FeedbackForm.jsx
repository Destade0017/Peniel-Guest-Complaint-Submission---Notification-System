import { useState } from "react";
import { ApiError, submitGuestFeedback } from "../api/guestFeedback.js";
import {
  FEEDBACK_KINDS,
  FEEDBACK_KIND_LABELS,
  FEEDBACK_TOPICS,
} from "@shared/utils/feedbackConfig.js";
import { buildFeedbackPayload, validateFeedbackForm } from "../utils/validateFeedback.js";
import {
  Alert,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  Select,
  Textarea,
} from "@shared/components/ui/index.js";

const INITIAL_VALUES = {
  kind: "GENERAL",
  topic: "",
  message: "",
  rating: null,
  guestName: "",
  email: "",
  phone: "",
  roomNumber: "",
  block: "",
};

const KIND_DESCRIPTIONS = {
  GENERAL: "Share an observation",
  SUGGESTION: "Propose an improvement",
  COMPLIMENT: "Recognise great service",
};

const BLOCK_OPTIONS = [
  { value: "ELIM", label: "Elim" },
  { value: "BETHANY", label: "Bethany" },
  { value: "EBENEZER", label: "Ebenezer" },
];

export function FeedbackForm({ onSuccess }) {
  const [values, setValues] = useState(INITIAL_VALUES);
  const [fieldErrors, setFieldErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  function clearFieldError(name) {
    if (fieldErrors[name]) {
      setFieldErrors((prev) => {
        const next = { ...prev };
        delete next[name];
        return next;
      });
    }
    if (formError) {
      setFormError(null);
    }
  }

  function handleChange(event) {
    const { name, value } = event.target;
    setValues((prev) => ({ ...prev, [name]: value }));
    clearFieldError(name);
  }

  function handleKindSelect(kind) {
    if (isSubmitting) return;
    setValues((prev) => ({ ...prev, kind }));
    clearFieldError("kind");
  }

  function handleRatingSelect(star) {
    if (isSubmitting) return;
    setValues((prev) => ({ ...prev, rating: prev.rating === star ? null : star }));
    clearFieldError("rating");
  }

  async function submitValues(currentValues) {
    const validationErrors = validateFeedbackForm(currentValues);
    if (Object.keys(validationErrors).length > 0) {
      setFieldErrors(validationErrors);
      setFormError({
        tone: "error",
        retryable: false,
        message: "Please correct the highlighted fields below.",
      });
      const fieldOrder = [
        ["kind", "feedback-kind-group"],
        ["topic", "feedback-topic"],
        ["message", "feedback-message"],
        ["rating", "feedback-rating-group"],
        ["guestName", "feedback-guest-name"],
        ["email", "feedback-email"],
        ["phone", "feedback-phone"],
        ["roomNumber", "feedback-room"],
        ["block", "feedback-block"],
      ];
      const firstInvalid = fieldOrder.find(([key]) => Boolean(validationErrors[key]));
      const targetEl = firstInvalid ? document.getElementById(firstInvalid[1]) : null;
      if (targetEl) {
        if (typeof targetEl.scrollIntoView === "function") {
          targetEl.scrollIntoView({ block: "nearest" });
        }
        const focusTarget =
          typeof targetEl.focus === "function" && targetEl.tabIndex >= 0
            ? targetEl
            : targetEl.querySelector?.("button, input, select, textarea");
        focusTarget?.focus?.({ preventScroll: true });
      }
      return;
    }

    setIsSubmitting(true);
    setFormError(null);
    setFieldErrors({});

    const payload = buildFeedbackPayload(currentValues);

    try {
      const response = await submitGuestFeedback(payload);
      const data = response?.data;
      if (!data?.reference) {
        throw new Error("Unexpected response from server.");
      }
      const isAnonymous =
        !payload.guestName && !payload.email && !payload.phone && !payload.roomNumber && !payload.block;
      onSuccess({
        reference: data.reference,
        status: data.status || "NEW",
        createdAt: data.createdAt || null,
        isAnonymous,
      });
    } catch (error) {
      if (error instanceof ApiError) {
        if (error.status === 429) {
          setFormError({
            tone: "warning",
            retryable: true,
            message: "Too many feedback submissions right now. Please wait a moment and try again.",
          });
        } else {
          setFormError({
            tone: "error",
            retryable: error.status >= 500,
            message: error.message || "Unable to save your feedback. Please try again.",
          });
          if (error.errors && typeof error.errors === "object") {
            setFieldErrors(error.errors);
          }
        }
      } else {
        setFormError({
          tone: "error",
          retryable: true,
          message:
            "We could not reach the server to save your feedback. Please check your connection and try again.",
        });
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (isSubmitting) return;
    await submitValues(values);
  }

  return (
    <Card>
      <CardHeader className="border-b border-[var(--border-hairline)] pb-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle>Share Your Feedback</CardTitle>
          <Badge tone="sage" dot={false}>
            Anonymous friendly
          </Badge>
        </div>
        <CardDescription>
          Tell us what stood out during your stay or how we can make Peniel Serviced Apartments
          even better. Contact details are completely optional.
        </CardDescription>
      </CardHeader>

      <CardContent className="pt-6">
        <form onSubmit={handleSubmit} noValidate className="space-y-7">
          {formError && (
            <div className="scroll-mt-24">
              <Alert
                tone={formError.tone}
                action={
                  formError.retryable ? (
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={isSubmitting}
                      onClick={() => submitValues(values)}
                    >
                      Retry
                    </Button>
                  ) : null
                }
              >
                {formError.message}
              </Alert>
            </div>
          )}

          <fieldset className="space-y-5">
            <legend className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--text-muted)]">
              Your Feedback
            </legend>

            <div className="space-y-2">
              <span
                id="feedback-kind-label"
                className="block text-[13px] font-medium text-[var(--text-primary)]"
              >
                Feedback Type
                <span className="ml-1 text-[var(--accent-amber-ink)]" aria-hidden="true">
                  *
                </span>
              </span>
              <div
                id="feedback-kind-group"
                role="radiogroup"
                aria-labelledby="feedback-kind-label"
                className="grid grid-cols-1 gap-2.5 sm:grid-cols-3 scroll-mt-24"
              >
                {FEEDBACK_KINDS.map((kindKey) => {
                  const selected = values.kind === kindKey;
                  return (
                    <button
                      key={kindKey}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      disabled={isSubmitting}
                      onClick={() => handleKindSelect(kindKey)}
                      className={[
                        "scroll-mt-24 rounded-xl border px-3.5 py-3 text-left cursor-pointer transition-[background-color,border-color,box-shadow] duration-150 ease-[var(--ease-out)] disabled:opacity-60 disabled:cursor-not-allowed",
                        selected
                          ? "border-[var(--accent-amber-ink)] bg-[var(--accent-amber-tint)] shadow-[var(--shadow-xs)]"
                          : "border-[var(--border-control)] bg-[var(--bg-elevated)] hover:bg-[var(--bg-subtle)]/70",
                      ].join(" ")}
                    >
                      <span className="block text-[13px] font-semibold text-[var(--text-primary)]">
                        {FEEDBACK_KIND_LABELS[kindKey]}
                      </span>
                      <span className="mt-0.5 block text-xs text-[var(--text-secondary)]">
                        {KIND_DESCRIPTIONS[kindKey]}
                      </span>
                    </button>
                  );
                })}
              </div>
              {fieldErrors.kind && (
                <p role="alert" className="text-xs font-medium text-[var(--semantic-error-text)]">
                  {fieldErrors.kind}
                </p>
              )}
            </div>

            <Select
              id="feedback-topic"
              name="topic"
              label="Topic"
              required
              value={values.topic}
              onChange={handleChange}
              disabled={isSubmitting}
              error={fieldErrors.topic}
              className="scroll-mt-24"
            >
              <option value="">Select a topic</option>
              {FEEDBACK_TOPICS.map((topic) => (
                <option key={topic} value={topic}>
                  {topic}
                </option>
              ))}
            </Select>

            <Textarea
              id="feedback-message"
              name="message"
              label="Feedback Message"
              rows={5}
              required
              maxLength={3000}
              value={values.message}
              onChange={handleChange}
              disabled={isSubmitting}
              error={fieldErrors.message}
              hint={`${values.message.length} / 3000 characters`}
              placeholder="Share your thoughts, suggestion, or compliment..."
              className="scroll-mt-24"
            />

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span
                  id="feedback-rating-label"
                  className="text-[13px] font-medium text-[var(--text-primary)]"
                >
                  Overall Rating{" "}
                  <span className="font-normal text-[var(--text-muted)]">(Optional)</span>
                </span>
                {values.rating !== null && (
                  <button
                    type="button"
                    onClick={() => handleRatingSelect(values.rating)}
                    disabled={isSubmitting}
                    className="text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] underline underline-offset-2 cursor-pointer"
                  >
                    Clear rating
                  </button>
                )}
              </div>

              <div
                id="feedback-rating-group"
                role="radiogroup"
                aria-labelledby="feedback-rating-label"
                className="flex flex-wrap items-center gap-2 scroll-mt-24"
              >
                {[1, 2, 3, 4, 5].map((star) => {
                  const selected = values.rating === star;
                  const filled = values.rating !== null && star <= values.rating;
                  return (
                    <button
                      key={star}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      aria-label={`${star} ${star === 1 ? "star" : "stars"}`}
                      disabled={isSubmitting}
                      onClick={() => handleRatingSelect(star)}
                      className={[
                        "inline-flex min-h-11 min-w-11 items-center justify-center gap-1 rounded-xl border px-3 text-[13px] font-medium cursor-pointer transition-[background-color,border-color,color,transform] duration-150 ease-[var(--ease-out)] active:scale-[0.97] disabled:opacity-60 disabled:cursor-not-allowed",
                        filled
                          ? "border-[var(--accent-amber-ink)] bg-[var(--accent-amber-tint)] text-[var(--accent-amber-hover)]"
                          : "border-[var(--border-control)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]",
                      ].join(" ")}
                    >
                      <svg
                        aria-hidden="true"
                        viewBox="0 0 20 20"
                        fill={filled ? "currentColor" : "none"}
                        stroke="currentColor"
                        strokeWidth={1.6}
                        className="h-4 w-4"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.286 3.967a1 1 0 0 0 .95.69h4.172c.969 0 1.371 1.24.588 1.81l-3.376 2.453a1 1 0 0 0-.364 1.118l1.287 3.966c.3.922-.755 1.688-1.539 1.118l-3.375-2.453a1 1 0 0 0-1.176 0l-3.375 2.453c-.784.57-1.838-.196-1.539-1.118l1.287-3.966a1 1 0 0 0-.364-1.118L2.053 9.394c-.783-.57-.38-1.81.588-1.81h4.172a1 1 0 0 0 .95-.69l1.286-3.967Z"
                        />
                      </svg>
                      <span>{star}</span>
                    </button>
                  );
                })}
              </div>
              {fieldErrors.rating && (
                <p role="alert" className="text-xs font-medium text-[var(--semantic-error-text)]">
                  {fieldErrors.rating}
                </p>
              )}
            </div>
          </fieldset>

          <hr className="border-[var(--border-hairline)]" />

          <fieldset className="space-y-4">
            <legend className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--text-muted)]">
              About Your Stay (Optional)
            </legend>
            <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
              You may leave all fields below blank to submit anonymously. Any details you choose to
              share are visible only to authorised Peniel Serviced Apartments staff.
            </p>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Input
                id="feedback-guestName"
                name="guestName"
                type="text"
                label="Full Name"
                autoComplete="name"
                maxLength={100}
                value={values.guestName}
                onChange={handleChange}
                disabled={isSubmitting}
                error={fieldErrors.guestName}
                placeholder="Optional"
              />

              <Input
                id="feedback-email"
                name="email"
                type="email"
                label="Email Address"
                autoComplete="email"
                maxLength={254}
                value={values.email}
                onChange={handleChange}
                disabled={isSubmitting}
                error={fieldErrors.email}
                placeholder="Optional"
              />

              <Input
                id="feedback-phone"
                name="phone"
                type="tel"
                label="Phone Number"
                autoComplete="tel"
                maxLength={20}
                value={values.phone}
                onChange={handleChange}
                disabled={isSubmitting}
                error={fieldErrors.phone}
                placeholder="Optional"
              />

              <Input
                id="feedback-roomNumber"
                name="roomNumber"
                type="text"
                label="Apartment / Room Number"
                maxLength={30}
                value={values.roomNumber}
                onChange={handleChange}
                disabled={isSubmitting}
                error={fieldErrors.roomNumber}
                placeholder="Optional"
              />
            </div>

            <Select
              id="feedback-block"
              name="block"
              label="Block"
              value={values.block}
              onChange={handleChange}
              disabled={isSubmitting}
              error={fieldErrors.block}
            >
              <option value="">Select a block (optional)</option>
              {BLOCK_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </Select>
          </fieldset>

          <Button
            type="submit"
            variant="amber"
            size="lg"
            loading={isSubmitting}
            className="w-full"
          >
            {isSubmitting ? "Submitting feedback..." : "Submit Feedback"}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
