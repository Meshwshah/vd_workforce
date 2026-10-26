import { z } from "zod";

export const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]{1}$/;
export const AADHAAR_REGEX = /^[2-9]{1}[0-9]{11}$/;
export const INDIAN_MOBILE_REGEX = /^[6-9]\d{9}$/;
export const GSTIN_REGEX =
  /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;
export const IFSC_REGEX = /^[A-Z]{4}0[A-Z0-9]{6}$/;
export const UAN_REGEX = /^\d{12}$/;
export const ESIC_REGEX = /^\d{17}$/;

/**
 * Normalizes Indian mobile numbers by stripping non-digits, country code (+91, 91), and leading zeros.
 * Returns valid 10-digit string if compliant with INDIAN_MOBILE_REGEX, otherwise null.
 */
export function normalizePhone(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let cleaned = raw.replace(/\D/g, "");
  if (cleaned.length === 12 && cleaned.startsWith("91")) {
    cleaned = cleaned.slice(2);
  } else if (cleaned.length === 11 && cleaned.startsWith("0")) {
    cleaned = cleaned.slice(1);
  }
  if (!INDIAN_MOBILE_REGEX.test(cleaned)) {
    return null;
  }
  return cleaned;
}

export const EmployeeOtpRequestSchema = z.object({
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
});

export const EmployeeOtpVerifySchema = z.object({
  phone: z.string().transform((val, ctx) => {
    const normalized = normalizePhone(val);
    if (!normalized) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Invalid phone number format.",
      });
      return z.NEVER;
    }
    return normalized;
  }),
  otp: z.string().regex(/^\d{6}$/, "OTP must be a 6-digit numeric code"),
});


// Role schema

export const EmployeePinSetupSchema = z
  .object({
    pin: z
      .string()
      .regex(/^\d{4,6}$/, "PIN must be a 4 to 6 digit numeric code"),
    confirmPin: z.string(),
  })
  .refine((data) => data.pin === data.confirmPin, {
    message: "PIN confirmation does not match",
    path: ["confirmPin"],
  });

export const EmployeePinVerifySchema = z.object({
  phone: z.string().transform((val, ctx) => {
    const normalized = normalizePhone(val);
    if (!normalized) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Invalid phone number format.",
      });
      return z.NEVER;
    }
    return normalized;
  }),
  pin: z
    .string()
    .regex(/^\d{4,6}$/, "PIN must be a 4 to 6 digit numeric code"),
});

export const RoleCreateSchema = z.object({
  id: z.string().uuid().optional(),
  name: z.string().min(2).max(50),
  description: z.string().max(255).optional(),
});

// User schema
export const UserCreateSchema = z.object({
  id: z.string().uuid().optional(),
  roleId: z.string().uuid(),
  clientCompanyId: z.string().uuid().nullable().optional(),
  instituteId: z.string().uuid().nullable().optional(),
  employeeId: z.string().uuid().nullable().optional(),
  email: z.string().email().max(255).nullable().optional(),
  phone: z
    .string()
    .regex(INDIAN_MOBILE_REGEX, "Must be a valid 10-digit Indian mobile number")
    .nullable()
    .optional(),
  status: z
    .enum(["ACTIVE", "INACTIVE", "SUSPENDED", "PENDING_VERIFICATION"])
    .default("ACTIVE"),
});

// Client Company schemas (Day 9 Foundation)
export const ClientCompanyBaseSchema = z.object({
  id: z.string().uuid().optional(),
  companyName: z.string().trim().min(2, "Company name must be at least 2 characters").max(255),
  tradeName: z.string().trim().max(255).nullable().optional(),
  pan: z
    .string()
    .trim()
    .regex(PAN_REGEX, "Invalid corporate PAN format")
    .toUpperCase()
    .nullable()
    .optional(),
  gstin: z
    .string()
    .trim()
    .regex(GSTIN_REGEX, "Invalid GSTIN format")
    .toUpperCase()
    .nullable()
    .optional(),
  primaryContactName: z.string().trim().min(2).max(100).nullable().optional(),
  primaryContactEmail: z.string().trim().email("Invalid contact email address").nullable().optional(),
  primaryContactPhone: z
    .string()
    .trim()
    .regex(INDIAN_MOBILE_REGEX, "Invalid 10-digit Indian mobile number")
    .nullable()
    .optional(),
  billingAddress: z.string().trim().max(500).nullable().optional(),
  status: z.enum(["ACTIVE", "INACTIVE", "SUSPENDED"]).default("ACTIVE"),

  // Contract Terms
  contractStartDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Invalid contract start date format (YYYY-MM-DD)")
    .nullable()
    .optional(),
  contractEndDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Invalid contract end date format (YYYY-MM-DD)")
    .nullable()
    .optional(),
  contractReference: z.string().trim().max(100).nullable().optional(),
  contractStatus: z.enum(["DRAFT", "ACTIVE", "EXPIRED", "TERMINATED"]).default("ACTIVE"),
  contractTerms: z.string().trim().max(2000).nullable().optional(),

  // Billing Configuration (Integer Paise Guarantee)
  billingRatePaise: z
    .number({ invalid_type_error: "Billing rate must be an integer paise amount" })
    .int("Billing rate paise must be an integer")
    .nonnegative("Billing rate paise cannot be negative")
    .max(1_000_000_000, "Billing rate paise exceeds maximum allowable threshold")
    .default(0),
  billingUnit: z.enum(["HOURLY", "DAILY", "MONTHLY"]).default("MONTHLY"),
  paymentTermsDays: z
    .number({ invalid_type_error: "Payment terms days must be an integer" })
    .int("Payment terms days must be an integer")
    .min(0, "Payment terms days cannot be negative")
    .max(365, "Payment terms days cannot exceed 365 days")
    .default(30),
});

