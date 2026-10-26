import { relations } from "drizzle-orm";
import { roles } from "./roles";
import { users } from "./users";
import { clientCompanies } from "./clients";
import { employees } from "./employees";
import { candidates } from "./candidates";
import { documents } from "./documents";
import { sites } from "./sites";
import { shifts } from "./shifts";
import { deployments } from "./deployments";
import {
  attendanceRecords,
  attendancePunches,
  biometricDevices,
  biometricDeviceWorkers,
  biometricSyncLogs,
  siteQrNonces,
  attendanceCorrectionsAudit,
} from "./attendance";
import { overtimeRequests } from "./overtime";
import { leaveRequests, employeeLeaveBalances } from "./leaves";
import { attendanceSupervisorAssignments } from "./supervisors";
import { statutoryCalculations } from "./payroll";
import { vacancyRequests } from "./vacancies";
import {
  salaryStructures,
  payrollPeriods,
  payrollRuns,
  payslips,
} from "./payroll";
import { complianceRecords } from "./compliance";
import { invoices, invoiceItems } from "./invoices";
import { announcements } from "./announcements";
import { trainings, employeeTrainings } from "./trainings";
import { institutes, campusDrives, campusRegistrations } from "./institutes";
import { auditLogs } from "./audit";
import { userSessions, otpRequests, passwordResetTokens } from "./auth";
import { candidateAssessments, candidateInterviews } from "./assessments";
import { candidateOnboarding } from "./onboarding";
import { employeePinCredentials } from "./pin-auth";
// Notifications schema exported below

// Export all table schemas
export * from "./roles";
export * from "./users";
export * from "./clients";
export * from "./employees";
export * from "./candidates";
export * from "./assessments";
export * from "./onboarding";
export * from "./documents";
export * from "./sites";
export * from "./shifts";
export * from "./deployments";
export * from "./attendance";
export * from "./overtime";
export * from "./leaves";
export * from "./vacancies";
export * from "./supervisors";
export * from "./payroll";
export * from "./compliance";
export * from "./invoices";
export * from "./announcements";
export * from "./trainings";
export * from "./institutes";
export * from "./audit";
export * from "./auth";
export * from "./pin-auth";
export * from "./notifications";

// ==============================================================================
// DRIZZLE RELATIONS DEFINITION
// ==============================================================================

export const rolesRelations = relations(roles, ({ many }) => ({
  users: many(users),
}));

export const usersRelations = relations(users, ({ one, many }) => ({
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
  sessions: many(userSessions),
  otpRequests: many(otpRequests),
  passwordResetTokens: many(passwordResetTokens),
  pinCredential: one(employeePinCredentials),
  auditLogs: many(auditLogs),
}));

export const clientCompaniesRelations = relations(
  clientCompanies,
  ({ many }) => ({
    users: many(users),
    sites: many(sites),
    shifts: many(shifts),
    deployments: many(deployments),
    complianceRecords: many(complianceRecords),
    invoices: many(invoices),
    announcements: many(announcements),
  }),
);

export const candidatesRelations = relations(candidates, ({ one, many }) => ({
  employee: one(employees, {
    fields: [candidates.id],
    references: [employees.candidateId],
  }),
  campusRegistrations: many(campusRegistrations),
  institute: one(institutes, {
    fields: [candidates.instituteId],
    references: [institutes.id],
  }),
  assessments: many(candidateAssessments),
  interviews: many(candidateInterviews),
  onboarding: one(candidateOnboarding, {
    fields: [candidates.id],
    references: [candidateOnboarding.candidateId],
  }),
}));

export const candidateOnboardingRelations = relations(
  candidateOnboarding,
  ({ one }) => ({
    candidate: one(candidates, {
      fields: [candidateOnboarding.candidateId],
      references: [candidates.id],
    }),
    initiatedBy: one(users, {
      fields: [candidateOnboarding.initiatedByUserId],
      references: [users.id],
    }),
    reviewedBy: one(users, {
      fields: [candidateOnboarding.reviewedByUserId],
      references: [users.id],
    }),
  }),
);

