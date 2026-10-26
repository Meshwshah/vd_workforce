import { describe, it, expect, beforeEach } from "vitest";
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import { D1Database } from "@vd/database";
import worker, { Env } from "../apps/api/src/index";
import { generateSessionToken, hashToken } from "../apps/api/src/utils/crypto";

function setupTestDb(): { syncDb: DatabaseSync; d1: D1Database } {
  const syncDb = new DatabaseSync(":memory:");
  syncDb.exec("PRAGMA foreign_keys = ON;");

  const migrationsDir = path.resolve(
    __dirname,
    "../packages/database/drizzle/migrations",
  );
  const migrationFiles = fs
    .readdirSync(migrationsDir)
    .filter((file) => file.endsWith(".sql"))
    .sort();

  for (const file of migrationFiles) {
    const sqlContent = fs.readFileSync(path.join(migrationsDir, file), "utf-8");
    const statements = sqlContent
      .split("--> statement-breakpoint")
      .map((s) => s.trim())
      .filter((s) => s.length > 0);

    for (const stmt of statements) {
      syncDb.exec(stmt);
    }
  }

  const d1: D1Database = {
    prepare(query: string) {
      return {
        bind(...values: any[]) {
          return {
            async all() {
              const stmt = syncDb.prepare(query);
              const results = stmt.all(...values);
              return { results, success: true };
            },
            async first(colName?: string) {
              const stmt = syncDb.prepare(query);
              const row = stmt.get(...values) as any;
              if (!row) return null;
              if (colName) return row[colName];
              return row;
            },
            async run() {
              const stmt = syncDb.prepare(query);
              const info = stmt.run(...values);
              return {
                success: true,
                meta: {
                  changes: info.changes,
                  last_row_id: Number(info.lastInsertRowid),
                },
              };
            },
            async raw() {
              const stmt = syncDb.prepare(query);
              (stmt as any).setReturnArrays(true);
              return stmt.all(...values);
            },
          };
        },
      };
    },
    async batch(statements: any[]) {
      const results = [];
      for (const statement of statements) {
        results.push(await statement.run());
      }
      return results;
    },
    async exec(query: string) {
      syncDb.exec(query);
      return { count: 1, duration: 0 };
    },
  } as unknown as D1Database;

  return { syncDb, d1 };
}