export const ClientCompanyCreateSchema = ClientCompanyBaseSchema.refine(
  (data) => {
    if (data.contractStartDate && data.contractEndDate) {
      return new Date(data.contractEndDate).getTime() >= new Date(data.contractStartDate).getTime();
    }
    return true;
  },
  {
    message: "Contract end date cannot precede contract start date",
    path: ["contractEndDate"],
  },
);

export const ClientCompanyUpdateSchema = ClientCompanyBaseSchema.partial().refine(
  (data) => {
    if (data.contractStartDate && data.contractEndDate) {
      return new Date(data.contractEndDate).getTime() >= new Date(data.contractStartDate).getTime();
    }
    return true;
  },
  {
    message: "Contract end date cannot precede contract start date",
    path: ["contractEndDate"],
  },
);

export const ClientListQuerySchema = z.object({
  search: z.string().trim().max(100).optional(),
  status: z.enum(["ACTIVE", "INACTIVE", "SUSPENDED"]).optional(),
  contractStatus: z.enum(["DRAFT", "ACTIVE", "EXPIRED", "TERMINATED"]).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});


// Candidate schemas (Day 11 Recruitment Foundation)
export const SourcingChannelEnum = z.enum([
  "WALK_IN",
  "REFERRAL",
  "MOBILIZATION_DRIVE",
  "CAMPUS_DRIVE",
]);

export const CandidateCreateSchema = z
  .object({
    id: z.string().uuid().optional(),
    fullName: z
      .string()
      .trim()
      .min(2, "Full name must be at least 2 characters")
      .max(100, "Full name must not exceed 100 characters"),
    phone: z.string().transform((val, ctx) => {
      const normalized = normalizePhone(val);
      if (!normalized) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message:
            "Invalid phone number format. Must be a valid 10-digit Indian mobile number.",
        });
        return z.NEVER;
      }
      return normalized;
    }),
    email: z
      .string()
      .trim()
      .toLowerCase()
      .email("Invalid email address format")
      .max(255)
      .nullable()
      .optional(),
    qualification: z.string().trim().max(100).nullable().optional(),
    trade: z
      .string()
      .trim()
      .min(2, "Trade must be at least 2 characters")
      .max(100, "Trade must not exceed 100 characters"),
    experienceYears: z
      .number()
      .int("Experience must be an integer")
      .nonnegative("Experience cannot be negative")
      .max(50, "Experience cannot exceed 50 years")
      .default(0),
    sourcingChannel: SourcingChannelEnum.default("WALK_IN"),
    referredBy: z.string().trim().max(100).nullable().optional(),
    driveName: z.string().trim().max(100).nullable().optional(),
    driveLocation: z.string().trim().max(100).nullable().optional(),
    instituteId: z.string().uuid("Invalid Institute ID").nullable().optional(),
    notes: z.string().trim().max(500).nullable().optional(),
    aadhaarNumber: z
      .string()
      .trim()
      .regex(AADHAAR_REGEX, "Aadhaar must be exactly 12 digits")
      .nullable()
      .optional(),
    panNumber: z
      .string()
      .trim()
      .regex(PAN_REGEX, "Invalid PAN format")
      .toUpperCase()
      .nullable()
      .optional(),
    status: z
      .literal("SOURCED", {
        errorMap: () => ({
          message:
            "Initial candidate status must be SOURCED. Status progression is managed via status endpoints.",
        }),
      })
      .optional()
      .default("SOURCED"),
  })
  .superRefine((data, ctx) => {
    if (data.sourcingChannel === "REFERRAL") {
      if (!data.referredBy || data.referredBy.trim().length === 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["referredBy"],
          message:
            "Referrer name/details are required when sourcing channel is REFERRAL",
        });
      }
    } else if (data.sourcingChannel === "MOBILIZATION_DRIVE") {
      if (!data.driveName || data.driveName.trim().length === 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["driveName"],
          message:
            "Drive name is required when sourcing channel is MOBILIZATION_DRIVE",
        });
      }
    } else if (data.sourcingChannel === "CAMPUS_DRIVE") {
      if (!data.instituteId || data.instituteId.trim().length === 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["instituteId"],
          message:
            "Institute ID is required when sourcing channel is CAMPUS_DRIVE",
        });
      }
    }
  });

export const CandidateStatusEnum = z.enum([
  "SOURCED",
  "SCREENING",
  "INTERVIEW_SCHEDULED",
  "SELECTED",
  "REJECTED",
  "ONBOARDING",
  "HIRED",
]);

export const ALLOWED_CANDIDATE_STATUS_TRANSITIONS: Record<
  string,
  readonly string[]
> = {
  SOURCED: ["SCREENING", "REJECTED"],
  SCREENING: ["INTERVIEW_SCHEDULED", "REJECTED"],
  INTERVIEW_SCHEDULED: ["SELECTED", "REJECTED"],
  SELECTED: ["ONBOARDING", "REJECTED"],
  ONBOARDING: ["HIRED", "REJECTED"],
  REJECTED: [],
  HIRED: [],
};

export function isValidCandidateStatusTransition(
  currentStatus: string,
  targetStatus: string,
): boolean {
  const allowed = ALLOWED_CANDIDATE_STATUS_TRANSITIONS[currentStatus];
  if (!allowed) return false;
  return allowed.includes(targetStatus);
}

