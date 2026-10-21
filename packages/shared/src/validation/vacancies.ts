import { z } from "zod";

export const VacancyRequestCreateSchema = z.object({
  clientCompanyId: z.string().uuid("Invalid client company UUID").optional(),
  siteId: z.string().uuid("Invalid worksite UUID"),
  trade: z
    .string({ required_error: "Trade/skill designation is required" })
    .trim()
    .min(2, "Trade must be at least 2 characters")
    .max(100, "Trade cannot exceed 100 characters"),
  requiredCount: z
    .number({ required_error: "Required worker count is required" })
    .int("Worker count must be an integer")
    .positive("Required worker count must be at least 1")
    .max(500, "Cannot request more than 500 workers in a single requisition"),
  experienceYears: z.number().min(0).max(40).optional().nullable(),
  requestedStartDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Start date must be in YYYY-MM-DD format")
    .optional()
    .default(() => new Date().toISOString().split("T")[0]!),
  urgency: z.enum(["LOW", "NORMAL", "STANDARD", "HIGH", "CRITICAL"]).default("STANDARD"),
  notes: z.string().trim().max(1000, "Notes cannot exceed 1000 characters").optional().nullable(),
});

export type VacancyRequestCreateInput = z.infer<typeof VacancyRequestCreateSchema>;

export const VacancyQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  status: z
    .enum(["ALL", "OPEN", "IN_REVIEW", "IN_PROGRESS", "FULFILLING", "FULFILLED", "CANCELLED"])
    .default("ALL"),
  clientCompanyId: z.string().uuid().optional(),
  siteId: z.string().uuid().optional(),
  trade: z.string().optional(),
});

export type VacancyQueryInput = z.infer<typeof VacancyQuerySchema>;

export const VacancyStatusUpdateSchema = z.object({
  status: z.enum(["OPEN", "IN_REVIEW", "IN_PROGRESS", "FULFILLING", "FULFILLED", "CANCELLED"]),
  fulfilledCount: z.number().int().min(0).optional(),
  notes: z.string().trim().max(1000).optional().nullable(),
});

export type VacancyStatusUpdateInput = z.infer<typeof VacancyStatusUpdateSchema>;
