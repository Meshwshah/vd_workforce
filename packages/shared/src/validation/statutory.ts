import { z } from "zod";

export const StatutoryCalculateSchema = z.object({
  periodMonth: z.coerce.number().int().min(1, "Month must be between 1 and 12").max(12, "Month must be between 1 and 12"),
  periodYear: z.coerce.number().int().min(2020, "Year must be 2020 or later").max(2100, "Year must be 2100 or earlier"),
  employeeId: z.string().uuid("Invalid employee UUID").optional(),
  clientCompanyId: z.string().uuid("Invalid client company UUID").optional(),
  options: z
    .object({
      forceRecalculate: z.boolean().default(false).optional(),
      roundingRule: z.enum(["ROUND_UP_RUPEE", "ROUND_HALF_UP_RUPEE", "NEAREST_PAISE"]).optional(),
    })
    .optional(),
});

export type StatutoryCalculateInputSchemaType = z.infer<typeof StatutoryCalculateSchema>;

export const StatutoryQuerySchema = z.object({
  periodMonth: z.coerce.number().int().min(1).max(12),
  periodYear: z.coerce.number().int().min(2020).max(2100),
  employeeId: z.string().uuid().optional(),
  clientCompanyId: z.string().uuid().optional(),
  page: z.coerce.number().int().min(1).default(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50).optional(),
});

export type StatutoryQueryInput = z.infer<typeof StatutoryQuerySchema>;