export const CandidateStatusUpdateSchema = z.object({
  status: CandidateStatusEnum,
  notes: z.string().trim().max(500).nullable().optional(),
});

export const CandidateQuerySchema = z.object({
  status: CandidateStatusEnum.optional(),
  sourcingChannel: SourcingChannelEnum.optional(),
  trade: z.string().trim().optional(),
  search: z.string().trim().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  sortBy: z
    .enum(["createdAt", "fullName", "experienceYears"])
    .optional()
    .default("createdAt"),
  sortOrder: z.enum(["asc", "desc"]).optional().default("desc"),
});

// Employee Master schema
export const EmployeeMasterCreateSchema = z.object({
  id: z.string().uuid().optional(),
  employeeCode: z.string().min(3).max(50),
  candidateId: z.string().uuid().nullable().optional(),
  fullName: z.string().min(2).max(100),
  phone: z.string().regex(INDIAN_MOBILE_REGEX, "Invalid mobile number"),
  email: z.string().email().nullable().optional(),
  dateOfBirth: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Format must be YYYY-MM-DD")
    .nullable()
    .optional(),
  gender: z.enum(["MALE", "FEMALE", "OTHER"]).nullable().optional(),
  address: z.string().max(500).nullable().optional(),
  qualification: z.string().max(100).nullable().optional(),
  trade: z.string().min(2).max(100),
  experienceYears: z.number().nonnegative().max(50).default(0),
  aadhaarNumber: z
    .string()
    .regex(AADHAAR_REGEX, "Aadhaar must be 12 digits")
    .nullable()
    .optional(),
  panNumber: z
    .string()
    .regex(PAN_REGEX, "Invalid PAN format")
    .toUpperCase()
    .nullable()
    .optional(),
  bankAccountNumber: z.string().min(9).max(25).nullable().optional(),
  bankIfscCode: z
    .string()
    .regex(IFSC_REGEX, "Invalid IFSC code")
    .toUpperCase()
    .nullable()
    .optional(),
  bankName: z.string().max(100).nullable().optional(),
  uanNumber: z
    .string()
    .regex(UAN_REGEX, "UAN must be 12 digits")
    .nullable()
    .optional(),
  esicNumber: z
    .string()
    .regex(ESIC_REGEX, "ESIC must be 17 digits")
    .nullable()
    .optional(),
  employmentStatus: z
    .enum([
      "ACTIVE",
      "PROBATION",
      "NOTICE_PERIOD",
      "SUSPENDED",
      "RESIGNED",
      "TERMINATED",
    ])
    .default("ACTIVE"),
});

// Document schema
export const DocumentMetadataCreateSchema = z.object({
  id: z.string().uuid().optional(),
  ownerType: z.enum(["CANDIDATE", "EMPLOYEE", "CLIENT", "INSTITUTE"]),
  ownerId: z.string().uuid(),
  documentType: z.enum([
    "AADHAAR",
    "PAN",
    "BANK_PASSBOOK",
    "PASSPORT_PHOTO",
    "RESUME",
    "VOTER_ID",
    "DRIVING_LICENSE",
    "EDUCATION_CERTIFICATE",
    "POLICE_VERIFICATION",
    "CLIENT_CONTRACT",
    "ESTABLISHMENT_LICENSE",
    "OTHER",
  ]),
  r2ObjectKey: z.string().min(5).max(500),
  originalFilename: z.string().min(1).max(255),
  mimeType: z.string().min(3).max(100),
  fileSizeBytes: z.number().int().positive(),
  checksumSha256: z.string().length(64).nullable().optional(),
  uploadStatus: z
    .enum(["PENDING_UPLOAD", "UPLOADED", "VERIFIED", "REJECTED"])
    .default("PENDING_UPLOAD"),
  createdByUserId: z.string().uuid().nullable().optional(),
});

// ==============================================================================
// DAY 2 ENTITY SCHEMAS
// ==============================================================================

// Helper: Calculate shift duration and overnight flag
export function calculateShiftWorkingDurationMinutes(
  startTime: string,
  endTime: string,
  breakDurationMinutes: number = 0,
): { workingDurationMinutes: number; grossDurationMinutes: number; isOvernight: boolean } {
  const [startH, startM] = startTime.split(":").map(Number);
  const [endH, endM] = endTime.split(":").map(Number);
  const startTotal = (startH ?? 0) * 60 + (startM ?? 0);
  const endTotal = (endH ?? 0) * 60 + (endM ?? 0);

  let grossDurationMinutes: number;
  let isOvernight = false;

  if (endTotal > startTotal) {
    grossDurationMinutes = endTotal - startTotal;
  } else if (endTotal < startTotal) {
    grossDurationMinutes = 24 * 60 - startTotal + endTotal;
    isOvernight = true;
  } else {
    grossDurationMinutes = 24 * 60;
    isOvernight = true;
  }

  const workingDurationMinutes = Math.max(0, grossDurationMinutes - breakDurationMinutes);
  return { workingDurationMinutes, grossDurationMinutes, isOvernight };
}

