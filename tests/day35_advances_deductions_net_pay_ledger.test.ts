import { describe, it, expect } from "vitest";
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import { D1Database, createD1Client } from "@vd/database";
import { AdvanceService } from "../apps/api/src/services/advance.service";
import { SalaryLedgerService } from "../apps/api/src/services/salary-ledger.service";
import { AuthContext, SystemRole } from "@vd/shared";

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

describe("Day 35: Advances Management, Recovery Schedules, Other Deductions, Net Pay & Salary Ledger", () => {
  const userId = "usr-ops-day35";
  const empId = "emp-day35-01";
  const clientId = "cli-day35-01";
  const authContext: AuthContext = {
    userId,
    role: SystemRole.OPS,
    permissions: ["*"],
    isActive: true,
  };

  function seedBaselineData(syncDb: DatabaseSync) {
    syncDb.exec(`
      INSERT INTO roles (id, name, description)
      VALUES ('role-ops', 'OPS_ADMIN', 'Operations Staff');

      INSERT INTO users (id, role_id, email, password_hash, status)
      VALUES ('${userId}', 'role-ops', 'ops@vd.com', 'hash', 'ACTIVE');

      INSERT INTO employees (id, employee_code, full_name, phone, trade, employment_status)
      VALUES ('${empId}', 'VDWF-2026-0035', 'Sunil Solanki', '+919876543235', 'Welder', 'ACTIVE');

      INSERT INTO client_companies (id, company_name, trade_name, status, punch_policy)
      VALUES ('${clientId}', 'Adani Heavy Engineering', 'Adani', 'ACTIVE', 'GPS');

      INSERT INTO payroll_periods (id, period_month, period_year, start_date, end_date, total_calendar_days, status)
      VALUES ('per-2026-06', 6, 2026, '2026-06-01', '2026-06-30', 30, 'OPEN');

      INSERT INTO payroll_runs (id, payroll_period_id, run_number, run_type, status)
      VALUES ('run-2026-06-01', 'per-2026-06', 1, 'REGULAR', 'DRAFT');
    `);
  }

  describe("1. Employee Advances & Installment Schedules", () => {
    it("should disburse advance and partition into exact integer paise recovery schedules", async () => {
      const { syncDb, d1 } = setupTestDb();
      seedBaselineData(syncDb);
      const dbClient = createD1Client(d1);

      // ₹10,000 (1,000,000 paise) in 3 installments -> ₹3,333.33 -> 333,333 + 333,333 + 333,334 = 1,000,000
      const advance = await AdvanceService.createAdvance(
        dbClient,
        {
          employeeId: empId,
          advanceAmountPaise: 1000000,
          disbursementDate: "2026-06-01",
          purpose: "Festival Advance",
          installmentCount: 3,
        },
        authContext,
      );

      expect(advance.id).toBeDefined();
      expect(advance.advanceAmountPaise).toBe(1000000);
      expect(advance.installmentCount).toBe(3);
      expect(advance.remainingBalancePaise).toBe(1000000);
      expect(advance.schedules).toHaveLength(3);

      // Verify exact integer sum across schedules
      const sumSchedules = advance.schedules!.reduce(
        (acc, s) => acc + s.scheduledAmountPaise,
        0,
      );
      expect(sumSchedules).toBe(1000000);
      expect(advance.schedules![0].scheduledAmountPaise).toBe(333333);
      expect(advance.schedules![1].scheduledAmountPaise).toBe(333333);
      expect(advance.schedules![2].scheduledAmountPaise).toBe(333334); // Remainder absorbed
    });
  });

  describe("2. Non-Statutory Deductions", () => {
    it("should record approved non-statutory deductions (PPE, Uniform, Mess)", async () => {
      const { syncDb, d1 } = setupTestDb();
      seedBaselineData(syncDb);
      const dbClient = createD1Client(d1);

      const ppeDeduction = await AdvanceService.createDeduction(
        dbClient,
        {
          employeeId: empId,
          deductionCategory: "PPE_SAFETY_GEAR",
          title: "Safety Boots & Helmet Kit",
          amountPaise: 150000, // ₹1,500.00
          effectiveMonth: 6,
          effectiveYear: 2026,
        },
        authContext,
      );

      expect(ppeDeduction.id).toBeDefined();
      expect(ppeDeduction.deductionCategory).toBe("PPE_SAFETY_GEAR");
      expect(ppeDeduction.amountPaise).toBe(150000);
      expect(ppeDeduction.status).toBe("APPROVED");
    });
  });

  describe("3. Recovery Scheduling and Net Pay Protection", () => {
    it("should prevent advance deduction from creating negative net pay", async () => {
      const { syncDb, d1 } = setupTestDb();
      seedBaselineData(syncDb);
      const dbClient = createD1Client(d1);

      // Create an advance with ₹5,000 (500,000 paise) installment
      await AdvanceService.createAdvance(
        dbClient,
        {
          employeeId: empId,
          advanceAmountPaise: 500000,
          disbursementDate: "2026-06-01",
          purpose: "Emergency Medical",
          installmentCount: 1,
        },
        authContext,
      );

      // Suppose employee only has ₹3,000 (300,000 paise) available net earnings capacity
      const recoveries = await AdvanceService.getRecoveriesForEmployeePeriod(
        dbClient,
        empId,
        6,
        2026,
        300000, // available net pay capacity
      );

      // Advance deduction must be capped at 300,000 paise to prevent negative pay
      expect(recoveries.advanceDeductionPaise).toBe(300000);
      expect(recoveries.appliedSchedules).toHaveLength(1);
      expect(recoveries.appliedSchedules[0].amountPaise).toBe(300000);
    });
  });

  describe("4. Per-Component Salary Ledger & Pure Mathematical Reconciliation", () => {
    it("should write component ledger entries and verify zero-difference reconciliation", async () => {
      const { syncDb, d1 } = setupTestDb();
      seedBaselineData(syncDb);
      const dbClient = createD1Client(d1);

      const runId = "run-2026-06-01";
      const periodId = "per-2026-06";
      const effectiveDate = "2026-06-30";

      // Mathematical breakdown:
      // Earnings: Basic 15,000 + HRA 3,000 + OT 2,000 = Gross 20,000 (2,000,000 paise)
      // Statutory: PF Emp 1,800 + ESIC Emp 150 + PT 200 + LWF Emp 6 = Total 2,156 (215,600 paise)
      // Other: Advance 1,000 + Uniform 500 = Total 1,500 (150,000 paise)
      // Net Pay = 20,000 - 2,156 - 1,500 = 16,344 (1,634,400 paise)
      // Employer Contributions: PF Empr 1,800 + ESIC Empr 650 + LWF Empr 12 = Total 2,462 (246,200 paise)

      await SalaryLedgerService.recordEntries(dbClient, runId, periodId, effectiveDate, [
        // Earnings
        {
          employeeId: empId,
          clientCompanyId: clientId,
          entryType: "EARNING",
          componentType: "BASIC",
          componentName: "Basic Earned",
          amountPaise: 1500000,
        },
        {
          employeeId: empId,
          clientCompanyId: clientId,
          entryType: "EARNING",
          componentType: "HRA",
          componentName: "House Rent Allowance",
          amountPaise: 300000,
        },
        {
          employeeId: empId,
          clientCompanyId: clientId,
          entryType: "EARNING",
          componentType: "OVERTIME",
          componentName: "Approved Overtime Pay",
          amountPaise: 200000,
        },
        // Statutory Deductions
        {
          employeeId: empId,
          clientCompanyId: clientId,
          entryType: "STATUTORY_DEDUCTION",
          componentType: "PF_EMPLOYEE",
          componentName: "Provident Fund (12%)",
          amountPaise: 180000,
        },
        {
          employeeId: empId,
          clientCompanyId: clientId,
          entryType: "STATUTORY_DEDUCTION",
          componentType: "ESIC_EMPLOYEE",
          componentName: "ESIC Employee (0.75%)",
          amountPaise: 15000,
        },
        {
          employeeId: empId,
          clientCompanyId: clientId,
          entryType: "STATUTORY_DEDUCTION",
          componentType: "PT",
          componentName: "Professional Tax",
          amountPaise: 20000,
        },
        {
          employeeId: empId,
          clientCompanyId: clientId,
          entryType: "STATUTORY_DEDUCTION",
          componentType: "LWF_EMPLOYEE",
          componentName: "LWF Employee Share",
          amountPaise: 600,
        },
        // Other Deductions
        {
          employeeId: empId,
          clientCompanyId: clientId,
          entryType: "OTHER_DEDUCTION",
          componentType: "ADVANCE_RECOVERY",
          componentName: "Advance Recovery Installment #1",
          amountPaise: 100000,
        },
        {
          employeeId: empId,
          clientCompanyId: clientId,
          entryType: "OTHER_DEDUCTION",
          componentType: "UNIFORM_DEDUCTION",
          componentName: "Uniform Deduction",
          amountPaise: 50000,
        },
        // Employer Liabilities
        {
          employeeId: empId,
          clientCompanyId: clientId,
          entryType: "EMPLOYER_CONTRIBUTION",
          componentType: "PF_EMPLOYER",
          componentName: "Employer PF Share (12%)",
          amountPaise: 180000,
        },
        {
          employeeId: empId,
          clientCompanyId: clientId,
          entryType: "EMPLOYER_CONTRIBUTION",
          componentType: "ESIC_EMPLOYER",
          componentName: "Employer ESIC Share (3.25%)",
          amountPaise: 65000,
        },
        {
          employeeId: empId,
          clientCompanyId: clientId,
          entryType: "EMPLOYER_CONTRIBUTION",
          componentType: "LWF_EMPLOYER",
          componentName: "Employer LWF Share",
          amountPaise: 1200,
        },
        // Final Net Pay
        {
          employeeId: empId,
          clientCompanyId: clientId,
          entryType: "NET_PAY",
          componentType: "NET_PAYABLE",
          componentName: "Net Payable Salary",
          amountPaise: 1634400, // 2,000,000 - 215,600 - 150,000 = 1,634,400
        },
      ]);

      // Run authoritative financial reconciliation
      const reconciliation = await SalaryLedgerService.reconcileRunLedger(
        dbClient,
        runId,
      );

      expect(reconciliation.employeeCount).toBe(1);
      expect(reconciliation.totalEarningsPaise).toBe(2000000);
      expect(reconciliation.totalStatutoryDeductionsPaise).toBe(215600);
      expect(reconciliation.totalOtherDeductionsPaise).toBe(150000);
      expect(reconciliation.totalNetPayPaise).toBe(1634400);
      expect(reconciliation.totalEmployerContributionsPaise).toBe(246200);

      // Crucial Financial Invariant:
      // Earnings - Statutory - Other = Net Pay
      expect(reconciliation.differencePaise).toBe(0);
      expect(reconciliation.isBalanced).toBe(true);

      // Verify entries can be queried back with worker details
      const entries = await SalaryLedgerService.getRunLedger(dbClient, runId);
      expect(entries.length).toBe(13);
      expect(entries[0].employeeCode).toBe("VDWF-2026-0035");
      expect(entries[0].employeeName).toBe("Sunil Solanki");
    });
  });
});
