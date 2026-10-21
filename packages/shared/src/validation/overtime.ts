import { z } from "zod";

/**
 * Validation schema for calculating overtime from attendance
 */
export const OvertimeCalculateSchema = z.object({
  employeeId: z.string().uuid("Invalid Employee ID format"),
  attendanceRecordId: z.string().uuid("Invalid Attendance Record ID format").optional().nullable(),
  overtimeDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Date must follow YYYY-MM-DD format"),
  actualWorkMinutes: z.number().int().min(0).max(1440).optional(),
  scheduledMinutes: z.number().int().min(0).max(1440).optional(),
  hourlyRatePaise: z.number().int().min(0).optional(),
  rateMultiplier: z.number().min(1.0).max(4.0).default(2.0),
  notes: z.string().max(500).optional().nullable(),
});

export type OvertimeCalculateInput = z.infer<typeof OvertimeCalculateSchema>;

/**
 * Query filters schema for listing overtime records
 */
export const OvertimeQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  status: z.enum(["ALL", "PENDING", "APPROVED", "REJECTED"]).optional().default("ALL"),
  clientCompanyId: z.string().uuid().optional(),
  siteId: z.string().uuid().optional(),
  employeeId: z.string().uuid().optional(),
  startDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Start date must follow YYYY-MM-DD format")
    .optional(),
  endDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "End date must follow YYYY-MM-DD format")
    .optional(),
  sortBy: z
    .enum(["overtimeDate", "otHours", "estimatedPayPaise", "createdAt", "status"])
    .optional()
    .default("overtimeDate"),
  sortOrder: z.enum(["asc", "desc"]).optional().default("desc"),
});

export type OvertimeQueryInput = z.infer<typeof OvertimeQuerySchema>;

/**
 * Schema for single overtime approval
 */
export const OvertimeApprovalSchema = z.object({
  notes: z.string().max(500).optional().nullable(),
  verifiedOtHours: z.number().min(0.25).max(24.0).optional(),
});

export type OvertimeApprovalInput = z.infer<typeof OvertimeApprovalSchema>;

/**
 * Schema for overtime rejection with mandatory reason
 */
export const OvertimeRejectionSchema = z.object({
  rejectionReason: z
    .string({ required_error: "Rejection reason is mandatory" })
    .trim()
    .min(3, "Rejection reason must be at least 3 characters")
    .max(500, "Rejection reason must not exceed 500 characters"),
});

export type OvertimeRejectionInput = z.infer<typeof OvertimeRejectionSchema>;

/**
 * Schema for batch overtime approval
 */
export const OvertimeBatchApprovalSchema = z.object({
  requestIds: z
    .array(z.string().uuid("Invalid Request ID"))
    .min(1, "At least one overtime request ID must be selected")
    .max(100, "Cannot batch approve more than 100 requests in a single transaction"),
  notes: z.string().max(500).optional().nullable(),
});

export type OvertimeBatchApprovalInput = z.infer<typeof OvertimeBatchApprovalSchema>;
