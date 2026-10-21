import { eq, and, desc } from "drizzle-orm";
import {
  D1Client,
  statutoryCalculations,
  salaryStructures,
  employees,
  deployments,
  clientCompanies,
} from "@vd/database";
import {
  AuthContext,
  SystemRole,
  PayrollConfigurationRecord,
  PfCalculationBreakdown,
  EsicCalculationBreakdown,
  StatutoryCalculationRecord,
  StatutoryPeriodSummary,
  StatutoryCalculateSchema,
  StatutoryQuerySchema,
} from "@vd/shared";
import { ValidationError, NotFoundError, ForbiddenError } from "../types";
import { AuditService } from "./audit.service";
import { PayrollService } from "./payroll.service";
import { PayrollEngineService } from "./payroll-engine.service";

export class StatutoryService {
  /**
   * Pure, deterministic PF calculation engine.
   * Statutory legal baseline: Employees' Provident Funds & Misc. Provisions Act, 1952.
   * Calculations executed strictly in integer paise.
   */
  public static calculatePf(params: {
    pfApplicable: boolean;
    proRatedBasicPaise: number;
    baseSalaryPaise: number;
    config: PayrollConfigurationRecord;
  }): PfCalculationBreakdown {
    const { pfApplicable, proRatedBasicPaise, baseSalaryPaise, config } = params;

    const pfWageCeilingPaise = config.pfWageCeilingPaise ?? 1500000; // ₹15,000 default
    const employeePercent = config.pfEmployeePercent ?? 12.0;
    const employerPercent = config.pfEmployerPercent ?? 12.0;
    const employerEpsPercent = config.pfEpsPercent ?? 8.33;
    const employerEdliPercent = config.pfEdliPercent ?? 0.50;
    const adminChargesPercent = config.pfAdminPercent ?? 0.50;
    const restrictToCeiling = config.pfRestrictToCeiling ?? true;

    if (!pfApplicable) {
      return {
        eligible: false,
        ineligibilityReason: "PF marked not applicable in employee salary structure",
        baseSalaryPaise,
        proRatedBasicPaise,
        pfWageCeilingPaise,
        pfWagesPaise: 0,
        cappedAtCeiling: false,
        employeePercent,
        employeePaise: 0,
        employerPercent,
        employerPaise: 0,
        employerEpsPercent,
        employerEpsPaise: 0,
        employerEpfPercent: 0,
        employerEpfPaise: 0,
        employerEdliPercent,
        employerEdliPaise: 0,
        adminChargesPercent,
        adminChargesPaise: 0,
        totalEmployerContributionPaise: 0,
      };
    }

    if (proRatedBasicPaise <= 0) {
      return {
        eligible: true,
        ineligibilityReason: null,
        baseSalaryPaise,
        proRatedBasicPaise: 0,
        pfWageCeilingPaise,
        pfWagesPaise: 0,
        cappedAtCeiling: false,
        employeePercent,
        employeePaise: 0,
        employerPercent,
        employerPaise: 0,
        employerEpsPercent,
        employerEpsPaise: 0,
        employerEpfPercent: 0,
        employerEpfPaise: 0,
        employerEdliPercent,
        employerEdliPaise: 0,
        adminChargesPercent,
        adminChargesPaise: 0,
        totalEmployerContributionPaise: 0,
      };
    }

    // Determine PF Wages (capped at statutory ceiling if policy restricts)
    const cappedAtCeiling = restrictToCeiling && proRatedBasicPaise > pfWageCeilingPaise;
    const pfWagesPaise = cappedAtCeiling ? pfWageCeilingPaise : proRatedBasicPaise;

    // 1. Employee Share (12% of PF Wages)
    const employeePaise = Math.round(pfWagesPaise * (employeePercent / 100));

    // 2. Employer Total Share (12% of PF Wages)
    const employerPaise = Math.round(pfWagesPaise * (employerPercent / 100));

    // 3. Employer EPS (Pension) Share (8.33% statutory rate capped at ₹15,000 wage ceiling -> max ₹1,250 / 125,000 paise)
    // EPFO standard math: 8 1/3% (25/300) yields exactly 125,000 paise at the ceiling of 1,500,000 paise
    const epsWages = Math.min(pfWagesPaise, pfWageCeilingPaise);
    const epsRate = Math.abs(employerEpsPercent - 8.33) < 0.005 ? (25 / 300) : (employerEpsPercent / 100);
    const employerEpsPaise = Math.min(
      125000,
      Math.round(epsWages * epsRate),
    );

    // 4. Employer EPF Share (Remaining portion: 12% - EPS)
    const employerEpfPaise = Math.max(0, employerPaise - employerEpsPaise);
    const employerEpfPercent = Math.max(0, employerPercent - employerEpsPercent);

    // 5. EDLI (Insurance 0.50% capped at ceiling)
    const employerEdliPaise = Math.round(epsWages * (employerEdliPercent / 100));

    // 6. EPF Admin Charges (0.50% of PF Wages)
    const adminChargesPaise = Math.round(pfWagesPaise * (adminChargesPercent / 100));

    const totalEmployerContributionPaise =
      employerPaise + employerEdliPaise + adminChargesPaise;

    return {
      eligible: true,
      ineligibilityReason: null,
      baseSalaryPaise,
      proRatedBasicPaise,
      pfWageCeilingPaise,
      pfWagesPaise,
      cappedAtCeiling,
      employeePercent,
      employeePaise,
      employerPercent,
      employerPaise,
      employerEpsPercent,
      employerEpsPaise,
      employerEpfPercent,
      employerEpfPaise,
      employerEdliPercent,
      employerEdliPaise,
      adminChargesPercent,
      adminChargesPaise,
      totalEmployerContributionPaise,
    };
  }