export const candidateAssessmentsRelations = relations(
  candidateAssessments,
  ({ one, many }) => ({
    candidate: one(candidates, {
      fields: [candidateAssessments.candidateId],
      references: [candidates.id],
    }),
    assessor: one(users, {
      fields: [candidateAssessments.assessorUserId],
      references: [users.id],
    }),
    interviews: many(candidateInterviews),
  }),
);

export const candidateInterviewsRelations = relations(
  candidateInterviews,
  ({ one }) => ({
    candidate: one(candidates, {
      fields: [candidateInterviews.candidateId],
      references: [candidates.id],
    }),
    assessment: one(candidateAssessments, {
      fields: [candidateInterviews.assessmentId],
      references: [candidateAssessments.id],
    }),
    interviewer: one(users, {
      fields: [candidateInterviews.interviewerUserId],
      references: [users.id],
    }),
  }),
);

export const employeesRelations = relations(employees, ({ one, many }) => ({
  candidate: one(candidates, {
    fields: [employees.candidateId],
    references: [candidates.id],
  }),
  user: one(users, {
    fields: [employees.id],
    references: [users.employeeId],
  }),
  deployments: many(deployments),
  attendanceRecords: many(attendanceRecords),
  attendancePunches: many(attendancePunches),
  overtimeRequests: many(overtimeRequests),
  leaveRequests: many(leaveRequests),
  leaveBalances: many(employeeLeaveBalances),
  salaryStructures: many(salaryStructures),
  payslips: many(payslips),
  employeeTrainings: many(employeeTrainings),
}));

export const sitesRelations = relations(sites, ({ one, many }) => ({
  clientCompany: one(clientCompanies, {
    fields: [sites.clientCompanyId],
    references: [clientCompanies.id],
  }),
  shifts: many(shifts),
  deployments: many(deployments),
  attendanceRecords: many(attendanceRecords),
  complianceRecords: many(complianceRecords),
}));

export const shiftsRelations = relations(shifts, ({ one, many }) => ({
  clientCompany: one(clientCompanies, {
    fields: [shifts.clientCompanyId],
    references: [clientCompanies.id],
  }),
  site: one(sites, {
    fields: [shifts.siteId],
    references: [sites.id],
  }),
  deployments: many(deployments),
}));

export const deploymentsRelations = relations(deployments, ({ one, many }) => ({
  employee: one(employees, {
    fields: [deployments.employeeId],
    references: [employees.id],
  }),
  clientCompany: one(clientCompanies, {
    fields: [deployments.clientCompanyId],
    references: [clientCompanies.id],
  }),
  site: one(sites, {
    fields: [deployments.siteId],
    references: [sites.id],
  }),
  shift: one(shifts, {
    fields: [deployments.shiftId],
    references: [shifts.id],
  }),
  attendanceRecords: many(attendanceRecords),
  overtimeRequests: many(overtimeRequests),
  invoiceItems: many(invoiceItems),
}));

export const attendanceRecordsRelations = relations(
  attendanceRecords,
  ({ one, many }) => ({
    employee: one(employees, {
      fields: [attendanceRecords.employeeId],
      references: [employees.id],
    }),
    deployment: one(deployments, {
      fields: [attendanceRecords.deploymentId],
      references: [deployments.id],
    }),
    clientCompany: one(clientCompanies, {
      fields: [attendanceRecords.clientCompanyId],
      references: [clientCompanies.id],
    }),
    site: one(sites, {
      fields: [attendanceRecords.siteId],
      references: [sites.id],
    }),
    shift: one(shifts, {
      fields: [attendanceRecords.shiftId],
      references: [shifts.id],
    }),
    correctedByUser: one(users, {
      fields: [attendanceRecords.correctedByUserId],
      references: [users.id],
    }),
    punches: many(attendancePunches),
    overtimeRequests: many(overtimeRequests),
  }),
);

