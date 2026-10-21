import { z } from "zod";

export const LabourLicenceCreateSchema = z.object({
  licenceNumber: z.string().trim().min(3).max(100),
  licenceType: z.enum([
    "CLRA_PRINCIPAL",
    "CLRA_CONTRACTOR",
    "FACTORY_ACT",
    "INTERSTATE_MIGRANT",
    "SHOP_ESTABLISHMENT",
  ]),
  issuingAuthority: z.string().trim().min(2).max(150),
  clientCompanyId: z.string().uuid("Invalid client ID").optional().nullable(),
  siteId: z.string().uuid("Invalid site ID").optional().nullable(),
  maxWorkersPermitted: z.number().int().positive("Must permit at least 1 worker"),
  validFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Format must be YYYY-MM-DD"),
  validTo: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Format must be YYYY-MM-DD"),
  renewalDueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Format must be YYYY-MM-DD"),
  status: z.enum(["ACTIVE", "EXPIRING_SOON", "EXPIRED", "RENEWAL_SUBMITTED"]).default("ACTIVE"),
  documentId: z.string().uuid("Invalid document ID").optional().nullable(),
  notes: z.string().trim().max(500).optional().nullable(),
});

export type LabourLicenceCreateInput = z.infer<typeof LabourLicenceCreateSchema>;

export const ComplianceTaskGenerateSchema = z.object({
  complianceType: z.enum([
    "EPF_ECR",
    "ESIC_MONTHLY",
    "BONUS_FORM_C",
    "CLRA_RETURN",
    "PT_RETURN",
    "LWF_RETURN",
  ]),
  periodMonth: z.number().int().min(1).max(12),
  periodYear: z.number().int().min(2020).max(2100),
  clientCompanyId: z.string().uuid("Invalid client ID").optional().nullable(),
  jurisdictionState: z.string().trim().default("GUJARAT").optional(),
});

export type ComplianceTaskGenerateInput = z.infer<typeof ComplianceTaskGenerateSchema>;

export const ComplianceTaskUpdateSchema = z.object({
  status: z.enum(["PENDING", "GENERATED", "SUBMITTED", "COMPLIED", "OVERDUE"]),
  challanReference: z.string().trim().min(3).optional().nullable(),
  filedDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Format must be YYYY-MM-DD").optional().nullable(),
  notes: z.string().trim().max(500).optional().nullable(),
});

export type ComplianceTaskUpdateInput = z.infer<typeof ComplianceTaskUpdateSchema>;
