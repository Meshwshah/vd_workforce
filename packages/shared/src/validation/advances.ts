import { z } from "zod";

export const EmployeeAdvanceCreateSchema = z.object({
  employeeId: z.string().min(1, "Employee ID is required"),
  advanceAmountPaise: z
    .number()
    .int("Advance amount must be integer paise")
    .positive("Advance amount must be greater than zero"),
  disbursementDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Disbursement date must be in YYYY-MM-DD format"),
  purpose: z.string().trim().max(255).optional().nullable(),
  installmentCount: z
    .number()
    .int("Installment count must be an integer")
    .min(1, "Must have at least 1 installment")
    .max(24, "Maximum 24 installments permitted")
    .default(1),
  installmentAmountPaise: z
    .number()
    .int("Installment amount must be integer paise")
    .positive("Installment amount must be positive")
    .optional(),
  notes: z.string().trim().max(500).optional().nullable(),
});

export type EmployeeAdvanceCreateInput = z.infer<typeof EmployeeAdvanceCreateSchema>;

export const EmployeeAdvanceStatusUpdateSchema = z.object({
  status: z.enum(["PENDING_APPROVAL", "ACTIVE", "PAUSED", "FULLY_RECOVERED", "CANCELLED"]),
  notes: z.string().trim().max(500).optional().nullable(),
});

export type EmployeeAdvanceStatusUpdateInput = z.infer<typeof EmployeeAdvanceStatusUpdateSchema>;

export const PayrollDeductionCreateSchema = z.object({
  employeeId: z.string().min(1, "Employee ID is required"),
  deductionCategory: z.enum([
    "UNIFORM",
    "PPE_SAFETY_GEAR",
    "MESS_CANTEEN",
    "ACCOMMODATION",
    "TRANSPORT",
    "DISCIPLINARY_FINE",
    "OTHER",
  ]),
  title: z.string().trim().min(2, "Title is required").max(100),
  amountPaise: z
    .number()
    .int("Amount must be integer paise")
    .positive("Amount must be greater than zero"),
  effectivePeriodId: z.string().optional().nullable(),
  effectiveMonth: z.number().int().min(1).max(12).optional().nullable(),
  effectiveYear: z.number().int().min(2020).max(2100).optional().nullable(),
  notes: z.string().trim().max(500).optional().nullable(),
});

export type PayrollDeductionCreateInput = z.infer<typeof PayrollDeductionCreateSchema>;