export const attendancePunchesRelations = relations(
  attendancePunches,
  ({ one }) => ({
    attendanceRecord: one(attendanceRecords, {
      fields: [attendancePunches.attendanceRecordId],
      references: [attendanceRecords.id],
    }),
    employee: one(employees, {
      fields: [attendancePunches.employeeId],
      references: [employees.id],
    }),
    deployment: one(deployments, {
      fields: [attendancePunches.deploymentId],
      references: [deployments.id],
    }),
    clientCompany: one(clientCompanies, {
      fields: [attendancePunches.clientCompanyId],
      references: [clientCompanies.id],
    }),
    site: one(sites, {
      fields: [attendancePunches.siteId],
      references: [sites.id],
    }),
  }),
);

export const biometricDevicesRelations = relations(
  biometricDevices,
  ({ one, many }) => ({
    clientCompany: one(clientCompanies, {
      fields: [biometricDevices.clientCompanyId],
      references: [clientCompanies.id],
    }),
    site: one(sites, {
      fields: [biometricDevices.siteId],
      references: [sites.id],
    }),
    workers: many(biometricDeviceWorkers),
    syncLogs: many(biometricSyncLogs),
  }),
);

export const biometricDeviceWorkersRelations = relations(
  biometricDeviceWorkers,
  ({ one }) => ({
    device: one(biometricDevices, {
      fields: [biometricDeviceWorkers.deviceId],
      references: [biometricDevices.id],
    }),
    employee: one(employees, {
      fields: [biometricDeviceWorkers.employeeId],
      references: [employees.id],
    }),
  }),
);

export const biometricSyncLogsRelations = relations(
  biometricSyncLogs,
  ({ one }) => ({
    device: one(biometricDevices, {
      fields: [biometricSyncLogs.deviceId],
      references: [biometricDevices.id],
    }),
  }),
);

export const siteQrNoncesRelations = relations(siteQrNonces, ({ one }) => ({
  site: one(sites, {
    fields: [siteQrNonces.siteId],
    references: [sites.id],
  }),
  usedByEmployee: one(employees, {
    fields: [siteQrNonces.usedByEmployeeId],
    references: [employees.id],
  }),
}));

export const attendanceCorrectionsAuditRelations = relations(
  attendanceCorrectionsAudit,
  ({ one }) => ({
    attendanceRecord: one(attendanceRecords, {
      fields: [attendanceCorrectionsAudit.attendanceRecordId],
      references: [attendanceRecords.id],
    }),
    employee: one(employees, {
      fields: [attendanceCorrectionsAudit.employeeId],
      references: [employees.id],
    }),
    clientCompany: one(clientCompanies, {
      fields: [attendanceCorrectionsAudit.clientCompanyId],
      references: [clientCompanies.id],
    }),
    correctedByUser: one(users, {
      fields: [attendanceCorrectionsAudit.correctedByUserId],
      references: [users.id],
    }),
  }),
);

export const overtimeRequestsRelations = relations(
  overtimeRequests,
  ({ one }) => ({
    employee: one(employees, {
      fields: [overtimeRequests.employeeId],
      references: [employees.id],
    }),
    deployment: one(deployments, {
      fields: [overtimeRequests.deploymentId],
      references: [deployments.id],
    }),
    attendanceRecord: one(attendanceRecords, {
      fields: [overtimeRequests.attendanceRecordId],
      references: [attendanceRecords.id],
    }),
    clientCompany: one(clientCompanies, {
      fields: [overtimeRequests.clientCompanyId],
      references: [clientCompanies.id],
    }),
    site: one(sites, {
      fields: [overtimeRequests.siteId],
      references: [sites.id],
    }),
    shift: one(shifts, {
      fields: [overtimeRequests.shiftId],
      references: [shifts.id],
    }),
    approvedByUser: one(users, {
      fields: [overtimeRequests.approvedByUserId],
      references: [users.id],
    }),
  }),
);

