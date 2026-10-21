import { z } from "zod";

export const PayrollRunCreateSchema = z.object({
  payrollPeriodId: z.string().uuid("Invalid payroll period ID"),
  clientCompanyId: z.string().uuid("Invalid client company ID").optional().nullable(),
  runType: z.enum(["REGULAR", "SUPPLEMENTARY", "REVERSAL"]).default("REGULAR").optional(),
  notes: z.string().trim().max(500).optional().nullable(),
});

export type PayrollRunCreateInput = z.infer<typeof PayrollRunCreateSchema>;

export const PayrollRunLifecycleActionSchema = z.object({
  action: z.enum(["SUBMIT_FOR_APPROVAL", "APPROVE", "REJECT", "FINALIZE", "LOCK", "RERUN"]),
  reason: z.string().trim().max(500).optional().nullable(),
});

export type PayrollRunLifecycleActionInput = z.infer<typeof PayrollRunLifecycleActionSchema>;

export const BankTransferBatchGenerateSchema = z.object({
  payrollRunId: z.string().uuid("Invalid payroll run ID"),
  bankCode: z.enum(["HDFC", "ICICI", "SBI", "GENERIC_NEFT"]).default("HDFC"),
  paymentMode: z.enum(["NEFT", "RTGS", "INTERNAL_TRANSFER"]).default("NEFT"),
  fileFormat: z.enum(["CSV", "TXT"]).default("CSV"),
});

export type BankTransferBatchGenerateInput = z.infer<typeof BankTransferBatchGenerateSchema>;
