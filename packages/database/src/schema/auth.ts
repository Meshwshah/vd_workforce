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

export const otpRequests = sqliteTable(
  "otp_requests",
  {
    id: text("id").primaryKey(), // UUID v4
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    phone: text("phone").notNull(), // Normalized 10-digit Indian phone number
    otpHash: text("otp_hash").notNull(), // Cryptographic SHA-256 hash of salt + OTP (Raw OTP is NEVER stored)
    salt: text("salt").notNull(), // 16-byte random hex salt
    expiresAt: text("expires_at").notNull(), // ISO-8601 UTC timestamp
    attempts: integer("attempts").notNull().default(0), // Failed attempts on this OTP
    maxAttempts: integer("max_attempts").notNull().default(3), // Max verification attempts
    status: text("status").notNull().default("PENDING"), // 'PENDING', 'VERIFIED', 'EXPIRED', 'MAX_ATTEMPTS_EXCEEDED'
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    requestId: text("request_id"),
    consumedAt: text("consumed_at"), // ISO-8601 UTC timestamp when verified
    createdAt: text("created_at")
      .notNull()
      .default(sql`(CURRENT_TIMESTAMP)`),
    updatedAt: text("updated_at")
      .notNull()
      .default(sql`(CURRENT_TIMESTAMP)`),
  },
  (table) => [
    index("idx_otp_requests_phone").on(table.phone),
    index("idx_otp_requests_user_id").on(table.userId),
    index("idx_otp_requests_expires_at").on(table.expiresAt),
    index("idx_otp_requests_status").on(table.status),
    index("idx_otp_requests_created_at").on(table.createdAt),
  ],
);

export const passwordResetTokens = sqliteTable(
  "password_reset_tokens",
  {
    id: text("id").primaryKey(), // UUID v4
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull(), // Cryptographic SHA-256 hash of single-use reset token
    expiresAt: text("expires_at").notNull(), // ISO-8601 UTC timestamp (1 hour TTL)
    usedAt: text("used_at"), // Nullable ISO-8601 UTC timestamp when redeemed
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    requestId: text("request_id"),
    createdAt: text("created_at")
      .notNull()
      .default(sql`(CURRENT_TIMESTAMP)`),
    updatedAt: text("updated_at")
      .notNull()
      .default(sql`(CURRENT_TIMESTAMP)`),
  },
  (table) => [
    uniqueIndex("idx_password_reset_tokens_hash").on(table.tokenHash),
    index("idx_password_reset_tokens_user_id").on(table.userId),
    index("idx_password_reset_tokens_expires_at").on(table.expiresAt),
  ],
);

export type UserSession = typeof userSessions.$inferSelect;
export type NewUserSession = typeof userSessions.$inferInsert;
export type LoginAttempt = typeof loginAttempts.$inferSelect;
export type NewLoginAttempt = typeof loginAttempts.$inferInsert;
export type OtpRequest = typeof otpRequests.$inferSelect;
export type NewOtpRequest = typeof otpRequests.$inferInsert;
export type PasswordResetToken = typeof passwordResetTokens.$inferSelect;
export type NewPasswordResetToken = typeof passwordResetTokens.$inferInsert;
