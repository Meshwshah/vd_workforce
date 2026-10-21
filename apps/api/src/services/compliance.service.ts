import { eq, and, desc, sql } from "drizzle-orm";
import {
  D1Client,
  complianceTasks,
  labourLicences,
  payrollRuns,
  payslips,
  employees,
  payrollPeriods,
  clientCompanies,
} from "@vd/database";
import {
  AuthContext,
  SystemRole,
  LabourLicenceRecord,
  LabourLicenceType,
  LabourLicenceStatus,
  ComplianceTaskRecord,
  ComplianceTaskType,
  ComplianceTaskStatus,
  LabourLicenceCreateInput,
  LabourLicenceCreateSchema,
  ComplianceTaskUpdateInput,
  ComplianceTaskUpdateSchema,
} from "@vd/shared";
import { ValidationError, NotFoundError, ForbiddenError } from "../types";
import { AuditService } from "./audit.service";

export class ComplianceService {
  /**
   * Helper to calculate difference in days between two YYYY-MM-DD dates.
   */
  public static daysDifference(targetDateStr: string, fromDateStr?: string): number {
    const fromDate = fromDateStr ? new Date(fromDateStr) : new Date();
    const targetDate = new Date(targetDateStr);
    const diffMs = targetDate.getTime() - fromDate.getTime();
    return Math.ceil(diffMs / (1000 * 60 * 60 * 24));
  }

  /**
   * Calculates dynamic labour licence status based on dates.
   */
  public static calculateLicenceStatus(validTo: string, renewalDueDate: string): LabourLicenceStatus {
    const todayStr = new Date().toISOString().slice(0, 10);
    if (todayStr > validTo) {
      return "EXPIRED";
    }
    const daysToRenewal = this.daysDifference(renewalDueDate, todayStr);
    const daysToExpiry = this.daysDifference(validTo, todayStr);
    if (daysToRenewal <= 30 || daysToExpiry <= 30) {
      return "EXPIRING_SOON";
    }
    return "ACTIVE";
  }

  /**
   * Registers a new Labour Licence (CLRA, Factory Act, Shop & Establishment).
   */
  public static async createLabourLicence(
    db: D1Client,
    rawInput: unknown,
    authContext: AuthContext,
    meta?: { requestId?: string; ipAddress?: string; userAgent?: string },
  ): Promise<LabourLicenceRecord> {
    const isOps =
      authContext.role === SystemRole.OPS ||
      authContext.role === "SUPER_ADMIN" ||
      authContext.role === "PAYROLL_ADMIN" ||
      authContext.role === "COMPLIANCE_OFFICER";

    if (!isOps) {
      throw new ForbiddenError("Only Ops and Compliance Officers can register Labour Licences.");
    }

    const parseResult = LabourLicenceCreateSchema.safeParse(rawInput);
    if (!parseResult.success) {
      throw new ValidationError(
        "Invalid Labour Licence input: " +
          parseResult.error.errors.map((e) => `${e.path.join(".")}: ${e.message}`).join(", "),
        parseResult.error.flatten(),
      );
    }
    const input: LabourLicenceCreateInput = parseResult.data;

    // Check duplicate licence number
    const [existing] = await db
      .select({ id: labourLicences.id })
      .from(labourLicences)
      .where(eq(labourLicences.licenceNumber, input.licenceNumber));
    if (existing) {
      throw new ValidationError(`Labour Licence Number ${input.licenceNumber} already exists in registry.`);
    }

    const licenceId = crypto.randomUUID();
    const nowIso = new Date().toISOString();
    const calculatedStatus = this.calculateLicenceStatus(input.validTo, input.renewalDueDate);

    await db.insert(labourLicences).values({
      id: licenceId,
      licenceNumber: input.licenceNumber,
      licenceType: input.licenceType,
      issuingAuthority: input.issuingAuthority,
      clientCompanyId: input.clientCompanyId || null,
      siteId: input.siteId || null,
      maxWorkersPermitted: input.maxWorkersPermitted,
      validFrom: input.validFrom,
      validTo: input.validTo,
      renewalDueDate: input.renewalDueDate,
      status: calculatedStatus,
      documentId: input.documentId || null,
      notes: input.notes || null,
      createdAt: nowIso,
      updatedAt: nowIso,
    });

    await AuditService.record(db, {
      actorUserId: authContext.userId,
      actorRole: authContext.role,
      action: "LABOUR_LICENCE_REGISTERED",
      entityType: "LABOUR_LICENCE",
      entityId: licenceId,
      reason: `Registered licence ${input.licenceNumber} (${input.licenceType}) permitting ${input.maxWorkersPermitted} workers`,
      ipAddress: meta?.ipAddress,
      userAgent: meta?.userAgent,
      afterState: {
        licenceNumber: input.licenceNumber,
        licenceType: input.licenceType,
        maxWorkersPermitted: input.maxWorkersPermitted,
        status: calculatedStatus,
      },
    });

    return {
      id: licenceId,
      licenceNumber: input.licenceNumber,
      licenceType: input.licenceType as LabourLicenceType,
      issuingAuthority: input.issuingAuthority,
      clientCompanyId: input.clientCompanyId,
      siteId: input.siteId,
      maxWorkersPermitted: input.maxWorkersPermitted,
      validFrom: input.validFrom,
      validTo: input.validTo,
      renewalDueDate: input.renewalDueDate,
      status: calculatedStatus,
      documentId: input.documentId,
      notes: input.notes,
      daysUntilExpiry: this.daysDifference(input.validTo),
      createdAt: nowIso,
      updatedAt: nowIso,
    };
  }