// Site schemas
export const SiteCreateSchema = z
  .object({
    id: z.string().uuid().optional(),
    clientCompanyId: z.string().uuid("Invalid client company ID"),
    siteName: z.string().trim().min(2, "Site name must be at least 2 characters").max(255),
    siteCode: z.string().trim().max(50).optional().nullable(),
    description: z.string().trim().max(1000).optional().nullable(),
    address: z.string().trim().max(500).optional().nullable(),
    latitude: z.number().min(-90, "Latitude must be between -90 and 90").max(90, "Latitude must be between -90 and 90").optional().nullable(),
    longitude: z.number().min(-180, "Longitude must be between -180 and 180").max(180, "Longitude must be between -180 and 180").optional().nullable(),
    geofenceRadiusMeters: z
      .number()
      .int("Geofence radius must be an integer")
      .min(10, "Geofence radius must be at least 10 meters")
      .max(10000, "Geofence radius cannot exceed 10,000 meters")
      .default(100),
    punchPolicy: z.enum(["BIOMETRIC", "FACE", "GPS", "QR"]).default("GPS"),
    status: z.enum(["ACTIVE", "INACTIVE"]).default("ACTIVE"),
  })
  .superRefine((data, ctx) => {
    const hasLat = data.latitude !== undefined && data.latitude !== null;
    const hasLng = data.longitude !== undefined && data.longitude !== null;
    if (hasLat !== hasLng) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Both latitude and longitude must be provided together",
        path: hasLat ? ["longitude"] : ["latitude"],
      });
    }
    if (hasLat && !Number.isFinite(data.latitude)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Latitude must be a finite number",
        path: ["latitude"],
      });
    }
    if (hasLng && !Number.isFinite(data.longitude)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Longitude must be a finite number",
        path: ["longitude"],
      });
    }
  });

export const SiteUpdateSchema = z
  .object({
    siteName: z.string().trim().min(2, "Site name must be at least 2 characters").max(255).optional(),
    siteCode: z.string().trim().max(50).optional().nullable(),
    description: z.string().trim().max(1000).optional().nullable(),
    address: z.string().trim().max(500).optional().nullable(),
    latitude: z.number().min(-90, "Latitude must be between -90 and 90").max(90, "Latitude must be between -90 and 90").optional().nullable(),
    longitude: z.number().min(-180, "Longitude must be between -180 and 180").max(180, "Longitude must be between -180 and 180").optional().nullable(),
    geofenceRadiusMeters: z
      .number()
      .int("Geofence radius must be an integer")
      .min(10, "Geofence radius must be at least 10 meters")
      .max(10000, "Geofence radius cannot exceed 10,000 meters")
      .optional(),
    punchPolicy: z.enum(["BIOMETRIC", "FACE", "GPS", "QR"]).optional(),
    status: z.enum(["ACTIVE", "INACTIVE"]).optional(),
  })
  .superRefine((data, ctx) => {
    const hasLat = data.latitude !== undefined && data.latitude !== null;
    const hasLng = data.longitude !== undefined && data.longitude !== null;
    if (hasLat !== hasLng) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Both latitude and longitude must be provided together",
        path: hasLat ? ["longitude"] : ["latitude"],
      });
    }
    if (hasLat && !Number.isFinite(data.latitude)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Latitude must be a finite number",
        path: ["latitude"],
      });
    }
    if (hasLng && !Number.isFinite(data.longitude)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Longitude must be a finite number",
        path: ["longitude"],
      });
    }
  });

export const SiteStatusUpdateSchema = z.object({
  status: z.enum(["ACTIVE", "INACTIVE"]),
});

export const SiteQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
  clientCompanyId: z.string().uuid().optional(),
  status: z.enum(["ACTIVE", "INACTIVE"]).optional(),
  search: z.string().trim().optional(),
});

// Shift schemas
export const ShiftCreateSchema = z
  .object({
    id: z.string().uuid().optional(),
    clientCompanyId: z.string().uuid("Invalid client company ID"),
    siteId: z.string().uuid("Invalid site ID").nullable().optional(),
    shiftName: z.string().trim().min(2, "Shift name must be at least 2 characters").max(100),
    shiftCode: z.string().trim().max(20).optional().nullable(),
    startTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Must be HH:MM format"),
    endTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Must be HH:MM format"),
    graceTimeMinutes: z.number().int().min(0).max(120).default(15),
    breakDurationMinutes: z.number().int().min(0).max(240).default(60),
    status: z.enum(["ACTIVE", "INACTIVE"]).default("ACTIVE"),
  })
  .superRefine((data, ctx) => {
    const { workingDurationMinutes, grossDurationMinutes } = calculateShiftWorkingDurationMinutes(
      data.startTime,
      data.endTime,
      data.breakDurationMinutes,
    );
    if (data.breakDurationMinutes >= grossDurationMinutes) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Break duration cannot equal or exceed total shift duration",
        path: ["breakDurationMinutes"],
      });
    } else if (workingDurationMinutes < 30) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Net working duration must be at least 30 minutes",
        path: ["endTime"],
      });
    }
  });

export const ShiftUpdateSchema = z
  .object({
    siteId: z.string().uuid("Invalid site ID").nullable().optional(),
    shiftName: z.string().trim().min(2).max(100).optional(),
    shiftCode: z.string().trim().max(20).optional().nullable(),
    startTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Must be HH:MM format").optional(),
    endTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Must be HH:MM format").optional(),
    graceTimeMinutes: z.number().int().min(0).max(120).optional(),
    breakDurationMinutes: z.number().int().min(0).max(240).optional(),
    status: z.enum(["ACTIVE", "INACTIVE"]).optional(),
  })
  .superRefine((data, ctx) => {
    if (data.startTime && data.endTime) {
      const { workingDurationMinutes, grossDurationMinutes } = calculateShiftWorkingDurationMinutes(
        data.startTime,
        data.endTime,
        data.breakDurationMinutes ?? 0,
      );
      if ((data.breakDurationMinutes ?? 0) >= grossDurationMinutes) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Break duration cannot equal or exceed total shift duration",
          path: ["breakDurationMinutes"],
        });
      } else if (workingDurationMinutes < 30) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Net working duration must be at least 30 minutes",
          path: ["endTime"],
        });
      }
    }
  });

