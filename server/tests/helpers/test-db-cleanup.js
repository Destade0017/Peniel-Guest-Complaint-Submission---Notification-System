export const APPROVED_TEST_DB_CONFIG = Object.freeze({
  databaseName: "peniel_complaints_test",
  allowedUrlHosts: Object.freeze(["localhost", "127.0.0.1", "::1"]),
  allowedServerAddrs: Object.freeze(["127.0.0.1", "::1"]),
  port: 5435,
});

const ALLOWED_PROTOCOLS = Object.freeze(new Set(["postgresql:", "postgres:"]));
const ALLOWED_URL_HOST_SET = Object.freeze(new Set(APPROVED_TEST_DB_CONFIG.allowedUrlHosts));
const ALLOWED_SERVER_ADDR_SET = Object.freeze(new Set(APPROVED_TEST_DB_CONFIG.allowedServerAddrs));

function normalizeHost(rawHost) {
  return String(rawHost || "")
    .trim()
    .toLowerCase()
    .replace(/^\[(.*)\]$/, "$1");
}

/**
 * Strictly validates a PostgreSQL connection URL against the approved local test DB identity.
 * Never includes credentials or raw URLs in thrown error messages.
 */
export function assertApprovedTestDatabaseUrl(rawUrl, sourceLabel = "DATABASE_URL") {
  if (typeof rawUrl !== "string" || !rawUrl.trim()) {
    throw new Error(`Refusing test cleanup: ${sourceLabel} is missing or empty.`);
  }

  let parsed;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error(`Refusing test cleanup: ${sourceLabel} is not a valid URL.`);
  }

  if (!ALLOWED_PROTOCOLS.has(parsed.protocol)) {
    throw new Error(
      `Refusing test cleanup: ${sourceLabel} uses unapproved protocol (${parsed.protocol || "none"}).`
    );
  }

  const host = normalizeHost(parsed.hostname);
  if (!ALLOWED_URL_HOST_SET.has(host)) {
    throw new Error(
      `Refusing test cleanup: ${sourceLabel} points to unapproved host (${host || "empty"}).`
    );
  }

  const port = parsed.port ? Number(parsed.port) : NaN;
  if (!Number.isInteger(port) || port !== APPROVED_TEST_DB_CONFIG.port) {
    throw new Error(
      `Refusing test cleanup: ${sourceLabel} uses unapproved port (${parsed.port || "default"}). Expected ${APPROVED_TEST_DB_CONFIG.port}.`
    );
  }

  const dbName = parsed.pathname.replace(/^\/+/, "");
  if (dbName !== APPROVED_TEST_DB_CONFIG.databaseName) {
    throw new Error(
      `Refusing test cleanup: ${sourceLabel} targets unapproved database (${dbName || "empty"}). Expected ${APPROVED_TEST_DB_CONFIG.databaseName}.`
    );
  }

  return true;
}

/**
 * Strictly validates live PostgreSQL connection metadata returned by the active database server.
 */
export function assertApprovedConnectionIdentity(identity) {
  if (!identity || typeof identity !== "object") {
    throw new Error("Refusing test cleanup: active PostgreSQL connection metadata is missing.");
  }

  const dbName = typeof identity.db_name === "string" ? identity.db_name.trim() : "";
  if (dbName !== APPROVED_TEST_DB_CONFIG.databaseName) {
    throw new Error(
      `Refusing test cleanup: connected to unapproved database (${dbName || "unknown"}). Expected ${APPROVED_TEST_DB_CONFIG.databaseName}.`
    );
  }

  const serverAddr = normalizeHost(identity.server_addr);
  if (!serverAddr || !ALLOWED_SERVER_ADDR_SET.has(serverAddr)) {
    throw new Error(
      `Refusing test cleanup: connected to unapproved server address (${serverAddr || "unknown"}).`
    );
  }

  const serverPort =
    identity.server_port === null || identity.server_port === undefined
      ? NaN
      : Number(identity.server_port);
  if (!Number.isInteger(serverPort) || serverPort !== APPROVED_TEST_DB_CONFIG.port) {
    throw new Error(
      `Refusing test cleanup: connected to unapproved server port (${identity.server_port ?? "unknown"}). Expected ${APPROVED_TEST_DB_CONFIG.port}.`
    );
  }

  const clientAddr = normalizeHost(identity.client_addr);
  if (!clientAddr || !ALLOWED_SERVER_ADDR_SET.has(clientAddr)) {
    throw new Error(
      `Refusing test cleanup: active connection has unapproved client address (${clientAddr || "unknown"}).`
    );
  }

  return true;
}

