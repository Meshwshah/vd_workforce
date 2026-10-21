import { sqliteTable, text, integer, real, index } from "drizzle-orm/sqlite-core";
import { sql } from "drizzle-orm";
import { clientCompanies } from "./clients";
import { sites } from "./sites";
import { users } from "./users";

export const vacancyRequests = sqliteTable(
  "vacancy_requests",
  {
    id: text("id").primaryKey(), // UUID v4
    clientCompanyId: text("client_company_id")
      .notNull()
      .references(() => clientCompanies.id, { onDelete: "restrict" }),
    siteId: text("site_id")
      .notNull()
      .references(() => sites.id, { onDelete: "restrict" }),
    trade: text("trade").notNull(), // Trade/skill requested e.g. 'CNC Operator', 'Fitter', 'Welder'
    requiredCount: integer("required_count").notNull(), // Number of additional workers requested
    fulfilledCount: integer("fulfilled_count").notNull().default(0), // Number of deployed/assigned candidates
    experienceYears: real("experience_years").default(0), // Minimum experience requested
    requestedStartDate: text("requested_start_date").notNull(), // 'YYYY-MM-DD'
    urgency: text("urgency").notNull().default("STANDARD"), // 'STANDARD', 'HIGH', 'CRITICAL'
    status: text("status").notNull().default("OPEN"), // 'OPEN', 'IN_PROGRESS', 'FULFILLED', 'CANCELLED'
    notes: text("notes"), // Additional job descriptions or shift preferences
    createdByUserId: text("created_by_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    createdAt: text("created_at")
      .notNull()
      .default(sql`(CURRENT_TIMESTAMP)`),
    updatedAt: text("updated_at")
      .notNull()
      .default(sql`(CURRENT_TIMESTAMP)`),
  },
  (table) => [
    index("idx_vacancy_client").on(table.clientCompanyId),
    index("idx_vacancy_site").on(table.siteId),
    index("idx_vacancy_status").on(table.status),
    index("idx_vacancy_trade").on(table.trade),
  ],
);

export type VacancyRequest = typeof vacancyRequests.$inferSelect;
export type NewVacancyRequest = typeof vacancyRequests.$inferInsert;