export const ShiftStatusUpdateSchema = z.object({
  status: z.enum(["ACTIVE", "INACTIVE"]),
});

export const ShiftQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
  clientCompanyId: z.string().uuid().optional(),
  siteId: z.string().uuid().optional(),
  status: z.enum(["ACTIVE", "INACTIVE"]).optional(),
  search: z.string().trim().optional(),
});

// Deployment schemas
export const DeploymentCreateSchema = z
  .object({
    id: z.string().uuid().optional(),
    employeeId: z.string().uuid("Invalid employee ID"),
    clientCompanyId: z.string().uuid("Invalid client company ID"),
    siteId: z.string().uuid("Invalid site ID"),
    shiftId: z.string().uuid("Invalid shift ID").nullable().optional(),
    startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Format must be YYYY-MM-DD"),
    endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Format must be YYYY-MM-DD").nullable().optional(),
    billingRatePaise: z.number().int("Billing rate must be an integer in paise").positive("Billing rate must be positive"),
    billingCycle: z.enum(["MONTHLY", "DAILY", "HOURLY"]).default("MONTHLY"),
    trade: z.string().trim().min(2, "Trade must be at least 2 characters").max(100),
    notes: z.string().trim().max(1000).optional().nullable(),
    status: z.enum(["ACTIVE", "COMPLETED", "TERMINATED", "TRANSFERRED"]).default("ACTIVE"),
  })
  .superRefine((data, ctx) => {
    if (data.endDate && data.endDate < data.startDate) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "End date cannot be earlier than start date",
        path: ["endDate"],
      });
    }
  });

export const DeploymentUpdateSchema = z
  .object({
    shiftId: z.string().uuid("Invalid shift ID").nullable().optional(),
    endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Format must be YYYY-MM-DD").nullable().optional(),
    billingRatePaise: z.number().int().positive().optional(),
    billingCycle: z.enum(["MONTHLY", "DAILY", "HOURLY"]).optional(),
    trade: z.string().trim().min(2).max(100).optional(),
    notes: z.string().trim().max(1000).optional().nullable(),
    status: z.enum(["ACTIVE", "COMPLETED", "TERMINATED", "TRANSFERRED"]).optional(),
  });

export const DeploymentEndSchema = z.object({
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Format must be YYYY-MM-DD"),
  reason: z.string().trim().max(500).optional().nullable(),
  status: z.enum(["COMPLETED", "TERMINATED"]).default("COMPLETED"),
});

export const DeploymentTransferSchema = z.object({
  targetClientCompanyId: z.string().uuid("Invalid client company ID").optional().nullable(),
  targetSiteId: z.string().uuid("Invalid target site ID"),
  targetShiftId: z.string().uuid("Invalid target shift ID").nullable().optional(),
  effectiveDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Effective date must be YYYY-MM-DD"),
  billingRatePaise: z.number().int().positive().optional(),
  billingCycle: z.enum(["MONTHLY", "DAILY", "HOURLY"]).optional(),
  trade: z.string().trim().min(2).max(100).optional(),
  notes: z.string().trim().max(1000).optional().nullable(),
});

export const DeploymentQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
  clientCompanyId: z.string().uuid().optional(),
  siteId: z.string().uuid().optional(),
  shiftId: z.string().uuid().optional(),
  employeeId: z.string().uuid().optional(),
  status: z.enum(["ACTIVE", "COMPLETED", "TERMINATED", "TRANSFERRED"]).optional(),
  search: z.string().trim().optional(),
  sortBy: z.enum(["startDate", "createdAt", "trade", "billingRatePaise"]).default("createdAt"),
  sortOrder: z.enum(["asc", "desc"]).default("desc"),
});

export const EmployeeQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
  status: z.enum(["ACTIVE", "PROBATION", "NOTICE_PERIOD", "SUSPENDED", "RESIGNED", "TERMINATED"]).optional(),
  trade: z.string().trim().optional(),
  search: z.string().trim().optional(),
  sortBy: z.enum(["fullName", "employeeCode", "createdAt", "trade", "experienceYears"]).default("createdAt"),
  sortOrder: z.enum(["asc", "desc"]).default("desc"),
});

// Attendance Record schema
export const AttendanceRecordCreateSchema = z.object({
  id: z.string().uuid().optional(),
  employeeId: z.string().uuid(),
  deploymentId: z.string().uuid().nullable().optional(),
  siteId: z.string().uuid().nullable().optional(),
  attendanceDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Format must be YYYY-MM-DD"),
  status: z
    .enum([
      "PRESENT",
      "ABSENT",
      "HALF_DAY",
      "ON_LEAVE",
      "WEEKLY_OFF",
      "HOLIDAY",
    ])
    .default("PRESENT"),
  firstInTime: z.string().datetime().nullable().optional(),
  lastOutTime: z.string().datetime().nullable().optional(),
  totalWorkMinutes: z.number().int().nonnegative().default(0),
  overtimeMinutes: z.number().int().nonnegative().default(0),
  isLate: z.boolean().default(false),
  lateMinutes: z.number().int().nonnegative().default(0),
});

