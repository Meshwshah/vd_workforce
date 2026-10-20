import { sqliteTable, text, integer, index, uniqueIndex } from "drizzle-orm/sqlite-core";
import { sql } from "drizzle-orm";
import { institutes } from "./institutes";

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
    aadhaarReference: text("aadhaar_reference"), // Sensitive PII token / masked reference e.g. XXXXXXXX1234
    aadhaarHash: text("aadhaar_hash"), // Keyed HMAC-SHA256 for duplicate check
    panReference: text("pan_reference"), // Sensitive PII token / encrypted reference
    sourcingChannel: text("sourcing_channel").notNull().default("WALK_IN"), // 'WALK_IN', 'REFERRAL', 'MOBILIZATION_DRIVE', 'CAMPUS_DRIVE'
    referredBy: text("referred_by"), // Name/contact of referrer if REFERRAL
    driveName: text("drive_name"), // Drive name/campaign if MOBILIZATION_DRIVE
    driveLocation: text("drive_location"), // Location of mobilization drive
    instituteId: text("institute_id").references(() => institutes.id, {
      onDelete: "set null",
    }), // Associated institute if CAMPUS_DRIVE
    notes: text("notes"), // Intake notes
    status: text("status").notNull().default("SOURCED"), // 'SOURCED', 'SCREENING', 'INTERVIEW_SCHEDULED', 'SELECTED', 'REJECTED', 'ONBOARDING', 'HIRED'
    createdAt: text("created_at")
      .notNull()
      .default(sql`(CURRENT_TIMESTAMP)`),
    updatedAt: text("updated_at")
      .notNull()
      .default(sql`(CURRENT_TIMESTAMP)`),
  },
  (table) => [
    uniqueIndex("idx_candidates_phone").on(table.phone),
    uniqueIndex("idx_candidates_aadhaar_hash").on(table.aadhaarHash),
    index("idx_candidates_sourcing_channel").on(table.sourcingChannel),
    index("idx_candidates_institute_id").on(table.instituteId),
    index("idx_candidates_status").on(table.status),
    index("idx_candidates_trade").on(table.trade),
  ],
);

export type Candidate = typeof candidates.$inferSelect;
export type NewCandidate = typeof candidates.$inferInsert;
