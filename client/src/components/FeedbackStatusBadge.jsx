import { FEEDBACK_STATUS_LABELS } from "../utils/feedbackConfig.js";

const STYLES = Object.freeze({
  NEW: "bg-amber-100 text-amber-900 border-amber-200",
  REVIEWED: "bg-sky-100 text-sky-900 border-sky-200",
  ACTION_REQUIRED: "bg-orange-100 text-orange-900 border-orange-200",
  COMPLETED: "bg-emerald-100 text-emerald-900 border-emerald-200",
  ARCHIVED: "bg-slate-200 text-slate-800 border-slate-300",
});

export function FeedbackStatusBadge({ status }) {
  const style = STYLES[status] || "bg-slate-100 text-slate-800 border-slate-200";
  const label = FEEDBACK_STATUS_LABELS[status] || status || "Unknown";

  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${style}`}
    >
      {label}
    </span>
  );
}
