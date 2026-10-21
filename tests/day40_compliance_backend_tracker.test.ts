import { describe, it, expect } from "vitest";
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import { D1Database, createD1Client } from "@vd/database";
import { ComplianceService } from "../apps/api/src/services/compliance.service";
import { PayrollRunService } from "../apps/api/src/services/payroll-run.service";
import { AuthContext, SystemRole } from "@vd/shared";
import { ValidationError, ForbiddenError } from "../apps/api/src/types";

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

describe("Day 40: Compliance Backend, Statutory Returns & Ops Tracker", () => {
  const opsUser = "usr-ops-day40";
  const checkerUser = "usr-checker-day40";

  const opsAuth: AuthContext = {
    userId: opsUser,
    role: SystemRole.OPS,
    permissions: ["*"],
    isActive: true,
  };

  const checkerAuth: AuthContext = {
    userId: checkerUser,
    role: SystemRole.OPS,
    permissions: ["*"],
    isActive: true,
  };

  it("1. should manage Labour Licences with dynamic expiry and capacity tracking", async () => {
    const { syncDb, d1 } = setupTestDb();
    const dbClient = createD1Client(d1);

    syncDb.exec(`
      INSERT INTO roles (id, name, description) VALUES ('role-ops', 'OPS_ADMIN', 'Ops');
      INSERT INTO users (id, role_id, email, password_hash, status) 
      VALUES ('${opsUser}', 'role-ops', 'ops@vd.com', 'hash', 'ACTIVE');
    `);

    // 1. Create CLRA Contractor Licence
    const licence = await ComplianceService.createLabourLicence(
      dbClient,
      {
        licenceNumber: "CLRA-GJ-2026-9081",
        licenceType: "CLRA_CONTRACTOR",
        issuingAuthority: "Office of the Labour Commissioner, Gujarat",
        maxWorkersPermitted: 150,
        validFrom: "2026-01-01",
        validTo: "2027-12-31",
        renewalDueDate: "2027-11-30",
        notes: "Power plant construction package",
      },
      opsAuth,
    );

    expect(licence.licenceNumber).toBe("CLRA-GJ-2026-9081");
    expect(licence.maxWorkersPermitted).toBe(150);
    expect(licence.status).toBe("ACTIVE");

    // 2. Reject duplicate licence number
    await expect(
      ComplianceService.createLabourLicence(
        dbClient,
        {
          licenceNumber: "CLRA-GJ-2026-9081",
          licenceType: "CLRA_CONTRACTOR",
          issuingAuthority: "Labour Office",
          maxWorkersPermitted: 50,
          validFrom: "2026-01-01",
          validTo: "2027-12-31",
          renewalDueDate: "2027-11-30",
        },
        opsAuth,
      ),
    ).rejects.toThrow(ValidationError);

    // 3. Dynamic status calculation tests
    expect(
      ComplianceService.calculateLicenceStatus("2024-01-01", "2023-12-01"),
    ).toBe("EXPIRED");

    // Retrieve licences list
    const licences = await ComplianceService.getLabourLicences(dbClient, {}, opsAuth);
    expect(licences).toHaveLength(1);
    expect(licences[0].licenceNumber).toBe("CLRA-GJ-2026-9081");
    expect(licences[0].daysUntilExpiry).toBeGreaterThan(0);
  });

  it("2. should generate EPFO ECR text file (#~# delimiter) and ESIC Return from finalized payroll run", async () => {
    const { syncDb, d1 } = setupTestDb();
    const dbClient = createD1Client(d1);

    const periodId = "00000000-0000-4000-8000-000000000940";
    const clientId = "cli-day40-01";
    const siteId = "site-day40-01";
    const shiftId = "shift-day40-01";
    const emp1Id = "00000000-0000-4000-8000-000000000941";
    const emp2Id = "00000000-0000-4000-8000-000000000942";

    syncDb.exec(`
      INSERT INTO roles (id, name, description) VALUES ('role-ops', 'OPS_ADMIN', 'Ops');
      INSERT INTO users (id, role_id, email, password_hash, status) 
      VALUES 
        ('${opsUser}', 'role-ops', 'ops@vd.com', 'hash', 'ACTIVE'),
        ('${checkerUser}', 'role-ops', 'checker@vd.com', 'hash', 'ACTIVE');

      INSERT INTO client_companies (id, company_name, trade_name, status, punch_policy)
      VALUES ('${clientId}', 'Reliance Infra', 'Reliance', 'ACTIVE', 'GPS');

      INSERT INTO sites (id, client_company_id, site_name, site_code, latitude, longitude, geofence_radius_meters, status)
      VALUES ('${siteId}', '${clientId}', 'Refinery J3', 'J3-01', 22.0, 70.0, 100, 'ACTIVE');

      INSERT INTO shifts (id, client_company_id, site_id, shift_name, shift_code, start_time, end_time, status)
      VALUES ('${shiftId}', '${clientId}', '${siteId}', 'General', 'GEN', '08:00', '17:00', 'ACTIVE');

      INSERT INTO employees (id, employee_code, full_name, phone, trade, employment_status, bank_account_number, bank_ifsc_code, pan_reference, uan_reference, esic_reference)
      VALUES 
        ('${emp1Id}', 'VDWF-PF-001', 'Amit Sharma', '+919876543941', 'Welder', 'ACTIVE', '111122223333', 'HDFC0001234', 'ABCDE1111A', '101234567890', '31000123456789001'),
        ('${emp2Id}', 'VDWF-PF-002', 'Brijesh Yadav', '+919876543942', 'Fitter', 'ACTIVE', '444455556666', 'SBIN0005678', 'ABCDE2222B', '101234567891', '31000123456789002');

      INSERT INTO deployments (id, employee_id, client_company_id, site_id, shift_id, start_date, billing_rate_paise, trade, status)
      VALUES 
        ('dep-c1', '${emp1Id}', '${clientId}', '${siteId}', '${shiftId}', '2026-09-01', 4000000, 'Welder', 'ACTIVE'),
        ('dep-c2', '${emp2Id}', '${clientId}', '${siteId}', '${shiftId}', '2026-09-01', 4000000, 'Fitter', 'ACTIVE');

      INSERT INTO salary_structures (id, employee_id, base_salary_paise, hra_paise, conveyance_paise, special_allowance_paise, gross_salary_paise, pf_applicable, esic_applicable, pt_applicable, effective_from, status)
      VALUES 
        ('ss-c1', '${emp1Id}', 1500000, 300000, 100000, 100000, 2000000, 1, 1, 1, '2026-01-01', 'ACTIVE'),
        ('ss-c2', '${emp2Id}', 1200000, 200000, 100000, 0, 1500000, 1, 1, 1, '2026-01-01', 'ACTIVE');

      INSERT INTO payroll_configurations (id, name, is_default, bonus_applicable, bonus_percent, bonus_wage_ceiling_paise, bonus_min_working_days)
      VALUES ('default', 'Default Policy', 1, 1, 8.33, 700000, 30);

      INSERT INTO payroll_periods (id, period_month, period_year, start_date, end_date, total_calendar_days, status)
      VALUES ('${periodId}', 9, 2026, '2026-09-01', '2026-09-30', 30, 'OPEN');

      INSERT INTO attendance_records (id, employee_id, attendance_date, status, is_paid, total_work_minutes, is_late, created_at, updated_at)
      VALUES 
        ('att-c1', '${emp1Id}', '2026-09-01', 'PRESENT', 1, 480, 0, '2026-09-01T00:00:00Z', '2026-09-01T00:00:00Z'),
        ('att-c2', '${emp2Id}', '2026-09-01', 'PRESENT', 1, 480, 0, '2026-09-01T00:00:00Z', '2026-09-01T00:00:00Z');
    `);

    // Create Draft Run
    const { run } = await PayrollRunService.createDraftRun(
      dbClient,
      { payrollPeriodId: periodId },
      opsAuth,
    );

    // Cannot generate ECR while DRAFT
    await expect(
      ComplianceService.generateEpfEcr(dbClient, run.id, opsAuth),
    ).rejects.toThrow(ValidationError);

    // Submit and finalize run with Checker
    await PayrollRunService.submitForApproval(dbClient, run.id, opsAuth);
    await PayrollRunService.approveAndFinalize(dbClient, run.id, checkerAuth);

    // 1. Generate EPFO ECR Text File
    const ecr = await ComplianceService.generateEpfEcr(dbClient, run.id, opsAuth);
    expect(ecr.totalMembers).toBe(2);
    expect(ecr.totalEpfWagesRupees).toBeGreaterThan(0);
    expect(ecr.fileContent).toContain("#~#");
    // Verify first line contains UAN and delimited fields
    const firstLine = ecr.fileContent.split("\r\n")[0];
    const parts = firstLine.split("#~#");
    expect(parts[0]).toBe("101234567890"); // UAN
    expect(parts[1]).toBe("AMIT SHARMA"); // Member Name

    // 2. Generate ESIC Monthly Return CSV
    const esicReturn = await ComplianceService.generateEsicMonthlyReturn(
      dbClient,
      run.id,
      opsAuth,
    );
    expect(esicReturn.totalWorkers).toBe(2);
    expect(esicReturn.csvContent).toContain("IP_NUMBER,IP_NAME,NO_OF_DAYS_WORKED");
    expect(esicReturn.csvContent).toContain("31000123456789001");

    // 3. Generate Payment of Bonus Act Form C
    const bonusC = await ComplianceService.generateBonusFormC(dbClient, 2026, opsAuth);
    expect(bonusC.formRows.length).toBeGreaterThan(0);
    expect(bonusC.formRows[0].bonusRatePercent).toBe(8.33);

    // 4. Create and Sync Compliance Tasks for the run
    const tasks = await ComplianceService.createOrSyncComplianceTasks(
      dbClient,
      run.id,
      opsAuth,
    );
    expect(tasks.length).toBeGreaterThanOrEqual(3); // EPF, ESIC, PT
    const epfTask = tasks.find((t) => t.complianceType === "EPF_ECR")!;
    expect(epfTask).toBeDefined();
    expect(epfTask.dueDate).toBe("2026-10-15"); // Due 15th of following month

    // 5. Update Task Status with Challan Reference
    // Cannot mark COMPLIED without challanReference
    await expect(
      ComplianceService.updateComplianceTaskStatus(
        dbClient,
        epfTask.id,
        { status: "COMPLIED" },
        opsAuth,
      ),
    ).rejects.toThrow(ValidationError);

    // Successfully mark COMPLIED with challan
    const updatedTask = await ComplianceService.updateComplianceTaskStatus(
      dbClient,
      epfTask.id,
      {
        status: "COMPLIED",
        challanReference: "CH-EPF-2026-998811",
        filedDate: "2026-10-14",
      },
      opsAuth,
    );
    expect(updatedTask.status).toBe("COMPLIED");
    expect(updatedTask.challanReference).toBe("CH-EPF-2026-998811");

    // 6. Dashboard summary
    const dashboard = await ComplianceService.getComplianceDashboard(
      dbClient,
      {},
      opsAuth,
    );
    expect(dashboard.summary.totalTasks).toBeGreaterThanOrEqual(3);
    expect(dashboard.summary.compliedTasks).toBeGreaterThanOrEqual(1);
  });
});