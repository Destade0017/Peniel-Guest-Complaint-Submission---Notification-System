import { Router } from "express";
import { getByToken, lookupManual } from "../controllers/tracking.controller.js";
import { createComplaintRateLimiter } from "../middlewares/rateLimitter.js";

const router = Router();

const trackingRateLimiter = createComplaintRateLimiter({
  windowMs: 15 * 60 * 1000,
  limit: 30,
});

router.get("/token/:token", trackingRateLimiter, getByToken);
router.post("/lookup", trackingRateLimiter, lookupManual);

export default router;
