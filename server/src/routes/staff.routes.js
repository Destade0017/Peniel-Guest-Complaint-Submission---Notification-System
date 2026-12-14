import { Router } from "express";
import {
  changeStatus,
  createProgressUpdate,
  getComplaintDetail,
  listComplaints,
} from "../controllers/staff-complaint.controller.js";
import { requireAuth, requireRole } from "../middlewares/auth.js";

const router = Router();

router.use(requireAuth);
router.use(requireRole("DEPARTMENT", "MANAGEMENT"));

router.get("/complaints", listComplaints);
router.get("/complaints/:id", getComplaintDetail);
router.patch("/complaints/:id/status", changeStatus);
router.post("/complaints/:id/updates", createProgressUpdate);

export default router;
