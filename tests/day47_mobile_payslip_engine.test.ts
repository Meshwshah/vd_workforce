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

/**
 * Creates an in-memory SQLite database initialized with all migrations up to Day 47.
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
              stmt.setReturnArrays(true);
              return stmt.all(...values);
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
    dump() {
      throw new Error("dump not implemented in mock");
    },
  };

  return { syncDb, d1 };
}

describe("Day 47: Mobile Payslip Viewing & PDF Download Backend Engine", () => {
  let env: Env;
  let syncDb: DatabaseSync;

  const emp1Id = "emp-d47-01";
  const emp2Id = "emp-d47-02";
  const emp1Token = "d47_emp1_token";
  const emp2Token = "d47_emp2_token";
  const opsToken = "d47_ops_token";

  const clientCompanyId = "client-d47-01";
  const siteId = "site-d47-01";
  const periodId = "period-d47-10";
  const runId = "run-d47-10";
  const payslip1Id = "pslip-d47-01";
  const payslip2Id = "pslip-d47-02";

  beforeEach(async () => {
    const dbSetup = setupTestDb();
    syncDb = dbSetup.syncDb;

    env = {
      DB: dbSetup.d1,
      JWT_SECRET: "test-jwt-secret-at-least-32-chars-long!",
      ENVIRONMENT: "test",
    } as unknown as Env;

    const nowIso = new Date().toISOString();
    const expiresIso = new Date(Date.now() + 86400000).toISOString();
    const tokenHash1 = await hashToken(emp1Token);
    const tokenHash2 = await hashToken(emp2Token);
    const opsHash = await hashToken(opsToken);
    const passHash = await hashPassword("SecurePass123!");

    // 1. Roles
    syncDb.exec(`
      INSERT INTO roles (id, name, description) VALUES
        ('role-ops', 'OPS', 'Operations Admin'),
        ('role-employee', 'EMPLOYEE', 'Workforce Field Worker');
    `);

    // 2. Client Company & Worksite
    syncDb.exec(`
      INSERT INTO client_companies (id, company_name, status, punch_policy)
      VALUES ('${clientCompanyId}', 'L&T Infrastructure', 'ACTIVE', 'GPS');

      INSERT INTO sites (
        id, client_company_id, site_name, site_code, latitude, longitude,
        geofence_radius_meters, punch_policy, status
      ) VALUES (
        '${siteId}', '${clientCompanyId}', 'Metro Pier 42', 'SITE-ML3',
        19.0760, 72.8777, 100, 'GPS', 'ACTIVE'
      );
    `);

    // 3. Employees (Lifelong invariant: No client_company_id!)
    syncDb.exec(`
      INSERT INTO employees (
        id, employee_code, full_name, phone, trade, bank_account_number,
        bank_ifsc_code, pan_reference, uan_reference, esic_reference,
        employment_status, created_at, updated_at
      ) VALUES
      (
        '${emp1Id}', 'VDWF-2026-0046', 'Ramesh Patel', '+919876543210', 'Fitter',
        '987654321012', 'SBIN0001234', 'ABCDE1234F', '100987654321', '31234567890123456',
        'ACTIVE', '${nowIso}', '${nowIso}'
      ),
      (
        '${emp2Id}', 'VDWF-2026-0047', 'Suresh Kumar', '+919876543211', 'Welder',
        '123456789098', 'HDFC0001234', 'FGHIJ5678K', '100987654322', '31234567890123457',
        'ACTIVE', '${nowIso}', '${nowIso}'
      );
    `);

    // 4. Users and User Sessions
    syncDb.exec(`
      INSERT INTO users (id, role_id, employee_id, email, password_hash, status, created_at, updated_at)
      VALUES
        ('usr-emp-47-1', 'role-employee', '${emp1Id}', 'ramesh.d47@example.com', '${passHash}', 'ACTIVE', '${nowIso}', '${nowIso}'),
        ('usr-emp-47-2', 'role-employee', '${emp2Id}', 'suresh.d47@example.com', '${passHash}', 'ACTIVE', '${nowIso}', '${nowIso}'),
        ('usr-ops-47-1', 'role-ops', NULL, 'ops.d47@example.com', '${passHash}', 'ACTIVE', '${nowIso}', '${nowIso}');

      INSERT INTO user_sessions (id, user_id, token_hash, expires_at, created_at, last_active_at)
      VALUES
        ('sess-d47-01', 'usr-emp-47-1', '${tokenHash1}', '${expiresIso}', '${nowIso}', '${nowIso}'),
        ('sess-d47-02', 'usr-emp-47-2', '${tokenHash2}', '${expiresIso}', '${nowIso}', '${nowIso}'),
        ('sess-d47-03', 'usr-ops-47-1', '${opsHash}', '${expiresIso}', '${nowIso}', '${nowIso}');
    `);

    // 5. Active Deployments
    syncDb.exec(`
      INSERT INTO deployments (
        id, employee_id, client_company_id, site_id, trade, billing_rate_paise,
        start_date, status
      ) VALUES
      (
        'dep-d47-01', '${emp1Id}', '${clientCompanyId}', '${siteId}', 'Fitter',
        2500000, '2026-01-01', 'ACTIVE'
      ),
      (
        'dep-d47-02', '${emp2Id}', '${clientCompanyId}', '${siteId}', 'Welder',
        2400000, '2026-01-01', 'ACTIVE'
      );
    `);

    // 6. Payroll Period and Payroll Run
    syncDb.exec(`
      INSERT INTO payroll_periods (
        id, period_month, period_year, start_date, end_date,
        total_calendar_days, status
      ) VALUES (
        '${periodId}', 10, 2026, '2026-10-01', '2026-10-31',
        31, 'OPEN'
      );

      INSERT INTO payroll_runs (
        id, payroll_period_id, run_number, run_type, status,
        total_employees, total_gross_paise, total_deductions_paise, total_net_paise
      ) VALUES (
        '${runId}', '${periodId}', 1, 'REGULAR', 'FINALIZED',
        2, 6000000, 500000, 5500000
      );
    `);

    // 7. Payslips for Workers (100% Integer Paise math)
    syncDb.exec(`
      INSERT INTO payslips (
        id, payroll_run_id, employee_id, payable_days, present_days,
        paid_leave_days, absent_days, ot_hours, basic_earned_paise,
        hra_earned_paise, conveyance_earned_paise, special_allowance_earned_paise,
        ot_pay_paise, bonus_paise, gross_earnings_paise, pf_employee_paise,
        pf_employer_paise, esic_employee_paise, esic_employer_paise, pt_paise,
        lwf_paise, lwf_employer_paise, advances_deduction_paise,
        other_deductions_paise, total_deductions_paise, net_payable_paise,
        payment_status, created_at, updated_at
      ) VALUES
      (
        '${payslip1Id}', '${runId}', '${emp1Id}', 26.0, 24.0, 2.0, 0.0, 10.0,
        1800000, 720000, 160000, 120000, 200000, 0, 3000000,
        180000, 180000, 22500, 97500, 20000, 2000, 4000, 0, 0,
        224500, 2775500, 'PAID', '${nowIso}', '${nowIso}'
      ),
      (
        '${payslip2Id}', '${runId}', '${emp2Id}', 25.0, 25.0, 0.0, 1.0, 0.0,
        1500000, 600000, 150000, 100000, 0, 0, 2350000,
        180000, 180000, 17625, 76375, 20000, 2000, 4000, 0, 0,
        219625, 2130375, 'PAID', '${nowIso}', '${nowIso}'
      );
    `);
  });

  it("1. GET /api/v1/employee/payslips retrieves monthly payslips for authenticated employee", async () => {
    const req = new Request("http://localhost/api/v1/employee/payslips", {
      headers: { Authorization: `Bearer ${emp1Token}` },
    });
    const res = await worker.fetch(req, env);
    expect(res.status).toBe(200);

    const body = (await res.json()) as any;
    expect(body.success).toBe(true);
    expect(Array.isArray(body.data)).toBe(true);
    expect(body.data.length).toBe(1);

    const slip = body.data[0];
    expect(slip.id).toBe(payslip1Id);
    expect(slip.periodMonth).toBe(10);
    expect(slip.periodYear).toBe(2026);
    expect(slip.periodName).toBe("October 2026");
    expect(slip.grossEarningsPaise).toBe(3000000);
    expect(slip.totalDeductionsPaise).toBe(224500);
    expect(slip.netPayablePaise).toBe(2775500);
    expect(slip.paymentStatus).toBe("PAID");
  });

  it("2. GET /api/v1/employee/payslips/:id returns itemized breakdown and masked PII", async () => {
    const req = new Request(`http://localhost/api/v1/employee/payslips/${payslip1Id}`, {
      headers: { Authorization: `Bearer ${emp1Token}` },
    });
    const res = await worker.fetch(req, env);
    expect(res.status).toBe(200);

    const body = (await res.json()) as any;
    expect(body.success).toBe(true);

    const d = body.data;
    expect(d.payslipId).toBe(payslip1Id);
    expect(d.fullName).toBe("Ramesh Patel");
    expect(d.employeeCode).toBe("VDWF-2026-0046");
    expect(d.clientCompanyName).toBe("L&T Infrastructure");
    expect(d.siteName).toBe("Metro Pier 42");

    // Masked PII
    expect(d.bankAccountNumberMasked).toBe("XXXXXXXX1012");
    expect(d.panReferenceMasked).toBe("XXXXXX234F");
    expect(d.uanReference).toBe("100987654321");

    // Earnings
    expect(d.earnings.basicPaise).toBe(1800000);
    expect(d.earnings.hraPaise).toBe(720000);
    expect(d.earnings.otPayPaise).toBe(200000);
    expect(d.earnings.totalGrossPaise).toBe(3000000);

    // Deductions
    expect(d.deductions.pfEmployeePaise).toBe(180000);
    expect(d.deductions.esicEmployeePaise).toBe(22500);
    expect(d.deductions.ptPaise).toBe(20000);
    expect(d.deductions.totalDeductionsPaise).toBe(224500);

    // Net Pay & Words
    expect(d.netPayablePaise).toBe(2775500);
    expect(d.netPayableRupeesWords).toBe("Rupees Twenty-Seven Thousand Seven Hundred Fifty-Five Only");
  });

  it("3. GET /api/v1/employee/payslips/:id/download returns print-ready HTML document", async () => {
    const req = new Request(`http://localhost/api/v1/employee/payslips/${payslip1Id}/download`, {
      headers: { Authorization: `Bearer ${emp1Token}` },
    });
    const res = await worker.fetch(req, env);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/html");
    expect(res.headers.get("content-disposition")).toContain("Payslip_VDWF-2026-0046_2026_10.html");

    const html = await res.text();
    expect(html).toContain("VD Workforce Private Limited");
    expect(html).toContain("Salary Slip &bull; October 2026");
    expect(html).toContain("VDWF-2026-0046");
    expect(html).toContain("Ramesh Patel");
    expect(html).toContain("₹27,755.00");
  });

  it("4. Cross-employee isolation: Employee A cannot view or download Employee B's payslip", async () => {
    // Employee 1 attempts to view Employee 2's payslip -> 403 Forbidden
    const detailReq = new Request(`http://localhost/api/v1/employee/payslips/${payslip2Id}`, {
      headers: { Authorization: `Bearer ${emp1Token}` },
    });
    const detailRes = await worker.fetch(detailReq, env);
    expect(detailRes.status).toBe(403);

    // Employee 1 attempts to download Employee 2's payslip -> 403 Forbidden
    const downloadReq = new Request(`http://localhost/api/v1/employee/payslips/${payslip2Id}/download`, {
      headers: { Authorization: `Bearer ${emp1Token}` },
    });
    const downloadRes = await worker.fetch(downloadReq, env);
    expect(downloadRes.status).toBe(403);
  });

  it("5. Ops authorization: Operations staff with PAYROLL_READ can view worker payslips", async () => {
    const req = new Request(`http://localhost/api/v1/employee/payslips/${payslip1Id}`, {
      headers: { Authorization: `Bearer ${opsToken}` },
    });
    const res = await worker.fetch(req, env);
    expect(res.status).toBe(200);

    const body = (await res.json()) as any;
    expect(body.success).toBe(true);
    expect(body.data.payslipId).toBe(payslip1Id);
  });
});
