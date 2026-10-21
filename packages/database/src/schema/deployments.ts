import { sqliteTable, text, integer, index } from "drizzle-orm/sqlite-core";
import { sql } from "drizzle-orm";
import { employees } from "./employees";
import { clientCompanies } from "./clients";
import { sites } from "./sites";
import { shifts } from "./shifts";

export const deployments = sqliteTable(
  "deployments",
  {
    id: text("id").primaryKey(), // UUID v4
    employeeId: text("employee_id")
      .notNull()
      .references(() => employees.id, { onDelete: "restrict" }),
    clientCompanyId: text("client_company_id")
      .notNull()
      .references(() => clientCompanies.id, { onDelete: "restrict" }),
    siteId: text("site_id")
      .notNull()
      .references(() => sites.id, { onDelete: "restrict" }),
    shiftId: text("shift_id").references(() => shifts.id, {
      onDelete: "restrict",
    }),
    startDate: text("start_date").notNull(), // 'YYYY-MM-DD'
    endDate: text("end_date"), // 'YYYY-MM-DD' (nullable for open-ended assignments)
    billingRatePaise: integer("billing_rate_paise").notNull(), // Client agreed billing rate in paise
    billingCycle: text("billing_cycle").notNull().default("MONTHLY"), // 'MONTHLY', 'DAILY', 'HOURLY'
    trade: text("trade").notNull(), // Deployed role/trade title
    status: text("status").notNull().default("ACTIVE"), // 'ACTIVE', 'COMPLETED', 'TERMINATED', 'TRANSFERRED'
    notes: text("notes"), // Assignment remarks, transfer/completion notes
    createdAt: text("created_at")
      .notNull()
      .default(sql`(CURRENT_TIMESTAMP)`),
    updatedAt: text("updated_at")
      .notNull()
      .default(sql`(CURRENT_TIMESTAMP)`),
  },
  (table) => [
    index("idx_deployments_employee_id").on(table.employeeId),
    index("idx_deployments_client_company_id").on(table.clientCompanyId),
    index("idx_deployments_site_id").on(table.siteId),
    index("idx_deployments_status").on(table.status),
    index("idx_deployments_dates").on(table.startDate, table.endDate),
  ],
);

export type Deployment = typeof deployments.$inferSelect;
export type NewDeployment = typeof deployments.$inferInsert;
