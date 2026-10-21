import { eq } from "drizzle-orm";
import {
  D1Client,
  bankTransferBatches,
  payrollRuns,
  payslips,
  employees,
} from "@vd/database";
import {
  AuthContext,
  BankTransferBatchRecord,
  BankTransferBeneficiaryItem,
  BankTransferBatchGenerateInput,
  BankTransferBatchGenerateSchema,
} from "@vd/shared";
import { ValidationError, NotFoundError } from "../types";
import { AuditService } from "./audit.service";

export class BankTransferService {
  /**
   * Generates a corporate bank transfer batch file (NEFT/RTGS CSV or TXT layout)
   * for all workers in a finalized or locked payroll run.
   */
  public static async generateBatch(
    db: D1Client,
    rawInput: unknown,
    authContext: AuthContext,
    meta?: { requestId?: string; ipAddress?: string; userAgent?: string },
  ): Promise<{
    batch: BankTransferBatchRecord;
    beneficiaries: BankTransferBeneficiaryItem[];
    reconciliation: {
      isReconciled: boolean;
      batchTotalPaise: number;
      runTotalNetPaise: number;
      differencePaise: number;
    };
  }> {
    const parseResult = BankTransferBatchGenerateSchema.safeParse(rawInput);
    if (!parseResult.success) {
      throw new ValidationError(
        "Invalid bank transfer generate input: " +
          parseResult.error.errors.map((e) => e.message).join(", "),
      );
    }
    const input: BankTransferBatchGenerateInput = parseResult.data;

    const [run] = await db
      .select()
      .from(payrollRuns)
      .where(eq(payrollRuns.id, input.payrollRunId));
    if (!run) {
      throw new NotFoundError(`Payroll run ${input.payrollRunId} not found`);
    }

    // Fetch payslips with employee bank details
    const workerPayslips = await db
      .select({
        payslip: payslips,
        employeeCode: employees.employeeCode,
        fullName: employees.fullName,
        bankAccount: employees.bankAccountNumber,
        ifsc: employees.bankIfscCode,
      })
      .from(payslips)
      .innerJoin(employees, eq(payslips.employeeId, employees.id))
      .where(eq(payslips.payrollRunId, input.payrollRunId));

    if (workerPayslips.length === 0) {
      throw new ValidationError(`Payroll run ${input.payrollRunId} has no payslips generated`);
    }

    let batchTotalPaise = 0;
    const beneficiaries: BankTransferBeneficiaryItem[] = [];

    for (const w of workerPayslips) {
      const netPaise = w.payslip.netPayablePaise;
      if (netPaise <= 0) continue; // Skip zero net pay

      const accountNum = w.bankAccount || "0000000000";
      const ifsc = w.ifsc || "HDFC0000001";
      const netRupees = Number((netPaise / 100).toFixed(2));

      beneficiaries.push({
        beneficiaryName: w.fullName,
        accountNumber: accountNum,
        ifscCode: ifsc,
        amountPaise: netPaise,
        amountRupees: netRupees,
        employeeCode: w.employeeCode,
        narration: `SALARY VDWF ${w.employeeCode}`,
      });

      batchTotalPaise += netPaise;
    }

    // Generate Bank File Content
    let fileContent = "";
    const format = input.fileFormat || "CSV";

    if (format === "CSV") {
      const header = "RecordType,BeneficiaryName,AccountNumber,IFSCCode,AmountRupees,Narration,EmployeeCode,PaymentMode\n";
      const rows = beneficiaries.map((b) =>
        `NEFT,"${b.beneficiaryName.replace(/"/g, '""')}","${b.accountNumber}","${b.ifscCode}",${b.amountRupees.toFixed(2)},"${b.narration}","${b.employeeCode}",${input.paymentMode}`
      );
      fileContent = header + rows.join("\n");
    } else {
      // Formatted TXT / Fixed width layout
      const lines = beneficiaries.map((b, idx) =>
        `${String(idx + 1).padStart(5, "0")}|${input.paymentMode}|${b.accountNumber.padEnd(20, " ")}|${b.ifscCode.padEnd(11, " ")}|${b.amountRupees.toFixed(2).padStart(12, " ")}|${b.beneficiaryName.padEnd(40, " ")}|${b.narration}`
      );
      fileContent = lines.join("\n");
    }

    const batchId = crypto.randomUUID();
    const batchNumber = `BATCH-${new Date().toISOString().slice(0, 10).replace(/-/g, "")}-${Math.floor(1000 + Math.random() * 9000)}`;
    const nowIso = new Date().toISOString();

    await db.insert(bankTransferBatches).values({
      id: batchId,
      payrollRunId: input.payrollRunId,
      batchNumber,
      bankCode: input.bankCode || "HDFC",
      paymentMode: input.paymentMode || "NEFT",
      totalRecords: beneficiaries.length,
      totalAmountPaise: batchTotalPaise,
      fileFormat: format,
      fileContent,
      status: "GENERATED",
      generatedByUserId: authContext.userId,
      createdAt: nowIso,
      updatedAt: nowIso,
    });

    const runTotalNetPaise = run.totalNetPaise || 0;
    const differencePaise = Math.abs(batchTotalPaise - runTotalNetPaise);
    const isReconciled = differencePaise === 0;

    await AuditService.record(db, {
      actorUserId: authContext.userId,
      actorRole: authContext.role,
      action: "BANK_TRANSFER_BATCH_GENERATED",
      entityType: "BANK_TRANSFER_BATCH",
      entityId: batchId,
      reason: `Generated ${input.bankCode} ${input.paymentMode} batch ${batchNumber} for ${beneficiaries.length} workers (Total: ₹${(batchTotalPaise / 100).toFixed(2)})`,
      ipAddress: meta?.ipAddress,
      userAgent: meta?.userAgent,
      afterState: {
        batchNumber,
        totalRecords: beneficiaries.length,
        totalAmountPaise: batchTotalPaise,
        isReconciled,
      },
    });

    const [batch] = await db
      .select()
      .from(bankTransferBatches)
      .where(eq(bankTransferBatches.id, batchId));

    return {
      batch: batch as any,
      beneficiaries,
      reconciliation: {
        isReconciled,
        batchTotalPaise,
        runTotalNetPaise,
        differencePaise,
      },
    };
  }

  /**
   * Retrieves a bank transfer batch record by ID.
   */
  public static async getBatch(
    db: D1Client,
    batchId: string,
  ): Promise<BankTransferBatchRecord> {
    const [batch] = await db
      .select()
      .from(bankTransferBatches)
      .where(eq(bankTransferBatches.id, batchId));

    if (!batch) {
      throw new NotFoundError(`Bank transfer batch ${batchId} not found`);
    }

    return batch as any;
  }
}