  /**
   * Pure, deterministic ESIC calculation engine.
   * Statutory legal baseline: Employees' State Insurance Act, 1948 & ESI Rule 57.
   * Calculations executed strictly in integer paise.
   */
  public static calculateEsic(params: {
    esicApplicable: boolean;
    grossEarningsPaise?: number;
    grossRemunerationPaise?: number;
    otPayPaise?: number;
    payableDays?: number;
    totalPayableDays?: number;
    config: PayrollConfigurationRecord;
    roundingOverride?: "ROUND_UP_RUPEE" | "ROUND_HALF_UP_RUPEE" | "NEAREST_PAISE";
  }): EsicCalculationBreakdown {
    const { esicApplicable, config, roundingOverride } = params;
    const grossEarningsPaise = params.grossEarningsPaise ?? params.grossRemunerationPaise ?? 0;
    const otPayPaise = params.otPayPaise ?? 0;
    const payableDays = params.payableDays ?? params.totalPayableDays ?? 1;

    const esicWageCeilingPaise = config.esicWageCeilingPaise ?? 2100000; // ₹21,000 default
    const employeePercent = config.esicEmployeePercent ?? 0.75;
    const employerPercent = config.esicEmployerPercent ?? 3.25;
    const roundingRule = roundingOverride ?? (config.esicRoundingRule as any) ?? "ROUND_UP_RUPEE";
    const dailyWageExemptionLimit = config.esicDailyWageExemptionPaise ?? 17600; // ₹176.00/day

    if (!esicApplicable) {
      return {
        eligible: false,
        ineligibilityReason: "ESIC marked not applicable in employee salary structure",
        grossRemunerationPaise: grossEarningsPaise,
        grossWithoutOtPaise: Math.max(0, grossEarningsPaise - otPayPaise),
        esicWageCeilingPaise,
        esicWagesPaise: 0,
        employeePercent,
        employeePaise: 0,
        employerPercent,
        employerPaise: 0,
        isDailyWageExempt: false,
        dailyWagePaise: 0,
        roundingRule,
        totalContributionPaise: 0,
      };
    }

    // Eligibility check vs statutory wage ceiling (excluding overtime as per standard ESIC wage definition)
    const grossWithoutOtPaise = Math.max(0, grossEarningsPaise - otPayPaise);
    if (grossWithoutOtPaise > esicWageCeilingPaise) {
      return {
        eligible: false,
        ineligibilityReason: "WAGE_CEILING_EXCEEDED",
        grossRemunerationPaise: grossEarningsPaise,
        grossWithoutOtPaise,
        esicWageCeilingPaise,
        esicWagesPaise: 0,
        employeePercent,
        employeePaise: 0,
        employerPercent,
        employerPaise: 0,
        isDailyWageExempt: false,
        dailyWagePaise: 0,
        roundingRule,
        totalContributionPaise: 0,
      };
    }

    if (grossEarningsPaise <= 0) {
      return {
        eligible: true,
        ineligibilityReason: null,
        grossRemunerationPaise: 0,
        grossWithoutOtPaise: 0,
        esicWageCeilingPaise,
        esicWagesPaise: 0,
        employeePercent,
        employeePaise: 0,
        employerPercent,
        employerPaise: 0,
        isDailyWageExempt: false,
        dailyWagePaise: 0,
        roundingRule,
        totalContributionPaise: 0,
      };
    }

    const esicWagesPaise = grossEarningsPaise;

    // Daily wage exemption check: if daily wage <= ₹176, employee pays 0, employer still pays 3.25%
    const dailyWagePaise = payableDays > 0 ? Math.round(esicWagesPaise / payableDays) : 0;
    const isDailyWageExempt = dailyWagePaise > 0 && dailyWagePaise <= dailyWageExemptionLimit;

    // Helper for statutory rounding
    const applyRounding = (paiseAmount: number): number => {
      if (roundingRule === "ROUND_UP_RUPEE") {
        // ESI Rule 57: Round up to next higher rupee
        return Math.ceil(paiseAmount / 100) * 100;
      }
      if (roundingRule === "ROUND_HALF_UP_RUPEE") {
        return Math.round(paiseAmount / 100) * 100;
      }
      return Math.round(paiseAmount); // NEAREST_PAISE
    };

    let employeePaise = 0;
    if (!isDailyWageExempt) {
      const rawEmployeePaise = esicWagesPaise * (employeePercent / 100);
      employeePaise = applyRounding(rawEmployeePaise);
    }

    const rawEmployerPaise = esicWagesPaise * (employerPercent / 100);
    const employerPaise = applyRounding(rawEmployerPaise);

    return {
      eligible: true,
      ineligibilityReason: isDailyWageExempt
        ? "DAILY_WAGE_BELOW_EXEMPTION_LIMIT"
        : null,
      grossRemunerationPaise: grossEarningsPaise,
      grossWithoutOtPaise,
      esicWageCeilingPaise,
      esicWagesPaise,
      employeePercent,
      employeePaise,
      employerPercent,
      employerPaise,
      isDailyWageExempt,
      dailyWagePaise,
      roundingRule,
      totalContributionPaise: employeePaise + employerPaise,
    };
  }

