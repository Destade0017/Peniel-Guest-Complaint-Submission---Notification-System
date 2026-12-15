import { useState } from "react";
import { submitGuestComplaint, ApiError } from "../api/complaints.js";
import { validateComplaintForm } from "../utils/validateComplaint.js";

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

function FieldError({ id, message }) {
  if (!message) return null;
  return (
    <p id={id} role="alert" className="mt-1.5 flex items-center gap-1 text-xs font-medium text-red-700">
      <span aria-hidden="true">!</span>
      <span>{message}</span>
    </p>
  );
}

export function ComplaintForm({ categories, categoriesLoading, categoriesError, onRetryCategories, onSuccess }) {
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

  const inputBase =
    "mt-1.5 block w-full rounded-xl border bg-white px-3.5 py-2.5 text-sm text-slate-900 shadow-xs transition placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-offset-1";

  function inputClass(field) {
    return fieldErrors[field]
      ? `${inputBase} border-red-400 focus:border-red-500 focus:ring-red-500`
      : `${inputBase} border-slate-300 focus:border-slate-900 focus:ring-slate-900`;
  }

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8"
    >
      <div className="mb-6">
        <h2 className="text-lg font-semibold text-slate-900">Report an Issue</h2>
        <p className="mt-1 text-sm text-slate-600">
          All fields are required so our team can locate your apartment and resolve the
          issue promptly.
        </p>
      </div>

      {formError && (
        <div
          role="alert"
          className="mb-6 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800"
        >
          {formError}
        </div>
      )}

      {categoriesError && (
        <div
          role="alert"
          className="mb-6 flex flex-col gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 sm:flex-row sm:items-center sm:justify-between"
        >
          <span>{categoriesError}</span>
          <button
            type="button"
            onClick={onRetryCategories}
            className="self-start rounded-lg border border-amber-300 bg-white px-3 py-1 text-xs font-semibold text-amber-900 hover:bg-amber-100 focus:outline-none focus:ring-2 focus:ring-amber-600 sm:self-auto"
          >
            Retry
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
        <div>
          <label htmlFor="guestName" className="block text-sm font-medium text-slate-800">
            Full Name <span className="text-red-600" aria-hidden="true">*</span>
          </label>
          <input
            id="guestName"
            name="guestName"
            type="text"
            autoComplete="name"
            required
            maxLength={100}
            value={values.guestName}
            onChange={handleChange}
            disabled={isSubmitting}
            aria-invalid={Boolean(fieldErrors.guestName)}
            aria-describedby={fieldErrors.guestName ? "guestName-error" : undefined}
            placeholder="e.g. Jane Doe"
            className={inputClass("guestName")}
          />
          <FieldError id="guestName-error" message={fieldErrors.guestName} />
        </div>

        <div>
          <label htmlFor="roomNumber" className="block text-sm font-medium text-slate-800">
            Apartment / Room Number <span className="text-red-600" aria-hidden="true">*</span>
          </label>
          <input
            id="roomNumber"
            name="roomNumber"
            type="text"
            required
            maxLength={30}
            value={values.roomNumber}
            onChange={handleChange}
            disabled={isSubmitting}
            aria-invalid={Boolean(fieldErrors.roomNumber)}
            aria-describedby={fieldErrors.roomNumber ? "roomNumber-error" : undefined}
            placeholder="e.g. A-12"
            className={inputClass("roomNumber")}
          />
          <FieldError id="roomNumber-error" message={fieldErrors.roomNumber} />
        </div>

        <div>
          <label htmlFor="phone" className="block text-sm font-medium text-slate-800">
            Phone Number <span className="text-red-600" aria-hidden="true">*</span>
          </label>
          <input
            id="phone"
            name="phone"
            type="tel"
            autoComplete="tel"
            required
            maxLength={20}
            value={values.phone}
            onChange={handleChange}
            disabled={isSubmitting}
            aria-invalid={Boolean(fieldErrors.phone)}
            aria-describedby={fieldErrors.phone ? "phone-error" : undefined}
            placeholder="e.g. +234 801 234 5678"
            className={inputClass("phone")}
          />
          <FieldError id="phone-error" message={fieldErrors.phone} />
        </div>

        <div>
          <label htmlFor="email" className="block text-sm font-medium text-slate-800">
            Email Address <span className="text-red-600" aria-hidden="true">*</span>
          </label>
          <input
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            required
            maxLength={254}
            value={values.email}
            onChange={handleChange}
            disabled={isSubmitting}
            aria-invalid={Boolean(fieldErrors.email)}
            aria-describedby={fieldErrors.email ? "email-error" : undefined}
            placeholder="e.g. jane@example.com"
            className={inputClass("email")}
          />
          <FieldError id="email-error" message={fieldErrors.email} />
        </div>
      </div>

      <div className="mt-5">
        <label htmlFor="block" className="block text-sm font-medium text-slate-800">
          Block <span className="text-red-600" aria-hidden="true">*</span>
        </label>
        <select
          id="block"
          name="block"
          required
          value={values.block}
          onChange={handleChange}
          disabled={isSubmitting}
          aria-invalid={Boolean(fieldErrors.block)}
          aria-describedby={fieldErrors.block ? "block-error" : undefined}
          className={inputClass("block")}
        >
          <option value="">Select a block</option>
          {BLOCK_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <FieldError id="block-error" message={fieldErrors.block} />
      </div>

      <div className="mt-5">
        <label htmlFor="category" className="block text-sm font-medium text-slate-800">
          Complaint Category <span className="text-red-600" aria-hidden="true">*</span>
        </label>
        <select
          id="category"
          name="category"
          required
          value={values.category}
          onChange={handleChange}
          disabled={isSubmitting || categoriesLoading || categories.length === 0}
          aria-invalid={Boolean(fieldErrors.category)}
          aria-describedby={fieldErrors.category ? "category-error" : undefined}
          className={inputClass("category")}
        >
          <option value="">
            {categoriesLoading ? "Loading categories..." : "Select a category"}
          </option>
          {categories.map((cat) => (
            <option key={cat.key} value={cat.key}>
              {cat.label}
            </option>
          ))}
        </select>
        <FieldError id="category-error" message={fieldErrors.category} />
      </div>

      <div className="mt-5">
        <label htmlFor="subject" className="block text-sm font-medium text-slate-800">
          Subject <span className="text-red-600" aria-hidden="true">*</span>
        </label>
        <input
          id="subject"
          name="subject"
          type="text"
          required
          maxLength={150}
          value={values.subject}
          onChange={handleChange}
          disabled={isSubmitting}
          aria-invalid={Boolean(fieldErrors.subject)}
          aria-describedby={fieldErrors.subject ? "subject-error" : undefined}
          placeholder="Brief summary of the issue"
          className={inputClass("subject")}
        />
        <FieldError id="subject-error" message={fieldErrors.subject} />
      </div>

      <div className="mt-5">
        <div className="flex items-baseline justify-between">
          <label htmlFor="description" className="block text-sm font-medium text-slate-800">
            Complaint Description <span className="text-red-600" aria-hidden="true">*</span>
          </label>
          <span className="text-xs text-slate-500">{values.description.length} / 3000</span>
        </div>
        <textarea
          id="description"
          name="description"
          rows={5}
          required
          maxLength={3000}
          value={values.description}
          onChange={handleChange}
          disabled={isSubmitting}
          aria-invalid={Boolean(fieldErrors.description)}
          aria-describedby={fieldErrors.description ? "description-error" : undefined}
          placeholder="Please provide clear details so our team can investigate."
          className={inputClass("description")}
        />
        <FieldError id="description-error" message={fieldErrors.description} />
      </div>

      <p className="mt-5 rounded-xl bg-stone-50 px-3.5 py-2.5 text-xs leading-relaxed text-slate-600">
        Privacy notice: The contact details and complaint description you submit are used
        solely to investigate and address your concern and are shared only with relevant
        Peniel Serviced Apartments personnel.
      </p>

      <div className="mt-6">
        <button
          type="submit"
          disabled={isSubmitting || categoriesLoading || categories.length === 0}
          className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-5 py-3 text-sm font-semibold text-white shadow-xs transition hover:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-slate-900 focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isSubmitting ? (
            <>
              <span
                className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white"
                aria-hidden="true"
              />
              <span>Submitting complaint...</span>
            </>
          ) : (
            "Submit Complaint"
          )}
        </button>
      </div>
    </form>
  );
}
