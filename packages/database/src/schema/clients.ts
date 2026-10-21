import { sqliteTable, text, integer, index } from "drizzle-orm/sqlite-core";
import { sql } from "drizzle-orm";

export const clientCompanies = sqliteTable(
  "client_companies",
  {
    id: text("id").primaryKey(), // UUID v4
    companyName: text("company_name").notNull(),
    tradeName: text("trade_name"),
    pan: text("pan"),
    gstin: text("gstin"),
    primaryContactName: text("primary_contact_name"),
    primaryContactEmail: text("primary_contact_email"),
    primaryContactPhone: text("primary_contact_phone"),
    billingAddress: text("billing_address"),
    status: text("status").notNull().default("ACTIVE"), // 'ACTIVE', 'INACTIVE', 'SUSPENDED'

    // Contract terms (Day 9 Foundation)
    contractStartDate: text("contract_start_date"), // YYYY-MM-DD
    contractEndDate: text("contract_end_date"), // YYYY-MM-DD
    contractReference: text("contract_reference"), // e.g. CNT-2026-001
    contractStatus: text("contract_status").notNull().default("ACTIVE"), // 'DRAFT', 'ACTIVE', 'EXPIRED', 'TERMINATED'
    contractTerms: text("contract_terms"), // Terms notes / description

    // Billing configuration (Day 9 Foundation - Integer Paise)
    billingRatePaise: integer("billing_rate_paise").notNull().default(0), // Mandatory Integer Paise Guarantee (e.g. ₹25,000 = 2500000 paise)
    billingUnit: text("billing_unit").notNull().default("MONTHLY"), // 'HOURLY', 'DAILY', 'MONTHLY'
    paymentTermsDays: integer("payment_terms_days").notNull().default(30), // Standard payment window (days)

    // Attendance policy configuration (Day 19 Foundation)
    punchPolicy: text("punch_policy").notNull().default("GPS"), // 'BIOMETRIC', 'FACE', 'GPS', 'QR'

    createdAt: text("created_at")
      .notNull()
      .default(sql`(CURRENT_TIMESTAMP)`),
    updatedAt: text("updated_at")
      .notNull()
      .default(sql`(CURRENT_TIMESTAMP)`),
  },
  (table) => [
    index("idx_client_companies_status").on(table.status),
    index("idx_client_companies_pan").on(table.pan),
    index("idx_client_companies_contract_status").on(table.contractStatus),
  ],
);

export type ClientCompany = typeof clientCompanies.$inferSelect;
export type NewClientCompany = typeof clientCompanies.$inferInsert;