describe("Day 44: Mobile Offline Punch Storage & Background SQLite Sync", () => {
  let syncDb: DatabaseSync;
  let d1: D1Database;
  let env: Env;

  const clientCompanyId = "11111111-1111-4111-8111-111111111111";
  const siteId = "22222222-2222-4222-8222-222222222222";
  const shiftId = "33333333-3333-4333-8333-333333333333";
  const employeeId = "44444444-4444-4444-8444-444444444444";
  const userId = "55555555-5555-4555-8555-555555555555";
  const deploymentId = "66666666-6666-4666-8666-666666666666";

  const siteLat = 19.0657;
  const siteLng = 72.8683;
  const geofenceRadius = 200;

  let employeeToken: string;

  beforeEach(async () => {
    const setup = setupTestDb();
    syncDb = setup.syncDb;
    d1 = setup.d1;

    env = {
      DB: d1,
      APP_URL: "https://workforce.vd.local",
      JWT_SECRET: "test-jwt-secret-very-secure-32chars-min!",
      ENVIRONMENT: "test",
      API_VERSION: "v1",
      SESSION_TTL_HOURS: "24",
      MAX_LOGIN_ATTEMPTS: "5",
      LOCKOUT_MINUTES: "15",
      CORS_ALLOWED_ORIGINS: "*",
    } as unknown as Env;

    syncDb.exec(`
      INSERT INTO roles (id, name, description) VALUES
      ('role-emp-id', 'EMPLOYEE', 'Field deployed employee');

      INSERT INTO client_companies (id, company_name, status, punch_policy)
      VALUES ('${clientCompanyId}', 'L&T Construction', 'ACTIVE', 'GPS');

      INSERT INTO sites (
        id, client_company_id, site_name, site_code, latitude, longitude,
        geofence_radius_meters, punch_policy, status
      ) VALUES (
        '${siteId}', '${clientCompanyId}', 'Metro Line 3 - Pier 42', 'SITE-ML3-42',
        ${siteLat}, ${siteLng}, ${geofenceRadius}, 'GPS', 'ACTIVE'
      );

      INSERT INTO shifts (
        id, client_company_id, site_id, shift_name, shift_code,
        start_time, end_time, grace_time_minutes, break_duration_minutes, status
      ) VALUES (
        '${shiftId}', '${clientCompanyId}', '${siteId}', 'General Day Shift', 'GEN-01',
        '08:00', '17:00', 15, 60, 'ACTIVE'
      );

      INSERT INTO employees (
        id, employee_code, full_name, phone, trade, employment_status
      ) VALUES (
        '${employeeId}', 'EMP-D44-01', 'Arjun Verma', '+919876543220', 'WELDER', 'ACTIVE'
      );

      INSERT INTO users (id, role_id, employee_id, phone, status)
      VALUES ('${userId}', 'role-emp-id', '${employeeId}', '+919876543220', 'ACTIVE');

      INSERT INTO deployments (
        id, employee_id, client_company_id, site_id, shift_id, trade,
        billing_rate_paise, start_date, status
      ) VALUES (
        '${deploymentId}', '${employeeId}', '${clientCompanyId}', '${siteId}', '${shiftId}',
        'WELDER', 2500000, '2026-01-01', 'ACTIVE'
      );
    `);

    employeeToken = generateSessionToken();
    const tokenHash = await hashToken(employeeToken);
    const expiresAt = new Date(Date.now() + 86400000).toISOString();
    syncDb.exec(`
      INSERT INTO user_sessions (id, user_id, token_hash, expires_at)
      VALUES ('${crypto.randomUUID()}', '${userId}', '${tokenHash}', '${expiresAt}');
    `);
  });

  describe("1. Idempotency & Replay Protection", () => {
    it("1.1 Submitting identical idempotencyKey twice returns same punch without duplicate insertion", async () => {
      const idempotencyKey = "offline-punch-key-123456789";

      // First punch submission
      const res1 = await worker.fetch(
        new Request("https://workforce.vd.local/api/v1/attendance/punch", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${employeeToken}`,
          },
          body: JSON.stringify({
            siteId,
            punchType: "IN",
            punchMethod: "GPS",
            latitude: siteLat,
            longitude: siteLng,
            idempotencyKey,
          }),
        }),
        env,
      );

      expect(res1.status).toBe(201);
      const json1 = (await res1.json()) as any;
      expect(json1.success).toBe(true);
      const firstPunchId = json1.data.punch.id;

      // Second punch submission with identical idempotencyKey (network retry simulation)
      const res2 = await worker.fetch(
        new Request("https://workforce.vd.local/api/v1/attendance/punch", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${employeeToken}`,
          },
          body: JSON.stringify({
            siteId,
            punchType: "IN",
            punchMethod: "GPS",
            latitude: siteLat,
            longitude: siteLng,
            idempotencyKey,
          }),
        }),
        env,
      );

      // Must succeed idempotently with 200/201 and return the EXACT same punch record
      expect([200, 201]).toContain(res2.status);
      const json2 = (await res2.json()) as any;
      expect(json2.success).toBe(true);
      expect(json2.data.punch.id).toBe(firstPunchId);

      // Verify database has exactly 1 punch record
      const punches = syncDb.prepare("SELECT * FROM attendance_punches").all();
      expect(punches.length).toBe(1);
    });
  });

  describe("2. Offline Punch Batch Synchronization (POST /api/v1/attendance/sync-offline)", () => {
    it("2.1 Dispatches and syncs queued offline punches in chronological order", async () => {
      const clientInTime = "2026-10-26T08:00:00.000Z";
      const clientOutTime = "2026-10-26T17:00:00.000Z";

      const offlinePayload = {
        punches: [
          // Queued OUT punch
          {
            siteId,
            punchType: "OUT",
            punchMethod: "GPS",
            latitude: siteLat,
            longitude: siteLng,
            clientTimestamp: clientOutTime,
            idempotencyKey: "offline-punch-out-002",
          },
          // Queued IN punch (simulating unsorted queue)
          {
            siteId,
            punchType: "IN",
            punchMethod: "GPS",
            latitude: siteLat,
            longitude: siteLng,
            clientTimestamp: clientInTime,
            idempotencyKey: "offline-punch-in-001",
          },
        ],
      };

      const res = await worker.fetch(
        new Request("https://workforce.vd.local/api/v1/attendance/sync-offline", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${employeeToken}`,
          },
          body: JSON.stringify(offlinePayload),
        }),
        env,
      );

      expect(res.status).toBe(200);
      const json = (await res.json()) as any;
      expect(json.success).toBe(true);
      expect(json.data.total).toBe(2);
      expect(json.data.syncedCount).toBe(2);

      // Check results list
      const inResult = json.data.results.find((r: any) => r.punchType === "IN");
      const outResult = json.data.results.find((r: any) => r.punchType === "OUT");
      expect(inResult.status).toBe("SYNCED");
      expect(outResult.status).toBe("SYNCED");

      // Verify attendance record has calculated work minutes accurately
      const record = syncDb.prepare("SELECT * FROM attendance_records WHERE employee_id = ?").get(employeeId) as any;
      expect(record).not.toBeNull();
      expect(record.status).toBe("PRESENT");
      expect(record.total_work_minutes).toBe(540); // 9 hours = 540 minutes
    });

    it("2.2 Re-syncing already ingested offline batch succeeds idempotently", async () => {
      const offlinePayload = {
        punches: [
          {
            siteId,
            punchType: "IN",
            punchMethod: "GPS",
            latitude: siteLat,
            longitude: siteLng,
            clientTimestamp: "2026-10-26T08:00:00.000Z",
            idempotencyKey: "offline-resync-test-01",
          },
        ],
      };

      // First sync
      const res1 = await worker.fetch(
        new Request("https://workforce.vd.local/api/v1/attendance/sync-offline", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${employeeToken}`,
          },
          body: JSON.stringify(offlinePayload),
        }),
        env,
      );
      expect(res1.status).toBe(200);

      // Re-sync with same idempotency key
      const res2 = await worker.fetch(
        new Request("https://workforce.vd.local/api/v1/attendance/sync-offline", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${employeeToken}`,
          },
          body: JSON.stringify(offlinePayload),
        }),
        env,
      );
      expect(res2.status).toBe(200);
      const json2 = (await res2.json()) as any;
      expect(json2.data.syncedCount).toBe(1);

      // Verify no duplicate punch rows were created
      const count = syncDb.prepare("SELECT COUNT(*) as c FROM attendance_punches").get() as any;
      expect(count.c).toBe(1);
    });

    it("2.3 CRITICAL INVARIANT: employees table NEVER stores client_company_id", () => {
      const tableInfo = syncDb.prepare("PRAGMA table_info(employees)").all() as Array<{
        name: string;
      }>;
      const columnNames = tableInfo.map((col) => col.name);
      expect(columnNames).not.toContain("client_company_id");
      expect(columnNames).not.toContain("company_id");
    });
  });
});
