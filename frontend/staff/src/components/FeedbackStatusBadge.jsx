import { FEEDBACK_STATUS_LABELS } from "../utils/feedbackConfig.js";
import { Badge } from "@shared/components/ui/index.js";

const STATUS_TONES = Object.freeze({
  NEW: "amber",
  REVIEWED: "info",
  ACTION_REQUIRED: "warning",
  COMPLETED: "sage",
  ARCHIVED: "neutral",
});

export function FeedbackStatusBadge({ status }) {
  const tone = STATUS_TONES[status] || "neutral";
  const label = FEEDBACK_STATUS_LABELS[status] || status || "Unknown";

  return <Badge tone={tone}>{label}</Badge>;
}
