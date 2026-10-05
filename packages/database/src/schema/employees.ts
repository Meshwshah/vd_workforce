import { sqliteTable, text, integer, index, uniqueIndex } from "drizzle-orm/sqlite-core";
import { sql } from "drizzle-orm";
import { clientCompanies } from "./clients";
import { candidates } from "./candidates";

export const employees = sqliteTable(
  "employees",
  {
    id: text("id").primaryKey(), // UUID v4
    employeeCode: text("employee_code").notNull(), // Unique Employee ID code e.g. VDWF-2026-0001
    clientCompanyId: text("client_company_id").references(() => clientCompanies.id, {
      onDelete: "restrict",
    }),
    candidateId: text("candidate_id").references(() => candidates.id, {
      onDelete: "set null",
    }),
    fullName: text("full_name").notNull(),
    phone: text("phone").notNull(),
    email: text("email"),
    dateOfBirth: text("date_of_birth"), // YYYY-MM-DD
    gender: text("gender"),             // 'MALE', 'FEMALE', 'OTHER'
    address: text("address"),
    qualification: text("qualification"),
    trade: text("trade").notNull(),
    experienceYears: integer("experience_years").notNull().default(0),
    
    // Sensitive statutory identifiers (tokenized / encrypted reference)
    aadhaarReference: text("aadhaar_reference"),
    panReference: text("pan_reference"),
    
    // Bank Details
    bankAccountNumber: text("bank_account_number"),
    bankIfscCode: text("bank_ifsc_code"),
    bankName: text("bank_name"),
    
    // Statutory EPF / ESIC
    uanReference: text("uan_reference"),
    esicReference: text("esic_reference"),
    
    employmentStatus: text("employment_status").notNull().default("ACTIVE"), // 'ACTIVE', 'PROBATION', 'NOTICE_PERIOD', 'SUSPENDED', 'RESIGNED', 'TERMINATED'
    createdAt: text("created_at")
      .notNull()
      .default(sql`(CURRENT_TIMESTAMP)`),
    updatedAt: text("updated_at")
      .notNull()
      .default(sql`(CURRENT_TIMESTAMP)`),
  },
  (table) => [
    uniqueIndex("idx_employees_code_unique").on(table.employeeCode),
    uniqueIndex("idx_employees_candidate_id_unique").on(table.candidateId),
    index("idx_employees_client_company_id").on(table.clientCompanyId),
    index("idx_employees_status").on(table.employmentStatus),
    index("idx_employees_trade").on(table.trade),
    index("idx_employees_phone").on(table.phone),
  ]
);

export type Employee = typeof employees.$inferSelect;
export type NewEmployee = typeof employees.$inferInsert;
