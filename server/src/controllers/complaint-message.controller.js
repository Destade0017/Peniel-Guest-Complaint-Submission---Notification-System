import {
  createComplaintMessage,
  listComplaintMessages,
} from "../services/complaint-message.service.js";

export async function getComplaintMessages(req, res) {
  const result = await listComplaintMessages(req.user, req.params.id, req.query);
  res.setHeader("Cache-Control", "no-store");
  res.status(200).json(result);
}

export async function postComplaintMessage(req, res) {
  const result = await createComplaintMessage(req.user, req.params.id, req.body, {
    requestId: req.id,
  });
  res.status(result.duplicate ? 200 : 201).json({
    data: result.message,
    duplicate: result.duplicate,
  });
}
