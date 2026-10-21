import { describe, it, expect, beforeEach } from "vitest";
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import { D1Database } from "@vd/database";
import { calculateHaversineDistanceMeters, isWithinGeofence } from "@vd/shared";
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

describe("Day 20: Mobile Attendance & GPS Haversine Geofencing", () => {
  let syncDb: DatabaseSync;
  let d1: D1Database;
  let env: Env;

  const employeeToken = "emp-gps-token-secret-uuid";
  const clientAId = "00000000-0000-4000-8000-000000000101";
  const siteAId = "00000000-0000-4000-8000-000000000201";
  const siteNoGpsId = "00000000-0000-4000-8000-000000000202";
  const shiftDayId = "00000000-0000-4000-8000-000000000301";
  const empActiveId = "00000000-0000-4000-8000-000000000401";
  const deploymentId = "00000000-0000-4000-8000-000000000501";

  // Center coordinate of site: BKC Mumbai
  const SITE_LAT = 19.0657;
  const SITE_LNG = 72.8687;
  const GEOFENCE_RADIUS_METERS = 100;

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

    syncDb.exec(`
      INSERT INTO roles (id, name, description) VALUES
        ('role-ops', 'OPS', 'Operations Staff'),
        ('role-employee', 'EMPLOYEE', 'Workforce Field Employee');
    `);

    syncDb.exec(`
      INSERT INTO client_companies (id, company_name, trade_name, status, punch_policy, created_at, updated_at)
      VALUES ('${clientAId}', 'L&T Heavy Civil', 'L&T Infra', 'ACTIVE', 'GPS', '${nowIso}', '${nowIso}');
    `);

    // Worksite with 100m geofence radius
    syncDb.exec(`
      INSERT INTO sites (id, client_company_id, site_name, site_code, latitude, longitude, geofence_radius_meters, status, created_at, updated_at)
      VALUES
        ('${siteAId}', '${clientAId}', 'BKC Bullet Train Station', 'BKC-01', ${SITE_LAT}, ${SITE_LNG}, ${GEOFENCE_RADIUS_METERS}, 'ACTIVE', '${nowIso}', '${nowIso}'),
        ('${siteNoGpsId}', '${clientAId}', 'Unmapped Remote Site', 'UNM-01', NULL, NULL, 100, 'ACTIVE', '${nowIso}', '${nowIso}');
    `);

    syncDb.exec(`
      INSERT INTO shifts (id, client_company_id, site_id, shift_name, shift_code, start_time, end_time, grace_time_minutes, break_duration_minutes, status, created_at, updated_at)
      VALUES ('${shiftDayId}', '${clientAId}', '${siteAId}', 'General Day', 'GEN', '08:00', '17:00', 15, 60, 'ACTIVE', '${nowIso}', '${nowIso}');
    `);

    syncDb.exec(`
      INSERT INTO employees (id, employee_code, full_name, phone, trade, employment_status, created_at, updated_at)
      VALUES ('${empActiveId}', 'EMP-2026-901', 'Arjun Yadav', '+919833445566', 'RIGGER', 'ACTIVE', '${nowIso}', '${nowIso}');
    `);

    syncDb.exec(`
      INSERT INTO deployments (id, employee_id, client_company_id, site_id, shift_id, start_date, billing_rate_paise, trade, status, created_at, updated_at)
      VALUES ('${deploymentId}', '${empActiveId}', '${clientAId}', '${siteAId}', '${shiftDayId}', '2026-01-01', 90000, 'RIGGER', 'ACTIVE', '${nowIso}', '${nowIso}');
    `);

    syncDb.exec(`
      INSERT INTO users (id, role_id, employee_id, phone, status, created_at, updated_at)
      VALUES ('user-emp-gps', 'role-employee', '${empActiveId}', '+919833445566', 'ACTIVE', '${nowIso}', '${nowIso}');
    `);

    const empTokenHash = await hashToken(employeeToken);
    syncDb.exec(`
      INSERT INTO user_sessions (id, user_id, token_hash, expires_at, created_at, last_active_at)
      VALUES ('sess-emp-gps', 'user-emp-gps', '${empTokenHash}', '${expiresIso}', '${nowIso}', '${nowIso}');
    `);
  });

  describe("1. Pure Haversine Mathematical Model", () => {
    it("Calculates 0 meters for identical coordinates", () => {
      const distance = calculateHaversineDistanceMeters(19.0760, 72.8777, 19.0760, 72.8777);
      expect(distance).toBe(0);
      expect(isWithinGeofence(19.0760, 72.8777, 19.0760, 72.8777, 50).isWithin).toBe(true);
    });

    it("Accurately identifies points within geofence perimeter (~30 meters away)", () => {
      // 0.0002 degrees latitude difference is ~22 meters
      const workerLat = SITE_LAT + 0.0002;
      const workerLng = SITE_LNG;
      const distance = calculateHaversineDistanceMeters(workerLat, workerLng, SITE_LAT, SITE_LNG);
      expect(distance).toBeLessThan(50);
      expect(isWithinGeofence(workerLat, workerLng, SITE_LAT, SITE_LNG, 100).isWithin).toBe(true);
    });

    it("Accurately rejects points outside geofence perimeter (~500 meters away)", () => {
      // 0.005 degrees latitude difference is ~550 meters
      const workerLat = SITE_LAT + 0.005;
      const workerLng = SITE_LNG;
      const distance = calculateHaversineDistanceMeters(workerLat, workerLng, SITE_LAT, SITE_LNG);
      expect(distance).toBeGreaterThan(500);
      expect(isWithinGeofence(workerLat, workerLng, SITE_LAT, SITE_LNG, 100).isWithin).toBe(false);
    });
  });

  describe("2. Server-Authoritative Geofenced Attendance API", () => {
    it("Allows punch IN when employee is inside the approved worksite geofence", async () => {
      // Worker is 30m away from site center
      const punchRes = await worker.fetch(
        new Request("http://localhost/api/v1/attendance/punch", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${employeeToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            siteId: siteAId,
            punchType: "IN",
            punchMethod: "GPS",
            latitude: SITE_LAT + 0.0002,
            longitude: SITE_LNG + 0.0001,
            deviceInfo: "Redmi Note 12 (Android 13)",
          }),
        }),
        env,
      );

      expect(punchRes.status).toBe(201);
      const body = (await punchRes.json()) as any;
      expect(body.success).toBe(true);
      expect(body.data.punch.verified).toBe(true);

      const verificationDetails = JSON.parse(body.data.punch.verificationDetails);
      expect(verificationDetails.gps.insideGeofence).toBe(true);
      expect(verificationDetails.gps.radiusMeters).toBe(GEOFENCE_RADIUS_METERS);
    });

    it("Strictly rejects punch IN when employee is outside geofence boundary (e.g. at home 2km away)", async () => {
      const punchRes = await worker.fetch(
        new Request("http://localhost/api/v1/attendance/punch", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${employeeToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            siteId: siteAId,
            punchType: "IN",
            punchMethod: "GPS",
            latitude: 19.0400, // ~2.8 km away
            longitude: 72.8500,
          }),
        }),
        env,
      );

      expect(punchRes.status).toBe(422);
      const body = (await punchRes.json()) as any;
      expect(body.success).toBe(false);
      expect(body.error.code).toBe("PUNCH_FAILED");
      expect(body.error.message).toContain("outside the approved worksite geofence");

      // Verify no punch was recorded
      const punches = syncDb.prepare("SELECT count(*) as count FROM attendance_punches").get() as any;
      expect(punches.count).toBe(0);
    });

    it("Rejects GPS punch when latitude or longitude is missing", async () => {
      const punchRes = await worker.fetch(
        new Request("http://localhost/api/v1/attendance/punch", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${employeeToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            siteId: siteAId,
            punchType: "IN",
            punchMethod: "GPS",
            // latitude omitted
            longitude: SITE_LNG,
          }),
        }),
        env,
      );

      expect(punchRes.status).toBe(400);
      const body = (await punchRes.json()) as any;
      expect(body.error.message).toContain("GPS punch requires valid latitude and longitude");
    });

    it("Fails safely with clear error if worksite has no geofence coordinates configured", async () => {
      // Re-deploy employee to unmapped site
      syncDb.exec(`
        UPDATE deployments SET site_id = '${siteNoGpsId}' WHERE id = '${deploymentId}';
      `);

      const punchRes = await worker.fetch(
        new Request("http://localhost/api/v1/attendance/punch", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${employeeToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            siteId: siteNoGpsId,
            punchType: "IN",
            punchMethod: "GPS",
            latitude: SITE_LAT,
            longitude: SITE_LNG,
          }),
        }),
        env,
      );

      expect(punchRes.status).toBe(400);
      const body = (await punchRes.json()) as any;
      expect(body.error.message).toContain("has no geofence coordinates configured");
    });
  });
});
