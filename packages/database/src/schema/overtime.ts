import { sqliteTable, text, real, index } from "drizzle-orm/sqlite-core";
import { sql } from "drizzle-orm";
import { employees } from "./employees";
import { deployments } from "./deployments";
import { attendanceRecords } from "./attendance";
import { users } from "./users";

export const overtimeRequests = sqliteTable(
  "overtime_requests",
  {
    id: text("id").primaryKey(), // UUID v4
    employeeId: text("employee_id")
      .notNull()
      .references(() => employees.id, { onDelete: "restrict" }),
    deploymentId: text("deployment_id").references(() => deployments.id, {
      onDelete: "restrict",
    }),
    attendanceRecordId: text("attendance_record_id").references(
      () => attendanceRecords.id,
      {
        onDelete: "restrict",
      },
    ),
    overtimeDate: text("overtime_date").notNull(), // 'YYYY-MM-DD'
    otHours: real("ot_hours").notNull(), // Exact calculated or requested OT hours (e.g. 2.5)
    status: text("status").notNull().default("PENDING"), // 'PENDING', 'APPROVED', 'REJECTED'
    approvedByUserId: text("approved_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    approvedAt: text("approved_at"), // ISO-8601 UTC timestamp
    rejectionReason: text("rejection_reason"),
    notes: text("notes"),
    createdAt: text("created_at")
      .notNull()
      .default(sql`(CURRENT_TIMESTAMP)`),
    updatedAt: text("updated_at")
      .notNull()
      .default(sql`(CURRENT_TIMESTAMP)`),
  },
  (table) => [
    index("idx_ot_employee_id").on(table.employeeId),
    index("idx_ot_deployment_id").on(table.deploymentId),
    index("idx_ot_status").on(table.status),
    index("idx_ot_date").on(table.overtimeDate),
  ],
);

export type OvertimeRequest = typeof overtimeRequests.$inferSelect;
export type NewOvertimeRequest = typeof overtimeRequests.$inferInsert;
