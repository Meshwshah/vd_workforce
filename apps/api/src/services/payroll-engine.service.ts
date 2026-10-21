import { eq, and, gte, lte } from "drizzle-orm";
import {
  D1Client,
  payrollPeriods,
  salaryStructures,
  employees,
  attendanceRecords,
  overtimeRequests,
} from "@vd/database";
import {
  PayrollConfigurationRecord,
  PayableDaysSummary,
  EmployeeEarningsCalculation,
} from "@vd/shared";
import { ValidationError, NotFoundError } from "../types";
import { PayrollService } from "./payroll.service";

export class PayrollEngineService {
  /**
   * Retrieves or creates a payroll period record for a given year and month.
   */
  public static async getOrCreatePayrollPeriod(
    db: D1Client,
    periodYear: number,
    periodMonth: number,
  ): Promise<{
    id: string;
    periodMonth: number;
    periodYear: number;
    startDate: string;
    endDate: string;
    totalCalendarDays: number;
  }> {
    const existing = await db
      .select()
      .from(payrollPeriods)
      .where(
        and(
          eq(payrollPeriods.periodYear, periodYear),
          eq(payrollPeriods.periodMonth, periodMonth),
        ),
      )
      .limit(1);

    if (existing.length > 0) {
      const p = existing[0]!;
      return {
        id: p.id,
        periodMonth: p.periodMonth,
        periodYear: p.periodYear,
        startDate: p.startDate,
        endDate: p.endDate,
        totalCalendarDays: p.totalCalendarDays,
      };
    }

    const lastDay = new Date(Date.UTC(periodYear, periodMonth, 0)).getUTCDate();
    const mm = String(periodMonth).padStart(2, "0");
    const startDate = `${periodYear}-${mm}-01`;
    const endDate = `${periodYear}-${mm}-${String(lastDay).padStart(2, "0")}`;
    const id = crypto.randomUUID();
    const nowIso = new Date().toISOString();

    const newPeriod = {
      id,
      periodMonth,
      periodYear,
      startDate,
      endDate,
      totalCalendarDays: lastDay,
      status: "OPEN",
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    await db.insert(payrollPeriods).values(newPeriod);

    return {
      id,
      periodMonth,
      periodYear,
      startDate,
      endDate,
      totalCalendarDays: lastDay,
    };
  }

  /**
   * Computes payable days for an employee over a date range.
   * Weightings:
   * - PRESENT / LATE: 1.0 day
   * - HALF_DAY: 0.5 day
   * - WEEKLY_OFF: 1.0 day (paid weekly off)
   * - HOLIDAY: 1.0 day (paid public holiday)
   * - ON_LEAVE (isPaid = true): 1.0 day
   * - ON_LEAVE (isPaid = false): 0.0 day
   * - ABSENT: 0.0 day
   */
  public static async calculateEmployeePayableDays(
    db: D1Client,
    employeeId: string,
    startDate: string,
    endDate: string,
    config: PayrollConfigurationRecord,
  ): Promise<PayableDaysSummary> {
    const records = await db
      .select()
      .from(attendanceRecords)
      .where(
        and(
          eq(attendanceRecords.employeeId, employeeId),
          gte(attendanceRecords.attendanceDate, startDate),
          lte(attendanceRecords.attendanceDate, endDate),
        ),
      );

    let presentDays = 0;
    let halfDays = 0;
    let weeklyOffDays = 0;
    let holidayDays = 0;
    let paidLeaveDays = 0;
    let unpaidLeaveDays = 0;
    let absentDays = 0;

    for (const r of records) {
      switch (r.status) {
        case "PRESENT":
        case "LATE":
          presentDays += 1;
          break;
        case "HALF_DAY":
          halfDays += 1;
          break;
        case "WEEKLY_OFF":
          weeklyOffDays += 1;
          break;
        case "HOLIDAY":
          holidayDays += 1;
          break;
        case "ON_LEAVE":
          if (r.isPaid) {
            paidLeaveDays += 1;
          } else {
            unpaidLeaveDays += 1;
          }
          break;
        case "ABSENT":
        default:
          absentDays += 1;
          break;
      }
    }

    const totalPayableDays =
      presentDays + halfDays * 0.5 + weeklyOffDays + holidayDays + paidLeaveDays;

    let totalPeriodDays: number;
    if (config.payableDaysMode === "FIXED_26") {
      totalPeriodDays = 26;
    } else if (config.payableDaysMode === "FIXED_30") {
      totalPeriodDays = 30;
    } else {
      // CALENDAR_DAYS
      const d1 = new Date(startDate);
      const d2 = new Date(endDate);
      totalPeriodDays = Math.round((d2.getTime() - d1.getTime()) / (1000 * 60 * 60 * 24)) + 1;
    }

    return {
      presentDays,
      halfDays,
      weeklyOffDays,
      holidayDays,
      paidLeaveDays,
      unpaidLeaveDays,
      absentDays,
      totalPayableDays,
      totalPeriodDays,
    };
  }

  /**
   * Computes approved overtime pay strictly from approved overtime requests in the date range.
   */
  public static async calculateApprovedOvertimePay(
    db: D1Client,
    employeeId: string,
    startDate: string,
    endDate: string,
    baseSalaryPaise: number,
    totalPeriodDays: number,
    config: PayrollConfigurationRecord,
  ): Promise<{ otHours: number; otPayPaise: number; approvedCount: number }> {
    const approvedOt = await db
      .select()
      .from(overtimeRequests)
      .where(
        and(
          eq(overtimeRequests.employeeId, employeeId),
          eq(overtimeRequests.status, "APPROVED"),
          gte(overtimeRequests.overtimeDate, startDate),
          lte(overtimeRequests.overtimeDate, endDate),
        ),
      );

    let otHours = 0;
    let otPayPaise = 0;

    const hourlyRatePaise =
      baseSalaryPaise / (totalPeriodDays * (config.workHoursPerDay || 8.0));

    for (const ot of approvedOt) {
      const hours = ot.otHours || 0;
      otHours += hours;

      if (ot.estimatedPayPaise && ot.estimatedPayPaise > 0) {
        otPayPaise += ot.estimatedPayPaise;
      } else {
        // Fallback formula using standard OT multiplier (e.g. 2.0x normal hourly wage)
        const claimPay = Math.round(hours * hourlyRatePaise * (config.otMultiplier || 2.0));
        otPayPaise += claimPay;
      }
    }

    return {
      otHours: Math.round(otHours * 10) / 10,
      otPayPaise,
      approvedCount: approvedOt.length,
    };
  }

  /**
   * Calculates payable days, gross salary, and approved overtime pay for a single employee.
   * All monetary figures are computed in integer paise.
   */
  public static async calculateEmployeeEarnings(
    db: D1Client,
    employeeId: string,
    periodMonth: number,
    periodYear: number,
  ): Promise<EmployeeEarningsCalculation> {
    const [emp] = await db
      .select()
      .from(employees)
      .where(eq(employees.id, employeeId));

    if (!emp) {
      throw new NotFoundError(`Employee with ID ${employeeId} not found`);
    }

    const config = await PayrollService.getPayrollConfig(db);
    const period = await this.getOrCreatePayrollPeriod(db, periodYear, periodMonth);

    // Fetch active salary structure
    const [salaryStructure] = await db
      .select()
      .from(salaryStructures)
      .where(
        and(
          eq(salaryStructures.employeeId, employeeId),
          eq(salaryStructures.status, "ACTIVE"),
        ),
      );

    if (!salaryStructure) {
      throw new ValidationError(`Employee ${emp.fullName} (${emp.employeeCode}) has no active salary structure assigned`);
    }

    // 1. Attendance & Payable Days
    const attendanceSummary = await this.calculateEmployeePayableDays(
      db,
      employeeId,
      period.startDate,
      period.endDate,
      config,
    );

    // 2. Pro-rated Gross Salary (in integer paise)
    const factor = Math.min(1.0, attendanceSummary.totalPayableDays / attendanceSummary.totalPeriodDays);
    const basicEarnedPaise = Math.round(salaryStructure.baseSalaryPaise * factor);
    const hraEarnedPaise = Math.round((salaryStructure.hraPaise ?? 0) * factor);
    const conveyanceEarnedPaise = Math.round((salaryStructure.conveyancePaise ?? 0) * factor);
    const specialAllowanceEarnedPaise = Math.round((salaryStructure.specialAllowancePaise ?? 0) * factor);

    const subtotalGrossPaise =
      basicEarnedPaise + hraEarnedPaise + conveyanceEarnedPaise + specialAllowanceEarnedPaise;

    // 3. Approved Overtime Pay (in integer paise)
    const overtime = await this.calculateApprovedOvertimePay(
      db,
      employeeId,
      period.startDate,
      period.endDate,
      salaryStructure.baseSalaryPaise,
      attendanceSummary.totalPeriodDays,
      config,
    );

    // 4. Total Gross Earnings
    const totalGrossEarningsPaise = subtotalGrossPaise + overtime.otPayPaise;

    return {
      employeeId: emp.id,
      employeeCode: emp.employeeCode,
      fullName: emp.fullName,
      trade: emp.trade,
      period,
      salaryStructure: {
        baseSalaryPaise: salaryStructure.baseSalaryPaise,
        hraPaise: salaryStructure.hraPaise ?? 0,
        conveyancePaise: salaryStructure.conveyancePaise ?? 0,
        specialAllowancePaise: salaryStructure.specialAllowancePaise ?? 0,
        grossSalaryPaise: salaryStructure.grossSalaryPaise,
      },
      attendanceSummary,
      overtime: {
        approvedClaimsCount: overtime.approvedCount,
        otHours: overtime.otHours,
        otPayPaise: overtime.otPayPaise,
      },
      earnings: {
        basicEarnedPaise,
        hraEarnedPaise,
        conveyanceEarnedPaise,
        specialAllowanceEarnedPaise,
        subtotalGrossPaise,
        otPayPaise: overtime.otPayPaise,
        totalGrossEarningsPaise,
      },
    };
  }

  /**
   * Previews earnings calculations across all active employees or for a specific employee.
   */
  public static async previewPeriodEarnings(
    db: D1Client,
    periodMonth: number,
    periodYear: number,
    targetEmployeeId?: string,
  ): Promise<{
    period: any;
    calculations: EmployeeEarningsCalculation[];
    totalGrossEarningsPaise: number;
    totalApprovedOtPayPaise: number;
  }> {
    const period = await this.getOrCreatePayrollPeriod(db, periodYear, periodMonth);

    let employeeIds: string[] = [];
    if (targetEmployeeId) {
      employeeIds = [targetEmployeeId];
    } else {
      const activeEmps = await db
        .select({ id: employees.id })
        .from(employees)
        .where(eq(employees.employmentStatus, "ACTIVE"));
      employeeIds = activeEmps.map((e) => e.id);
    }

    const calculations: EmployeeEarningsCalculation[] = [];
    let totalGrossEarningsPaise = 0;
    let totalApprovedOtPayPaise = 0;

    for (const empId of employeeIds) {
      try {
        const calc = await this.calculateEmployeeEarnings(db, empId, periodMonth, periodYear);
        calculations.push(calc);
        totalGrossEarningsPaise += calc.earnings.totalGrossEarningsPaise;
        totalApprovedOtPayPaise += calc.earnings.otPayPaise;
      } catch {
        // Skip employees without salary structures or handle in batch
      }
    }

    return {
      period,
      calculations,
      totalGrossEarningsPaise,
      totalApprovedOtPayPaise,
    };
  }
}