  /**
   * Retrieves Labour Licences registry with dynamic status and expiry countdown.
   */
  public static async getLabourLicences(
    db: D1Client,
    filters: { clientCompanyId?: string; status?: string; licenceType?: string },
    authContext: AuthContext,
  ): Promise<LabourLicenceRecord[]> {
    const isOps =
      authContext.role === SystemRole.OPS ||
      authContext.role === "SUPER_ADMIN" ||
      authContext.role === "PAYROLL_ADMIN" ||
      authContext.role === "COMPLIANCE_OFFICER";

    const isClient =
      authContext.role === SystemRole.CLIENT ||
      authContext.role === "CLIENT_ADMIN" ||
      authContext.role === "CLIENT_VIEWER";

    if (!isOps && !isClient) {
      throw new ForbiddenError("Unauthorized to view Labour Licences.");
    }

    let scopedClientId: string | null | undefined = filters.clientCompanyId;
    if (isClient) {
      scopedClientId = authContext.clientCompanyId;
    }

    const query = db
      .select({
        id: labourLicences.id,
        licenceNumber: labourLicences.licenceNumber,
        licenceType: labourLicences.licenceType,
        issuingAuthority: labourLicences.issuingAuthority,
        clientCompanyId: labourLicences.clientCompanyId,
        clientCompanyName: clientCompanies.companyName,
        siteId: labourLicences.siteId,
        maxWorkersPermitted: labourLicences.maxWorkersPermitted,
        validFrom: labourLicences.validFrom,
        validTo: labourLicences.validTo,
        renewalDueDate: labourLicences.renewalDueDate,
        status: labourLicences.status,
        documentId: labourLicences.documentId,
        notes: labourLicences.notes,
        createdAt: labourLicences.createdAt,
        updatedAt: labourLicences.updatedAt,
      })
      .from(labourLicences)
      .leftJoin(clientCompanies, eq(labourLicences.clientCompanyId, clientCompanies.id));

    const conditions = [];
    if (scopedClientId) {
      conditions.push(eq(labourLicences.clientCompanyId, scopedClientId));
    }
    if (filters.licenceType) {
      conditions.push(eq(labourLicences.licenceType, filters.licenceType));
    }

    const rows = conditions.length > 0 ? await query.where(and(...conditions)) : await query;

    return rows.map((r) => {
      const dynamicStatus =
        r.status === "RENEWAL_SUBMITTED"
          ? "RENEWAL_SUBMITTED"
          : this.calculateLicenceStatus(r.validTo, r.renewalDueDate);

      return {
        id: r.id,
        licenceNumber: r.licenceNumber,
        licenceType: r.licenceType as LabourLicenceType,
        issuingAuthority: r.issuingAuthority,
        clientCompanyId: r.clientCompanyId,
        clientCompanyName: r.clientCompanyName,
        siteId: r.siteId,
        maxWorkersPermitted: r.maxWorkersPermitted,
        validFrom: r.validFrom,
        validTo: r.validTo,
        renewalDueDate: r.renewalDueDate,
        status: dynamicStatus,
        documentId: r.documentId,
        notes: r.notes,
        daysUntilExpiry: this.daysDifference(r.validTo),
        createdAt: r.createdAt,
        updatedAt: r.updatedAt,
      };
    });
  }

