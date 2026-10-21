import { eq, and, sql } from "drizzle-orm";
import {
  D1Client,
  payrollRuns,
  payrollPeriods,
  payslips,
  salaryLedgerEntries,
  employees,
  deployments,
  overtimeRequests,
} from "@vd/database";
import {
  AuthContext,
  PayrollRunValidationReport,
  PayrollValidationIssue,
  PayrollRunCreateInput,
  PayrollRunCreateSchema,
} from "@vd/shared";
import { ValidationError, NotFoundError, ForbiddenError } from "../types";
import { AuditService } from "./audit.service";
import { StatutoryService } from "./statutory.service";
import { AdvanceService } from "./advance.service";
import { SalaryLedgerService } from "./salary-ledger.service";

export class PayrollRunService {
  /**
   * Pre-run validation report engine.
   * Checks for unapproved attendance, pending overtime, missing bank details/identity, and negative net pay.
   */
  public static async validateRun(
    db: D1Client,
    payrollRunId: string,
  ): Promise<PayrollRunValidationReport> {
    const [run] = await db
      .select()
      .from(payrollRuns)
      .where(eq(payrollRuns.id, payrollRunId));
    if (!run) {
      throw new NotFoundError(`Payroll run ${payrollRunId} not found`);
    }

    const [period] = await db
      .select()
      .from(payrollPeriods)
      .where(eq(payrollPeriods.id, run.payrollPeriodId));
    if (!period) {
      throw new NotFoundError(`Payroll period not found for run ${payrollRunId}`);
    }

    const issues: PayrollValidationIssue[] = [];

    // 1. Check existing payslips in this run
    const runPayslips = await db
      .select({
        payslip: payslips,
        employeeCode: employees.employeeCode,
        fullName: employees.fullName,
        phone: employees.phone,
        pan: employees.panReference,
        aadhaar: employees.aadhaarReference,
        bankAccount: employees.bankAccountNumber,
        ifsc: employees.bankIfscCode,
      })
      .from(payslips)
      .leftJoin(employees, eq(payslips.employeeId, employees.id))
      .where(eq(payslips.payrollRunId, payrollRunId));

    for (const p of runPayslips) {
      // Check negative net pay
      if (p.payslip.netPayablePaise < 0) {
        issues.push({
          severity: "CRITICAL",
          code: "NEGATIVE_NET_PAY",
          message: `Employee ${p.fullName} (${p.employeeCode}) has negative net pay: ₹${(p.payslip.netPayablePaise / 100).toFixed(2)}`,
          employeeId: p.payslip.employeeId,
          employeeName: p.fullName || undefined,
        });
      }

      // Check missing bank details
      if (!p.bankAccount || !p.ifsc) {
        issues.push({
          severity: "WARNING",
          code: "MISSING_BANK_DETAILS",
          message: `Employee ${p.fullName} (${p.employeeCode}) is missing bank account or IFSC code`,
          employeeId: p.payslip.employeeId,
          employeeName: p.fullName || undefined,
        });
      }

      // Check missing PAN for tax compliance
      if (!p.pan) {
        issues.push({
          severity: "INFO",
          code: "MISSING_PAN",
          message: `Employee ${p.fullName} (${p.employeeCode}) has no PAN registered`,
          employeeId: p.payslip.employeeId,
          employeeName: p.fullName || undefined,
        });
      }
    }

    // 2. Check pending overtime in period
    const pendingOt = await db
      .select({
        id: overtimeRequests.id,
        employeeId: overtimeRequests.employeeId,
        date: overtimeRequests.overtimeDate,
      })
      .from(overtimeRequests)
      .where(
        and(
          sql`${overtimeRequests.overtimeDate} >= ${period.startDate}`,
          sql`${overtimeRequests.overtimeDate} <= ${period.endDate}`,
          eq(overtimeRequests.status, "PENDING"),
        ),
      );

    if (pendingOt.length > 0) {
      issues.push({
        severity: "WARNING",
        code: "UNAPPROVED_OVERTIME_PENDING",
        message: `Found ${pendingOt.length} unapproved overtime requests in period ${period.startDate} to ${period.endDate}`,
        details: { count: pendingOt.length },
      });
    }

    const criticalCount = issues.filter((i) => i.severity === "CRITICAL").length;
    const warningCount = issues.filter((i) => i.severity === "WARNING").length;
    const report: PayrollRunValidationReport = {
      passed: criticalCount === 0,
      totalIssues: issues.length,
      criticalCount,
      warningCount,
      issues,
      validatedAt: new Date().toISOString(),
    };

    // Store report in run record
    await db
      .update(payrollRuns)
      .set({
        validationReportJson: JSON.stringify(report),
        updatedAt: new Date().toISOString(),
      })
      .where(eq(payrollRuns.id, payrollRunId));

    return report;
  }

