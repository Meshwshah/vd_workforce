import { relations } from "drizzle-orm";
import { roles } from "./roles";
import { users } from "./users";
import { clientCompanies } from "./clients";
import { employees } from "./employees";
import { candidates } from "./candidates";
import { documents } from "./documents";

export * from "./roles";
export * from "./users";
export * from "./clients";
export * from "./employees";
export * from "./candidates";
export * from "./documents";

// Relations
export const rolesRelations = relations(roles, ({ many }) => ({
  users: many(users),
}));

export const usersRelations = relations(users, ({ one }) => ({
  role: one(roles, {
    fields: [users.roleId],
    references: [roles.id],
  }),
  clientCompany: one(clientCompanies, {
    fields: [users.clientCompanyId],
    references: [clientCompanies.id],
  }),
  employee: one(employees, {
    fields: [users.employeeId],
    references: [employees.id],
  }),
}));

export const clientCompaniesRelations = relations(clientCompanies, ({ many }) => ({
  users: many(users),
  employees: many(employees),
}));

export const candidatesRelations = relations(candidates, ({ one }) => ({
  employee: one(employees, {
    fields: [candidates.id],
    references: [employees.candidateId],
  }),
}));

export const employeesRelations = relations(employees, ({ one }) => ({
  clientCompany: one(clientCompanies, {
    fields: [employees.clientCompanyId],
    references: [clientCompanies.id],
  }),
  candidate: one(candidates, {
    fields: [employees.candidateId],
    references: [candidates.id],
  }),
  user: one(users, {
    fields: [employees.id],
    references: [users.employeeId],
  }),
}));

export const documentsRelations = relations(documents, ({ one }) => ({
  createdByUser: one(users, {
    fields: [documents.createdByUserId],
    references: [users.id],
  }),
}));
