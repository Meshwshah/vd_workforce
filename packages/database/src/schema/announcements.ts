import { sqliteTable, text, index } from "drizzle-orm/sqlite-core";
import { sql } from "drizzle-orm";
import { users } from "./users";
import { clientCompanies } from "./clients";

export const announcements = sqliteTable(
  "announcements",
  {
    id: text("id").primaryKey(), // UUID v4
    title: text("title").notNull(),
    content: text("content").notNull(),
    audienceScope: text("audience_scope").notNull().default("ALL"), // 'ALL', 'CLIENT_SCOPED', 'TRADE_SCOPED'
    clientCompanyId: text("client_company_id").references(
      () => clientCompanies.id,
      {
        onDelete: "set null",
      },
    ),
    targetTrade: text("target_trade"), // Target trade filter if audienceScope === 'TRADE_SCOPED'
    status: text("status").notNull().default("DRAFT"), // 'DRAFT', 'PUBLISHED', 'ARCHIVED'
    publishedAt: text("published_at"), // ISO-8601 UTC timestamp
    createdByUserId: text("created_by_user_id").references(() => users.id, {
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
    index("idx_announcements_status").on(table.status),
    index("idx_announcements_audience").on(table.audienceScope),
    index("idx_announcements_client").on(table.clientCompanyId),
  ],
);

export type Announcement = typeof announcements.$inferSelect;
export type NewAnnouncement = typeof announcements.$inferInsert;
