import rateLimit from "express-rate-limit";

export const complaintRateLimitter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    standardHeaders: true,
    legacyHeaders: false,
    message: "Too many submissions, Please wait a moment and try again."
})