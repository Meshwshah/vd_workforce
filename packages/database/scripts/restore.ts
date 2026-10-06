import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { DatabaseSync } from "node:sqlite";

export interface RestoreOptions {
  confirmProductionRestore?: boolean;
  skipChecksumVerification?: boolean;
}

export interface RestoreResult {
  backupFilePath: string;
  restoredTables: string[];
  totalRowsRestored: number;
  checksumVerified: boolean;
  durationMs: number;
}

/**
 * Restores a database instance from an SQL backup file.
 * Includes strict production safety guard: requires explicit confirmation in production environments.
 */
export async function restoreDatabase(
  db: DatabaseSync,
  backupFilePath: string,
  options: RestoreOptions = {},
): Promise<RestoreResult> {
  const startTime = Date.now();

  const isProduction =
    process.env.APP_ENV === "production" ||
    process.env.ENVIRONMENT === "production" ||
    process.env.NODE_ENV === "production";

  // Production Safety Guard
  if (isProduction && !options.confirmProductionRestore && process.env.CONFIRM_PRODUCTION_RESTORE !== "true") {
    throw new Error(
      "FATAL SECURITY GUARD: Attempted database restore in PRODUCTION environment without explicit confirmation. " +
        "Set CONFIRM_PRODUCTION_RESTORE=true or provide confirmProductionRestore: true to execute.",
    );
  }

  if (!fs.existsSync(backupFilePath)) {
    throw new Error(`Backup file not found at path: ${backupFilePath}`);
  }

  const fileContent = fs.readFileSync(backupFilePath, "utf-8");

  // Verify SHA256 Checksum if present
  let checksumVerified = false;
  const checksumMatch = fileContent.match(/-- CHECKSUM_SHA256:\s*([a-f0-9]{64})/i);

  if (checksumMatch && !options.skipChecksumVerification) {
    const expectedChecksum = checksumMatch[1]!;
    // The checksum was computed over the content without the first 2 header lines
    const contentLines = fileContent.split("\n");
    // Find where the SQL content begins (first line after the checksum & total rows header)
    const sqlBody = contentLines.slice(2).join("\n");
    const computedChecksum = crypto
      .createHash("sha256")
      .update(sqlBody)
      .digest("hex");

    if (computedChecksum.toLowerCase() !== expectedChecksum.toLowerCase()) {
      throw new Error(
        `Backup file integrity verification failed: Checksum mismatch (expected ${expectedChecksum}, computed ${computedChecksum})`,
      );
    }
    checksumVerified = true;
  }

  // Execute restore
  db.exec("PRAGMA foreign_keys = OFF;");
  db.exec(fileContent);
  db.exec("PRAGMA foreign_keys = ON;");

  // Inspect restored tables and row counts
  const tables = db
    .prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' ORDER BY name;",
    )
    .all() as Array<{ name: string }>;

  const restoredTables: string[] = [];
  let totalRowsRestored = 0;

  for (const { name } of tables) {
    restoredTables.push(name);
    const countResult = db
      .prepare(`SELECT COUNT(*) as count FROM "${name}";`)
      .get() as { count: number };
    totalRowsRestored += countResult ? countResult.count : 0;
  }

  return {
    backupFilePath,
    restoredTables,
    totalRowsRestored,
    checksumVerified,
    durationMs: Date.now() - startTime,
  };
}

// CLI execution handler
if (process.argv[1] && process.argv[1].endsWith("restore.ts")) {
  const backupFile = process.argv[2] || process.env.BACKUP_FILE;
  if (!backupFile) {
    console.error("[RESTORE ERROR] Please specify a backup file: tsx scripts/restore.ts <path-to-file>");
    process.exit(1);
  }

  const targetDbPath = process.env.DB_PATH || ":memory:";
  console.log(`[RESTORE] Initializing restore from: ${backupFile} into ${targetDbPath}`);
  const db = new DatabaseSync(targetDbPath);

  restoreDatabase(db, backupFile, {
    confirmProductionRestore: process.env.CONFIRM_PRODUCTION_RESTORE === "true",
  })
    .then((result) => {
      console.log(`[RESTORE] Database restored successfully in ${result.durationMs}ms.`);
      console.log(`[RESTORE] Tables restored: ${result.restoredTables.length}`);
      console.log(`[RESTORE] Total rows: ${result.totalRowsRestored}`);
      console.log(`[RESTORE] Checksum verified: ${result.checksumVerified}`);
    })
    .catch((err) => {
      console.error(`[RESTORE ERROR] Restore failed:`, err);
      process.exit(1);
    });
}
