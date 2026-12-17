import { useState } from "react";
import { submitGuestComplaint, ApiError } from "../api/guestComplaints.js";
import { validateComplaintForm } from "../utils/validateComplaint.js";
import {
  Alert,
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
  guestName: "",
  roomNumber: "",
  block: "",
  phone: "",
  email: "",
  category: "",
  subject: "",
  description: "",
};

const BLOCK_OPTIONS = [
  { value: "ELIM", label: "Elim" },
  { value: "BETHANY", label: "Bethany" },
  { value: "EBENEZER", label: "Ebenezer" },
];

const FIELD_ORDER = [
  "guestName",
  "roomNumber",
  "block",
  "phone",
  "email",
  "category",
  "subject",
  "description",
];

function focusFirstInvalidField(errors) {
  const firstKey = FIELD_ORDER.find((key) => Boolean(errors[key]));
  if (!firstKey || typeof document === "undefined") return;
  const el = document.getElementById(firstKey);
  if (el && typeof el.focus === "function") {
    el.focus();
  }
}

export function ComplaintForm({
  categories,
  categoriesLoading,
  categoriesError,
  onRetryCategories,
  onSuccess,
}) {
  const [values, setValues] = useState(INITIAL_VALUES);
  const [fieldErrors, setFieldErrors] = useState({});
  const [formError, setFormError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const validCategoryKeys = categories.map((c) => c.key);

  function handleChange(event) {
    const { name, value } = event.target;
    setValues((prev) => ({ ...prev, [name]: value }));
    if (fieldErrors[name]) {
      setFieldErrors((prev) => {
        const next = { ...prev };
        delete next[name];
        return next;
      });
    }
    if (formError) {
      setFormError("");
    }
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (isSubmitting) return;

    const validationErrors = validateComplaintForm(values, validCategoryKeys);
    if (Object.keys(validationErrors).length > 0) {
      setFieldErrors(validationErrors);
      setFormError("Please correct the highlighted fields below.");
      focusFirstInvalidField(validationErrors);
      return;
    }

    setIsSubmitting(true);
    setFormError("");
    setFieldErrors({});

    try {
      const response = await submitGuestComplaint(values);
      const reference = response?.data?.reference;
      if (!reference) {
        throw new Error("Unexpected response from server.");
      }
      onSuccess({
        reference,
        trackingToken: response?.data?.trackingToken || "",
        trackingUrl: response?.data?.trackingUrl || "",
      });
    } catch (error) {
      if (error instanceof ApiError) {
        setFormError(error.message);
        if (error.errors && typeof error.errors === "object") {
          setFieldErrors(error.errors);
          focusFirstInvalidField(error.errors);
        }
      } else {
        setFormError(
          "We could not reach the server to save your complaint. Please check your connection and try again."
        );
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <Card className="overflow-hidden">
      <CardHeader className="border-b border-[var(--border-hairline)] bg-[var(--bg-elevated)] pb-5 sm:px-7 sm:pt-7">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <CardTitle>Report an Issue</CardTitle>
          <span className="text-xs font-medium text-[var(--text-tertiary)]">
            <span className="text-[var(--brand-brass-ink)]" aria-hidden="true">
              *
            </span>{" "}
            All fields required
          </span>
        </div>
        <CardDescription>
          Complete your stay details and describe what happened so our team can locate your
          apartment and respond appropriately.
        </CardDescription>
      </CardHeader>

      <CardContent className="pt-6 pb-7 sm:px-7 sm:pt-7 sm:pb-8">
        <form onSubmit={handleSubmit} noValidate className="space-y-8">
          {formError && <Alert tone="error">{formError}</Alert>}

          {categoriesError && (
            <Alert
              tone="warning"
              action={
                <Button variant="secondary" size="sm" onClick={onRetryCategories}>
                  Retry
                </Button>
              }
            >
              {categoriesError}
            </Alert>
          )}

          {/* Section 01 — Your Details */}
          <fieldset className="space-y-4">
            <legend className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--text-tertiary)]">
              <span className="tabular-nums-mono text-[var(--brand-brass-ink)]">01</span>
              <span>Your Details</span>
            </legend>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-5">
              <Input
                id="guestName"
                name="guestName"
                type="text"
                label="Full Name"
                autoComplete="name"
                required
                maxLength={100}
                value={values.guestName}
                onChange={handleChange}
                disabled={isSubmitting}
                error={fieldErrors.guestName}
                placeholder="e.g. Jane Doe"
              />

              <Input
                id="roomNumber"
                name="roomNumber"
                type="text"
                label="Apartment / Room Number"
                required
                maxLength={30}
                value={values.roomNumber}
                onChange={handleChange}
                disabled={isSubmitting}
                error={fieldErrors.roomNumber}
                placeholder="e.g. A-12"
              />

              <Select
                id="block"
                name="block"
                label="Block"
                required
                value={values.block}
                onChange={handleChange}
                disabled={isSubmitting}
                error={fieldErrors.block}
              >
                <option value="">Select a block</option>
                {BLOCK_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </Select>

              <Input
                id="phone"
                name="phone"
                type="tel"
                label="Phone Number"
                autoComplete="tel"
                required
                maxLength={20}
                value={values.phone}
                onChange={handleChange}
                disabled={isSubmitting}
                error={fieldErrors.phone}
                placeholder="e.g. +234 801 234 5678"
              />
            </div>

            <Input
              id="email"
              name="email"
              type="email"
              label="Email Address"
              autoComplete="email"
              required
              maxLength={254}
              value={values.email}
              onChange={handleChange}
              disabled={isSubmitting}
              error={fieldErrors.email}
              hint="Used to send your confirmation reference and secure tracking link."
              placeholder="e.g. jane@example.com"
            />
          </fieldset>

          <hr className="border-[var(--border-hairline)]" />

          {/* Section 02 — Your Experience */}
          <fieldset className="space-y-4">
            <legend className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--text-tertiary)]">
              <span className="tabular-nums-mono text-[var(--brand-brass-ink)]">02</span>
              <span>Your Experience</span>
            </legend>

            <Select
              id="category"
              name="category"
              label="Complaint Category"
              required
              value={values.category}
              onChange={handleChange}
              disabled={isSubmitting || categoriesLoading || categories.length === 0}
              error={fieldErrors.category}
            >
              <option value="">
                {categoriesLoading ? "Loading categories..." : "Select a category"}
              </option>
              {categories.map((cat) => (
                <option key={cat.key} value={cat.key}>
                  {cat.label}
                </option>
              ))}
            </Select>

            <Input
              id="subject"
              name="subject"
              type="text"
              label="Subject"
              required
              maxLength={150}
              value={values.subject}
              onChange={handleChange}
              disabled={isSubmitting}
              error={fieldErrors.subject}
              hint={`${values.subject.length} / 150 characters`}
              placeholder="Brief summary of the issue"
            />

            <Textarea
              id="description"
              name="description"
              label="Complaint Description"
              rows={5}
              required
              maxLength={3000}
              value={values.description}
              onChange={handleChange}
              disabled={isSubmitting}
              error={fieldErrors.description}
              hint={`${values.description.length} / 3000 characters`}
              placeholder="Please provide clear details so our team can investigate."
            />
          </fieldset>

          <div className="space-y-4 pt-1">
            <div className="flex items-start gap-2.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)]/80 px-4 py-3 text-xs leading-relaxed text-[var(--text-secondary)]">
              <svg
                aria-hidden="true"
                viewBox="0 0 20 20"
                fill="currentColor"
                className="mt-0.5 h-4 w-4 shrink-0 text-[var(--brand-pine)]"
              >
                <path
                  fillRule="evenodd"
                  d="M10 1a4.5 4.5 0 0 0-4.5 4.5V9H5a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6a2 2 0 0 0-2-2h-.5V5.5A4.5 4.5 0 0 0 10 1Zm3 8V5.5a3 3 0 1 0-6 0V9h6Z"
                  clipRule="evenodd"
                />
              </svg>
              <p>
                Privacy notice: The contact details and complaint description you submit are used
                solely to investigate and address your concern and are shared only with relevant
                Peniel Serviced Apartments personnel.
              </p>
            </div>

            <Button
              type="submit"
              variant="primary"
              size="lg"
              loading={isSubmitting}
              disabled={categoriesLoading || categories.length === 0}
              className="w-full"
            >
              {isSubmitting ? "Submitting complaint..." : "Submit Complaint"}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
