import { Router } from "express";
import { createFeedback } from "../controllers/feedback.controller.js";
import { createComplaintRateLimiter } from "../middlewares/rateLimitter.js";

const router = Router();

// Dedicated public submission rate limiter scoped strictly to feedback submissions
const feedbackRateLimiter = createComplaintRateLimiter();

router.post("/", feedbackRateLimiter, createFeedback);

export default router;
