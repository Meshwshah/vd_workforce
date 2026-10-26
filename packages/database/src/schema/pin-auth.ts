import {
  sqliteTable,
  text,
  integer,
  index,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";
import { sql } from "drizzle-orm";
import { users } from "./users";
import { employees } from "./employees";

export const employeePinCredentials = sqliteTable(
  "employee_pin_credentials",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    employeeId: text("employee_id")
      .notNull()
      .references(() => employees.id, { onDelete: "cascade" }),
    pinHash: text("pin_hash").notNull(),
    pinSalt: text("pin_salt").notNull(),
    failedAttempts: integer("failed_attempts").notNull().default(0),
    lockedUntil: text("locked_until"),
    createdAt: text("created_at")
      .notNull()
      .default(sql`(CURRENT_TIMESTAMP)`),
    updatedAt: text("updated_at")
      .notNull()
      .default(sql`(CURRENT_TIMESTAMP)`),
  },
  (table) => [
    uniqueIndex("idx_pin_cred_user_id").on(table.userId),
    uniqueIndex("idx_pin_cred_employee_id").on(table.employeeId),
    index("idx_pin_cred_locked_until").on(table.lockedUntil),
  ],
);

export type EmployeePinCredential = typeof employeePinCredentials.$inferSelect;
export type NewEmployeePinCredential = typeof employeePinCredentials.$inferInsert;
