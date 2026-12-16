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
import { createGracefulShutdown } from "./utils/graceful-shutdown.js";

registerNotificationTrigger(() => triggerWorkerCycle());
registerFeedbackNotificationTrigger(() => triggerWorkerCycle());

const server = app.listen(env.PORT, () => {
  logger.info("server_started", {
    port: env.PORT,
    nodeEnv: env.NODE_ENV,
  });
  startNotificationWorker();
});

const shutdown = createGracefulShutdown({
  httpServer: server,
  stopWorker: stopNotificationWorker,
  disconnectDb: () => prisma.$disconnect(),
});

process.on("SIGINT", () => {
  void shutdown("SIGINT");
});
process.on("SIGTERM", () => {
  void shutdown("SIGTERM");
});
