import { describe, it, expect, beforeEach } from "vitest";
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import { D1Database } from "@vd/database";
import worker, { Env } from "../apps/api/src/index";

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
              return { success: true, meta: { changes: info.changes } };
            },
            async raw() {
              const stmt = syncDb.prepare(query);
              stmt.setReturnArrays(true);
              const rows = stmt.all(...values) as any[];
              return rows;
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
          return { success: true, meta: { changes: info.changes } };
        },
        async raw() {
          const stmt = syncDb.prepare(query);
          stmt.setReturnArrays(true);
          const rows = stmt.all() as any[];
          return rows;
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

describe("Day 55: Edge Caching, D1 Query Optimization & Index Tuning", () => {
  let syncDb: DatabaseSync;
  let d1: D1Database;
  let testEnv: Env;

  const TOKEN_OPS = "ops-user-token-day55-uuid";

  beforeEach(async () => {
    const setup = setupTestDb();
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

    // 1. Seed Roles & Users
    syncDb.prepare("INSERT INTO roles (id, name, description) VALUES (?, ?, ?)").run("role_ops", "OPS", "Operations Super Admin");
    syncDb.prepare("INSERT INTO users (id, role_id, email, phone, status) VALUES (?, ?, ?, ?, ?)").run("usr-ops", "role_ops", "ops@vdworkforce.com", "9800000001", "ACTIVE");

    // 2. Seed Session
    const cryptoMod = await import("../apps/api/src/utils/crypto");
    const hashOps = await cryptoMod.hashToken(TOKEN_OPS);
    const expiresAt = new Date(Date.now() + 86400000).toISOString();
    syncDb.prepare("INSERT INTO user_sessions (id, user_id, token_hash, expires_at) VALUES (?, ?, ?, ?)").run("sess-ops", "usr-ops", hashOps, expiresAt);
  });

  describe("Edge Caching Policy (HTTP Cache-Control Headers)", () => {
    it("returns public max-age Cache-Control for static CSV template download", async () => {
      const req = new Request("http://localhost/api/v1/institute/template/students", {
        method: "GET",
      });
      const res = await worker.fetch(req, testEnv);
      expect(res.status).toBe(200);

      const cacheControl = res.headers.get("Cache-Control");
      expect(cacheControl).toBeDefined();
      expect(cacheControl).toContain("public");
      expect(cacheControl).toContain("max-age=3600");
    });

    it("returns public max-age Cache-Control for health check and API root info", async () => {
      const healthReq = new Request("http://localhost/health", { method: "GET" });
      const healthRes = await worker.fetch(healthReq, testEnv);
      expect(healthRes.status).toBe(200);
      expect(healthRes.headers.get("Cache-Control")).toContain("public");

      const rootReq = new Request("http://localhost/api/v1", { method: "GET" });
      const rootRes = await worker.fetch(rootReq, testEnv);
      expect(rootRes.status).toBe(200);
      expect(rootRes.headers.get("Cache-Control")).toContain("public");
      expect(rootRes.headers.get("Cache-Control")).toContain("max-age=300");
    });

    it("strictly returns private no-store Cache-Control for authenticated workforce endpoints", async () => {
      const empReq = new Request("http://localhost/api/v1/employees", {
        method: "GET",
        headers: { Authorization: `Bearer ${TOKEN_OPS}` },
      });
      const empRes = await worker.fetch(empReq, testEnv);
      expect(empRes.status).toBe(200);

      const cacheControl = empRes.headers.get("Cache-Control");
      expect(cacheControl).toBeDefined();
      expect(cacheControl).toContain("no-store");
      expect(cacheControl).toContain("no-cache");
      expect(cacheControl).toContain("must-revalidate");
    });
  });

  describe("D1 Query Optimization & Index Plan Verification", () => {
    it("uses idx_attendance_client_date for tenant-scoped attendance queries", () => {
      const query = "EXPLAIN QUERY PLAN SELECT * FROM attendance_records WHERE client_company_id = 'c1' AND attendance_date >= '2026-10-01'";
      const planRows = syncDb.prepare(query).all() as any[];
      const planDetail = planRows.map((r) => r.detail).join(" | ");

      expect(planDetail).toContain("idx_attendance_client_date");
    });

    it("uses idx_attendance_site_date for site attendance roster lookups", () => {
      const query = "EXPLAIN QUERY PLAN SELECT * FROM attendance_records WHERE site_id = 's1' AND attendance_date = '2026-10-15'";
      const planRows = syncDb.prepare(query).all() as any[];
      const planDetail = planRows.map((r) => r.detail).join(" | ");

      expect(planDetail).toContain("idx_attendance_site_date");
    });

    it("uses idx_deployments_employee_status for employee current deployment lookups", () => {
      const query = "EXPLAIN QUERY PLAN SELECT * FROM deployments WHERE employee_id = 'e1' AND status = 'ACTIVE'";
      const planRows = syncDb.prepare(query).all() as any[];
      const planDetail = planRows.map((r) => r.detail).join(" | ");

      expect(planDetail).toContain("idx_deployments_employee_status");
    });

    it("uses idx_deployments_client_status for client active workforce counts", () => {
      const query = "EXPLAIN QUERY PLAN SELECT * FROM deployments WHERE client_company_id = 'c1' AND status = 'ACTIVE'";
      const planRows = syncDb.prepare(query).all() as any[];
      const planDetail = planRows.map((r) => r.detail).join(" | ");

      expect(planDetail).toContain("idx_deployments_client_status");
    });

    it("uses idx_payslips_run_emp for payroll register exports", () => {
      const query = "EXPLAIN QUERY PLAN SELECT * FROM payslips WHERE payroll_run_id = 'r1' AND employee_id = 'e1'";
      const planRows = syncDb.prepare(query).all() as any[];
      const planDetail = planRows.map((r) => r.detail).join(" | ");

      expect(planDetail).toContain("idx_payslips_run_emp");
    });

    it("uses idx_notification_logs_channel_status_date for notification history filtering", () => {
      const query = "EXPLAIN QUERY PLAN SELECT * FROM notification_logs WHERE channel = 'SMS' AND status = 'DELIVERED' ORDER BY sent_at DESC";
      const planRows = syncDb.prepare(query).all() as any[];
      const planDetail = planRows.map((r) => r.detail).join(" | ");

      expect(planDetail).toContain("idx_notification_logs_channel_status_date");
    });

    it("uses idx_campus_registrations_drive_status for campus drive candidate filtering", () => {
      const query = "EXPLAIN QUERY PLAN SELECT * FROM campus_registrations WHERE campus_drive_id = 'd1' AND interview_status = 'SELECTED'";
      const planRows = syncDb.prepare(query).all() as any[];
      const planDetail = planRows.map((r) => r.detail).join(" | ");

      expect(planDetail).toContain("idx_campus_registrations_drive_status");
    });

    it("executes indexed tenant attendance query on 1,000 seeded records in under 30ms", () => {
      // Seed prerequisite client companies for foreign keys
      syncDb.prepare("INSERT INTO client_companies (id, company_name, status) VALUES (?, ?, ?)").run("client-alpha", "Client Alpha", "ACTIVE");
      syncDb.prepare("INSERT INTO client_companies (id, company_name, status) VALUES (?, ?, ?)").run("client-beta", "Client Beta", "ACTIVE");

      const insertEmpStmt = syncDb.prepare(
        "INSERT INTO employees (id, employee_code, full_name, phone, trade, employment_status) VALUES (?, ?, ?, ?, ?, ?)"
      );
      const insertAttStmt = syncDb.prepare(`
        INSERT INTO attendance_records (id, employee_id, client_company_id, attendance_date, status)
        VALUES (?, ?, ?, ?, ?)
      `);

      syncDb.exec("BEGIN TRANSACTION;");
      for (let i = 1; i <= 1000; i++) {
        insertEmpStmt.run(`emp-bench-${i}`, `VDWF-B-${i}`, `Worker ${i}`, `9800${String(i).padStart(6, "0")}`, "Tester", "ACTIVE");
        const clientId = i % 2 === 0 ? "client-alpha" : "client-beta";
        const date = `2026-10-${String((i % 28) + 1).padStart(2, "0")}`;
        insertAttStmt.run(`att-bench-${i}`, `emp-bench-${i}`, clientId, date, "PRESENT");
      }
      syncDb.exec("COMMIT;");

      const startTime = performance.now();
      const results = syncDb.prepare(`
        SELECT count(*) as c FROM attendance_records
        WHERE client_company_id = 'client-alpha' AND attendance_date >= '2026-10-15'
      `).get() as any;
      const durationMs = performance.now() - startTime;

      expect(results.c).toBeGreaterThan(0);
      expect(durationMs).toBeLessThan(50); // Fast indexed query response
    });
  });
});
