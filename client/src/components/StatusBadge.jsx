const STYLES = {
  SUBMITTED: "bg-amber-100 text-amber-900 border-amber-200",
  IN_PROGRESS: "bg-blue-100 text-blue-900 border-blue-200",
  RESOLVED: "bg-emerald-100 text-emerald-900 border-emerald-200",
  CLOSED: "bg-slate-200 text-slate-800 border-slate-300",
};

const LABELS = {
  SUBMITTED: "Submitted",
  IN_PROGRESS: "In Progress",
  RESOLVED: "Resolved",
  CLOSED: "Closed",
};

export function StatusBadge({ status }) {
  const style = STYLES[status] || "bg-slate-100 text-slate-800 border-slate-200";
  const label = LABELS[status] || status;
  return (
    <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${style}`}>
      {label}
    </span>
  );
}
