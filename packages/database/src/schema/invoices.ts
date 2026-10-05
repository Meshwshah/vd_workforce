import {
  sqliteTable,
  text,
  integer,
  real,
  index,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";
import { sql } from "drizzle-orm";
import { clientCompanies } from "./clients";
import { payrollPeriods } from "./payroll";
import { deployments } from "./deployments";
import { documents } from "./documents";

export const invoices = sqliteTable(
  "invoices",
  {
    id: text("id").primaryKey(), // UUID v4
    clientCompanyId: text("client_company_id")
      .notNull()
      .references(() => clientCompanies.id, { onDelete: "restrict" }),
    invoiceNumber: text("invoice_number").notNull(), // Unique corporate invoice number e.g. 'INV-2026-10-001'
    billingPeriodId: text("billing_period_id").references(
      () => payrollPeriods.id,
      {
        onDelete: "restrict",
      },
    ),
    periodStartDate: text("period_start_date").notNull(), // 'YYYY-MM-DD'
    periodEndDate: text("period_end_date").notNull(), // 'YYYY-MM-DD'
    subtotalPaise: integer("subtotal_paise").notNull(),
    taxRatePercent: real("tax_rate_percent").notNull().default(18.0), // Standard GST rate 18%
    taxAmountPaise: integer("tax_amount_paise").notNull(),
    totalAmountPaise: integer("total_amount_paise").notNull(),
    status: text("status").notNull().default("DRAFT"), // 'DRAFT', 'ISSUED', 'PAID', 'CANCELLED'
    dueDate: text("due_date"), // 'YYYY-MM-DD'
    issuedDate: text("issued_date"), // 'YYYY-MM-DD'
    documentId: text("document_id").references(() => documents.id, {
      onDelete: "set null",
    }), // PDF invoice in R2
    createdAt: text("created_at")
      .notNull()
      .default(sql`(CURRENT_TIMESTAMP)`),
    updatedAt: text("updated_at")
      .notNull()
      .default(sql`(CURRENT_TIMESTAMP)`),
  },
  (table) => [
    uniqueIndex("idx_invoices_number_unique").on(table.invoiceNumber),
    index("idx_invoices_client_company_id").on(table.clientCompanyId),
    index("idx_invoices_status").on(table.status),
  ],
);

export const invoiceItems = sqliteTable(
  "invoice_items",
  {
    id: text("id").primaryKey(), // UUID v4
    invoiceId: text("invoice_id")
      .notNull()
      .references(() => invoices.id, { onDelete: "cascade" }),
    deploymentId: text("deployment_id").references(() => deployments.id, {
      onDelete: "restrict",
    }),
    description: text("description").notNull(),
    quantity: real("quantity").notNull(), // E.g. mandays (26.0) or shifts
    unitRatePaise: integer("unit_rate_paise").notNull(), // Contract billing rate per unit
    totalAmountPaise: integer("total_amount_paise").notNull(),
    createdAt: text("created_at")
      .notNull()
      .default(sql`(CURRENT_TIMESTAMP)`),
    updatedAt: text("updated_at")
      .notNull()
      .default(sql`(CURRENT_TIMESTAMP)`),
  },
  (table) => [
    index("idx_invoice_items_invoice_id").on(table.invoiceId),
    index("idx_invoice_items_deployment_id").on(table.deploymentId),
  ],
);

export type Invoice = typeof invoices.$inferSelect;
export type NewInvoice = typeof invoices.$inferInsert;
export type InvoiceItem = typeof invoiceItems.$inferSelect;
export type NewInvoiceItem = typeof invoiceItems.$inferInsert;