  /**
   * Generates EPFO Electronic Challan cum Return (ECR) text file content.
   * Format: Standard EPFO delimited layout using '#~#' as field separator.
   * Field values strictly integer rupees for government submission.
   */
  public static async generateEpfEcr(
    db: D1Client,
    payrollRunId: string,
    _authContext: AuthContext,
  ): Promise<{
    fileContent: string;
    totalMembers: number;
    totalGrossRupees: number;
    totalEpfWagesRupees: number;
    totalEpsWagesRupees: number;
    totalEdliWagesRupees: number;
    totalEeShareRupees: number;
    totalEpsShareRupees: number;
    totalErShareRupees: number;
  }> {
    const [run] = await db
      .select({
        id: payrollRuns.id,
        status: payrollRuns.status,
        totalCalendarDays: payrollPeriods.totalCalendarDays,
        periodMonth: payrollPeriods.periodMonth,
        periodYear: payrollPeriods.periodYear,
      })
      .from(payrollRuns)
      .innerJoin(payrollPeriods, eq(payrollRuns.payrollPeriodId, payrollPeriods.id))
      .where(eq(payrollRuns.id, payrollRunId));

    if (!run) throw new NotFoundError(`Payroll run ${payrollRunId} not found`);

    if (run.status !== "FINALIZED" && run.status !== "LOCKED") {
      throw new ValidationError(`ECR can only be generated for FINALIZED or LOCKED payroll runs. Current: ${run.status}`);
    }

    const records = await db
      .select({
        uan: employees.uanReference,
        fullName: employees.fullName,
        payableDays: payslips.payableDays,
        grossEarningsPaise: payslips.grossEarningsPaise,
        basicEarnedPaise: payslips.basicEarnedPaise,
        pfEmployeePaise: payslips.pfEmployeePaise,
        pfEmployerPaise: payslips.pfEmployerPaise,
      })
      .from(payslips)
      .innerJoin(employees, eq(payslips.employeeId, employees.id))
      .where(and(eq(payslips.payrollRunId, payrollRunId), sql`${payslips.pfEmployeePaise} > 0`));

    const totalDays = run.totalCalendarDays || 30;
    const lines: string[] = [];

    let totalGrossRupees = 0;
    let totalEpfWagesRupees = 0;
    let totalEpsWagesRupees = 0;
    let totalEdliWagesRupees = 0;
    let totalEeShareRupees = 0;
    let totalEpsShareRupees = 0;
    let totalErShareRupees = 0;

    for (const rec of records) {
      const uan = rec.uan ? rec.uan.trim() : "100000000000";
      // Sanitized name uppercase alphanumeric
      const cleanName = rec.fullName.replace(/[^A-Za-z\s]/g, "").toUpperCase().trim();
      const gross = Math.round(rec.grossEarningsPaise / 100);
      const basic = Math.round(rec.basicEarnedPaise / 100);

      // EPF wage ceiling is ₹15,000 statutory limit
      const epfWage = Math.min(15000, basic);
      const epsWage = epfWage;
      const edliWage = epfWage;

      const eeShare = Math.round((rec.pfEmployeePaise ?? 0) / 100);
      // EPS is 8.33% of EPS wage (capped at ₹1,250)
      const epsShare = Math.min(1250, Math.round((epsWage * 8.33) / 100));
      // ER EPF share is the remainder: Total ER (12%) - EPS (8.33%) = 3.67%
      const erShare = eeShare - epsShare;

      // Non-Contributing Period (NCP) days
      const ncpDays = Math.max(0, totalDays - rec.payableDays);
      const refundAdvances = 0;

      totalGrossRupees += gross;
      totalEpfWagesRupees += epfWage;
      totalEpsWagesRupees += epsWage;
      totalEdliWagesRupees += edliWage;
      totalEeShareRupees += eeShare;
      totalEpsShareRupees += epsShare;
      totalErShareRupees += erShare;

      // Official EPFO Delimited Format: #~#
      lines.push(
        `${uan}#~#${cleanName}#~#${gross}#~#${epfWage}#~#${epsWage}#~#${edliWage}#~#${eeShare}#~#${epsShare}#~#${erShare}#~#${ncpDays}#~#${refundAdvances}`,
      );
    }

    const fileContent = lines.join("\r\n");

    return {
      fileContent,
      totalMembers: records.length,
      totalGrossRupees,
      totalEpfWagesRupees,
      totalEpsWagesRupees,
      totalEdliWagesRupees,
      totalEeShareRupees,
      totalEpsShareRupees,
      totalErShareRupees,
    };
  }

