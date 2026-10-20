import {
  sqliteTable,
  text,
  integer,
  index,
} from "drizzle-orm/sqlite-core";
import { sql } from "drizzle-orm";
import { candidates } from "./candidates";
import { users } from "./users";

/**
 * Candidate Screening Assessments Table
 * Preserves full history of candidate trade competency assessments.
 * Score criteria are strictly normalized and validated on the server.
 */
export const candidateAssessments = sqliteTable(
  "candidate_assessments",
  {
    id: text("id").primaryKey(), // UUID v4
    candidateId: text("candidate_id")
      .notNull()
      .references(() => candidates.id, { onDelete: "cascade" }),
    assessorUserId: text("assessor_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    trade: text("trade").notNull(),
    assessmentDate: text("assessment_date").notNull(), // 'YYYY-MM-DD'
    technicalKnowledgeScore: integer("technical_knowledge_score").notNull(), // 0 to 25
    practicalSkillScore: integer("practical_skill_score").notNull(), // 0 to 25
    safetyAwarenessScore: integer("safety_awareness_score").notNull(), // 0 to 25
    reliabilityAttitudeScore: integer("reliability_attitude_score").notNull(), // 0 to 25
    totalScore: integer("total_score").notNull(), // 0 to 100 (server-calculated sum)
    outcome: text("outcome").notNull(), // 'PASSED', 'FAILED', 'NEEDS_REVIEW'
    notes: text("notes"),
    createdAt: text("created_at")
      .notNull()
      .default(sql`(CURRENT_TIMESTAMP)`),
    updatedAt: text("updated_at")
      .notNull()
      .default(sql`(CURRENT_TIMESTAMP)`),
  },
  (table) => [
    index("idx_assessments_candidate_id").on(table.candidateId),
    index("idx_assessments_trade").on(table.trade),
    index("idx_assessments_outcome").on(table.outcome),
    index("idx_assessments_date").on(table.assessmentDate),
  ],
);

export type CandidateAssessment = typeof candidateAssessments.$inferSelect;
export type NewCandidateAssessment = typeof candidateAssessments.$inferInsert;

/**
 * Candidate Interviews Table
 * Tracks scheduled interview rounds, assigned interviewers, outcomes, and feedback.
 */
export const candidateInterviews = sqliteTable(
  "candidate_interviews",
  {
    id: text("id").primaryKey(), // UUID v4
    candidateId: text("candidate_id")
      .notNull()
      .references(() => candidates.id, { onDelete: "cascade" }),
    assessmentId: text("assessment_id").references(
      () => candidateAssessments.id,
      { onDelete: "set null" },
    ),
    interviewerUserId: text("interviewer_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    interviewType: text("interview_type").notNull().default("TECHNICAL"), // 'TECHNICAL', 'HR', 'CLIENT_PREVIEW', 'FINAL'
    scheduledAt: text("scheduled_at").notNull(), // ISO timestamp
    status: text("status").notNull().default("SCHEDULED"), // 'SCHEDULED', 'COMPLETED', 'CANCELLED', 'NO_SHOW'
    outcome: text("outcome").notNull().default("PENDING"), // 'PENDING', 'SELECTED', 'REJECTED', 'HOLD'
    feedback: text("feedback"),
    rating: integer("rating"), // Optional 1 to 5 overall rating
    createdAt: text("created_at")
      .notNull()
      .default(sql`(CURRENT_TIMESTAMP)`),
    updatedAt: text("updated_at")
      .notNull()
      .default(sql`(CURRENT_TIMESTAMP)`),
  },
  (table) => [
    index("idx_interviews_candidate_id").on(table.candidateId),
    index("idx_interviews_interviewer").on(table.interviewerUserId),
    index("idx_interviews_status").on(table.status),
    index("idx_interviews_scheduled_at").on(table.scheduledAt),
  ],
);

export type CandidateInterview = typeof candidateInterviews.$inferSelect;
export type NewCandidateInterview = typeof candidateInterviews.$inferInsert;
