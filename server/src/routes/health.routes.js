import { Router } from "express";
import { checkDatabaseConnection } from "../db/prisma.js";
import { logger } from "../utils/logger.js";

const router = Router();

async function healthHandler(req, res) {
  try {
    await checkDatabaseConnection();
    return res.status(200).json({
      status: "ok",
      database: "connected",
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    logger.error("health_check_failed", {
      requestId: req.id,
      errorCode: error?.code || error?.name || "DB_UNAVAILABLE",
    });
    return res.status(503).json({
      status: "degraded",
      database: "disconnected",
      timestamp: new Date().toISOString(),
    });
  }
}

router.get("/health", healthHandler);
router.get("/api/v1/health", healthHandler);

export default router;