// Attendance Punch schema
export const AttendancePunchCreateSchema = z.object({
  id: z.string().uuid().optional(),
  attendanceRecordId: z.string().uuid().nullable().optional(),
  employeeId: z.string().uuid(),
  siteId: z.string().uuid().nullable().optional(),
  punchType: z.enum(["IN", "OUT"]),
  punchMethod: z.enum(["GPS", "QR", "FACE", "BIOMETRIC"]),
  punchTime: z.string().datetime(),
  latitude: z.number().min(-90).max(90).nullable().optional(),
  longitude: z.number().min(-180).max(180).nullable().optional(),
  deviceInfo: z.string().max(255).nullable().optional(),
});

// Overtime Request schema
export const OvertimeRequestCreateSchema = z.object({
  id: z.string().uuid().optional(),
  employeeId: z.string().uuid(),
  deploymentId: z.string().uuid().nullable().optional(),
  attendanceRecordId: z.string().uuid().nullable().optional(),
  overtimeDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Format must be YYYY-MM-DD"),
  otHours: z.number().positive().max(24),
  status: z.enum(["PENDING", "APPROVED", "REJECTED"]).default("PENDING"),
  notes: z.string().max(500).nullable().optional(),
});

// Leave Request schema
export const LeaveRequestCreateSchema = z.object({
  id: z.string().uuid().optional(),
  employeeId: z.string().uuid(),
  leaveType: z.string().min(2).max(50),
  startDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Format must be YYYY-MM-DD"),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Format must be YYYY-MM-DD"),
  daysCount: z.number().positive(),
  reason: z.string().min(3).max(500),
  status: z
    .enum(["PENDING", "APPROVED", "REJECTED", "CANCELLED"])
    .default("PENDING"),
});

// Salary Structure schema
export const SalaryStructureCreateSchema = z.object({
  id: z.string().uuid().optional(),
  employeeId: z.string().uuid().optional(),
  effectiveFrom: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Format must be YYYY-MM-DD"),
  effectiveTo: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Format must be YYYY-MM-DD")
    .nullable()
    .optional(),
  baseSalaryPaise: z.number().int().positive(),
  hraPaise: z.number().int().nonnegative().default(0),
  conveyancePaise: z.number().int().nonnegative().default(0),
  specialAllowancePaise: z.number().int().nonnegative().default(0),
  grossSalaryPaise: z.number().int().positive().optional(),
  pfApplicable: z.boolean().default(true),
  esicApplicable: z.boolean().default(true),
  ptApplicable: z.boolean().default(true),
  status: z.enum(["ACTIVE", "SUPERSEDED"]).default("ACTIVE"),
});

// Payroll Period schema
export const PayrollPeriodCreateSchema = z.object({
  id: z.string().uuid().optional(),
  periodMonth: z.number().int().min(1).max(12),
  periodYear: z.number().int().min(2020).max(2100),
  startDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Format must be YYYY-MM-DD"),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Format must be YYYY-MM-DD"),
  totalCalendarDays: z.number().int().min(28).max(31),
  status: z.enum(["OPEN", "PROCESSING", "LOCKED", "DISBURSED"]).default("OPEN"),
});

// Invoice schema
export const InvoiceCreateSchema = z.object({
  id: z.string().uuid().optional(),
  clientCompanyId: z.string().uuid(),
  invoiceNumber: z.string().min(3).max(50),
  billingPeriodId: z.string().uuid().nullable().optional(),
  periodStartDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Format must be YYYY-MM-DD"),
  periodEndDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Format must be YYYY-MM-DD"),
  subtotalPaise: z.number().int().nonnegative(),
  taxRatePercent: z.number().nonnegative().default(18.0),
  taxAmountPaise: z.number().int().nonnegative(),
  totalAmountPaise: z.number().int().nonnegative(),
  status: z.enum(["DRAFT", "ISSUED", "PAID", "CANCELLED"]).default("DRAFT"),
});

// Announcement schema
export const AnnouncementCreateSchema = z.object({
  id: z.string().uuid().optional(),
  title: z.string().min(2).max(255),
  content: z.string().min(2),
  audienceScope: z
    .enum(["ALL", "CLIENT_SCOPED", "TRADE_SCOPED"])
    .default("ALL"),
  clientCompanyId: z.string().uuid().nullable().optional(),
  targetTrade: z.string().max(100).nullable().optional(),
  status: z.enum(["DRAFT", "PUBLISHED", "ARCHIVED"]).default("DRAFT"),
});

// Training schema
export const TrainingCreateSchema = z.object({
  id: z.string().uuid().optional(),
  title: z.string().min(2).max(255),
  description: z.string().max(1000).optional(),
  trade: z.string().max(100).optional(),
  durationHours: z.number().nonnegative().default(0),
  status: z.enum(["ACTIVE", "INACTIVE"]).default("ACTIVE"),
});

// Institute schema
export const InstituteCreateSchema = z.object({
  id: z.string().uuid().optional(),
  instituteName: z.string().min(2).max(255),
  instituteCode: z.string().max(50).optional(),
  contactPerson: z.string().max(100).optional(),
  email: z.string().email().optional(),
  phone: z
    .string()
    .regex(INDIAN_MOBILE_REGEX, "Invalid phone number")
    .optional(),
  city: z.string().max(100).optional(),
  status: z.enum(["ACTIVE", "INACTIVE"]).default("ACTIVE"),
});

