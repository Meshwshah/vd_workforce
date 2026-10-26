import { z } from "zod";
import { normalizePhone } from "./index";

export const CampusDriveStatusEnum = z.enum([
  "SCHEDULED",
  "ACTIVE",
  "COMPLETED",
  "CANCELLED",
]);

export const CampusDriveCreateSchema = z.object({
  title: z
    .string()
    .trim()
    .min(3, "Drive title must be at least 3 characters long")
    .max(200, "Drive title must not exceed 200 characters"),
  driveDate: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Drive date must be in YYYY-MM-DD format"),
  location: z.string().trim().max(200).nullable().optional(),
  status: CampusDriveStatusEnum.default("SCHEDULED").optional(),
});
export type CampusDriveCreateInput = z.infer<typeof CampusDriveCreateSchema>;

export const CampusDriveUpdateSchema = z.object({
  title: z
    .string()
    .trim()
    .min(3, "Drive title must be at least 3 characters long")
    .max(200)
    .optional(),
  driveDate: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Drive date must be in YYYY-MM-DD format")
    .optional(),
  location: z.string().trim().max(200).nullable().optional(),
  status: CampusDriveStatusEnum.optional(),
});
export type CampusDriveUpdateInput = z.infer<typeof CampusDriveUpdateSchema>;

export const CampusDriveQuerySchema = z.object({
  status: CampusDriveStatusEnum.optional(),
  search: z.string().trim().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
export type CampusDriveQueryInput = z.infer<typeof CampusDriveQuerySchema>;

export const InterviewStatusEnum = z.enum([
  "REGISTERED",
  "INTERVIEWED",
  "SELECTED",
  "REJECTED",
]);

export const JoiningStatusEnum = z.enum([
  "PENDING",
  "ONBOARDING",
  "JOINED",
  "DROPPED",
]);

export const CampusRegistrationUpdateSchema = z.object({
  interviewStatus: InterviewStatusEnum.optional(),
  joiningStatus: JoiningStatusEnum.optional(),
});
export type CampusRegistrationUpdateInput = z.infer<typeof CampusRegistrationUpdateSchema>;

export const StudentBulkImportRowSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, "Full name must be at least 2 characters long"),
  phone: z.string().transform((val, ctx) => {
    const normalized = normalizePhone(val);
    if (!normalized) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Invalid phone number format. Must be a valid 10-digit Indian mobile number.",
      });
      return z.NEVER;
    }
    return normalized;
  }),
  email: z.string().trim().email("Invalid email format").nullable().optional(),
  qualification: z.string().trim().max(100).nullable().optional(),
  trade: z
    .string()
    .trim()
    .min(2, "Trade is required and must be at least 2 characters long"),
  experienceYears: z.coerce.number().int().min(0).default(0),
});
export type StudentBulkImportRow = z.infer<typeof StudentBulkImportRowSchema>;

export interface StudentBulkImportPreview {
  totalRows: number;
  validCount: number;
  invalidCount: number;
  duplicateCount: number;
  validRows: Array<StudentBulkImportRow & { rowNumber: number }>;
  invalidRows: Array<{ rowNumber: number; rawText: string; error: string }>;
  duplicateRows: Array<{ rowNumber: number; phone: string; reason: string }>;
  canCommit: boolean;
}

export interface StudentBulkImportCommitResult {
  driveId: string;
  importedCount: number;
  registeredCount: number;
  skippedCount: number;
}
