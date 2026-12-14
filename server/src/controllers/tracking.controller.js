import { trackByReferenceAndEmail, trackByToken } from "../services/tracking.service.js";

export async function getByToken(req, res) {
  const data = await trackByToken(req.params.token);
  res.status(200).json({ data });
}

export async function lookupManual(req, res) {
  const data = await trackByReferenceAndEmail(req.body);
  res.status(200).json({ data });
}
