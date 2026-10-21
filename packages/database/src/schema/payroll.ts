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
import { clientCompanies } from "./clients";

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
    initiatedByUserId: text("initiated_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    approvedByUserId: text("approved_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    approvedAt: text("approved_at"),
    rejectionReason: text("rejection_reason"),
    lockedAt: text("locked_at"),
    lockedByUserId: text("locked_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    validationReportJson: text("validation_report_json"),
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
    conveyanceEarnedPaise: integer("conveyance_earned_paise").default(0),
    specialAllowanceEarnedPaise: integer("special_allowance_earned_paise").default(0),
    otPayPaise: integer("ot_pay_paise").default(0),
    bonusPaise: integer("bonus_paise").default(0),
    grossEarningsPaise: integer("gross_earnings_paise").notNull(),

    // Statutory deductions in integer paise
    pfEmployeePaise: integer("pf_employee_paise").default(0),
    pfEmployerPaise: integer("pf_employer_paise").default(0),
    esicEmployeePaise: integer("esic_employee_paise").default(0),
    esicEmployerPaise: integer("esic_employer_paise").default(0),
    ptPaise: integer("pt_paise").default(0),
    lwfPaise: integer("lwf_paise").default(0),
    lwfEmployerPaise: integer("lwf_employer_paise").default(0),
    advancesDeductionPaise: integer("advances_deduction_paise").default(0),
    otherDeductionsPaise: integer("other_deductions_paise").default(0),
    totalDeductionsPaise: integer("total_deductions_paise").notNull(),

    // Final Net Pay
    netPayablePaise: integer("net_payable_paise").notNull(),
    paymentStatus: text("payment_status").notNull().default("UNPAID"), // 'UNPAID', 'PAID', 'ON_HOLD'
    documentId: text("document_id").references(() => documents.id, {
      onDelete: "set null",
    }), // PDF in R2
    breakdownJson: text("breakdown_json"),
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

export const payrollConfigurations = sqliteTable(
  "payroll_configurations",
  {
    id: text("id").primaryKey(), // UUID v4 or 'default'
    name: text("name").notNull().default("Standard Operational Policy"),
    payCycleStartDay: integer("pay_cycle_start_day").notNull().default(1),
    payCycleEndDay: integer("pay_cycle_end_day").notNull().default(31),
    payableDaysMode: text("payable_days_mode").notNull().default("CALENDAR_DAYS"), // 'CALENDAR_DAYS', 'FIXED_26', 'FIXED_30'
    workHoursPerDay: real("work_hours_per_day").notNull().default(8.0),
    otMultiplier: real("ot_multiplier").notNull().default(2.0),
    pfEmployeePercent: real("pf_employee_percent").notNull().default(12.0),
    pfEmployerPercent: real("pf_employer_percent").notNull().default(12.0),
    pfWageCeilingPaise: integer("pf_wage_ceiling_paise").notNull().default(1500000), // ₹15,000
    esicEmployeePercent: real("esic_employee_percent").notNull().default(0.75),
    esicEmployerPercent: real("esic_employer_percent").notNull().default(3.25),
    esicWageCeilingPaise: integer("esic_wage_ceiling_paise").notNull().default(2100000), // ₹21,000
    pfRestrictToCeiling: integer("pf_restrict_to_ceiling", { mode: "boolean" }).default(true),
    pfEpsPercent: real("pf_eps_percent").notNull().default(8.33),
    pfEdliPercent: real("pf_edli_percent").notNull().default(0.50),
    pfAdminPercent: real("pf_admin_percent").notNull().default(0.50),
    esicRoundingRule: text("esic_rounding_rule").notNull().default("ROUND_UP_RUPEE"), // 'ROUND_UP_RUPEE', 'NEAREST_PAISE'
    esicDailyWageExemptionPaise: integer("esic_daily_wage_exemption_paise").notNull().default(17600), // ₹176.00 daily wage exemption limit
    isLegallyApproved: integer("is_legally_approved", { mode: "boolean" }).default(false),
    legalReferenceNotes: text("legal_reference_notes"),
    ptSlabsJson: text("pt_slabs_json").default("[]"),
    lwfSettingsJson: text("lwf_settings_json").default("{}"),
    bonusApplicable: integer("bonus_applicable", { mode: "boolean" }).default(true),
    bonusPercent: real("bonus_percent").notNull().default(8.33),
    bonusWageCeilingPaise: integer("bonus_wage_ceiling_paise").notNull().default(700000), // ₹7,000 ceiling
    bonusMinWorkingDays: integer("bonus_min_working_days").notNull().default(30),
    isDefault: integer("is_default", { mode: "boolean" }).default(true),
    updatedByUserId: text("updated_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: text("created_at")
      .notNull()
      .default(sql`(CURRENT_TIMESTAMP)`),
    updatedAt: text("updated_at")
      .notNull()
      .default(sql`(CURRENT_TIMESTAMP)`),
  },
  (table) => [
    index("idx_payroll_config_default").on(table.isDefault),
  ],
);

export const statutoryCalculations = sqliteTable(
  "statutory_calculations",
  {
    id: text("id").primaryKey(), // UUID v4
    payrollPeriodId: text("payroll_period_id")
      .notNull()
      .references(() => payrollPeriods.id, { onDelete: "restrict" }),
    employeeId: text("employee_id")
      .notNull()
      .references(() => employees.id, { onDelete: "restrict" }),
    payrollConfigId: text("payroll_config_id")
      .notNull()
      .references(() => payrollConfigurations.id, { onDelete: "restrict" }),
    salaryStructureId: text("salary_structure_id")
      .notNull()
      .references(() => salaryStructures.id, { onDelete: "restrict" }),
    clientCompanyId: text("client_company_id").references(
      () => clientCompanies.id,
      { onDelete: "set null" },
    ),
    periodMonth: integer("period_month").notNull(),
    periodYear: integer("period_year").notNull(),
    totalCalendarDays: integer("total_calendar_days").notNull(),
    totalPayableDays: real("total_payable_days").notNull(),

    // Wage inputs in integer paise
    basicEarnedPaise: integer("basic_earned_paise").notNull(),
    hraEarnedPaise: integer("hra_earned_paise").default(0),
    conveyanceEarnedPaise: integer("conveyance_earned_paise").default(0),
    specialAllowanceEarnedPaise: integer("special_allowance_earned_paise").default(0),
    otPayPaise: integer("ot_pay_paise").default(0),
    grossEarningsPaise: integer("gross_earnings_paise").notNull(),

    // PF Breakdown in integer paise
    pfEligible: integer("pf_eligible", { mode: "boolean" }).notNull().default(true),
    pfIneligibilityReason: text("pf_ineligibility_reason"),
    pfWagesPaise: integer("pf_wages_paise").notNull().default(0),
    pfCappedAtCeiling: integer("pf_capped_at_ceiling", { mode: "boolean" }).notNull().default(false),
    pfEmployeePercent: real("pf_employee_percent").notNull().default(12.0),
    pfEmployeePaise: integer("pf_employee_paise").notNull().default(0),
    pfEmployerPercent: real("pf_employer_percent").notNull().default(12.0),
    pfEmployerPaise: integer("pf_employer_paise").notNull().default(0),
    pfEmployerEpsPaise: integer("pf_employer_eps_paise").notNull().default(0),
    pfEmployerEpfPaise: integer("pf_employer_epf_paise").notNull().default(0),
    pfEmployerEdliPaise: integer("pf_employer_edli_paise").notNull().default(0),
    pfAdminChargesPaise: integer("pf_admin_charges_paise").notNull().default(0),

    // ESIC Breakdown in integer paise
    esicEligible: integer("esic_eligible", { mode: "boolean" }).notNull().default(true),
    esicIneligibilityReason: text("esic_ineligibility_reason"),
    esicWagesPaise: integer("esic_wages_paise").notNull().default(0),
    esicEmployeePercent: real("esic_employee_percent").notNull().default(0.75),
    esicEmployeePaise: integer("esic_employee_paise").notNull().default(0),
    esicEmployerPercent: real("esic_employer_percent").notNull().default(3.25),
    esicEmployerPaise: integer("esic_employer_paise").notNull().default(0),

    // PT Breakdown in integer paise
    ptEligible: integer("pt_eligible", { mode: "boolean" }).notNull().default(true),
    ptState: text("pt_state").default("GUJARAT"),
    ptSlabId: text("pt_slab_id"),
    ptPaise: integer("pt_paise").notNull().default(0),

    // LWF Breakdown in integer paise
    lwfEligible: integer("lwf_eligible", { mode: "boolean" }).notNull().default(true),
    lwfState: text("lwf_state").default("GUJARAT"),
    lwfEmployeePaise: integer("lwf_employee_paise").notNull().default(0),
    lwfEmployerPaise: integer("lwf_employer_paise").notNull().default(0),

    // Bonus in integer paise
    bonusEligible: integer("bonus_eligible", { mode: "boolean" }).notNull().default(false),
    bonusPaise: integer("bonus_paise").notNull().default(0),

    // Non-statutory / advances in integer paise
    advanceRecoveryPaise: integer("advance_recovery_paise").notNull().default(0),
    otherDeductionsPaise: integer("other_deductions_paise").notNull().default(0),

    // Summary Totals in integer paise
    totalEmployeeDeductionsPaise: integer("total_employee_deductions_paise").notNull().default(0),
    totalEmployerContributionsPaise: integer("total_employer_contributions_paise").notNull().default(0),
    netSalaryPaise: integer("net_salary_paise").notNull(),

    status: text("status").notNull().default("CALCULATED"), // 'CALCULATED', 'FINALIZED', 'SUPERSEDED'
    calculationDetailsJson: text("calculation_details_json"),
    calculatedByUserId: text("calculated_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: text("created_at")
      .notNull()
      .default(sql`(CURRENT_TIMESTAMP)`),
    updatedAt: text("updated_at")
      .notNull()
      .default(sql`(CURRENT_TIMESTAMP)`),
  },
  (table) => [
    uniqueIndex("idx_statutory_calc_period_emp").on(
      table.payrollPeriodId,
      table.employeeId,
    ),
    index("idx_statutory_calc_period").on(table.periodYear, table.periodMonth),
    index("idx_statutory_calc_client").on(table.clientCompanyId),
    index("idx_statutory_calc_emp").on(table.employeeId),
  ],
);

export const employeeAdvances = sqliteTable(
  "employee_advances",
  {
    id: text("id").primaryKey(), // UUID v4
    employeeId: text("employee_id")
      .notNull()
      .references(() => employees.id, { onDelete: "restrict" }),
    advanceAmountPaise: integer("advance_amount_paise").notNull(),
    disbursementDate: text("disbursement_date").notNull(), // 'YYYY-MM-DD'
    purpose: text("purpose"),
    installmentCount: integer("installment_count").notNull().default(1),
    installmentAmountPaise: integer("installment_amount_paise").notNull(),
    totalRecoveredPaise: integer("total_recovered_paise").notNull().default(0),
    remainingBalancePaise: integer("remaining_balance_paise").notNull(),
    status: text("status").notNull().default("ACTIVE"), // 'PENDING_APPROVAL', 'ACTIVE', 'PAUSED', 'FULLY_RECOVERED', 'CANCELLED'
    approvedByUserId: text("approved_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    notes: text("notes"),
    createdAt: text("created_at")
      .notNull()
      .default(sql`(CURRENT_TIMESTAMP)`),
    updatedAt: text("updated_at")
      .notNull()
      .default(sql`(CURRENT_TIMESTAMP)`),
  },
  (table) => [
    index("idx_employee_advances_emp").on(table.employeeId),
    index("idx_employee_advances_status").on(table.status),
  ],
);

export const advanceRecoverySchedules = sqliteTable(
  "advance_recovery_schedules",
  {
    id: text("id").primaryKey(), // UUID v4
    advanceId: text("advance_id")
      .notNull()
      .references(() => employeeAdvances.id, { onDelete: "cascade" }),
    installmentNumber: integer("installment_number").notNull(),
    payrollPeriodId: text("payroll_period_id").references(
      () => payrollPeriods.id,
      { onDelete: "set null" },
    ),
    scheduledAmountPaise: integer("scheduled_amount_paise").notNull(),
    recoveredAmountPaise: integer("recovered_amount_paise").notNull().default(0),
    recoveryDate: text("recovery_date"), // 'YYYY-MM-DD'
    payrollRunId: text("payroll_run_id").references(() => payrollRuns.id, {
      onDelete: "set null",
    }),
    status: text("status").notNull().default("SCHEDULED"), // 'SCHEDULED', 'DEDUCTED', 'SKIPPED', 'WAIVED'
    createdAt: text("created_at")
      .notNull()
      .default(sql`(CURRENT_TIMESTAMP)`),
    updatedAt: text("updated_at")
      .notNull()
      .default(sql`(CURRENT_TIMESTAMP)`),
  },
  (table) => [
    index("idx_recovery_sched_advance").on(table.advanceId),
    index("idx_recovery_sched_period").on(table.payrollPeriodId),
    index("idx_recovery_sched_status").on(table.status),
  ],
);

export const payrollDeductions = sqliteTable(
  "payroll_deductions",
  {
    id: text("id").primaryKey(), // UUID v4
    employeeId: text("employee_id")
      .notNull()
      .references(() => employees.id, { onDelete: "restrict" }),
    deductionCategory: text("deduction_category").notNull(), // 'UNIFORM', 'PPE_SAFETY_GEAR', 'MESS_CANTEEN', 'ACCOMMODATION', 'TRANSPORT', 'DISCIPLINARY_FINE', 'OTHER'
    title: text("title").notNull(),
    amountPaise: integer("amount_paise").notNull(),
    effectivePeriodId: text("effective_period_id").references(
      () => payrollPeriods.id,
      { onDelete: "set null" },
    ),
    effectiveMonth: integer("effective_month"),
    effectiveYear: integer("effective_year"),
    status: text("status").notNull().default("APPROVED"), // 'PENDING', 'APPROVED', 'APPLIED', 'REJECTED'
    approvedByUserId: text("approved_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    notes: text("notes"),
    createdAt: text("created_at")
      .notNull()
      .default(sql`(CURRENT_TIMESTAMP)`),
    updatedAt: text("updated_at")
      .notNull()
      .default(sql`(CURRENT_TIMESTAMP)`),
  },
  (table) => [
    index("idx_payroll_deductions_emp").on(table.employeeId),
    index("idx_payroll_deductions_period").on(table.effectivePeriodId),
    index("idx_payroll_deductions_category").on(table.deductionCategory),
  ],
);

export const salaryLedgerEntries = sqliteTable(
  "salary_ledger_entries",
  {
    id: text("id").primaryKey(), // UUID v4
    payrollRunId: text("payroll_run_id")
      .notNull()
      .references(() => payrollRuns.id, { onDelete: "restrict" }),
    payrollPeriodId: text("payroll_period_id")
      .notNull()
      .references(() => payrollPeriods.id, { onDelete: "restrict" }),
    employeeId: text("employee_id")
      .notNull()
      .references(() => employees.id, { onDelete: "restrict" }),
    clientCompanyId: text("client_company_id").references(
      () => clientCompanies.id,
      { onDelete: "set null" },
    ),
    entryType: text("entry_type").notNull(), // 'EARNING', 'STATUTORY_DEDUCTION', 'OTHER_DEDUCTION', 'EMPLOYER_CONTRIBUTION', 'NET_PAY'
    componentType: text("component_type").notNull(), // 'BASIC', 'HRA', 'CONVEYANCE', 'SPECIAL_ALLOWANCE', 'OVERTIME', 'BONUS', 'PF_EMPLOYEE', 'ESIC_EMPLOYEE', 'PT', 'LWF_EMPLOYEE', 'ADVANCE_RECOVERY', 'UNIFORM_DEDUCTION', 'MESS_DEDUCTION', 'OTHER_DEDUCTION', 'PF_EMPLOYER', 'ESIC_EMPLOYER', 'LWF_EMPLOYER', 'NET_PAYABLE'
    componentName: text("component_name").notNull(),
    amountPaise: integer("amount_paise").notNull(),
    effectiveDate: text("effective_date").notNull(), // 'YYYY-MM-DD'
    referenceId: text("reference_id"),
    notes: text("notes"),
    createdAt: text("created_at")
      .notNull()
      .default(sql`(CURRENT_TIMESTAMP)`),
  },
  (table) => [
    index("idx_ledger_run_emp").on(table.payrollRunId, table.employeeId),
    index("idx_ledger_period").on(table.payrollPeriodId),
    index("idx_ledger_type").on(table.entryType, table.componentType),
    index("idx_ledger_client").on(table.clientCompanyId),
  ],
);

export const bankTransferBatches = sqliteTable(
  "bank_transfer_batches",
  {
    id: text("id").primaryKey(), // UUID v4
    payrollRunId: text("payroll_run_id")
      .notNull()
      .references(() => payrollRuns.id, { onDelete: "restrict" }),
    batchNumber: text("batch_number").notNull().unique(),
    bankCode: text("bank_code").notNull().default("HDFC"), // 'HDFC', 'ICICI', 'SBI', 'GENERIC_NEFT'
    paymentMode: text("payment_mode").notNull().default("NEFT"), // 'NEFT', 'RTGS', 'INTERNAL_TRANSFER'
    totalRecords: integer("total_records").notNull(),
    totalAmountPaise: integer("total_amount_paise").notNull(),
    fileFormat: text("file_format").notNull().default("CSV"), // 'CSV', 'TXT', 'EXCEL'
    fileContent: text("file_content"),
    status: text("status").notNull().default("GENERATED"), // 'GENERATED', 'EXPORTED', 'PROCESSED', 'RECONCILED'
    generatedByUserId: text("generated_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    exportedAt: text("exported_at"),
    createdAt: text("created_at")
      .notNull()
      .default(sql`(CURRENT_TIMESTAMP)`),
    updatedAt: text("updated_at")
      .notNull()
      .default(sql`(CURRENT_TIMESTAMP)`),
  },
  (table) => [
    index("idx_bank_batches_run").on(table.payrollRunId),
    index("idx_bank_batches_status").on(table.status),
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
export type PayrollConfiguration = typeof payrollConfigurations.$inferSelect;
export type NewPayrollConfiguration = typeof payrollConfigurations.$inferInsert;
export type StatutoryCalculation = typeof statutoryCalculations.$inferSelect;
export type NewStatutoryCalculation = typeof statutoryCalculations.$inferInsert;
export type EmployeeAdvance = typeof employeeAdvances.$inferSelect;
export type NewEmployeeAdvance = typeof employeeAdvances.$inferInsert;
export type AdvanceRecoverySchedule = typeof advanceRecoverySchedules.$inferSelect;
export type NewAdvanceRecoverySchedule = typeof advanceRecoverySchedules.$inferInsert;
export type PayrollDeduction = typeof payrollDeductions.$inferSelect;
export type NewPayrollDeduction = typeof payrollDeductions.$inferInsert;
export type SalaryLedgerEntry = typeof salaryLedgerEntries.$inferSelect;
export type NewSalaryLedgerEntry = typeof salaryLedgerEntries.$inferInsert;
export type BankTransferBatch = typeof bankTransferBatches.$inferSelect;
export type NewBankTransferBatch = typeof bankTransferBatches.$inferInsert;
