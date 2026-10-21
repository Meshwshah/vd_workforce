import { sqliteTable, text, real, integer, index, uniqueIndex } from "drizzle-orm/sqlite-core";
import { sql } from "drizzle-orm";
import { employees } from "./employees";
import { users } from "./users";

export const leaveRequests = sqliteTable(
  "leave_requests",
  {
    id: text("id").primaryKey(), // UUID v4
    employeeId: text("employee_id")
      .notNull()
      .references(() => employees.id, { onDelete: "restrict" }),
    leaveType: text("leave_type").notNull(), // 'CASUAL', 'SICK', 'EARNED', 'UNPAID' (Policy config: REQUIRES CONFIRMATION)
    startDate: text("start_date").notNull(), // 'YYYY-MM-DD'
    endDate: text("end_date").notNull(), // 'YYYY-MM-DD'
    daysCount: real("days_count").notNull(), // Supports half days (e.g. 0.5, 1.0, 3.0)
    isPaid: integer("is_paid", { mode: "boolean" }).notNull().default(true), // Paid leave flag (Day 28/29)
    reason: text("reason").notNull(),
    status: text("status").notNull().default("PENDING"), // 'PENDING', 'APPROVED', 'REJECTED', 'CANCELLED'
    approvedByUserId: text("approved_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    approvedAt: text("approved_at"), // ISO-8601 UTC timestamp
    rejectionReason: text("rejection_reason"),
    createdAt: text("created_at")
      .notNull()
      .default(sql`(CURRENT_TIMESTAMP)`),
    updatedAt: text("updated_at")
      .notNull()
      .default(sql`(CURRENT_TIMESTAMP)`),
  },
  (table) => [
    index("idx_leave_employee_id").on(table.employeeId),
    index("idx_leave_status").on(table.status),
    index("idx_leave_dates").on(table.startDate, table.endDate),
  ],
);

export const employeeLeaveBalances = sqliteTable(
  "employee_leave_balances",
  {
    id: text("id").primaryKey(), // UUID v4
    employeeId: text("employee_id")
      .notNull()
      .references(() => employees.id, { onDelete: "restrict" }),
    year: integer("year").notNull(), // Calendar or financial year (e.g. 2026)
    leaveType: text("leave_type").notNull(), // 'CASUAL', 'SICK', 'EARNED' (Policy config: REQUIRES CONFIRMATION)
    allocatedDays: real("allocated_days").notNull().default(0),
    usedDays: real("used_days").notNull().default(0),
    pendingDays: real("pending_days").notNull().default(0),
    createdAt: text("created_at")
      .notNull()
      .default(sql`(CURRENT_TIMESTAMP)`),
    updatedAt: text("updated_at")
      .notNull()
      .default(sql`(CURRENT_TIMESTAMP)`),
  },
  (table) => [
    uniqueIndex("idx_leave_balances_emp_year_type").on(table.employeeId, table.year, table.leaveType),
    index("idx_leave_balances_employee_id").on(table.employeeId),
  ],
);

export type LeaveRequest = typeof leaveRequests.$inferSelect;
export type NewLeaveRequest = typeof leaveRequests.$inferInsert;

export type EmployeeLeaveBalance = typeof employeeLeaveBalances.$inferSelect;
export type NewEmployeeLeaveBalance = typeof employeeLeaveBalances.$inferInsert;
