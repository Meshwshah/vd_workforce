import { describe, it, expect, beforeAll } from "vitest";
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import { D1Database } from "@vd/database";
import worker, { Env } from "../apps/api/src/index";
import { hashToken } from "../apps/api/src/utils/crypto";
import { NotificationService } from "../apps/api/src/services/notification.service";

function setupHardeningDb(): { syncDb: DatabaseSync; d1: D1Database } {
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
              const rows = stmt.all(...values);
              return rows.map((r: any) => Object.values(r));
            },
          };
        },
        async all() {
          const stmt = syncDb.prepare(query);
          const results = stmt.all();
          return { results, success: true };
        },
        async first(colName?: string) {
          const stmt = syncDb.prepare(query);
          const row = stmt.get() as any;
          if (!row) return null;
          if (colName) return row[colName];
          return row;
        },
        async run() {
          const stmt = syncDb.prepare(query);
          const info = stmt.run();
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
          const rows = stmt.all();
          return rows.map((r: any) => Object.values(r));
        },
      };
    },
    async batch(statements: any[]) {
      const results = [];
      for (const s of statements) {
        results.push(await s.run());
      }
      return results;
    },
    async exec(sql: string) {
      syncDb.exec(sql);
      return { count: 1, duration: 0 };
    },
    async dump() {
      return new ArrayBuffer(0);
    },
  };

  return { syncDb, d1 };
}