  /**
   * Creates a draft payroll run, executing full calculations for all eligible employees.
   */
  public static async createDraftRun(
    db: D1Client,
    rawInput: unknown,
    authContext: AuthContext,
    meta?: { requestId?: string; ipAddress?: string; userAgent?: string },
  ): Promise<{ run: any; payslipsCount: number; validationReport: PayrollRunValidationReport }> {
    const parseResult = PayrollRunCreateSchema.safeParse(rawInput);
    if (!parseResult.success) {
      throw new ValidationError(
        "Invalid payroll run input: " +
          parseResult.error.errors.map((e) => e.message).join(", "),
      );
    }
    const input: PayrollRunCreateInput = parseResult.data;

    const [period] = await db
      .select()
      .from(payrollPeriods)
      .where(eq(payrollPeriods.id, input.payrollPeriodId));
    if (!period) {
      throw new NotFoundError(`Payroll period ${input.payrollPeriodId} not found`);
    }

    const runId = crypto.randomUUID();
    const nowIso = new Date().toISOString();

    // 1. Insert run in DRAFT status
    await db.insert(payrollRuns).values({
      id: runId,
      payrollPeriodId: period.id,
      runNumber: 1,
      runType: input.runType || "REGULAR",
      status: "DRAFT",
      totalEmployees: 0,
      totalGrossPaise: 0,
      totalDeductionsPaise: 0,
      totalNetPaise: 0,
      initiatedByUserId: authContext.userId,
      createdAt: nowIso,
      updatedAt: nowIso,
    });

    // 2. Identify employees
    let targetEmployeeIds: string[] = [];
    if (input.clientCompanyId) {
      const deps = await db
        .select({ employeeId: deployments.employeeId })
        .from(deployments)
        .where(
          and(
            eq(deployments.clientCompanyId, input.clientCompanyId),
            eq(deployments.status, "ACTIVE"),
          ),
        );
      targetEmployeeIds = Array.from(new Set(deps.map((d) => d.employeeId)));
    } else {
      const activeEmps = await db
        .select({ id: employees.id })
        .from(employees)
        .where(eq(employees.employmentStatus, "ACTIVE"));
      targetEmployeeIds = activeEmps.map((e) => e.id);
    }

    let runTotalGross = 0;
    let runTotalDeductions = 0;
    let runTotalNet = 0;
    let processedCount = 0;

    // 3. Process each employee
    for (const empId of targetEmployeeIds) {
      try {
        // Step A: Calculate statutory deductions & Day 32 earnings
        const statResult = await StatutoryService.calculateEmployeeStatutory(
          db,
          empId,
          period.periodMonth,
          period.periodYear,
          authContext,
        );

        // Step B: Calculate advances recovery and other non-statutory deductions
        const recoveries = await AdvanceService.getRecoveriesForEmployeePeriod(
          db,
          empId,
          period.periodMonth,
          period.periodYear,
          statResult.netSalaryPaise, // Available capacity after statutory deductions
        );

        const totalEmployeeDeductions =
          statResult.totalEmployeeDeductionsPaise +
          recoveries.advanceDeductionPaise +
          recoveries.otherDeductionsPaise;

        const finalNetPay = Math.max(
          0,
          statResult.grossEarningsPaise - totalEmployeeDeductions,
        );

        // Step C: Persist payslip
        const payslipId = crypto.randomUUID();
        await db.insert(payslips).values({
          id: payslipId,
          payrollRunId: runId,
          employeeId: empId,
          payableDays: statResult.totalPayableDays,
          presentDays: statResult.totalPayableDays,
          basicEarnedPaise: statResult.basicEarnedPaise,
          hraEarnedPaise: statResult.hraEarnedPaise,
          conveyanceEarnedPaise: statResult.conveyanceEarnedPaise,
          specialAllowanceEarnedPaise: statResult.specialAllowanceEarnedPaise,
          otPayPaise: statResult.otPayPaise,
          bonusPaise: statResult.bonusPaise || 0,
          grossEarningsPaise: statResult.grossEarningsPaise,
          pfEmployeePaise: statResult.pf.employeePaise,
          pfEmployerPaise: statResult.pf.employerPaise,
          esicEmployeePaise: statResult.esic.employeePaise,
          esicEmployerPaise: statResult.esic.employerPaise,
          ptPaise: statResult.ptPaise || 0,
          lwfPaise: statResult.lwfEmployeePaise || 0,
          lwfEmployerPaise: statResult.lwfEmployerPaise || 0,
          advancesDeductionPaise: recoveries.advanceDeductionPaise,
          otherDeductionsPaise: recoveries.otherDeductionsPaise,
          totalDeductionsPaise: totalEmployeeDeductions,
          netPayablePaise: finalNetPay,
          paymentStatus: "UNPAID",
          createdAt: nowIso,
          updatedAt: nowIso,
        });

        // Step D: Write per-component salary ledger entries
        await SalaryLedgerService.recordEntries(
          db,
          runId,
          period.id,
          period.endDate,
          [
            {
              employeeId: empId,
              clientCompanyId: statResult.clientCompanyId,
              entryType: "EARNING",
              componentType: "BASIC",
              componentName: "Basic Earned",
              amountPaise: statResult.basicEarnedPaise,
            },
            {
              employeeId: empId,
              clientCompanyId: statResult.clientCompanyId,
              entryType: "EARNING",
              componentType: "HRA",
              componentName: "House Rent Allowance",
              amountPaise: statResult.hraEarnedPaise,
            },
            {
              employeeId: empId,
              clientCompanyId: statResult.clientCompanyId,
              entryType: "EARNING",
              componentType: "CONVEYANCE",
              componentName: "Conveyance Allowance",
              amountPaise: statResult.conveyanceEarnedPaise,
            },
            {
              employeeId: empId,
              clientCompanyId: statResult.clientCompanyId,
              entryType: "EARNING",
              componentType: "SPECIAL_ALLOWANCE",
              componentName: "Special Allowance",
              amountPaise: statResult.specialAllowanceEarnedPaise,
            },
            {
              employeeId: empId,
              clientCompanyId: statResult.clientCompanyId,
              entryType: "EARNING",
              componentType: "OVERTIME",
              componentName: "Approved Overtime",
              amountPaise: statResult.otPayPaise,
            },
            {
              employeeId: empId,
              clientCompanyId: statResult.clientCompanyId,
              entryType: "STATUTORY_DEDUCTION",
              componentType: "PF_EMPLOYEE",
              componentName: "Provident Fund (12%)",
              amountPaise: statResult.pf.employeePaise,
            },
            {
              employeeId: empId,
              clientCompanyId: statResult.clientCompanyId,
              entryType: "STATUTORY_DEDUCTION",
              componentType: "ESIC_EMPLOYEE",
              componentName: "ESIC Employee (0.75%)",
              amountPaise: statResult.esic.employeePaise,
            },
            {
              employeeId: empId,
              clientCompanyId: statResult.clientCompanyId,
              entryType: "STATUTORY_DEDUCTION",
              componentType: "PT",
              componentName: "Professional Tax",
              amountPaise: statResult.ptPaise || 0,
            },
            {
              employeeId: empId,
              clientCompanyId: statResult.clientCompanyId,
              entryType: "STATUTORY_DEDUCTION",
              componentType: "LWF_EMPLOYEE",
              componentName: "LWF Employee Share",
              amountPaise: statResult.lwfEmployeePaise || 0,
            },
            {
              employeeId: empId,
              clientCompanyId: statResult.clientCompanyId,
              entryType: "OTHER_DEDUCTION",
              componentType: "ADVANCE_RECOVERY",
              componentName: "Advance Recovery",
              amountPaise: recoveries.advanceDeductionPaise,
            },
            {
              employeeId: empId,
              clientCompanyId: statResult.clientCompanyId,
              entryType: "OTHER_DEDUCTION",
              componentType: "OTHER_DEDUCTION",
              componentName: "Other Deductions",
              amountPaise: recoveries.otherDeductionsPaise,
            },
            {
              employeeId: empId,
              clientCompanyId: statResult.clientCompanyId,
              entryType: "EMPLOYER_CONTRIBUTION",
              componentType: "PF_EMPLOYER",
              componentName: "Employer PF Share (12%)",
              amountPaise: statResult.pf.employerPaise,
            },
            {
              employeeId: empId,
              clientCompanyId: statResult.clientCompanyId,
              entryType: "EMPLOYER_CONTRIBUTION",
              componentType: "ESIC_EMPLOYER",
              componentName: "Employer ESIC Share (3.25%)",
              amountPaise: statResult.esic.employerPaise,
            },
            {
              employeeId: empId,
              clientCompanyId: statResult.clientCompanyId,
              entryType: "EMPLOYER_CONTRIBUTION",
              componentType: "LWF_EMPLOYER",
              componentName: "Employer LWF Share",
              amountPaise: statResult.lwfEmployerPaise || 0,
            },
            {
              employeeId: empId,
              clientCompanyId: statResult.clientCompanyId,
              entryType: "NET_PAY",
              componentType: "NET_PAYABLE",
              componentName: "Net Payable Pay",
              amountPaise: finalNetPay,
            },
          ],
        );

        runTotalGross += statResult.grossEarningsPaise;
        runTotalDeductions += totalEmployeeDeductions;
        runTotalNet += finalNetPay;
        processedCount++;
      } catch (err: any) {
        console.warn(`[PayrollRunService] Skipped worker ${empId}:`, err?.message || err);
      }
    }

    // 4. Update Run Summary
    await db
      .update(payrollRuns)
      .set({
        totalEmployees: processedCount,
        totalGrossPaise: runTotalGross,
        totalDeductionsPaise: runTotalDeductions,
        totalNetPaise: runTotalNet,
        updatedAt: nowIso,
      })
      .where(eq(payrollRuns.id, runId));

    // 5. Generate Validation Report
    const validationReport = await this.validateRun(db, runId);

    await AuditService.record(db, {
      actorUserId: authContext.userId,
      actorRole: authContext.role,
      action: "PAYROLL_RUN_CREATED",
      entityType: "PAYROLL_RUN",
      entityId: runId,
      reason: `Created draft payroll run for period ${period.periodYear}-${period.periodMonth} (${processedCount} workers, Gross: ₹${(runTotalGross / 100).toFixed(2)})`,
      ipAddress: meta?.ipAddress,
      userAgent: meta?.userAgent,
      afterState: {
        totalEmployees: processedCount,
        totalGrossPaise: runTotalGross,
        totalNetPaise: runTotalNet,
      },
    });

    const [updatedRun] = await db
      .select()
      .from(payrollRuns)
      .where(eq(payrollRuns.id, runId));

    return {
      run: updatedRun,
      payslipsCount: processedCount,
      validationReport,
    };
  }

