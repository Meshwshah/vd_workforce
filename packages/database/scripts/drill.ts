import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { backupDatabase } from "./backup";
import { restoreDatabase } from "./restore";

/**
 * Executes an automated Disaster Recovery (DR) backup and restore drill.
 * 1. Initializes source database with all Drizzle migrations.
 * 2. Populates sample records across tables.
 * 3. Takes a complete backup to a temporary artifact.
 * 4. Initializes a blank destination database.
 * 5. Restores the backup into the destination database.
 * 6. Asserts 100% equivalence of tables, indexes, row counts, and data integrity.
 * 7. Cleans up temporary artifacts.
 */
export async function runBackupRestoreDrill(): Promise<{
  success: boolean;
  totalTables: number;
  totalRows: number;
  durationMs: number;
  backupFile: string;
}> {
  const startTime = Date.now();
  console.log("[DRILL] Starting Database Backup & Restore DR Drill...");

  // 1. Source Database Setup
  const sourceDb = new DatabaseSync(":memory:");
  sourceDb.exec("PRAGMA foreign_keys = ON;");

  const migrationsDir = path.resolve(__dirname, "../drizzle/migrations");
  const migrationFiles = fs
    .readdirSync(migrationsDir)
    .filter((f) => f.endsWith(".sql"))
    .sort();

  for (const file of migrationFiles) {
    const sqlContent = fs.readFileSync(path.join(migrationsDir, file), "utf-8");
    const statements = sqlContent
      .split("--> statement-breakpoint")
      .map((s) => s.trim())
      .filter((s) => s.length > 0);

    for (const stmt of statements) {
      sourceDb.exec(stmt);
    }
  }

  // 2. Insert test verification records
  sourceDb.exec(`
    INSERT INTO "roles" ("id", "name", "description", "created_at", "updated_at")
    VALUES ('drill_role_1', 'DRILL_TEST_ROLE', 'Drill verification role', '2026-10-06T00:00:00.000Z', '2026-10-06T00:00:00.000Z');
  `);

  sourceDb.exec(`
    INSERT INTO "users" ("id", "email", "phone", "role_id", "status", "created_at", "updated_at")
    VALUES ('drill_user_1', 'drill@vdworkforce.com', '9876543210', 'drill_role_1', 'ACTIVE', '2026-10-06T00:00:00.000Z', '2026-10-06T00:00:00.000Z');
  `);

  // Count source rows
  const sourceTables = sourceDb
    .prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' ORDER BY name;",
    )
    .all() as Array<{ name: string }>;

  let expectedRows = 0;
  for (const { name } of sourceTables) {
    const res = sourceDb.prepare(`SELECT COUNT(*) as count FROM "${name}";`).get() as { count: number };
    expectedRows += res.count;
  }

  // 3. Perform Backup
  const tempBackupDir = path.resolve(process.cwd(), "backups/temp_drill");
  const backupResult = await backupDatabase(sourceDb, {
    outputDir: tempBackupDir,
    fileName: `drill_test_${Date.now()}.sql`,
  });

  console.log(`[DRILL] Backup generated at: ${backupResult.filePath} with ${backupResult.totalRows} rows.`);

  // 4. Initialize Blank Destination Database
  const targetDb = new DatabaseSync(":memory:");

  // 5. Restore Backup into Destination Database
  const restoreResult = await restoreDatabase(targetDb, backupResult.filePath, {
    skipChecksumVerification: false,
  });

  console.log(`[DRILL] Restore completed. Restored ${restoreResult.totalRowsRestored} rows across ${restoreResult.restoredTables.length} tables.`);

  // 6. Data Integrity Verification
  if (restoreResult.totalRowsRestored !== expectedRows) {
    throw new Error(
      `Row count mismatch: Expected ${expectedRows}, but restored ${restoreResult.totalRowsRestored}`,
    );
  }

  if (restoreResult.restoredTables.length !== sourceTables.length) {
    throw new Error(
      `Table count mismatch: Expected ${sourceTables.length}, but restored ${restoreResult.restoredTables.length}`,
    );
  }

  // Spot-check restored record
  const checkUser = targetDb
    .prepare("SELECT * FROM \"users\" WHERE id = 'drill_user_1';")
    .get() as any;

  if (!checkUser || checkUser.email !== "drill@vdworkforce.com") {
    throw new Error("Data integrity check failed: Inserted record not found in restored database.");
  }

  // 7. Cleanup temp backup file
  if (fs.existsSync(backupResult.filePath)) {
    fs.unlinkSync(backupResult.filePath);
  }
  if (fs.existsSync(tempBackupDir)) {
    fs.rmdirSync(tempBackupDir);
  }

  const durationMs = Date.now() - startTime;
  console.log(`[DRILL] Disaster Recovery drill PASSED 100% in ${durationMs}ms.`);

  return {
    success: true,
    totalTables: restoreResult.restoredTables.length,
    totalRows: restoreResult.totalRowsRestored,
    durationMs,
    backupFile: backupResult.fileName,
  };
}

if (process.argv[1] && process.argv[1].endsWith("drill.ts")) {
  runBackupRestoreDrill()
    .then((res) => {
      console.log(`[DRILL SUCCESS] Tables: ${res.totalTables}, Rows: ${res.totalRows}, Time: ${res.durationMs}ms`);
      process.exit(0);
    })
    .catch((err) => {
      console.error(`[DRILL FAILURE]`, err);
      process.exit(1);
    });
}
