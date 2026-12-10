import { Router } from "express";
import { listCategories, createComplaint } from "../controllers/complaintController.js";
import { complaintRateLimitter } from "../middlewares/rateLimitter.js";

const router = Router();

router.get("/categories", listCategories);
router.post("/", complaintRateLimitter, createComplaint);

export default router;