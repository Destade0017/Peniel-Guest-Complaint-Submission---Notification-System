import {
  addComplaintProgressUpdate,
  getStaffComplaintById,
  listStaffComplaints,
  updateComplaintStatus,
} from "../services/staff-complaint.service.js";

export async function listComplaints(req, res) {
  const data = await listStaffComplaints(req.user, req.query);
  res.status(200).json({ data });
}

export async function getComplaintDetail(req, res) {
  const data = await getStaffComplaintById(req.user, req.params.id);
  res.status(200).json({ data });
}

export async function changeStatus(req, res) {
  const data = await updateComplaintStatus(req.user, req.params.id, req.body);
  res.status(200).json({ data });
}

export async function createProgressUpdate(req, res) {
  const data = await addComplaintProgressUpdate(req.user, req.params.id, req.body);
  res.status(201).json({ data });
}