// Audit Log schema
export const AuditLogCreateSchema = z.object({
  id: z.string().uuid().optional(),
  actorUserId: z.string().uuid().nullable().optional(),
  actorRole: z.string().min(2).max(50),
  clientCompanyId: z.string().uuid().nullable().optional(),
  entityType: z.string().min(2).max(50),
  entityId: z.string().uuid(),
  action: z.enum([
    "CREATE",
    "UPDATE",
    "DELETE",
    "STATUS_CHANGE",
    "CORRECTION",
    "LOCK",
  ]),
  beforeStateJson: z.string().nullable().optional(),
  afterStateJson: z.string().nullable().optional(),
  reason: z.string().max(500).nullable().optional(),
  ipAddress: z.string().max(45).nullable().optional(),
  userAgent: z.string().max(255).nullable().optional(),
});

// Day 3 Auth Validation
export const LoginRequestSchema = z.object({
  email: z
    .string()
    .email("Invalid email address format")
    .max(255)
    .trim()
    .toLowerCase(),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .max(128),
});
export type LoginRequest = z.infer<typeof LoginRequestSchema>;

// Day 5 Document Validation & Storage
export * from "./document";

// Day 10 Client Portal & User Management Schemas
export const ClientUserCreateSchema = z.object({
  email: z
    .string()
    .email("Invalid email address format")
    .max(255)
    .trim()
    .toLowerCase(),
  phone: z
    .string()
    .regex(INDIAN_MOBILE_REGEX, "Must be a valid 10-digit Indian mobile number")
    .nullable()
    .optional(),
  temporaryPassword: z
    .string()
    .min(8, "Temporary password must be at least 8 characters")
    .max(128)
    .optional(),
});
export type ClientUserCreate = z.infer<typeof ClientUserCreateSchema>;

export const ClientUserStatusUpdateSchema = z.object({
  status: z.enum(["ACTIVE", "INACTIVE", "SUSPENDED"], {
    errorMap: () => ({ message: "Status must be ACTIVE, INACTIVE, or SUSPENDED" }),
  }),
});
export type ClientUserStatusUpdate = z.infer<typeof ClientUserStatusUpdateSchema>;

export const PasswordResetCompleteSchema = z.object({
  token: z.string().min(16, "Reset token is required"),
  newPassword: z.string().min(8, "New password must be at least 8 characters").max(128),
});
export type PasswordResetComplete = z.infer<typeof PasswordResetCompleteSchema>;

// Day 13 Candidate Screening, Trade-Specific Scoring and Interview Evaluation Schemas
export const AssessmentOutcomeEnum = z.enum(["PASSED", "FAILED", "NEEDS_REVIEW"]);
export const InterviewTypeEnum = z.enum(["TECHNICAL", "HR", "CLIENT_PREVIEW", "FINAL"]);
export const InterviewStatusEnum = z.enum(["SCHEDULED", "COMPLETED", "CANCELLED", "NO_SHOW"]);
export const InterviewOutcomeEnum = z.enum(["PENDING", "SELECTED", "REJECTED", "HOLD"]);

export interface TradeCompetencyCriterion {
  id: string;
  name: string;
  description: string;
  maxScore: number;
}

export const STANDARD_TRADE_COMPETENCY_CRITERIA: Record<string, TradeCompetencyCriterion[]> = {
  FITTER: [
    { id: "technicalKnowledge", name: "Technical Knowledge", description: "Blueprint reading, tool selection, tolerances", maxScore: 25 },
    { id: "practicalSkill", name: "Practical Skill", description: "Filing, cutting, precision measurement, assembly", maxScore: 25 },
    { id: "safetyAwareness", name: "Safety & PPE Awareness", description: "Workshop safety, hazard identification, PPE use", maxScore: 25 },
    { id: "reliabilityAttitude", name: "Reliability & Discipline", description: "Punctuality, work ethic, teamwork, attitude", maxScore: 25 },
  ],
  WELDER: [
    { id: "technicalKnowledge", name: "Welding Standards", description: "Electrode selection, arc parameters, joint design", maxScore: 25 },
    { id: "practicalSkill", name: "Practical Bead Quality", description: "MIG/TIG/Arc bead consistency, penetration, clean slag", maxScore: 25 },
    { id: "safetyAwareness", name: "Flash & Heat Safety", description: "Helmet, ventilation, burn prevention, fire safety", maxScore: 25 },
    { id: "reliabilityAttitude", name: "Reliability & Discipline", description: "Shift adherence, productivity, team cooperation", maxScore: 25 },
  ],
  ELECTRICIAN: [
    { id: "technicalKnowledge", name: "Electrical Theory", description: "Circuit diagrams, wiring codes, component rating", maxScore: 25 },
    { id: "practicalSkill", name: "Wiring & Troubleshooting", description: "Panel wiring, multimeter usage, fault isolation", maxScore: 25 },
    { id: "safetyAwareness", name: "High-Voltage Safety", description: "Lockout/tagout (LOTO), insulation, grounding", maxScore: 25 },
    { id: "reliabilityAttitude", name: "Reliability & Discipline", description: "Documentation discipline, reliability, attitude", maxScore: 25 },
  ],
};

export function getTradeCompetencyCriteria(trade: string): TradeCompetencyCriterion[] {
  const norm = trade.toUpperCase().trim();
  return (
    STANDARD_TRADE_COMPETENCY_CRITERIA[norm] || [
      { id: "technicalKnowledge", name: "Technical / Trade Knowledge", description: "Core domain knowledge and equipment operation", maxScore: 25 },
      { id: "practicalSkill", name: "Practical / Hands-on Skill", description: "Execution speed, accuracy, craftsmanship", maxScore: 25 },
      { id: "safetyAwareness", name: "Industrial Safety Awareness", description: "PPE compliance, hazard awareness, clean workspace", maxScore: 25 },
      { id: "reliabilityAttitude", name: "Reliability & Attitude", description: "Shift discipline, communication, teamwork", maxScore: 25 },
    ]
  );
}

