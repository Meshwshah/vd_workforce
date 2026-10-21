import { eq, and } from "drizzle-orm";
import {
  D1Client,
  employeeAdvances,
  advanceRecoverySchedules,
  payrollDeductions,
  employees,
} from "@vd/database";
import {
  AuthContext,
  EmployeeAdvanceRecord,
  AdvanceRecoveryScheduleRecord,
  PayrollDeductionRecord,
  EmployeeAdvanceCreateInput,
  EmployeeAdvanceCreateSchema,
  EmployeeAdvanceStatusUpdateInput,
  EmployeeAdvanceStatusUpdateSchema,
  PayrollDeductionCreateInput,
  PayrollDeductionCreateSchema,
} from "@vd/shared";
import { ValidationError, NotFoundError } from "../types";
import { AuditService } from "./audit.service";

export class AdvanceService {
  /**
   * Creates an employee advance disbursement and generates installment recovery schedules.
   */
  public static async createAdvance(
    db: D1Client,
    rawInput: unknown,
    authContext: AuthContext,
    meta?: { requestId?: string; ipAddress?: string; userAgent?: string },
  ): Promise<EmployeeAdvanceRecord> {
    const parseResult = EmployeeAdvanceCreateSchema.safeParse(rawInput);
    if (!parseResult.success) {
      throw new ValidationError(
        "Invalid advance input: " +
          parseResult.error.errors.map((e) => `${e.path.join(".")}: ${e.message}`).join(", "),
        parseResult.error.flatten(),
      );
    }
    const input: EmployeeAdvanceCreateInput = parseResult.data;

    const [emp] = await db
      .select()
      .from(employees)
      .where(eq(employees.id, input.employeeId));
    if (!emp) {
      throw new NotFoundError(`Employee with ID ${input.employeeId} not found`);
    }

    const installmentCount = input.installmentCount || 1;
    // Calculate installment amount in integer paise
    const installmentAmountPaise =
      input.installmentAmountPaise ||
      Math.floor(input.advanceAmountPaise / installmentCount);

    const advanceId = crypto.randomUUID();
    const nowIso = new Date().toISOString();

    await db.insert(employeeAdvances).values({
      id: advanceId,
      employeeId: input.employeeId,
      advanceAmountPaise: input.advanceAmountPaise,
      disbursementDate: input.disbursementDate,
      purpose: input.purpose || null,
      installmentCount,
      installmentAmountPaise,
      totalRecoveredPaise: 0,
      remainingBalancePaise: input.advanceAmountPaise,
      status: "ACTIVE",
      approvedByUserId: authContext.userId,
      notes: input.notes || null,
      createdAt: nowIso,
      updatedAt: nowIso,
    });

    // Generate schedule entries
    const schedules: AdvanceRecoveryScheduleRecord[] = [];
    let remainingToSchedule = input.advanceAmountPaise;

    for (let i = 1; i <= installmentCount; i++) {
      const scheduleId = crypto.randomUUID();
      // Last installment absorbs any remainder from integer division
      const scheduledAmount =
        i === installmentCount
          ? remainingToSchedule
          : Math.min(installmentAmountPaise, remainingToSchedule);

      remainingToSchedule -= scheduledAmount;

      await db.insert(advanceRecoverySchedules).values({
        id: scheduleId,
        advanceId,
        installmentNumber: i,
        scheduledAmountPaise: scheduledAmount,
        recoveredAmountPaise: 0,
        status: "SCHEDULED",
        createdAt: nowIso,
        updatedAt: nowIso,
      });

      schedules.push({
        id: scheduleId,
        advanceId,
        installmentNumber: i,
        scheduledAmountPaise: scheduledAmount,
        recoveredAmountPaise: 0,
        status: "SCHEDULED",
        createdAt: nowIso,
        updatedAt: nowIso,
      });
    }

    await AuditService.record(db, {
      actorUserId: authContext.userId,
      actorRole: authContext.role,
      action: "ADVANCE_DISBURSED",
      entityType: "EMPLOYEE_ADVANCE",
      entityId: advanceId,
      reason: `Disbursed advance of ₹${(input.advanceAmountPaise / 100).toFixed(2)} to ${emp.fullName} (${emp.employeeCode}) in ${installmentCount} installments`,
      ipAddress: meta?.ipAddress,
      userAgent: meta?.userAgent,
      afterState: {
        advanceAmountPaise: input.advanceAmountPaise,
        installmentCount,
        installmentAmountPaise,
      },
    });

    return {
      id: advanceId,
      employeeId: input.employeeId,
      employeeCode: emp.employeeCode,
      employeeName: emp.fullName,
      advanceAmountPaise: input.advanceAmountPaise,
      disbursementDate: input.disbursementDate,
      purpose: input.purpose || null,
      installmentCount,
      installmentAmountPaise,
      totalRecoveredPaise: 0,
      remainingBalancePaise: input.advanceAmountPaise,
      status: "ACTIVE",
      approvedByUserId: authContext.userId,
      notes: input.notes || null,
      schedules,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
  }

  /**
   * Updates status of an employee advance (e.g. pause, cancel, approve).
   */
  public static async updateAdvanceStatus(
    db: D1Client,
    advanceId: string,
    rawInput: unknown,
    authContext: AuthContext,
    meta?: { requestId?: string; ipAddress?: string; userAgent?: string },
  ): Promise<EmployeeAdvanceRecord> {
    const parseResult = EmployeeAdvanceStatusUpdateSchema.safeParse(rawInput);
    if (!parseResult.success) {
      throw new ValidationError(
        "Invalid status update: " +
          parseResult.error.errors.map((e) => e.message).join(", "),
      );
    }
    const input: EmployeeAdvanceStatusUpdateInput = parseResult.data;

    const [advance] = await db
      .select()
      .from(employeeAdvances)
      .where(eq(employeeAdvances.id, advanceId));
    if (!advance) {
      throw new NotFoundError(`Advance with ID ${advanceId} not found`);
    }

    const nowIso = new Date().toISOString();
    await db
      .update(employeeAdvances)
      .set({
        status: input.status,
        notes: input.notes || advance.notes,
        updatedAt: nowIso,
      })
      .where(eq(employeeAdvances.id, advanceId));

    await AuditService.record(db, {
      actorUserId: authContext.userId,
      actorRole: authContext.role,
      action: "ADVANCE_STATUS_UPDATED",
      entityType: "EMPLOYEE_ADVANCE",
      entityId: advanceId,
      reason: `Updated advance status from ${advance.status} to ${input.status}`,
      ipAddress: meta?.ipAddress,
      userAgent: meta?.userAgent,
      beforeState: { status: advance.status },
      afterState: { status: input.status },
    });

    return {
      ...advance,
      status: input.status,
      updatedAt: nowIso,
    } as any;
  }

  /**
   * Creates a non-statutory deduction (uniform, mess, PPE, fine, etc.).
   */
  public static async createDeduction(
    db: D1Client,
    rawInput: unknown,
    authContext: AuthContext,
    meta?: { requestId?: string; ipAddress?: string; userAgent?: string },
  ): Promise<PayrollDeductionRecord> {
    const parseResult = PayrollDeductionCreateSchema.safeParse(rawInput);
    if (!parseResult.success) {
      throw new ValidationError(
        "Invalid deduction input: " +
          parseResult.error.errors.map((e) => e.message).join(", "),
      );
    }
    const input: PayrollDeductionCreateInput = parseResult.data;

    const [emp] = await db
      .select()
      .from(employees)
      .where(eq(employees.id, input.employeeId));
    if (!emp) {
      throw new NotFoundError(`Employee with ID ${input.employeeId} not found`);
    }

    const deductionId = crypto.randomUUID();
    const nowIso = new Date().toISOString();

    await db.insert(payrollDeductions).values({
      id: deductionId,
      employeeId: input.employeeId,
      deductionCategory: input.deductionCategory,
      title: input.title,
      amountPaise: input.amountPaise,
      effectivePeriodId: input.effectivePeriodId || null,
      effectiveMonth: input.effectiveMonth || null,
      effectiveYear: input.effectiveYear || null,
      status: "APPROVED",
      approvedByUserId: authContext.userId,
      notes: input.notes || null,
      createdAt: nowIso,
      updatedAt: nowIso,
    });

    await AuditService.record(db, {
      actorUserId: authContext.userId,
      actorRole: authContext.role,
      action: "PAYROLL_DEDUCTION_CREATED",
      entityType: "PAYROLL_DEDUCTION",
      entityId: deductionId,
      reason: `Created ${input.deductionCategory} deduction of ₹${(input.amountPaise / 100).toFixed(2)} for ${emp.fullName}`,
      ipAddress: meta?.ipAddress,
      userAgent: meta?.userAgent,
      afterState: {
        category: input.deductionCategory,
        amountPaise: input.amountPaise,
      },
    });

    return {
      id: deductionId,
      employeeId: input.employeeId,
      employeeCode: emp.employeeCode,
      employeeName: emp.fullName,
      deductionCategory: input.deductionCategory,
      title: input.title,
      amountPaise: input.amountPaise,
      effectivePeriodId: input.effectivePeriodId || null,
      effectiveMonth: input.effectiveMonth || null,
      effectiveYear: input.effectiveYear || null,
      status: "APPROVED",
      approvedByUserId: authContext.userId,
      notes: input.notes || null,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
  }

  /**
   * Retrieves active advance recovery schedules and pending other deductions for an employee in a period.
   * Enforces that deductions do not exceed available net earnings.
   */
  public static async getRecoveriesForEmployeePeriod(
    db: D1Client,
    employeeId: string,
    periodMonth: number,
    periodYear: number,
    availableNetPaise: number,
  ): Promise<{
    advanceDeductionPaise: number;
    otherDeductionsPaise: number;
    appliedSchedules: Array<{
      scheduleId: string;
      advanceId: string;
      installmentNumber: number;
      amountPaise: number;
    }>;
    appliedDeductions: Array<{
      deductionId: string;
      category: string;
      title: string;
      amountPaise: number;
    }>;
  }> {
    let remainingPayCapacity = Math.max(0, availableNetPaise);
    let totalAdvanceDeducted = 0;
    const appliedSchedules: Array<{
      scheduleId: string;
      advanceId: string;
      installmentNumber: number;
      amountPaise: number;
    }> = [];

    // 1. Fetch active advances and their earliest SCHEDULED installment
    const activeAdvances = await db
      .select()
      .from(employeeAdvances)
      .where(
        and(
          eq(employeeAdvances.employeeId, employeeId),
          eq(employeeAdvances.status, "ACTIVE"),
        ),
      );

    for (const adv of activeAdvances) {
      if (remainingPayCapacity <= 0) break;

      const [nextSchedule] = await db
        .select()
        .from(advanceRecoverySchedules)
        .where(
          and(
            eq(advanceRecoverySchedules.advanceId, adv.id),
            eq(advanceRecoverySchedules.status, "SCHEDULED"),
          ),
        )
        .orderBy(advanceRecoverySchedules.installmentNumber)
        .limit(1);

      if (nextSchedule) {
        // Deduct up to scheduled amount or remaining capacity
        const deductAmount = Math.min(
          nextSchedule.scheduledAmountPaise,
          remainingPayCapacity,
        );

        if (deductAmount > 0) {
          totalAdvanceDeducted += deductAmount;
          remainingPayCapacity -= deductAmount;
          appliedSchedules.push({
            scheduleId: nextSchedule.id,
            advanceId: adv.id,
            installmentNumber: nextSchedule.installmentNumber,
            amountPaise: deductAmount,
          });
        }
      }
    }

    // 2. Fetch non-statutory deductions for this month/year or period
    const deductions = await db
      .select()
      .from(payrollDeductions)
      .where(
        and(
          eq(payrollDeductions.employeeId, employeeId),
          eq(payrollDeductions.status, "APPROVED"),
        ),
      );

    let totalOtherDeducted = 0;
    const appliedDeductions: Array<{
      deductionId: string;
      category: string;
      title: string;
      amountPaise: number;
    }> = [];

    for (const d of deductions) {
      // Check month match if month is specified
      if (
        (d.effectiveMonth && d.effectiveMonth !== periodMonth) ||
        (d.effectiveYear && d.effectiveYear !== periodYear)
      ) {
        continue;
      }

      if (remainingPayCapacity <= 0) break;

      const deductAmount = Math.min(d.amountPaise, remainingPayCapacity);
      if (deductAmount > 0) {
        totalOtherDeducted += deductAmount;
        remainingPayCapacity -= deductAmount;
        appliedDeductions.push({
          deductionId: d.id,
          category: d.deductionCategory,
          title: d.title,
          amountPaise: deductAmount,
        });
      }
    }

    return {
      advanceDeductionPaise: totalAdvanceDeducted,
      otherDeductionsPaise: totalOtherDeducted,
      appliedSchedules,
      appliedDeductions,
    };
  }

  /**
   * Finalizes the application of advance recovery schedules and non-statutory deductions.
   */
  public static async applyRecoveries(
    db: D1Client,
    payrollRunId: string,
    payrollPeriodId: string,
    appliedSchedules: Array<{
      scheduleId: string;
      advanceId: string;
      installmentNumber: number;
      amountPaise: number;
    }>,
    appliedDeductions: Array<{
      deductionId: string;
      amountPaise: number;
    }>,
  ): Promise<void> {
    const nowIso = new Date().toISOString();

    for (const s of appliedSchedules) {
      await db
        .update(advanceRecoverySchedules)
        .set({
          payrollRunId,
          payrollPeriodId,
          recoveredAmountPaise: s.amountPaise,
          recoveryDate: nowIso.split("T")[0],
          status: "DEDUCTED",
          updatedAt: nowIso,
        })
        .where(eq(advanceRecoverySchedules.id, s.scheduleId));

      // Update remaining balance on advance
      const [adv] = await db
        .select()
        .from(employeeAdvances)
        .where(eq(employeeAdvances.id, s.advanceId));
      if (adv) {
        const newTotalRecovered = adv.totalRecoveredPaise + s.amountPaise;
        const newRemaining = Math.max(0, adv.advanceAmountPaise - newTotalRecovered);
        const newStatus = newRemaining === 0 ? "FULLY_RECOVERED" : adv.status;

        await db
          .update(employeeAdvances)
          .set({
            totalRecoveredPaise: newTotalRecovered,
            remainingBalancePaise: newRemaining,
            status: newStatus,
            updatedAt: nowIso,
          })
          .where(eq(employeeAdvances.id, s.advanceId));
      }
    }

    for (const d of appliedDeductions) {
      await db
        .update(payrollDeductions)
        .set({
          status: "APPLIED",
          effectivePeriodId: payrollPeriodId,
          updatedAt: nowIso,
        })
        .where(eq(payrollDeductions.id, d.deductionId));
    }
  }
}
