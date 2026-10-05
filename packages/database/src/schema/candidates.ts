import { sqliteTable, text, integer, index } from "drizzle-orm/sqlite-core";
import { sql } from "drizzle-orm";

export const candidates = sqliteTable(
  "candidates",
  {
    id: text("id").primaryKey(), // UUID v4
    fullName: text("full_name").notNull(),
    phone: text("phone").notNull(),
    email: text("email"),
    qualification: text("qualification"),
    trade: text("trade").notNull(),
    experienceYears: integer("experience_years").notNull().default(0),
    aadhaarReference: text("aadhaar_reference"), // Sensitive PII token / encrypted reference
    panReference: text("pan_reference"),         // Sensitive PII token / encrypted reference
    status: text("status").notNull().default("SOURCED"), // 'SOURCED', 'SCREENING', 'INTERVIEW_SCHEDULED', 'SELECTED', 'REJECTED', 'ONBOARDING', 'HIRED'
    createdAt: text("created_at")
      .notNull()
      .default(sql`(CURRENT_TIMESTAMP)`),
    updatedAt: text("updated_at")
      .notNull()
      .default(sql`(CURRENT_TIMESTAMP)`),
  },
  (table) => [
    index("idx_candidates_status").on(table.status),
    index("idx_candidates_trade").on(table.trade),
    index("idx_candidates_phone").on(table.phone),
  ]
);

export type Candidate = typeof candidates.$inferSelect;
export type NewCandidate = typeof candidates.$inferInsert;
