import { eq, desc, and } from "drizzle-orm";
import {
  D1Client,
  payrollConfigurations,
  salaryStructures,
  employees,
} from "@vd/database";
import {
  AuthContext,
  PayrollConfigurationRecord,
  SalaryStructureRecord,
  PayrollConfigUpdateSchema,
  SalaryStructureCreateSchema,
} from "@vd/shared";
import { ValidationError, NotFoundError } from "../types";
import { AuditService } from "./audit.service";

export class PayrollService {
  /**
   * Retrieves active global/default payroll configuration, or initializes default if missing.
   */
  public static async getPayrollConfig(db: D1Client): Promise<PayrollConfigurationRecord> {
    const existing = await db
      .select()
      .from(payrollConfigurations)
      .where(eq(payrollConfigurations.isDefault, true))
      .limit(1);

    if (existing.length > 0) {
      const row = existing[0]!;
      return {
        id: row.id,
        name: row.name,
        payCycleStartDay: row.payCycleStartDay,
        payCycleEndDay: row.payCycleEndDay,
        payableDaysMode: row.payableDaysMode as any,
        workHoursPerDay: row.workHoursPerDay,
        otMultiplier: row.otMultiplier,
        pfEmployeePercent: row.pfEmployeePercent,
        pfEmployerPercent: row.pfEmployerPercent,
        pfWageCeilingPaise: row.pfWageCeilingPaise,
        esicEmployeePercent: row.esicEmployeePercent,
        esicEmployerPercent: row.esicEmployerPercent,
        esicWageCeilingPaise: row.esicWageCeilingPaise,
        ptSlabsJson: row.ptSlabsJson,
        lwfSettingsJson: row.lwfSettingsJson,
        isDefault: Boolean(row.isDefault),
        updatedByUserId: row.updatedByUserId,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
      };
    }

    // Initialize default payroll policy
    const nowIso = new Date().toISOString();
    const defaultConfig = {
      id: "default-payroll-config",
      name: "Standard Operational Policy",
      payCycleStartDay: 1,
      payCycleEndDay: 31,
      payableDaysMode: "CALENDAR_DAYS",
      workHoursPerDay: 8.0,
      otMultiplier: 2.0,
      pfEmployeePercent: 12.0,
      pfEmployerPercent: 12.0,
      pfWageCeilingPaise: 1500000, // ₹15,000 ceiling
      esicEmployeePercent: 0.75,
      esicEmployerPercent: 3.25,
      esicWageCeilingPaise: 2100000, // ₹21,000 ceiling
      ptSlabsJson: "[]",
      lwfSettingsJson: "{}",
      isDefault: true,
      updatedByUserId: null,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    await db.insert(payrollConfigurations).values(defaultConfig);

    return {
      ...defaultConfig,
      payableDaysMode: "CALENDAR_DAYS",
      isDefault: true,
    };
  }

  /**
   * Updates payroll configuration with audit logging.
   */
  public static async updatePayrollConfig(
    db: D1Client,
    rawInput: unknown,
    authContext: AuthContext,
    meta: { requestId: string; ipAddress?: string; userAgent?: string },
  ): Promise<PayrollConfigurationRecord> {
    const parseResult = PayrollConfigUpdateSchema.safeParse(rawInput);
    if (!parseResult.success) {
      throw new ValidationError(
        "Invalid payroll configuration parameters: " +
          parseResult.error.errors.map((e) => `${e.path.join(".")}: ${e.message}`).join(", "),
        parseResult.error.flatten(),
      );
    }
    const input = parseResult.data;

    const currentConfig = await this.getPayrollConfig(db);
    const nowIso = new Date().toISOString();

    const updatePayload: Record<string, any> = {
      ...input,
      updatedByUserId: authContext.userId,
      updatedAt: nowIso,
    };

    await db
      .update(payrollConfigurations)
      .set(updatePayload)
      .where(eq(payrollConfigurations.id, currentConfig.id));

    const updated = await this.getPayrollConfig(db);

    await AuditService.record(db, {
      actorUserId: authContext.userId,
      actorRole: authContext.role,
      action: "PAYROLL_CONFIG_UPDATED",
      entityType: "PAYROLL_CONFIGURATION",
      entityId: currentConfig.id,
      reason: `Updated payroll policy: pay cycle ${updated.payCycleStartDay}-${updated.payCycleEndDay}, PF: ${updated.pfEmployeePercent}%, ESIC: ${updated.esicEmployeePercent}%, OT: ${updated.otMultiplier}x`,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      beforeState: currentConfig,
      afterState: updated,
    });

    return updated;
  }

  /**
   * Retrieves salary structure history and active structure for an employee in Employee Master.
   */
  public static async getEmployeeSalaryStructure(
    db: D1Client,
    employeeId: string,
    _authContext: AuthContext,
  ): Promise<{ activeStructure: SalaryStructureRecord | null; history: SalaryStructureRecord[] }> {
    const empExists = await db
      .select({ id: employees.id })
      .from(employees)
      .where(eq(employees.id, employeeId));

    if (empExists.length === 0) {
      throw new NotFoundError(`Employee with ID ${employeeId} not found`);
    }

    const rows = await db
      .select()
      .from(salaryStructures)
      .where(eq(salaryStructures.employeeId, employeeId))
      .orderBy(desc(salaryStructures.effectiveFrom), desc(salaryStructures.createdAt));

    const records: SalaryStructureRecord[] = rows.map((r) => ({
      id: r.id,
      employeeId: r.employeeId,
      effectiveFrom: r.effectiveFrom,
      effectiveTo: r.effectiveTo,
      baseSalaryPaise: r.baseSalaryPaise,
      hraPaise: r.hraPaise ?? 0,
      conveyancePaise: r.conveyancePaise ?? 0,
      specialAllowancePaise: r.specialAllowancePaise ?? 0,
      grossSalaryPaise: r.grossSalaryPaise,
      pfApplicable: Boolean(r.pfApplicable),
      esicApplicable: Boolean(r.esicApplicable),
      ptApplicable: Boolean(r.ptApplicable),
      status: r.status as "ACTIVE" | "SUPERSEDED",
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
    }));

    const activeStructure = records.find((r) => r.status === "ACTIVE") || null;

    return {
      activeStructure,
      history: records,
    };
  }

  /**
   * Assigns or updates salary structure for an employee in Employee Master.
   * Preserves Lifelong Employee Master Invariant (no clientCompanyId on employee).
   * Supersedes previous active structure with audit trail.
   */
  public static async assignSalaryStructure(
    db: D1Client,
    employeeId: string,
    rawInput: unknown,
    authContext: AuthContext,
    meta: { requestId: string; ipAddress?: string; userAgent?: string },
  ): Promise<SalaryStructureRecord> {
    const parseResult = SalaryStructureCreateSchema.safeParse(rawInput);
    if (!parseResult.success) {
      throw new ValidationError(
        "Invalid salary structure parameters: " +
          parseResult.error.errors.map((e) => `${e.path.join(".")}: ${e.message}`).join(", "),
        parseResult.error.flatten(),
      );
    }
    const input = parseResult.data;

    const [emp] = await db
      .select()
      .from(employees)
      .where(eq(employees.id, employeeId));

    if (!emp) {
      throw new NotFoundError(`Employee with ID ${employeeId} not found`);
    }

    const hra = input.hraPaise ?? 0;
    const conveyance = input.conveyancePaise ?? 0;
    const specialAllowance = input.specialAllowancePaise ?? 0;
    const grossSalaryPaise = input.baseSalaryPaise + hra + conveyance + specialAllowance;

    const nowIso = new Date().toISOString();
    const structureId = crypto.randomUUID();

    // 1. Supersede any existing ACTIVE structure
    const activeExisting = await db
      .select()
      .from(salaryStructures)
      .where(and(eq(salaryStructures.employeeId, employeeId), eq(salaryStructures.status, "ACTIVE")));

    for (const old of activeExisting) {
      await db
        .update(salaryStructures)
        .set({
          status: "SUPERSEDED",
          effectiveTo: input.effectiveFrom,
          updatedAt: nowIso,
        })
        .where(eq(salaryStructures.id, old.id));
    }

    // 2. Insert new ACTIVE structure
    const newRecord = {
      id: structureId,
      employeeId,
      effectiveFrom: input.effectiveFrom,
      effectiveTo: null,
      baseSalaryPaise: input.baseSalaryPaise,
      hraPaise: hra,
      conveyancePaise: conveyance,
      specialAllowancePaise: specialAllowance,
      grossSalaryPaise,
      pfApplicable: input.pfApplicable,
      esicApplicable: input.esicApplicable,
      ptApplicable: input.ptApplicable,
      status: "ACTIVE",
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    await db.insert(salaryStructures).values(newRecord);

    await AuditService.record(db, {
      actorUserId: authContext.userId,
      actorRole: authContext.role,
      action: "SALARY_STRUCTURE_ASSIGNED",
      entityType: "EMPLOYEE",
      entityId: employeeId,
      reason: `Assigned new salary structure effective ${input.effectiveFrom}: Base ₹${(input.baseSalaryPaise / 100).toFixed(2)}, Gross ₹${(grossSalaryPaise / 100).toFixed(2)}`,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      afterState: newRecord,
    });

    return {
      ...newRecord,
      status: "ACTIVE",
    };
  }
}