  /**
   * Generates ESIC Monthly Contribution Return file/data.
   */
  public static async generateEsicMonthlyReturn(
    db: D1Client,
    payrollRunId: string,
    _authContext: AuthContext,
  ): Promise<{
    csvContent: string;
    totalWorkers: number;
    totalMonthlyWagesRupees: number;
    totalEmployeeShareRupees: number;
    totalEmployerShareRupees: number;
  }> {
    const [run] = await db
      .select({
        id: payrollRuns.id,
        status: payrollRuns.status,
      })
      .from(payrollRuns)
      .where(eq(payrollRuns.id, payrollRunId));

    if (!run) throw new NotFoundError(`Payroll run ${payrollRunId} not found`);

    const records = await db
      .select({
        ipNumber: employees.esicReference,
        fullName: employees.fullName,
        payableDays: payslips.payableDays,
        grossEarningsPaise: payslips.grossEarningsPaise,
        esicEmployeePaise: payslips.esicEmployeePaise,
        esicEmployerPaise: payslips.esicEmployerPaise,
      })
      .from(payslips)
      .innerJoin(employees, eq(payslips.employeeId, employees.id))
      .where(and(eq(payslips.payrollRunId, payrollRunId), sql`${payslips.esicEmployerPaise} > 0`));

    const csvLines = ["IP_NUMBER,IP_NAME,NO_OF_DAYS_WORKED,TOTAL_MONTHLY_WAGES,REASON_CODE"];

    let totalMonthlyWagesRupees = 0;
    let totalEmployeeShareRupees = 0;
    let totalEmployerShareRupees = 0;

    for (const rec of records) {
      const ip = rec.ipNumber || "0000000000";
      const cleanName = rec.fullName.replace(/,/g, " ").toUpperCase().trim();
      const wages = Math.round(rec.grossEarningsPaise / 100);
      const reasonCode = rec.payableDays === 0 ? "1" : "0";

      totalMonthlyWagesRupees += wages;
      totalEmployeeShareRupees += Math.round((rec.esicEmployeePaise ?? 0) / 100);
      totalEmployerShareRupees += Math.round((rec.esicEmployerPaise ?? 0) / 100);

      csvLines.push(`${ip},"${cleanName}",${rec.payableDays},${wages},${reasonCode}`);
    }

    return {
      csvContent: csvLines.join("\n"),
      totalWorkers: records.length,
      totalMonthlyWagesRupees,
      totalEmployeeShareRupees,
      totalEmployerShareRupees,
    };
  }