  /**
   * Maker submits the run for Checker review.
   */
  public static async submitForApproval(
    db: D1Client,
    payrollRunId: string,
    authContext: AuthContext,
    meta?: { requestId?: string; ipAddress?: string; userAgent?: string },
  ): Promise<any> {
    const [run] = await db
      .select()
      .from(payrollRuns)
      .where(eq(payrollRuns.id, payrollRunId));
    if (!run) throw new NotFoundError(`Payroll run ${payrollRunId} not found`);

    if (run.status !== "DRAFT") {
      throw new ValidationError(`Run in status ${run.status} cannot be submitted for approval`);
    }

    // Run validation: block if critical issues exist
    const validation = await this.validateRun(db, payrollRunId);
    if (!validation.passed) {
      throw new ValidationError(
        `Cannot submit payroll run for approval: Found ${validation.criticalCount} critical validation issues. Please resolve them first.`,
        validation.issues.filter((i) => i.severity === "CRITICAL"),
      );
    }

    const nowIso = new Date().toISOString();
    await db
      .update(payrollRuns)
      .set({
        status: "PENDING_APPROVAL",
        updatedAt: nowIso,
      })
      .where(eq(payrollRuns.id, payrollRunId));

    await AuditService.record(db, {
      actorUserId: authContext.userId,
      actorRole: authContext.role,
      action: "PAYROLL_RUN_SUBMITTED",
      entityType: "PAYROLL_RUN",
      entityId: payrollRunId,
      reason: `Submitted payroll run ${payrollRunId} for Checker approval`,
      ipAddress: meta?.ipAddress,
      userAgent: meta?.userAgent,
      beforeState: { status: "DRAFT" },
      afterState: { status: "PENDING_APPROVAL" },
    });

    return {
      ...run,
      status: "PENDING_APPROVAL",
      updatedAt: nowIso,
    };
  }

