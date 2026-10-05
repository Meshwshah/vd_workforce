import { sqliteTable, text, index, uniqueIndex } from "drizzle-orm/sqlite-core";
import { sql } from "drizzle-orm";
import { roles } from "./roles";
import { clientCompanies } from "./clients";
import { employees } from "./employees";

export const users = sqliteTable(
  "users",
  {
    id: text("id").primaryKey(), // UUID v4
    roleId: text("role_id")
      .notNull()
      .references(() => roles.id, { onDelete: "restrict" }),
    clientCompanyId: text("client_company_id").references(
      () => clientCompanies.id,
      {
        onDelete: "restrict",
      },
    ),
    instituteId: text("institute_id"), // Reserved for Institute Portal (Phase 3 / Day 53)
    employeeId: text("employee_id").references(() => employees.id, {
      onDelete: "restrict",
    }),
    email: text("email"),
    phone: text("phone"),
    passwordHash: text("password_hash"), // Secure hash only; NEVER plaintext
    status: text("status").notNull().default("ACTIVE"), // 'ACTIVE', 'INACTIVE', 'SUSPENDED', 'PENDING_VERIFICATION'
    lastLoginAt: text("last_login_at"),
    createdAt: text("created_at")
      .notNull()
      .default(sql`(CURRENT_TIMESTAMP)`),
    updatedAt: text("updated_at")
      .notNull()
      .default(sql`(CURRENT_TIMESTAMP)`),
  },
  (table) => [
    index("idx_users_role_id").on(table.roleId),
    index("idx_users_client_company_id").on(table.clientCompanyId),
    index("idx_users_institute_id").on(table.instituteId),
    uniqueIndex("idx_users_employee_id_unique").on(table.employeeId),
    uniqueIndex("idx_users_email_unique").on(table.email),
    uniqueIndex("idx_users_phone_unique").on(table.phone),
    index("idx_users_status").on(table.status),
  ],
);

export type User = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;
