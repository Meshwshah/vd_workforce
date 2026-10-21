import { describe, it, expect } from "vitest";
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import { D1Database, createD1Client } from "@vd/database";
import { PayrollRunService } from "../apps/api/src/services/payroll-run.service";
import { PayrollHistoryService } from "../apps/api/src/services/payroll-history.service";
import { AuthContext, SystemRole } from "@vd/shared";
import { ForbiddenError, ValidationError } from "../apps/api/src/types";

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
              (stmt as any).setReturnArrays(true);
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
      return { count: 0, duration: 0 };
    },
  } as unknown as D1Database;

  return { syncDb, d1 };
}

describe("Day 39: Payroll History, Register, Client Summaries & Maker-Checker", () => {
  const makerUserId = "usr-maker-day39";
  const checkerUserId = "usr-checker-day39";
  const clientUserA = "usr-client-a";
  const clientUserB = "usr-client-b";

  const makerAuth: AuthContext = {
    userId: makerUserId,
    role: SystemRole.OPS,
    permissions: ["*"],
    isActive: true,
  };

  const checkerAuth: AuthContext = {
    userId: checkerUserId,
    role: SystemRole.OPS,
    permissions: ["*"],
    isActive: true,
  };

  const clientAuthA: AuthContext = {
    userId: clientUserA,
    role: SystemRole.CLIENT,
    clientCompanyId: "cli-day39-a",
    permissions: ["client:read"],
    isActive: true,
  };

  const clientAuthB: AuthContext = {
    userId: clientUserB,
    role: SystemRole.CLIENT,
    clientCompanyId: "cli-day39-b",
    permissions: ["client:read"],
    isActive: true,
  };

  it("1. should enforce Maker-Checker separation and rejection workflow", async () => {
    const { syncDb, d1 } = setupTestDb();
    const dbClient = createD1Client(d1);

    const periodId = "00000000-0000-4000-8000-000000000939";
    const clientId = "cli-day39-a";
    const siteId = "site-day39-a";
    const shiftId = "shift-day39-a";
    const empId = "00000000-0000-4000-8000-000000000901";

    syncDb.exec(`
      INSERT INTO roles (id, name, description) VALUES ('role-ops', 'OPS_ADMIN', 'Ops');
      INSERT INTO users (id, role_id, email, password_hash, status) 
      VALUES 
        ('${makerUserId}', 'role-ops', 'maker@vd.com', 'hash', 'ACTIVE'),
        ('${checkerUserId}', 'role-ops', 'checker@vd.com', 'hash', 'ACTIVE');

      INSERT INTO client_companies (id, company_name, trade_name, status, punch_policy)
      VALUES ('${clientId}', 'Tata Projects', 'Tata', 'ACTIVE', 'GPS');

      INSERT INTO sites (id, client_company_id, site_name, site_code, latitude, longitude, geofence_radius_meters, status)
      VALUES ('${siteId}', '${clientId}', 'Project Site Alpha', 'SITE-TATA-01', 19.0, 73.0, 200, 'ACTIVE');

      INSERT INTO shifts (id, client_company_id, site_id, shift_name, shift_code, start_time, end_time, status)
      VALUES ('${shiftId}', '${clientId}', '${siteId}', 'Day Shift', 'DAY', '09:00', '18:00', 'ACTIVE');

      INSERT INTO employees (id, employee_code, full_name, phone, trade, employment_status, bank_account_number, bank_ifsc_code, pan_reference)
      VALUES ('${empId}', 'VDWF-MC-001', 'Sunil Kumar', '+919876543901', 'Electrician', 'ACTIVE', '123456789012', 'SBIN0001234', 'ABCDE9999K');

      INSERT INTO deployments (id, employee_id, client_company_id, site_id, shift_id, start_date, billing_rate_paise, trade, status)
      VALUES ('dep-mc-1', '${empId}', '${clientId}', '${siteId}', '${shiftId}', '2026-07-01', 4000000, 'Electrician', 'ACTIVE');

      INSERT INTO salary_structures (id, employee_id, base_salary_paise, hra_paise, conveyance_paise, special_allowance_paise, gross_salary_paise, pf_applicable, esic_applicable, pt_applicable, effective_from, status)
      VALUES ('ss-mc-1', '${empId}', 1200000, 200000, 100000, 0, 1500000, 1, 1, 1, '2026-01-01', 'ACTIVE');

      INSERT INTO payroll_configurations (id, name, is_default, bonus_applicable, bonus_percent, bonus_wage_ceiling_paise, bonus_min_working_days)
      VALUES ('default', 'Default Policy', 1, 1, 8.33, 700000, 30);

      INSERT INTO payroll_periods (id, period_month, period_year, start_date, end_date, total_calendar_days, status)
      VALUES ('${periodId}', 7, 2026, '2026-07-01', '2026-07-31', 31, 'OPEN');

      -- Insert 31 days attendance
      INSERT INTO attendance_records (id, employee_id, attendance_date, status, is_paid, total_work_minutes, is_late, created_at, updated_at)
      VALUES ('att-mc-1', '${empId}', '2026-07-01', 'PRESENT', 1, 480, 0, '2026-07-01T00:00:00Z', '2026-07-01T00:00:00Z');
    `);

    // 1. Maker creates draft run
    const { run } = await PayrollRunService.createDraftRun(
      dbClient,
      { payrollPeriodId: periodId },
      makerAuth,
    );
    expect(run.status).toBe("DRAFT");
    expect(run.initiatedByUserId).toBe(makerUserId);

    // 2. Maker submits for approval
    const submitted = await PayrollRunService.submitForApproval(
      dbClient,
      run.id,
      makerAuth,
    );
    expect(submitted.status).toBe("PENDING_APPROVAL");

    // 3. Maker CANNOT self-approve (Strict Maker-Checker rule)
    await expect(
      PayrollRunService.approveAndFinalize(dbClient, run.id, makerAuth),
    ).rejects.toThrow(ForbiddenError);

    // 4. Checker rejects the run with a reason
    const rejected = await PayrollRunService.rejectRun(
      dbClient,
      run.id,
      "Discrepancy in electrician overtime hours noted by client",
      checkerAuth,
    );
    expect(rejected.status).toBe("REJECTED");
    expect(rejected.rejectionReason).toBe(
      "Discrepancy in electrician overtime hours noted by client",
    );

    // 5. Maker reruns to update calculations (Controlled rerun resets to DRAFT)
    const rerun = await PayrollRunService.rerunRun(
      dbClient,
      run.id,
      "Fixed overtime hours per client note",
      makerAuth,
    );
    expect(rerun.status).toBe("DRAFT");
    expect(rerun.rejectionReason).toBeNull();

    // 6. Maker resubmits
    await PayrollRunService.submitForApproval(dbClient, run.id, makerAuth);

    // 7. Checker approves and finalizes
    const finalized = await PayrollRunService.approveAndFinalize(
      dbClient,
      run.id,
      checkerAuth,
    );
    expect(finalized.status).toBe("FINALIZED");
    expect(finalized.approvedByUserId).toBe(checkerUserId);

    // 8. Finalized run is locked
    const locked = await PayrollRunService.lockRun(dbClient, run.id, checkerAuth);
    expect(locked.status).toBe("LOCKED");

    // 9. Cannot rerun once locked
    await expect(
      PayrollRunService.rerunRun(dbClient, run.id, "Attempt rerun", makerAuth),
    ).rejects.toThrow(ForbiddenError);
  });

  it("2. should retrieve payroll history, register and client billing summary with tenant isolation", async () => {
    const { syncDb, d1 } = setupTestDb();
    const dbClient = createD1Client(d1);

    const periodId = "00000000-0000-4000-8000-000000000938";
    const clientA = "cli-day39-a";
    const clientB = "cli-day39-b";
    const empA = "00000000-0000-4000-8000-000000000911";
    const empB = "00000000-0000-4000-8000-000000000912";

    syncDb.exec(`
      INSERT INTO roles (id, name, description) VALUES ('role-ops', 'OPS_ADMIN', 'Ops');
      INSERT INTO users (id, role_id, email, password_hash, status) 
      VALUES 
        ('${makerUserId}', 'role-ops', 'ops@vd.com', 'hash', 'ACTIVE');

      INSERT INTO client_companies (id, company_name, trade_name, status, punch_policy)
      VALUES 
        ('${clientA}', 'Client Alpha Ltd', 'Alpha', 'ACTIVE', 'GPS'),
        ('${clientB}', 'Client Beta Ltd', 'Beta', 'ACTIVE', 'GPS');

      INSERT INTO sites (id, client_company_id, site_name, site_code, latitude, longitude, geofence_radius_meters, status)
      VALUES 
        ('site-a', '${clientA}', 'Alpha Plant', 'A-01', 20.0, 73.0, 100, 'ACTIVE'),
        ('site-b', '${clientB}', 'Beta Yard', 'B-01', 20.0, 73.0, 100, 'ACTIVE');

      INSERT INTO shifts (id, client_company_id, site_id, shift_name, shift_code, start_time, end_time, status)
      VALUES 
        ('shift-a', '${clientA}', 'site-a', 'Day', 'D1', '08:00', '17:00', 'ACTIVE'),
        ('shift-b', '${clientB}', 'site-b', 'Day', 'D2', '08:00', '17:00', 'ACTIVE');

      INSERT INTO employees (id, employee_code, full_name, phone, trade, employment_status, bank_account_number, bank_ifsc_code, pan_reference)
      VALUES 
        ('${empA}', 'EMP-A-01', 'Worker Alpha', '+919876543911', 'Fitter', 'ACTIVE', '998877665544', 'HDFC0001234', 'ABCDE1234A'),
        ('${empB}', 'EMP-B-01', 'Worker Beta', '+919876543912', 'Welder', 'ACTIVE', '112233445566', 'ICIC0005678', 'VWXYZ5678B');

      INSERT INTO deployments (id, employee_id, client_company_id, site_id, shift_id, start_date, billing_rate_paise, trade, status)
      VALUES 
        ('dep-a', '${empA}', '${clientA}', 'site-a', 'shift-a', '2026-08-01', 4500000, 'Fitter', 'ACTIVE'),
        ('dep-b', '${empB}', '${clientB}', 'site-b', 'shift-b', '2026-08-01', 5000000, 'Welder', 'ACTIVE');

      INSERT INTO salary_structures (id, employee_id, base_salary_paise, hra_paise, conveyance_paise, special_allowance_paise, gross_salary_paise, pf_applicable, esic_applicable, pt_applicable, effective_from, status)
      VALUES 
        ('ss-a', '${empA}', 1500000, 300000, 100000, 100000, 2000000, 1, 1, 1, '2026-01-01', 'ACTIVE'),
        ('ss-b', '${empB}', 1800000, 400000, 100000, 200000, 2500000, 1, 1, 1, '2026-01-01', 'ACTIVE');

      INSERT INTO payroll_configurations (id, name, is_default, bonus_applicable, bonus_percent, bonus_wage_ceiling_paise, bonus_min_working_days)
      VALUES ('default', 'Default Policy', 1, 1, 8.33, 700000, 30);

      INSERT INTO payroll_periods (id, period_month, period_year, start_date, end_date, total_calendar_days, status)
      VALUES ('${periodId}', 8, 2026, '2026-08-01', '2026-08-31', 31, 'OPEN');

      INSERT INTO attendance_records (id, employee_id, attendance_date, status, is_paid, total_work_minutes, is_late, created_at, updated_at)
      VALUES 
        ('att-a', '${empA}', '2026-08-01', 'PRESENT', 1, 480, 0, '2026-08-01T00:00:00Z', '2026-08-01T00:00:00Z'),
        ('att-b', '${empB}', '2026-08-01', 'PRESENT', 1, 480, 0, '2026-08-01T00:00:00Z', '2026-08-01T00:00:00Z');
    `);

    // Create draft run
    const { run } = await PayrollRunService.createDraftRun(
      dbClient,
      { payrollPeriodId: periodId },
      makerAuth,
    );

    // 1. History Query
    const history = await PayrollHistoryService.getPayrollHistory(
      dbClient,
      { periodYear: 2026, periodMonth: 8 },
      makerAuth,
    );
    expect(history.runs).toHaveLength(1);
    expect(history.runs[0].runId).toBe(run.id);
    expect(history.runs[0].periodMonth).toBe(8);

    // 2. Full Register Query by Ops: unmasked
    const opsRegister = await PayrollHistoryService.getPayrollRegister(
      dbClient,
      run.id,
      {},
      makerAuth,
    );
    expect(opsRegister.entries).toHaveLength(2);
    // Unmasked for Ops
    expect(opsRegister.entries[0].bankAccountNumber).toBe("998877665544");
    expect(opsRegister.entries[0].pan).toBe("ABCDE1234A");

    // 3. Register Query by Client A: strictly scoped & masked
    const clientARegister = await PayrollHistoryService.getPayrollRegister(
      dbClient,
      run.id,
      {},
      clientAuthA,
    );
    // Client A only sees Worker Alpha, never Worker Beta
    expect(clientARegister.entries).toHaveLength(1);
    expect(clientARegister.entries[0].employeeCode).toBe("EMP-A-01");
    // Masked for Client
    expect(clientARegister.entries[0].bankAccountNumber).toBe("XXXXXXXX5544");
    expect(clientARegister.entries[0].pan).toBe("XXXXXX234A");

    // 4. Client Payroll Summary
    const summaryA = await PayrollHistoryService.getClientPayrollSummary(
      dbClient,
      run.id,
      clientA,
      clientAuthA,
    );
    expect(summaryA.companyName).toBe("Client Alpha Ltd");
    expect(summaryA.headcount).toBe(1);
    expect(summaryA.totalGrossPaise).toBe(opsRegister.entries[0].grossEarningsPaise);
    expect(summaryA.billingEstimation.adminMarginPercent).toBe(8.5);
    expect(summaryA.billingEstimation.estimatedTotalInvoicePaise).toBeGreaterThan(0);

    // 5. Tenant Isolation Protection: Client A CANNOT query Client B's summary
    await expect(
      PayrollHistoryService.getClientPayrollSummary(
        dbClient,
        run.id,
        clientB,
        clientAuthA,
      ),
    ).rejects.toThrow(ForbiddenError);

    // 6. Worker Payroll Summary (YTD)
    const workerSummary = await PayrollHistoryService.getWorkerPayrollSummary(
      dbClient,
      empA,
      2026,
      makerAuth,
    );
    expect(workerSummary.employeeCode).toBe("EMP-A-01");
    expect(workerSummary.totalMonthsPaid).toBe(1);
    expect(workerSummary.ytdAggregates.ytdGrossPaise).toBe(
      opsRegister.entries[0].grossEarningsPaise,
    );
  });
});