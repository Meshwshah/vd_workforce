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

describe("Day 43: Mobile Geofenced Punch-In / Punch-Out Engine with GPS Latch", () => {
  let syncDb: DatabaseSync;
  let d1: D1Database;
  let env: Env;

  // Test entities
  const clientCompanyId = "11111111-1111-4111-8111-111111111111";
  const siteId = "22222222-2222-4222-8222-222222222222";
  const shiftId = "33333333-3333-4333-8333-333333333333";
  const employeeId = "44444444-4444-4444-8444-444444444444";
  const userId = "55555555-5555-4555-8555-555555555555";
  const deploymentId = "66666666-6666-4666-8666-666666666666";
  const unassignedEmployeeId = "77777777-7777-4777-8777-777777777777";
  const unassignedUserId = "88888888-8888-4888-8888-888888888888";

  // Coordinates: Mumbai BKC Metro Site
  const siteLat = 19.0657;
  const siteLng = 72.8683;
  const geofenceRadius = 150; // meters

  let deployedAuthToken: string;
  let unassignedAuthToken: string;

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

    // 1. Insert Roles
    syncDb.exec(`
      INSERT INTO roles (id, name, description) VALUES
      ('role-emp-id', 'EMPLOYEE', 'Field deployed employee'),
      ('role-client-id', 'CLIENT', 'Client corporate user'),
      ('role-ops-id', 'OPS', 'Operations admin');
    `);

    // 2. Insert Client Company
    syncDb.exec(`
      INSERT INTO client_companies (id, company_name, status, punch_policy)
      VALUES ('${clientCompanyId}', 'L&T Construction', 'ACTIVE', 'GPS');
    `);

    // 3. Insert Worksite with precise GPS coordinates & 150m radius
    syncDb.exec(`
      INSERT INTO sites (
        id, client_company_id, site_name, site_code, latitude, longitude,
        geofence_radius_meters, punch_policy, status
      ) VALUES (
        '${siteId}', '${clientCompanyId}', 'Metro Line 3 - Pier 42', 'SITE-ML3-42',
        ${siteLat}, ${siteLng}, ${geofenceRadius}, 'GPS', 'ACTIVE'
      );
    `);

    // 4. Insert Shift
    syncDb.exec(`
      INSERT INTO shifts (
        id, client_company_id, site_id, shift_name, shift_code,
        start_time, end_time, grace_time_minutes, break_duration_minutes, status
      ) VALUES (
        '${shiftId}', '${clientCompanyId}', '${siteId}', 'Morning Shift', 'MS-01',
        '08:00', '17:00', 15, 60, 'ACTIVE'
      );
    `);

    // 5. Insert Deployed Employee Master
    syncDb.exec(`
      INSERT INTO employees (
        id, employee_code, full_name, phone, trade, employment_status
      ) VALUES (
        '${employeeId}', 'EMP-D43-01', 'Ramesh Kumar', '+919876543210', 'FITTER', 'ACTIVE'
      );
    `);

    // 6. Insert User for Deployed Employee
    syncDb.exec(`
      INSERT INTO users (id, role_id, employee_id, phone, status)
      VALUES ('${userId}', 'role-emp-id', '${employeeId}', '+919876543210', 'ACTIVE');
    `);

    // 7. Insert Active Deployment
    syncDb.exec(`
      INSERT INTO deployments (
        id, employee_id, client_company_id, site_id, shift_id, trade,
        billing_rate_paise, start_date, status
      ) VALUES (
        '${deploymentId}', '${employeeId}', '${clientCompanyId}', '${siteId}', '${shiftId}',
        'FITTER', 2500000, '2026-01-01', 'ACTIVE'
      );
    `);

    // 8. Insert Unassigned Employee & User
    syncDb.exec(`
      INSERT INTO employees (
        id, employee_code, full_name, phone, trade, employment_status
      ) VALUES (
        '${unassignedEmployeeId}', 'EMP-D43-02', 'Suresh Patel', '+919876543211', 'ELECTRICIAN', 'ACTIVE'
      );

      INSERT INTO users (id, role_id, employee_id, phone, status)
      VALUES ('${unassignedUserId}', 'role-emp-id', '${unassignedEmployeeId}', '+919876543211', 'ACTIVE');
    `);

    // Generate valid session tokens
    deployedAuthToken = generateSessionToken();
    const deployedSessionHash = await hashToken(deployedAuthToken);
    const expiresAt = new Date(Date.now() + 86400000).toISOString();
    syncDb.exec(`
      INSERT INTO user_sessions (id, user_id, token_hash, expires_at)
      VALUES ('${crypto.randomUUID()}', '${userId}', '${deployedSessionHash}', '${expiresAt}');
    `);

    unassignedAuthToken = generateSessionToken();
    const unassignedSessionHash = await hashToken(unassignedAuthToken);
    syncDb.exec(`
      INSERT INTO user_sessions (id, user_id, token_hash, expires_at)
      VALUES ('${crypto.randomUUID()}', '${unassignedUserId}', '${unassignedSessionHash}', '${expiresAt}');
    `);
  });

  describe("1. Today's Attendance Endpoint (GET /api/v1/employee/attendance/today)", () => {
    it("1.1 Returns honest empty state when employee is unassigned (Zero Fake Data)", async () => {
      const res = await worker.fetch(
        new Request("https://workforce.vd.local/api/v1/employee/attendance/today", {
          method: "GET",
          headers: {
            Authorization: `Bearer ${unassignedAuthToken}`,
          },
        }),
        env,
      );

      expect(res.status).toBe(200);
      const json = (await res.json()) as any;
      expect(json.success).toBe(true);
      expect(json.data.hasActiveDeployment).toBe(false);
      expect(json.data.deployment).toBeNull();
      expect(json.data.attendanceRecord).toBeNull();
      expect(json.data.isPunchedIn).toBe(false);
      expect(json.data.lastPunch).toBeNull();
    });

    it("1.2 Returns active deployment coordinates, geofence radius, and shift details", async () => {
      const res = await worker.fetch(
        new Request("https://workforce.vd.local/api/v1/employee/attendance/today", {
          method: "GET",
          headers: {
            Authorization: `Bearer ${deployedAuthToken}`,
          },
        }),
        env,
      );

      expect(res.status).toBe(200);
      const json = (await res.json()) as any;
      expect(json.success).toBe(true);
      expect(json.data.hasActiveDeployment).toBe(true);
      expect(json.data.deployment).not.toBeNull();
      expect(json.data.deployment.siteName).toBe("Metro Line 3 - Pier 42");
      expect(json.data.deployment.siteCode).toBe("SITE-ML3-42");
      expect(json.data.deployment.latitude).toBe(siteLat);
      expect(json.data.deployment.longitude).toBe(siteLng);
      expect(json.data.deployment.geofenceRadiusMeters).toBe(150);
      expect(json.data.deployment.shift.name).toBe("Morning Shift");
      expect(json.data.isPunchedIn).toBe(false);
    });
  });

  describe("2. Geofenced Punch-In & Punch-Out Engine (POST /api/v1/attendance/punch)", () => {
    it("2.1 Successfully punches IN when worker GPS location is within geofence radius", async () => {
      // Coords: ~25 meters from site center (well within 150m geofence)
      const workerInsideLat = 19.0658;
      const workerInsideLng = 72.8685;

      const punchPayload = {
        siteId,
        punchType: "IN",
        punchMethod: "GPS",
        latitude: workerInsideLat,
        longitude: workerInsideLng,
        deviceInfo: "Flutter Mobile / Android 14",
      };

      const res = await worker.fetch(
        new Request("https://workforce.vd.local/api/v1/attendance/punch", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${deployedAuthToken}`,
          },
          body: JSON.stringify(punchPayload),
        }),
        env,
      );

      expect(res.status).toBe(201);
      const json = (await res.json()) as any;
      expect(json.success).toBe(true);
      expect(json.data.punch.punchType).toBe("IN");
      expect(json.data.punch.punchMethod).toBe("GPS");
      expect(json.data.attendanceRecord.status).toBe("PRESENT");

      // Verify today's status endpoint reflects the active punch
      const todayRes = await worker.fetch(
        new Request("https://workforce.vd.local/api/v1/employee/attendance/today", {
          method: "GET",
          headers: {
            Authorization: `Bearer ${deployedAuthToken}`,
          },
        }),
        env,
      );

      const todayJson = (await todayRes.json()) as any;
      expect(todayJson.data.isPunchedIn).toBe(true);
      expect(todayJson.data.lastPunch.punchType).toBe("IN");
      expect(todayJson.data.attendanceRecord.status).toBe("PRESENT");
    });

    it("2.2 Rejects punch when worker GPS coordinates are outside worksite geofence", async () => {
      // Coords: ~2.5 kilometers away from BKC (outside 150m geofence)
      const workerOutsideLat = 19.0850;
      const workerOutsideLng = 72.8900;

      const punchPayload = {
        siteId,
        punchType: "IN",
        punchMethod: "GPS",
        latitude: workerOutsideLat,
        longitude: workerOutsideLng,
        deviceInfo: "Flutter Mobile / Android 14",
      };

      const res = await worker.fetch(
        new Request("https://workforce.vd.local/api/v1/attendance/punch", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${deployedAuthToken}`,
          },
          body: JSON.stringify(punchPayload),
        }),
        env,
      );

      expect(res.status).toBe(422);
      const json = (await res.json()) as any;
      expect(json.success).toBe(false);
      expect(json.error.message).toContain("outside the approved worksite geofence");
    });

    it("2.3 Enforces 60-second cooldown to prevent duplicate rapid punches", async () => {
      const workerLat = siteLat;
      const workerLng = siteLng;

      // 1. First Punch IN
      const res1 = await worker.fetch(
        new Request("https://workforce.vd.local/api/v1/attendance/punch", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${deployedAuthToken}`,
          },
          body: JSON.stringify({
            siteId,
            punchType: "IN",
            punchMethod: "GPS",
            latitude: workerLat,
            longitude: workerLng,
          }),
        }),
        env,
      );
      expect(res1.status).toBe(201);

      // 2. Immediate punch attempt (should hit 60s cooldown guard)
      const res2 = await worker.fetch(
        new Request("https://workforce.vd.local/api/v1/attendance/punch", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${deployedAuthToken}`,
          },
          body: JSON.stringify({
            siteId,
            punchType: "OUT",
            punchMethod: "GPS",
            latitude: workerLat,
            longitude: workerLng,
          }),
        }),
        env,
      );

      expect(res2.status).toBe(409);
      const json2 = (await res2.json()) as any;
      expect(json2.error.message).toContain("Duplicate punch detected");
    });

    it("2.4 Completes full Punch IN -> OUT lifecycle and updates work duration", async () => {
      // 1. First punch IN
      const res1 = await worker.fetch(
        new Request("https://workforce.vd.local/api/v1/attendance/punch", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${deployedAuthToken}`,
          },
          body: JSON.stringify({
            siteId,
            punchType: "IN",
            punchMethod: "GPS",
            latitude: siteLat,
            longitude: siteLng,
          }),
        }),
        env,
      );
      expect(res1.status).toBe(201);

      // Fast forward the first punch by 8 hours to pass cooldown and log realistic shift
      syncDb
        .prepare(
          `UPDATE attendance_punches
           SET punch_time = datetime('now', '-8 hours')
           WHERE employee_id = ?`,
        )
        .run(employeeId);

      syncDb
        .prepare(
          `UPDATE attendance_records
           SET first_in_time = datetime('now', '-8 hours')
           WHERE employee_id = ?`,
        )
        .run(employeeId);

      // 2. Punch OUT
      const res2 = await worker.fetch(
        new Request("https://workforce.vd.local/api/v1/attendance/punch", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${deployedAuthToken}`,
          },
          body: JSON.stringify({
            siteId,
            punchType: "OUT",
            punchMethod: "GPS",
            latitude: siteLat,
            longitude: siteLng,
          }),
        }),
        env,
      );

      expect(res2.status).toBe(201);
      const json2 = (await res2.json()) as any;
      expect(json2.data.punch.punchType).toBe("OUT");
      expect(json2.data.attendanceRecord.lastOutTime).not.toBeNull();
      expect(json2.data.attendanceRecord.totalWorkMinutes).toBeGreaterThanOrEqual(470);

      // 3. Verify status endpoint reflects worker is punched OUT
      const todayRes = await worker.fetch(
        new Request("https://workforce.vd.local/api/v1/employee/attendance/today", {
          method: "GET",
          headers: {
            Authorization: `Bearer ${deployedAuthToken}`,
          },
        }),
        env,
      );

      const todayJson = (await todayRes.json()) as any;
      expect(todayJson.data.isPunchedIn).toBe(false);
      expect(todayJson.data.lastPunch.punchType).toBe("OUT");
      expect(todayJson.data.attendanceRecord.totalWorkMinutes).toBeGreaterThanOrEqual(470);
    });

    it("2.5 CRITICAL INVARIANT: employees table NEVER stores client_company_id", () => {
      const tableInfo = syncDb.prepare("PRAGMA table_info(employees)").all() as Array<{
        name: string;
      }>;
      const columnNames = tableInfo.map((col) => col.name);
      expect(columnNames).not.toContain("client_company_id");
      expect(columnNames).not.toContain("company_id");
      expect(columnNames).not.toContain("client_id");
    });
  });
});
