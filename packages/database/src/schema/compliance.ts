import { sqliteTable, text, integer, index } from "drizzle-orm/sqlite-core";
import { sql } from "drizzle-orm";
import { clientCompanies } from "./clients";
import { sites } from "./sites";
import { documents } from "./documents";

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

export type ComplianceRecord = typeof complianceRecords.$inferSelect;
export type NewComplianceRecord = typeof complianceRecords.$inferInsert;
