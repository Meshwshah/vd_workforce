import {
  sqliteTable,
  text,
  real,
  index,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";
import { sql } from "drizzle-orm";
import { employees } from "./employees";
import { documents } from "./documents";

export const trainings = sqliteTable(
  "trainings",
  {
    id: text("id").primaryKey(), // UUID v4
    title: text("title").notNull(),
    description: text("description"),
    trade: text("trade"), // Applicable occupational trade
    durationHours: real("duration_hours").default(0),
    status: text("status").notNull().default("ACTIVE"), // 'ACTIVE', 'INACTIVE'
    createdAt: text("created_at")
      .notNull()
      .default(sql`(CURRENT_TIMESTAMP)`),
    updatedAt: text("updated_at")
      .notNull()
      .default(sql`(CURRENT_TIMESTAMP)`),
  },
  (table) => [
    index("idx_trainings_status").on(table.status),
    index("idx_trainings_trade").on(table.trade),
  ],
);

export const employeeTrainings = sqliteTable(
  "employee_trainings",
  {
    id: text("id").primaryKey(), // UUID v4
    trainingId: text("training_id")
      .notNull()
      .references(() => trainings.id, { onDelete: "restrict" }),
    employeeId: text("employee_id")
      .notNull()
      .references(() => employees.id, { onDelete: "restrict" }),
    status: text("status").notNull().default("ASSIGNED"), // 'ASSIGNED', 'IN_PROGRESS', 'COMPLETED'
    completionDate: text("completion_date"), // 'YYYY-MM-DD'
    certificateDocumentId: text("certificate_document_id").references(
      () => documents.id,
      {
        onDelete: "set null",
      },
    ), // PDF certificate in R2
    createdAt: text("created_at")
      .notNull()
      .default(sql`(CURRENT_TIMESTAMP)`),
    updatedAt: text("updated_at")
      .notNull()
      .default(sql`(CURRENT_TIMESTAMP)`),
  },
  (table) => [
    uniqueIndex("idx_emp_trainings_unique").on(
      table.trainingId,
      table.employeeId,
    ),
    index("idx_emp_trainings_employee").on(table.employeeId),
    index("idx_emp_trainings_status").on(table.status),
  ],
);

export type Training = typeof trainings.$inferSelect;
export type NewTraining = typeof trainings.$inferInsert;
export type EmployeeTraining = typeof employeeTrainings.$inferSelect;
export type NewEmployeeTraining = typeof employeeTrainings.$inferInsert;
