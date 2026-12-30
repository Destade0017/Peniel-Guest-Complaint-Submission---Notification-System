import { Button } from "@shared/components/ui/index.js";
import { FeedbackDetailWorkspace } from "../components/feedback/FeedbackDetailWorkspace.jsx";

export function StaffFeedbackDetailPage({ token, user, feedbackId, onBack, onLogout }) {
  return (
    <div className="space-y-3.5 sm:space-y-4">
      <div>
        <Button variant="ghost" size="sm" onClick={onBack} className="-ml-2 min-h-9">
          &larr; Back to Feedback
        </Button>
      </div>

      <FeedbackDetailWorkspace
        token={token}
        user={user}
        feedbackId={feedbackId}
        onLogout={onLogout}
      />
    </div>
  );
}