  /**
   * Generates Bonus Register under Payment of Bonus Act, 1965 (Form C).
   */
  public static async generateBonusFormC(
    db: D1Client,
    periodYear: number,
    _authContext: AuthContext,
  ): Promise<{
    formRows: Array<{
      serialNumber: number;
      employeeCode: string;
      fullName: string;
      trade: string;
      hasCompleted30Days: boolean;
      totalYearlyWagesRupees: number;
      bonusRatePercent: number;
      bonusPayableRupees: number;
      deductionsRupees: number;
      netBonusPayableRupees: number;
    }>;
    totalEligibleWorkers: number;
    totalBonusPayableRupees: number;
  }> {
    const records = await db
      .select({
        employeeId: employees.id,
        employeeCode: employees.employeeCode,
        fullName: employees.fullName,
        trade: employees.trade,
        payableDays: payslips.payableDays,
        grossEarningsPaise: payslips.grossEarningsPaise,
        basicEarnedPaise: payslips.basicEarnedPaise,
        bonusPaise: payslips.bonusPaise,
      })
      .from(payslips)
      .innerJoin(employees, eq(payslips.employeeId, employees.id))
      .innerJoin(payrollRuns, eq(payslips.payrollRunId, payrollRuns.id))
      .innerJoin(payrollPeriods, eq(payrollRuns.payrollPeriodId, payrollPeriods.id))
      .where(eq(payrollPeriods.periodYear, periodYear));

    // Aggregate by employee
    const workerMap = new Map<string, {
      code: string;
      name: string;
      trade: string;
      totalDays: number;
      totalBasicPaise: number;
      totalBonusPaise: number;
    }>();

    for (const r of records) {
      const existing = workerMap.get(r.employeeId) || {
        code: r.employeeCode,
        name: r.fullName,
        trade: r.trade,
        totalDays: 0,
        totalBasicPaise: 0,
        totalBonusPaise: 0,
      };
      existing.totalDays += r.payableDays;
      existing.totalBasicPaise += r.basicEarnedPaise;
      existing.totalBonusPaise += r.bonusPaise || 0;
      workerMap.set(r.employeeId, existing);
    }

    let serialNumber = 1;
    let totalEligibleWorkers = 0;
    let totalBonusPayableRupees = 0;
    const formRows = [];

    for (const [, w] of workerMap.entries()) {
      const hasCompleted30Days = w.totalDays >= 30;
      const totalYearlyWagesRupees = Math.round(w.totalBasicPaise / 100);
      const bonusPayableRupees = Math.round(w.totalBonusPaise / 100);

      if (hasCompleted30Days) {
        totalEligibleWorkers++;
        totalBonusPayableRupees += bonusPayableRupees;
      }

      formRows.push({
        serialNumber: serialNumber++,
        employeeCode: w.code,
        fullName: w.name,
        trade: w.trade,
        hasCompleted30Days,
        totalYearlyWagesRupees,
        bonusRatePercent: 8.33,
        bonusPayableRupees,
        deductionsRupees: 0,
        netBonusPayableRupees: bonusPayableRupees,
      });
    }

    return {
      formRows,
      totalEligibleWorkers,
      totalBonusPayableRupees,
    };
  }

