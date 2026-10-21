import { describe, it, expect } from "vitest";
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import { D1Database, createD1Client } from "@vd/database";
import { StatutoryService } from "../apps/api/src/services/statutory.service";
import { AdvanceService } from "../apps/api/src/services/advance.service";
import { SalaryLedgerService } from "../apps/api/src/services/salary-ledger.service";
import { PayrollRunService } from "../apps/api/src/services/payroll-run.service";
import { BankTransferService } from "../apps/api/src/services/bank-transfer.service";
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

describe("Day 38: Accuracy Verification, Multi-layer Financial Reconciliation & Edge Cases", () => {
  const opsUser = "usr-ops-day38";
  const authContext: AuthContext = {
    userId: opsUser,
    role: SystemRole.OPS,
    permissions: ["*"],
    isActive: true,
  };

  describe("1. Hand-Calculated Edge Cases: Mid-Month Joining & Mid-Month Exit", () => {
    it("Case A: Mid-Month Joining (15 payable days out of 30 calendar days)", () => {
      // Base salary: ₹16,000 (1,600,000 paise). Pro-rated 15/30 = ₹8,000 (800,000 paise).
      const proRatedBasicPaise = Math.round((1600000 * 15) / 30);
      expect(proRatedBasicPaise).toBe(800000);

      // PF: 12% of ₹8,000 = ₹960 (96,000 paise)
      const pf = StatutoryService.calculatePf({
        pfApplicable: true,
        proRatedBasicPaise,
        baseSalaryPaise: 1600000,
        config: {
          id: "cfg",
          name: "Standard",
          payCycleStartDay: 1,
          payCycleEndDay: 30,
          payableDaysMode: "CALENDAR_DAYS",
          workHoursPerDay: 8,
          otMultiplier: 2,
          pfEmployeePercent: 12,
          pfEmployerPercent: 12,
          pfWageCeilingPaise: 1500000,
          esicEmployeePercent: 0.75,
          esicEmployerPercent: 3.25,
          esicWageCeilingPaise: 2100000,
          createdAt: "",
          updatedAt: "",
        },
      });
      expect(pf.employeePaise).toBe(96000); // Exactly ₹960.00
      expect(pf.employerPaise).toBe(96000);

      // EPS: 8.33% of ₹8,000 -> Math.round(800,000 * (25/300)) = 66,667 paise (₹666.67)
      expect(pf.employerEpsPaise).toBe(66667);
      // EPF: 96,000 - 66,667 = 29,333 paise (₹293.33)
      expect(pf.employerEpfPaise).toBe(29333);
      expect(pf.employerEpsPaise + pf.employerEpfPaise).toBe(pf.employerPaise);
    });

    it("Case B: Mid-Month Relieving (10 payable days out of 31 calendar days in May)", () => {
      // Base: ₹31,000 (3,100,000 paise). 10/31 = exactly ₹10,000 (1,000,000 paise)
      const proRatedBasicPaise = Math.round((3100000 * 10) / 31);
      expect(proRatedBasicPaise).toBe(1000000);

      const pf = StatutoryService.calculatePf({
        pfApplicable: true,
        proRatedBasicPaise,
        baseSalaryPaise: 3100000,
        config: {
          id: "cfg",
          name: "Standard",
          payCycleStartDay: 1,
          payCycleEndDay: 31,
          payableDaysMode: "CALENDAR_DAYS",
          workHoursPerDay: 8,
          otMultiplier: 2,
          pfEmployeePercent: 12,
          pfEmployerPercent: 12,
          pfWageCeilingPaise: 1500000,
          esicEmployeePercent: 0.75,
          esicEmployerPercent: 3.25,
          esicWageCeilingPaise: 2100000,
          createdAt: "",
          updatedAt: "",
        },
      });
      expect(pf.employeePaise).toBe(120000); // 12% of ₹10,000 = ₹1,200.00
    });

    it("Case C: February Maharashtra PT reconciliation (₹300 vs ₹200)", () => {
      const jan = StatutoryService.calculatePt({
        ptApplicable: true,
        grossEarningsPaise: 2000000,
        periodMonth: 1,
        state: "MAHARASHTRA",
      });
      const feb = StatutoryService.calculatePt({
        ptApplicable: true,
        grossEarningsPaise: 2000000,
        periodMonth: 2,
        state: "MAHARASHTRA",
      });

      expect(jan.ptPaise).toBe(20000); // ₹200 in January
      expect(feb.ptPaise).toBe(30000); // ₹300 in February
      // 11 months * ₹200 + 1 month * ₹300 = ₹2,500 exact statutory annual cap
      const annualPt = 11 * jan.ptPaise + feb.ptPaise;
      expect(annualPt).toBe(250000); // Exactly ₹2,500.00
    });

    it("Case D: ESIC Wage Ceiling Boundary (₹21,000 eligible vs ₹21,001 exempt)", () => {
      const config: any = {
        esicWageCeilingPaise: 2100000,
        esicEmployeePercent: 0.75,
        esicEmployerPercent: 3.25,
        esicRoundingRule: "ROUND_UP_RUPEE",
        esicDailyWageExemptionPaise: 17600,
      };

      // Exactly on ceiling: ₹21,000.00 (2,100,000 paise)
      const eligible = StatutoryService.calculateEsic({
        esicApplicable: true,
        grossEarningsPaise: 2100000,
        payableDays: 26,
        config,
      });
      expect(eligible.eligible).toBe(true);
      // 0.75% of ₹21,000 = ₹157.50 -> rounded up to rupee = ₹158.00 (15,800 paise)
      expect(eligible.employeePaise).toBe(15800);
      // 3.25% of ₹21,000 = ₹682.50 -> rounded up to rupee = ₹683.00 (68,300 paise)
      expect(eligible.employerPaise).toBe(68300);

      // Above ceiling by 1 rupee: ₹21,001.00 (2,100,100 paise)
      const exempt = StatutoryService.calculateEsic({
        esicApplicable: true,
        grossEarningsPaise: 2100100,
        payableDays: 26,
        config,
      });
      expect(exempt.eligible).toBe(false);
      expect(exempt.ineligibilityReason).toBe("WAGE_CEILING_EXCEEDED");
      expect(exempt.employeePaise).toBe(0);
      expect(exempt.employerPaise).toBe(0);
    });

    it("Case E: ESIC Daily Wage Exemption (Daily wage <= ₹176: employee 0%, employer 3.25%)", () => {
      const config: any = {
        esicWageCeilingPaise: 2100000,
        esicEmployeePercent: 0.75,
        esicEmployerPercent: 3.25,
        esicRoundingRule: "ROUND_UP_RUPEE",
        esicDailyWageExemptionPaise: 17600,
      };

      // ₹4,000 across 26 days -> daily wage = 400000 / 26 = ₹153.85 (15385 paise <= 17600 paise)
      const result = StatutoryService.calculateEsic({
        esicApplicable: true,
        grossEarningsPaise: 400000,
        payableDays: 26,
        config,
      });
      expect(result.eligible).toBe(true);
      expect(result.isDailyWageExempt).toBe(true);
      expect(result.employeePaise).toBe(0); // Zero employee contribution
      // 3.25% of ₹4,000 = ₹130.00
      expect(result.employerPaise).toBe(13000);
    });

    it("Case F: Advance Recovery Installment Remainder Partitioning", async () => {
      const { syncDb, d1 } = setupTestDb();
      const dbClient = createD1Client(d1);

      const empId = "00000000-0000-4000-8000-000000000899";
      syncDb.exec(`
        INSERT INTO roles (id, name, description) VALUES ('role-ops', 'OPS_ADMIN', 'Ops');
        INSERT INTO users (id, role_id, email, password_hash, status) VALUES ('${opsUser}', 'role-ops', 'ops@vd.com', 'hash', 'ACTIVE');
        INSERT INTO employees (id, employee_code, full_name, phone, trade, employment_status)
        VALUES ('${empId}', 'VDWF-TEST-899', 'Ramesh Patel', '+919876543899', 'Helper', 'ACTIVE');
      `);

      // Disburse ₹10,000 in 3 installments -> 1000000 / 3 = 333333 with remainder 1 paise.
      // Expected: installment 1 = 333,333 paise; installment 2 = 333,333 paise; installment 3 = 333,334 paise.
      // Total = 333333 + 333333 + 333334 = 1,000,000 paise (exact zero-leakage).
      const adv = await AdvanceService.createAdvance(
        dbClient,
        {
          employeeId: empId,
          advanceAmountPaise: 1000000,
          installmentCount: 3,
          disbursementDate: "2026-06-30",
          purpose: "Festival Advance",
        },
        authContext,
      );

      expect(adv.advanceAmountPaise).toBe(1000000);
      expect(adv.schedules).toHaveLength(3);
      expect(adv.schedules![0].scheduledAmountPaise).toBe(333333);
      expect(adv.schedules![1].scheduledAmountPaise).toBe(333333);
      expect(adv.schedules![2].scheduledAmountPaise).toBe(333334);
      const totalSchedules = adv.schedules!.reduce((acc, s) => acc + s.scheduledAmountPaise, 0);
      expect(totalSchedules).toBe(1000000);
    });
  });

  describe("2. Multi-Layer Financial Reconciliation Across Services, Ledger, Payslips and Bank Transfer", () => {
    it("should reconcile all financial layers with zero difference across payslips, ledger, and bank transfer batch", async () => {
      const { syncDb, d1 } = setupTestDb();
      const dbClient = createD1Client(d1);

      const periodId = "00000000-0000-4000-8000-000000000838";
      const clientId = "cli-rec-01";
      const siteId = "site-rec-01";
      const shiftId = "shift-rec-01";
      const emp1Id = "00000000-0000-4000-8000-000000000801";
      const emp2Id = "00000000-0000-4000-8000-000000000802";

      syncDb.exec(`
        INSERT INTO roles (id, name, description) VALUES ('role-ops', 'OPS_ADMIN', 'Ops');
        INSERT INTO users (id, role_id, email, password_hash, status) VALUES ('${opsUser}', 'role-ops', 'ops@vd.com', 'hash', 'ACTIVE');

        INSERT INTO client_companies (id, company_name, trade_name, status, punch_policy)
        VALUES ('${clientId}', 'L&T Power Ltd', 'L&T Power', 'ACTIVE', 'GPS');

        INSERT INTO sites (id, client_company_id, site_name, site_code, latitude, longitude, geofence_radius_meters, status)
        VALUES ('${siteId}', '${clientId}', 'Thermal Plant Unit 4', 'SITE-PWR-01', 21.0, 72.0, 200, 'ACTIVE');

        INSERT INTO shifts (id, client_company_id, site_id, shift_name, shift_code, start_time, end_time, status)
        VALUES ('${shiftId}', '${clientId}', '${siteId}', 'General', 'GEN', '08:00', '17:00', 'ACTIVE');

        -- Worker 1: Skilled Welder (Basic ₹15,000 + HRA ₹3,000 + Conv ₹1,000 + Special ₹1,000 = ₹20,000)
        INSERT INTO employees (id, employee_code, full_name, phone, trade, employment_status, bank_account_number, bank_ifsc_code, pan_reference)
        VALUES ('${emp1Id}', 'VDWF-REC-001', 'Arjun Dave', '+919876543801', 'Welder', 'ACTIVE', '987654380101', 'HDFC0001111', 'ABCDE1111A');

        -- Worker 2: Helper (Basic ₹10,000 + HRA ₹2,000 = ₹12,000)
        INSERT INTO employees (id, employee_code, full_name, phone, trade, employment_status, bank_account_number, bank_ifsc_code, pan_reference)
        VALUES ('${emp2Id}', 'VDWF-REC-002', 'Bhavik Shah', '+919876543802', 'Helper', 'ACTIVE', '987654380201', 'HDFC0002222', 'ABCDE2222B');

        INSERT INTO deployments (id, employee_id, client_company_id, site_id, shift_id, start_date, billing_rate_paise, trade, status)
        VALUES 
          ('dep-r1', '${emp1Id}', '${clientId}', '${siteId}', '${shiftId}', '2026-06-01', 5000000, 'Welder', 'ACTIVE'),
          ('dep-r2', '${emp2Id}', '${clientId}', '${siteId}', '${shiftId}', '2026-06-01', 3500000, 'Helper', 'ACTIVE');

        INSERT INTO salary_structures (id, employee_id, base_salary_paise, hra_paise, conveyance_paise, special_allowance_paise, gross_salary_paise, pf_applicable, esic_applicable, pt_applicable, effective_from, status)
        VALUES 
          ('ss-r1', '${emp1Id}', 1500000, 300000, 100000, 100000, 2000000, 1, 1, 1, '2026-01-01', 'ACTIVE'),
          ('ss-r2', '${emp2Id}', 1000000, 200000, 0, 0, 1200000, 1, 1, 1, '2026-01-01', 'ACTIVE');

        INSERT INTO payroll_configurations (id, name, is_default, bonus_applicable, bonus_percent, bonus_wage_ceiling_paise, bonus_min_working_days)
        VALUES ('default', 'Default Policy', 1, 1, 8.33, 700000, 30);

        INSERT INTO payroll_periods (id, period_month, period_year, start_date, end_date, total_calendar_days, status)
        VALUES ('${periodId}', 6, 2026, '2026-06-01', '2026-06-30', 30, 'OPEN');
      `);

      // Seed 30 days present for both workers in June 2026
      for (let day = 1; day <= 30; day++) {
        const dateStr = `2026-06-${String(day).padStart(2, "0")}`;
        syncDb.exec(`
          INSERT INTO attendance_records (id, employee_id, attendance_date, status, is_paid, total_work_minutes, is_late, created_at, updated_at)
          VALUES 
            ('att-r1-${day}', '${emp1Id}', '${dateStr}', 'PRESENT', 1, 480, 0, '2026-06-01T00:00:00Z', '2026-06-01T00:00:00Z'),
            ('att-r2-${day}', '${emp2Id}', '${dateStr}', 'PRESENT', 1, 480, 0, '2026-06-01T00:00:00Z', '2026-06-01T00:00:00Z');
        `);
      }

      // Step 1: Execute Draft Run
      const { run } = await PayrollRunService.createDraftRun(
        dbClient,
        { payrollPeriodId: periodId },
        authContext,
      );

      expect(run.totalEmployees).toBe(2);
      expect(run.totalGrossPaise).toBe(3200000); // ₹20,000 + ₹12,000 = ₹32,000

      // Step 2: Verify Salary Ledger Reconciliation
      const ledgerRecon = await SalaryLedgerService.reconcileRunLedger(dbClient, run.id);
      expect(ledgerRecon.isBalanced).toBe(true);
      expect(ledgerRecon.differencePaise).toBe(0);
      expect(ledgerRecon.totalEarningsPaise).toBe(run.totalGrossPaise);
      expect(ledgerRecon.totalNetPayPaise).toBe(run.totalNetPaise);

      // Step 3: Generate Bank Transfer Batch
      const bankResult = await BankTransferService.generateBatch(
        dbClient,
        {
          payrollRunId: run.id,
          bankCode: "HDFC",
          paymentMode: "NEFT",
          fileFormat: "CSV",
        },
        authContext,
      );

      // Crucial Cross-Layer Invariant:
      // Bank Transfer Batch Total === Run Total Net Pay === Ledger Total Net Pay
      expect(bankResult.reconciliation.isReconciled).toBe(true);
      expect(bankResult.batch.totalAmountPaise).toBe(run.totalNetPaise);
      expect(bankResult.reconciliation.differencePaise).toBe(0);
      expect(bankResult.beneficiaries).toHaveLength(2);
    });
  });
});
