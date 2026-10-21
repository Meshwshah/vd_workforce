import { z } from "zod";

export const PayrollConfigUpdateSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  payCycleStartDay: z.number().int().min(1).max(31).optional(),
  payCycleEndDay: z.number().int().min(1).max(31).optional(),
  payableDaysMode: z.enum(["CALENDAR_DAYS", "FIXED_26", "FIXED_30"]).optional(),
  workHoursPerDay: z.number().min(1).max(24).optional(),
  otMultiplier: z.number().min(1).max(5).optional(),
  pfEmployeePercent: z.number().min(0).max(50).optional(),
  pfEmployerPercent: z.number().min(0).max(50).optional(),
  pfWageCeilingPaise: z.number().int().min(0).optional(),
  esicEmployeePercent: z.number().min(0).max(50).optional(),
  esicEmployerPercent: z.number().min(0).max(50).optional(),
  esicWageCeilingPaise: z.number().int().min(0).optional(),
  ptSlabsJson: z.string().optional().nullable(),
  lwfSettingsJson: z.string().optional().nullable(),
});

export type PayrollConfigUpdateInput = z.infer<typeof PayrollConfigUpdateSchema>;

export const SalaryStructureCreateSchema = z.object({
  effectiveFrom: z
    .string({ required_error: "Effective from date is required" })
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Effective from date must be in YYYY-MM-DD format"),
  baseSalaryPaise: z
    .number({ required_error: "Base salary in paise is required" })
    .int("Base salary must be an integer paise amount")
    .positive("Base salary must be greater than zero"),
  hraPaise: z
    .number()
    .int("HRA must be an integer paise amount")
    .min(0, "HRA cannot be negative")
    .default(0),
  conveyancePaise: z
    .number()
    .int("Conveyance must be an integer paise amount")
    .min(0, "Conveyance cannot be negative")
    .default(0),
  specialAllowancePaise: z
    .number()
    .int("Special allowance must be an integer paise amount")
    .min(0, "Special allowance cannot be negative")
    .default(0),
  pfApplicable: z.boolean().default(true),
  esicApplicable: z.boolean().default(true),
  ptApplicable: z.boolean().default(true),
});

export type SalaryStructureCreateInput = z.infer<typeof SalaryStructureCreateSchema>;

export const PayrollEarningsCalculateSchema = z.object({
  employeeId: z.string().uuid("Invalid employee UUID").optional(),
  periodMonth: z.coerce.number().int().min(1).max(12),
  periodYear: z.coerce.number().int().min(2020).max(2100),
});

export type PayrollEarningsCalculateInput = z.infer<typeof PayrollEarningsCalculateSchema>;