describe("Day 58: Integration Hardening & Operational Readiness", () => {
  let syncDb: DatabaseSync;
  let d1: D1Database;
  let testEnv: Env;

  const TOKEN_OPS = "ops-hardening-secret-token";
  const TOKEN_EMP = "emp-hardening-secret-token";

  const CLIENT_ID = "00000000-0000-4000-8000-000000000001";
  const SITE_ID = "00000000-0000-4000-8000-000000000002";
  const SHIFT_ID = "00000000-0000-4000-8000-000000000003";
  const EMP_ID = "00000000-0000-4000-8000-000000000004";
  const DEPLOY_ID = "00000000-0000-4000-8000-000000000005";

  beforeAll(async () => {
    const setup = setupHardeningDb();
    syncDb = setup.syncDb;
    d1 = setup.d1;

    testEnv = {
      ENVIRONMENT: "test",
      API_VERSION: "v1",
      DB: d1,
      SESSION_TTL_HOURS: "24",
      MAX_LOGIN_ATTEMPTS: "5",
      LOCKOUT_MINUTES: "15",
      CORS_ALLOWED_ORIGINS: "*",
    };

    const expiresAt = new Date(Date.now() + 86400000).toISOString();

    // 1. Roles
    syncDb.prepare("INSERT INTO roles (id, name, description) VALUES (?, ?, ?)").run("role_ops", "OPS", "Operations Super Admin");
    syncDb.prepare("INSERT INTO roles (id, name, description) VALUES (?, ?, ?)").run("role_emp", "EMPLOYEE", "Field Employee");

    // 2. Client & Site & Shift
    syncDb.prepare("INSERT INTO client_companies (id, company_name, trade_name, status, punch_policy, billing_rate_paise) VALUES (?, ?, ?, ?, ?, ?)").run(CLIENT_ID, "Hardening Corp", "HC", "ACTIVE", "GPS", 85000);
    syncDb.prepare("INSERT INTO sites (id, client_company_id, site_name, site_code, latitude, longitude, geofence_radius_meters, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?)").run(SITE_ID, CLIENT_ID, "Hardening Central Site", "HCS-01", 19.0760, 72.8777, 100, "ACTIVE");
    syncDb.prepare("INSERT INTO shifts (id, client_company_id, site_id, shift_name, shift_code, start_time, end_time, grace_time_minutes, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)").run(SHIFT_ID, CLIENT_ID, SITE_ID, "General Shift", "GEN-01", "09:00", "17:00", 15, "ACTIVE");

    // 3. Employee
    syncDb.prepare("INSERT INTO employees (id, employee_code, full_name, phone, trade, employment_status) VALUES (?, ?, ?, ?, ?, ?)").run(EMP_ID, "VDWF-HARD-001", "Ajay Sharma", "9800000010", "TECHNICIAN", "ACTIVE");

    // 4. Users & Sessions
    const opsHash = await hashToken(TOKEN_OPS);
    syncDb.prepare("INSERT INTO users (id, role_id, email, phone, status) VALUES (?, ?, ?, ?, ?)").run("usr-ops", "role_ops", "ops@hardening.com", "9800000001", "ACTIVE");
    syncDb.prepare("INSERT INTO user_sessions (id, user_id, token_hash, expires_at) VALUES (?, ?, ?, ?)").run("sess-ops", "usr-ops", opsHash, expiresAt);

    const empHash = await hashToken(TOKEN_EMP);
    syncDb.prepare("INSERT INTO users (id, role_id, email, phone, status, employee_id) VALUES (?, ?, ?, ?, ?, ?)").run("usr-emp", "role_emp", "emp@hardening.com", "9800000010", "ACTIVE", EMP_ID);
    syncDb.prepare("INSERT INTO user_sessions (id, user_id, token_hash, expires_at) VALUES (?, ?, ?, ?)").run("sess-emp", "usr-emp", empHash, expiresAt);

    // 5. Deployment
    syncDb.prepare("INSERT INTO deployments (id, employee_id, client_company_id, site_id, shift_id, start_date, billing_rate_paise, trade, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)").run(DEPLOY_ID, EMP_ID, CLIENT_ID, SITE_ID, SHIFT_ID, "2026-10-01", 85000, "TECHNICIAN", "ACTIVE");
  }, 60000);

  describe("A. Attendance & Offline Sync Integration", () => {
    it("synchronizes an offline punch batch with chronological FIFO ordering and idempotency", async () => {
      const syncReq = new Request("http://localhost/api/v1/attendance/sync-offline", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${TOKEN_EMP}`,
        },
        body: JSON.stringify({
          punches: [
            // Out-of-order in payload: OUT punch listed before IN punch
            {
              siteId: SITE_ID,
              punchType: "OUT",
              punchMethod: "GPS",
              latitude: 19.0760,
              longitude: 72.8777,
              clientTimestamp: "2026-10-10T17:00:00.000Z",
              idempotencyKey: "offline-sync-key-out-01",
            },
            {
              siteId: SITE_ID,
              punchType: "IN",
              punchMethod: "GPS",
              latitude: 19.0760,
              longitude: 72.8777,
              clientTimestamp: "2026-10-10T09:00:00.000Z",
              idempotencyKey: "offline-sync-key-in-01",
            },
          ],
        }),
      });

      const res = await worker.fetch(syncReq, testEnv);
      expect(res.status).toBe(200);

      const body = (await res.json()) as any;
      expect(body.success).toBe(true);
      expect(body.data.total).toBe(2);
      expect(body.data.syncedCount).toBe(2);
      expect(body.data.results.every((r: any) => r.status === "SYNCED")).toBe(true);

      // Verify attendance record has firstInTime = 09:00 and lastOutTime = 17:00 with 480 minutes
      const attRecord = syncDb.prepare(
        "SELECT * FROM attendance_records WHERE employee_id = ? AND attendance_date = '2026-10-10'",
      ).get(EMP_ID) as any;
      expect(attRecord).toBeDefined();
      expect(attRecord.first_in_time).toBe("2026-10-10T09:00:00.000Z");
      expect(attRecord.last_out_time).toBe("2026-10-10T17:00:00.000Z");
      expect(attRecord.total_work_minutes).toBe(480);
    });

    it("safely handles replay of already-synced offline batch without creating duplicate records", async () => {
      const replayReq = new Request("http://localhost/api/v1/attendance/sync-offline", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${TOKEN_EMP}`,
        },
        body: JSON.stringify({
          punches: [
            {
              siteId: SITE_ID,
              punchType: "IN",
              punchMethod: "GPS",
              latitude: 19.0760,
              longitude: 72.8777,
              clientTimestamp: "2026-10-10T09:00:00.000Z",
              idempotencyKey: "offline-sync-key-in-01", // Replay
            },
          ],
        }),
      });

      const res = await worker.fetch(replayReq, testEnv);
      expect(res.status).toBe(200);

      const body = (await res.json()) as any;
      expect(body.data.syncedCount).toBe(1);

      // Verify no duplicate punch row created
      const count = syncDb.prepare(
        "SELECT COUNT(*) as cnt FROM attendance_punches WHERE idempotency_key = 'offline-sync-key-in-01'",
      ).get() as any;
      expect(count.cnt).toBe(1);
    });
  });

  describe("B. Notification Engine & Gateway Readiness", () => {
    it("dispatches notification and creates observable delivery record in notification_logs", async () => {
      const sendReq = new Request("http://localhost/api/v1/notifications/send", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${TOKEN_OPS}`,
        },
        body: JSON.stringify({
          recipient: "+919800000010",
          channel: "SMS",
          templateId: "OTP_LOGIN",
          payload: { otp: "458921" },
        }),
      });

      const res = await worker.fetch(sendReq, testEnv);
      expect(res.status).toBe(201);

      const body = (await res.json()) as any;
      expect(body.success).toBe(true);
      expect(body.data.status).toBe("DELIVERED");
      expect(body.data.id).toBeDefined();

      // Verify log row in notification_logs table
      const logRow = syncDb.prepare(
        "SELECT * FROM notification_logs WHERE id = ?",
      ).get(body.data.id) as any;
      expect(logRow).toBeDefined();
      expect(logRow.channel).toBe("SMS");
      expect(logRow.status).toBe("DELIVERED");
      expect(logRow.rendered_message).toContain("458921");
    });

    it("enforces deduplication window: deduplicates identical notification within 60 seconds", async () => {
      const payload = {
        recipient: "+919800000010",
        channel: "SMS",
        templateId: "OTP_LOGIN",
        payload: { otp: "458921" },
      };

      const dupReq = new Request("http://localhost/api/v1/notifications/send", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${TOKEN_OPS}`,
        },
        body: JSON.stringify(payload),
      });

      const res = await worker.fetch(dupReq, testEnv);
      expect(res.status).toBe(201);

      const body = (await res.json()) as any;
      expect(body.success).toBe(true);

      // Verify only 1 row exists for this recipient in the deduplication window
      const count = syncDb.prepare(
        "SELECT count(*) as c FROM notification_logs WHERE recipient = ?",
      ).get("+919800000010") as any;
      expect(count.c).toBe(1);
    });

    it("observably logs delivery failures when external gateway fails without crashing", async () => {
      const failReq = new Request("http://localhost/api/v1/notifications/send", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${TOKEN_OPS}`,
        },
        body: JSON.stringify({
          recipient: "+91999999fail",
          channel: "SMS",
          templateId: "OTP_LOGIN",
          payload: { otp: "111222" },
        }),
      });

      const res = await worker.fetch(failReq, testEnv);
      expect(res.status).toBe(201);

      const body = (await res.json()) as any;
      expect(body.data.status).toBe("FAILED");
      expect(body.data.errorMessage).toContain("Simulated gateway failure");

      const dbRow = syncDb.prepare(
        "SELECT * FROM notification_logs WHERE id = ?",
      ).get(body.data.id) as any;
      expect(dbRow.status).toBe("FAILED");
      expect(dbRow.error_message).toContain("Simulated gateway failure");
    });
  });

  describe("C. Operational Health Checks & Edge Cache Security", () => {
    it("reports healthy operational diagnostics via GET /health with database connectivity status", async () => {
      const healthReq = new Request("http://localhost/health", { method: "GET" });
      const healthRes = await worker.fetch(healthReq, testEnv);
      expect(healthRes.status).toBe(200);

      const body = (await healthRes.json()) as any;
      expect(body.data.status).toBe("healthy");
      expect(body.data.services.database).toBe("connected");
      expect(body.data.services.worker).toBe("online");

      // Verify public Cache-Control on health checks
      expect(healthRes.headers.get("Cache-Control")).toContain("public");
    });

    it("strictly returns private no-store Cache-Control for authenticated workforce endpoints", async () => {
      const req = new Request("http://localhost/api/v1/deployments", {
        method: "GET",
        headers: {
          Authorization: `Bearer ${TOKEN_OPS}`,
        },
      });

      const res = await worker.fetch(req, testEnv);
      expect(res.status).toBe(200);

      const cacheControl = res.headers.get("Cache-Control");
      expect(cacheControl).toContain("no-store");
      expect(cacheControl).toContain("no-cache");
      expect(cacheControl).toContain("must-revalidate");
    });
  });
});