export const leaveRequestsRelations = relations(leaveRequests, ({ one }) => ({
  employee: one(employees, {
    fields: [leaveRequests.employeeId],
    references: [employees.id],
  }),
  approvedByUser: one(users, {
    fields: [leaveRequests.approvedByUserId],
    references: [users.id],
  }),
}));

export const employeeLeaveBalancesRelations = relations(
  employeeLeaveBalances,
  ({ one }) => ({
    employee: one(employees, {
      fields: [employeeLeaveBalances.employeeId],
      references: [employees.id],
    }),
  }),
);

export const vacancyRequestsRelations = relations(
  vacancyRequests,
  ({ one }) => ({
    clientCompany: one(clientCompanies, {
      fields: [vacancyRequests.clientCompanyId],
      references: [clientCompanies.id],
    }),
    site: one(sites, {
      fields: [vacancyRequests.siteId],
      references: [sites.id],
    }),
    createdByUser: one(users, {
      fields: [vacancyRequests.createdByUserId],
      references: [users.id],
    }),
  }),
);

export const salaryStructuresRelations = relations(
  salaryStructures,
  ({ one }) => ({
    employee: one(employees, {
      fields: [salaryStructures.employeeId],
      references: [employees.id],
    }),
  }),
);

export const payrollPeriodsRelations = relations(
  payrollPeriods,
  ({ many }) => ({
    payrollRuns: many(payrollRuns),
    invoices: many(invoices),
  }),
);

export const payrollRunsRelations = relations(payrollRuns, ({ one, many }) => ({
  payrollPeriod: one(payrollPeriods, {
    fields: [payrollRuns.payrollPeriodId],
    references: [payrollPeriods.id],
  }),
  finalizedByUser: one(users, {
    fields: [payrollRuns.finalizedByUserId],
    references: [users.id],
  }),
  payslips: many(payslips),
}));

export const payslipsRelations = relations(payslips, ({ one }) => ({
  payrollRun: one(payrollRuns, {
    fields: [payslips.payrollRunId],
    references: [payrollRuns.id],
  }),
  employee: one(employees, {
    fields: [payslips.employeeId],
    references: [employees.id],
  }),
  document: one(documents, {
    fields: [payslips.documentId],
    references: [documents.id],
  }),
}));

export const statutoryCalculationsRelations = relations(
  statutoryCalculations,
  ({ one }) => ({
    payrollPeriod: one(payrollPeriods, {
      fields: [statutoryCalculations.payrollPeriodId],
      references: [payrollPeriods.id],
    }),
    employee: one(employees, {
      fields: [statutoryCalculations.employeeId],
      references: [employees.id],
    }),
    clientCompany: one(clientCompanies, {
      fields: [statutoryCalculations.clientCompanyId],
      references: [clientCompanies.id],
    }),
  }),
);

export const complianceRecordsRelations = relations(
  complianceRecords,
  ({ one }) => ({
    clientCompany: one(clientCompanies, {
      fields: [complianceRecords.clientCompanyId],
      references: [clientCompanies.id],
    }),
    site: one(sites, {
      fields: [complianceRecords.siteId],
      references: [sites.id],
    }),
    document: one(documents, {
      fields: [complianceRecords.documentId],
      references: [documents.id],
    }),
  }),
);

export const invoicesRelations = relations(invoices, ({ one, many }) => ({
  clientCompany: one(clientCompanies, {
    fields: [invoices.clientCompanyId],
    references: [clientCompanies.id],
  }),
  billingPeriod: one(payrollPeriods, {
    fields: [invoices.billingPeriodId],
    references: [payrollPeriods.id],
  }),
  document: one(documents, {
    fields: [invoices.documentId],
    references: [documents.id],
  }),
  items: many(invoiceItems),
}));

export const invoiceItemsRelations = relations(invoiceItems, ({ one }) => ({
  invoice: one(invoices, {
    fields: [invoiceItems.invoiceId],
    references: [invoices.id],
  }),
  deployment: one(deployments, {
    fields: [invoiceItems.deploymentId],
    references: [deployments.id],
  }),
}));

