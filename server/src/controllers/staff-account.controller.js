import {
  activateStaffAccount,
  createStaffAccount,
  deactivateStaffAccount,
  getStaffAccountById,
  listStaffAccounts,
  resetStaffAccountPassword,
  updateStaffAccount,
} from "../services/staff-account.service.js";

export async function listAccounts(req, res) {
  const data = await listStaffAccounts(req.user, req.query);
  res.status(200).json({ data });
}

export async function getAccountDetail(req, res) {
  const data = await getStaffAccountById(req.user, req.params.id);
  res.status(200).json({ data });
}

export async function createAccount(req, res) {
  const data = await createStaffAccount(req.user, req.body, {
    requestId: req.id,
  });
  res.status(201).json({ data });
}

export async function updateAccount(req, res) {
  const data = await updateStaffAccount(req.user, req.params.id, req.body, {
    requestId: req.id,
  });
  res.status(200).json({ data });
}

export async function deactivateAccount(req, res) {
  const data = await deactivateStaffAccount(req.user, req.params.id, {
    requestId: req.id,
  });
  res.status(200).json({ data });
}

export async function activateAccount(req, res) {
  const data = await activateStaffAccount(req.user, req.params.id, {
    requestId: req.id,
  });
  res.status(200).json({ data });
}

export async function resetAccountPassword(req, res) {
  const data = await resetStaffAccountPassword(req.user, req.params.id, req.body, {
    requestId: req.id,
  });
  res.status(200).json({ data });
}
