import { Router } from "express";
import {
  changeStatus,
  createProgressUpdate,
  getComplaintDetail,
  listComplaints,
  regenerateTrackingToken,
  revokeTrackingToken,
} from "../controllers/staff-complaint.controller.js";
import { requireAuth, requireRole } from "../middlewares/auth.js";

const router = Router();

router.use(requireAuth);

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
router.patch("/complaints/:id/status", requireRole("DEPARTMENT", "MANAGEMENT"), changeStatus);
router.post("/complaints/:id/updates", requireRole("DEPARTMENT", "MANAGEMENT"), createProgressUpdate);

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

export default router;
