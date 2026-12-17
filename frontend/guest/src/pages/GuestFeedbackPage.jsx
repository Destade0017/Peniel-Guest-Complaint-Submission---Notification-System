import { useState } from "react";
import { FeedbackForm } from "../components/FeedbackForm.jsx";
import { FeedbackConfirmationCard } from "../components/FeedbackConfirmationCard.jsx";

export function GuestFeedbackPage() {
  const [submissionResult, setSubmissionResult] = useState(null);

  if (submissionResult) {
    return (
      <FeedbackConfirmationCard
        reference={submissionResult.reference}
        isAnonymous={submissionResult.isAnonymous}
        onSubmitAnother={() => setSubmissionResult(null)}
      />
    );
  }

  return <FeedbackForm onSuccess={(result) => setSubmissionResult(result)} />;
}
