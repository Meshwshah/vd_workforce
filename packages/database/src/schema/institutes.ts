import { sqliteTable, text, index, uniqueIndex } from "drizzle-orm/sqlite-core";
import { sql } from "drizzle-orm";
import { candidates } from "./candidates";

export const institutes = sqliteTable(
  "institutes",
  {
    id: text("id").primaryKey(), // UUID v4
    instituteName: text("institute_name").notNull(),
    instituteCode: text("institute_code").unique(), // e.g. 'ITI-PUNE-01'
    contactPerson: text("contact_person"),
    email: text("email"),
    phone: text("phone"),
    city: text("city"),
    status: text("status").notNull().default("ACTIVE"), // 'ACTIVE', 'INACTIVE'
    createdAt: text("created_at")
      .notNull()
      .default(sql`(CURRENT_TIMESTAMP)`),
    updatedAt: text("updated_at")
      .notNull()
      .default(sql`(CURRENT_TIMESTAMP)`),
  },
  (table) => [index("idx_institutes_status").on(table.status)],
);

export const campusDrives = sqliteTable(
  "campus_drives",
  {
    id: text("id").primaryKey(), // UUID v4
    instituteId: text("institute_id")
      .notNull()
      .references(() => institutes.id, { onDelete: "restrict" }),
    title: text("title").notNull(), // e.g. 'Annual ITI Campus Placement Drive 2026'
    driveDate: text("drive_date").notNull(), // 'YYYY-MM-DD'
    location: text("location"),
    status: text("status").notNull().default("SCHEDULED"), // 'SCHEDULED', 'COMPLETED', 'CANCELLED'
    createdAt: text("created_at")
      .notNull()
      .default(sql`(CURRENT_TIMESTAMP)`),
    updatedAt: text("updated_at")
      .notNull()
      .default(sql`(CURRENT_TIMESTAMP)`),
  },
  (table) => [
    index("idx_campus_drives_institute").on(table.instituteId),
    index("idx_campus_drives_date").on(table.driveDate),
  ],
);

export const campusRegistrations = sqliteTable(
  "campus_registrations",
  {
    id: text("id").primaryKey(), // UUID v4
    campusDriveId: text("campus_drive_id")
      .notNull()
      .references(() => campusDrives.id, { onDelete: "restrict" }),
    candidateId: text("candidate_id")
      .notNull()
      .references(() => candidates.id, { onDelete: "restrict" }),
    interviewStatus: text("interview_status").notNull().default("REGISTERED"), // 'REGISTERED', 'INTERVIEWED', 'SELECTED', 'REJECTED'
    joiningStatus: text("joining_status").notNull().default("PENDING"), // 'PENDING', 'ONBOARDING', 'JOINED', 'DROPPED'
    createdAt: text("created_at")
      .notNull()
      .default(sql`(CURRENT_TIMESTAMP)`),
    updatedAt: text("updated_at")
      .notNull()
      .default(sql`(CURRENT_TIMESTAMP)`),
  },
  (table) => [
    uniqueIndex("idx_campus_reg_drive_cand").on(
      table.campusDriveId,
      table.candidateId,
    ),
    index("idx_campus_reg_drive").on(table.campusDriveId),
    index("idx_campus_reg_interview").on(table.interviewStatus),
  ],
);

export type Institute = typeof institutes.$inferSelect;
export type NewInstitute = typeof institutes.$inferInsert;
export type CampusDrive = typeof campusDrives.$inferSelect;
export type NewCampusDrive = typeof campusDrives.$inferInsert;
export type CampusRegistration = typeof campusRegistrations.$inferSelect;
export type NewCampusRegistration = typeof campusRegistrations.$inferInsert;
