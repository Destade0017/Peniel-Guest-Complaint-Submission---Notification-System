import { getPublicCategories } from "../config/complaint-routing.js";
import { submitComplaint } from "../services/complaint.service.js";

export const listCategories = (req, res) => {
  const categories = getPublicCategories();
  res.status(200).json({ data: categories });
};

export const createComplaint = async (req, res) => {
  const result = await submitComplaint(req.body, { requestId: req.id });
  res.status(201).json({
    message: "Your complaint has been received.",
    data: {
      reference: result.reference,
      trackingToken: result.trackingToken,
      trackingUrl: result.trackingUrl,
    },
  });
};
