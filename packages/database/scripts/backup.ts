import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { DatabaseSync } from "node:sqlite";

export interface BackupOptions {
  outputDir?: string;
  fileName?: string;
  databasePath?: string;
}

export interface BackupResult {
  filePath: string;
  fileName: string;
  timestamp: string;
  tables: string[];
  totalRows: number;
  sha256: string;
}

/**
 * Escapes SQL string literals safely for SQL dump output.
 */
function escapeSqlValue(value: unknown): string {
  if (value === null || value === undefined) {
    return "NULL";
  }
  if (typeof value === "number") {
    return Number.isFinite(value) ? value.toString() : "NULL";
  }
  if (typeof value === "boolean") {
    return value ? "1" : "0";
  }
  if (typeof value === "bigint") {
    return value.toString();
  }
  if (value instanceof Uint8Array || Buffer.isBuffer(value)) {
    return `X'${Buffer.from(value).toString("hex")}'`;
  }
  const str = String(value);
  return `'${str.replace(/'/g, "''")}'`;
}

/**
 * Creates a complete SQL backup from an active SQLite database instance.
 */
export async function backupDatabase(
  db: DatabaseSync,
  options: BackupOptions = {},
): Promise<BackupResult> {
  const timestamp = new Date().toISOString();
  const safeTimestamp = timestamp.replace(/[:.]/g, "-");
  const fileName = options.fileName || `vd_workforce_backup_${safeTimestamp}.sql`;
  const outputDir = options.outputDir || path.resolve(process.cwd(), "backups");

  if (!fs.existsSync(outputDir)) {
    fs.mkdirSync(outputDir, { recursive: true });
  }

  const filePath = path.join(outputDir, fileName);

  const lines: string[] = [];
  lines.push("-- ========================================================");
  lines.push("-- VD WORKFORCE ENTERPRISE DATABASE BACKUP");
  lines.push(`-- Created At: ${timestamp}`);
  lines.push("-- Engine: SQLite / Cloudflare D1 Compatible");
  lines.push("-- ========================================================");
  lines.push("");
  lines.push("PRAGMA foreign_keys = OFF;");
  lines.push("BEGIN TRANSACTION;");
  lines.push("");

  // Get all user tables (exclude sqlite internal tables)
  const tablesResult = db
    .prepare(
      "SELECT name, sql FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' ORDER BY name;",
    )
    .all() as Array<{ name: string; sql: string }>;

  const tableNames: string[] = [];
  let totalRows = 0;

  for (const { name: tableName, sql: createSql } of tablesResult) {
    tableNames.push(tableName);
    lines.push(`-- Table: ${tableName}`);
    lines.push(`DROP TABLE IF EXISTS "${tableName}";`);
    lines.push(`${createSql};`);

    // Fetch table rows
    const rows = db.prepare(`SELECT * FROM "${tableName}";`).all() as Array<
      Record<string, unknown>
    >;
    totalRows += rows.length;

    if (rows.length > 0) {
      const firstRow = rows[0]!;
      const columns = Object.keys(firstRow);
      const quotedCols = columns.map((c) => `"${c}"`).join(", ");

      for (const row of rows) {
        const values = columns.map((col) => escapeSqlValue(row[col])).join(", ");
        lines.push(`INSERT INTO "${tableName}" (${quotedCols}) VALUES (${values});`);
      }
    }
    lines.push("");
  }

  // Get all user indexes
  const indexResult = db
    .prepare(
      "SELECT name, sql FROM sqlite_master WHERE type = 'index' AND name NOT LIKE 'sqlite_%' AND sql IS NOT NULL ORDER BY name;",
    )
    .all() as Array<{ name: string; sql: string }>;

  if (indexResult.length > 0) {
    lines.push("-- Indexes");
    for (const { sql: createIndexSql } of indexResult) {
      lines.push(`${createIndexSql};`);
    }
    lines.push("");
  }

  lines.push("COMMIT;");
  lines.push("PRAGMA foreign_keys = ON;");
  lines.push("");

  const sqlContent = lines.join("\n");
  const sha256 = crypto.createHash("sha256").update(sqlContent).digest("hex");

  // Prepend checksum header
  const finalContent = `-- CHECKSUM_SHA256: ${sha256}\n-- TOTAL_ROWS: ${totalRows}\n${sqlContent}`;

  fs.writeFileSync(filePath, finalContent, "utf-8");

  return {
    filePath,
    fileName,
    timestamp,
    tables: tableNames,
    totalRows,
    sha256,
  };
}

// CLI execution handler
if (process.argv[1] && process.argv[1].endsWith("backup.ts")) {
  const targetDbPath = process.env.DB_PATH || ":memory:";
  console.log(`[BACKUP] Initializing backup for database: ${targetDbPath}`);
  const db = new DatabaseSync(targetDbPath);
  backupDatabase(db)
    .then((result) => {
      console.log(`[BACKUP] Backup completed successfully.`);
      console.log(`[BACKUP] Destination: ${result.filePath}`);
      console.log(`[BACKUP] Tables: ${result.tables.length} (${result.tables.join(", ")})`);
      console.log(`[BACKUP] Total Rows: ${result.totalRows}`);
      console.log(`[BACKUP] SHA256: ${result.sha256}`);
    })
    .catch((err) => {
      console.error(`[BACKUP ERROR] Failed to create backup:`, err);
      process.exit(1);
    });
}
