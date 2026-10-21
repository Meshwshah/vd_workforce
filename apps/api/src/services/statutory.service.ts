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
  PtCalculationBreakdown,
  PtSlabItem,
  LwfCalculationBreakdown,
  LwfSettings,
  BonusCalculationBreakdown,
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

  // ==============================================================================
  // DAY 34: PT, LWF & STATUTORY BONUS ENGINES
  // ==============================================================================

  public static readonly DEFAULT_PT_SLABS: Record<string, PtSlabItem[]> = {
    GUJARAT: [
      { id: "GJ_1", minGrossPaise: 0, maxGrossPaise: 1200000, ptPaise: 0 },
      { id: "GJ_2", minGrossPaise: 1200001, maxGrossPaise: null, ptPaise: 20000 },
    ],
    MAHARASHTRA: [
      { id: "MH_1", minGrossPaise: 0, maxGrossPaise: 750000, ptPaise: 0 },
      { id: "MH_2", minGrossPaise: 750001, maxGrossPaise: 1000000, ptPaise: 17500 },
      { id: "MH_3", minGrossPaise: 1000001, maxGrossPaise: null, ptPaise: 20000, februaryPtPaise: 30000 },
    ],
    KARNATAKA: [
      { id: "KA_1", minGrossPaise: 0, maxGrossPaise: 1499999, ptPaise: 0 },
      { id: "KA_2", minGrossPaise: 1500000, maxGrossPaise: null, ptPaise: 20000 },
    ],
  };

  public static readonly DEFAULT_LWF_SETTINGS: Record<string, LwfSettings> = {
    GUJARAT: {
      state: "GUJARAT",
      employeeContributionPaise: 600, // ₹6.00
      employerContributionPaise: 1200, // ₹12.00
      frequency: "HALF_YEARLY",
      contributionMonths: [6, 12], // June & December
    },
    MAHARASHTRA: {
      state: "MAHARASHTRA",
      employeeContributionPaise: 1200, // ₹12.00
      employerContributionPaise: 3600, // ₹36.00
      frequency: "HALF_YEARLY",
      contributionMonths: [6, 12],
    },
  };

  /**
   * Pure, deterministic Professional Tax (PT) calculation engine.
   * Statutory baseline: Article 276(2) of the Constitution of India and State PT Acts.
   */
  public static calculatePt(params: {
    ptApplicable: boolean;
    grossEarningsPaise: number;
    periodMonth: number;
    state?: string;
    gender?: "MALE" | "FEMALE" | "ALL";
    config?: PayrollConfigurationRecord;
  }): PtCalculationBreakdown {
    const { ptApplicable, grossEarningsPaise, periodMonth, config } = params;
    const state = (params.state || "GUJARAT").toUpperCase();
    const gender = params.gender || "ALL";

    if (!ptApplicable) {
      return {
        eligible: false,
        state,
        grossPaise: grossEarningsPaise,
        slabApplied: null,
        ptPaise: 0,
        notes: "PT marked not applicable in salary structure",
      };
    }

    // Resolve state slabs from configuration or defaults
    let slabs: PtSlabItem[] = [];
    if (config?.ptSlabsJson) {
      try {
        const parsed = JSON.parse(config.ptSlabsJson);
        if (Array.isArray(parsed)) {
          slabs = parsed;
        }
      } catch {
        // Fallback to default
      }
    } else if (!config) {
      // Direct call without config: fallback to state defaults
      slabs = this.DEFAULT_PT_SLABS[state] || this.DEFAULT_PT_SLABS["GUJARAT"] || [];
    }

    if (slabs.length === 0) {
      return {
        eligible: false,
        state,
        grossPaise: grossEarningsPaise,
        slabApplied: null,
        ptPaise: 0,
        notes: "No PT slabs configured for this payroll policy",
      };
    }

    // Maharashtra female concession: women earning up to ₹25,000/month (2,500,000 paise) are exempt
    if (state === "MAHARASHTRA" && gender === "FEMALE" && grossEarningsPaise <= 2500000) {
      return {
        eligible: true,
        state,
        grossPaise: grossEarningsPaise,
        slabApplied: null,
        ptPaise: 0,
        notes: "Maharashtra female wage earner exemption (gross <= ₹25,000)",
      };
    }

    // Find applicable slab
    const slabApplied =
      slabs.find(
        (s) =>
          grossEarningsPaise >= s.minGrossPaise &&
          (s.maxGrossPaise === null || grossEarningsPaise <= s.maxGrossPaise),
      ) || null;

    if (!slabApplied) {
      return {
        eligible: true,
        state,
        grossPaise: grossEarningsPaise,
        slabApplied: null,
        ptPaise: 0,
        notes: "No matching PT slab found",
      };
    }

    // Apply February adjustment if defined (e.g. Maharashtra ₹300 in Feb to hit ₹2,500 annual limit)
    let ptPaise = slabApplied.ptPaise;
    if (periodMonth === 2 && slabApplied.februaryPtPaise !== undefined) {
      ptPaise = slabApplied.februaryPtPaise;
    }

    return {
      eligible: true,
      state,
      grossPaise: grossEarningsPaise,
      slabApplied,
      ptPaise,
    };
  }

  /**
   * Pure, deterministic Labour Welfare Fund (LWF) calculation engine.
   * State statutory rates and periodicity (June & December standard half-yearly).
   */
  public static calculateLwf(params: {
    lwfApplicable: boolean;
    grossEarningsPaise: number;
    periodMonth: number;
    state?: string;
    config?: PayrollConfigurationRecord;
  }): LwfCalculationBreakdown {
    const { lwfApplicable, grossEarningsPaise, periodMonth, config } = params;
    const state = (params.state || "GUJARAT").toUpperCase();

    if (!lwfApplicable) {
      return {
        eligible: false,
        state,
        isContributionMonth: false,
        employeePaise: 0,
        employerPaise: 0,
        totalContributionPaise: 0,
        notes: "LWF marked not applicable",
      };
    }

    // Resolve LWF settings
    let parsedSettings: LwfSettings | undefined;
    if (config?.lwfSettingsJson) {
      try {
        const parsed = JSON.parse(config.lwfSettingsJson);
        if (parsed && parsed.frequency && parsed.contributionMonths) {
          parsedSettings = parsed;
        }
      } catch {
        // Fallback
      }
    } else if (!config) {
      parsedSettings = this.DEFAULT_LWF_SETTINGS[state] || this.DEFAULT_LWF_SETTINGS["GUJARAT"];
    }

    if (!parsedSettings) {
      return {
        eligible: false,
        state,
        isContributionMonth: false,
        employeePaise: 0,
        employerPaise: 0,
        totalContributionPaise: 0,
        notes: "No LWF settings configured for this payroll policy",
      };
    }

    const settings: LwfSettings = parsedSettings;

    const isContributionMonth = settings.contributionMonths.includes(periodMonth);
    if (!isContributionMonth) {
      return {
        eligible: true,
        state,
        isContributionMonth: false,
        employeePaise: 0,
        employerPaise: 0,
        totalContributionPaise: 0,
        notes: `Non-contribution month for ${state} LWF (due in months ${settings.contributionMonths.join(", ")})`,
      };
    }

    // Standard rate or Maharashtra slab adjustment if gross <= ₹3,000
    let employeePaise = settings.employeeContributionPaise;
    let employerPaise = settings.employerContributionPaise;
    if (state === "MAHARASHTRA" && grossEarningsPaise <= 300000) {
      employeePaise = 600; // ₹6
      employerPaise = 1800; // ₹18
    }

    return {
      eligible: true,
      state,
      isContributionMonth: true,
      employeePaise,
      employerPaise,
      totalContributionPaise: employeePaise + employerPaise,
    };
  }

  /**
   * Pure, deterministic Statutory Bonus calculation engine.
   * Statutory legal baseline: Payment of Bonus Act, 1965 (Section 10 & 12).
   */
  public static calculateBonus(params: {
    bonusApplicable: boolean;
    proRatedBasicPaise: number;
    workingDays: number;
    config?: PayrollConfigurationRecord;
  }): BonusCalculationBreakdown {
    const { bonusApplicable, proRatedBasicPaise, workingDays, config } = params;

    const minWorkingDays = config?.bonusMinWorkingDays ?? 30;
    const bonusWageCeilingPaise = config?.bonusWageCeilingPaise ?? 700000; // ₹7,000 statutory ceiling
    const bonusPercent = config?.bonusPercent ?? 8.33; // 8.33% statutory minimum

    if (!bonusApplicable) {
      return {
        eligible: false,
        ineligibilityReason: "Bonus marked not applicable in configuration",
        annualWorkingDays: workingDays,
        bonusEligibleWagesPaise: 0,
        bonusPercent,
        bonusPaise: 0,
      };
    }

    // Eligibility condition: worked minimum 30 days
    if (workingDays < minWorkingDays) {
      return {
        eligible: false,
        ineligibilityReason: `Worked ${workingDays} days, below statutory minimum threshold of ${minWorkingDays} days`,
        annualWorkingDays: workingDays,
        bonusEligibleWagesPaise: 0,
        bonusPercent,
        bonusPaise: 0,
      };
    }

    // Calculation wage is capped at statutory ceiling
    const bonusEligibleWagesPaise = Math.min(proRatedBasicPaise, bonusWageCeilingPaise);
    const bonusPaise = Math.round(bonusEligibleWagesPaise * (bonusPercent / 100));

    return {
      eligible: true,
      ineligibilityReason: null,
      annualWorkingDays: workingDays,
      bonusEligibleWagesPaise,
      bonusPercent,
      bonusPaise,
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

    // 7. Calculate PT Breakdown (Day 34)
    const empGender = (emp as any).gender === "FEMALE" ? "FEMALE" : (emp as any).gender === "MALE" ? "MALE" : "ALL";
    const pt = this.calculatePt({
      ptApplicable: Boolean(salaryStructure.ptApplicable),
      grossEarningsPaise,
      periodMonth,
      state: "GUJARAT",
      gender: empGender,
      config,
    });

    // 8. Calculate LWF Breakdown (Day 34)
    const lwf = this.calculateLwf({
      lwfApplicable: Boolean(salaryStructure.ptApplicable), // standard binding
      grossEarningsPaise,
      periodMonth,
      state: "GUJARAT",
      config,
    });

    // 9. Calculate Statutory Bonus Breakdown (Day 34)
    const bonus = this.calculateBonus({
      bonusApplicable: Boolean(config.bonusApplicable ?? true),
      proRatedBasicPaise,
      workingDays: payableDays,
      config,
    });

    // 10. Sum Totals & Net Pay
    const totalEmployeeDeductionsPaise =
      pf.employeePaise + esic.employeePaise + pt.ptPaise + lwf.employeePaise;
    const totalEmployerContributionsPaise =
      pf.totalEmployerContributionPaise + esic.employerPaise + lwf.employerPaise;
    const netSalaryPaise = Math.max(
      0,
      grossEarningsPaise - totalEmployeeDeductionsPaise,
    );

    const calculationDetailsJson = JSON.stringify({
      version: "STATUTORY_ENGINE_V2_DAY34",
      legalBaseline: {
        epfAct: "Employees' Provident Funds and Miscellaneous Provisions Act, 1952",
        esiAct: "Employees' State Insurance Act, 1948 (Rule 57)",
        ptAct: "Gujarat State Tax on Professions, Trades, Callings and Employments Act, 1976 / State Acts",
        lwfAct: "Labour Welfare Fund Act",
        bonusAct: "Payment of Bonus Act, 1965",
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
      ptDetails: {
        eligible: pt.eligible,
        state: pt.state,
        slabId: pt.slabApplied?.id || null,
        ptPaise: pt.ptPaise,
      },
      lwfDetails: {
        eligible: lwf.eligible,
        state: lwf.state,
        isContributionMonth: lwf.isContributionMonth,
        employeePaise: lwf.employeePaise,
        employerPaise: lwf.employerPaise,
      },
      bonusDetails: {
        eligible: bonus.eligible,
        annualWorkingDays: bonus.annualWorkingDays,
        bonusEligibleWagesPaise: bonus.bonusEligibleWagesPaise,
        bonusPercent: bonus.bonusPercent,
        bonusPaise: bonus.bonusPaise,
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
      ptEligible: pt.eligible,
      ptState: pt.state,
      ptSlabId: pt.slabApplied?.id || null,
      ptPaise: pt.ptPaise,
      lwfEligible: lwf.eligible,
      lwfState: lwf.state,
      lwfEmployeePaise: lwf.employeePaise,
      lwfEmployerPaise: lwf.employerPaise,
      bonusEligible: bonus.eligible,
      bonusPaise: bonus.bonusPaise,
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
        reason: `Recalculated PF/ESIC/PT/LWF for employee ${emp.employeeCode} (${periodYear}-${periodMonth}): PF ₹${(pf.employeePaise / 100).toFixed(2)}, ESIC ₹${(esic.employeePaise / 100).toFixed(2)}, PT ₹${(pt.ptPaise / 100).toFixed(2)}, LWF ₹${(lwf.employeePaise / 100).toFixed(2)}`,
        ipAddress: meta?.ipAddress,
        userAgent: meta?.userAgent,
        beforeState: {
          pfEmployeePaise: existingCalc.pfEmployeePaise,
          esicEmployeePaise: existingCalc.esicEmployeePaise,
          ptPaise: existingCalc.ptPaise,
          lwfEmployeePaise: existingCalc.lwfEmployeePaise,
        },
        afterState: {
          pfEmployeePaise: pf.employeePaise,
          esicEmployeePaise: esic.employeePaise,
          ptPaise: pt.ptPaise,
          lwfEmployeePaise: lwf.employeePaise,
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
        reason: `Calculated PF/ESIC/PT/LWF for employee ${emp.employeeCode} (${periodYear}-${periodMonth}): PF ₹${(pf.employeePaise / 100).toFixed(2)}, ESIC ₹${(esic.employeePaise / 100).toFixed(2)}, PT ₹${(pt.ptPaise / 100).toFixed(2)}, LWF ₹${(lwf.employeePaise / 100).toFixed(2)}`,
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
      pt,
      lwf,
      bonus,
      ptPaise: pt.ptPaise,
      lwfEmployeePaise: lwf.employeePaise,
      lwfEmployerPaise: lwf.employerPaise,
      bonusPaise: bonus.bonusPaise,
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
        pt: {
          eligible: Boolean(c.ptEligible),
          state: c.ptState || "GUJARAT",
          grossPaise: c.grossEarningsPaise,
          slabApplied: null,
          ptPaise: c.ptPaise || 0,
        },
        lwf: {
          eligible: Boolean(c.lwfEligible),
          state: c.lwfState || "GUJARAT",
          isContributionMonth: (c.lwfEmployeePaise || 0) > 0,
          employeePaise: c.lwfEmployeePaise || 0,
          employerPaise: c.lwfEmployerPaise || 0,
          totalContributionPaise: (c.lwfEmployeePaise || 0) + (c.lwfEmployerPaise || 0),
        },
        bonus: {
          eligible: Boolean(c.bonusEligible),
          annualWorkingDays: c.totalPayableDays,
          bonusEligibleWagesPaise: Math.min(c.basicEarnedPaise, 700000),
          bonusPercent: 8.33,
          bonusPaise: c.bonusPaise || 0,
        },
        ptPaise: c.ptPaise || 0,
        lwfEmployeePaise: c.lwfEmployeePaise || 0,
        lwfEmployerPaise: c.lwfEmployerPaise || 0,
        bonusPaise: c.bonusPaise || 0,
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

    let ptEligibleCount = 0;
    let ptDeductionTotal = 0;

    let lwfEligibleCount = 0;
    let lwfEmployeeTotal = 0;
    let lwfEmployerTotal = 0;

    let bonusEligibleCount = 0;
    let bonusTotal = 0;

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

      if (r.pt?.eligible) {
        ptEligibleCount += 1;
        ptDeductionTotal += r.pt.ptPaise || 0;
      }

      if (r.lwf?.eligible) {
        lwfEligibleCount += 1;
        lwfEmployeeTotal += r.lwf.employeePaise || 0;
        lwfEmployerTotal += r.lwf.employerPaise || 0;
      }

      if (r.bonus?.eligible) {
        bonusEligibleCount += 1;
        bonusTotal += r.bonus.bonusPaise || 0;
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
      pt: {
        totalEligibleEmployees: ptEligibleCount,
        totalDeductionPaise: ptDeductionTotal,
      },
      lwf: {
        totalEligibleEmployees: lwfEligibleCount,
        totalEmployeePaise: lwfEmployeeTotal,
        totalEmployerPaise: lwfEmployerTotal,
      },
      bonus: {
        totalEligibleEmployees: bonusEligibleCount,
        totalBonusPaise: bonusTotal,
      },
      totalEmployeeDeductionsPaise: totalEmployeeDeductions,
      totalEmployerContributionsPaise: totalEmployerContributions,
      totalGrossEarningsPaise: totalGrossEarnings,
      totalNetSalaryPaise: totalNetSalary,
    };
  }
}
