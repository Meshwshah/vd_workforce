import { eq, and, desc } from "drizzle-orm";
import {
  D1Client,
  payrollRuns,
  payrollPeriods,
  payslips,
  employees,
  deployments,
  clientCompanies,
} from "@vd/database";
import { AuthContext, SystemRole } from "@vd/shared";
import { NotFoundError, ForbiddenError } from "../types";

export interface PayrollHistoryFilters {
  periodYear?: number;
  periodMonth?: number;
  status?: string;
  page?: number;
  pageSize?: number;
}

export interface PayrollRegisterFilters {
  employeeSearch?: string;
  page?: number;
  pageSize?: number;
}

export class PayrollHistoryService {
  /**
   * Masks sensitive identifier strings (e.g., Bank Accounts, PAN, Aadhaar)
   */
  private static maskString(val: string | null | undefined, visibleTail = 4): string {
    if (!val) return "—";
    if (val.length <= visibleTail) return val;
    return "X".repeat(val.length - visibleTail) + val.slice(-visibleTail);
  }

  /**
   * Retrieves list of payroll runs with period info, totals, and approval metadata.
   */
  public static async getPayrollHistory(
    db: D1Client,
    filters: PayrollHistoryFilters,
    authContext: AuthContext,
  ) {
    const isOps =
      authContext.role === SystemRole.OPS ||
      authContext.role === "OPS_ADMIN" ||
      authContext.role === "SUPER_ADMIN" ||
      authContext.role === "PAYROLL_ADMIN" ||
      authContext.role === "COMPLIANCE_OFFICER";

    const isClient =
      authContext.role === SystemRole.CLIENT ||
      authContext.role === "CLIENT_ADMIN" ||
      authContext.role === "CLIENT_VIEWER";

    if (!isOps && !isClient) {
      throw new ForbiddenError("You are not authorized to view payroll history.");
    }

    const page = Math.max(1, filters.page ?? 1);
    const pageSize = Math.min(100, Math.max(1, filters.pageSize ?? 20));
    const offset = (page - 1) * pageSize;

    const baseQuery = db
      .select({
        runId: payrollRuns.id,
        runNumber: payrollRuns.runNumber,
        runType: payrollRuns.runType,
        status: payrollRuns.status,
        totalEmployees: payrollRuns.totalEmployees,
        totalGrossPaise: payrollRuns.totalGrossPaise,
        totalDeductionsPaise: payrollRuns.totalDeductionsPaise,
        totalNetPaise: payrollRuns.totalNetPaise,
        periodId: payrollPeriods.id,
        periodMonth: payrollPeriods.periodMonth,
        periodYear: payrollPeriods.periodYear,
        startDate: payrollPeriods.startDate,
        endDate: payrollPeriods.endDate,
        totalCalendarDays: payrollPeriods.totalCalendarDays,
        periodStatus: payrollPeriods.status,
        initiatedByUserId: payrollRuns.initiatedByUserId,
        approvedByUserId: payrollRuns.approvedByUserId,
        approvedAt: payrollRuns.approvedAt,
        finalizedAt: payrollRuns.finalizedAt,
        lockedAt: payrollRuns.lockedAt,
        rejectionReason: payrollRuns.rejectionReason,
        createdAt: payrollRuns.createdAt,
        updatedAt: payrollRuns.updatedAt,
      })
      .from(payrollRuns)
      .innerJoin(payrollPeriods, eq(payrollRuns.payrollPeriodId, payrollPeriods.id));

    const conditions = [];
    if (filters.periodYear) {
      conditions.push(eq(payrollPeriods.periodYear, filters.periodYear));
    }
    if (filters.periodMonth) {
      conditions.push(eq(payrollPeriods.periodMonth, filters.periodMonth));
    }
    if (filters.status) {
      conditions.push(eq(payrollRuns.status, filters.status));
    }

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

    const runs = await (whereClause
      ? baseQuery.where(whereClause).orderBy(desc(payrollRuns.createdAt)).limit(pageSize).offset(offset)
      : baseQuery.orderBy(desc(payrollRuns.createdAt)).limit(pageSize).offset(offset));

    return {
      runs,
      pagination: {
        page,
        pageSize,
        count: runs.length,
      },
    };
  }