  /**
   * Authoritative calculation and persistence of statutory deductions for a single employee.
   * Gathers attendance, payable-days, gross earnings, active salary structure, and applies PF/ESIC rules.
   * Idempotent: re-running updates the existing calculation record in-place and logs an audit trail.
   */
  public static async calculateEmployeeStatutory(
    db: D1Client,
    employeeId: string,
    periodMonth: number,
    periodYear: number,
    authContext: AuthContext,
    options?: {
      forceRecalculate?: boolean;
      roundingRule?: "ROUND_UP_RUPEE" | "ROUND_HALF_UP_RUPEE" | "NEAREST_PAISE";
    },
    meta?: { requestId?: string; ipAddress?: string; userAgent?: string },
  ): Promise<StatutoryCalculationRecord> {
    const config = await PayrollService.getPayrollConfig(db);
    const period = await PayrollEngineService.getOrCreatePayrollPeriod(db, periodYear, periodMonth);

    // 1. Fetch active Employee details
    const [emp] = await db.select().from(employees).where(eq(employees.id, employeeId));
    if (!emp) {
      throw new NotFoundError(`Employee with ID ${employeeId} not found`);
    }

    // 2. Fetch active Salary Structure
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

    // 3. Fetch active Deployment to determine Client Company binding (preserving Lifelong Employee Master invariant)
    const [activeDeployment] = await db
      .select({
        clientCompanyId: deployments.clientCompanyId,
        companyName: clientCompanies.companyName,
      })
      .from(deployments)
      .leftJoin(clientCompanies, eq(deployments.clientCompanyId, clientCompanies.id))
      .where(
        and(
          eq(deployments.employeeId, employeeId),
          eq(deployments.status, "ACTIVE"),
        ),
      )
      .limit(1);

    // 4. Calculate Earnings & Payable Days using Day 32 engine
    const earningsCalc = await PayrollEngineService.calculateEmployeeEarnings(
      db,
      employeeId,
      periodMonth,
      periodYear,
    );

    const payableDays = earningsCalc.attendanceSummary.totalPayableDays;
    const proRatedBasicPaise = earningsCalc.earnings.basicEarnedPaise;
    const grossEarningsPaise = earningsCalc.earnings.totalGrossEarningsPaise;
    const otPayPaise = earningsCalc.earnings.otPayPaise;

    // 5. Calculate PF Breakdown
    const pf = this.calculatePf({
      pfApplicable: Boolean(salaryStructure.pfApplicable),
      proRatedBasicPaise,
      baseSalaryPaise: salaryStructure.baseSalaryPaise,
      config,
    });

    // 6. Calculate ESIC Breakdown
    const esic = this.calculateEsic({
      esicApplicable: Boolean(salaryStructure.esicApplicable),
      grossEarningsPaise,
      otPayPaise,
      payableDays,
      config,
      roundingOverride: options?.roundingRule,
    });

    // 7. Sum Totals & Net Pay
    const totalEmployeeDeductionsPaise = pf.employeePaise + esic.employeePaise;
    const totalEmployerContributionsPaise =
      pf.totalEmployerContributionPaise + esic.employerPaise;
    const netSalaryPaise = Math.max(0, grossEarningsPaise - totalEmployeeDeductionsPaise);

    const calculationDetailsJson = JSON.stringify({
      version: "STATUTORY_ENGINE_V1_DAY33",
      legalBaseline: {
        epfAct: "Employees' Provident Funds and Miscellaneous Provisions Act, 1952",
        esiAct: "Employees' State Insurance Act, 1948 (Rule 57)",
        isLegallyApproved: Boolean(config.isLegallyApproved),
        legalReferenceNotes: config.legalReferenceNotes || null,
      },
      inputs: {
        totalCalendarDays: period.totalCalendarDays,
        totalPayableDays: payableDays,
        baseSalaryPaise: salaryStructure.baseSalaryPaise,
        proRatedBasicPaise,
        grossEarningsPaise,
        otPayPaise,
      },
      pfDetails: {
        wagesPaise: pf.pfWagesPaise,
        cappedAtCeiling: pf.cappedAtCeiling,
        employeeContributionPaise: pf.employeePaise,
        employerEpsPaise: pf.employerEpsPaise,
        employerEpfPaise: pf.employerEpfPaise,
        employerEdliPaise: pf.employerEdliPaise,
        adminChargesPaise: pf.adminChargesPaise,
      },
      esicDetails: {
        wagesPaise: esic.esicWagesPaise,
        isDailyWageExempt: esic.isDailyWageExempt,
        dailyWagePaise: esic.dailyWagePaise,
        roundingRule: esic.roundingRule,
        employeeContributionPaise: esic.employeePaise,
        employerContributionPaise: esic.employerPaise,
      },
    });

    const nowIso = new Date().toISOString();

    // 8. Idempotent Persistence & Duplicate Prevention
    const [existingCalc] = await db
      .select()
      .from(statutoryCalculations)
      .where(
        and(
          eq(statutoryCalculations.payrollPeriodId, period.id),
          eq(statutoryCalculations.employeeId, employeeId),
        ),
      );

    let calculationId: string;

    const payload = {
      payrollPeriodId: period.id,
      employeeId,
      payrollConfigId: config.id,
      salaryStructureId: salaryStructure.id,
      clientCompanyId: activeDeployment?.clientCompanyId || null,
      periodMonth,
      periodYear,
      totalCalendarDays: period.totalCalendarDays,
      totalPayableDays: payableDays,
      basicEarnedPaise: proRatedBasicPaise,
      hraEarnedPaise: earningsCalc.earnings.hraEarnedPaise,
      conveyanceEarnedPaise: earningsCalc.earnings.conveyanceEarnedPaise,
      specialAllowanceEarnedPaise: earningsCalc.earnings.specialAllowanceEarnedPaise,
      otPayPaise,
      grossEarningsPaise,
      pfEligible: pf.eligible,
      pfIneligibilityReason: pf.ineligibilityReason || null,
      pfWagesPaise: pf.pfWagesPaise,
      pfCappedAtCeiling: pf.cappedAtCeiling,
      pfEmployeePercent: pf.employeePercent,
      pfEmployeePaise: pf.employeePaise,
      pfEmployerPercent: pf.employerPercent,
      pfEmployerPaise: pf.employerPaise,
      pfEmployerEpsPaise: pf.employerEpsPaise,
      pfEmployerEpfPaise: pf.employerEpfPaise,
      pfEmployerEdliPaise: pf.employerEdliPaise,
      pfAdminChargesPaise: pf.adminChargesPaise,
      esicEligible: esic.eligible,
      esicIneligibilityReason: esic.ineligibilityReason || null,
      esicWagesPaise: esic.esicWagesPaise,
      esicEmployeePercent: esic.employeePercent,
      esicEmployeePaise: esic.employeePaise,
      esicEmployerPercent: esic.employerPercent,
      esicEmployerPaise: esic.employerPaise,
      totalEmployeeDeductionsPaise,
      totalEmployerContributionsPaise,
      netSalaryPaise,
      status: "CALCULATED" as const,
      calculationDetailsJson,
      calculatedByUserId: authContext.userId,
      updatedAt: nowIso,
    };

    if (existingCalc) {
      calculationId = existingCalc.id;
      await db
        .update(statutoryCalculations)
        .set(payload)
        .where(eq(statutoryCalculations.id, calculationId));

      await AuditService.record(db, {
        actorUserId: authContext.userId,
        actorRole: authContext.role,
        action: "STATUTORY_RECALCULATED",
        entityType: "STATUTORY_CALCULATION",
        entityId: calculationId,
        clientCompanyId: activeDeployment?.clientCompanyId || undefined,
        reason: `Recalculated PF/ESIC for employee ${emp.employeeCode} (${periodYear}-${periodMonth}): PF ₹${(pf.employeePaise / 100).toFixed(2)}, ESIC ₹${(esic.employeePaise / 100).toFixed(2)}`,
        ipAddress: meta?.ipAddress,
        userAgent: meta?.userAgent,
        beforeState: {
          pfEmployeePaise: existingCalc.pfEmployeePaise,
          esicEmployeePaise: existingCalc.esicEmployeePaise,
        },
        afterState: {
          pfEmployeePaise: pf.employeePaise,
          esicEmployeePaise: esic.employeePaise,
        },
      });
    } else {
      calculationId = crypto.randomUUID();
      await db.insert(statutoryCalculations).values({
        id: calculationId,
        ...payload,
        createdAt: nowIso,
      });

      await AuditService.record(db, {
        actorUserId: authContext.userId,
        actorRole: authContext.role,
        action: "STATUTORY_CALCULATED",
        entityType: "STATUTORY_CALCULATION",
        entityId: calculationId,
        clientCompanyId: activeDeployment?.clientCompanyId || undefined,
        reason: `Calculated PF/ESIC for employee ${emp.employeeCode} (${periodYear}-${periodMonth}): PF ₹${(pf.employeePaise / 100).toFixed(2)}, ESIC ₹${(esic.employeePaise / 100).toFixed(2)}`,
        ipAddress: meta?.ipAddress,
        userAgent: meta?.userAgent,
        afterState: {
          employeeId,
          periodYear,
          periodMonth,
          totalEmployeeDeductionsPaise,
          totalEmployerContributionsPaise,
        },
      });
    }

    return {
      id: calculationId,
      payrollPeriodId: period.id,
      employeeId,
      employeeCode: emp.employeeCode,
      fullName: emp.fullName,
      trade: emp.trade,
      payrollConfigId: config.id,
      salaryStructureId: salaryStructure.id,
      clientCompanyId: activeDeployment?.clientCompanyId || null,
      clientCompanyName: activeDeployment?.companyName || null,
      periodMonth,
      periodYear,
      totalCalendarDays: period.totalCalendarDays,
      totalPayableDays: payableDays,
      basicEarnedPaise: proRatedBasicPaise,
      hraEarnedPaise: earningsCalc.earnings.hraEarnedPaise,
      conveyanceEarnedPaise: earningsCalc.earnings.conveyanceEarnedPaise,
      specialAllowanceEarnedPaise: earningsCalc.earnings.specialAllowanceEarnedPaise,
      otPayPaise,
      grossEarningsPaise,
      pf,
      esic,
      totalEmployeeDeductionsPaise,
      totalEmployerContributionsPaise,
      netSalaryPaise,
      status: "CALCULATED",
      calculationDetailsJson,
      calculatedByUserId: authContext.userId,
      createdAt: existingCalc?.createdAt || nowIso,
      updatedAt: nowIso,
    };
  }

