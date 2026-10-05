import {
  sqliteTable,
  text,
  integer,
  index,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";
import { sql } from "drizzle-orm";
import { users } from "./users";

export const userSessions = sqliteTable(
  "user_sessions",
  {
    id: text("id").primaryKey(), // UUID v4 session ID
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull(), // SHA-256 hash of the bearer token secret (Raw tokens NEVER stored)
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    expiresAt: text("expires_at").notNull(), // ISO-8601 UTC timestamp
    revokedAt: text("revoked_at"), // ISO-8601 UTC timestamp (Set on logout)
    createdAt: text("created_at")
      .notNull()
      .default(sql`(CURRENT_TIMESTAMP)`),
    lastActiveAt: text("last_active_at")
      .notNull()
      .default(sql`(CURRENT_TIMESTAMP)`),
  },
  (table) => [
    index("idx_sessions_user_id").on(table.userId),
    uniqueIndex("idx_sessions_token_hash").on(table.tokenHash),
    index("idx_sessions_expires_at").on(table.expiresAt),
  ],
);

export const loginAttempts = sqliteTable(
  "login_attempts",
  {
    id: text("id").primaryKey(), // UUID v4
    identifier: text("identifier").notNull(), // Normalized email or phone (lowercased)
    ipAddress: text("ip_address"),
    failedAttempts: integer("failed_attempts").notNull().default(1),
    lockedUntil: text("locked_until"), // ISO-8601 UTC timestamp when account lock expires
    lastAttemptAt: text("last_attempt_at")
      .notNull()
      .default(sql`(CURRENT_TIMESTAMP)`),
    createdAt: text("created_at")
      .notNull()
      .default(sql`(CURRENT_TIMESTAMP)`),
    updatedAt: text("updated_at")
      .notNull()
      .default(sql`(CURRENT_TIMESTAMP)`),
  },
  (table) => [
    uniqueIndex("idx_login_attempts_identifier").on(table.identifier),
    index("idx_login_attempts_locked_until").on(table.lockedUntil),
  ],
);

export type UserSession = typeof userSessions.$inferSelect;
export type NewUserSession = typeof userSessions.$inferInsert;
export type LoginAttempt = typeof loginAttempts.$inferSelect;
export type NewLoginAttempt = typeof loginAttempts.$inferInsert;