  /**
   * Retrieves full employee-level payroll register for a specific payroll run.
   */
  public static async getPayrollRegister(
    db: D1Client,
    payrollRunId: string,
    filters: PayrollRegisterFilters,
    authContext: AuthContext,
  ) {
    const isOps =
      authContext.role === SystemRole.OPS ||
      authContext.role === "OPS_ADMIN" ||
      authContext.role === "SUPER_ADMIN" ||
      authContext.role === "PAYROLL_ADMIN" ||
      authContext.role === "COMPLIANCE_OFFICER";

    const isClient =
      authContext.role === SystemRole.CLIENT ||
      authContext.role === "CLIENT_ADMIN" ||
      authContext.role === "CLIENT_VIEWER";

    if (!isOps && !isClient) {
      throw new ForbiddenError("You are not authorized to access the payroll register.");
    }

    const [run] = await db
      .select({
        id: payrollRuns.id,
        status: payrollRuns.status,
        runNumber: payrollRuns.runNumber,
        runType: payrollRuns.runType,
        totalEmployees: payrollRuns.totalEmployees,
        totalGrossPaise: payrollRuns.totalGrossPaise,
        totalDeductionsPaise: payrollRuns.totalDeductionsPaise,
        totalNetPaise: payrollRuns.totalNetPaise,
        initiatedByUserId: payrollRuns.initiatedByUserId,
        approvedByUserId: payrollRuns.approvedByUserId,
        approvedAt: payrollRuns.approvedAt,
        finalizedAt: payrollRuns.finalizedAt,
        lockedAt: payrollRuns.lockedAt,
        periodMonth: payrollPeriods.periodMonth,
        periodYear: payrollPeriods.periodYear,
        startDate: payrollPeriods.startDate,
        endDate: payrollPeriods.endDate,
      })
      .from(payrollRuns)
      .innerJoin(payrollPeriods, eq(payrollRuns.payrollPeriodId, payrollPeriods.id))
      .where(eq(payrollRuns.id, payrollRunId));

    if (!run) {
      throw new NotFoundError(`Payroll run ${payrollRunId} not found`);
    }

    const page = Math.max(1, filters.page ?? 1);
    const pageSize = Math.min(100, Math.max(1, filters.pageSize ?? 50));
    const offset = (page - 1) * pageSize;

    const records = await db
      .select({
        payslipId: payslips.id,
        payrollRunId: payslips.payrollRunId,
        employeeId: payslips.employeeId,
        payableDays: payslips.payableDays,
        presentDays: payslips.presentDays,
        basicEarnedPaise: payslips.basicEarnedPaise,
        hraEarnedPaise: payslips.hraEarnedPaise,
        conveyanceEarnedPaise: payslips.conveyanceEarnedPaise,
        specialAllowanceEarnedPaise: payslips.specialAllowanceEarnedPaise,
        otPayPaise: payslips.otPayPaise,
        bonusPaise: payslips.bonusPaise,
        grossEarningsPaise: payslips.grossEarningsPaise,
        pfEmployeePaise: payslips.pfEmployeePaise,
        pfEmployerPaise: payslips.pfEmployerPaise,
        esicEmployeePaise: payslips.esicEmployeePaise,
        esicEmployerPaise: payslips.esicEmployerPaise,
        ptPaise: payslips.ptPaise,
        lwfPaise: payslips.lwfPaise,
        lwfEmployerPaise: payslips.lwfEmployerPaise,
        advancesDeductionPaise: payslips.advancesDeductionPaise,
        otherDeductionsPaise: payslips.otherDeductionsPaise,
        totalDeductionsPaise: payslips.totalDeductionsPaise,
        netPayablePaise: payslips.netPayablePaise,
        paymentStatus: payslips.paymentStatus,
        employeeCode: employees.employeeCode,
        fullName: employees.fullName,
        trade: employees.trade,
        bankAccount: employees.bankAccountNumber,
        ifsc: employees.bankIfscCode,
        pan: employees.panReference,
        uan: employees.uanReference,
      })
      .from(payslips)
      .innerJoin(employees, eq(payslips.employeeId, employees.id))
      .where(eq(payslips.payrollRunId, payrollRunId))
      .limit(pageSize)
      .offset(offset);

    let filteredRecords = records;
    if (isClient && authContext.clientCompanyId) {
      const clientDeployments = await db
        .select({ employeeId: deployments.employeeId })
        .from(deployments)
        .where(eq(deployments.clientCompanyId, authContext.clientCompanyId));
      const deployedSet = new Set(clientDeployments.map((d) => d.employeeId));
      filteredRecords = records.filter((r) => deployedSet.has(r.employeeId));
    }

    const entries = filteredRecords.map((r) => {
      const totalEmployerCostPaise =
        (r.pfEmployerPaise ?? 0) +
        (r.esicEmployerPaise ?? 0) +
        (r.lwfEmployerPaise ?? 0);

      return {
        payslipId: r.payslipId,
        employeeId: r.employeeId,
        employeeCode: r.employeeCode,
        fullName: r.fullName,
        trade: r.trade,
        bankAccountNumber: isOps ? r.bankAccount : this.maskString(r.bankAccount),
        bankIfscCode: r.ifsc,
        pan: isOps ? r.pan : this.maskString(r.pan),
        uan: isOps ? r.uan : this.maskString(r.uan),
        payableDays: r.payableDays,
        presentDays: r.presentDays,
        basicEarnedPaise: r.basicEarnedPaise,
        hraEarnedPaise: r.hraEarnedPaise,
        conveyanceEarnedPaise: r.conveyanceEarnedPaise,
        specialAllowanceEarnedPaise: r.specialAllowanceEarnedPaise,
        otPayPaise: r.otPayPaise,
        bonusPaise: r.bonusPaise ?? 0,
        grossEarningsPaise: r.grossEarningsPaise,
        pfEmployeePaise: r.pfEmployeePaise,
        esicEmployeePaise: r.esicEmployeePaise,
        ptPaise: r.ptPaise,
        lwfEmployeePaise: r.lwfPaise,
        advancesDeductionPaise: r.advancesDeductionPaise,
        otherDeductionsPaise: r.otherDeductionsPaise,
        totalDeductionsPaise: r.totalDeductionsPaise,
        netPayablePaise: r.netPayablePaise,
        paymentStatus: r.paymentStatus,
        pfEmployerPaise: r.pfEmployerPaise,
        esicEmployerPaise: r.esicEmployerPaise,
        lwfEmployerPaise: r.lwfEmployerPaise,
        totalEmployerCostPaise,
        totalCtcPaise: r.grossEarningsPaise + totalEmployerCostPaise,
      };
    });

    return {
      run: {
        id: run.id,
        status: run.status,
        periodMonth: run.periodMonth,
        periodYear: run.periodYear,
        startDate: run.startDate,
        endDate: run.endDate,
        totalEmployees: run.totalEmployees,
        totalGrossPaise: run.totalGrossPaise,
        totalDeductionsPaise: run.totalDeductionsPaise,
        totalNetPaise: run.totalNetPaise,
        initiatedByUserId: run.initiatedByUserId,
        approvedByUserId: run.approvedByUserId,
        approvedAt: run.approvedAt,
        finalizedAt: run.finalizedAt,
        lockedAt: run.lockedAt,
      },
      entries,
      pagination: {
        page,
        pageSize,
        count: entries.length,
      },
    };
  }