/**
 * Strictly test-only transactional cleanup for AuditEvent and operational tables.
 * - Requires NODE_ENV === "test".
 * - Validates DATABASE_URL and any TEST_DATABASE_URL override against the approved local identity.
 * - Verifies live PostgreSQL current_database(), inet_server_addr(), inet_server_port(), and
 *   inet_client_addr() inside the transaction before disabling triggers or deleting rows.
 * - Disables AuditEvent protection triggers, deletes test rows in FK-safe order, and re-enables
 *   triggers within a single atomic transaction. Any error rolls back so triggers stay enabled.
 */
export async function cleanTestDatabase(prisma, { envMap = process.env } = {}) {
  if (envMap.NODE_ENV !== "test") {
    throw new Error("Refusing to run test database cleanup outside NODE_ENV=test.");
  }

  if (envMap.TEST_DATABASE_URL !== undefined && envMap.TEST_DATABASE_URL !== "") {
    assertApprovedTestDatabaseUrl(envMap.TEST_DATABASE_URL, "TEST_DATABASE_URL");
  }
  assertApprovedTestDatabaseUrl(envMap.DATABASE_URL, "DATABASE_URL");

  await prisma.$transaction(async (tx) => {
    const rows = await tx.$queryRaw`
      SELECT
        current_database()::text AS db_name,
        host(inet_server_addr())::text AS server_addr,
        inet_server_port()::int AS server_port,
        host(inet_client_addr())::text AS client_addr
    `;
    const identity = Array.isArray(rows) ? rows[0] : null;
    assertApprovedConnectionIdentity(identity);

    await tx.$executeRawUnsafe(
      `ALTER TABLE "AuditEvent" DISABLE TRIGGER "AuditEvent_prevent_update_delete_trg"`
    );
    await tx.$executeRawUnsafe(
      `ALTER TABLE "AuditEvent" DISABLE TRIGGER "AuditEvent_prevent_truncate_trg"`
    );

    await tx.auditEvent.deleteMany();

    await tx.$executeRawUnsafe(
      `ALTER TABLE "AuditEvent" ENABLE TRIGGER "AuditEvent_prevent_update_delete_trg"`
    );
    await tx.$executeRawUnsafe(
      `ALTER TABLE "AuditEvent" ENABLE TRIGGER "AuditEvent_prevent_truncate_trg"`
    );

    await tx.feedbackActivity.deleteMany();
    await tx.guestCommunication.deleteMany();
    await tx.notification.deleteMany();
    await tx.feedback.deleteMany();

    await tx.$executeRawUnsafe(
      `ALTER TABLE "ComplaintMessage" DISABLE TRIGGER "ComplaintMessage_prevent_update_delete_trg"`
    );
    await tx.$executeRawUnsafe(
      `ALTER TABLE "ComplaintMessage" DISABLE TRIGGER "ComplaintMessage_prevent_truncate_trg"`
    );

    await tx.complaintMessage.deleteMany();

    await tx.$executeRawUnsafe(
      `ALTER TABLE "ComplaintMessage" ENABLE TRIGGER "ComplaintMessage_prevent_update_delete_trg"`
    );
    await tx.$executeRawUnsafe(
      `ALTER TABLE "ComplaintMessage" ENABLE TRIGGER "ComplaintMessage_prevent_truncate_trg"`
    );

    await tx.complaintUpdate.deleteMany();
    await tx.complaintStatusHistory.deleteMany();
    await tx.complaintResolution.deleteMany();
    await tx.complaintAssignment.deleteMany();
    await tx.complaint.deleteMany();
    await tx.staffAccount.deleteMany();
    await tx.department.deleteMany();
  });
}
