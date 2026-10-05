import {
  sqliteTable,
  text,
  integer,
  real,
  index,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";
import { sql } from "drizzle-orm";
import { employees } from "./employees";
import { users } from "./users";
import { documents } from "./documents";

export const salaryStructures = sqliteTable(
  "salary_structures",
  {
    id: text("id").primaryKey(), // UUID v4
    employeeId: text("employee_id")
      .notNull()
      .references(() => employees.id, { onDelete: "restrict" }),
    effectiveFrom: text("effective_from").notNull(), // 'YYYY-MM-DD'
    effectiveTo: text("effective_to"), // 'YYYY-MM-DD' (nullable = current active)
    baseSalaryPaise: integer("base_salary_paise").notNull(),
    hraPaise: integer("hra_paise").default(0),
    conveyancePaise: integer("conveyance_paise").default(0),
    specialAllowancePaise: integer("special_allowance_paise").default(0),
    grossSalaryPaise: integer("gross_salary_paise").notNull(),
    pfApplicable: integer("pf_applicable", { mode: "boolean" }).default(true),
    esicApplicable: integer("esic_applicable", { mode: "boolean" }).default(
      true,
    ),
    ptApplicable: integer("pt_applicable", { mode: "boolean" }).default(true),
    status: text("status").notNull().default("ACTIVE"), // 'ACTIVE', 'SUPERSEDED'
    createdAt: text("created_at")
      .notNull()
      .default(sql`(CURRENT_TIMESTAMP)`),
    updatedAt: text("updated_at")
      .notNull()
      .default(sql`(CURRENT_TIMESTAMP)`),
  },
  (table) => [
    index("idx_salary_structures_emp").on(table.employeeId, table.status),
  ],
);

export const payrollPeriods = sqliteTable(
  "payroll_periods",
  {
    id: text("id").primaryKey(), // UUID v4
    periodMonth: integer("period_month").notNull(), // 1 - 12
    periodYear: integer("period_year").notNull(), // e.g. 2026
    startDate: text("start_date").notNull(), // 'YYYY-MM-DD'
    endDate: text("end_date").notNull(), // 'YYYY-MM-DD'
    totalCalendarDays: integer("total_calendar_days").notNull(),
    status: text("status").notNull().default("OPEN"), // 'OPEN', 'PROCESSING', 'LOCKED', 'DISBURSED'
    createdAt: text("created_at")
      .notNull()
      .default(sql`(CURRENT_TIMESTAMP)`),
    updatedAt: text("updated_at")
      .notNull()
      .default(sql`(CURRENT_TIMESTAMP)`),
  },
  (table) => [
    uniqueIndex("idx_payroll_period_month_year").on(
      table.periodMonth,
      table.periodYear,
    ),
    index("idx_payroll_period_status").on(table.status),
  ],
);

export const payrollRuns = sqliteTable(
  "payroll_runs",
  {
    id: text("id").primaryKey(), // UUID v4
    payrollPeriodId: text("payroll_period_id")
      .notNull()
      .references(() => payrollPeriods.id, { onDelete: "restrict" }),
    runNumber: integer("run_number").notNull().default(1),
    runType: text("run_type").notNull().default("REGULAR"), // 'REGULAR', 'SUPPLEMENTARY', 'REVERSAL'
    status: text("status").notNull().default("DRAFT"), // 'DRAFT', 'PREVIEW', 'FINALIZED', 'SUPERSEDED', 'CANCELLED'
    totalEmployees: integer("total_employees").default(0),
    totalGrossPaise: integer("total_gross_paise").default(0),
    totalDeductionsPaise: integer("total_deductions_paise").default(0),
    totalNetPaise: integer("total_net_paise").default(0),
    finalizedByUserId: text("finalized_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    finalizedAt: text("finalized_at"),
    createdAt: text("created_at")
      .notNull()
      .default(sql`(CURRENT_TIMESTAMP)`),
    updatedAt: text("updated_at")
      .notNull()
      .default(sql`(CURRENT_TIMESTAMP)`),
  },
  (table) => [
    index("idx_payroll_runs_period").on(table.payrollPeriodId),
    index("idx_payroll_runs_status").on(table.status),
  ],
);

export const payslips = sqliteTable(
  "payslips",
  {
    id: text("id").primaryKey(), // UUID v4
    payrollRunId: text("payroll_run_id")
      .notNull()
      .references(() => payrollRuns.id, { onDelete: "restrict" }),
    employeeId: text("employee_id")
      .notNull()
      .references(() => employees.id, { onDelete: "restrict" }),

    // Attendance summary for pay cycle
    payableDays: real("payable_days").notNull(),
    presentDays: real("present_days").notNull(),
    paidLeaveDays: real("paid_leave_days").default(0),
    absentDays: real("absent_days").default(0),
    weeklyOffDays: real("weekly_off_days").default(0),
    holidayDays: real("holiday_days").default(0),
    otHours: real("ot_hours").default(0),

    // Earnings in integer paise
    basicEarnedPaise: integer("basic_earned_paise").notNull(),
    hraEarnedPaise: integer("hra_earned_paise").default(0),
    otPayPaise: integer("ot_pay_paise").default(0),
    grossEarningsPaise: integer("gross_earnings_paise").notNull(),

    // Statutory deductions in integer paise
    pfEmployeePaise: integer("pf_employee_paise").default(0),
    pfEmployerPaise: integer("pf_employer_paise").default(0),
    esicEmployeePaise: integer("esic_employee_paise").default(0),
    esicEmployerPaise: integer("esic_employer_paise").default(0),
    ptPaise: integer("pt_paise").default(0),
    lwfPaise: integer("lwf_paise").default(0),
    advancesDeductionPaise: integer("advances_deduction_paise").default(0),
    totalDeductionsPaise: integer("total_deductions_paise").notNull(),

    // Final Net Pay
    netPayablePaise: integer("net_payable_paise").notNull(),
    paymentStatus: text("payment_status").notNull().default("UNPAID"), // 'UNPAID', 'PAID', 'ON_HOLD'
    documentId: text("document_id").references(() => documents.id, {
      onDelete: "set null",
    }), // PDF in R2
    createdAt: text("created_at")
      .notNull()
      .default(sql`(CURRENT_TIMESTAMP)`),
    updatedAt: text("updated_at")
      .notNull()
      .default(sql`(CURRENT_TIMESTAMP)`),
  },
  (table) => [
    uniqueIndex("idx_payslips_run_emp").on(
      table.payrollRunId,
      table.employeeId,
    ),
    index("idx_payslips_employee_id").on(table.employeeId),
  ],
);

export type SalaryStructure = typeof salaryStructures.$inferSelect;
export type NewSalaryStructure = typeof salaryStructures.$inferInsert;
export type PayrollPeriod = typeof payrollPeriods.$inferSelect;
export type NewPayrollPeriod = typeof payrollPeriods.$inferInsert;
export type PayrollRun = typeof payrollRuns.$inferSelect;
export type NewPayrollRun = typeof payrollRuns.$inferInsert;
export type Payslip = typeof payslips.$inferSelect;
export type NewPayslip = typeof payslips.$inferInsert;
