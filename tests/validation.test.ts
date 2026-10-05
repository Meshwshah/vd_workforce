import { describe, it, expect } from "vitest";
import {
  PAN_REGEX,
  AADHAAR_REGEX,
  INDIAN_MOBILE_REGEX,
  GSTIN_REGEX,
  IFSC_REGEX,
  UAN_REGEX,
  ESIC_REGEX,
  RoleCreateSchema,
  UserCreateSchema,
  ClientCompanyCreateSchema,
  CandidateCreateSchema,
  EmployeeMasterCreateSchema,
  DocumentMetadataCreateSchema,
} from "@vd/shared";

describe("Validation and Regex Suite", () => {
  describe("Statutory Identifiers Format Validation", () => {
    it("validates valid PAN formats and rejects invalid formats", () => {
      expect(PAN_REGEX.test("ABCDE1234F")).toBe(true);
      expect(PAN_REGEX.test("XXXXX9999Z")).toBe(true);
      expect(PAN_REGEX.test("abcde1234f")).toBe(false); // must be uppercase
      expect(PAN_REGEX.test("ABCD12345F")).toBe(false); // wrong structure
      expect(PAN_REGEX.test("ABCDE12345")).toBe(false);
    });

    it("validates valid 12-digit Aadhaar formats and rejects invalid formats", () => {
      expect(AADHAAR_REGEX.test("987654321098")).toBe(true);
      expect(AADHAAR_REGEX.test("234567890123")).toBe(true);
      expect(AADHAAR_REGEX.test("123456789012")).toBe(false); // cannot start with 0 or 1
      expect(AADHAAR_REGEX.test("98765432109")).toBe(false); // 11 digits
      expect(AADHAAR_REGEX.test("9876543210989")).toBe(false); // 13 digits
    });

    it("validates Indian 10-digit mobile numbers", () => {
      expect(INDIAN_MOBILE_REGEX.test("9876543210")).toBe(true);
      expect(INDIAN_MOBILE_REGEX.test("7123456789")).toBe(true);
      expect(INDIAN_MOBILE_REGEX.test("5123456789")).toBe(false); // Indian mobile starts 6-9
      expect(INDIAN_MOBILE_REGEX.test("987654321")).toBe(false);
    });

    it("validates GSTIN formats", () => {
      // Synthetic 15-char GSTIN
      expect(GSTIN_REGEX.test("27ABCDE1234F1Z5")).toBe(true);
      expect(GSTIN_REGEX.test("24AAAAA0000A1Z5")).toBe(true);
      expect(GSTIN_REGEX.test("27ABCDE1234F1Z")).toBe(false);
    });

    it("validates Bank IFSC codes", () => {
      expect(IFSC_REGEX.test("HDFC0001234")).toBe(true);
      expect(IFSC_REGEX.test("SBIN0000456")).toBe(true);
      expect(IFSC_REGEX.test("HDFC1001234")).toBe(false); // 5th char must be 0
    });

    it("validates UAN (12 digits) and ESIC (17 digits)", () => {
      expect(UAN_REGEX.test("100123456789")).toBe(true);
      expect(UAN_REGEX.test("10012345678")).toBe(false);
      expect(ESIC_REGEX.test("12345678901234567")).toBe(true);
      expect(ESIC_REGEX.test("1234567890123456")).toBe(false);
    });
  });

  describe("Zod Entity Schemas", () => {
    it("validates Role creation payload", () => {
      const valid = RoleCreateSchema.safeParse({
        name: "OPS",
        description: "Internal operations staff",
      });
      expect(valid.success).toBe(true);
    });

    it("validates User creation payload", () => {
      const valid = UserCreateSchema.safeParse({
        roleId: "a0000000-0000-4000-8000-000000000001",
        email: "ops.admin@vdworkforce.com",
        phone: "9876543210",
        status: "ACTIVE",
      });
      expect(valid.success).toBe(true);
    });

    it("validates Client Company creation payload", () => {
      const valid = ClientCompanyCreateSchema.safeParse({
        companyName: "Acme Logistics Pvt Ltd",
        tradeName: "Acme Express",
        pan: "ABCDE1234F",
        gstin: "27ABCDE1234F1Z5",
        status: "ACTIVE",
      });
      expect(valid.success).toBe(true);
    });

    it("validates Candidate creation payload", () => {
      const valid = CandidateCreateSchema.safeParse({
        fullName: "Ramesh Kumar",
        phone: "9876543210",
        trade: "Warehouse Associate",
        experienceYears: 2,
        status: "SOURCED",
      });
      expect(valid.success).toBe(true);
    });

    it("validates Employee Master creation payload", () => {
      const valid = EmployeeMasterCreateSchema.safeParse({
        employeeCode: "VD-EMP-2026-0001",
        fullName: "Ramesh Kumar",
        phone: "9876543210",
        trade: "Warehouse Associate",
        experienceYears: 2,
        employmentStatus: "ACTIVE",
      });
      expect(valid.success).toBe(true);
    });

    it("validates Document Metadata creation payload", () => {
      const valid = DocumentMetadataCreateSchema.safeParse({
        ownerType: "EMPLOYEE",
        ownerId: "a0000000-0000-4000-8000-000000000002",
        documentType: "AADHAAR",
        r2ObjectKey:
          "documents/employees/a0000000-0000-4000-8000-000000000002/aadhaar.pdf",
        originalFilename: "aadhaar_card.pdf",
        mimeType: "application/pdf",
        fileSizeBytes: 204850,
        uploadStatus: "PENDING_UPLOAD",
      });
      expect(valid.success).toBe(true);
    });
  });
});
