import { describe, it, expect } from "vitest";
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import { D1Database, createD1Client } from "@vd/database";
import { PayrollRunService } from "../apps/api/src/services/payroll-run.service";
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

describe("Day 36: Payroll Run Lifecycle, Pre-run Validation, Maker-Checker & Controlled Rerun", () => {
  const makerUserId = "usr-maker-01";
  const checkerUserId = "usr-checker-02";
  const empId = "00000000-0000-4000-8000-000000000036";
  const clientId = "cli-day36-01";
  const siteId = "site-day36-01";
  const shiftId = "shift-day36-01";
  const periodId = "00000000-0000-4000-8000-000000000626";

  const makerContext: AuthContext = {
    userId: makerUserId,
    role: SystemRole.OPS,
    permissions: ["*"],
    isActive: true,
  };

  const checkerContext: AuthContext = {
    userId: checkerUserId,
    role: SystemRole.OPS,
    permissions: ["*"],
    isActive: true,
  };

  function seedBaselineData(syncDb: DatabaseSync) {
    syncDb.exec(`
      INSERT INTO roles (id, name, description)
      VALUES 
        ('role-ops', 'OPS_ADMIN', 'Operations Staff'),
        ('role-checker', 'SUPER_ADMIN', 'Executive Checker');

      INSERT INTO users (id, role_id, email, password_hash, status)
      VALUES 
        ('${makerUserId}', 'role-ops', 'maker@vd.com', 'hash', 'ACTIVE'),
        ('${checkerUserId}', 'role-checker', 'checker@vd.com', 'hash', 'ACTIVE');

      INSERT INTO employees (id, employee_code, full_name, phone, trade, employment_status, bank_account_number, bank_ifsc_code, pan_reference)
      VALUES ('${empId}', 'VDWF-2026-0036', 'Kishore Jani', '+919876543236', 'Fitter', 'ACTIVE', '91987654323601', 'HDFC0001234', 'ABCDE1234F');

      INSERT INTO client_companies (id, company_name, trade_name, status, punch_policy)
      VALUES ('${clientId}', 'Reliance Industries Ltd', 'RIL', 'ACTIVE', 'GPS');

      INSERT INTO sites (id, client_company_id, site_name, site_code, latitude, longitude, geofence_radius_meters, status)
      VALUES ('${siteId}', '${clientId}', 'Jamnagar Refinery Site', 'SITE-JAM-01', 22.4707, 70.0577, 200, 'ACTIVE');

      INSERT INTO shifts (id, client_company_id, site_id, shift_name, shift_code, start_time, end_time, status)
      VALUES ('${shiftId}', '${clientId}', '${siteId}', 'General Day Shift', 'GEN-01', '08:00', '17:00', 'ACTIVE');

      INSERT INTO deployments (id, employee_id, client_company_id, site_id, shift_id, start_date, billing_rate_paise, trade, status)
      VALUES ('dep-36', '${empId}', '${clientId}', '${siteId}', '${shiftId}', '2026-06-01', 5000000, 'Fitter', 'ACTIVE');

      INSERT INTO salary_structures (id, employee_id, base_salary_paise, hra_paise, conveyance_paise, special_allowance_paise, gross_salary_paise, pf_applicable, esic_applicable, pt_applicable, effective_from, status)
      VALUES ('sal-36', '${empId}', 1500000, 300000, 100000, 100000, 2000000, 1, 1, 1, '2026-01-01', 'ACTIVE');

      INSERT INTO payroll_configurations (id, name, is_default, bonus_applicable, bonus_percent, bonus_wage_ceiling_paise, bonus_min_working_days)
      VALUES ('default', 'Standard Industrial Policy', 1, 1, 8.33, 700000, 30);

      INSERT INTO payroll_periods (id, period_month, period_year, start_date, end_date, total_calendar_days, status)
      VALUES ('${periodId}', 6, 2026, '2026-06-01', '2026-06-30', 30, 'OPEN');
    `);

    // 30 days present attendance in June 2026
    for (let day = 1; day <= 30; day++) {
      const dateStr = `2026-06-${String(day).padStart(2, "0")}`;
      syncDb.exec(`
        INSERT INTO attendance_records (id, employee_id, attendance_date, status, is_paid, total_work_minutes, is_late, created_at, updated_at)
        VALUES ('att-36-${day}', '${empId}', '${dateStr}', 'PRESENT', 1, 480, 0, '2026-06-01T00:00:00Z', '2026-06-01T00:00:00Z');
      `);
    }
  }

  it("1. should create draft payroll run with initial validation report and ledger entries", async () => {
    const { syncDb, d1 } = setupTestDb();
    seedBaselineData(syncDb);
    const dbClient = createD1Client(d1);

    const result = await PayrollRunService.createDraftRun(
      dbClient,
      {
        payrollPeriodId: periodId,
        runType: "REGULAR",
      },
      makerContext,
    );

    expect(result.run).toBeDefined();
    expect(result.run.status).toBe("DRAFT");
    expect(result.run.initiatedByUserId).toBe(makerUserId);
    expect(result.payslipsCount).toBe(1);
    expect(result.validationReport.passed).toBe(true);
    expect(result.validationReport.criticalCount).toBe(0);
  });

  it("2. should submit DRAFT run to PENDING_APPROVAL after passing validation", async () => {
    const { syncDb, d1 } = setupTestDb();
    seedBaselineData(syncDb);
    const dbClient = createD1Client(d1);

    const { run } = await PayrollRunService.createDraftRun(
      dbClient,
      { payrollPeriodId: periodId },
      makerContext,
    );

    const submitted = await PayrollRunService.submitForApproval(
      dbClient,
      run.id,
      makerContext,
    );

    expect(submitted.status).toBe("PENDING_APPROVAL");
  });

  it("3. should enforce strict Maker-Checker separation (Maker cannot approve their own run)", async () => {
    const { syncDb, d1 } = setupTestDb();
    seedBaselineData(syncDb);
    const dbClient = createD1Client(d1);

    const { run } = await PayrollRunService.createDraftRun(
      dbClient,
      { payrollPeriodId: periodId },
      makerContext,
    );

    await PayrollRunService.submitForApproval(dbClient, run.id, makerContext);

    // Attempt 1: Maker attempts to approve their own run -> MUST FAIL with ForbiddenError
    await expect(
      PayrollRunService.approveAndFinalize(dbClient, run.id, makerContext),
    ).rejects.toThrowError(ForbiddenError);

    // Attempt 2: Independent Checker approves -> MUST SUCCEED
    const approved = await PayrollRunService.approveAndFinalize(
      dbClient,
      run.id,
      checkerContext,
    );

    expect(approved.status).toBe("FINALIZED");
    expect(approved.approvedByUserId).toBe(checkerUserId);
    expect(approved.approvedAt).toBeDefined();
  });

  it("4. should lock a finalized run and forbid rerun once finalized or locked", async () => {
    const { syncDb, d1 } = setupTestDb();
    seedBaselineData(syncDb);
    const dbClient = createD1Client(d1);

    const { run } = await PayrollRunService.createDraftRun(
      dbClient,
      { payrollPeriodId: periodId },
      makerContext,
    );
    await PayrollRunService.submitForApproval(dbClient, run.id, makerContext);
    await PayrollRunService.approveAndFinalize(dbClient, run.id, checkerContext);

    // Attempt rerun on FINALIZED run -> MUST FAIL
    await expect(
      PayrollRunService.rerunRun(
        dbClient,
        run.id,
        "Attempting invalid rerun",
        makerContext,
      ),
    ).rejects.toThrowError(ForbiddenError);

    // Lock the run
    const locked = await PayrollRunService.lockRun(
      dbClient,
      run.id,
      checkerContext,
    );
    expect(locked.status).toBe("LOCKED");
    expect(locked.lockedByUserId).toBe(checkerUserId);
    expect(locked.lockedAt).toBeDefined();

    // Attempt rerun on LOCKED run -> MUST FAIL
    await expect(
      PayrollRunService.rerunRun(
        dbClient,
        run.id,
        "Attempting rerun on locked",
        makerContext,
      ),
    ).rejects.toThrowError(ForbiddenError);
  });

  it("5. should permit controlled rerun while in DRAFT status, wiping old draft and recalculating", async () => {
    const { syncDb, d1 } = setupTestDb();
    seedBaselineData(syncDb);
    const dbClient = createD1Client(d1);

    const { run } = await PayrollRunService.createDraftRun(
      dbClient,
      { payrollPeriodId: periodId },
      makerContext,
    );

    expect(run.status).toBe("DRAFT");

    // Perform controlled rerun
    const rerunResult = await PayrollRunService.rerunRun(
      dbClient,
      run.id,
      "Recalculating after attendance correction",
      makerContext,
    );

    expect(rerunResult.status).toBe("DRAFT");
    expect(rerunResult.totalEmployees).toBe(1);

    // Verify audit record exists in SQLite
    const auditRow = syncDb
      .prepare("SELECT * FROM audit_logs WHERE action = 'PAYROLL_RUN_RERUN' AND entity_id = ?")
      .get(run.id) as any;

    expect(auditRow).toBeDefined();
    expect(auditRow.reason).toContain("Controlled rerun of payroll run");
  });
});