  /**
   * Aggregates billing cost summary for a client in a given payroll run.
   */
  public static async getClientPayrollSummary(
    db: D1Client,
    payrollRunId: string,
    clientCompanyId: string,
    authContext: AuthContext,
  ) {
    const isOps =
      authContext.role === SystemRole.OPS ||
      authContext.role === "OPS_ADMIN" ||
      authContext.role === "SUPER_ADMIN" ||
      authContext.role === "PAYROLL_ADMIN";

    const isClient =
      authContext.role === SystemRole.CLIENT ||
      authContext.role === "CLIENT_ADMIN" ||
      authContext.role === "CLIENT_VIEWER";

    if (isClient && authContext.clientCompanyId !== clientCompanyId) {
      throw new ForbiddenError("Tenant Isolation: You cannot access payroll data of another client company.");
    }

    if (!isOps && !isClient) {
      throw new ForbiddenError("Unauthorized to view client payroll summary.");
    }

    const [client] = await db
      .select()
      .from(clientCompanies)
      .where(eq(clientCompanies.id, clientCompanyId));
    if (!client) {
      throw new NotFoundError(`Client company ${clientCompanyId} not found`);
    }

    const clientDeployments = await db
      .select({
        employeeId: deployments.employeeId,
        billingRatePaise: deployments.billingRatePaise,
      })
      .from(deployments)
      .where(
        and(
          eq(deployments.clientCompanyId, clientCompanyId),
          eq(deployments.status, "ACTIVE"),
        ),
      );

    const clientEmpIds = new Set(clientDeployments.map((d) => d.employeeId));

    const runPayslips = await db
      .select()
      .from(payslips)
      .where(eq(payslips.payrollRunId, payrollRunId));

    const matchedPayslips = runPayslips.filter((p) => clientEmpIds.has(p.employeeId));

    let totalGrossPaise = 0;
    let totalNetPayablePaise = 0;
    let totalPfEmployerPaise = 0;
    let totalEsicEmployerPaise = 0;
    let totalLwfEmployerPaise = 0;

    for (const p of matchedPayslips) {
      totalGrossPaise += p.grossEarningsPaise;
      totalNetPayablePaise += p.netPayablePaise;
      totalPfEmployerPaise += p.pfEmployerPaise ?? 0;
      totalEsicEmployerPaise += p.esicEmployerPaise ?? 0;
      totalLwfEmployerPaise += p.lwfEmployerPaise ?? 0;
    }

    const totalEmployerStatutoryPaise =
      totalPfEmployerPaise + totalEsicEmployerPaise + totalLwfEmployerPaise;

    const totalDirectEmploymentCostPaise =
      totalGrossPaise + totalEmployerStatutoryPaise;

    const adminMarginPercent = 8.5;
    const adminMarginPaise = Math.round((totalDirectEmploymentCostPaise * adminMarginPercent) / 100);

    const subtotalBeforeGstPaise = totalDirectEmploymentCostPaise + adminMarginPaise;
    const gstPercent = 18.0;
    const gstPaise = Math.round((subtotalBeforeGstPaise * gstPercent) / 100);
    const estimatedTotalInvoicePaise = subtotalBeforeGstPaise + gstPaise;

    return {
      clientCompanyId,
      companyName: client.companyName,
      tradeName: client.tradeName,
      payrollRunId,
      headcount: matchedPayslips.length,
      totalGrossPaise,
      totalNetPayablePaise,
      statutoryLiabilities: {
        totalPfEmployerPaise,
        totalEsicEmployerPaise,
        totalLwfEmployerPaise,
        totalEmployerStatutoryPaise,
      },
      totalDirectEmploymentCostPaise,
      billingEstimation: {
        adminMarginPercent,
        adminMarginPaise,
        subtotalBeforeGstPaise,
        gstPercent,
        gstPaise,
        estimatedTotalInvoicePaise,
      },
    };
  }

