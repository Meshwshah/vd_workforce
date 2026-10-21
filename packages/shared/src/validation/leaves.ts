import { z } from "zod";

export const LeaveApplySchema = z
  .object({
    leaveType: z.enum(["CASUAL", "SICK", "EARNED", "UNPAID"], {
      errorMap: () => ({
        message: "Leave type must be 'CASUAL', 'SICK', 'EARNED', or 'UNPAID'",
      }),
    }),
    startDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "Start date must be in YYYY-MM-DD format"),
    endDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "End date must be in YYYY-MM-DD format"),
    daysCount: z
      .number({ required_error: "daysCount is required" })
      .positive("Days count must be greater than zero")
      .max(90, "Leave request cannot exceed 90 days in a single submission"),
    reason: z
      .string({ required_error: "Reason is required" })
      .trim()
      .min(3, "Reason must be at least 3 characters")
      .max(500, "Reason cannot exceed 500 characters"),
  })
  .refine((data) => data.startDate <= data.endDate, {
    message: "Start date must be on or before end date",
    path: ["startDate"],
  });

export type LeaveApplyInput = z.infer<typeof LeaveApplySchema>;

export const LeaveQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  status: z
    .enum(["ALL", "PENDING", "APPROVED", "REJECTED", "CANCELLED"])
    .default("ALL"),
  leaveType: z
    .enum(["ALL", "CASUAL", "SICK", "EARNED", "UNPAID"])
    .default("ALL"),
  employeeId: z.string().uuid().optional(),
  year: z.coerce.number().int().min(2020).max(2050).optional(),
  startDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  endDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
});

export type LeaveQueryInput = z.infer<typeof LeaveQuerySchema>;

export const LeaveDecisionSchema = z
  .object({
    action: z.enum(["APPROVE", "REJECT"]),
    rejectionReason: z.string().trim().min(3).max(500).optional(),
  })
  .refine(
    (data) => {
      if (data.action === "REJECT") {
        return !!data.rejectionReason && data.rejectionReason.length >= 3;
      }
      return true;
    },
    {
      message: "Rejection reason is mandatory when rejecting leave",
      path: ["rejectionReason"],
    },
  );

export type LeaveDecisionInput = z.infer<typeof LeaveDecisionSchema>;
