import { sqliteTable, text, index } from "drizzle-orm/sqlite-core";
import { sql } from "drizzle-orm";
import { users } from "./users";
import { clientCompanies } from "./clients";
import { sites } from "./sites";
import { shifts } from "./shifts";

/**
 * Attendance Supervisor Assignments Table
 * Connects an existing eligible user/employee as a site-level supervisor
 * to an authorized client, site, and optional shift with active validity dates.
 */
export const attendanceSupervisorAssignments = sqliteTable(
  "attendance_supervisor_assignments",
  {
    id: text("id").primaryKey(), // UUID v4
    supervisorUserId: text("supervisor_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    clientCompanyId: text("client_company_id")
      .notNull()
      .references(() => clientCompanies.id, { onDelete: "restrict" }),
    siteId: text("site_id")
      .notNull()
      .references(() => sites.id, { onDelete: "restrict" }),
    shiftId: text("shift_id").references(() => shifts.id, {
      onDelete: "set null",
    }),
    startDate: text("start_date").notNull(), // 'YYYY-MM-DD'
    endDate: text("end_date"), // 'YYYY-MM-DD', nullable = ongoing
    status: text("status").notNull().default("ACTIVE"), // 'ACTIVE', 'REVOKED', 'EXPIRED'
    notes: text("notes"),
    assignedByUserId: text("assigned_by_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    revokedAt: text("revoked_at"),
    revocationReason: text("revocation_reason"),
    revokedByUserId: text("revoked_by_user_id").references(() => users.id, {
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
    index("idx_sup_assign_user").on(table.supervisorUserId),
    index("idx_sup_assign_site").on(table.siteId),
    index("idx_sup_assign_client").on(table.clientCompanyId),
    index("idx_sup_assign_status").on(table.status),
    index("idx_sup_assign_dates").on(table.startDate, table.endDate),
  ],
);

export type AttendanceSupervisorAssignment =
  typeof attendanceSupervisorAssignments.$inferSelect;
export type NewAttendanceSupervisorAssignment =
  typeof attendanceSupervisorAssignments.$inferInsert;
