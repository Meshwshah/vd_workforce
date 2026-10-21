import { z } from "zod";

export const SupervisorAssignmentInputSchema = z
  .object({
    supervisorUserId: z.string().min(1, "Supervisor User ID is required"),
    clientCompanyId: z.string().min(1, "Client Company ID is required"),
    siteId: z.string().min(1, "Site ID is required"),
    shiftId: z.string().nullable().optional(),
    startDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "Start date must be in YYYY-MM-DD format"),
    endDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "End date must be in YYYY-MM-DD format")
      .nullable()
      .optional(),
    notes: z.string().max(500, "Notes cannot exceed 500 characters").nullable().optional(),
  })
  .refine(
    (data) => {
      if (data.endDate && data.startDate) {
        return data.endDate >= data.startDate;
      }
      return true;
    },
    {
      message: "End date must be on or after start date",
      path: ["endDate"],
    },
  );

export const SupervisorAssignmentRevokeInputSchema = z.object({
  reason: z.string().min(3, "Revocation reason must be at least 3 characters").max(500),
});

export const SupervisorAssignmentQueryInputSchema = z.object({
  clientCompanyId: z.string().optional(),
  siteId: z.string().optional(),
  supervisorUserId: z.string().optional(),
  status: z.enum(["ACTIVE", "REVOKED", "EXPIRED"]).optional(),
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(100).optional().default(20),
});

export const SupervisorBreakIntervalSchema = z
  .object({
    startTime: z.string().datetime({ message: "Break start time must be a valid ISO-8601 timestamp" }),
    endTime: z.string().datetime({ message: "Break end time must be a valid ISO-8601 timestamp" }),
    reason: z.string().max(255).optional(),
  })
  .refine(
    (data) => new Date(data.endTime).getTime() > new Date(data.startTime).getTime(),
    {
      message: "Break end time must be after break start time",
      path: ["endTime"],
    },
  );

export const SupervisorAttendanceWorkerSubmissionSchema = z
  .object({
    employeeId: z.string().min(1, "Employee ID is required"),
    inTime: z.string().datetime({ message: "In time must be a valid ISO-8601 timestamp" }),
    outTime: z.string().datetime({ message: "Out time must be a valid ISO-8601 timestamp" }),
    status: z.enum(["PRESENT", "HALF_DAY", "ABSENT"]).optional(),
    breaks: z.array(SupervisorBreakIntervalSchema).optional(),
    correctionReason: z.string().max(500).optional(),
  })
  .refine(
    (data) => new Date(data.outTime).getTime() > new Date(data.inTime).getTime(),
    {
      message: "Punch OUT time must be after punch IN time",
      path: ["outTime"],
    },
  );

export const SupervisorAttendanceSubmitInputSchema = z.object({
  siteId: z.string().min(1, "Site ID is required"),
  shiftId: z.string().optional(),
  attendanceDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Attendance date must be in YYYY-MM-DD format"),
  idempotencyKey: z.string().optional(),
  records: z
    .array(SupervisorAttendanceWorkerSubmissionSchema)
    .min(1, "At least one employee attendance record is required"),
});

export const SupervisorRosterQuerySchema = z.object({
  siteId: z.string().optional(),
  shiftId: z.string().optional(),
  attendanceDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Attendance date must be in YYYY-MM-DD format")
    .optional(),
});
