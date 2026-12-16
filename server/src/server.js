import "dotenv/config";
import { env } from "./config/env.js";
import app from "./app.js";
import prisma from "./db/prisma.js";
import { registerNotificationTrigger } from "./services/complaint.service.js";
import { registerFeedbackNotificationTrigger } from "./services/feedback.service.js";
import {
  startNotificationWorker,
  stopNotificationWorker,
  triggerWorkerCycle,
} from "./workers/notification.worker.js";
import { logger } from "./utils/logger.js";

registerNotificationTrigger(() => triggerWorkerCycle());
registerFeedbackNotificationTrigger(() => triggerWorkerCycle());

const server = app.listen(env.PORT, () => {
  logger.info("server_started", {
    port: env.PORT,
    nodeEnv: env.NODE_ENV,
  });
  startNotificationWorker();
});

async function shutdown(signal) {
  logger.info("server_shutting_down", { signal });
  stopNotificationWorker();
  server.close(async () => {
    try {
      await prisma.$disconnect();
    } finally {
      process.exit(0);
    }
  });
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
