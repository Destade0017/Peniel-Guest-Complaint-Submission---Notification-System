import {
  addStaffFeedbackNote,
  archiveStaffFeedback,
  getStaffFeedbackById,
  listStaffFeedback,
  reopenStaffFeedback,
  updateStaffFeedbackStatus,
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

export async function changeFeedbackStatus(req, res) {
  const data = await updateStaffFeedbackStatus(req.user, req.params.id, req.body, {
    requestId: req.id,
  });
  res.status(200).json({ data });
}

export async function archiveFeedback(req, res) {
  const data = await archiveStaffFeedback(req.user, req.params.id, req.body, {
    requestId: req.id,
  });
  res.status(200).json({ data });
}

export async function reopenFeedback(req, res) {
  const data = await reopenStaffFeedback(req.user, req.params.id, req.body, {
    requestId: req.id,
  });
  res.status(200).json({ data });
}
