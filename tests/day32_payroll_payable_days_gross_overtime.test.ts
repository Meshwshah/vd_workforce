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
import { renderPayrollRunPreviewView } from "../apps/web/src/components/payroll";

/**
 * Creates an in-memory SQLite database initialized with all migrations up to Day 32 (0016).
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

describe("Day 32: Payroll Payable-Days Engine & Gross Salary Plus Approved Overtime Pay", () => {
  let syncDb: DatabaseSync;
  let d1: D1Database;
  let env: Env;

  const opsToken = "test-token-ops-day32-1234567890";
  const clientAId = "00000000-0000-4000-8000-000000000101";
  const siteAId = "00000000-0000-4000-8000-000000000201";
  const shiftAId = "00000000-0000-4000-8000-000000000301";

  const emp1Id = "00000000-0000-4000-8000-000000000401"; // Full-month worker
  const emp2Id = "00000000-0000-4000-8000-000000000402"; // Mixed attendance + OT worker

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
        ('role-ops', 'OPS', 'Operations Staff');
    `);

    // 2. Client Company, Site, Shift
    syncDb.exec(`
      INSERT INTO client_companies (id, company_name, trade_name, status, punch_policy, created_at, updated_at)
      VALUES ('${clientAId}', 'Tata Precision Ltd', 'Tata Precision', 'ACTIVE', 'GPS', '${nowIso}', '${nowIso}');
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
        ('${emp1Id}', 'VDWF-2026-0001', 'Anand Verma', '+919876543210', 'CNC Operator', 'ACTIVE', '${nowIso}', '${nowIso}'),
        ('${emp2Id}', 'VDWF-2026-0002', 'Pooja Sharma', '+919876543211', 'Quality Inspector', 'ACTIVE', '${nowIso}', '${nowIso}');
    `);

    // 4. Active Salary Structures
    // Emp 1: Base 20,000 + HRA 5,000 + Conv 2,000 + Special 1,000 = 28,000 Gross (2,800,000 paise)
    syncDb.exec(`
      INSERT INTO salary_structures (id, employee_id, effective_from, base_salary_paise, hra_paise, conveyance_paise, special_allowance_paise, gross_salary_paise, pf_applicable, esic_applicable, pt_applicable, status, created_at, updated_at)
      VALUES 
        ('ss-emp-1', '${emp1Id}', '2026-10-01', 2000000, 500000, 200000, 100000, 2800000, 1, 1, 1, 'ACTIVE', '${nowIso}', '${nowIso}'),
        ('ss-emp-2', '${emp2Id}', '2026-10-01', 3100000, 0, 0, 0, 3100000, 1, 1, 1, 'ACTIVE', '${nowIso}', '${nowIso}');
    `);

    // 5. Default Payroll Configuration
    syncDb.exec(`
      INSERT INTO payroll_configurations (id, name, pay_cycle_start_day, pay_cycle_end_day, payable_days_mode, work_hours_per_day, ot_multiplier, pf_employee_percent, pf_employer_percent, pf_wage_ceiling_paise, esic_employee_percent, esic_employer_percent, esic_wage_ceiling_paise, is_default, created_at, updated_at)
      VALUES ('default-cfg', 'Default Policy', 1, 31, 'CALENDAR_DAYS', 8.0, 2.0, 12.0, 12.0, 1500000, 0.75, 3.25, 2100000, 1, '${nowIso}', '${nowIso}');
    `);

    // 6. Ops User & Session
    const passwordHash = await hashPassword("ValidPassword123!");
    syncDb.exec(`
      INSERT INTO users (id, role_id, email, password_hash, status, created_at, updated_at)
      VALUES ('user-ops-day32', 'role-ops', 'ops@vdworkforce.com', '${passwordHash}', 'ACTIVE', '${nowIso}', '${nowIso}');
    `);
    const opsHash = await hashToken(opsToken);
    syncDb.exec(`
      INSERT INTO user_sessions (id, user_id, token_hash, expires_at, created_at, last_active_at)
      VALUES ('sess-ops-day32', 'user-ops-day32', '${opsHash}', '${expiresIso}', '${nowIso}', '${nowIso}');
    `);
  });

  it("1. Calculates full payable days and 100% gross earnings when worker has complete attendance", async () => {
    // Seed 31 days of attendance for October 2026 for Emp 1
    // 23 PRESENT, 4 WEEKLY_OFF, 2 HOLIDAY, 2 ON_LEAVE (paid) = 31 payable days
    const nowIso = new Date().toISOString();
    for (let day = 1; day <= 31; day++) {
      const dateStr = `2026-10-${String(day).padStart(2, "0")}`;
      let status = "PRESENT";
      let isPaid = true;

      if ([4, 11, 18, 25].includes(day)) {
        status = "WEEKLY_OFF";
      } else if ([2, 24].includes(day)) {
        status = "HOLIDAY";
      } else if ([15, 16].includes(day)) {
        status = "ON_LEAVE";
        isPaid = true;
      }

      syncDb.exec(`
        INSERT INTO attendance_records (id, employee_id, attendance_date, status, is_paid, total_work_minutes, is_late, created_at, updated_at)
        VALUES ('att-emp1-${day}', '${emp1Id}', '${dateStr}', '${status}', ${isPaid ? 1 : 0}, 480, 0, '${nowIso}', '${nowIso}');
      `);
    }

    const res = await worker.fetch(
      new Request("http://localhost/api/v1/ops/payroll/calculate-earnings", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${opsToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          employeeId: emp1Id,
          periodMonth: 10,
          periodYear: 2026,
        }),
      }),
      env,
    );

    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    expect(body.success).toBe(true);

    const calc = body.data;
    expect(calc.attendanceSummary.totalPayableDays).toBe(31);
    expect(calc.attendanceSummary.totalPeriodDays).toBe(31);
    expect(calc.attendanceSummary.presentDays).toBe(23);
    expect(calc.attendanceSummary.weeklyOffDays).toBe(4);
    expect(calc.attendanceSummary.holidayDays).toBe(2);
    expect(calc.attendanceSummary.paidLeaveDays).toBe(2);
    expect(calc.attendanceSummary.absentDays).toBe(0);

    // Full month earned = full base & full gross (in integer paise)
    expect(calc.earnings.basicEarnedPaise).toBe(2000000); // ₹20,000.00
    expect(calc.earnings.hraEarnedPaise).toBe(500000);   // ₹5,000.00
    expect(calc.earnings.conveyanceEarnedPaise).toBe(200000);
    expect(calc.earnings.specialAllowanceEarnedPaise).toBe(100000);
    expect(calc.earnings.subtotalGrossPaise).toBe(2800000);
    expect(calc.earnings.totalGrossEarningsPaise).toBe(2800000);
  });

  it("2. Accurately pro-rates gross earnings when worker has absences, half-days, and unpaid leaves", async () => {
    // Seed attendance for Emp 2 in October 2026 (31 days total, ₹31,000 base = exactly 1,000.00 / day)
    // 20 PRESENT (20 days)
    // 2 HALF_DAY (1.0 day)
    // 4 WEEKLY_OFF (4.0 days)
    // 1 HOLIDAY (1.0 day)
    // 1 ON_LEAVE (isPaid=true) (1.0 day)
    // 1 ON_LEAVE (isPaid=false / LOP) (0.0 days)
    // 2 ABSENT (0.0 days)
    // Total Payable Days = 20 + 1.0 + 4 + 1 + 1 = 27.0 days out of 31.
    const nowIso = new Date().toISOString();
    for (let day = 1; day <= 31; day++) {
      const dateStr = `2026-10-${String(day).padStart(2, "0")}`;
      let status = "PRESENT";
      let isPaid = true;

      if ([4, 11, 18, 25].includes(day)) {
        status = "WEEKLY_OFF";
      } else if (day === 2) {
        status = "HOLIDAY";
      } else if (day === 15) {
        status = "ON_LEAVE";
        isPaid = true; // Paid casual leave
      } else if (day === 16) {
        status = "ON_LEAVE";
        isPaid = false; // Loss of pay
      } else if (day === 20 || day === 21) {
        status = "HALF_DAY";
      } else if (day === 28 || day === 29) {
        status = "ABSENT";
        isPaid = false;
      }

      syncDb.exec(`
        INSERT INTO attendance_records (id, employee_id, attendance_date, status, is_paid, total_work_minutes, is_late, created_at, updated_at)
        VALUES ('att-emp2-${day}', '${emp2Id}', '${dateStr}', '${status}', ${isPaid ? 1 : 0}, 480, 0, '${nowIso}', '${nowIso}');
      `);
    }

    const res = await worker.fetch(
      new Request("http://localhost/api/v1/ops/payroll/calculate-earnings", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${opsToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          employeeId: emp2Id,
          periodMonth: 10,
          periodYear: 2026,
        }),
      }),
      env,
    );

    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    const calc = body.data;

    expect(calc.attendanceSummary.totalPayableDays).toBe(27.0);
    expect(calc.attendanceSummary.totalPeriodDays).toBe(31);
    expect(calc.attendanceSummary.absentDays).toBe(2);
    expect(calc.attendanceSummary.unpaidLeaveDays).toBe(1);
    expect(calc.attendanceSummary.halfDays).toBe(2);

    // 27 / 31 * 3,100,000 paise = 2,700,000 paise (₹27,000.00)
    expect(calc.earnings.basicEarnedPaise).toBe(2700000);
    expect(calc.earnings.totalGrossEarningsPaise).toBe(2700000);
  });

  it("3. Calculates approved overtime pay strictly from APPROVED overtime records and adds to gross pay", async () => {
    // Seed attendance for Emp 1 on Oct 1
    const nowIso = new Date().toISOString();
    syncDb.exec(`
      INSERT INTO attendance_records (id, employee_id, attendance_date, status, is_paid, total_work_minutes, is_late, created_at, updated_at)
      VALUES ('att-ot-01', '${emp1Id}', '2026-10-01', 'PRESENT', 1, 600, 0, '${nowIso}', '${nowIso}');
    `);

    // Seed overtime claims in October 2026:
    // 1. APPROVED claim: 3.0 hours, estimated/approved pay 48,387 paise
    // 2. APPROVED claim: 2.0 hours, estimated/approved pay 32,258 paise
    // 3. PENDING claim: 4.0 hours (MUST NOT be counted)
    // 4. REJECTED claim: 5.0 hours (MUST NOT be counted)
    syncDb.exec(`
      INSERT INTO overtime_requests (id, employee_id, overtime_date, ot_hours, ot_minutes, hourly_rate_paise, rate_multiplier, estimated_pay_paise, status, created_at, updated_at)
      VALUES
        ('ot-appr-1', '${emp1Id}', '2026-10-05', 3.0, 180, 8065, 2.0, 48387, 'APPROVED', '${nowIso}', '${nowIso}'),
        ('ot-appr-2', '${emp1Id}', '2026-10-12', 2.0, 120, 8065, 2.0, 32258, 'APPROVED', '${nowIso}', '${nowIso}'),
        ('ot-pend-3', '${emp1Id}', '2026-10-19', 4.0, 240, 8065, 2.0, 64516, 'PENDING', '${nowIso}', '${nowIso}'),
        ('ot-rejc-4', '${emp1Id}', '2026-10-26', 5.0, 300, 8065, 2.0, 80645, 'REJECTED', '${nowIso}', '${nowIso}');
    `);

    const res = await worker.fetch(
      new Request("http://localhost/api/v1/ops/payroll/calculate-earnings", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${opsToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          employeeId: emp1Id,
          periodMonth: 10,
          periodYear: 2026,
        }),
      }),
      env,
    );

    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    const calc = body.data;

    // Overtime assertions: Only 2 APPROVED claims counted (3.0 + 2.0 = 5.0 hours)
    expect(calc.overtime.approvedClaimsCount).toBe(2);
    expect(calc.overtime.otHours).toBe(5.0);
    // Total OT Pay = 48387 + 32258 = 80645 paise (₹806.45)
    expect(calc.overtime.otPayPaise).toBe(80645);
    expect(calc.earnings.otPayPaise).toBe(80645);

    // Total gross = subtotalGrossPaise + otPayPaise
    expect(calc.earnings.totalGrossEarningsPaise).toBe(calc.earnings.subtotalGrossPaise + 80645);
  });

  it("4. Rejects calculation if employee has no active salary structure", async () => {
    // Create new employee without salary structure
    const nowIso = new Date().toISOString();
    const noSalaryEmpId = "00000000-0000-4000-8000-000000000999";
    syncDb.exec(`
      INSERT INTO employees (id, employee_code, full_name, phone, trade, employment_status, created_at, updated_at)
      VALUES ('${noSalaryEmpId}', 'VDWF-2026-0999', 'Unassigned Worker', '+919876543999', 'Helper', 'ACTIVE', '${nowIso}', '${nowIso}');
    `);

    const res = await worker.fetch(
      new Request("http://localhost/api/v1/ops/payroll/calculate-earnings", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${opsToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          employeeId: noSalaryEmpId,
          periodMonth: 10,
          periodYear: 2026,
        }),
      }),
      env,
    );

    expect(res.status).toBe(400);
    const body = (await res.json()) as any;
    expect(body.success).toBe(false);
    expect(body.error.message).toContain("no active salary structure assigned");
  });

  it("5. Renders Payroll Run Preview UI component cleanly without throwing", () => {
    const mockPreviewData = {
      period: {
        periodMonth: 10,
        periodYear: 2026,
        startDate: "2026-10-01",
        endDate: "2026-10-31",
        totalCalendarDays: 31,
      },
      calculations: [
        {
          employeeId: emp1Id,
          employeeCode: "VDWF-2026-0001",
          fullName: "Anand Verma",
          trade: "CNC Operator",
          period: {
            periodMonth: 10,
            periodYear: 2026,
            startDate: "2026-10-01",
            endDate: "2026-10-31",
            totalCalendarDays: 31,
          },
          salaryStructure: {
            baseSalaryPaise: 2000000,
            hraPaise: 500000,
            conveyancePaise: 200000,
            specialAllowancePaise: 100000,
            grossSalaryPaise: 2800000,
          },
          attendanceSummary: {
            presentDays: 23,
            halfDays: 0,
            weeklyOffDays: 4,
            holidayDays: 2,
            paidLeaveDays: 2,
            unpaidLeaveDays: 0,
            absentDays: 0,
            totalPayableDays: 31,
            totalPeriodDays: 31,
          },
          overtime: {
            approvedClaimsCount: 2,
            otHours: 5.0,
            otPayPaise: 80645,
          },
          earnings: {
            basicEarnedPaise: 2000000,
            hraEarnedPaise: 500000,
            conveyanceEarnedPaise: 200000,
            specialAllowanceEarnedPaise: 100000,
            subtotalGrossPaise: 2800000,
            otPayPaise: 80645,
            totalGrossEarningsPaise: 2880645,
          },
        },
      ],
      totalGrossEarningsPaise: 2880645,
      totalApprovedOtPayPaise: 80645,
    };

    const html = renderPayrollRunPreviewView(mockPreviewData);
    expect(html).toContain("Payroll Earnings Calculation: October 2026");
    expect(html).toContain("Anand Verma");
    expect(html).toContain("31 / 31 days");
    expect(html).toContain("₹28,806.45");
  });
});
