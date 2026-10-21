import {
  sqliteTable,
  text,
  integer,
  real,
  index,
} from "drizzle-orm/sqlite-core";
import { sql } from "drizzle-orm";
import { clientCompanies } from "./clients";

export const sites = sqliteTable(
  "sites",
  {
    id: text("id").primaryKey(), // UUID v4
    clientCompanyId: text("client_company_id")
      .notNull()
      .references(() => clientCompanies.id, { onDelete: "restrict" }),
    siteName: text("site_name").notNull(),
    siteCode: text("site_code"),
    description: text("description"), // Operational description
    address: text("address"),
    latitude: real("latitude"),
    longitude: real("longitude"),
    geofenceRadiusMeters: integer("geofence_radius_meters").default(100),
    punchPolicy: text("punch_policy").notNull().default("GPS"), // 'BIOMETRIC', 'FACE', 'GPS', 'QR'
    status: text("status").notNull().default("ACTIVE"), // 'ACTIVE', 'INACTIVE'
    createdAt: text("created_at")
      .notNull()
      .default(sql`(CURRENT_TIMESTAMP)`),
    updatedAt: text("updated_at")
      .notNull()
      .default(sql`(CURRENT_TIMESTAMP)`),
  },
  (table) => [
    index("idx_sites_client_company_id").on(table.clientCompanyId),
    index("idx_sites_status").on(table.status),
  ],
);

export type Site = typeof sites.$inferSelect;
export type NewSite = typeof sites.$inferInsert;
