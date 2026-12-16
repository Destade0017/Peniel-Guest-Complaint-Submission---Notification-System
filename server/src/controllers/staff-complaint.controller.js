import {
  acknowledgeComplaintEscalation,
  addComplaintProgressUpdate,
  anonymiseComplaintPii,
  approveComplaintResolution,
  assignComplaintToDepartment,
  dismissAwaitingGuestCommunication,
  escalateComplaint,
  getStaffComplaintById,
  listStaffComplaints,
  queueGuestCommunication,
  reassignComplaintToDepartment,
  regenerateComplaintTrackingToken,
  rejectSubmittedComplaint,
  requestManagementAttention,
  returnComplaintResolution,
  revokeComplaintTrackingToken,
  startComplaintWork,
  submitComplaintResolution,
  updateComplaintStatus,
} from "../services/staff-complaint.service.js";

export async function listComplaints(req, res) {
  const { items, pagination } = await listStaffComplaints(req.user, req.query);
  res.status(200).json({ data: items, pagination });
}

export async function getComplaintDetail(req, res) {
  const data = await getStaffComplaintById(req.user, req.params.id);
  res.status(200).json({ data });
}

export async function changeStatus(req, res) {
  const data = await updateComplaintStatus(req.user, req.params.id, req.body, {
    requestId: req.id,
  });
  res.status(200).json({ data });
}

export async function createProgressUpdate(req, res) {
  const data = await addComplaintProgressUpdate(req.user, req.params.id, req.body, {
    requestId: req.id,
  });
  res.status(201).json({ data });
}

export async function revokeTrackingToken(req, res) {
  const data = await revokeComplaintTrackingToken(req.user, req.params.id, {
    requestId: req.id,
  });
  res.status(200).json({ data });
}

export async function regenerateTrackingToken(req, res) {
  const data = await regenerateComplaintTrackingToken(req.user, req.params.id, {
    requestId: req.id,
  });
  res.status(200).json({ data });
}

export async function assignComplaint(req, res) {
  const data = await assignComplaintToDepartment(req.user, req.params.id, req.body, {
    requestId: req.id,
  });
  res.status(200).json({ data });
}

export async function reassignComplaint(req, res) {
  const data = await reassignComplaintToDepartment(req.user, req.params.id, req.body, {
    requestId: req.id,
  });
  res.status(200).json({ data });
}

export async function rejectComplaint(req, res) {
  const data = await rejectSubmittedComplaint(req.user, req.params.id, req.body, {
    requestId: req.id,
  });
  res.status(200).json({ data });
}

export async function startWork(req, res) {
  const data = await startComplaintWork(req.user, req.params.id, {
    requestId: req.id,
  });
  res.status(200).json({ data });
}

export async function submitResolution(req, res) {
  const data = await submitComplaintResolution(req.user, req.params.id, req.body, {
    requestId: req.id,
  });
  res.status(201).json({ data });
}

export async function approveResolution(req, res) {
  const data = await approveComplaintResolution(req.user, req.params.id, req.body, {
    requestId: req.id,
  });
  res.status(200).json({ data });
}

export async function returnResolution(req, res) {
  const data = await returnComplaintResolution(req.user, req.params.id, req.body, {
    requestId: req.id,
  });
  res.status(200).json({ data });
}

export async function createGuestCommunication(req, res) {
  const result = await queueGuestCommunication(req.user, req.params.id, req.body, {
    requestId: req.id,
  });
  res.status(result.duplicate ? 200 : 201).json({
    data: result.communication,
    duplicate: result.duplicate,
  });
}

export async function dismissAwaitingCommunication(req, res) {
  const data = await dismissAwaitingGuestCommunication(req.user, req.params.id, {
    requestId: req.id,
  });
  res.status(200).json({ data });
}

export async function escalate(req, res) {
  const data = await escalateComplaint(req.user, req.params.id, req.body, {
    requestId: req.id,
  });
  res.status(200).json({ data });
}

export async function acknowledgeEscalation(req, res) {
  const data = await acknowledgeComplaintEscalation(req.user, req.params.id, {
    requestId: req.id,
  });
  res.status(200).json({ data });
}

export async function requestAttention(req, res) {
  const result = await requestManagementAttention(req.user, req.params.id, req.body, {
    requestId: req.id,
  });
  res.status(result.duplicate ? 200 : 201).json({
    data: result.complaint,
    notificationId: result.notificationId,
    duplicate: result.duplicate,
  });
}

export async function anonymiseComplaint(req, res) {
  const data = await anonymiseComplaintPii(req.user, req.params.id, {
    requestId: req.id,
  });
  res.status(200).json({ data });
}
