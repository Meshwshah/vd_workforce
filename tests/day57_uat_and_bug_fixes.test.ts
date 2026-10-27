import { describe, it, expect, beforeAll } from "vitest";
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import { D1Database, createD1Client } from "@vd/database";
import worker, { Env } from "../apps/api/src/index";
import { hashToken } from "../apps/api/src/utils/crypto";
import {
  OPS_NAVIGATION,
  CLIENT_NAVIGATION,
  INSTITUTE_NAVIGATION,
} from "../apps/web/src/navigation";

function setupUatDb(): { syncDb: DatabaseSync; d1: D1Database } {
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

describe("Day 57: User Acceptance Testing (UAT), Bug Fixes & Refinements", () => {
  let syncDb: DatabaseSync;
  let d1: D1Database;
  let testEnv: Env;

  const TOKEN_OPS = "ops-uat-secret-token";
  const TOKEN_CLIENT_A = "client-a-uat-secret-token";
  const TOKEN_CLIENT_B = "client-b-uat-secret-token";
  const TOKEN_EMP = "employee-uat-secret-token";

  const CLIENT_A_ID = "11111111-0000-4000-8000-000000000001";
  const CLIENT_B_ID = "22222222-0000-4000-8000-000000000002";
  const SITE_A_ID = "33333333-0000-4000-8000-000000000001";
  const SHIFT_DAY_ID = "44444444-0000-4000-8000-000000000001";
  const SHIFT_NIGHT_ID = "44444444-0000-4000-8000-000000000002";
  const EMP_ID = "55555555-0000-4000-8000-000000000001";
  const DEPLOY_ID = "66666666-0000-4000-8000-000000000001";

  beforeAll(async () => {
    const setup = setupUatDb();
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

    // 1. Seed Roles
    syncDb.prepare("INSERT INTO roles (id, name, description) VALUES (?, ?, ?)").run("role_ops", "OPS", "Operations Super Admin");
    syncDb.prepare("INSERT INTO roles (id, name, description) VALUES (?, ?, ?)").run("role_client", "CLIENT", "Client Corporate User");
    syncDb.prepare("INSERT INTO roles (id, name, description) VALUES (?, ?, ?)").run("role_emp", "EMPLOYEE", "Field Employee");

    // 2. Seed Clients
    syncDb.prepare("INSERT INTO client_companies (id, company_name, trade_name, status, punch_policy, billing_rate_paise) VALUES (?, ?, ?, ?, ?, ?)").run(CLIENT_A_ID, "Client A Industries", "CLA", "ACTIVE", "GPS", 85000);
    syncDb.prepare("INSERT INTO client_companies (id, company_name, trade_name, status, punch_policy, billing_rate_paise) VALUES (?, ?, ?, ?, ?, ?)").run(CLIENT_B_ID, "Client B Logistics", "CLB", "ACTIVE", "GPS", 90000);

    // 3. Seed Employee
    syncDb.prepare("INSERT INTO employees (id, employee_code, full_name, phone, trade, employment_status) VALUES (?, ?, ?, ?, ?, ?)").run(EMP_ID, "VDWF-EMP-001", "Ramesh Kumar", "9900000004", "SECURITY_GUARD", "ACTIVE");

    // 4. Seed Users & Sessions
    const opsHash = await hashToken(TOKEN_OPS);
    syncDb.prepare("INSERT INTO users (id, role_id, email, phone, status) VALUES (?, ?, ?, ?, ?)").run("usr-ops", "role_ops", "ops@vdworkforce.com", "9900000001", "ACTIVE");
    syncDb.prepare("INSERT INTO user_sessions (id, user_id, token_hash, expires_at) VALUES (?, ?, ?, ?)").run("sess-ops", "usr-ops", opsHash, expiresAt);

    const clientAHash = await hashToken(TOKEN_CLIENT_A);
    syncDb.prepare("INSERT INTO users (id, role_id, email, phone, status, client_company_id) VALUES (?, ?, ?, ?, ?, ?)").run("usr-client-a", "role_client", "admin@clienta.com", "9900000002", "ACTIVE", CLIENT_A_ID);
    syncDb.prepare("INSERT INTO user_sessions (id, user_id, token_hash, expires_at) VALUES (?, ?, ?, ?)").run("sess-client-a", "usr-client-a", clientAHash, expiresAt);

    const clientBHash = await hashToken(TOKEN_CLIENT_B);
    syncDb.prepare("INSERT INTO users (id, role_id, email, phone, status, client_company_id) VALUES (?, ?, ?, ?, ?, ?)").run("usr-client-b", "role_client", "admin@clientb.com", "9900000003", "ACTIVE", CLIENT_B_ID);
    syncDb.prepare("INSERT INTO user_sessions (id, user_id, token_hash, expires_at) VALUES (?, ?, ?, ?)").run("sess-client-b", "usr-client-b", clientBHash, expiresAt);

    const empHash = await hashToken(TOKEN_EMP);
    syncDb.prepare("INSERT INTO users (id, role_id, email, phone, status, employee_id) VALUES (?, ?, ?, ?, ?, ?)").run("usr-emp", "role_emp", "emp@vdworkforce.com", "9900000004", "ACTIVE", EMP_ID);
    syncDb.prepare("INSERT INTO user_sessions (id, user_id, token_hash, expires_at) VALUES (?, ?, ?, ?)").run("sess-emp", "usr-emp", empHash, expiresAt);

    // 5. Seed Sites & Shifts
    syncDb.prepare("INSERT INTO sites (id, client_company_id, site_name, site_code, latitude, longitude, geofence_radius_meters, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?)").run(SITE_A_ID, CLIENT_A_ID, "Site A Hub", "SITE-A", 19.0760, 72.8777, 100, "ACTIVE");

    syncDb.prepare("INSERT INTO shifts (id, client_company_id, site_id, shift_name, shift_code, start_time, end_time, grace_time_minutes, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)").run(SHIFT_DAY_ID, CLIENT_A_ID, SITE_A_ID, "Day Shift", "DAY-1", "09:00", "17:00", 15, "ACTIVE");
    syncDb.prepare("INSERT INTO shifts (id, client_company_id, site_id, shift_name, shift_code, start_time, end_time, grace_time_minutes, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)").run(SHIFT_NIGHT_ID, CLIENT_A_ID, SITE_A_ID, "Overnight Shift", "NIGHT-1", "22:00", "06:00", 15, "ACTIVE");

    // 6. Seed Deployment
    syncDb.prepare("INSERT INTO deployments (id, employee_id, client_company_id, site_id, shift_id, start_date, billing_rate_paise, trade, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)").run(DEPLOY_ID, EMP_ID, CLIENT_A_ID, SITE_A_ID, SHIFT_DAY_ID, "2026-10-01", 85000, "SECURITY_GUARD", "ACTIVE");
  }, 60000);

  describe("DEFECT-57-01: Client Portal Deployed Workers API Route (/api/v1/client/workers)", () => {
    it("successfully serves deployed workers via GET /api/v1/client/workers for authenticated corporate client", async () => {
      const req = new Request("http://localhost/api/v1/client/workers", {
        method: "GET",
        headers: {
          Authorization: `Bearer ${TOKEN_CLIENT_A}`,
        },
      });

      const res = await worker.fetch(req, testEnv);
      expect(res.status).toBe(200);

      const body = (await res.json()) as any;
      expect(body.success).toBe(true);
      expect(body.data).toBeDefined();
      expect(body.data.deployments).toBeDefined();
      expect(body.data.deployments.length).toBe(1);
      expect(body.data.deployments[0].clientCompanyId).toBe(CLIENT_A_ID);
      expect(body.data.deployments[0].employeeCode).toBe("VDWF-EMP-001");
    });

    it("enforces tenant isolation: Client B cannot see Client A's deployed workers", async () => {
      const req = new Request("http://localhost/api/v1/client/workers", {
        method: "GET",
        headers: {
          Authorization: `Bearer ${TOKEN_CLIENT_B}`,
        },
      });

      const res = await worker.fetch(req, testEnv);
      expect(res.status).toBe(200);

      const body = (await res.json()) as any;
      expect(body.data.deployments.length).toBe(0); // Client B has 0 deployed workers
    });
  });

  describe("DEFECT-57-02: Client Portal Compliance Breakdown Route (/api/v1/client/compliance)", () => {
    it("successfully serves statutory breakdown via GET /api/v1/client/compliance for corporate client", async () => {
      const req = new Request("http://localhost/api/v1/client/compliance?periodMonth=10&periodYear=2026", {
        method: "GET",
        headers: {
          Authorization: `Bearer ${TOKEN_CLIENT_A}`,
        },
      });

      const res = await worker.fetch(req, testEnv);
      expect(res.status).toBe(200);

      const body = (await res.json()) as any;
      expect(body.success).toBe(true);
      expect(body.data).toBeDefined();
    });
  });

  describe("DEFECT-57-06: Authoritative Punch Late Arrival Calculation", () => {
    it("correctly evaluates late arrival using punchTimestamp rather than server wall-clock", async () => {
      // Worker punches at 09:05:00 for a 09:00:00 shift (grace is 15 min -> allowed up to 09:15:00)
      const onTimePunchTimestamp = "2026-10-15T09:05:00.000Z";
      const req = new Request("http://localhost/api/v1/attendance/punch", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${TOKEN_EMP}`,
        },
        body: JSON.stringify({
          siteId: SITE_A_ID,
          punchType: "IN",
          punchMethod: "GPS",
          latitude: 19.0760,
          longitude: 72.8777,
          clientTimestamp: onTimePunchTimestamp,
          idempotencyKey: "uat-late-test-ontime-001",
        }),
      });

      const res = await worker.fetch(req, testEnv);
      expect(res.status).toBe(201);

      const body = (await res.json()) as any;
      expect(body.data.attendanceRecord.isLate).toBe(false);
      expect(body.data.attendanceRecord.lateMinutes).toBe(0);

      // Close day 1 shift with an OUT punch so worker can punch IN on day 2
      const outReq = new Request("http://localhost/api/v1/attendance/punch", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${TOKEN_EMP}`,
        },
        body: JSON.stringify({
          siteId: SITE_A_ID,
          punchType: "OUT",
          punchMethod: "GPS",
          latitude: 19.0760,
          longitude: 72.8777,
          clientTimestamp: "2026-10-15T17:00:00.000Z",
          idempotencyKey: "uat-late-test-out-001",
        }),
      });
      const outRes = await worker.fetch(outReq, testEnv);
      expect(outRes.status).toBe(201);
    });

    it("correctly flags late arrival and calculates late minutes when punch exceeds grace period", async () => {
      // Reset deployment shift or punch for a different date: 2026-10-16
      // Worker punches at 09:25:00 for a 09:00:00 shift (grace is 15 min -> 25 min late)
      const latePunchTimestamp = "2026-10-16T09:25:00.000Z";
      const req = new Request("http://localhost/api/v1/attendance/punch", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${TOKEN_EMP}`,
        },
        body: JSON.stringify({
          siteId: SITE_A_ID,
          punchType: "IN",
          punchMethod: "GPS",
          latitude: 19.0760,
          longitude: 72.8777,
          clientTimestamp: latePunchTimestamp,
          idempotencyKey: "uat-late-test-late-001",
        }),
      });

      const res = await worker.fetch(req, testEnv);
      expect(res.status).toBe(201);

      const body = (await res.json()) as any;
      expect(body.data.attendanceRecord.isLate).toBe(true);
      expect(body.data.attendanceRecord.lateMinutes).toBe(25);
    });
  });

  describe("DEFECT-57-03: Web Navigation Readiness Audit", () => {
    it("verifies implemented OPS modules are live and not marked coming soon", () => {
      const institutesNav = OPS_NAVIGATION.find((n) => n.id === "ops-institutes");
      expect(institutesNav).toBeDefined();
      expect(institutesNav?.isComingSoon).toBe(false);

      const clientsNav = OPS_NAVIGATION.find((n) => n.id === "ops-clients");
      expect(clientsNav?.isComingSoon).toBe(false);

      const payrollNav = OPS_NAVIGATION.find((n) => n.id === "ops-payroll");
      expect(payrollNav?.isComingSoon).toBe(false);
    });

    it("verifies implemented CLIENT portal modules are live and not marked coming soon", () => {
      const workersNav = CLIENT_NAVIGATION.find((n) => n.id === "client-workers");
      expect(workersNav).toBeDefined();
      expect(workersNav?.isComingSoon).toBe(false);

      const attNav = CLIENT_NAVIGATION.find((n) => n.id === "client-attendance");
      expect(attNav?.isComingSoon).toBe(false);

      const otNav = CLIENT_NAVIGATION.find((n) => n.id === "client-overtime");
      expect(otNav?.isComingSoon).toBe(false);

      const compNav = CLIENT_NAVIGATION.find((n) => n.id === "client-compliance");
      expect(compNav?.isComingSoon).toBe(false);
    });

    it("verifies implemented INSTITUTE portal modules are live and not marked coming soon", () => {
      const studentsNav = INSTITUTE_NAVIGATION.find((n) => n.id === "inst-students");
      expect(studentsNav).toBeDefined();
      expect(studentsNav?.isComingSoon).toBe(false);

      const drivesNav = INSTITUTE_NAVIGATION.find((n) => n.id === "inst-drives");
      expect(drivesNav?.isComingSoon).toBe(false);

      const interviewsNav = INSTITUTE_NAVIGATION.find((n) => n.id === "inst-interviews");
      expect(interviewsNav?.isComingSoon).toBe(false);

      const selectionsNav = INSTITUTE_NAVIGATION.find((n) => n.id === "inst-selections");
      expect(selectionsNav?.isComingSoon).toBe(false);
    });
  });
});
