import express from "express";
import helmet from "helmet";
import cors from "cors";
import { env } from "./config/env.js";
import { requestIdMiddleware } from "./middlewares/requestId.js";
import { errorHandler, notFoundHandler } from "./middlewares/errorHandler.js";
import healthRouter from "./routes/health.routes.js";
import complaintRouter from "./routes/complaintsRoute.js";
import feedbackRouter from "./routes/feedback.routes.js";
import authRouter from "./routes/auth.routes.js";
import trackingRouter from "./routes/tracking.routes.js";
import staffRouter from "./routes/staff.routes.js";

export function buildAllowedCorsOrigins(config = env) {
  const candidates = [config?.CLIENT_ORIGIN, config?.STAFF_CLIENT_ORIGIN].filter(Boolean);
  const normalized = candidates.map((value) => {
    try {
      return new URL(value).origin;
    } catch {
      return String(value).trim().replace(/\/+$/, "");
    }
  });
  return [...new Set(normalized)];
}

export function createApp({ allowedOrigins = buildAllowedCorsOrigins(env) } = {}) {
  const app = express();

  app.set("trust proxy", 1);

  app.use(helmet());
  app.use(
    cors({
      origin: allowedOrigins,
      methods: ["GET", "POST", "PATCH", "OPTIONS"],
    })
  );
  app.use(express.json({ limit: "16kb" }));
  app.use(requestIdMiddleware);

  app.use(healthRouter);
  app.use("/api/v1/complaints", complaintRouter);
  app.use("/api/v1/feedback", feedbackRouter);
  app.use("/api/v1/auth", authRouter);
  app.use("/api/v1/tracking", trackingRouter);
  app.use("/api/v1/staff", staffRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
};

const app = createApp();
export default app;
