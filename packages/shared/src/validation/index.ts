import { z } from "zod";

export const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]{1}$/;
export const AADHAAR_REGEX = /^[2-9]{1}[0-9]{11}$/;
export const INDIAN_MOBILE_REGEX = /^[6-9]\d{9}$/;
export const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;
export const IFSC_REGEX = /^[A-Z]{4}0[A-Z0-9]{6}$/;
export const UAN_REGEX = /^\d{12}$/;
export const ESIC_REGEX = /^\d{17}$/;

// Role schema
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
  phone: z.string().regex(INDIAN_MOBILE_REGEX, "Must be a valid 10-digit Indian mobile number").nullable().optional(),
  status: z.enum(["ACTIVE", "INACTIVE", "SUSPENDED", "PENDING_VERIFICATION"]).default("ACTIVE"),
});

// Client Company schema
export const ClientCompanyCreateSchema = z.object({
  id: z.string().uuid().optional(),
  companyName: z.string().min(2).max(255),
  tradeName: z.string().max(255).nullable().optional(),
  pan: z.string().regex(PAN_REGEX, "Invalid corporate PAN format").toUpperCase().nullable().optional(),
  gstin: z.string().regex(GSTIN_REGEX, "Invalid GSTIN format").toUpperCase().nullable().optional(),
  primaryContactName: z.string().min(2).max(100).nullable().optional(),
  primaryContactEmail: z.string().email().nullable().optional(),
  primaryContactPhone: z.string().regex(INDIAN_MOBILE_REGEX, "Invalid phone number").nullable().optional(),
  billingAddress: z.string().max(500).nullable().optional(),
  status: z.enum(["ACTIVE", "INACTIVE", "SUSPENDED"]).default("ACTIVE"),
});

// Candidate schema
export const CandidateCreateSchema = z.object({
  id: z.string().uuid().optional(),
  fullName: z.string().min(2).max(100),
  phone: z.string().regex(INDIAN_MOBILE_REGEX, "Invalid mobile number"),
  email: z.string().email().nullable().optional(),
  qualification: z.string().max(100).nullable().optional(),
  trade: z.string().min(2).max(100),
  experienceYears: z.number().nonnegative().max(50).default(0),
  aadhaarNumber: z.string().regex(AADHAAR_REGEX, "Aadhaar must be 12 digits").nullable().optional(),
  panNumber: z.string().regex(PAN_REGEX, "Invalid PAN format").toUpperCase().nullable().optional(),
  status: z.enum([
    "SOURCED",
    "SCREENING",
    "INTERVIEW_SCHEDULED",
    "SELECTED",
    "REJECTED",
    "ONBOARDING",
    "HIRED"
  ]).default("SOURCED"),
});

// Employee Master schema
export const EmployeeMasterCreateSchema = z.object({
  id: z.string().uuid().optional(),
  employeeCode: z.string().min(3).max(50),
  clientCompanyId: z.string().uuid().nullable().optional(),
  candidateId: z.string().uuid().nullable().optional(),
  fullName: z.string().min(2).max(100),
  phone: z.string().regex(INDIAN_MOBILE_REGEX, "Invalid mobile number"),
  email: z.string().email().nullable().optional(),
  dateOfBirth: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Format must be YYYY-MM-DD").nullable().optional(),
  gender: z.enum(["MALE", "FEMALE", "OTHER"]).nullable().optional(),
  address: z.string().max(500).nullable().optional(),
  qualification: z.string().max(100).nullable().optional(),
  trade: z.string().min(2).max(100),
  experienceYears: z.number().nonnegative().max(50).default(0),
  aadhaarNumber: z.string().regex(AADHAAR_REGEX, "Aadhaar must be 12 digits").nullable().optional(),
  panNumber: z.string().regex(PAN_REGEX, "Invalid PAN format").toUpperCase().nullable().optional(),
  bankAccountNumber: z.string().min(9).max(25).nullable().optional(),
  bankIfscCode: z.string().regex(IFSC_REGEX, "Invalid IFSC code").toUpperCase().nullable().optional(),
  bankName: z.string().max(100).nullable().optional(),
  uanNumber: z.string().regex(UAN_REGEX, "UAN must be 12 digits").nullable().optional(),
  esicNumber: z.string().regex(ESIC_REGEX, "ESIC must be 17 digits").nullable().optional(),
  employmentStatus: z.enum([
    "ACTIVE",
    "PROBATION",
    "NOTICE_PERIOD",
    "SUSPENDED",
    "RESIGNED",
    "TERMINATED"
  ]).default("ACTIVE"),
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
  uploadStatus: z.enum(["PENDING_UPLOAD", "UPLOADED", "VERIFIED", "REJECTED"]).default("PENDING_UPLOAD"),
  createdByUserId: z.string().uuid().nullable().optional(),
});
