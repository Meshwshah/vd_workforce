import { describe, it, expect } from "vitest";
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import { D1Database, createD1Client } from "@vd/database";
import { StatutoryService } from "../apps/api/src/services/statutory.service";
import { AuthContext, SystemRole } from "@vd/shared";

/**
 * Creates an in-memory SQLite database initialized with all migrations up to Day 34 (0019).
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
                  changes: info.changes,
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

describe("Day 34: Professional Tax (PT), Labour Welfare Fund (LWF) & Statutory Bonus Engine", () => {
  describe("1. Professional Tax (PT) Slabs Engine", () => {
    it("should exempt gross <= ₹12,000 and deduct ₹200 above ₹12,000 for Gujarat", () => {
      // Under ₹12,000 (e.g. ₹10,000 / 1,000,000 paise)
      const belowGJ = StatutoryService.calculatePt({
        ptApplicable: true,
        grossEarningsPaise: 1000000,
        periodMonth: 5,
        state: "GUJARAT",
      });
      expect(belowGJ.eligible).toBe(true);
      expect(belowGJ.ptPaise).toBe(0);

      // Above ₹12,000 (e.g. ₹15,000 / 1,500,000 paise)
      const aboveGJ = StatutoryService.calculatePt({
        ptApplicable: true,
        grossEarningsPaise: 1500000,
        periodMonth: 5,
        state: "GUJARAT",
      });
      expect(aboveGJ.eligible).toBe(true);
      expect(aboveGJ.ptPaise).toBe(20000); // ₹200.00
      expect(aboveGJ.slabApplied?.id).toBe("GJ_2");
    });

    it("should calculate Maharashtra standard slabs with February ₹300 spike", () => {
      // Gross ₹9,000 (between ₹7,501 and ₹10,000) -> ₹175 (17,500 paise)
      const slab2 = StatutoryService.calculatePt({
        ptApplicable: true,
        grossEarningsPaise: 900000,
        periodMonth: 1, // January
        state: "MAHARASHTRA",
        gender: "MALE",
      });
      expect(slab2.ptPaise).toBe(17500);

      // Gross ₹20,000 in January -> ₹200 (20,000 paise)
      const janMH = StatutoryService.calculatePt({
        ptApplicable: true,
        grossEarningsPaise: 2000000,
        periodMonth: 1,
        state: "MAHARASHTRA",
        gender: "MALE",
      });
      expect(janMH.ptPaise).toBe(20000);

      // Gross ₹20,000 in February -> ₹300 (30,000 paise) for annual ₹2,500 reconciliation
      const febMH = StatutoryService.calculatePt({
        ptApplicable: true,
        grossEarningsPaise: 2000000,
        periodMonth: 2, // February
        state: "MAHARASHTRA",
        gender: "MALE",
      });
      expect(febMH.ptPaise).toBe(30000); // ₹300.00 in February
    });

    it("should exempt female workers in Maharashtra earning <= ₹25,000", () => {
      const femaleExempt = StatutoryService.calculatePt({
        ptApplicable: true,
        grossEarningsPaise: 2200000, // ₹22,000 <= ₹25,000
        periodMonth: 5,
        state: "MAHARASHTRA",
        gender: "FEMALE",
      });
      expect(femaleExempt.ptPaise).toBe(0);
      expect(femaleExempt.notes).toContain("Maharashtra female wage earner exemption");

      // Female earning > ₹25,000
      const femaleTaxable = StatutoryService.calculatePt({
        ptApplicable: true,
        grossEarningsPaise: 3000000, // ₹30,000
        periodMonth: 5,
        state: "MAHARASHTRA",
        gender: "FEMALE",
      });
      expect(femaleTaxable.ptPaise).toBe(20000);
    });

    it("should return zero deduction if PT is marked not applicable", () => {
      const res = StatutoryService.calculatePt({
        ptApplicable: false,
        grossEarningsPaise: 2500000,
        periodMonth: 5,
        state: "GUJARAT",
      });
      expect(res.eligible).toBe(false);
      expect(res.ptPaise).toBe(0);
    });
  });

  describe("2. Labour Welfare Fund (LWF) Engine", () => {
    it("should deduct ₹0 in non-contribution months (e.g. Month 3 / March)", () => {
      const nonContrib = StatutoryService.calculateLwf({
        lwfApplicable: true,
        grossEarningsPaise: 1500000,
        periodMonth: 3, // March
        state: "GUJARAT",
      });
      expect(nonContrib.eligible).toBe(true);
      expect(nonContrib.isContributionMonth).toBe(false);
      expect(nonContrib.employeePaise).toBe(0);
      expect(nonContrib.employerPaise).toBe(0);
    });

    it("should deduct Gujarat statutory rates in June (Month 6) and December (Month 12)", () => {
      // June
      const juneGJ = StatutoryService.calculateLwf({
        lwfApplicable: true,
        grossEarningsPaise: 1500000,
        periodMonth: 6,
        state: "GUJARAT",
      });
      expect(juneGJ.eligible).toBe(true);
      expect(juneGJ.isContributionMonth).toBe(true);
      expect(juneGJ.employeePaise).toBe(600); // ₹6.00
      expect(juneGJ.employerPaise).toBe(1200); // ₹12.00
      expect(juneGJ.totalContributionPaise).toBe(1800); // ₹18.00

      // December
      const decGJ = StatutoryService.calculateLwf({
        lwfApplicable: true,
        grossEarningsPaise: 1500000,
        periodMonth: 12,
        state: "GUJARAT",
      });
      expect(decGJ.employeePaise).toBe(600);
      expect(decGJ.employerPaise).toBe(1200);
    });

    it("should apply Maharashtra statutory rates in contribution months", () => {
      const juneMH = StatutoryService.calculateLwf({
        lwfApplicable: true,
        grossEarningsPaise: 1500000, // > ₹3,000
        periodMonth: 6,
        state: "MAHARASHTRA",
      });
      expect(juneMH.eligible).toBe(true);
      expect(juneMH.isContributionMonth).toBe(true);
      expect(juneMH.employeePaise).toBe(1200); // ₹12.00
      expect(juneMH.employerPaise).toBe(3600); // ₹36.00
      expect(juneMH.totalContributionPaise).toBe(4800); // ₹48.00
    });
  });

  describe("3. Payment of Bonus Act, 1965 Engine", () => {
    it("should reject bonus eligibility if employee worked fewer than 30 days", () => {
      const under30 = StatutoryService.calculateBonus({
        bonusApplicable: true,
        proRatedBasicPaise: 800000,
        workingDays: 20, // Less than 30 days
      });
      expect(under30.eligible).toBe(false);
      expect(under30.bonusPaise).toBe(0);
      expect(under30.ineligibilityReason).toContain("Worked 20 days");
    });

    it("should compute statutory 8.33% bonus capped at ₹7,000 ceiling", () => {
      // Basic ₹6,000 (< ₹7,000 ceiling) -> 8.33% of ₹6,000 = ₹499.80 -> 49,980 paise
      const belowCeiling = StatutoryService.calculateBonus({
        bonusApplicable: true,
        proRatedBasicPaise: 600000,
        workingDays: 30,
      });
      expect(belowCeiling.eligible).toBe(true);
      expect(belowCeiling.bonusEligibleWagesPaise).toBe(600000);
      expect(belowCeiling.bonusPaise).toBe(49980); // Math.round(600000 * 0.0833)

      // Basic ₹15,000 (> ₹7,000 ceiling) -> capped at ₹7,000 (700,000 paise) -> 8.33% = 58,310 paise
      const aboveCeiling = StatutoryService.calculateBonus({
        bonusApplicable: true,
        proRatedBasicPaise: 1500000,
        workingDays: 31,
      });
      expect(aboveCeiling.eligible).toBe(true);
      expect(aboveCeiling.bonusEligibleWagesPaise).toBe(700000);
      expect(aboveCeiling.bonusPaise).toBe(58310); // Math.round(700000 * 0.0833)
    });
  });

  describe("4. End-to-End Statutory Service Integration with Day 34 Deductions", () => {
    it("should calculate and persist complete statutory record with PF, ESIC, PT, LWF, Bonus and net salary", async () => {
      const { syncDb, d1 } = setupTestDb();

      // Seed required entities
      const userId = "usr-ops-1";
      const empId = "emp-worker-1";
      const clientId = "cli-corp-1";
      const siteId = "site-1";
      const shiftId = "shift-1";
      const depId = "dep-1";

      syncDb.exec(`
        INSERT INTO roles (id, name, description)
        VALUES ('role-ops', 'OPS_ADMIN', 'Operations Staff');

        INSERT INTO users (id, role_id, email, password_hash, status)
        VALUES ('${userId}', 'role-ops', 'ops@vd.com', 'hash', 'ACTIVE');

        INSERT INTO employees (id, employee_code, full_name, phone, trade, employment_status)
        VALUES ('${empId}', 'VD-EMP-001', 'Ramesh Patel', '+919876543210', 'Electrician', 'ACTIVE');

        INSERT INTO client_companies (id, company_name, trade_name, status, punch_policy)
        VALUES ('${clientId}', 'L&T Construction', 'L&T', 'ACTIVE', 'GPS');

        INSERT INTO sites (id, client_company_id, site_name, site_code, latitude, longitude, geofence_radius_meters, status)
        VALUES ('${siteId}', '${clientId}', 'Project Metro Line', 'SITE-01', 23.0225, 72.5714, 200, 'ACTIVE');

        INSERT INTO shifts (id, client_company_id, site_id, shift_name, shift_code, start_time, end_time, status)
        VALUES ('${shiftId}', '${clientId}', '${siteId}', 'General Shift', 'GEN-01', '09:00', '18:00', 'ACTIVE');

        INSERT INTO deployments (id, employee_id, client_company_id, site_id, shift_id, start_date, billing_rate_paise, trade, status)
        VALUES ('${depId}', '${empId}', '${clientId}', '${siteId}', '${shiftId}', '2026-06-01', 5000000, 'Electrician', 'ACTIVE');

        INSERT INTO salary_structures (id, employee_id, base_salary_paise, hra_paise, conveyance_paise, special_allowance_paise, gross_salary_paise, pf_applicable, esic_applicable, pt_applicable, effective_from, status)
        VALUES ('sal-1', '${empId}', 1400000, 200000, 100000, 100000, 1800000, 1, 1, 1, '2026-01-01', 'ACTIVE');

        INSERT INTO payroll_configurations (id, name, is_default, pt_slabs_json, lwf_settings_json, bonus_applicable, bonus_percent, bonus_wage_ceiling_paise, bonus_min_working_days)
        VALUES (
          'default',
          'Standard Policy',
          1,
          '[{"id":"GJ_1","minGrossPaise":0,"maxGrossPaise":1200000,"ptPaise":0},{"id":"GJ_2","minGrossPaise":1200001,"maxGrossPaise":null,"ptPaise":20000}]',
          '{"state":"GUJARAT","employeeContributionPaise":600,"employerContributionPaise":1200,"frequency":"HALF_YEARLY","contributionMonths":[6,12]}',
          1,
          8.33,
          700000,
          30
        );
      `);

      // Seed 30 days of attendance in June 2026
      for (let day = 1; day <= 30; day++) {
        const dateStr = `2026-06-${String(day).padStart(2, "0")}`;
        syncDb.exec(`
          INSERT INTO attendance_records (id, employee_id, attendance_date, status, is_paid, total_work_minutes, is_late, created_at, updated_at)
          VALUES ('att-${day}', '${empId}', '${dateStr}', 'PRESENT', 1, 480, 0, '2026-06-01T00:00:00Z', '2026-06-01T00:00:00Z');
        `);
      }

      const authContext: AuthContext = {
        userId,
        role: SystemRole.OPS,
        permissions: ["*"],
        isActive: true,
      };

      const dbClient = createD1Client(d1);

      // Execute calculation for Month 6 (June 2026) - LWF contribution month
      const calcResult = await StatutoryService.calculateEmployeeStatutory(
        dbClient,
        empId,
        6,
        2026,
        authContext,
      );

      expect(calcResult.employeeId).toBe(empId);
      expect(calcResult.periodMonth).toBe(6);
      expect(calcResult.periodYear).toBe(2026);

      // Verify PF
      expect(calcResult.pf.eligible).toBe(true);
      expect(calcResult.pf.employeePaise).toBeGreaterThan(0);

      // Verify PT (Gross > ₹12k in Gujarat -> ₹200 / 20,000 paise)
      expect(calcResult.pt?.eligible).toBe(true);
      expect(calcResult.ptPaise).toBe(20000);

      // Verify LWF (June is contribution month in Gujarat -> ₹6 employee, ₹12 employer)
      expect(calcResult.lwf?.isContributionMonth).toBe(true);
      expect(calcResult.lwfEmployeePaise).toBe(600);
      expect(calcResult.lwfEmployerPaise).toBe(1200);

      // Verify net salary formula:
      // netSalary = grossEarnings + bonus - (pfEmp + esicEmp + pt + lwfEmp)
      const expectedDeductions =
        calcResult.pf.employeePaise +
        calcResult.esic.employeePaise +
        (calcResult.ptPaise || 0) +
        (calcResult.lwfEmployeePaise || 0);

      expect(calcResult.totalEmployeeDeductionsPaise).toBe(expectedDeductions);
      expect(calcResult.netSalaryPaise).toBe(
        Math.max(0, calcResult.grossEarningsPaise - expectedDeductions),
      );
      expect(calcResult.bonusPaise).toBe(58310); // 8.33% statutory annual bonus accrued

      // Verify persistence in SQLite
      const row = syncDb
        .prepare("SELECT * FROM statutory_calculations WHERE employee_id = ? AND period_month = ?")
        .get(empId, 6) as any;

      expect(row).toBeDefined();
      expect(row.pt_paise).toBe(20000);
      expect(row.lwf_employee_paise).toBe(600);
      expect(row.lwf_employer_paise).toBe(1200);
      expect(row.total_employee_deductions_paise).toBe(expectedDeductions);
    });
  });
});
