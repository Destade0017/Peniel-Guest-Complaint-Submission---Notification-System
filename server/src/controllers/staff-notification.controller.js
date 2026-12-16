import {
  getStaffNotificationById,
  getStaffNotificationStats,
  listStaffNotifications,
  retryStaffNotification,
} from "../services/staff-notification.service.js";

export async function getNotificationStats(req, res) {
  const data = await getStaffNotificationStats(req.user);
  res.status(200).json({ data });
}

export async function listNotifications(req, res) {
  const data = await listStaffNotifications(req.user, req.query);
  res.status(200).json({ data });
}

export async function getNotificationDetail(req, res) {
  const data = await getStaffNotificationById(req.user, req.params.id);
  res.status(200).json({ data });
}

export async function retryNotification(req, res) {
  const data = await retryStaffNotification(req.user, req.params.id, {
    requestId: req.id,
  });
  res.status(200).json({ data });
}
