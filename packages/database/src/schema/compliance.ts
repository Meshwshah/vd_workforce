import { sqliteTable, text, integer, index } from "drizzle-orm/sqlite-core";
import { sql } from "drizzle-orm";
import { clientCompanies } from "./clients";
import { sites } from "./sites";
import { documents } from "./documents";
import { users } from "./users";
import { payrollPeriods, payrollRuns } from "./payroll";

export const complianceRecords = sqliteTable(
  "compliance_records",
  {
    id: text("id").primaryKey(), // UUID v4
    clientCompanyId: text("client_company_id").references(
      () => clientCompanies.id,
      {
        onDelete: "restrict",
      },
    ),
    siteId: text("site_id").references(() => sites.id, {
      onDelete: "restrict",
    }),
    complianceType: text("compliance_type").notNull(), // 'PF_CHALLAN', 'ESIC_CHALLAN', 'CLRA_LICENSE', 'LABOUR_LICENSE', 'FORM_A_REGISTER', 'FORM_B_REGISTER', 'BONUS_RETURN'
    periodMonth: integer("period_month"), // 1 - 12 (if recurring monthly filing)
    periodYear: integer("period_year"), // e.g. 2026
    licenseNumber: text("license_number"),
    validFrom: text("valid_from"), // 'YYYY-MM-DD'
    validTo: text("valid_to"), // 'YYYY-MM-DD'
    dueDate: text("due_date"), // 'YYYY-MM-DD'
    filedDate: text("filed_date"), // 'YYYY-MM-DD'
    challanAmountPaise: integer("challan_amount_paise"),
    challanReferenceNumber: text("challan_reference_number"),
    documentId: text("document_id").references(() => documents.id, {
      onDelete: "set null",
    }), // Challan receipt in R2
    status: text("status").notNull().default("PENDING"), // 'PENDING', 'COMPLIED', 'EXPIRED', 'OVERDUE'
    createdAt: text("created_at")
      .notNull()
      .default(sql`(CURRENT_TIMESTAMP)`),
    updatedAt: text("updated_at")
      .notNull()
      .default(sql`(CURRENT_TIMESTAMP)`),
  },
  (table) => [
    index("idx_compliance_type_status").on(table.complianceType, table.status),
    index("idx_compliance_client_company_id").on(table.clientCompanyId),
    index("idx_compliance_due_date").on(table.dueDate),
  ],
);

export const labourLicences = sqliteTable(
  "labour_licences",
  {
    id: text("id").primaryKey(), // UUID v4
    licenceNumber: text("licence_number").notNull().unique(),
    licenceType: text("licence_type").notNull(), // 'CLRA_PRINCIPAL', 'CLRA_CONTRACTOR', 'FACTORY_ACT', 'INTERSTATE_MIGRANT', 'SHOP_ESTABLISHMENT'
    issuingAuthority: text("issuing_authority").notNull(),
    clientCompanyId: text("client_company_id").references(
      () => clientCompanies.id,
      { onDelete: "set null" },
    ),
    siteId: text("site_id").references(() => sites.id, {
      onDelete: "set null",
    }),
    maxWorkersPermitted: integer("max_workers_permitted").notNull(),
    validFrom: text("valid_from").notNull(), // 'YYYY-MM-DD'
    validTo: text("valid_to").notNull(), // 'YYYY-MM-DD'
    renewalDueDate: text("renewal_due_date").notNull(), // 'YYYY-MM-DD'
    status: text("status").notNull().default("ACTIVE"), // 'ACTIVE', 'EXPIRING_SOON', 'EXPIRED', 'RENEWAL_SUBMITTED'
    documentId: text("document_id").references(() => documents.id, {
      onDelete: "set null",
    }),
    notes: text("notes"),
    createdAt: text("created_at")
      .notNull()
      .default(sql`(CURRENT_TIMESTAMP)`),
    updatedAt: text("updated_at")
      .notNull()
      .default(sql`(CURRENT_TIMESTAMP)`),
  },
  (table) => [
    index("idx_labour_licences_client").on(table.clientCompanyId),
    index("idx_labour_licences_status").on(table.status),
    index("idx_labour_licences_renewal").on(table.renewalDueDate),
  ],
);

export const complianceTasks = sqliteTable(
  "compliance_tasks",
  {
    id: text("id").primaryKey(), // UUID v4
    complianceType: text("compliance_type").notNull(), // 'EPF_ECR', 'ESIC_MONTHLY', 'BONUS_FORM_C', 'CLRA_RETURN', 'PT_RETURN', 'LWF_RETURN'
    title: text("title").notNull(),
    periodMonth: integer("period_month").notNull(),
    periodYear: integer("period_year").notNull(),
    clientCompanyId: text("client_company_id").references(
      () => clientCompanies.id,
      { onDelete: "set null" },
    ),
    jurisdictionState: text("jurisdiction_state").notNull().default("GUJARAT"),
    dueDate: text("due_date").notNull(), // 'YYYY-MM-DD'
    status: text("status").notNull().default("PENDING"), // 'PENDING', 'GENERATED', 'SUBMITTED', 'COMPLIED', 'OVERDUE'
    totalAmountPaise: integer("total_amount_paise").default(0),
    employeeCount: integer("employee_count").default(0),
    payrollPeriodId: text("payroll_period_id").references(
      () => payrollPeriods.id,
      { onDelete: "set null" },
    ),
    payrollRunId: text("payroll_run_id").references(() => payrollRuns.id, {
      onDelete: "set null",
    }),
    generatedFileData: text("generated_file_data"),
    challanReference: text("challan_reference"),
    filedDate: text("filed_date"),
    assignedUserId: text("assigned_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: text("created_at")
      .notNull()
      .default(sql`(CURRENT_TIMESTAMP)`),
    updatedAt: text("updated_at")
      .notNull()
      .default(sql`(CURRENT_TIMESTAMP)`),
  },
  (table) => [
    index("idx_compliance_tasks_type").on(table.complianceType),
    index("idx_compliance_tasks_period").on(table.periodYear, table.periodMonth),
    index("idx_compliance_tasks_status").on(table.status),
    index("idx_compliance_tasks_due_date").on(table.dueDate),
  ],
);

export type ComplianceRecord = typeof complianceRecords.$inferSelect;
export type NewComplianceRecord = typeof complianceRecords.$inferInsert;
export type LabourLicence = typeof labourLicences.$inferSelect;
export type NewLabourLicence = typeof labourLicences.$inferInsert;
export type ComplianceTask = typeof complianceTasks.$inferSelect;
export type NewComplianceTask = typeof complianceTasks.$inferInsert;
