import { sqliteTable, text } from "drizzle-orm/sqlite-core";
import { sql } from "drizzle-orm";

export const roles = sqliteTable("roles", {
  id: text("id").primaryKey(), // UUID v4
  name: text("name").notNull().unique(), // 'OPS', 'CLIENT', 'INSTITUTE', 'EMPLOYEE'
  description: text("description"),
  createdAt: text("created_at")
    .notNull()
    .default(sql`(CURRENT_TIMESTAMP)`),
  updatedAt: text("updated_at")
    .notNull()
    .default(sql`(CURRENT_TIMESTAMP)`),
});

export type Role = typeof roles.$inferSelect;
export type NewRole = typeof roles.$inferInsert;
