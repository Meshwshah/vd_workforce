import { sqliteTable, text, integer, index } from "drizzle-orm/sqlite-core";
import { sql } from "drizzle-orm";
import { clientCompanies } from "./clients";
import { sites } from "./sites";

export const shifts = sqliteTable(
  "shifts",
  {
    id: text("id").primaryKey(), // UUID v4
    clientCompanyId: text("client_company_id")
      .notNull()
      .references(() => clientCompanies.id, { onDelete: "restrict" }),
    siteId: text("site_id").references(() => sites.id, {
      onDelete: "restrict",
    }), // Extensible: NULL = client-wide default; Set = site-specific
    shiftName: text("shift_name").notNull(),
    shiftCode: text("shift_code"), // e.g. 'S1', 'GEN', 'NIGHT'
    startTime: text("start_time").notNull(), // 'HH:MM' e.g. '08:00'
    endTime: text("end_time").notNull(), // 'HH:MM' e.g. '17:00'
    graceTimeMinutes: integer("grace_time_minutes").default(15),
    breakDurationMinutes: integer("break_duration_minutes").default(60),
    status: text("status").notNull().default("ACTIVE"), // 'ACTIVE', 'INACTIVE'
    createdAt: text("created_at")
      .notNull()
      .default(sql`(CURRENT_TIMESTAMP)`),
    updatedAt: text("updated_at")
      .notNull()
      .default(sql`(CURRENT_TIMESTAMP)`),
  },
  (table) => [
    index("idx_shifts_client_company_id").on(table.clientCompanyId),
    index("idx_shifts_site_id").on(table.siteId),
    index("idx_shifts_status").on(table.status),
  ],
);

export type Shift = typeof shifts.$inferSelect;
export type NewShift = typeof shifts.$inferInsert;