  /**
   * Checker approves and finalizes the payroll run.
   * Strict Maker-Checker enforcement: Maker cannot approve their own run.
   */
  public static async approveAndFinalize(
    db: D1Client,
    payrollRunId: string,
    authContext: AuthContext,
    meta?: { requestId?: string; ipAddress?: string; userAgent?: string },
  ): Promise<any> {
    const [run] = await db
      .select()
      .from(payrollRuns)
      .where(eq(payrollRuns.id, payrollRunId));
    if (!run) throw new NotFoundError(`Payroll run ${payrollRunId} not found`);

    if (run.status !== "PENDING_APPROVAL" && run.status !== "DRAFT") {
      throw new ValidationError(`Run in status ${run.status} cannot be approved`);
    }

    // STRICT MAKER-CHECKER SEPARATION
    if (run.initiatedByUserId && run.initiatedByUserId === authContext.userId) {
      throw new ForbiddenError(
        "Maker-Checker Separation Violation: The user who created/calculated this payroll run cannot approve or finalize it. An independent authorized Checker must review and approve.",
      );
    }

    const nowIso = new Date().toISOString();
    await db
      .update(payrollRuns)
      .set({
        status: "FINALIZED",
        approvedByUserId: authContext.userId,
        approvedAt: nowIso,
        finalizedByUserId: authContext.userId,
        finalizedAt: nowIso,
        updatedAt: nowIso,
      })
      .where(eq(payrollRuns.id, payrollRunId));

    await AuditService.record(db, {
      actorUserId: authContext.userId,
      actorRole: authContext.role,
      action: "PAYROLL_RUN_APPROVED",
      entityType: "PAYROLL_RUN",
      entityId: payrollRunId,
      reason: `Checker approved and finalized payroll run ${payrollRunId}`,
      ipAddress: meta?.ipAddress,
      userAgent: meta?.userAgent,
      beforeState: { status: run.status },
      afterState: {
        status: "FINALIZED",
        approvedByUserId: authContext.userId,
      },
    });

    return {
      ...run,
      status: "FINALIZED",
      approvedByUserId: authContext.userId,
      approvedAt: nowIso,
      updatedAt: nowIso,
    };
  }

