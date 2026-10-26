import { describe, it, expect, beforeEach } from "vitest";
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import { D1Database } from "@vd/database";
import worker, { Env } from "../apps/api/src/index";
import { sanitizeCsvCell, toCsvString } from "../apps/api/src/services/export.service";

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

describe("Day 52: Bulk Data Import / Export Utilities", () => {
  let syncDb: DatabaseSync;
  let d1: D1Database;
  let testEnv: Env;

  const TOKEN_OPS = "ops-user-token-secret-uuid";
  const TOKEN_CLIENT_TATA = "client-tata-token-secret-uuid";
  const TOKEN_EMPLOYEE = "emp-token-secret-uuid";

  const CLIENT_TATA_ID = "c0000000-0000-0000-0000-000000000001";
  const CLIENT_RIL_ID = "c0000000-0000-0000-0000-000000000002";

  const SITE_TATA_ID = "s0000000-0000-0000-0000-000000000001";
  const SITE_RIL_ID = "s0000000-0000-0000-0000-000000000002";

  const EMP_TATA_ID = "e0000000-0000-0000-0000-000000000001";
  const EMP_RIL_ID = "e0000000-0000-0000-0000-000000000002";

  const PERIOD_ID = "p0000000-0000-0000-0000-000000000001";
  const RUN_ID = "r0000000-0000-0000-0000-000000000001";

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

    // 1. Seed Roles
    syncDb.prepare("INSERT INTO roles (id, name, description) VALUES (?, ?, ?)").run("role_ops", "OPS", "Operations Super Admin");
    syncDb.prepare("INSERT INTO roles (id, name, description) VALUES (?, ?, ?)").run("role_client", "CLIENT", "Client Portal User");
    syncDb.prepare("INSERT INTO roles (id, name, description) VALUES (?, ?, ?)").run("role_emp", "EMPLOYEE", "Field Worker");

    // 2. Seed Client Companies
    syncDb.prepare(
      "INSERT INTO client_companies (id, company_name, contract_reference, status) VALUES (?, ?, ?, ?)",
    ).run(CLIENT_TATA_ID, "Tata Motors Ltd", "TATA-MOTORS", "ACTIVE");

    syncDb.prepare(
      "INSERT INTO client_companies (id, company_name, contract_reference, status) VALUES (?, ?, ?, ?)",
    ).run(CLIENT_RIL_ID, "Reliance Industries Ltd", "RELIANCE-IND", "ACTIVE");

    // 3. Seed Users
    syncDb.prepare(
      "INSERT INTO users (id, role_id, email, phone, status) VALUES (?, ?, ?, ?, ?)",
    ).run("usr-ops", "role_ops", "ops@vdworkforce.com", "9800000001", "ACTIVE");

    syncDb.prepare(
      "INSERT INTO users (id, role_id, client_company_id, email, phone, status) VALUES (?, ?, ?, ?, ?, ?)",
    ).run("usr-client-tata", "role_client", CLIENT_TATA_ID, "manager@tatamotors.com", "9800000002", "ACTIVE");

    syncDb.prepare(
      "INSERT INTO users (id, role_id, email, phone, status) VALUES (?, ?, ?, ?, ?)",
    ).run("usr-emp", "role_emp", "worker@vdworkforce.com", "9800000003", "ACTIVE");

    // 4. Seed User Sessions
    const cryptoMod = await import("../apps/api/src/utils/crypto");
    const hashOps = await cryptoMod.hashToken(TOKEN_OPS);
    const hashClientTata = await cryptoMod.hashToken(TOKEN_CLIENT_TATA);
    const hashEmp = await cryptoMod.hashToken(TOKEN_EMPLOYEE);

    const expiresAt = new Date(Date.now() + 86400000).toISOString();
    syncDb.prepare("INSERT INTO user_sessions (id, user_id, token_hash, expires_at) VALUES (?, ?, ?, ?)").run("sess-ops", "usr-ops", hashOps, expiresAt);
    syncDb.prepare("INSERT INTO user_sessions (id, user_id, token_hash, expires_at) VALUES (?, ?, ?, ?)").run("sess-client", "usr-client-tata", hashClientTata, expiresAt);
    syncDb.prepare("INSERT INTO user_sessions (id, user_id, token_hash, expires_at) VALUES (?, ?, ?, ?)").run("sess-emp", "usr-emp", hashEmp, expiresAt);

    // 5. Seed Sites
    syncDb.prepare("INSERT INTO sites (id, client_company_id, site_name, site_code, address, latitude, longitude, geofence_radius_meters, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)").run(
      SITE_TATA_ID, CLIENT_TATA_ID, "Tata Pune Plant 1", "SITE-TATA-01", "Pimpri Pune", 18.62, 73.81, 150, "ACTIVE",
    );
    syncDb.prepare("INSERT INTO sites (id, client_company_id, site_name, site_code, address, latitude, longitude, geofence_radius_meters, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)").run(
      SITE_RIL_ID, CLIENT_RIL_ID, "RIL Jamnagar Refinery", "SITE-RIL-01", "Jamnagar Gujarat", 22.47, 70.06, 200, "ACTIVE",
    );

    // 6. Seed Employees (Strict Lifelong Master Invariant: NO client_company_id on employees table)
    syncDb.prepare(`
      INSERT INTO employees (
        id, employee_code, full_name, phone, trade, qualification, experience_years,
        bank_account_number, bank_ifsc_code, pan_reference, uan_reference, esic_reference, employment_status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      EMP_TATA_ID, "VDWF-2026-0001", "Rohan Sharma", "9811111111", "Electrician", "Diploma EE", 3,
      "123456789012", "HDFC0001234", "ABCDE1234F", "100987654321", "31001234560001", "ACTIVE",
    );

    syncDb.prepare(`
      INSERT INTO employees (
        id, employee_code, full_name, phone, trade, qualification, experience_years,
        bank_account_number, bank_ifsc_code, pan_reference, uan_reference, esic_reference, employment_status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      EMP_RIL_ID, "VDWF-2026-0002", "Vikram Rathore", "9822222222", "Fitter", "ITI Fitter", 5,
      "987654321098", "SBIN0005678", "XYZPK9876Q", "100123456789", "31009876540001", "ACTIVE",
    );

    // 7. Seed Attendance records
    syncDb.prepare(`
      INSERT INTO attendance_records (
        id, employee_id, client_company_id, site_id, attendance_date, status,
        first_in_time, last_out_time, total_work_minutes, overtime_minutes
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      "att-001", EMP_TATA_ID, CLIENT_TATA_ID, SITE_TATA_ID, "2026-10-15", "PRESENT",
      "2026-10-15T09:00:00Z", "2026-10-15T18:00:00Z", 540, 60,
    );

    syncDb.prepare(`
      INSERT INTO attendance_records (
        id, employee_id, client_company_id, site_id, attendance_date, status,
        first_in_time, last_out_time, total_work_minutes, overtime_minutes
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      "att-002", EMP_RIL_ID, CLIENT_RIL_ID, SITE_RIL_ID, "2026-10-15", "PRESENT",
      "2026-10-15T08:30:00Z", "2026-10-15T17:30:00Z", 540, 0,
    );

    // 8. Seed Payroll Period, Run and Payslip
    syncDb.prepare(`
      INSERT INTO payroll_periods (id, period_month, period_year, start_date, end_date, total_calendar_days, status)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(PERIOD_ID, 10, 2026, "2026-10-01", "2026-10-31", 31, "FINALIZED");

    syncDb.prepare(`
      INSERT INTO payroll_runs (id, payroll_period_id, run_number, run_type, status, total_employees, total_gross_paise, total_deductions_paise, total_net_paise)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(RUN_ID, PERIOD_ID, 1, "REGULAR", "FINALIZED", 1, 2500000, 211250, 2288750);

    syncDb.prepare(`
      INSERT INTO payslips (
        id, payroll_run_id, employee_id, payable_days, present_days, basic_earned_paise,
        gross_earnings_paise, pf_employee_paise, esic_employee_paise, pt_paise,
        total_deductions_paise, net_payable_paise, payment_status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      "slip-001", RUN_ID, EMP_TATA_ID, 30, 28, 1500000,
      2500000, 180000, 11250, 20000,
      211250, 2288750, "PAID",
    );
  });

  describe("CSV Sanitization and Security (RFC 4180 & Injection Defense)", () => {
    it("sanitizes CSV formula injection characters by prefixing with a single quote", () => {
      expect(sanitizeCsvCell("=CMD|'/C calc'!A0")).toBe("'=CMD|'/C calc'!A0");
      expect(sanitizeCsvCell("+cmd")).toBe("'+cmd");
      expect(sanitizeCsvCell("-50")).toBe("'-50");
      expect(sanitizeCsvCell("@SUM(A1:A10)")).toBe("'@SUM(A1:A10)");
      expect(sanitizeCsvCell("\tmalicious")).toBe("'\tmalicious");
      expect(sanitizeCsvCell("\rmalicious")).toBe("\"'\rmalicious\"");
    });

    it("escapes quotes, commas, and newlines according to RFC 4180", () => {
      expect(sanitizeCsvCell('Hello "World"')).toBe('"Hello ""World"""');
      expect(sanitizeCsvCell("Mumbai, Maharashtra")).toBe('"Mumbai, Maharashtra"');
      expect(sanitizeCsvCell("Line 1\nLine 2")).toBe('"Line 1\nLine 2"');
      expect(sanitizeCsvCell(null)).toBe("");
      expect(sanitizeCsvCell(undefined)).toBe("");
    });

    it("formats 2D arrays into standard RFC 4180 CRLF rows", () => {
      const headers = ["Name", "City", "Formula"];
      const rows = [
        ["Alice", "Pune", "=1+1"],
        ['Bob "The Builder"', "Mumbai, MH", "Normal"],
      ];
      const csv = toCsvString(headers, rows);
      expect(csv).toContain("Name,City,Formula\r\n");
      expect(csv).toContain("Alice,Pune,'=1+1\r\n");
      expect(csv).toContain('"Bob ""The Builder""","Mumbai, MH",Normal\r\n');
    });
  });

  describe("Employee Master Export (GET /api/v1/ops/export/employees)", () => {
    it("exports complete employee roster for OPS with PII masking and audit log", async () => {
      const req = new Request("http://localhost/api/v1/ops/export/employees", {
        method: "GET",
        headers: { Authorization: `Bearer ${TOKEN_OPS}` },
      });

      const res = await worker.fetch(req, testEnv);
      expect(res.status).toBe(200);
      expect(res.headers.get("Content-Type")).toContain("text/csv");
      expect(res.headers.get("Content-Disposition")).toContain('attachment; filename="employee_master_export.csv"');

      const csv = await res.text();
      expect(csv).toContain("Employee Code,Full Name,Phone,Trade,Qualification");
      expect(csv).toContain("VDWF-2026-0001,Rohan Sharma");
      expect(csv).toContain("VDWF-2026-0002,Vikram Rathore");

      // Verify PII is masked (PAN and Bank Account)
      expect(csv).not.toContain("123456789012"); // raw bank account
      expect(csv).not.toContain("ABCDE1234F"); // raw PAN
      expect(csv).toContain("XXXXXXXX9012"); // masked bank account
      expect(csv).toContain("XXXXX1234F"); // masked PAN

      // Verify audit log created
      const auditLog = syncDb.prepare("SELECT * FROM audit_logs WHERE action = 'EMPLOYEES_EXPORTED_CSV'").get() as any;
      expect(auditLog).toBeDefined();
      expect(auditLog.actor_role).toBe("OPS");
    });

    it("rejects non-OPS role (CLIENT and EMPLOYEE) with 403 Forbidden", async () => {
      const clientReq = new Request("http://localhost/api/v1/ops/export/employees", {
        method: "GET",
        headers: { Authorization: `Bearer ${TOKEN_CLIENT_TATA}` },
      });
      const clientRes = await worker.fetch(clientReq, testEnv);
      expect(clientRes.status).toBe(403);

      const empReq = new Request("http://localhost/api/v1/ops/export/employees", {
        method: "GET",
        headers: { Authorization: `Bearer ${TOKEN_EMPLOYEE}` },
      });
      const empRes = await worker.fetch(empReq, testEnv);
      expect(empRes.status).toBe(403);
    });
  });

  describe("Attendance Export with Tenant Isolation (GET /api/v1/client/export/attendance)", () => {
    it("exports all attendance records across all companies for OPS role", async () => {
      const req = new Request("http://localhost/api/v1/ops/export/attendance", {
        method: "GET",
        headers: { Authorization: `Bearer ${TOKEN_OPS}` },
      });

      const res = await worker.fetch(req, testEnv);
      expect(res.status).toBe(200);
      const csv = await res.text();
      expect(csv).toContain("VDWF-2026-0001");
      expect(csv).toContain("VDWF-2026-0002");
    });

    it("strictly isolates attendance data for CLIENT role (tenant isolation)", async () => {
      const req = new Request("http://localhost/api/v1/client/export/attendance", {
        method: "GET",
        headers: { Authorization: `Bearer ${TOKEN_CLIENT_TATA}` },
      });

      const res = await worker.fetch(req, testEnv);
      expect(res.status).toBe(200);
      const csv = await res.text();

      // Must include Tata's worker
      expect(csv).toContain("VDWF-2026-0001");
      expect(csv).toContain("Tata Pune Plant 1");

      // Must strictly EXCLUDE Reliance's worker
      expect(csv).not.toContain("VDWF-2026-0002");
      expect(csv).not.toContain("RIL Jamnagar Refinery");
    });
  });

  describe("Payroll Register Export (GET /api/v1/ops/export/payroll)", () => {
    it("exports finalized payroll register converting integer paise to decimal Rupees", async () => {
      const req = new Request(`http://localhost/api/v1/ops/export/payroll?periodId=${PERIOD_ID}`, {
        method: "GET",
        headers: { Authorization: `Bearer ${TOKEN_OPS}` },
      });

      const res = await worker.fetch(req, testEnv);
      expect(res.status).toBe(200);
      expect(res.headers.get("Content-Disposition")).toContain(`attachment; filename="payroll_register_${PERIOD_ID}.csv"`);

      const csv = await res.text();
      expect(csv).toContain("Period,Employee Code,Employee Name,Payable Days,Basic Pay (₹),Gross Earnings (₹)");
      expect(csv).toContain("10/2026,VDWF-2026-0001,Rohan Sharma,30,15000.00,25000.00,1800.00,112.50,200.00,2112.50,22887.50");

      const auditLog = syncDb.prepare("SELECT * FROM audit_logs WHERE action = 'PAYROLL_REGISTER_EXPORTED_CSV'").get() as any;
      expect(auditLog).toBeDefined();
      expect(auditLog.entity_id).toBe(PERIOD_ID);
    });

    it("returns 400 if periodId parameter is omitted", async () => {
      const req = new Request("http://localhost/api/v1/ops/export/payroll", {
        method: "GET",
        headers: { Authorization: `Bearer ${TOKEN_OPS}` },
      });

      const res = await worker.fetch(req, testEnv);
      expect(res.status).toBe(400);
    });

    it("rejects non-OPS users trying to export central payroll register", async () => {
      const req = new Request(`http://localhost/api/v1/ops/export/payroll?periodId=${PERIOD_ID}`, {
        method: "GET",
        headers: { Authorization: `Bearer ${TOKEN_CLIENT_TATA}` },
      });

      const res = await worker.fetch(req, testEnv);
      expect(res.status).toBe(403);
    });
  });
});
