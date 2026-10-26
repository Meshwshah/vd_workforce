import { z } from "zod";

/**
 * Punch Submission Schema for Mobile, Web & Field Punches (Days 19–21)
 */
export const PunchSubmissionSchema = z.object({
  employeeId: z.string().uuid().optional(), // Injected by auth context if employee
  siteId: z.string().uuid("Invalid worksite UUID"),
  punchType: z.enum(["IN", "OUT"], {
    errorMap: () => ({ message: "Punch type must be 'IN' or 'OUT'" }),
  }),
  punchMethod: z.enum(["GPS", "QR", "FACE", "BIOMETRIC"], {
    errorMap: () => ({ message: "Punch method must be 'GPS', 'QR', 'FACE', or 'BIOMETRIC'" }),
  }),
  latitude: z.number().min(-90).max(90).optional().nullable(),
  longitude: z.number().min(-180).max(180).optional().nullable(),
  qrNonce: z.string().min(8).optional().nullable(),
  faceImageBase64: z.string().min(50).optional().nullable(),
  deviceInfo: z.string().max(255).optional().nullable(),
  idempotencyKey: z.string().min(10).max(128).optional().nullable(),
  clientTimestamp: z.string().optional().nullable(),
});

export type PunchSubmissionInput = z.infer<typeof PunchSubmissionSchema>;

/**
 * Offline Punch Batch Sync Schema (Day 44)
 */
export const OfflinePunchSyncSchema = z.object({
  punches: z.array(PunchSubmissionSchema).min(1).max(50),
});

export type OfflinePunchSyncInput = z.infer<typeof OfflinePunchSyncSchema>;

/**
 * Client Punch Policy Update Schema (Day 19 Ops Admin)
 */
export const ClientPunchPolicyUpdateSchema = z.object({
  punchPolicy: z.enum(["GPS", "QR", "FACE", "BIOMETRIC"], {
    errorMap: () => ({ message: "Permitted punch policy must be 'GPS', 'QR', 'FACE', or 'BIOMETRIC'" }),
  }),
});

export type ClientPunchPolicyUpdateInput = z.infer<typeof ClientPunchPolicyUpdateSchema>;

/**
 * Attendance Query & Filtering Schema (Days 19, 23, 24)
 */
export const AttendanceQuerySchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be in YYYY-MM-DD format").optional(),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Start date must be in YYYY-MM-DD format").optional(),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "End date must be in YYYY-MM-DD format").optional(),
  clientCompanyId: z.string().uuid().optional(),
  siteId: z.string().uuid().optional(),
  shiftId: z.string().uuid().optional(),
  employeeId: z.string().uuid().optional(),
  status: z.enum(["ALL", "PRESENT", "ABSENT", "HALF_DAY", "ON_LEAVE", "WEEKLY_OFF", "HOLIDAY"]).optional(),
  isLate: z.enum(["true", "false"]).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export type AttendanceQueryInput = z.infer<typeof AttendanceQuerySchema>;

/**
 * Attendance Correction Schema (Day 24 Audited Ops Corrections)
 */
export const AttendanceCorrectionSchema = z.object({
  status: z.enum(["PRESENT", "ABSENT", "HALF_DAY", "ON_LEAVE", "WEEKLY_OFF", "HOLIDAY"]),
  firstInTime: z.string().datetime().optional().nullable(),
  lastOutTime: z.string().datetime().optional().nullable(),
  totalWorkMinutes: z.number().int().min(0).max(1440).optional(),
  isLate: z.boolean().optional(),
  lateMinutes: z.number().int().min(0).max(720).optional(),
  reason: z
    .string()
    .min(3, "Mandatory operational reason required (minimum 3 characters)")
    .max(500, "Reason must not exceed 500 characters"),
});

export type AttendanceCorrectionInput = z.infer<typeof AttendanceCorrectionSchema>;

/**
 * Biometric Device Registration Schema (Day 22)
 */
export const BiometricDeviceRegisterSchema = z.object({
  clientCompanyId: z.string().uuid("Invalid client company UUID"),
  siteId: z.string().uuid("Invalid worksite UUID"),
  deviceName: z.string().min(2, "Device name must be at least 2 characters").max(100),
  deviceSerial: z.string().min(3, "Device serial number must be at least 3 characters").max(100),
  deviceModel: z.string().min(2, "Device model must be at least 2 characters").max(50),
  apiKey: z.string().min(16, "Device integration key must be at least 16 characters"),
  ipAddress: z.string().max(45).optional().nullable(),
});

export type BiometricDeviceRegisterInput = z.infer<typeof BiometricDeviceRegisterSchema>;

/**
 * Biometric Punch Ingestion Payload Schema (Day 22 & 23)
 */
export const BiometricPunchIngestSchema = z.object({
  deviceSerial: z.string().min(3),
  apiKey: z.string().min(16),
  punches: z
    .array(
      z.object({
        eventId: z.string().min(1),
        biometricUserId: z.string().min(1),
        punchType: z.enum(["IN", "OUT"]),
        timestamp: z.string().datetime({ message: "Timestamp must be ISO-8601 string" }),
        rawLog: z.string().optional().nullable(),
      }),
    )
    .min(1, "Must contain at least 1 punch log entry")
    .max(500, "Maximum batch ingestion limit is 500 punch logs"),
});

export type BiometricPunchIngestInput = z.infer<typeof BiometricPunchIngestSchema>;

/**
 * Site Dynamic QR Generation Schema (Day 21)
 */
export const SiteQrGenerateSchema = z.object({
  siteId: z.string().uuid("Invalid worksite UUID"),
  validityMinutes: z.coerce.number().int().min(1).max(1440).default(60),
});

export type SiteQrGenerateInput = z.infer<typeof SiteQrGenerateSchema>;

/**
 * Face Punch Verification Submission Schema (Day 21 & 22)
 */
export const FacePunchVerificationSchema = z.object({
  siteId: z.string().uuid("Invalid worksite UUID"),
  punchType: z.enum(["IN", "OUT"]),
  faceImageBase64: z.string().min(100, "Face capture image base64 data required"),
  livenessPassed: z.boolean().default(true),
  confidenceScore: z.number().min(0).max(1).optional(),
});

export type FacePunchVerificationInput = z.infer<typeof FacePunchVerificationSchema>;
