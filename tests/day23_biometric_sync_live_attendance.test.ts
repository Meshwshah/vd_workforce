import { describe, it, expect, beforeEach } from "vitest";
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import { D1Database } from "@vd/database";
import worker, {
  hashPassword,
  hashToken,
  Env,
} from "../apps/api/src/index";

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
              const row = stmt.get(...values) as Record<string, any> | undefined;
              if (!row) return null;
              if (colName) return row[colName];
              return row;
            },
            async run() {
              const stmt = syncDb.prepare(query);
              const info = stmt.run(...values);
              return {
                meta: {
                  changes: info.changes,
                  last_row_id: Number(info.lastInsertRowid),
                },
                success: true,
              };
            },
            async raw() {
              const stmt = syncDb.prepare(query);
              const rows = stmt.all(...values);
              return rows.map((r: any) => Object.values(r));
            },
          };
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
    async exec(query: string) {
      syncDb.exec(query);
      return { count: 0, duration: 0 };
    },
  } as unknown as D1Database;

  return { syncDb, d1 };
}

describe("Day 23: Biometric Synchronization & Live Operations Attendance Table", () => {
  let syncDb: DatabaseSync;
  let d1: D1Database;
  let env: Env;

  const opsToken = "ops-live-token-secret-uuid";
  const clientAToken = "client-a-live-token-secret-uuid";
  const clientBToken = "client-b-live-token-secret-uuid";

  const clientAId = "00000000-0000-4000-8000-000000000101";
  const clientBId = "00000000-0000-4000-8000-000000000102";
  const siteAId = "00000000-0000-4000-8000-000000000201";
  const siteBId = "00000000-0000-4000-8000-000000000202";
  const shiftId = "00000000-0000-4000-8000-000000000301";
  const emp1Id = "00000000-0000-4000-8000-000000000401";
  const emp2Id = "00000000-0000-4000-8000-000000000402";
  const emp3Id = "00000000-0000-4000-8000-000000000403";

  const deviceSerial = "BIO-SYNC-1100";
  const rawApiKey = "bio-sync-secret-key-99887766";
  const deviceId = "00000000-0000-4000-8000-000000000701";

  beforeEach(async () => {
    const dbSetup = setupTestDb();
    syncDb = dbSetup.syncDb;
    d1 = dbSetup.d1;

    env = {
      DB: d1,
      JWT_SECRET: "test-super-secret-jwt-attendance-key-32b",
      ENVIRONMENT: "test",
    };

    const nowIso = new Date().toISOString();
    const expiresIso = new Date(Date.now() + 86400000).toISOString();
    const today = nowIso.split("T")[0];

    syncDb.exec(`
      INSERT INTO roles (id, name, description) VALUES
        ('role-ops', 'OPS', 'Operations Staff'),
        ('role-client', 'CLIENT', 'Client Representative'),
        ('role-employee', 'EMPLOYEE', 'Workforce Field Employee');
    `);

    syncDb.exec(`
      INSERT INTO client_companies (id, company_name, trade_name, status, punch_policy, created_at, updated_at)
      VALUES
        ('${clientAId}', 'Reliance Infrastructure', 'R-Infra', 'ACTIVE', 'ANY', '${nowIso}', '${nowIso}'),
        ('${clientBId}', 'Adani Ports & SEZ', 'Adani Ports', 'ACTIVE', 'ANY', '${nowIso}', '${nowIso}');
    `);

    syncDb.exec(`
      INSERT INTO sites (id, client_company_id, site_name, site_code, latitude, longitude, geofence_radius_meters, status, created_at, updated_at)
      VALUES
        ('${siteAId}', '${clientAId}', 'Dhirubhai Ambani Park', 'DA-01', 19.1100, 72.8900, 200, 'ACTIVE', '${nowIso}', '${nowIso}'),
        ('${siteBId}', '${clientBId}', 'JNPT Terminal 4', 'JNPT-04', 18.9490, 72.9510, 300, 'ACTIVE', '${nowIso}', '${nowIso}');
    `);

    syncDb.exec(`
      INSERT INTO shifts (id, client_company_id, site_id, shift_name, shift_code, start_time, end_time, grace_time_minutes, break_duration_minutes, status, created_at, updated_at)
      VALUES ('${shiftId}', '${clientAId}', '${siteAId}', 'General Day', 'GEN', '08:00', '17:00', 15, 60, 'ACTIVE', '${nowIso}', '${nowIso}');
    `);

    syncDb.exec(`
      INSERT INTO employees (id, employee_code, full_name, phone, trade, employment_status, created_at, updated_at)
      VALUES
        ('${emp1Id}', 'EMP-2026-101', 'Anil Sharma', '+919811111111', 'WELDER', 'ACTIVE', '${nowIso}', '${nowIso}'),
        ('${emp2Id}', 'EMP-2026-102', 'Bipin Patil', '+919811111112', 'FITTER', 'ACTIVE', '${nowIso}', '${nowIso}'),
        ('${emp3Id}', 'EMP-2026-103', 'Chetan Desai', '+919811111113', 'HELPER', 'ACTIVE', '${nowIso}', '${nowIso}');
    `);

    syncDb.exec(`
      INSERT INTO deployments (id, employee_id, client_company_id, site_id, shift_id, start_date, billing_rate_paise, trade, status, created_at, updated_at)
      VALUES
        ('dep-1', '${emp1Id}', '${clientAId}', '${siteAId}', '${shiftId}', '2026-01-01', 80000, 'WELDER', 'ACTIVE', '${nowIso}', '${nowIso}'),
        ('dep-2', '${emp2Id}', '${clientAId}', '${siteAId}', '${shiftId}', '2026-01-01', 85000, 'FITTER', 'ACTIVE', '${nowIso}', '${nowIso}'),
        ('dep-3', '${emp3Id}', '${clientBId}', '${siteBId}', NULL, '2026-01-01', 60000, 'HELPER', 'ACTIVE', '${nowIso}', '${nowIso}');
    `);

    // Biometric Device
    const apiKeyHash = await hashToken(rawApiKey);
    syncDb.exec(`
      INSERT INTO biometric_devices (id, client_company_id, site_id, device_name, device_serial, device_model, api_key_hash, status, created_at, updated_at)
      VALUES ('${deviceId}', '${clientAId}', '${siteAId}', 'DAP Main Turnstile', '${deviceSerial}', 'ZKTECO_IN01', '${apiKeyHash}', 'ACTIVE', '${nowIso}', '${nowIso}');
    `);

    // Enroll emp1 to biometric user PIN-5001
    syncDb.exec(`
      INSERT INTO biometric_device_workers (id, device_id, employee_id, biometric_user_id, enrolled_at)
      VALUES ('map-1', '${deviceId}', '${emp1Id}', 'PIN-5001', '${nowIso}');
    `);

    // Users
    const opsPasswordHash = await hashPassword("Admin123!");
    syncDb.exec(`
      INSERT INTO users (id, role_id, email, password_hash, status, created_at, updated_at)
      VALUES ('user-ops-live', 'role-ops', 'ops.live@vdworkforce.com', '${opsPasswordHash}', 'ACTIVE', '${nowIso}', '${nowIso}');
    `);
    const opsTokenHash = await hashToken(opsToken);
    syncDb.exec(`
      INSERT INTO user_sessions (id, user_id, token_hash, expires_at, created_at, last_active_at)
      VALUES ('sess-ops-live', 'user-ops-live', '${opsTokenHash}', '${expiresIso}', '${nowIso}', '${nowIso}');
    `);

    // Client A user
    const clientAPasswordHash = await hashPassword("ClientA123!");
    syncDb.exec(`
      INSERT INTO users (id, role_id, client_company_id, email, password_hash, status, created_at, updated_at)
      VALUES ('user-client-a-live', 'role-client', '${clientAId}', 'ops@rinfra.com', '${clientAPasswordHash}', 'ACTIVE', '${nowIso}', '${nowIso}');
    `);
    const clientATokenHash = await hashToken(clientAToken);
    syncDb.exec(`
      INSERT INTO user_sessions (id, user_id, token_hash, expires_at, created_at, last_active_at)
      VALUES ('sess-client-a-live', 'user-client-a-live', '${clientATokenHash}', '${expiresIso}', '${nowIso}', '${nowIso}');
    `);

    // Seed Attendance Records for today: emp1 = PRESENT, emp2 = ABSENT, emp3 = PRESENT
    syncDb.exec(`
      INSERT INTO attendance_records (id, employee_id, deployment_id, client_company_id, site_id, shift_id, attendance_date, status, first_in_time, last_out_time, total_work_minutes, is_late, created_at, updated_at)
      VALUES
        ('att-1', '${emp1Id}', 'dep-1', '${clientAId}', '${siteAId}', '${shiftId}', '${today}', 'PRESENT', '${today}T08:05:00.000Z', '${today}T17:05:00.000Z', 540, 0, '${nowIso}', '${nowIso}'),
        ('att-2', '${emp2Id}', 'dep-2', '${clientAId}', '${siteAId}', '${shiftId}', '${today}', 'ABSENT', NULL, NULL, 0, 0, '${nowIso}', '${nowIso}'),
        ('att-3', '${emp3Id}', 'dep-3', '${clientBId}', '${siteBId}', NULL, '${today}', 'PRESENT', '${today}T09:00:00.000Z', NULL, 0, 1, '${nowIso}', '${nowIso}');
    `);
  });

  describe("1. Biometric Sync Idempotency & Queue Resilience", () => {
    it("Processes new biometric punch, then safely skips duplicate eventId in retry", async () => {
      const punchTime = new Date().toISOString();
      const payload = {
        deviceSerial,
        apiKey: rawApiKey,
        punches: [
          {
            eventId: "EVT-SEQ-901",
            biometricUserId: "PIN-5001",
            punchType: "IN" as const,
            timestamp: punchTime,
          },
        ],
      };

      // 1. Initial push
      const firstPush = await worker.fetch(
        new Request("http://localhost/api/v1/biometric/ingest", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        }),
        env,
      );

      expect(firstPush.status).toBe(200);
      const firstBody = (await firstPush.json()) as any;
      expect(firstBody.data.processed).toBe(1);
      expect(firstBody.data.duplicates).toBe(0);

      // 2. Retry / Duplicate push with identical eventId
      const secondPush = await worker.fetch(
        new Request("http://localhost/api/v1/biometric/ingest", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        }),
        env,
      );

      expect(secondPush.status).toBe(200);
      const secondBody = (await secondPush.json()) as any;
      expect(secondBody.data.processed).toBe(0);
      expect(secondBody.data.duplicates).toBe(1);
      expect(secondBody.data.details[0].status).toBe("SKIPPED_DUPLICATE");
    });

    it("Gracefully handles and logs error for unknown biometric user ID", async () => {
      const pushRes = await worker.fetch(
        new Request("http://localhost/api/v1/biometric/ingest", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            deviceSerial,
            apiKey: rawApiKey,
            punches: [
              {
                eventId: "EVT-UNKNOWN-99",
                biometricUserId: "PIN-UNKNOWN-USER",
                punchType: "IN",
                timestamp: new Date().toISOString(),
              },
            ],
          }),
        }),
        env,
      );

      expect(pushRes.status).toBe(200);
      const body = (await pushRes.json()) as any;
      expect(body.data.errors).toBe(1);
      expect(body.data.details[0].status).toBe("FAILED_UNKNOWN_WORKER");

      // Verify sync log entry
      const syncLog = syncDb.prepare("SELECT * FROM biometric_sync_logs WHERE event_id = ?").get("EVT-UNKNOWN-99") as any;
      expect(syncLog.sync_status).toBe("FAILED");
      expect(syncLog.error_message).toContain("Unknown biometric user ID");
    });
  });

  describe("2. Live Operations Attendance Table & Metrics", () => {
    it("Returns live attendance metrics (Present, Absent, Late, Attendance %)", async () => {
      const res = await worker.fetch(
        new Request("http://localhost/api/v1/attendance/summary", {
          headers: { Authorization: `Bearer ${opsToken}` },
        }),
        env,
      );

      expect(res.status).toBe(200);
      const body = (await res.json()) as any;
      expect(body.success).toBe(true);
      expect(body.data.totalDeployedToday).toBe(3); // 3 active deployments
      expect(body.data.presentCount).toBe(2);
      expect(body.data.absentCount).toBe(1);
      expect(body.data.lateCount).toBe(1); // emp3 isLate = 1
      expect(body.data.attendancePercentage).toBe(67); // Math.round(2 / 3 * 100) = 67%
    });

    it("Enforces tenant isolation on summary metrics: Client A sees only their workers", async () => {
      const res = await worker.fetch(
        new Request("http://localhost/api/v1/attendance/summary", {
          headers: { Authorization: `Bearer ${clientAToken}` },
        }),
        env,
      );

      expect(res.status).toBe(200);
      const body = (await res.json()) as any;
      expect(body.data.totalDeployedToday).toBe(2); // 2 deployments for Client A
      expect(body.data.presentCount).toBe(1); // emp1
      expect(body.data.absentCount).toBe(1); // emp2
      expect(body.data.lateCount).toBe(0); // emp3 belongs to Client B
      expect(body.data.attendancePercentage).toBe(50);
    });

    it("Queries paginated live attendance records with joins for employee, client, site, and shift", async () => {
      const res = await worker.fetch(
        new Request("http://localhost/api/v1/attendance?page=1&limit=10", {
          headers: { Authorization: `Bearer ${opsToken}` },
        }),
        env,
      );

      expect(res.status).toBe(200);
      const body = (await res.json()) as any;
      expect(body.success).toBe(true);
      expect(body.data.total).toBe(3);
      expect(body.data.attendanceRecords.length).toBe(3);

      const record1 = body.data.attendanceRecords.find((r: any) => r.employeeId === emp1Id);
      expect(record1).toBeDefined();
      expect(record1.employeeName).toBe("Anil Sharma");
      expect(record1.employeeTrade).toBe("WELDER");
      expect(record1.clientCompanyName).toBe("Reliance Infrastructure");
      expect(record1.siteName).toBe("Dhirubhai Ambani Park");
      expect(record1.shiftName).toBe("General Day");
      expect(record1.status).toBe("PRESENT");
    });

    it("Filters attendance records by status and isLate flag", async () => {
      // Filter status = ABSENT
      const absentRes = await worker.fetch(
        new Request("http://localhost/api/v1/attendance?status=ABSENT", {
          headers: { Authorization: `Bearer ${opsToken}` },
        }),
        env,
      );
      const absentBody = (await absentRes.json()) as any;
      expect(absentBody.data.attendanceRecords.length).toBe(1);
      expect(absentBody.data.attendanceRecords[0].employeeName).toBe("Bipin Patil");

      // Filter isLate = true
      const lateRes = await worker.fetch(
        new Request("http://localhost/api/v1/attendance?isLate=true", {
          headers: { Authorization: `Bearer ${opsToken}` },
        }),
        env,
      );
      const lateBody = (await lateRes.json()) as any;
      expect(lateBody.data.attendanceRecords.length).toBe(1);
      expect(lateBody.data.attendanceRecords[0].employeeName).toBe("Chetan Desai");
    });
  });
});
