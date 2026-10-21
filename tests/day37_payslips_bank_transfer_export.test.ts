import { describe, it, expect } from "vitest";
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import { D1Database, createD1Client } from "@vd/database";
import { PayslipService, numberToWordsRupees } from "../apps/api/src/services/payslip.service";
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

describe("Day 37: Payslip PDF Individual & Batch Generation; Bank Salary-Transfer Export", () => {
  const userId = "usr-ops-day37";
  const empId = "00000000-0000-4000-8000-000000000037";
  const clientId = "cli-day37-01";
  const siteId = "site-day37-01";
  const shiftId = "shift-day37-01";
  const periodId = "00000000-0000-4000-8000-000000000726";
  const runId = "00000000-0000-4000-8000-000000000099";
  const payslipId = "00000000-0000-4000-8000-000000000888";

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

      INSERT INTO employees (id, employee_code, full_name, phone, trade, employment_status, bank_account_number, bank_ifsc_code, pan_reference, uan_reference, esic_reference)
      VALUES ('${empId}', 'VDWF-2026-0037', 'Mahesh Parmar', '+919876543237', 'Electrician Grade 1', 'ACTIVE', '91987654323701', 'HDFC0001234', 'ABCDE1234F', '101234567890', '31234567890123456');

      INSERT INTO client_companies (id, company_name, trade_name, status, punch_policy)
      VALUES ('${clientId}', 'L&T Energy Hydrocarbon', 'L&T Energy', 'ACTIVE', 'GPS');

      INSERT INTO sites (id, client_company_id, site_name, site_code, latitude, longitude, geofence_radius_meters, status)
      VALUES ('${siteId}', '${clientId}', 'Hazira Offshore Module Yard', 'SITE-HAZ-01', 21.1702, 72.8311, 200, 'ACTIVE');

      INSERT INTO shifts (id, client_company_id, site_id, shift_name, shift_code, start_time, end_time, status)
      VALUES ('${shiftId}', '${clientId}', '${siteId}', 'General Day', 'GEN-01', '08:00', '17:00', 'ACTIVE');

      INSERT INTO deployments (id, employee_id, client_company_id, site_id, shift_id, start_date, billing_rate_paise, trade, status)
      VALUES ('dep-37', '${empId}', '${clientId}', '${siteId}', '${shiftId}', '2026-06-01', 5000000, 'Electrician Grade 1', 'ACTIVE');

      INSERT INTO payroll_periods (id, period_month, period_year, start_date, end_date, total_calendar_days, status)
      VALUES ('${periodId}', 6, 2026, '2026-06-01', '2026-06-30', 30, 'OPEN');

      INSERT INTO payroll_runs (id, payroll_period_id, run_number, run_type, status, total_employees, total_gross_paise, total_deductions_paise, total_net_paise)
      VALUES ('${runId}', '${periodId}', 1, 'REGULAR', 'FINALIZED', 1, 2000000, 365600, 1634400);

      INSERT INTO payslips (
        id, payroll_run_id, employee_id, payable_days, present_days,
        basic_earned_paise, hra_earned_paise, conveyance_earned_paise, special_allowance_earned_paise, ot_pay_paise, bonus_paise, gross_earnings_paise,
        pf_employee_paise, pf_employer_paise, esic_employee_paise, esic_employer_paise, pt_paise, lwf_paise, lwf_employer_paise,
        advances_deduction_paise, other_deductions_paise, total_deductions_paise, net_payable_paise, payment_status
      )
      VALUES (
        '${payslipId}', '${runId}', '${empId}', 30, 30,
        1400000, 200000, 100000, 100000, 200000, 0, 2000000,
        168000, 168000, 15000, 65000, 20000, 600, 1200,
        100000, 62000, 365600, 1634400, 'UNPAID'
      );
    `);
  }

  describe("1. Currency to Words Engine", () => {
    it("should accurately convert Rupee amounts into English words", () => {
      expect(numberToWordsRupees(16344)).toBe("Rupees Sixteen Thousand Three Hundred Forty-Four Only");
      expect(numberToWordsRupees(0)).toBe("Rupees Zero Only");
      expect(numberToWordsRupees(150000)).toBe("Rupees One Lakh Fifty Thousand Only");
      expect(numberToWordsRupees(1250)).toBe("Rupees One Thousand Two Hundred Fifty Only");
    });
  });

  describe("2. Individual Payslip Data & HTML Generator", () => {
    it("should retrieve full payslip data model with masked sensitive fields and words conversion", async () => {
      const { syncDb, d1 } = setupTestDb();
      seedBaselineData(syncDb);
      const dbClient = createD1Client(d1);

      const payslipData = await PayslipService.getPayslipData(dbClient, payslipId);

      expect(payslipData.employeeCode).toBe("VDWF-2026-0037");
      expect(payslipData.fullName).toBe("Mahesh Parmar");
      expect(payslipData.clientCompanyName).toBe("L&T Energy Hydrocarbon");
      expect(payslipData.siteName).toBe("Hazira Offshore Module Yard");
      expect(payslipData.netPayablePaise).toBe(1634400); // ₹16,344.00
      expect(payslipData.netPayableRupeesWords).toBe("Rupees Sixteen Thousand Three Hundred Forty-Four Only");

      // Verify privacy masking
      expect(payslipData.bankAccountNumberMasked).toBe("XXXXXXXXXX3701");
      expect(payslipData.panReferenceMasked).toBe("XXXXXX234F");

      // Verify breakdown totals
      expect(payslipData.earnings.totalGrossPaise).toBe(2000000);
      expect(payslipData.deductions.totalDeductionsPaise).toBe(365600);
      expect(payslipData.employerContributions.totalEmployerPaise).toBe(234200);
    });

    it("should render clean, print-ready HTML with employer header and dual earnings/deductions tables", async () => {
      const { syncDb, d1 } = setupTestDb();
      seedBaselineData(syncDb);
      const dbClient = createD1Client(d1);

      const payslipData = await PayslipService.getPayslipData(dbClient, payslipId);
      const html = PayslipService.renderPayslipHtml(payslipData);

      expect(html).toContain("VD Workforce Private Limited");
      expect(html).toContain("Salary Slip &bull; June 2026");
      expect(html).toContain("Mahesh Parmar");
      expect(html).toContain("VDWF-2026-0037");
      expect(html).toContain("Basic Pay");
      expect(html).toContain("₹14,000.00");
      expect(html).toContain("Total Gross Earnings (A)");
      expect(html).toContain("₹20,000.00");
      expect(html).toContain("Provident Fund (12%)");
      expect(html).toContain("Professional Tax (PT)");
      expect(html).toContain("Total Deductions (B)");
      expect(html).toContain("₹3,656.00");
      expect(html).toContain("₹16,344.00");
      expect(html).toContain("Rupees Sixteen Thousand Three Hundred Forty-Four Only");
      expect(html).toContain("Employer Statutory Contributions (Not Deducted From Net Pay)");
    });

    it("should render run batch payslips bundle with CSS print page breaks", async () => {
      const { syncDb, d1 } = setupTestDb();
      seedBaselineData(syncDb);
      const dbClient = createD1Client(d1);

      const batchHtml = await PayslipService.renderRunBatchPayslipsHtml(dbClient, runId);

      expect(batchHtml).toContain("Batch Payslips - Run " + runId);
      expect(batchHtml).toContain("Mahesh Parmar");
      expect(batchHtml).toContain("page-break");
    });
  });

  describe("3. Bank Salary-Transfer Export Adapter (NEFT/Corporate CMS)", () => {
    it("should generate NEFT CSV batch file and verify checksum reconciliation with payroll run total net pay", async () => {
      const { syncDb, d1 } = setupTestDb();
      seedBaselineData(syncDb);
      const dbClient = createD1Client(d1);

      const exportResult = await BankTransferService.generateBatch(
        dbClient,
        {
          payrollRunId: runId,
          bankCode: "HDFC",
          paymentMode: "NEFT",
          fileFormat: "CSV",
        },
        authContext,
      );

      expect(exportResult.batch).toBeDefined();
      expect(exportResult.batch.batchNumber).toMatch(/^BATCH-\d{8}-\d{4}$/);
      expect(exportResult.batch.bankCode).toBe("HDFC");
      expect(exportResult.batch.paymentMode).toBe("NEFT");
      expect(exportResult.batch.totalRecords).toBe(1);
      expect(exportResult.batch.totalAmountPaise).toBe(1634400);

      // Verify reconciliation with run net total
      expect(exportResult.reconciliation.isReconciled).toBe(true);
      expect(exportResult.reconciliation.batchTotalPaise).toBe(1634400);
      expect(exportResult.reconciliation.runTotalNetPaise).toBe(1634400);
      expect(exportResult.reconciliation.differencePaise).toBe(0);

      // Verify CSV layout
      const csv = exportResult.batch.fileContent!;
      expect(csv).toContain("RecordType,BeneficiaryName,AccountNumber,IFSCCode,AmountRupees,Narration,EmployeeCode,PaymentMode");
      expect(csv).toContain('NEFT,"Mahesh Parmar","91987654323701","HDFC0001234",16344.00,"SALARY VDWF VDWF-2026-0037","VDWF-2026-0037",NEFT');
    });
  });
});