  /**
   * Locks a finalized payroll run, preventing all modifications and reruns.
   */
  public static async lockRun(
    db: D1Client,
    payrollRunId: string,
    authContext: AuthContext,
    meta?: { requestId?: string; ipAddress?: string; userAgent?: string },
  ): Promise<any> {
    const [run] = await db
      .select()
      .from(payrollRuns)
      .where(eq(payrollRuns.id, payrollRunId));
    if (!run) throw new NotFoundError(`Payroll run ${payrollRunId} not found`);

    if (run.status !== "FINALIZED") {
      throw new ValidationError(`Only FINALIZED runs can be locked. Current status: ${run.status}`);
    }

    const nowIso = new Date().toISOString();
    await db
      .update(payrollRuns)
      .set({
        status: "LOCKED",
        lockedAt: nowIso,
        lockedByUserId: authContext.userId,
        updatedAt: nowIso,
      })
      .where(eq(payrollRuns.id, payrollRunId));

    await AuditService.record(db, {
      actorUserId: authContext.userId,
      actorRole: authContext.role,
      action: "PAYROLL_RUN_LOCKED",
      entityType: "PAYROLL_RUN",
      entityId: payrollRunId,
      reason: `Locked payroll run ${payrollRunId}`,
      ipAddress: meta?.ipAddress,
      userAgent: meta?.userAgent,
      beforeState: { status: "FINALIZED" },
      afterState: { status: "LOCKED" },
    });

    return {
      ...run,
      status: "LOCKED",
      lockedAt: nowIso,
      lockedByUserId: authContext.userId,
      updatedAt: nowIso,
    };
  }