  /**
   * Creates or updates standard compliance tasks linked to a finalized payroll run.
   * Prevents duplicates by upserting based on (complianceType, periodMonth, periodYear).
   */
  public static async createOrSyncComplianceTasks(
    db: D1Client,
    payrollRunId: string,
    _authContext: AuthContext,
  ): Promise<ComplianceTaskRecord[]> {
    const [run] = await db
      .select({
        id: payrollRuns.id,
        payrollPeriodId: payrollRuns.payrollPeriodId,
        periodMonth: payrollPeriods.periodMonth,
        periodYear: payrollPeriods.periodYear,
        totalEmployees: payrollRuns.totalEmployees,
        totalGrossPaise: payrollRuns.totalGrossPaise,
      })
      .from(payrollRuns)
      .innerJoin(payrollPeriods, eq(payrollRuns.payrollPeriodId, payrollPeriods.id))
      .where(eq(payrollRuns.id, payrollRunId));

    if (!run) throw new NotFoundError(`Payroll run ${payrollRunId} not found`);

    const month = run.periodMonth;
    const year = run.periodYear;
    // Next month calculation for due dates
    const nextMonth = month === 12 ? 1 : month + 1;
    const nextYear = month === 12 ? year + 1 : year;
    const due15th = `${nextYear}-${String(nextMonth).padStart(2, "0")}-15`;
    const dueLastDay = `${nextYear}-${String(nextMonth).padStart(2, "0")}-28`;

    // Standard task templates
    const templates: Array<{
      type: ComplianceTaskType;
      title: string;
      dueDate: string;
    }> = [
      {
        type: "EPF_ECR",
        title: `EPF Electronic Challan cum Return (ECR) — ${month}/${year}`,
        dueDate: due15th,
      },
      {
        type: "ESIC_MONTHLY",
        title: `ESIC Monthly Contribution Return — ${month}/${year}`,
        dueDate: due15th,
      },
      {
        type: "PT_RETURN",
        title: `Professional Tax (PT) Monthly Return — ${month}/${year}`,
        dueDate: dueLastDay,
      },
    ];

    // If half-yearly LWF months (June: month 6, Dec: month 12)
    if (month === 6 || month === 12) {
      templates.push({
        type: "LWF_RETURN",
        title: `Labour Welfare Fund (LWF) Semi-Annual Filing — ${month}/${year}`,
        dueDate: `${nextYear}-${String(nextMonth).padStart(2, "0")}-15`,
      });
    }

    const createdTasks: ComplianceTaskRecord[] = [];
    const nowIso = new Date().toISOString();

    for (const t of templates) {
      // Check existing task for same type and period
      const [existing] = await db
        .select()
        .from(complianceTasks)
        .where(
          and(
            eq(complianceTasks.complianceType, t.type),
            eq(complianceTasks.periodMonth, month),
            eq(complianceTasks.periodYear, year),
          ),
        );

      if (existing) {
        // Update linked run and employee count
        await db
          .update(complianceTasks)
          .set({
            payrollRunId,
            employeeCount: run.totalEmployees || 0,
            updatedAt: nowIso,
          })
          .where(eq(complianceTasks.id, existing.id));

        createdTasks.push({
          id: existing.id,
          complianceType: existing.complianceType as ComplianceTaskType,
          title: existing.title,
          periodMonth: existing.periodMonth,
          periodYear: existing.periodYear,
          clientCompanyId: existing.clientCompanyId,
          jurisdictionState: existing.jurisdictionState,
          dueDate: existing.dueDate,
          status: existing.status as ComplianceTaskStatus,
          totalAmountPaise: existing.totalAmountPaise || 0,
          employeeCount: run.totalEmployees || 0,
          payrollPeriodId: run.payrollPeriodId,
          payrollRunId,
          generatedFileData: existing.generatedFileData,
          challanReference: existing.challanReference,
          filedDate: existing.filedDate,
          assignedUserId: existing.assignedUserId,
          createdAt: existing.createdAt,
          updatedAt: nowIso,
        });
      } else {
        const taskId = crypto.randomUUID();
        await db.insert(complianceTasks).values({
          id: taskId,
          complianceType: t.type,
          title: t.title,
          periodMonth: month,
          periodYear: year,
          jurisdictionState: "GUJARAT",
          dueDate: t.dueDate,
          status: "PENDING",
          totalAmountPaise: 0,
          employeeCount: run.totalEmployees || 0,
          payrollPeriodId: run.payrollPeriodId,
          payrollRunId,
          createdAt: nowIso,
          updatedAt: nowIso,
        });

        createdTasks.push({
          id: taskId,
          complianceType: t.type,
          title: t.title,
          periodMonth: month,
          periodYear: year,
          jurisdictionState: "GUJARAT",
          dueDate: t.dueDate,
          status: "PENDING",
          totalAmountPaise: 0,
          employeeCount: run.totalEmployees || 0,
          payrollPeriodId: run.payrollPeriodId,
          payrollRunId,
          createdAt: nowIso,
          updatedAt: nowIso,
        });
      }
    }

    return createdTasks;
  }