  /**
   * Batch execution: calculates statutory deductions for all eligible active employees
   * or a targeted client/employee filter for a given period.
   */
  public static async calculatePeriodStatutory(
    db: D1Client,
    rawInput: unknown,
    authContext: AuthContext,
    meta?: { requestId?: string; ipAddress?: string; userAgent?: string },
  ): Promise<{
    periodMonth: number;
    periodYear: number;
    totalCalculated: number;
    records: StatutoryCalculationRecord[];
    summary: StatutoryPeriodSummary;
  }> {
    const parseResult = StatutoryCalculateSchema.safeParse(rawInput);
    if (!parseResult.success) {
      throw new ValidationError(
        "Invalid statutory calculation input: " +
          parseResult.error.errors.map((e) => `${e.path.join(".")}: ${e.message}`).join(", "),
        parseResult.error.flatten(),
      );
    }
    const input = parseResult.data;

    let targetEmployeeIds: string[] = [];

    if (input.employeeId) {
      targetEmployeeIds = [input.employeeId];
    } else if (input.clientCompanyId) {
      // Find all employees with active deployments for this client
      const deployedEmps = await db
        .select({ employeeId: deployments.employeeId })
        .from(deployments)
        .where(
          and(
            eq(deployments.clientCompanyId, input.clientCompanyId),
            eq(deployments.status, "ACTIVE"),
          ),
        );
      targetEmployeeIds = Array.from(new Set(deployedEmps.map((d) => d.employeeId)));
    } else {
      // All active employees
      const activeEmps = await db
        .select({ id: employees.id })
        .from(employees)
        .where(eq(employees.employmentStatus, "ACTIVE"));
      targetEmployeeIds = activeEmps.map((e) => e.id);
    }

    const records: StatutoryCalculationRecord[] = [];

    for (const empId of targetEmployeeIds) {
      try {
        const record = await this.calculateEmployeeStatutory(
          db,
          empId,
          input.periodMonth,
          input.periodYear,
          authContext,
          input.options,
          meta,
        );
        records.push(record);
      } catch (err: any) {
        // Continue processing batch; skip employees without salary structure
        console.warn(`[StatutoryService] Skipped employee ${empId}:`, err?.message || err);
      }
    }

    const summary = this.aggregateSummary(input.periodMonth, input.periodYear, records);

    return {
      periodMonth: input.periodMonth,
      periodYear: input.periodYear,
      totalCalculated: records.length,
      records,
      summary,
    };
  }