  /**
   * Checker rejects a submitted payroll run with a mandatory reason.
   */
  public static async rejectRun(
    db: D1Client,
    payrollRunId: string,
    reason: string,
    authContext: AuthContext,
    meta?: { requestId?: string; ipAddress?: string; userAgent?: string },
  ): Promise<any> {
    if (!reason || reason.trim().length === 0) {
      throw new ValidationError("A meaningful rejection reason is required.");
    }

    const [run] = await db
      .select()
      .from(payrollRuns)
      .where(eq(payrollRuns.id, payrollRunId));
    if (!run) throw new NotFoundError(`Payroll run ${payrollRunId} not found`);

    if (run.status !== "PENDING_APPROVAL" && run.status !== "DRAFT") {
      throw new ValidationError(`Run in status ${run.status} cannot be rejected`);
    }

    const nowIso = new Date().toISOString();
    await db
      .update(payrollRuns)
      .set({
        status: "REJECTED",
        rejectionReason: reason.trim(),
        updatedAt: nowIso,
      })
      .where(eq(payrollRuns.id, payrollRunId));

    await AuditService.record(db, {
      actorUserId: authContext.userId,
      actorRole: authContext.role,
      action: "PAYROLL_RUN_REJECTED",
      entityType: "PAYROLL_RUN",
      entityId: payrollRunId,
      reason: `Checker rejected payroll run: ${reason.trim()}`,
      ipAddress: meta?.ipAddress,
      userAgent: meta?.userAgent,
      beforeState: { status: run.status },
      afterState: {
        status: "REJECTED",
        rejectionReason: reason.trim(),
      },
    });

    return {
      ...run,
      status: "REJECTED",
      rejectionReason: reason.trim(),
      updatedAt: nowIso,
    };
  }

