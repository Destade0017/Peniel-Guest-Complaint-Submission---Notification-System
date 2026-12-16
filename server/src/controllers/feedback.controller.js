import { submitFeedback } from "../services/feedback.service.js";

export const createFeedback = async (req, res) => {
  const result = await submitFeedback(req.body, { requestId: req.id });
  res.status(201).json({
    message: "Thank you for your feedback. Your submission has been received.",
    data: {
      reference: result.reference,
      status: result.status,
      createdAt: result.createdAt,
    },
  });
};
