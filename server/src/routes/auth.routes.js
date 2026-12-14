import { Router } from "express";
import { changePassword, login, me } from "../controllers/auth.controller.js";
import { requireAuth } from "../middlewares/auth.js";
import { createComplaintRateLimiter } from "../middlewares/rateLimitter.js";

const router = Router();

const authRateLimiter = createComplaintRateLimiter({
  windowMs: 15 * 60 * 1000,
  limit: 20,
});

router.post("/login", authRateLimiter, login);
router.get("/me", requireAuth, me);
router.post("/change-password", requireAuth, changePassword);

export default router;
