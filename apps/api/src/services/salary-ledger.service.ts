import { eq, and } from "drizzle-orm";
import {
  D1Client,
  salaryLedgerEntries,
  employees,
} from "@vd/database";
import {
  SalaryLedgerEntryRecord,
  LedgerEntryType,
  LedgerComponentType,
} from "@vd/shared";

export interface LedgerCreationItem {
  employeeId: string;
  clientCompanyId?: string | null;
  entryType: LedgerEntryType;
  componentType: LedgerComponentType;
  componentName: string;
  amountPaise: number;
  referenceId?: string | null;
  notes?: string | null;
}

export class SalaryLedgerService {
  /**
   * Records a batch of salary ledger entries for a payroll run and period.
   */
  public static async recordEntries(
    db: D1Client,
    payrollRunId: string,
    payrollPeriodId: string,
    effectiveDate: string,
    items: LedgerCreationItem[],
  ): Promise<void> {
    const nowIso = new Date().toISOString();

    for (const item of items) {
      if (item.amountPaise <= 0) continue; // Skip zero-value entries

      await db.insert(salaryLedgerEntries).values({
        id: crypto.randomUUID(),
        payrollRunId,
        payrollPeriodId,
        employeeId: item.employeeId,
        clientCompanyId: item.clientCompanyId || null,
        entryType: item.entryType,
        componentType: item.componentType,
        componentName: item.componentName,
        amountPaise: item.amountPaise,
        effectiveDate,
        referenceId: item.referenceId || null,
        notes: item.notes || null,
        createdAt: nowIso,
      });
    }
  }

  /**
   * Retrieves all ledger entries for a payroll run with employee details.
   */
  public static async getRunLedger(
    db: D1Client,
    payrollRunId: string,
    options?: { employeeId?: string; entryType?: LedgerEntryType },
  ): Promise<SalaryLedgerEntryRecord[]> {
    const conditions = [eq(salaryLedgerEntries.payrollRunId, payrollRunId)];
    if (options?.employeeId) {
      conditions.push(eq(salaryLedgerEntries.employeeId, options.employeeId));
    }
    if (options?.entryType) {
      conditions.push(eq(salaryLedgerEntries.entryType, options.entryType));
    }

    const rows = await db
      .select({
        ledger: salaryLedgerEntries,
        employeeCode: employees.employeeCode,
        fullName: employees.fullName,
      })
      .from(salaryLedgerEntries)
      .leftJoin(employees, eq(salaryLedgerEntries.employeeId, employees.id))
      .where(and(...conditions))
      .orderBy(salaryLedgerEntries.employeeId, salaryLedgerEntries.entryType);

    return rows.map((r) => ({
      id: r.ledger.id,
      payrollRunId: r.ledger.payrollRunId,
      payrollPeriodId: r.ledger.payrollPeriodId,
      employeeId: r.ledger.employeeId,
      employeeCode: r.employeeCode ?? undefined,
      employeeName: r.fullName ?? undefined,
      clientCompanyId: r.ledger.clientCompanyId,
      entryType: r.ledger.entryType as LedgerEntryType,
      componentType: r.ledger.componentType as LedgerComponentType,
      componentName: r.ledger.componentName,
      amountPaise: r.ledger.amountPaise,
      effectiveDate: r.ledger.effectiveDate,
      referenceId: r.ledger.referenceId,
      notes: r.ledger.notes,
      createdAt: r.ledger.createdAt,
    }));
  }

  /**
   * Pure mathematical reconciliation of a run's salary ledger.
   * Asserts: Total Earnings - Total Statutory Deductions - Total Other Deductions = Total Net Pay.
   */
  public static async reconcileRunLedger(
    db: D1Client,
    payrollRunId: string,
  ): Promise<{
    isBalanced: boolean;
    totalEarningsPaise: number;
    totalStatutoryDeductionsPaise: number;
    totalOtherDeductionsPaise: number;
    totalNetPayPaise: number;
    totalEmployerContributionsPaise: number;
    calculatedNetPaise: number;
    differencePaise: number;
    employeeCount: number;
  }> {
    const entries = await db
      .select()
      .from(salaryLedgerEntries)
      .where(eq(salaryLedgerEntries.payrollRunId, payrollRunId));

    let totalEarningsPaise = 0;
    let totalStatutoryDeductionsPaise = 0;
    let totalOtherDeductionsPaise = 0;
    let totalNetPayPaise = 0;
    let totalEmployerContributionsPaise = 0;
    const employeeIds = new Set<string>();

    for (const e of entries) {
      employeeIds.add(e.employeeId);
      switch (e.entryType) {
        case "EARNING":
          totalEarningsPaise += e.amountPaise;
          break;
        case "STATUTORY_DEDUCTION":
          totalStatutoryDeductionsPaise += e.amountPaise;
          break;
        case "OTHER_DEDUCTION":
          totalOtherDeductionsPaise += e.amountPaise;
          break;
        case "NET_PAY":
          totalNetPayPaise += e.amountPaise;
          break;
        case "EMPLOYER_CONTRIBUTION":
          totalEmployerContributionsPaise += e.amountPaise;
          break;
      }
    }

    const calculatedNetPaise =
      totalEarningsPaise - totalStatutoryDeductionsPaise - totalOtherDeductionsPaise;
    const differencePaise = calculatedNetPaise - totalNetPayPaise;
    const isBalanced = differencePaise === 0;

    return {
      isBalanced,
      totalEarningsPaise,
      totalStatutoryDeductionsPaise,
      totalOtherDeductionsPaise,
      totalNetPayPaise,
      totalEmployerContributionsPaise,
      calculatedNetPaise,
      differencePaise,
      employeeCount: employeeIds.size,
    };
  }
}
