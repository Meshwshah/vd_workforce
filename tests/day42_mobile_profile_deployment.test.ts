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
    async exec(query: string) {
      syncDb.exec(query);
      return { count: 1, duration: 0 };
    },
    async batch(statements: any[]) {
      const results = [];
      for (const statement of statements) {
        results.push(await statement.run());
      }
      return results;
    },
  };

  return { syncDb, d1 };
}

describe("Day 42: Mobile Profile & Current Deployment Shift Card", () => {
  let syncDb: DatabaseSync;
  let d1: D1Database;
  let env: Env;

  const empUserId = "usr-emp-42";
  const empId = "emp-42";
  const clientId = "client-alpha-42";
  const siteId = "site-plant-42";
  const shiftId = "shift-day-42";
  const deploymentId = "dep-active-42";

  let empToken: string;
  let clientToken: string;

  beforeEach(async () => {
    const dbSetup = setupTestDb();
    syncDb = dbSetup.syncDb;
    d1 = dbSetup.d1;

    env = {
      ENVIRONMENT: "test",
      API_VERSION: "v1",
      DB: d1,
      SESSION_TTL_HOURS: "24",
      MAX_LOGIN_ATTEMPTS: "5",
      LOCKOUT_MINUTES: "15",
      CORS_ALLOWED_ORIGINS: "*",
    };

    // 1. Seed Roles
    syncDb.exec(`
      INSERT INTO roles (id, name, description) VALUES
      ('role-emp-id', 'EMPLOYEE', 'Field deployed employee'),
      ('role-client-id', 'CLIENT', 'Client corporate user'),
      ('role-ops-id', 'OPS', 'Operations admin');
    `);

    // 2. Seed Client Company, Worksite, and Shift
    syncDb.exec(`
      INSERT INTO client_companies (id, company_name, status)
      VALUES ('${clientId}', 'Tata Steel Works', 'ACTIVE');

      INSERT INTO sites (
        id, client_company_id, site_name, address, latitude, longitude,
        geofence_radius_meters, punch_policy, status
      ) VALUES (
        '${siteId}', '${clientId}', 'Kalinganagar Plant Gate 3', 'Kalinganagar Industrial Complex',
        20.9614, 85.9862, 150, 'GPS', 'ACTIVE'
      );

      INSERT INTO shifts (
        id, client_company_id, site_id, shift_name, shift_code,
        start_time, end_time, break_duration_minutes, status
      ) VALUES (
        '${shiftId}', '${clientId}', '${siteId}', 'General Day Shift', 'GEN-A',
        '08:30', '17:30', 60, 'ACTIVE'
      );
    `);

    // 3. Seed Employee Master
    syncDb.exec(`
      INSERT INTO employees (
        id, employee_code, full_name, phone, email, date_of_birth, gender,
        trade, experience_years, aadhaar_reference, pan_reference,
        bank_account_number, bank_ifsc_code, bank_name, uan_reference,
        esic_reference, employment_status
      ) VALUES (
        '${empId}', 'VDWF-2026-0042', 'Manoj Sharma', '9812345678', 'manoj@example.com',
        '1992-08-20', 'MALE', 'FITTER', 4, '123456789012', 'ABCDE1234F',
        '12345678901234', 'SBIN0001234', 'State Bank of India', '100987654321',
        '31000123450000001', 'ACTIVE'
      );
    `);

    // 4. Seed Active Deployment
    syncDb.exec(`
      INSERT INTO deployments (
        id, employee_id, client_company_id, site_id, shift_id, trade,
        billing_rate_paise, start_date, status
      ) VALUES (
        '${deploymentId}', '${empId}', '${clientId}', '${siteId}', '${shiftId}', 'FITTER',
        2200000, '2026-10-01', 'ACTIVE'
      );
    `);

    // 5. Seed Users & Sessions
    syncDb.exec(`
      INSERT INTO users (id, role_id, employee_id, phone, status)
      VALUES ('${empUserId}', 'role-emp-id', '${empId}', '9812345678', 'ACTIVE');

      INSERT INTO users (id, role_id, client_company_id, phone, status)
      VALUES ('usr-client-42', 'role-client-id', '${clientId}', '9812300000', 'ACTIVE');
    `);

    empToken = generateSessionToken();
    const empTokenHash = await hashToken(empToken);
    const expiresAt = new Date(Date.now() + 86400000).toISOString();

    syncDb.exec(`
      INSERT INTO user_sessions (id, user_id, token_hash, expires_at)
      VALUES ('sess-emp-42', '${empUserId}', '${empTokenHash}', '${expiresAt}');
    `);

    clientToken = generateSessionToken();
    const clientTokenHash = await hashToken(clientToken);
    syncDb.exec(`
      INSERT INTO user_sessions (id, user_id, token_hash, expires_at)
      VALUES ('sess-client-42', 'usr-client-42', '${clientTokenHash}', '${expiresAt}');
    `);
  });

  describe("1. Employee Profile Endpoint (GET /api/v1/employee/profile)", () => {
    it("1.1 Successfully returns authenticated employee profile with masked PII", async () => {
      const req = new Request("http://localhost/api/v1/employee/profile", {
        headers: { Authorization: `Bearer ${empToken}` },
      });

      const res = await worker.fetch(req, env);
      expect(res.status).toBe(200);
      const body = (await res.json()) as any;
      expect(body.success).toBe(true);

      const profile = body.data;
      expect(profile.id).toBe(empId);
      expect(profile.employeeCode).toBe("VDWF-2026-0042");
      expect(profile.fullName).toBe("Manoj Sharma");
      expect(profile.trade).toBe("FITTER");
      expect(profile.experienceYears).toBe(4);
      expect(profile.employmentStatus).toBe("ACTIVE");

      // Verify PII Masking
      expect(profile.bankAccountNumber).toContain("XXXX");
      expect(profile.bankAccountNumber).not.toBe("12345678901234");
      expect(profile.currentDeployment).toBeDefined();
      expect(profile.currentDeployment.clientCompanyName).toBe("Tata Steel Works");
    });

    it("1.2 Rejects unauthenticated profile query with 401 Unauthorized", async () => {
      const req = new Request("http://localhost/api/v1/employee/profile");
      const res = await worker.fetch(req, env);
      expect(res.status).toBe(401);
    });

    it("1.3 Rejects non-employee role access with 403 Forbidden", async () => {
      const req = new Request("http://localhost/api/v1/employee/profile", {
        headers: { Authorization: `Bearer ${clientToken}` },
      });
      const res = await worker.fetch(req, env);
      expect(res.status).toBe(403);
    });
  });

  describe("2. Current Deployment Shift Card (GET /api/v1/employee/current-deployment)", () => {
    it("2.1 Returns active deployment, worksite, and shift card details", async () => {
      const req = new Request("http://localhost/api/v1/employee/current-deployment", {
        headers: { Authorization: `Bearer ${empToken}` },
      });

      const res = await worker.fetch(req, env);
      expect(res.status).toBe(200);
      const body = (await res.json()) as any;
      expect(body.success).toBe(true);

      const dep = body.data;
      expect(dep).toBeDefined();
      expect(dep.id).toBe(deploymentId);
      expect(dep.clientCompanyName).toBe("Tata Steel Works");
      expect(dep.siteName).toBe("Kalinganagar Plant Gate 3");
      expect(dep.siteAddress).toBe("Kalinganagar Industrial Complex");
      expect(dep.siteLatitude).toBe(20.9614);
      expect(dep.siteLongitude).toBe(85.9862);
      expect(dep.geofenceRadiusMeters).toBe(150);
      expect(dep.shiftName).toBe("General Day Shift");
      expect(dep.shiftCode).toBe("GEN-A");
      expect(dep.shiftStartTime).toBe("08:30");
      expect(dep.shiftEndTime).toBe("17:30");
      expect(dep.breakDurationMinutes).toBe(60);
      expect(dep.isOvernight).toBe(false);
      expect(dep.status).toBe("ACTIVE");
    });

    it("2.2 Correctly detects overnight shift crossing midnight", async () => {
      // Update shift to overnight (22:00 to 06:00)
      syncDb.exec(`
        UPDATE shifts
        SET start_time = '22:00', end_time = '06:00', shift_name = 'Night Shift'
        WHERE id = '${shiftId}';
      `);

      const req = new Request("http://localhost/api/v1/employee/current-deployment", {
        headers: { Authorization: `Bearer ${empToken}` },
      });

      const res = await worker.fetch(req, env);
      expect(res.status).toBe(200);
      const body = (await res.json()) as any;
      expect(body.data.isOvernight).toBe(true);
      expect(depDuration(body.data.shiftStartTime, body.data.shiftEndTime)).toBe(8);
    });

    it("2.3 Zero Fake Data Guarantee: Returns null when employee has no active deployment", async () => {
      // End the deployment
      syncDb.exec(`
        UPDATE deployments
        SET status = 'COMPLETED'
        WHERE id = '${deploymentId}';
      `);

      const req = new Request("http://localhost/api/v1/employee/current-deployment", {
        headers: { Authorization: `Bearer ${empToken}` },
      });

      const res = await worker.fetch(req, env);
      expect(res.status).toBe(200);
      const body = (await res.json()) as any;
      expect(body.success).toBe(true);
      expect(body.data).toBeNull(); // Honest empty state; no artificial fallback
    });

    it("2.4 CRITICAL INVARIANT: employees table NEVER contains client_company_id", async () => {
      const columns = syncDb
        .prepare("PRAGMA table_info(employees)")
        .all() as { name: string }[];
      const names = columns.map((c) => c.name);
      expect(names).not.toContain("client_company_id");
    });
  });
});

function depDuration(startTime: string, endTime: string): number {
  const [sh, sm] = startTime.split(":").map(Number);
  const [eh, em] = endTime.split(":").map(Number);
  let startMinutes = sh * 60 + sm;
  let endMinutes = eh * 60 + em;
  if (endMinutes < startMinutes) {
    endMinutes += 24 * 60;
  }
  return (endMinutes - startMinutes) / 60;
}
