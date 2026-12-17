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
    <Card>
      <CardHeader className="border-b border-[var(--border-hairline)] pb-5">
        <CardTitle>Report an Issue</CardTitle>
        <CardDescription>
          All fields are required so our team can locate your apartment and address your concern
          promptly.
        </CardDescription>
      </CardHeader>

      <CardContent className="pt-6">
        <form onSubmit={handleSubmit} noValidate className="space-y-7">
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

          <fieldset className="space-y-4">
            <legend className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--text-muted)]">
              Your Stay Details
            </legend>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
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
              hint="Used to send your confirmation reference and tracking link."
              placeholder="e.g. jane@example.com"
            />
          </fieldset>

          <hr className="border-[var(--border-hairline)]" />

          <fieldset className="space-y-4">
            <legend className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--text-muted)]">
              About Your Concern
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

            <div className="space-y-1">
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
            </div>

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

          <p className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)]/75 px-4 py-3 text-xs leading-relaxed text-[var(--text-secondary)]">
            Privacy notice: The contact details and complaint description you submit are used
            solely to investigate and address your concern and are shared only with relevant
            Peniel Serviced Apartments personnel.
          </p>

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
        </form>
      </CardContent>
    </Card>
  );
}
