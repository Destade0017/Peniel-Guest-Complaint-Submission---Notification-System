import { Badge } from "./ui/index.js";

export const COMPLAINT_STATUS_CONFIG = Object.freeze({
  SUBMITTED: { label: "Submitted", tone: "pending" },
  ASSIGNED: { label: "Assigned", tone: "info" },
  IN_PROGRESS: { label: "In Progress", tone: "info" },
  RESOLUTION_SUBMITTED: { label: "Resolution Submitted", tone: "warning" },
  RESOLVED: { label: "Resolved", tone: "success" },
  CLOSED: { label: "Closed", tone: "success" },
  REJECTED: { label: "Rejected", tone: "error" },
});

export function StatusBadge({ status, className = "" }) {
  const config = COMPLAINT_STATUS_CONFIG[status] || {
    label: status || "Unknown",
    tone: "neutral",
  };

  return (
    <Badge tone={config.tone} className={className}>
      {config.label}
    </Badge>
  );
}
