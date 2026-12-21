import { Router } from "express";
import {
  acknowledgeEscalation,
  anonymiseComplaint,
  approveResolution,
  assignComplaint,
  changeStatus,
  createGuestCommunication,
  createProgressUpdate,
  dismissAwaitingCommunication,
  escalate,
  getComplaintDetail,
  listComplaints,
  reassignComplaint,
  regenerateTrackingToken,
  rejectComplaint,
  requestAttention,
  returnResolution,
  revokeTrackingToken,
  startWork,
  submitResolution,
} from "../controllers/staff-complaint.controller.js";
import {
  archiveFeedback,
  changeFeedbackStatus,
  createFeedbackNote,
  getFeedbackDetail,
  listFeedback,
  reopenFeedback,
} from "../controllers/staff-feedback.controller.js";
import {
  activateAccount,
  createAccount,
  deactivateAccount,
  getAccountDetail,
  listAccounts,
  resetAccountPassword,
  updateAccount,
} from "../controllers/staff-account.controller.js";
import {
  getNotificationDetail,
  getNotificationStats,
  listNotifications,
  retryNotification,
} from "../controllers/staff-notification.controller.js";
import {
  getComplaintMessages,
  postComplaintMessage,
} from "../controllers/complaint-message.controller.js";
import { requireAuth, requirePasswordChanged, requireRole } from "../middlewares/auth.js";
import {
  complaintMessagePollRateLimiter,
  complaintMessageRateLimiter,
  guestCommunicationRateLimiter,
} from "../middlewares/rateLimitter.js";

export function createStaffRouter({
  guestCommunicationLimiter = guestCommunicationRateLimiter,
  messageCreateLimiter = complaintMessageRateLimiter,
  messagePollLimiter = complaintMessagePollRateLimiter,
} = {}) {
  const router = Router();

router.use(requireAuth);
router.use(requirePasswordChanged);

router.get(
  "/complaints",
  requireRole("DEPARTMENT", "FRONT_DESK", "MANAGEMENT"),
  listComplaints
);
router.get(
  "/complaints/:id",
  requireRole("DEPARTMENT", "FRONT_DESK", "MANAGEMENT"),
  getComplaintDetail
);
router.patch("/complaints/:id/status", requireRole("MANAGEMENT"), changeStatus);
router.post(
  "/complaints/:id/updates",
  requireRole("DEPARTMENT", "FRONT_DESK", "MANAGEMENT"),
  createProgressUpdate
);
router.get(
  "/complaints/:id/messages",
  requireRole("DEPARTMENT", "FRONT_DESK", "MANAGEMENT"),
  messagePollLimiter,
  getComplaintMessages
);
router.post(
  "/complaints/:id/messages",
  requireRole("DEPARTMENT", "FRONT_DESK", "MANAGEMENT"),
  messageCreateLimiter,
  postComplaintMessage
);

router.post("/complaints/:id/assign", requireRole("MANAGEMENT"), assignComplaint);
router.post("/complaints/:id/reassign", requireRole("MANAGEMENT"), reassignComplaint);
router.post("/complaints/:id/reject", requireRole("MANAGEMENT"), rejectComplaint);

router.post("/complaints/:id/start-work", requireRole("DEPARTMENT"), startWork);
router.post("/complaints/:id/resolutions", requireRole("DEPARTMENT"), submitResolution);
router.post("/complaints/:id/resolutions/approve", requireRole("MANAGEMENT"), approveResolution);
router.post("/complaints/:id/resolutions/return", requireRole("MANAGEMENT"), returnResolution);

router.post(
  "/complaints/:id/tracking-token/revoke",
  requireRole("MANAGEMENT", "FRONT_DESK"),
  revokeTrackingToken
);
router.post(
  "/complaints/:id/tracking-token/regenerate",
  requireRole("MANAGEMENT", "FRONT_DESK"),
  regenerateTrackingToken
);
router.post(
  "/complaints/:id/guest-communications",
  requireRole("MANAGEMENT", "FRONT_DESK"),
  guestCommunicationLimiter,
  createGuestCommunication
);
router.post(
  "/complaints/:id/dismiss-awaiting-communication",
  requireRole("MANAGEMENT", "FRONT_DESK"),
  dismissAwaitingCommunication
);
router.post("/complaints/:id/escalate", requireRole("MANAGEMENT"), escalate);
router.post(
  "/complaints/:id/escalation/acknowledge",
  requireRole("MANAGEMENT"),
  acknowledgeEscalation
);
router.post(
  "/complaints/:id/request-management-attention",
  requireRole("FRONT_DESK"),
  requestAttention
);
router.post("/complaints/:id/anonymise", requireRole("MANAGEMENT"), anonymiseComplaint);

router.get(
  "/feedback",
  requireRole("DEPARTMENT", "FRONT_DESK", "MANAGEMENT"),
  listFeedback
);
router.get(
  "/feedback/:id",
  requireRole("DEPARTMENT", "FRONT_DESK", "MANAGEMENT"),
  getFeedbackDetail
);
router.post(
  "/feedback/:id/notes",
  requireRole("DEPARTMENT", "FRONT_DESK", "MANAGEMENT"),
  createFeedbackNote
);
router.patch(
  "/feedback/:id/status",
  requireRole("MANAGEMENT", "FRONT_DESK"),
  changeFeedbackStatus
);
router.post(
  "/feedback/:id/archive",
  requireRole("MANAGEMENT", "FRONT_DESK"),
  archiveFeedback
);
router.post("/feedback/:id/reopen", requireRole("MANAGEMENT"), reopenFeedback);

router.get("/accounts", requireRole("MANAGEMENT"), listAccounts);
router.get("/accounts/:id", requireRole("MANAGEMENT"), getAccountDetail);
router.post("/accounts", requireRole("MANAGEMENT"), createAccount);
router.patch("/accounts/:id", requireRole("MANAGEMENT"), updateAccount);
router.post("/accounts/:id/deactivate", requireRole("MANAGEMENT"), deactivateAccount);
router.post("/accounts/:id/activate", requireRole("MANAGEMENT"), activateAccount);
router.post("/accounts/:id/reset-password", requireRole("MANAGEMENT"), resetAccountPassword);

router.get("/notifications/stats", requireRole("MANAGEMENT"), getNotificationStats);
router.get("/notifications", requireRole("MANAGEMENT"), listNotifications);
router.get("/notifications/:id", requireRole("MANAGEMENT"), getNotificationDetail);
router.post("/notifications/:id/retry", requireRole("MANAGEMENT"), retryNotification);

  return router;
}

const router = createStaffRouter();
export default router;