export function calculateAssessmentTotalScore(scores: {
  technicalKnowledgeScore: number;
  practicalSkillScore: number;
  safetyAwarenessScore: number;
  reliabilityAttitudeScore: number;
}): number {
  return (
    scores.technicalKnowledgeScore +
    scores.practicalSkillScore +
    scores.safetyAwarenessScore +
    scores.reliabilityAttitudeScore
  );
}

export const CandidateAssessmentCreateSchema = z.object({
  trade: z.string().trim().min(2, "Trade must be specified").max(100),
  assessmentDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Assessment date must be in YYYY-MM-DD format"),
  technicalKnowledgeScore: z.number().int().min(0).max(25, "Score must be between 0 and 25"),
  practicalSkillScore: z.number().int().min(0).max(25, "Score must be between 0 and 25"),
  safetyAwarenessScore: z.number().int().min(0).max(25, "Score must be between 0 and 25"),
  reliabilityAttitudeScore: z.number().int().min(0).max(25, "Score must be between 0 and 25"),
  outcome: AssessmentOutcomeEnum,
  notes: z.string().trim().max(1000, "Notes cannot exceed 1000 characters").nullable().optional(),
});
export type CandidateAssessmentCreate = z.infer<typeof CandidateAssessmentCreateSchema>;

export const CandidateInterviewCreateSchema = z.object({
  assessmentId: z.string().trim().nullable().optional(),
  interviewerUserId: z.string().trim().nullable().optional(),
  interviewType: InterviewTypeEnum.default("TECHNICAL"),
  scheduledAt: z
    .string()
    .datetime({ message: "Scheduled date must be a valid ISO 8601 string" }),
  feedback: z.string().trim().max(1000).nullable().optional(),
  rating: z.number().int().min(1).max(5).nullable().optional(),
});
export type CandidateInterviewCreate = z.infer<typeof CandidateInterviewCreateSchema>;

export const CandidateInterviewUpdateSchema = z.object({
  scheduledAt: z.string().datetime().optional(),
  interviewerUserId: z.string().trim().nullable().optional(),
  interviewType: InterviewTypeEnum.optional(),
  status: InterviewStatusEnum.optional(),
  outcome: InterviewOutcomeEnum.optional(),
  feedback: z.string().trim().max(1000).nullable().optional(),
  rating: z.number().int().min(1).max(5).nullable().optional(),
});
export type CandidateInterviewUpdate = z.infer<typeof CandidateInterviewUpdateSchema>;

// Day 14 Candidate Onboarding & Employee Master Creation Schemas
export const OnboardingStatusEnum = z.enum([
  "INITIATED",
  "IN_PROGRESS",
  "APPROVED",
  "REJECTED",
  "COMPLETED",
]);

export const CandidateOnboardingStartSchema = z.object({
  joiningDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Joining date must be in YYYY-MM-DD format"),
  reportingLocation: z
    .string()
    .trim()
    .min(3, "Reporting location must be at least 3 characters")
    .max(200),
  emergencyContactName: z.string().trim().min(2).max(100).nullable().optional(),
  emergencyContactPhone: z
    .string()
    .regex(INDIAN_MOBILE_REGEX, "Must be a valid 10-digit Indian mobile number")
    .nullable()
    .optional(),
  emergencyContactRelation: z.string().trim().max(50).nullable().optional(),
  bankAccountNumber: z
    .string()
    .trim()
    .min(9, "Bank account number must be at least 9 digits")
    .max(18, "Bank account number cannot exceed 18 digits")
    .nullable()
    .optional(),
  bankIfscCode: z
    .string()
    .trim()
    .regex(/^[A-Z]{4}0[A-Z0-9]{6}$/, "Must be a valid 11-character Indian IFSC code")
    .nullable()
    .optional(),
  bankName: z.string().trim().max(100).nullable().optional(),
  uanNumber: z
    .string()
    .trim()
    .regex(/^\d{12}$/, "UAN must be exactly 12 digits")
    .nullable()
    .optional(),
  esicNumber: z
    .string()
    .trim()
    .regex(/^\d{17}$/, "ESIC number must be exactly 17 digits")
    .nullable()
    .optional(),
});
export type CandidateOnboardingStart = z.infer<typeof CandidateOnboardingStartSchema>;

export const OnboardingChecklistUpdateSchema = z.object({
  identityVerified: z.boolean().optional(),
  addressProofVerified: z.boolean().optional(),
  bankDetailsVerified: z.boolean().optional(),
  statutoryFormsSigned: z.boolean().optional(),
  medicalFitnessVerified: z.boolean().optional(),
  joiningKitIssued: z.boolean().optional(),
});
export type OnboardingChecklistUpdate = z.infer<typeof OnboardingChecklistUpdateSchema>;

export const OnboardingApproveSchema = z.object({
  reviewNotes: z.string().trim().max(500).nullable().optional(),
});
export type OnboardingApprove = z.infer<typeof OnboardingApproveSchema>;

export * from "./overtime";
export * from "./attendance";
export * from "./leaves";
export * from "./vacancies";
export * from "./payroll";
export * from "./supervisors";
export * from "./statutory";
export * from "./advances";
export * from "./payroll-runs";
export * from "./compliance";
export * from "./institutes";
export * from "./notifications";
