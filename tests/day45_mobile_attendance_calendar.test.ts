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

describe("Day 45: Mobile Attendance Calendar & Punch History", () => {
  let syncDb: DatabaseSync;
  let d1: D1Database;
  let env: Env;

  const clientCompanyId = "11111111-1111-4111-8111-111111111111";
  const siteId = "22222222-2222-4222-8222-222222222222";
  const shiftId = "33333333-3333-4333-8333-333333333333";
  const employeeId = "44444444-4444-4444-8444-444444444444";
  const userId = "55555555-5555-4555-8555-555555555555";
  const otherEmployeeId = "77777777-7777-4777-8777-777777777777";

  let employeeToken: string;
  let otherEmployeeToken: string;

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
      ('role-emp-id', 'EMPLOYEE', 'Field deployed employee'),
      ('role-client-id', 'CLIENT', 'Client corporate user');

      INSERT INTO client_companies (id, company_name, status, punch_policy)
      VALUES ('${clientCompanyId}', 'L&T Construction', 'ACTIVE', 'GPS');

      INSERT INTO sites (
        id, client_company_id, site_name, site_code, latitude, longitude,
        geofence_radius_meters, punch_policy, status
      ) VALUES (
        '${siteId}', '${clientCompanyId}', 'Metro Line 3 - Pier 42', 'SITE-ML3-42',
        19.0657, 72.8683, 200, 'GPS', 'ACTIVE'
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
        '${employeeId}', 'EMP-D45-01', 'Sunil Gavaskar', '+919876543230', 'CARPENTER', 'ACTIVE'
      ),
      (
        '${otherEmployeeId}', 'EMP-D45-02', 'Kapil Dev', '+919876543231', 'PLUMBER', 'ACTIVE'
      );

      INSERT INTO users (id, role_id, employee_id, phone, status)
      VALUES
      ('${userId}', 'role-emp-id', '${employeeId}', '+919876543230', 'ACTIVE'),
      ('usr-other-emp', 'role-emp-id', '${otherEmployeeId}', '+919876543231', 'ACTIVE');
    `);

    employeeToken = generateSessionToken();
    const tokenHash = await hashToken(employeeToken);
    const expiresAt = new Date(Date.now() + 86400000).toISOString();
    syncDb.exec(`
      INSERT INTO user_sessions (id, user_id, token_hash, expires_at)
      VALUES ('${crypto.randomUUID()}', '${userId}', '${tokenHash}', '${expiresAt}');
    `);

    otherEmployeeToken = generateSessionToken();
    const otherHash = await hashToken(otherEmployeeToken);
    syncDb.exec(`
      INSERT INTO user_sessions (id, user_id, token_hash, expires_at)
      VALUES ('${crypto.randomUUID()}', 'usr-other-emp', '${otherHash}', '${expiresAt}');
    `);

    // Seed October 2026 Attendance records for employee
    const rec1Id = "rec-2026-10-01";
    const rec2Id = "rec-2026-10-02";
    const rec3Id = "rec-2026-10-03";

    syncDb.exec(`
      INSERT INTO attendance_records (
        id, employee_id, client_company_id, site_id, shift_id, attendance_date,
        status, first_in_time, last_out_time, total_work_minutes, overtime_minutes, is_late
      ) VALUES
      ('${rec1Id}', '${employeeId}', '${clientCompanyId}', '${siteId}', '${shiftId}', '2026-10-01', 'PRESENT', '2026-10-01T08:05:00.000Z', '2026-10-01T17:10:00.000Z', 545, 0, 0),
      ('${rec2Id}', '${employeeId}', '${clientCompanyId}', '${siteId}', '${shiftId}', '2026-10-02', 'HALF_DAY', '2026-10-02T08:10:00.000Z', '2026-10-02T12:30:00.000Z', 260, 0, 0),
      ('${rec3Id}', '${employeeId}', '${clientCompanyId}', '${siteId}', '${shiftId}', '2026-10-03', 'ON_LEAVE', NULL, NULL, 0, 0, 0);

      INSERT INTO attendance_punches (
        id, attendance_record_id, employee_id, client_company_id, site_id,
        punch_type, punch_method, punch_time, latitude, longitude
      ) VALUES
      ('p-1', '${rec1Id}', '${employeeId}', '${clientCompanyId}', '${siteId}', 'IN', 'GPS', '2026-10-01T08:05:00.000Z', 19.0657, 72.8683),
      ('p-2', '${rec1Id}', '${employeeId}', '${clientCompanyId}', '${siteId}', 'OUT', 'GPS', '2026-10-01T17:10:00.000Z', 19.0657, 72.8683),
      ('p-3', '${rec2Id}', '${employeeId}', '${clientCompanyId}', '${siteId}', 'IN', 'GPS', '2026-10-02T08:10:00.000Z', 19.0657, 72.8683);
    `);
  });

  describe("1. Attendance Calendar Endpoint (GET /api/v1/employee/attendance/calendar)", () => {
    it("1.1 Rejects unauthenticated requests with 401 Unauthorized", async () => {
      const res = await worker.fetch(
        new Request("https://workforce.vd.local/api/v1/employee/attendance/calendar", {
          method: "GET",
        }),
        env,
      );
      expect(res.status).toBe(401);
    });

    it("1.2 Successfully returns monthly calendar summary and day records with punches", async () => {
      const res = await worker.fetch(
        new Request("https://workforce.vd.local/api/v1/employee/attendance/calendar?month=2026-10", {
          method: "GET",
          headers: {
            Authorization: `Bearer ${employeeToken}`,
          },
        }),
        env,
      );

      expect(res.status).toBe(200);
      const json = (await res.json()) as any;
      expect(json.success).toBe(true);
      expect(json.data.month).toBe("2026-10");

      // Verify aggregate summary metrics
      const summary = json.data.summary;
      expect(summary.presentDays).toBe(1);
      expect(summary.halfDays).toBe(1);
      expect(summary.leaveDays).toBe(1);
      expect(summary.totalWorkMinutes).toBe(805); // 545 + 260

      // Verify records list
      const records = json.data.records;
      expect(records.length).toBe(3);

      const day1 = records.find((r: any) => r.attendanceDate === "2026-10-01");
      expect(day1).toBeDefined();
      expect(day1.status).toBe("PRESENT");
      expect(day1.siteName).toBe("Metro Line 3 - Pier 42");
      expect(day1.punches.length).toBe(2);
      expect(day1.punches[0].punchType).toBe("IN");
      expect(day1.punches[1].punchType).toBe("OUT");

      const day2 = records.find((r: any) => r.attendanceDate === "2026-10-02");
      expect(day2.status).toBe("HALF_DAY");
      expect(day2.punches.length).toBe(1);
    });

    it("1.3 Cross-Employee Data Isolation: other employee cannot see this employee's records", async () => {
      const res = await worker.fetch(
        new Request("https://workforce.vd.local/api/v1/employee/attendance/calendar?month=2026-10", {
          method: "GET",
          headers: {
            Authorization: `Bearer ${otherEmployeeToken}`,
          },
        }),
        env,
      );

      expect(res.status).toBe(200);
      const json = (await res.json()) as any;
      expect(json.success).toBe(true);
      expect(json.data.records.length).toBe(0);
      expect(json.data.summary.presentDays).toBe(0);
    });

    it("1.4 CRITICAL INVARIANT: employees table NEVER contains client_company_id", () => {
      const tableInfo = syncDb.prepare("PRAGMA table_info(employees)").all() as Array<{
        name: string;
      }>;
      const columnNames = tableInfo.map((col) => col.name);
      expect(columnNames).not.toContain("client_company_id");
      expect(columnNames).not.toContain("company_id");
    });
  });
});