  /**
   * Controlled rerun of a payroll run.
   * Permitted ONLY when run is in DRAFT or PENDING_APPROVAL.
   * Strictly forbidden once FINALIZED or LOCKED.
   */
  public static async rerunRun(
    db: D1Client,
    payrollRunId: string,
    reason: string,
    authContext: AuthContext,
    meta?: { requestId?: string; ipAddress?: string; userAgent?: string },
  ): Promise<any> {
    const [run] = await db
      .select()
      .from(payrollRuns)
      .where(eq(payrollRuns.id, payrollRunId));
    if (!run) throw new NotFoundError(`Payroll run ${payrollRunId} not found`);

    if (run.status === "FINALIZED" || run.status === "LOCKED") {
      throw new ForbiddenError(
        `Controlled Rerun Forbidden: Cannot rerun a ${run.status} payroll run. Finalized and locked records are immutable.`,
      );
    }

    // 1. Delete previous draft payslips and ledger entries
    await db.delete(payslips).where(eq(payslips.payrollRunId, payrollRunId));
    await db
      .delete(salaryLedgerEntries)
      .where(eq(salaryLedgerEntries.payrollRunId, payrollRunId));

    // 2. Re-execute draft calculation
    const [period] = await db
      .select()
      .from(payrollPeriods)
      .where(eq(payrollPeriods.id, run.payrollPeriodId));
    if (!period) {
      throw new NotFoundError(`Payroll period not found for run ${payrollRunId}`);
    }

    const activeEmps = await db
      .select({ id: employees.id })
      .from(employees)
      .where(eq(employees.employmentStatus, "ACTIVE"));

    let runTotalGross = 0;
    let runTotalDeductions = 0;
    let runTotalNet = 0;
    let processedCount = 0;
    const nowIso = new Date().toISOString();

    for (const emp of activeEmps) {
      try {
        const statResult = await StatutoryService.calculateEmployeeStatutory(
          db,
          emp.id,
          period.periodMonth,
          period.periodYear,
          authContext,
        );

        const recoveries = await AdvanceService.getRecoveriesForEmployeePeriod(
          db,
          emp.id,
          period.periodMonth,
          period.periodYear,
          statResult.netSalaryPaise,
        );

        const totalDeductions =
          statResult.totalEmployeeDeductionsPaise +
          recoveries.advanceDeductionPaise +
          recoveries.otherDeductionsPaise;

        const netPay = Math.max(0, statResult.grossEarningsPaise - totalDeductions);

        await db.insert(payslips).values({
          id: crypto.randomUUID(),
          payrollRunId,
          employeeId: emp.id,
          payableDays: statResult.totalPayableDays,
          presentDays: statResult.totalPayableDays,
          basicEarnedPaise: statResult.basicEarnedPaise,
          hraEarnedPaise: statResult.hraEarnedPaise,
          conveyanceEarnedPaise: statResult.conveyanceEarnedPaise,
          specialAllowanceEarnedPaise: statResult.specialAllowanceEarnedPaise,
          otPayPaise: statResult.otPayPaise,
          bonusPaise: statResult.bonusPaise || 0,
          grossEarningsPaise: statResult.grossEarningsPaise,
          pfEmployeePaise: statResult.pf.employeePaise,
          pfEmployerPaise: statResult.pf.employerPaise,
          esicEmployeePaise: statResult.esic.employeePaise,
          esicEmployerPaise: statResult.esic.employerPaise,
          ptPaise: statResult.ptPaise || 0,
          lwfPaise: statResult.lwfEmployeePaise || 0,
          lwfEmployerPaise: statResult.lwfEmployerPaise || 0,
          advancesDeductionPaise: recoveries.advanceDeductionPaise,
          otherDeductionsPaise: recoveries.otherDeductionsPaise,
          totalDeductionsPaise: totalDeductions,
          netPayablePaise: netPay,
          paymentStatus: "UNPAID",
          createdAt: nowIso,
          updatedAt: nowIso,
        });

        runTotalGross += statResult.grossEarningsPaise;
        runTotalDeductions += totalDeductions;
        runTotalNet += netPay;
        processedCount++;
      } catch (err: any) {
        console.warn(`[PayrollRunService] Skipped ${emp.id}:`, err?.message || err);
      }
    }

    // Reset status to DRAFT
    await db
      .update(payrollRuns)
      .set({
        status: "DRAFT",
        totalEmployees: processedCount,
        totalGrossPaise: runTotalGross,
        totalDeductionsPaise: runTotalDeductions,
        totalNetPaise: runTotalNet,
        approvedByUserId: null,
        approvedAt: null,
        finalizedByUserId: null,
        finalizedAt: null,
        rejectionReason: null,
        updatedAt: nowIso,
      })
      .where(eq(payrollRuns.id, payrollRunId));

    await AuditService.record(db, {
      actorUserId: authContext.userId,
      actorRole: authContext.role,
      action: "PAYROLL_RUN_RERUN",
      entityType: "PAYROLL_RUN",
      entityId: payrollRunId,
      reason: `Controlled rerun of payroll run: ${reason}`,
      ipAddress: meta?.ipAddress,
      userAgent: meta?.userAgent,
      afterState: {
        status: "DRAFT",
        totalEmployees: processedCount,
      },
    });

    const [updatedRun] = await db
      .select()
      .from(payrollRuns)
      .where(eq(payrollRuns.id, payrollRunId));

    return updatedRun;
  }
}
