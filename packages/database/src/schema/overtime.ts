import { sqliteTable, text, real, integer, index, uniqueIndex } from "drizzle-orm/sqlite-core";
import { sql } from "drizzle-orm";
import { employees } from "./employees";
import { clientCompanies } from "./clients";
import { sites } from "./sites";
import { shifts } from "./shifts";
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
    clientCompanyId: text("client_company_id").references(
      () => clientCompanies.id,
      {
        onDelete: "restrict",
      },
    ),
    siteId: text("site_id").references(() => sites.id, {
      onDelete: "restrict",
    }),
    shiftId: text("shift_id").references(() => shifts.id, {
      onDelete: "restrict",
    }),
    overtimeDate: text("overtime_date").notNull(), // 'YYYY-MM-DD'
    otMinutes: integer("ot_minutes").notNull().default(0), // Calculated OT in integer minutes
    otHours: real("ot_hours").notNull(), // Exact calculated or requested OT hours (e.g. 2.5)
    hourlyRatePaise: integer("hourly_rate_paise").notNull().default(0), // Base hourly rate in integer paise
    rateMultiplier: real("rate_multiplier").notNull().default(2.0), // Statutory OT multiplier (default 2.0x)
    estimatedPayPaise: integer("estimated_pay_paise").notNull().default(0), // Integer paise: otHours * hourlyRate * multiplier
    status: text("status").notNull().default("PENDING"), // 'PENDING', 'APPROVED', 'REJECTED'
    approvedByUserId: text("approved_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    approvedAt: text("approved_at"), // ISO-8601 UTC timestamp
    rejectionReason: text("rejection_reason"),
    notes: text("notes"),
    approvalChannel: text("approval_channel"), // 'CLIENT' or 'OPS'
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
    index("idx_ot_client_id").on(table.clientCompanyId),
    index("idx_ot_status").on(table.status),
    index("idx_ot_date").on(table.overtimeDate),
    uniqueIndex("idx_ot_attendance_record").on(table.attendanceRecordId),
  ],
);

export type OvertimeRequest = typeof overtimeRequests.$inferSelect;
export type NewOvertimeRequest = typeof overtimeRequests.$inferInsert;
