import {
  addStaffFeedbackNote,
  getStaffFeedbackById,
  listStaffFeedback,
} from "../services/staff-feedback.service.js";

export async function listFeedback(req, res) {
  const data = await listStaffFeedback(req.user, req.query);
  res.status(200).json({ data });
}

export async function getFeedbackDetail(req, res) {
  const data = await getStaffFeedbackById(req.user, req.params.id);
  res.status(200).json({ data });
}

export async function createFeedbackNote(req, res) {
  const data = await addStaffFeedbackNote(req.user, req.params.id, req.body, {
    requestId: req.id,
  });
  res.status(201).json({ data });
}
