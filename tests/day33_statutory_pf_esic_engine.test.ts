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
import { StatutoryService } from "../apps/api/src/services/statutory.service";
import { renderStatutoryBreakdownView } from "../apps/web/src/components/payroll";

/**
 * Creates an in-memory SQLite database initialized with all migrations up to Day 33 (0018).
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

describe("Day 33: Statutory PF & ESIC Calculation Engine", () => {
  let syncDb: DatabaseSync;
  let d1: D1Database;
  let env: Env;

  const opsToken = "test-token-ops-day33-1234567890";
  const clientToken = "test-token-client-day33-1234567890";

  const clientAId = "00000000-0000-4000-8000-000000000101";
  const clientBId = "00000000-0000-4000-8000-000000000102";
  const siteAId = "00000000-0000-4000-8000-000000000201";
  const shiftAId = "00000000-0000-4000-8000-000000000301";

  const empHighId = "00000000-0000-4000-8000-000000000401"; // High earner (> ₹15,000 PF, > ₹21,000 ESIC ceiling)
  const empMidId = "00000000-0000-4000-8000-000000000402";  // Mid earner (< ₹15,000 PF, < ₹21,000 ESIC, eligible for both)
  const empLowId = "00000000-0000-4000-8000-000000000403";  // Low wage worker (daily wage <= ₹176, ESIC employee exempt)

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
        ('role-client', 'CLIENT', 'Client Portal User');
    `);

    // 2. Client Companies, Site, Shift
    syncDb.exec(`
      INSERT INTO client_companies (id, company_name, trade_name, status, punch_policy, created_at, updated_at)
      VALUES 
        ('${clientAId}', 'Tata Precision Ltd', 'Tata Precision', 'ACTIVE', 'GPS', '${nowIso}', '${nowIso}'),
        ('${clientBId}', 'Mahindra Auto Ltd', 'Mahindra Auto', 'ACTIVE', 'GPS', '${nowIso}', '${nowIso}');
    `);
    syncDb.exec(`
      INSERT INTO sites (id, client_company_id, site_name, site_code, latitude, longitude, geofence_radius_meters, status, created_at, updated_at)
      VALUES ('${siteAId}', '${clientAId}', 'Sanand Plant 1', 'SITE-SANAND-01', 19.0760, 72.8777, 200, 'ACTIVE', '${nowIso}', '${nowIso}');
    `);
    syncDb.exec(`
      INSERT INTO shifts (id, client_company_id, site_id, shift_name, shift_code, start_time, end_time, grace_time_minutes, break_duration_minutes, status, created_at, updated_at)
      VALUES ('${shiftAId}', '${clientAId}', '${siteAId}', 'General Day', 'GEN-01', '08:00', '17:00', 15, 60, 'ACTIVE', '${nowIso}', '${nowIso}');
    `);

    // 3. Employee Master (Lifelong Invariant: zero client_company_id)
    syncDb.exec(`
      INSERT INTO employees (id, employee_code, full_name, phone, trade, employment_status, created_at, updated_at)
      VALUES 
        ('${empHighId}', 'VDWF-2026-0001', 'Anand Verma', '+919876543210', 'CNC Operator', 'ACTIVE', '${nowIso}', '${nowIso}'),
        ('${empMidId}', 'VDWF-2026-0002', 'Pooja Sharma', '+919876543211', 'Quality Inspector', 'ACTIVE', '${nowIso}', '${nowIso}'),
        ('${empLowId}', 'VDWF-2026-0003', 'Rajesh Kumar', '+919876543212', 'Trainee Helper', 'ACTIVE', '${nowIso}', '${nowIso}');
    `);

    // 4. Deployments for Client Isolation testing
    syncDb.exec(`
      INSERT INTO deployments (id, employee_id, client_company_id, site_id, shift_id, start_date, billing_rate_paise, trade, status, created_at, updated_at)
      VALUES 
        ('dep-001', '${empHighId}', '${clientAId}', '${siteAId}', '${shiftAId}', '2026-10-01', 5000000, 'CNC Operator', 'ACTIVE', '${nowIso}', '${nowIso}'),
        ('dep-002', '${empMidId}', '${clientAId}', '${siteAId}', '${shiftAId}', '2026-10-01', 5000000, 'Quality Inspector', 'ACTIVE', '${nowIso}', '${nowIso}'),
        ('dep-003', '${empLowId}', '${clientBId}', '${siteAId}', '${shiftAId}', '2026-10-01', 5000000, 'Trainee Helper', 'ACTIVE', '${nowIso}', '${nowIso}');
    `);

    // 5. Active Salary Structures
    // Emp High: Basic 20,000 + HRA 5,000 + Conv 2,000 + Special 1,000 = 28,000 Gross (2,800,000 paise)
    // Emp Mid: Basic 12,000 + HRA 3,000 + Conv 1,000 = 16,000 Gross (1,600,000 paise)
    // Emp Low: Basic 4,200 (420,000 paise for 25 days = 168/day)
    syncDb.exec(`
      INSERT INTO salary_structures (id, employee_id, effective_from, base_salary_paise, hra_paise, conveyance_paise, special_allowance_paise, gross_salary_paise, pf_applicable, esic_applicable, pt_applicable, status, created_at, updated_at)
      VALUES 
        ('ss-emp-high', '${empHighId}', '2026-10-01', 2000000, 500000, 200000, 100000, 2800000, 1, 1, 1, 'ACTIVE', '${nowIso}', '${nowIso}'),
        ('ss-emp-mid', '${empMidId}', '2026-10-01', 1200000, 300000, 100000, 0, 1600000, 1, 1, 1, 'ACTIVE', '${nowIso}', '${nowIso}'),
        ('ss-emp-low', '${empLowId}', '2026-10-01', 420000, 0, 0, 0, 420000, 1, 1, 0, 'ACTIVE', '${nowIso}', '${nowIso}');
    `);

    // 6. Default Payroll Configuration with Full Day 33 Statutory Parameters
    syncDb.exec(`
      INSERT INTO payroll_configurations (
        id, name, pay_cycle_start_day, pay_cycle_end_day, payable_days_mode, work_hours_per_day, ot_multiplier,
        pf_employee_percent, pf_employer_percent, pf_wage_ceiling_paise, pf_restrict_to_ceiling, pf_eps_percent, pf_edli_percent, pf_admin_percent,
        esic_employee_percent, esic_employer_percent, esic_wage_ceiling_paise, esic_rounding_rule, esic_daily_wage_exemption_paise,
        is_legally_approved, legal_reference_notes, is_default, created_at, updated_at
      )
      VALUES (
        'default-cfg', 'Standard Industrial Policy', 1, 31, 'CALENDAR_DAYS', 8.0, 2.0,
        12.0, 12.0, 1500000, 1, 8.33, 0.50, 0.50,
        0.75, 3.25, 2100000, 'ROUND_UP_RUPEE', 17600,
        1, 'EPF Act 1952 and ESI Act 1948 statutory defaults', 1, '${nowIso}', '${nowIso}'
      );
    `);

    // 7. Ops & Client Users
    const passwordHash = await hashPassword("ValidPassword123!");
    syncDb.exec(`
      INSERT INTO users (id, role_id, email, password_hash, client_company_id, status, created_at, updated_at)
      VALUES 
        ('user-ops-day33', 'role-ops', 'ops@vdworkforce.com', '${passwordHash}', NULL, 'ACTIVE', '${nowIso}', '${nowIso}'),
        ('user-client-day33', 'role-client', 'client@tata.com', '${passwordHash}', '${clientAId}', 'ACTIVE', '${nowIso}', '${nowIso}');
    `);

    const opsHash = await hashToken(opsToken);
    const clientHash = await hashToken(clientToken);
    syncDb.exec(`
      INSERT INTO user_sessions (id, user_id, token_hash, expires_at, created_at, last_active_at)
      VALUES 
        ('sess-ops-day33', 'user-ops-day33', '${opsHash}', '${expiresIso}', '${nowIso}', '${nowIso}'),
        ('sess-client-day33', 'user-client-day33', '${clientHash}', '${expiresIso}', '${nowIso}', '${nowIso}');
    `);

    // 8. Seed attendance records for October 2026 (31 days)
    // Emp High: 30 payable days out of 31
    for (let day = 1; day <= 31; day++) {
      const dateStr = `2026-10-${String(day).padStart(2, "0")}`;
      const status = day === 31 ? "ABSENT" : ([4, 11, 18, 25].includes(day) ? "WEEKLY_OFF" : "PRESENT");
      const isPaid = status !== "ABSENT";
      syncDb.exec(`
        INSERT INTO attendance_records (id, employee_id, attendance_date, status, is_paid, total_work_minutes, is_late, created_at, updated_at)
        VALUES ('att-high-${day}', '${empHighId}', '${dateStr}', '${status}', ${isPaid ? 1 : 0}, 480, 0, '${nowIso}', '${nowIso}');
      `);
    }

    // Emp Mid: 31 full payable days
    for (let day = 1; day <= 31; day++) {
      const dateStr = `2026-10-${String(day).padStart(2, "0")}`;
      const status = [4, 11, 18, 25].includes(day) ? "WEEKLY_OFF" : "PRESENT";
      syncDb.exec(`
        INSERT INTO attendance_records (id, employee_id, attendance_date, status, is_paid, total_work_minutes, is_late, created_at, updated_at)
        VALUES ('att-mid-${day}', '${empMidId}', '${dateStr}', '${status}', 1, 480, 0, '${nowIso}', '${nowIso}');
      `);
    }

    // Emp Low: 25 payable days
    for (let day = 1; day <= 31; day++) {
      const dateStr = `2026-10-${String(day).padStart(2, "0")}`;
      const status = day > 25 ? "ABSENT" : "PRESENT";
      const isPaid = status === "PRESENT";
      syncDb.exec(`
        INSERT INTO attendance_records (id, employee_id, attendance_date, status, is_paid, total_work_minutes, is_late, created_at, updated_at)
        VALUES ('att-low-${day}', '${empLowId}', '${dateStr}', '${status}', ${isPaid ? 1 : 0}, 480, 0, '${nowIso}', '${nowIso}');
      `);
    }

    // Overtime record for Emp High: 5.5 hours approved OT
    syncDb.exec(`
      INSERT INTO overtime_requests (id, employee_id, overtime_date, ot_hours, ot_minutes, hourly_rate_paise, rate_multiplier, estimated_pay_paise, status, created_at, updated_at)
      VALUES 
        ('ot-high-1', '${empHighId}', '2026-10-10', 5.5, 330, 8065, 2.0, 88715, 'APPROVED', '${nowIso}', '${nowIso}'),
        ('ot-mid-1', '${empMidId}', '2026-10-12', 1.0, 60, 4839, 2.0, 9678, 'APPROVED', '${nowIso}', '${nowIso}');
    `);
  });

  // ----------------------------------------------------------------------------
  // 1. PURE STATUTORY MATH & EPF/ESIC SERVICE TESTS
  // ----------------------------------------------------------------------------

  it("1. calculatePf: Caps PF wages at ₹15,000 ceiling, computes 12% employee share and statutory EPS cap of ₹1,250", () => {
    const config = {
      pfEmployeePercent: 12.0,
      pfEmployerPercent: 12.0,
      pfWageCeilingPaise: 1500000, // ₹15,000
      pfRestrictToCeiling: true,
      pfEpsPercent: 8.33,
      pfEdliPercent: 0.50,
      pfAdminPercent: 0.50,
    };

    // Case A: Basic wage exceeds ceiling (₹20,000 / 2,000,000 paise)
    const pfHigh = StatutoryService.calculatePf({
      proRatedBasicPaise: 2000000,
      baseSalaryPaise: 2000000,
      pfApplicable: true,
      config,
    });

    expect(pfHigh.eligible).toBe(true);
    expect(pfHigh.pfWagesPaise).toBe(1500000); // strictly capped at ₹15,000
    expect(pfHigh.cappedAtCeiling).toBe(true);
    expect(pfHigh.employeePaise).toBe(180000); // 12% of 15,000 = ₹1,800.00
    expect(pfHigh.employerPaise).toBe(180000); // 12% employer total = ₹1,800.00

    // EPS share: strictly 8.33% capped at ₹1,250 (125,000 paise)
    expect(pfHigh.employerEpsPaise).toBe(125000);
    // EPF share: remainder of 12% (180,000 - 125,000 = 55,000 paise)
    expect(pfHigh.employerEpfPaise).toBe(55000);
    // EDLI: 0.50% on 1,500,000 = 7,500 paise
    expect(pfHigh.employerEdliPaise).toBe(7500);
    // Admin: 0.50% on 1,500,000 = 7,500 paise
    expect(pfHigh.adminChargesPaise).toBe(7500);
    // Total employer contribution
    expect(pfHigh.totalEmployerContributionPaise).toBe(180000 + 7500 + 7500);

    // Case B: Basic wage below ceiling (₹12,000 / 1,200,000 paise)
    const pfMid = StatutoryService.calculatePf({
      proRatedBasicPaise: 1200000,
      baseSalaryPaise: 1200000,
      pfApplicable: true,
      config,
    });

    expect(pfMid.eligible).toBe(true);
    expect(pfMid.pfWagesPaise).toBe(1200000); // not capped
    expect(pfMid.cappedAtCeiling).toBe(false);
    expect(pfMid.employeePaise).toBe(144000); // 12% of 12,000 = ₹1,440.00
    expect(pfMid.employerPaise).toBe(144000);
    expect(pfMid.employerEpsPaise).toBe(100000); // 8 1/3% of 1,200,000 = 100,000 paise (below ₹1,250 cap)
    expect(pfMid.employerEpfPaise).toBe(44000);
    expect(pfMid.employerEdliPaise).toBe(6000); // 0.50% of 1,200,000
    expect(pfMid.adminChargesPaise).toBe(6000);
  });

  it("2. calculateEsic: Correctly tests ₹21,000 ceiling excluding overtime, includes OT in base, and applies Rule 57 next-rupee rounding", () => {
    const config = {
      esicEmployeePercent: 0.75,
      esicEmployerPercent: 3.25,
      esicWageCeilingPaise: 2100000, // ₹21,000
      esicRoundingRule: "ROUND_UP_RUPEE" as const,
      esicDailyWageExemptionPaise: 17600, // ₹176
    };

    // Case A: High earner where gross without OT exceeds ₹21,000 (₹25,000 gross + ₹2,000 OT)
    const esicHigh = StatutoryService.calculateEsic({
      grossRemunerationPaise: 2700000,
      grossWithoutOtPaise: 2500000,
      otPayPaise: 200000,
      totalPayableDays: 30,
      esicApplicable: true,
      config,
    });

    expect(esicHigh.eligible).toBe(false);
    expect(esicHigh.ineligibilityReason).toBe("WAGE_CEILING_EXCEEDED");
    expect(esicHigh.employeePaise).toBe(0);
    expect(esicHigh.employerPaise).toBe(0);
    expect(esicHigh.totalContributionPaise).toBe(0);

    // Case B: Worker eligible because gross without OT is ₹16,000 <= ₹21,000, with ₹500 OT (total gross ₹16,500)
    // 0.75% of 16,500 = 123.75 rupees (12,375 paise). Under Rule 57, rounded up to ₹124 (12,400 paise).
    // 3.25% of 16,500 = 536.25 rupees (53,625 paise). Under Rule 57, rounded up to ₹537 (53,700 paise).
    const esicMid = StatutoryService.calculateEsic({
      grossRemunerationPaise: 1650000,
      grossWithoutOtPaise: 1600000,
      otPayPaise: 50000,
      totalPayableDays: 31,
      esicApplicable: true,
      config,
    });

    expect(esicMid.eligible).toBe(true);
    expect(esicMid.ineligibilityReason).toBeNull();
    expect(esicMid.esicWagesPaise).toBe(1650000); // includes OT in contribution base
    expect(esicMid.employeePaise).toBe(12400); // Rule 57: 123.75 -> ₹124.00
    expect(esicMid.employerPaise).toBe(53700); // Rule 57: 536.25 -> ₹537.00
    expect(esicMid.totalContributionPaise).toBe(12400 + 53700);
    expect(esicMid.isDailyWageExempt).toBe(false);
  });

  it("3. calculateEsic: Accurately exempts employee from ESIC when average daily wage is <= ₹176 while employer still contributes", () => {
    const config = {
      esicEmployeePercent: 0.75,
      esicEmployerPercent: 3.25,
      esicWageCeilingPaise: 2100000,
      esicRoundingRule: "ROUND_UP_RUPEE" as const,
      esicDailyWageExemptionPaise: 17600, // ₹176/day
    };

    // Worker earned ₹4,200 (420,000 paise) across 25 working days = ₹168/day <= ₹176
    const esicLow = StatutoryService.calculateEsic({
      grossRemunerationPaise: 420000,
      grossWithoutOtPaise: 420000,
      otPayPaise: 0,
      totalPayableDays: 25,
      esicApplicable: true,
      config,
    });

    expect(esicLow.eligible).toBe(true);
    expect(esicLow.isDailyWageExempt).toBe(true);
    expect(esicLow.ineligibilityReason).toBe("DAILY_WAGE_BELOW_EXEMPTION_LIMIT");
    expect(esicLow.dailyWagePaise).toBe(16800); // ₹168.00/day
    expect(esicLow.employeePaise).toBe(0); // 100% exempt for employee!
    // Employer 3.25% on 420,000 paise = 13,650 paise -> Rule 57 rounded up to 13,700 paise (₹137.00)
    expect(esicLow.employerPaise).toBe(13700);
    expect(esicLow.totalContributionPaise).toBe(13700);
  });

  // ----------------------------------------------------------------------------
  // 2. END-TO-END CALCULATION & API INTEGRATION TESTS
  // ----------------------------------------------------------------------------

  it("4. POST /api/v1/ops/payroll/statutory/calculate: Computes individual employee statutory deductions integrated with Day 32 earnings", async () => {
    const res = await worker.fetch(
      new Request("http://localhost/api/v1/ops/payroll/statutory/calculate", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${opsToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          employeeId: empHighId,
          periodMonth: 10,
          periodYear: 2026,
        }),
      }),
      env,
    );

    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    expect(body.success).toBe(true);

    const calc = body.data.records[0];
    expect(calc.employeeId).toBe(empHighId);
    expect(calc.periodMonth).toBe(10);
    expect(calc.periodYear).toBe(2026);
    expect(calc.totalPayableDays).toBe(30);

    // Day 32 Gross Earnings integration
    // 30/31 days on base ₹20,000 = 1,935,484 paise Basic
    // Overtime pay for 5.5 hours approved OT
    expect(calc.basicEarnedPaise).toBe(1935484);
    expect(calc.otPayPaise).toBe(88715);
    expect(calc.grossEarningsPaise).toBe(2798392);

    // PF: Capped at ₹15,000 (1,500,000 paise) -> Employee 180,000 paise
    expect(calc.pf.eligible).toBe(true);
    expect(calc.pf.pfWagesPaise).toBe(1500000);
    expect(calc.pf.employeePaise).toBe(180000);
    expect(calc.pf.employerEpsPaise).toBe(125000); // statutory ₹1,250 cap

    // ESIC: Gross > ₹21,000 -> ineligibility ceiling
    expect(calc.esic.eligible).toBe(false);
    expect(calc.esic.ineligibilityReason).toBe("WAGE_CEILING_EXCEEDED");
    expect(calc.esic.employeePaise).toBe(0);

    // Net Salary: Gross - Employee Statutory Deductions (PF ₹1,800 + ESIC ₹0)
    expect(calc.totalEmployeeDeductionsPaise).toBe(180000); // 180,000 paise
    expect(calc.netSalaryPaise).toBe(calc.grossEarningsPaise - calc.totalEmployeeDeductionsPaise);
    expect(calc.status).toBe("CALCULATED");
  });

  it("5. POST /api/v1/ops/payroll/statutory/calculate: Batch calculation across period is strictly idempotent with zero duplicate rows", async () => {
    // Run batch calculation for October 2026 (all 3 active employees)
    const run1 = await worker.fetch(
      new Request("http://localhost/api/v1/ops/payroll/statutory/calculate", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${opsToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          periodMonth: 10,
          periodYear: 2026,
        }),
      }),
      env,
    );

    expect(run1.status).toBe(200);
    const body1 = (await run1.json()) as any;
    expect(body1.success).toBe(true);
    expect(body1.data.totalCalculated).toBe(3);

    // Check database row count
    const countQuery1 = syncDb.prepare("SELECT COUNT(*) as count FROM statutory_calculations;").get() as any;
    expect(countQuery1.count).toBe(3);

    // Run batch calculation a SECOND time (idempotency verification)
    const run2 = await worker.fetch(
      new Request("http://localhost/api/v1/ops/payroll/statutory/calculate", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${opsToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          periodMonth: 10,
          periodYear: 2026,
        }),
      }),
      env,
    );

    expect(run2.status).toBe(200);
    const body2 = (await run2.json()) as any;
    expect(body2.success).toBe(true);
    expect(body2.data.totalCalculated).toBe(3);

    // Database must still have exactly 3 rows - 0 duplicates created!
    const countQuery2 = syncDb.prepare("SELECT COUNT(*) as count FROM statutory_calculations;").get() as any;
    expect(countQuery2.count).toBe(3);
  });

  it("6. GET /api/v1/ops/payroll/statutory/summary: Returns accurate aggregate period metrics across PF and ESIC", async () => {
    // Seed statutory calculations via batch
    await worker.fetch(
      new Request("http://localhost/api/v1/ops/payroll/statutory/calculate", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${opsToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          periodMonth: 10,
          periodYear: 2026,
        }),
      }),
      env,
    );

    const res = await worker.fetch(
      new Request("http://localhost/api/v1/ops/payroll/statutory/summary?periodMonth=10&periodYear=2026", {
        headers: {
          Authorization: `Bearer ${opsToken}`,
        },
      }),
      env,
    );

    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    expect(body.success).toBe(true);

    const summary = body.data;
    expect(summary.totalEmployeesCalculated).toBe(3);
    expect(summary.pf.totalEligibleEmployees).toBe(3);
    expect(summary.pf.totalExemptEmployees).toBe(0);

    // PF covered wages = 1,500,000 (capped) + 1,200,000 + 338,710 (pro-rated 25/31 days) = 3,038,710 paise
    expect(summary.pf.totalWagesPaise).toBe(3038710);
    expect(summary.pf.totalEmployeePaise).toBe(180000 + 144000 + 40645);

    // ESIC: 2 eligible, 1 exempt (high earner)
    expect(summary.esic.totalEligibleEmployees).toBe(2);
    expect(summary.esic.totalExemptEmployees).toBe(1);

    expect(summary.totalGrossEarningsPaise).toBeGreaterThan(0);
    expect(summary.totalNetSalaryPaise).toBeGreaterThan(0);
    expect(summary.totalNetSalaryPaise).toBe(
      summary.totalGrossEarningsPaise - summary.totalEmployeeDeductionsPaise,
    );
  });

  it("7. GET /api/v1/ops/payroll/statutory/breakdown: Returns paginated breakdown with multi-tenant client isolation", async () => {
    // Calculate period
    await worker.fetch(
      new Request("http://localhost/api/v1/ops/payroll/statutory/calculate", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${opsToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          periodMonth: 10,
          periodYear: 2026,
        }),
      }),
      env,
    );

    // Ops user can see all 3 employees
    const opsRes = await worker.fetch(
      new Request("http://localhost/api/v1/ops/payroll/statutory/breakdown?periodMonth=10&periodYear=2026", {
        headers: {
          Authorization: `Bearer ${opsToken}`,
        },
      }),
      env,
    );
    expect(opsRes.status).toBe(200);
    const opsBody = (await opsRes.json()) as any;
    expect(opsBody.data.records.length).toBe(3);

    // Client user from Client A (Tata) is scoped strictly to their deployed employees (Emp High and Emp Mid)
    const clientRes = await worker.fetch(
      new Request("http://localhost/api/v1/ops/payroll/statutory/breakdown?periodMonth=10&periodYear=2026", {
        headers: {
          Authorization: `Bearer ${clientToken}`,
        },
      }),
      env,
    );
    expect(clientRes.status).toBe(200);
    const clientBody = (await clientRes.json()) as any;
    expect(clientBody.data.records.length).toBe(2);
    const employeeIds = clientBody.data.records.map((i: any) => i.employeeId);
    expect(employeeIds).toContain(empHighId);
    expect(employeeIds).toContain(empMidId);
    expect(employeeIds).not.toContain(empLowId); // Emp Low is deployed to Client B!
  });

  it("8. Security & RBAC: Blocks unauthorized access and non-ops recalculation attempts", async () => {
    // 1. Unauthenticated request to calculate endpoint
    const unauthRes = await worker.fetch(
      new Request("http://localhost/api/v1/ops/payroll/statutory/calculate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ periodMonth: 10, periodYear: 2026 }),
      }),
      env,
    );
    expect(unauthRes.status).toBe(401);

    // 2. Client user attempting to trigger calculation (must be 403 Forbidden - only Ops can run payroll calculation)
    const clientCalcRes = await worker.fetch(
      new Request("http://localhost/api/v1/ops/payroll/statutory/calculate", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${clientToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ periodMonth: 10, periodYear: 2026 }),
      }),
      env,
    );
    expect(clientCalcRes.status).toBe(403);
  });

  // ----------------------------------------------------------------------------
  // 3. UI COMPONENT RENDERING TESTS
  // ----------------------------------------------------------------------------

  it("9. renderStatutoryBreakdownView: Generates clean, accessible HTML with statutory compliance callout and stat cards", () => {
    const html = renderStatutoryBreakdownView({
      period: {
        id: "period-2026-10",
        periodMonth: 10,
        periodYear: 2026,
        startDate: "2026-10-01",
        endDate: "2026-10-31",
      },
      summary: {
        periodMonth: 10,
        periodYear: 2026,
        totalEmployeesCalculated: 3,
        pf: {
          totalEligibleEmployees: 3,
          totalExemptEmployees: 0,
          totalWagesPaise: 3120000,
          totalEmployeePaise: 374400,
          totalEmployerPaise: 374400,
          totalEmployerEpsPaise: 259946,
          totalEmployerEpfPaise: 114454,
          totalEmployerEdliPaise: 15600,
          totalAdminChargesPaise: 15600,
        },
        esic: {
          totalEligibleEmployees: 2,
          totalExemptEmployees: 1,
          totalWagesPaise: 2070000,
          totalEmployeePaise: 12400,
          totalEmployerPaise: 67400,
        },
        totalEmployeeDeductionsPaise: 426800,
        totalEmployerContributionsPaise: 473000,
        totalGrossEarningsPaise: 4957077,
        totalNetSalaryPaise: 4530277,
      },
      calculations: [
        {
          id: "stat-calc-001",
          payrollPeriodId: "period-2026-10",
          employeeId: empHighId,
          employeeCode: "VDWF-2026-0001",
          fullName: "Anand Verma",
          trade: "CNC Operator",
          payrollConfigId: "default-cfg",
          salaryStructureId: "ss-emp-high",
          periodMonth: 10,
          periodYear: 2026,
          totalCalendarDays: 31,
          totalPayableDays: 30,
          basicEarnedPaise: 1935484,
          hraEarnedPaise: 483871,
          conveyanceEarnedPaise: 193548,
          specialAllowanceEarnedPaise: 96774,
          otPayPaise: 177400,
          grossEarningsPaise: 2887077,
          pf: {
            eligible: true,
            ineligibilityReason: null,
            baseSalaryPaise: 2000000,
            proRatedBasicPaise: 1935484,
            pfWageCeilingPaise: 1500000,
            pfWagesPaise: 1500000,
            cappedAtCeiling: true,
            employeePercent: 12.0,
            employeePaise: 180000,
            employerPercent: 12.0,
            employerPaise: 180000,
            employerEpsPercent: 8.33,
            employerEpsPaise: 125000,
            employerEpfPercent: 3.67,
            employerEpfPaise: 55000,
            employerEdliPercent: 0.50,
            employerEdliPaise: 7500,
            adminChargesPercent: 0.50,
            adminChargesPaise: 7500,
            totalEmployerContributionPaise: 195000,
          },
          esic: {
            eligible: false,
            ineligibilityReason: "WAGE_CEILING_EXCEEDED",
            grossRemunerationPaise: 2887077,
            grossWithoutOtPaise: 2709677,
            esicWageCeilingPaise: 2100000,
            esicWagesPaise: 0,
            employeePercent: 0.75,
            employeePaise: 0,
            employerPercent: 3.25,
            employerPaise: 0,
            isDailyWageExempt: false,
            dailyWagePaise: 90300,
            roundingRule: "ROUND_UP_RUPEE",
            totalContributionPaise: 0,
          },
          totalEmployeeDeductionsPaise: 200000,
          totalEmployerContributionsPaise: 195000,
          netSalaryPaise: 2687077,
          status: "CALCULATED",
          createdAt: "2026-10-21T18:00:00.000Z",
          updatedAt: "2026-10-21T18:00:00.000Z",
        },
      ],
    });

    expect(html).toContain("Statutory PF & ESIC Engine: October 2026");
    expect(html).toContain("EPF Act 1952");
    expect(html).toContain("ESI Act 1948");
    expect(html).toContain("Anand Verma");
    expect(html).toContain("WAGE_CEILING_EXCEEDED");
    expect(html).toContain("CALCULATED");
    expect(html).toContain("₹1,800.00"); // 180,000 paise formatted
  });
});