  /**
   * Updates status of a compliance task (e.g. SUBMITTED, COMPLIED).
   * Strict integrity: cannot claim SUBMITTED or COMPLIED without real challanReference and filedDate.
   */
  public static async updateComplianceTaskStatus(
    db: D1Client,
    taskId: string,
    rawInput: unknown,
    authContext: AuthContext,
    meta?: { requestId?: string; ipAddress?: string; userAgent?: string },
  ): Promise<ComplianceTaskRecord> {
    const isOps =
      authContext.role === SystemRole.OPS ||
      authContext.role === "SUPER_ADMIN" ||
      authContext.role === "PAYROLL_ADMIN" ||
      authContext.role === "COMPLIANCE_OFFICER";

    if (!isOps) {
      throw new ForbiddenError("Only Ops and Compliance Officers can update compliance tasks.");
    }

    const parseResult = ComplianceTaskUpdateSchema.safeParse(rawInput);
    if (!parseResult.success) {
      throw new ValidationError(
        "Invalid task update input: " +
          parseResult.error.errors.map((e) => e.message).join(", "),
      );
    }
    const input: ComplianceTaskUpdateInput = parseResult.data;

    const [task] = await db
      .select()
      .from(complianceTasks)
      .where(eq(complianceTasks.id, taskId));

    if (!task) throw new NotFoundError(`Compliance task ${taskId} not found`);

    if ((input.status === "SUBMITTED" || input.status === "COMPLIED") && !input.challanReference) {
      throw new ValidationError(
        "Statutory Integrity Violation: Cannot mark task as SUBMITTED or COMPLIED without a valid challan receipt reference.",
      );
    }

    const nowIso = new Date().toISOString();
    const filedDate = input.filedDate || (input.status === "SUBMITTED" || input.status === "COMPLIED" ? nowIso.slice(0, 10) : null);

    await db
      .update(complianceTasks)
      .set({
        status: input.status,
        challanReference: input.challanReference || task.challanReference,
        filedDate: filedDate || task.filedDate,
        updatedAt: nowIso,
      })
      .where(eq(complianceTasks.id, taskId));

    await AuditService.record(db, {
      actorUserId: authContext.userId,
      actorRole: authContext.role,
      action: "COMPLIANCE_TASK_STATUS_UPDATED",
      entityType: "COMPLIANCE_TASK",
      entityId: taskId,
      reason: `Updated ${task.complianceType} status to ${input.status} (Challan: ${input.challanReference || "N/A"})`,
      ipAddress: meta?.ipAddress,
      userAgent: meta?.userAgent,
      beforeState: { status: task.status },
      afterState: {
        status: input.status,
        challanReference: input.challanReference,
        filedDate,
      },
    });

    return {
      ...task,
      complianceType: task.complianceType as ComplianceTaskType,
      status: input.status as ComplianceTaskStatus,
      challanReference: input.challanReference || task.challanReference,
      filedDate: filedDate || task.filedDate,
      totalAmountPaise: task.totalAmountPaise || 0,
      employeeCount: task.employeeCount || 0,
      updatedAt: nowIso,
    };
  }

