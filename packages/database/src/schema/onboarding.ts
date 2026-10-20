import {
  sqliteTable,
  text,
  integer,
  index,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";
import { sql } from "drizzle-orm";
import { candidates } from "./candidates";
import { users } from "./users";

/**
 * Candidate Onboarding & Pre-Joining Workflow Table
 * Tracks statutory pre-onboarding verification, joining kit issuance,
 * checklist verification, and approved conversion to Employee Master.
 */
export const candidateOnboarding = sqliteTable(
  "candidate_onboarding",
  {
    id: text("id").primaryKey(), // UUID v4
    candidateId: text("candidate_id")
      .notNull()
      .references(() => candidates.id, { onDelete: "cascade" }),
    status: text("status").notNull().default("INITIATED"), // 'INITIATED', 'IN_PROGRESS', 'APPROVED', 'REJECTED', 'COMPLETED'
    initiatedByUserId: text("initiated_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    reviewedByUserId: text("reviewed_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    reviewNotes: text("review_notes"),
    joiningDate: text("joining_date").notNull(), // 'YYYY-MM-DD'
    reportingLocation: text("reporting_location").notNull(),
    emergencyContactName: text("emergency_contact_name"),
    emergencyContactPhone: text("emergency_contact_phone"),
    emergencyContactRelation: text("emergency_contact_relation"),

    // Bank Details verified during onboarding
    bankAccountNumber: text("bank_account_number"),
    bankIfscCode: text("bank_ifsc_code"),
    bankName: text("bank_name"),

    // Statutory Numbers verified during onboarding
    uanNumber: text("uan_number"),
    esicNumber: text("esic_number"),

    // Statutory Onboarding Checklist Flags (0 = Pending, 1 = Verified)
    identityVerified: integer("identity_verified").notNull().default(0),
    addressProofVerified: integer("address_proof_verified").notNull().default(0),
    bankDetailsVerified: integer("bank_details_verified").notNull().default(0),
    statutoryFormsSigned: integer("statutory_forms_signed").notNull().default(0),
    medicalFitnessVerified: integer("medical_fitness_verified").notNull().default(0),
    joiningKitIssued: integer("joining_kit_issued").notNull().default(0),

    createdAt: text("created_at")
      .notNull()
      .default(sql`(CURRENT_TIMESTAMP)`),
    updatedAt: text("updated_at")
      .notNull()
      .default(sql`(CURRENT_TIMESTAMP)`),
  },
  (table) => [
    uniqueIndex("idx_onboarding_candidate_unique").on(table.candidateId),
    index("idx_onboarding_status").on(table.status),
    index("idx_onboarding_joining_date").on(table.joiningDate),
  ],
);

export type CandidateOnboarding = typeof candidateOnboarding.$inferSelect;
export type NewCandidateOnboarding = typeof candidateOnboarding.$inferInsert;
