import { describe, it, expect, beforeEach } from "vitest";
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import { D1Database } from "@vd/database";
import worker, {
  hashToken,
  hashPassword,
  Env,
} from "../apps/api/src/index";
import {
  renderPayrollConfigView,
  renderEmployeeSalaryStructureView,
  renderAssignSalaryStructureModal,
} from "../apps/web/src/components/payroll";

/**
 * Creates an in-memory SQLite database initialized with all migrations up to Day 31 (0016).
 */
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
                success: true,
                meta: {
                  changes: Number(info.changes),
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
      return { count: 1, duration: 0 };
    },
  } as unknown as D1Database;

  return { syncDb, d1 };
}

describe("Day 31: Editable Payroll Configuration & Salary Structure in Employee Master", () => {
  let syncDb: DatabaseSync;
  let d1: D1Database;
  let env: Env;

  const opsToken = "test-token-ops-day31-1234567890";
  const clientToken = "test-token-client-day31-1234567890";
  const empToken = "test-token-emp-day31-1234567890";

  const clientAId = "00000000-0000-4000-8000-000000000101";
  const empId = "00000000-0000-4000-8000-000000000201";

  beforeEach(async () => {
    const dbSetup = setupTestDb();
    syncDb = dbSetup.syncDb;
    d1 = dbSetup.d1;

    env = {
      DB: d1,
      JWT_SECRET: "test-jwt-secret-key-32-bytes-minimum-size!!",
      ENVIRONMENT: "test",
    };

    const nowIso = new Date().toISOString();
    const expiresIso = new Date(Date.now() + 86400000).toISOString();

    // 1. Roles
    syncDb.exec(`
      INSERT INTO roles (id, name, description) VALUES
        ('role-ops', 'OPS', 'Operations Staff'),
        ('role-client', 'CLIENT', 'Corporate Client Representative'),
        ('role-employee', 'EMPLOYEE', 'Workforce Field Employee');
    `);

    // 2. Client Company
    syncDb.exec(`
      INSERT INTO client_companies (id, company_name, trade_name, status, punch_policy, created_at, updated_at)
      VALUES ('${clientAId}', 'Tata Precision Ltd', 'Tata Precision', 'ACTIVE', 'GPS', '${nowIso}', '${nowIso}');
    `);

    // 3. Employee Master (Lifelong Employee Master Invariant: NO client_company_id column)
    syncDb.exec(`
      INSERT INTO employees (id, employee_code, full_name, phone, trade, employment_status, created_at, updated_at)
      VALUES ('${empId}', 'VDWF-2026-0001', 'Anand Verma', '+919876543210', 'CNC Operator', 'ACTIVE', '${nowIso}', '${nowIso}');
    `);

    // 4. Users and Sessions
    const passwordHash = await hashPassword("ValidPassword123!");

    // Ops user
    syncDb.exec(`
      INSERT INTO users (id, role_id, email, password_hash, status, created_at, updated_at)
      VALUES ('user-ops-day31', 'role-ops', 'ops@vdworkforce.com', '${passwordHash}', 'ACTIVE', '${nowIso}', '${nowIso}');
    `);
    const opsHash = await hashToken(opsToken);
    syncDb.exec(`
      INSERT INTO user_sessions (id, user_id, token_hash, expires_at, created_at, last_active_at)
      VALUES ('sess-ops-day31', 'user-ops-day31', '${opsHash}', '${expiresIso}', '${nowIso}', '${nowIso}');
    `);

    // Client user
    syncDb.exec(`
      INSERT INTO users (id, role_id, client_company_id, email, password_hash, status, created_at, updated_at)
      VALUES ('user-client-day31', 'role-client', '${clientAId}', 'client@tataprecision.com', '${passwordHash}', 'ACTIVE', '${nowIso}', '${nowIso}');
    `);
    const clientHash = await hashToken(clientToken);
    syncDb.exec(`
      INSERT INTO user_sessions (id, user_id, token_hash, expires_at, created_at, last_active_at)
      VALUES ('sess-client-day31', 'user-client-day31', '${clientHash}', '${expiresIso}', '${nowIso}', '${nowIso}');
    `);

    // Employee user
    syncDb.exec(`
      INSERT INTO users (id, role_id, employee_id, email, password_hash, status, created_at, updated_at)
      VALUES ('user-emp-day31', 'role-employee', '${empId}', 'anand@vdworkforce.com', '${passwordHash}', 'ACTIVE', '${nowIso}', '${nowIso}');
    `);
    const empHash = await hashToken(empToken);
    syncDb.exec(`
      INSERT INTO user_sessions (id, user_id, token_hash, expires_at, created_at, last_active_at)
      VALUES ('sess-emp-day31', 'user-emp-day31', '${empHash}', '${expiresIso}', '${nowIso}', '${nowIso}');
    `);
  });

  it("1. Retrieves default editable payroll configuration with statutory rates and ceilings in integer paise", async () => {
    const res = await worker.fetch(
      new Request("http://localhost/api/v1/ops/payroll/config", {
        method: "GET",
        headers: { Authorization: `Bearer ${opsToken}` },
      }),
      env,
    );

    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    expect(body.success).toBe(true);
    expect(body.data.payCycleStartDay).toBe(1);
    expect(body.data.payCycleEndDay).toBe(31);
    expect(body.data.payableDaysMode).toBe("CALENDAR_DAYS");
    expect(body.data.pfEmployeePercent).toBe(12.0);
    expect(body.data.pfEmployerPercent).toBe(12.0);
    expect(body.data.pfWageCeilingPaise).toBe(1500000); // ₹15,000 ceiling
    expect(body.data.esicEmployeePercent).toBe(0.75);
    expect(body.data.esicEmployerPercent).toBe(3.25);
    expect(body.data.esicWageCeilingPaise).toBe(2100000); // ₹21,000 ceiling
    expect(body.data.otMultiplier).toBe(2.0);
  });

  it("2. Updates payroll configuration policy and writes immutable audit log entry", async () => {
    const updatePayload = {
      name: "Custom 26-Day Manufacturing Policy",
      payCycleStartDay: 26,
      payCycleEndDay: 25,
      payableDaysMode: "FIXED_26",
      otMultiplier: 2.0,
      pfEmployeePercent: 12.0,
      pfEmployerPercent: 12.0,
      pfWageCeilingPaise: 1800000, // Updated to ₹18,000 ceiling
      esicEmployeePercent: 0.75,
      esicEmployerPercent: 3.25,
      esicWageCeilingPaise: 2500000, // Updated to ₹25,000 ceiling
    };

    const res = await worker.fetch(
      new Request("http://localhost/api/v1/ops/payroll/config", {
        method: "PUT",
        headers: {
          Authorization: `Bearer ${opsToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(updatePayload),
      }),
      env,
    );

    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    expect(body.success).toBe(true);
    expect(body.data.name).toBe("Custom 26-Day Manufacturing Policy");
    expect(body.data.payCycleStartDay).toBe(26);
    expect(body.data.payCycleEndDay).toBe(25);
    expect(body.data.payableDaysMode).toBe("FIXED_26");
    expect(body.data.pfWageCeilingPaise).toBe(1800000);
    expect(body.data.esicWageCeilingPaise).toBe(2500000);

    // Verify audit log
    const audits = syncDb
      .prepare("SELECT * FROM audit_logs WHERE entity_type = 'PAYROLL_CONFIGURATION'")
      .all();
    expect(audits.length).toBeGreaterThanOrEqual(1);
    const audit = audits[0] as any;
    expect(audit.action).toBe("PAYROLL_CONFIG_UPDATED");
    expect(audit.reason).toContain("pay cycle 26-25");
  });

  it("3. Rejects payroll configuration update with invalid input (e.g. invalid cycle day)", async () => {
    const invalidPayload = {
      payCycleStartDay: 35, // Invalid day of month
    };

    const res = await worker.fetch(
      new Request("http://localhost/api/v1/ops/payroll/config", {
        method: "PUT",
        headers: {
          Authorization: `Bearer ${opsToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(invalidPayload),
      }),
      env,
    );

    expect(res.status).toBe(400);
    const body = (await res.json()) as any;
    expect(body.success).toBe(false);
  });

  it("4. Prevents unauthorized client role from accessing or modifying payroll configuration", async () => {
    const res = await worker.fetch(
      new Request("http://localhost/api/v1/ops/payroll/config", {
        method: "GET",
        headers: { Authorization: `Bearer ${clientToken}` },
      }),
      env,
    );

    expect(res.status).toBe(403);
  });

  it("5. Assigns salary structure to employee in Employee Master and computes integer paise gross pay", async () => {
    const payload = {
      effectiveFrom: "2026-10-01",
      baseSalaryPaise: 1800000, // ₹18,000.00
      hraPaise: 500000,        // ₹5,000.00
      conveyancePaise: 200000, // ₹2,000.00
      specialAllowancePaise: 150000, // ₹1,500.00
      pfApplicable: true,
      esicApplicable: true,
      ptApplicable: true,
    };

    const res = await worker.fetch(
      new Request(`http://localhost/api/v1/employees/${empId}/salary-structure`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${opsToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      }),
      env,
    );

    expect(res.status).toBe(201);
    const body = (await res.json()) as any;
    expect(body.success).toBe(true);
    expect(body.data.employeeId).toBe(empId);
    expect(body.data.baseSalaryPaise).toBe(1800000);
    expect(body.data.hraPaise).toBe(500000);
    expect(body.data.conveyancePaise).toBe(200000);
    expect(body.data.specialAllowancePaise).toBe(150000);
    // Gross = 1800000 + 500000 + 200000 + 150000 = 2650000 paise (₹26,500.00)
    expect(body.data.grossSalaryPaise).toBe(2650000);
    expect(body.data.status).toBe("ACTIVE");
    expect(body.data.effectiveFrom).toBe("2026-10-01");

    // Check audit log
    const audits = syncDb
      .prepare("SELECT * FROM audit_logs WHERE entity_type = 'EMPLOYEE' AND entity_id = ?")
      .all(empId);
    expect(audits.length).toBeGreaterThanOrEqual(1);
    const salaryAudit = audits.find((a: any) => a.action === "SALARY_STRUCTURE_ASSIGNED") as any;
    expect(salaryAudit).toBeDefined();
    expect(salaryAudit.reason).toContain("Gross ₹26500.00");
  });

  it("6. Supersedes previously active salary structure when a new structure revision is assigned", async () => {
    // 1. Initial salary assignment
    await worker.fetch(
      new Request(`http://localhost/api/v1/employees/${empId}/salary-structure`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${opsToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          effectiveFrom: "2026-01-01",
          baseSalaryPaise: 1500000,
          hraPaise: 300000,
        }),
      }),
      env,
    );

    // 2. Revised salary assignment
    const reviseRes = await worker.fetch(
      new Request(`http://localhost/api/v1/employees/${empId}/salary-structure`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${opsToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          effectiveFrom: "2026-10-01",
          baseSalaryPaise: 2000000,
          hraPaise: 400000,
        }),
      }),
      env,
    );
    expect(reviseRes.status).toBe(201);

    // 3. Query salary structure
    const queryRes = await worker.fetch(
      new Request(`http://localhost/api/v1/employees/${empId}/salary-structure`, {
        method: "GET",
        headers: { Authorization: `Bearer ${opsToken}` },
      }),
      env,
    );
    expect(queryRes.status).toBe(200);
    const queryBody = (await queryRes.json()) as any;
    expect(queryBody.data.activeStructure).toBeDefined();
    expect(queryBody.data.activeStructure.baseSalaryPaise).toBe(2000000);
    expect(queryBody.data.activeStructure.status).toBe("ACTIVE");

    // History should have 2 records, with the older one SUPERSEDED
    expect(queryBody.data.history.length).toBe(2);
    const superseded = queryBody.data.history.find((s: any) => s.status === "SUPERSEDED");
    expect(superseded).toBeDefined();
    expect(superseded.baseSalaryPaise).toBe(1500000);
    expect(superseded.effectiveTo).toBe("2026-10-01");
  });

  it("7. Preserves Lifelong Employee Master Invariant: employees table has NO client_company_id", () => {
    const tableInfo = syncDb.prepare("PRAGMA table_info(employees)").all() as Array<{ name: string }>;
    const columnNames = tableInfo.map((c) => c.name);
    expect(columnNames).not.toContain("client_company_id");
  });

  it("8. Renders UI screens for Payroll Configuration and Employee Salary Structure without throwing", () => {
    const mockConfig: any = {
      id: "conf-1",
      name: "Standard Policy",
      payCycleStartDay: 1,
      payCycleEndDay: 31,
      payableDaysMode: "CALENDAR_DAYS",
      workHoursPerDay: 8.0,
      otMultiplier: 2.0,
      pfEmployeePercent: 12.0,
      pfEmployerPercent: 12.0,
      pfWageCeilingPaise: 1500000,
      esicEmployeePercent: 0.75,
      esicEmployerPercent: 3.25,
      esicWageCeilingPaise: 2100000,
    };

    const configHtml = renderPayrollConfigView({ config: mockConfig });
    expect(configHtml).toContain("Payroll Engine Configuration");
    expect(configHtml).toContain("Calendar Days in Month (28-31)");

    const mockStructure: any = {
      id: "ss-1",
      employeeId: empId,
      effectiveFrom: "2026-10-01",
      baseSalaryPaise: 1800000,
      hraPaise: 500000,
      conveyancePaise: 200000,
      specialAllowancePaise: 150000,
      grossSalaryPaise: 2650000,
      pfApplicable: true,
      esicApplicable: true,
      ptApplicable: true,
      status: "ACTIVE",
    };

    const structureHtml = renderEmployeeSalaryStructureView({
      employee: {
        id: empId,
        employeeCode: "VDWF-2026-0001",
        fullName: "Anand Verma",
        trade: "CNC Operator",
      },
      activeStructure: mockStructure,
      history: [mockStructure],
    });

    expect(structureHtml).toContain("Anand Verma");
    expect(structureHtml).toContain("ACTIVE STRUCTURE");
    expect(structureHtml).toContain("Salary Structure Revision History");

    const modalHtml = renderAssignSalaryStructureModal({
      employeeId: empId,
      employeeName: "Anand Verma",
    });
    expect(modalHtml).toContain("Assign Salary Structure");
    expect(modalHtml).toContain("Basic Pay (Paise)");
  });
});
