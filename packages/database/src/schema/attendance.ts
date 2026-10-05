import {
  sqliteTable,
  text,
  integer,
  real,
  index,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";
import { sql } from "drizzle-orm";
import { employees } from "./employees";
import { deployments } from "./deployments";
import { sites } from "./sites";
import { users } from "./users";

export const attendanceRecords = sqliteTable(
  "attendance_records",
  {
    id: text("id").primaryKey(), // UUID v4
    employeeId: text("employee_id")
      .notNull()
      .references(() => employees.id, { onDelete: "restrict" }),
    deploymentId: text("deployment_id").references(() => deployments.id, {
      onDelete: "restrict",
    }),
    siteId: text("site_id").references(() => sites.id, {
      onDelete: "restrict",
    }),
    attendanceDate: text("attendance_date").notNull(), // 'YYYY-MM-DD'
    status: text("status").notNull().default("PRESENT"), // 'PRESENT', 'ABSENT', 'HALF_DAY', 'ON_LEAVE', 'WEEKLY_OFF', 'HOLIDAY'
    firstInTime: text("first_in_time"), // ISO-8601 UTC timestamp
    lastOutTime: text("last_out_time"), // ISO-8601 UTC timestamp
    totalWorkMinutes: integer("total_work_minutes").default(0),
    overtimeMinutes: integer("overtime_minutes").default(0),
    isLate: integer("is_late", { mode: "boolean" }).default(false),
    lateMinutes: integer("late_minutes").default(0),
    isCorrected: integer("is_corrected", { mode: "boolean" }).default(false),
    correctionReason: text("correction_reason"),
    correctedByUserId: text("corrected_by_user_id").references(() => users.id, {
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
    uniqueIndex("idx_attendance_records_emp_date").on(
      table.employeeId,
      table.attendanceDate,
    ),
    index("idx_attendance_records_deployment").on(table.deploymentId),
    index("idx_attendance_records_site_date").on(
      table.siteId,
      table.attendanceDate,
    ),
    index("idx_attendance_records_status").on(table.status),
  ],
);

export const attendancePunches = sqliteTable(
  "attendance_punches",
  {
    id: text("id").primaryKey(), // UUID v4
    attendanceRecordId: text("attendance_record_id").references(
      () => attendanceRecords.id,
      {
        onDelete: "cascade",
      },
    ),
    employeeId: text("employee_id")
      .notNull()
      .references(() => employees.id, { onDelete: "restrict" }),
    siteId: text("site_id").references(() => sites.id, {
      onDelete: "restrict",
    }),
    punchType: text("punch_type").notNull(), // 'IN', 'OUT'
    punchMethod: text("punch_method").notNull(), // 'GPS', 'QR', 'FACE', 'BIOMETRIC'
    punchTime: text("punch_time").notNull(), // Server-authoritative ISO-8601 timestamp
    latitude: real("latitude"),
    longitude: real("longitude"),
    deviceInfo: text("device_info"), // Hardware / App client information
    rawPayload: text("raw_payload"), // Original biometric / scanner telemetry packet
    createdAt: text("created_at")
      .notNull()
      .default(sql`(CURRENT_TIMESTAMP)`),
  },
  (table) => [
    index("idx_punches_emp_time").on(table.employeeId, table.punchTime),
    index("idx_punches_record").on(table.attendanceRecordId),
    index("idx_punches_site").on(table.siteId),
  ],
);

export type AttendanceRecord = typeof attendanceRecords.$inferSelect;
export type NewAttendanceRecord = typeof attendanceRecords.$inferInsert;
export type AttendancePunch = typeof attendancePunches.$inferSelect;
export type NewAttendancePunch = typeof attendancePunches.$inferInsert;