  /**
   * Retrieves statutory calculation records with pagination and multi-tenant filters.
   */
  public static async listStatutoryCalculations(
    db: D1Client,
    rawQuery: unknown,
    authContext: AuthContext,
  ): Promise<{
    records: StatutoryCalculationRecord[];
    summary: StatutoryPeriodSummary;
    total: number;
    page: number;
    limit: number;
  }> {
    const parseResult = StatutoryQuerySchema.safeParse(rawQuery);
    if (!parseResult.success) {
      throw new ValidationError("Invalid query parameters", parseResult.error.flatten());
    }
    const query = parseResult.data;

    // Client users can strictly only view calculations for their assigned clientCompanyId
    let effectiveClientCompanyId = query.clientCompanyId;
    if (authContext.role === SystemRole.CLIENT) {
      if (!authContext.clientCompanyId) {
        throw new ForbiddenError("Client user missing tenant company association");
      }
      effectiveClientCompanyId = authContext.clientCompanyId;
    }

    const conditions = [
      eq(statutoryCalculations.periodMonth, query.periodMonth),
      eq(statutoryCalculations.periodYear, query.periodYear),
    ];

    if (effectiveClientCompanyId) {
      conditions.push(eq(statutoryCalculations.clientCompanyId, effectiveClientCompanyId));
    }
    if (query.employeeId) {
      conditions.push(eq(statutoryCalculations.employeeId, query.employeeId));
    }

    const whereClause = and(...conditions);

    // Fetch all matching rows for summary
    const allRows = await db
      .select({
        calc: statutoryCalculations,
        employeeCode: employees.employeeCode,
        fullName: employees.fullName,
        trade: employees.trade,
        clientCompanyName: clientCompanies.companyName,
      })
      .from(statutoryCalculations)
      .leftJoin(employees, eq(statutoryCalculations.employeeId, employees.id))
      .leftJoin(clientCompanies, eq(statutoryCalculations.clientCompanyId, clientCompanies.id))
      .where(whereClause)
      .orderBy(desc(statutoryCalculations.createdAt));

    const page = query.page || 1;
    const limit = query.limit || 50;
    const paginatedRows = allRows.slice((page - 1) * limit, page * limit);

    const formatRecord = (row: typeof allRows[0]): StatutoryCalculationRecord => {
      const c = row.calc;
      return {
        id: c.id,
        payrollPeriodId: c.payrollPeriodId,
        employeeId: c.employeeId,
        employeeCode: row.employeeCode ?? undefined,
        fullName: row.fullName ?? undefined,
        trade: row.trade ?? undefined,
        payrollConfigId: c.payrollConfigId,
        salaryStructureId: c.salaryStructureId,
        clientCompanyId: c.clientCompanyId,
        clientCompanyName: row.clientCompanyName ?? undefined,
        periodMonth: c.periodMonth,
        periodYear: c.periodYear,
        totalCalendarDays: c.totalCalendarDays,
        totalPayableDays: c.totalPayableDays,
        basicEarnedPaise: c.basicEarnedPaise,
        hraEarnedPaise: c.hraEarnedPaise ?? 0,
        conveyanceEarnedPaise: c.conveyanceEarnedPaise ?? 0,
        specialAllowanceEarnedPaise: c.specialAllowanceEarnedPaise ?? 0,
        otPayPaise: c.otPayPaise ?? 0,
        grossEarningsPaise: c.grossEarningsPaise,
        pf: {
          eligible: Boolean(c.pfEligible),
          ineligibilityReason: c.pfIneligibilityReason,
          baseSalaryPaise: c.basicEarnedPaise,
          proRatedBasicPaise: c.basicEarnedPaise,
          pfWageCeilingPaise: 1500000,
          pfWagesPaise: c.pfWagesPaise,
          cappedAtCeiling: Boolean(c.pfCappedAtCeiling),
          employeePercent: c.pfEmployeePercent,
          employeePaise: c.pfEmployeePaise,
          employerPercent: c.pfEmployerPercent,
          employerPaise: c.pfEmployerPaise,
          employerEpsPercent: 8.33,
          employerEpsPaise: c.pfEmployerEpsPaise,
          employerEpfPercent: 3.67,
          employerEpfPaise: c.pfEmployerEpfPaise,
          employerEdliPercent: 0.50,
          employerEdliPaise: c.pfEmployerEdliPaise,
          adminChargesPercent: 0.50,
          adminChargesPaise: c.pfAdminChargesPaise,
          totalEmployerContributionPaise:
            c.pfEmployerPaise + c.pfEmployerEdliPaise + c.pfAdminChargesPaise,
        },
        esic: {
          eligible: Boolean(c.esicEligible),
          ineligibilityReason: c.esicIneligibilityReason,
          grossRemunerationPaise: c.grossEarningsPaise,
          grossWithoutOtPaise: Math.max(0, c.grossEarningsPaise - (c.otPayPaise ?? 0)),
          esicWageCeilingPaise: 2100000,
          esicWagesPaise: c.esicWagesPaise,
          employeePercent: c.esicEmployeePercent,
          employeePaise: c.esicEmployeePaise,
          employerPercent: c.esicEmployerPercent,
          employerPaise: c.esicEmployerPaise,
          isDailyWageExempt: c.esicEmployeePaise === 0 && Boolean(c.esicEligible),
          dailyWagePaise: c.totalPayableDays > 0 ? Math.round(c.esicWagesPaise / c.totalPayableDays) : 0,
          roundingRule: "ROUND_UP_RUPEE",
          totalContributionPaise: c.esicEmployeePaise + c.esicEmployerPaise,
        },
        totalEmployeeDeductionsPaise: c.totalEmployeeDeductionsPaise,
        totalEmployerContributionsPaise: c.totalEmployerContributionsPaise,
        netSalaryPaise: c.netSalaryPaise,
        status: c.status as any,
        calculationDetailsJson: c.calculationDetailsJson,
        calculatedByUserId: c.calculatedByUserId,
        createdAt: c.createdAt,
        updatedAt: c.updatedAt,
      };
    };

    const allRecords = allRows.map(formatRecord);
    const summary = this.aggregateSummary(query.periodMonth, query.periodYear, allRecords);

    return {
      records: paginatedRows.map(formatRecord),
      summary,
      total: allRows.length,
      page,
      limit,
    };
  }

