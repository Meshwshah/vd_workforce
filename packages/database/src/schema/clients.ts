import { sqliteTable, text, index } from "drizzle-orm/sqlite-core";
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
  ],
);

export type ClientCompany = typeof clientCompanies.$inferSelect;
export type NewClientCompany = typeof clientCompanies.$inferInsert;
