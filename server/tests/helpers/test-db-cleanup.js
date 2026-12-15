const DESIGNATED_TEST_DB = "peniel_complaints_test";

/**
 * Strictly test-only transactional cleanup for AuditEvent and operational tables.
 * - Requires NODE_ENV === "test".
 * - Verifies PostgreSQL current_database() === "peniel_complaints_test" inside the transaction.
 * - Disables AuditEvent protection triggers, deletes test rows, and re-enables triggers
 *   within a single atomic transaction. Any error rolls back the transaction so triggers
 *   remain enabled.
 */
export async function cleanTestDatabase(prisma) {
  if (process.env.NODE_ENV !== "test") {
    throw new Error("Refusing to run test database cleanup outside NODE_ENV=test.");
  }

  await prisma.$transaction(async (tx) => {
    const [row] = await tx.$queryRaw`SELECT current_database()::text AS db_name`;
    if (row?.db_name !== DESIGNATED_TEST_DB) {
      throw new Error(
        `Refusing to disable AuditEvent triggers on non-test database: ${row?.db_name || "unknown"}`
      );
    }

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
    await tx.complaintUpdate.deleteMany();
    await tx.complaintStatusHistory.deleteMany();
    await tx.complaintResolution.deleteMany();
    await tx.complaintAssignment.deleteMany();
    await tx.complaint.deleteMany();
    await tx.staffAccount.deleteMany();
    await tx.department.deleteMany();
  });
}