  /**
   * Helper to aggregate summary metrics across a collection of calculation records.
   */
  private static aggregateSummary(
    periodMonth: number,
    periodYear: number,
    records: StatutoryCalculationRecord[],
  ): StatutoryPeriodSummary {
    let pfEligibleCount = 0;
    let pfExemptCount = 0;
    let pfWagesTotal = 0;
    let pfEmployeeTotal = 0;
    let pfEmployerTotal = 0;
    let pfEpsTotal = 0;
    let pfEpfTotal = 0;
    let pfEdliTotal = 0;
    let pfAdminTotal = 0;

    let esicEligibleCount = 0;
    let esicExemptCount = 0;
    let esicWagesTotal = 0;
    let esicEmployeeTotal = 0;
    let esicEmployerTotal = 0;

    let totalEmployeeDeductions = 0;
    let totalEmployerContributions = 0;
    let totalGrossEarnings = 0;
    let totalNetSalary = 0;

    for (const r of records) {
      totalGrossEarnings += r.grossEarningsPaise;
      if (r.pf.eligible) {
        pfEligibleCount += 1;
        pfWagesTotal += r.pf.pfWagesPaise;
        pfEmployeeTotal += r.pf.employeePaise;
        pfEmployerTotal += r.pf.employerPaise;
        pfEpsTotal += r.pf.employerEpsPaise;
        pfEpfTotal += r.pf.employerEpfPaise;
        pfEdliTotal += r.pf.employerEdliPaise;
        pfAdminTotal += r.pf.adminChargesPaise;
      } else {
        pfExemptCount += 1;
      }

      if (r.esic.eligible) {
        esicEligibleCount += 1;
        esicWagesTotal += r.esic.esicWagesPaise;
        esicEmployeeTotal += r.esic.employeePaise;
        esicEmployerTotal += r.esic.employerPaise;
      } else {
        esicExemptCount += 1;
      }

      totalEmployeeDeductions += r.totalEmployeeDeductionsPaise;
      totalEmployerContributions += r.totalEmployerContributionsPaise;
      totalNetSalary += r.netSalaryPaise;
    }

    return {
      periodMonth,
      periodYear,
      totalEmployeesCalculated: records.length,
      pf: {
        totalEligibleEmployees: pfEligibleCount,
        totalExemptEmployees: pfExemptCount,
        totalWagesPaise: pfWagesTotal,
        totalEmployeePaise: pfEmployeeTotal,
        totalEmployerPaise: pfEmployerTotal,
        totalEmployerEpsPaise: pfEpsTotal,
        totalEmployerEpfPaise: pfEpfTotal,
        totalEmployerEdliPaise: pfEdliTotal,
        totalAdminChargesPaise: pfAdminTotal,
      },
      esic: {
        totalEligibleEmployees: esicEligibleCount,
        totalExemptEmployees: esicExemptCount,
        totalWagesPaise: esicWagesTotal,
        totalEmployeePaise: esicEmployeeTotal,
        totalEmployerPaise: esicEmployerTotal,
      },
      totalEmployeeDeductionsPaise: totalEmployeeDeductions,
      totalEmployerContributionsPaise: totalEmployerContributions,
      totalGrossEarningsPaise: totalGrossEarnings,
      totalNetSalaryPaise: totalNetSalary,
    };
  }
}
