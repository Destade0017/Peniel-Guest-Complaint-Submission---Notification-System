import { logger } from "./logger.js";

/**
 * Create an idempotent graceful shutdown coordinator that:
 * 1. Stops accepting new HTTP connections.
 * 2. Awaits any in-flight notification worker cycle before disconnecting Prisma.
 * 3. Always attempts Prisma disconnection even if worker shutdown fails.
 */
export function createGracefulShutdown({
  httpServer,
  stopWorker,
  disconnectDb,
  exit = (code) => process.exit(code),
} = {}) {
  let activeShutdown = null;

  return function shutdown(signal) {
    if (activeShutdown) {
      return activeShutdown;
    }

    activeShutdown = (async () => {
      logger.info("server_shutting_down", { signal });

      if (httpServer && typeof httpServer.close === "function") {
        await new Promise((resolve) => {
          httpServer.close(() => resolve());
        });
      }

      if (typeof stopWorker === "function") {
        try {
          await stopWorker();
        } catch (error) {
          logger.error("worker_shutdown_error", {
            errorCode: error?.code || error?.name || "WORKER_SHUTDOWN_ERROR",
          });
        }
      }

      if (typeof disconnectDb === "function") {
        try {
          await disconnectDb();
        } catch (error) {
          logger.error("db_disconnect_error", {
            errorCode: error?.code || error?.name || "DB_DISCONNECT_ERROR",
          });
        }
      }

      exit(0);
    })();

    return activeShutdown;
  };
}