export const announcementsRelations = relations(announcements, ({ one }) => ({
  clientCompany: one(clientCompanies, {
    fields: [announcements.clientCompanyId],
    references: [clientCompanies.id],
  }),
  createdByUser: one(users, {
    fields: [announcements.createdByUserId],
    references: [users.id],
  }),
}));

export const trainingsRelations = relations(trainings, ({ many }) => ({
  employeeTrainings: many(employeeTrainings),
}));

export const employeeTrainingsRelations = relations(
  employeeTrainings,
  ({ one }) => ({
    training: one(trainings, {
      fields: [employeeTrainings.trainingId],
      references: [trainings.id],
    }),
    employee: one(employees, {
      fields: [employeeTrainings.employeeId],
      references: [employees.id],
    }),
    certificateDocument: one(documents, {
      fields: [employeeTrainings.certificateDocumentId],
      references: [documents.id],
    }),
  }),
);

export const institutesRelations = relations(institutes, ({ many }) => ({
  campusDrives: many(campusDrives),
}));

export const campusDrivesRelations = relations(
  campusDrives,
  ({ one, many }) => ({
    institute: one(institutes, {
      fields: [campusDrives.instituteId],
      references: [institutes.id],
    }),
    campusRegistrations: many(campusRegistrations),
  }),
);

export const campusRegistrationsRelations = relations(
  campusRegistrations,
  ({ one }) => ({
    campusDrive: one(campusDrives, {
      fields: [campusRegistrations.campusDriveId],
      references: [campusDrives.id],
    }),
    candidate: one(candidates, {
      fields: [campusRegistrations.candidateId],
      references: [candidates.id],
    }),
  }),
);

export const auditLogsRelations = relations(auditLogs, ({ one }) => ({
  actorUser: one(users, {
    fields: [auditLogs.actorUserId],
    references: [users.id],
  }),
  clientCompany: one(clientCompanies, {
    fields: [auditLogs.clientCompanyId],
    references: [clientCompanies.id],
  }),
}));

export const documentsRelations = relations(documents, ({ one }) => ({
  createdByUser: one(users, {
    fields: [documents.createdByUserId],
    references: [users.id],
  }),
}));

export const userSessionsRelations = relations(userSessions, ({ one }) => ({
  user: one(users, {
    fields: [userSessions.userId],
    references: [users.id],
  }),
}));

export const otpRequestsRelations = relations(otpRequests, ({ one }) => ({
  user: one(users, {
    fields: [otpRequests.userId],
    references: [users.id],
  }),
}));

export const passwordResetTokensRelations = relations(
  passwordResetTokens,
  ({ one }) => ({
    user: one(users, {
      fields: [passwordResetTokens.userId],
      references: [users.id],
    }),
  }),
);



export const attendanceSupervisorAssignmentsRelations = relations(
  attendanceSupervisorAssignments,
  ({ one }) => ({
    supervisorUser: one(users, {
      fields: [attendanceSupervisorAssignments.supervisorUserId],
      references: [users.id],
    }),
    clientCompany: one(clientCompanies, {
      fields: [attendanceSupervisorAssignments.clientCompanyId],
      references: [clientCompanies.id],
    }),
    site: one(sites, {
      fields: [attendanceSupervisorAssignments.siteId],
      references: [sites.id],
    }),
    shift: one(shifts, {
      fields: [attendanceSupervisorAssignments.shiftId],
      references: [shifts.id],
    }),
    assignedByUser: one(users, {
      fields: [attendanceSupervisorAssignments.assignedByUserId],
      references: [users.id],
    }),
  }),
);

export const employeePinCredentialsRelations = relations(
  employeePinCredentials,
  ({ one }) => ({
    user: one(users, {
      fields: [employeePinCredentials.userId],
      references: [users.id],
    }),
    employee: one(employees, {
      fields: [employeePinCredentials.employeeId],
      references: [employees.id],
    }),
  }),
);
