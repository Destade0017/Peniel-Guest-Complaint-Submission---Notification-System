import { changeStaffPassword, loginStaff } from "../services/auth.service.js";

export async function login(req, res) {
  const result = await loginStaff(req.body, { requestId: req.id });
  res.status(200).json({ data: result });
}

export async function me(req, res) {
  res.status(200).json({ data: req.user });
}

export async function changePassword(req, res) {
  const result = await changeStaffPassword(req.user.id, req.body, {
    requestId: req.id,
  });
  res.status(200).json(result);
}