  /**
   * Retrieves historical worker-wise payroll records and Year-To-Date (YTD) aggregates.
   */
  public static async getWorkerPayrollSummary(
    db: D1Client,
    employeeId: string,
    periodYear: number,
    authContext: AuthContext,
  ) {
    const isOps =
      authContext.role === SystemRole.OPS ||
      authContext.role === "SUPER_ADMIN" ||
      authContext.role === "PAYROLL_ADMIN";

    const isWorker =
      authContext.role === SystemRole.EMPLOYEE ||
      authContext.role === "WORKER";

    if (!isOps && !isWorker) {
      throw new ForbiddenError("Unauthorized to view worker payroll summary.");
    }

    if (isWorker && authContext.employeeId && authContext.employeeId !== employeeId) {
      throw new ForbiddenError("Access Denied: You cannot view payroll records of another employee.");
    }

    const [emp] = await db
      .select()
      .from(employees)
      .where(eq(employees.id, employeeId));
    if (!emp) {
      throw new NotFoundError(`Employee with ID ${employeeId} not found`);
    }

    const empPayslips = await db
      .select({
        id: payslips.id,
        payrollRunId: payslips.payrollRunId,
        grossEarningsPaise: payslips.grossEarningsPaise,
        netPayablePaise: payslips.netPayablePaise,
        pfEmployeePaise: payslips.pfEmployeePaise,
        esicEmployeePaise: payslips.esicEmployeePaise,
        ptPaise: payslips.ptPaise,
        bonusPaise: payslips.bonusPaise,
        totalDeductionsPaise: payslips.totalDeductionsPaise,
        payableDays: payslips.payableDays,
        paymentStatus: payslips.paymentStatus,
        runStatus: payrollRuns.status,
        periodMonth: payrollPeriods.periodMonth,
        periodYear: payrollPeriods.periodYear,
        startDate: payrollPeriods.startDate,
        endDate: payrollPeriods.endDate,
      })
      .from(payslips)
      .innerJoin(payrollRuns, eq(payslips.payrollRunId, payrollRuns.id))
      .innerJoin(payrollPeriods, eq(payrollRuns.payrollPeriodId, payrollPeriods.id))
      .where(
        and(
          eq(payslips.employeeId, employeeId),
          eq(payrollPeriods.periodYear, periodYear),
        ),
      );

    let ytdGrossPaise = 0;
    let ytdNetPaise = 0;
    let ytdPfEmployeePaise = 0;
    let ytdEsicEmployeePaise = 0;
    let ytdPtPaise = 0;
    let ytdBonusPaise = 0;
    let ytdTotalDeductionsPaise = 0;

    const monthlyBreakdown = empPayslips.map((item) => {
      ytdGrossPaise += item.grossEarningsPaise;
      ytdNetPaise += item.netPayablePaise;
      ytdPfEmployeePaise += item.pfEmployeePaise ?? 0;
      ytdEsicEmployeePaise += item.esicEmployeePaise ?? 0;
      ytdPtPaise += item.ptPaise ?? 0;
      ytdBonusPaise += item.bonusPaise ?? 0;
      ytdTotalDeductionsPaise += item.totalDeductionsPaise;

      return {
        payslipId: item.id,
        runId: item.payrollRunId,
        runStatus: item.runStatus,
        periodMonth: item.periodMonth,
        periodYear: item.periodYear,
        payableDays: item.payableDays,
        grossEarningsPaise: item.grossEarningsPaise,
        totalDeductionsPaise: item.totalDeductionsPaise,
        netPayablePaise: item.netPayablePaise,
        paymentStatus: item.paymentStatus,
      };
    });

    return {
      employeeId,
      employeeCode: emp.employeeCode,
      fullName: emp.fullName,
      trade: emp.trade,
      periodYear,
      totalMonthsPaid: empPayslips.length,
      ytdAggregates: {
        ytdGrossPaise,
        ytdTotalDeductionsPaise,
        ytdNetPaise,
        ytdPfEmployeePaise,
        ytdEsicEmployeePaise,
        ytdPtPaise,
        ytdBonusPaise,
      },
      monthlyBreakdown,
    };
  }
}