  /**
   * Retrieves compliance dashboard status summary for Ops.
   */
  public static async getComplianceDashboard(
    db: D1Client,
    filters: { periodYear?: number; status?: string; clientCompanyId?: string },
    authContext: AuthContext,
  ) {
    const isOps =
      authContext.role === SystemRole.OPS ||
      authContext.role === "SUPER_ADMIN" ||
      authContext.role === "PAYROLL_ADMIN" ||
      authContext.role === "COMPLIANCE_OFFICER";

    const isClient =
      authContext.role === SystemRole.CLIENT ||
      authContext.role === "CLIENT_ADMIN" ||
      authContext.role === "CLIENT_VIEWER";

    if (!isOps && !isClient) {
      throw new ForbiddenError("Unauthorized to access Compliance Dashboard.");
    }

    const todayStr = new Date().toISOString().slice(0, 10);

    const conditions = [];
    if (filters?.periodYear) {
      conditions.push(eq(complianceTasks.periodYear, filters.periodYear));
    }
    if (filters?.status) {
      conditions.push(eq(complianceTasks.status, filters.status));
    }
    const scopedClient = isClient ? authContext.clientCompanyId : filters?.clientCompanyId;
    if (scopedClient) {
      conditions.push(eq(complianceTasks.clientCompanyId, scopedClient));
    }

    const baseQuery = db
      .select({
        id: complianceTasks.id,
        complianceType: complianceTasks.complianceType,
        title: complianceTasks.title,
        periodMonth: complianceTasks.periodMonth,
        periodYear: complianceTasks.periodYear,
        clientCompanyId: complianceTasks.clientCompanyId,
        jurisdictionState: complianceTasks.jurisdictionState,
        dueDate: complianceTasks.dueDate,
        status: complianceTasks.status,
        totalAmountPaise: complianceTasks.totalAmountPaise,
        employeeCount: complianceTasks.employeeCount,
        payrollPeriodId: complianceTasks.payrollPeriodId,
        payrollRunId: complianceTasks.payrollRunId,
        challanReference: complianceTasks.challanReference,
        filedDate: complianceTasks.filedDate,
        createdAt: complianceTasks.createdAt,
        updatedAt: complianceTasks.updatedAt,
      })
      .from(complianceTasks);

    const tasks = conditions.length > 0
      ? await baseQuery.where(and(...conditions)).orderBy(desc(complianceTasks.dueDate))
      : await baseQuery.orderBy(desc(complianceTasks.dueDate));

    // Dynamic overdue calculation
    const processedTasks = tasks.map((t) => {
      let currentStatus = t.status;
      if (t.status === "PENDING" && todayStr > t.dueDate) {
        currentStatus = "OVERDUE";
      }
      return {
        ...t,
        complianceType: t.complianceType as ComplianceTaskType,
        status: currentStatus as ComplianceTaskStatus,
        totalAmountPaise: t.totalAmountPaise || 0,
        employeeCount: t.employeeCount || 0,
        isOverdue: currentStatus === "OVERDUE",
        daysUntilDue: this.daysDifference(t.dueDate, todayStr),
      };
    });

    const licences = await this.getLabourLicences(db, {}, authContext);

    const counts = {
      totalTasks: processedTasks.length,
      overdueTasks: processedTasks.filter((t) => t.isOverdue).length,
      pendingTasks: processedTasks.filter((t) => t.status === "PENDING").length,
      compliedTasks: processedTasks.filter((t) => t.status === "COMPLIED" || t.status === "SUBMITTED").length,
      activeLicences: licences.filter((l) => l.status === "ACTIVE").length,
      expiringLicences: licences.filter((l) => l.status === "EXPIRING_SOON").length,
      expiredLicences: licences.filter((l) => l.status === "EXPIRED").length,
    };

    return {
      summary: counts,
      tasks: processedTasks,
      licences,
    };
  }
}
