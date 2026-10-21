import { SystemRole, SystemRoleType } from "./roles";

/**
 * Granular Permission Nodes for VD Workforce Platform
 * As defined in Section 8 of Day 4 Specification
 */
export const Permissions = {
  // --- OPS Permissions ---
  DASHBOARD_READ: "dashboard.read",
  USERS_READ: "users.read",
  USERS_MANAGE: "users.manage",
  CLIENTS_READ: "clients.read",
  CLIENTS_MANAGE: "clients.manage",
  RECRUITMENT_READ: "recruitment.read",
  RECRUITMENT_MANAGE: "recruitment.manage",
  ONBOARDING_READ: "onboarding.read",
  ONBOARDING_MANAGE: "onboarding.manage",
  EMPLOYEES_READ: "employees.read",
  EMPLOYEES_MANAGE: "employees.manage",
  DEPLOYMENTS_READ: "deployments.read",
  DEPLOYMENTS_MANAGE: "deployments.manage",
  ATTENDANCE_READ: "attendance.read",
  ATTENDANCE_MANAGE: "attendance.manage",
  OVERTIME_READ: "overtime.read",
  OVERTIME_MANAGE: "overtime.manage",
  LEAVE_READ: "leave.read",
  LEAVE_MANAGE: "leave.manage",
  VACANCIES_READ: "vacancies.read",
  VACANCIES_MANAGE: "vacancies.manage",
  PAYROLL_READ: "payroll.read",
  PAYROLL_MANAGE: "payroll.manage",
  COMPLIANCE_READ: "compliance.read",
  COMPLIANCE_MANAGE: "compliance.manage",
  BILLING_READ: "billing.read",
  BILLING_MANAGE: "billing.manage",
  ANNOUNCEMENTS_MANAGE: "announcements.manage",
  TRAINING_MANAGE: "training.manage",
  INSTITUTES_READ: "institutes.read",
  INSTITUTES_MANAGE: "institutes.manage",
  AUDIT_READ: "audit.read",

  // --- SUPERVISOR Permissions ---
  SUPERVISOR_ASSIGNMENTS_MANAGE: "supervisor.assignments.manage",
  SUPERVISOR_ASSIGNMENTS_READ: "supervisor.assignments.read",
  SUPERVISOR_ATTENDANCE_RECORD: "supervisor.attendance.record",
  SUPERVISOR_ROSTER_READ: "supervisor.roster.read",

  // --- CLIENT Permissions ---
  OWN_WORKERS_READ: "own_workers.read",
  OWN_ATTENDANCE_READ: "own_attendance.read",
  OWN_OVERTIME_READ: "own_overtime.read",
  OWN_OVERTIME_APPROVE: "own_overtime.approve",
  OWN_VACANCIES_READ: "own_vacancies.read",
  OWN_VACANCIES_CREATE: "own_vacancies.create",
  OWN_INVOICES_READ: "own_invoices.read",
  OWN_REPORTS_READ: "own_reports.read",
  OWN_COMPLIANCE_READ: "own_compliance.read",

  // --- INSTITUTE Permissions ---
  INSTITUTE_READ: "institute.read",
  STUDENTS_MANAGE: "students.manage",
  CAMPUS_DRIVES_MANAGE: "campus_drives.manage",
  INTERVIEWS_MANAGE: "interviews.manage",
  SELECTIONS_MANAGE: "selections.manage",
  JOINING_STATUS_READ: "joining_status.read",

  // --- EMPLOYEE Permissions ---
  SELF_PROFILE_READ: "self.profile.read",
  SELF_ATTENDANCE_READ: "self.attendance.read",
  SELF_ATTENDANCE_PUNCH: "self.attendance.punch",
  SELF_LEAVE_CREATE: "self.leave.create",
  SELF_LEAVE_READ: "self.leave.read",
  SELF_PAYROLL_READ: "self.payroll.read",
  SELF_PAYSLIP_READ: "self.payslip.read",
  SELF_COMPLIANCE_READ: "self.compliance.read",
  SELF_ANNOUNCEMENTS_READ: "self.announcements.read",
  SELF_TRAINING_READ: "self.training.read",
} as const;

export type Permission = (typeof Permissions)[keyof typeof Permissions];

/**
 * Authoritative Central Role-Permission Mapping Matrix
 */
export const RolePermissions: Record<SystemRoleType, readonly Permission[]> = {
  [SystemRole.OPS]: [
    Permissions.DASHBOARD_READ,
    Permissions.USERS_READ,
    Permissions.USERS_MANAGE,
    Permissions.CLIENTS_READ,
    Permissions.CLIENTS_MANAGE,
    Permissions.RECRUITMENT_READ,
    Permissions.RECRUITMENT_MANAGE,
    Permissions.ONBOARDING_READ,
    Permissions.ONBOARDING_MANAGE,
    Permissions.EMPLOYEES_READ,
    Permissions.EMPLOYEES_MANAGE,
    Permissions.DEPLOYMENTS_READ,
    Permissions.DEPLOYMENTS_MANAGE,
    Permissions.ATTENDANCE_READ,
    Permissions.ATTENDANCE_MANAGE,
    Permissions.OVERTIME_READ,
    Permissions.OVERTIME_MANAGE,
    Permissions.LEAVE_READ,
    Permissions.LEAVE_MANAGE,
    Permissions.VACANCIES_READ,
    Permissions.VACANCIES_MANAGE,
    Permissions.PAYROLL_READ,
    Permissions.PAYROLL_MANAGE,
    Permissions.COMPLIANCE_READ,
    Permissions.COMPLIANCE_MANAGE,
    Permissions.BILLING_READ,
    Permissions.BILLING_MANAGE,
    Permissions.ANNOUNCEMENTS_MANAGE,
    Permissions.TRAINING_MANAGE,
    Permissions.INSTITUTES_READ,
    Permissions.INSTITUTES_MANAGE,
    Permissions.AUDIT_READ,
    Permissions.SUPERVISOR_ASSIGNMENTS_MANAGE,
    Permissions.SUPERVISOR_ASSIGNMENTS_READ,
    Permissions.SUPERVISOR_ATTENDANCE_RECORD,
    Permissions.SUPERVISOR_ROSTER_READ,
  ],

  [SystemRole.CLIENT]: [
    Permissions.OWN_WORKERS_READ,
    Permissions.OWN_ATTENDANCE_READ,
    Permissions.OWN_OVERTIME_READ,
    Permissions.OWN_OVERTIME_APPROVE,
    Permissions.OWN_VACANCIES_READ,
    Permissions.OWN_VACANCIES_CREATE,
    Permissions.OWN_INVOICES_READ,
    Permissions.OWN_REPORTS_READ,
    Permissions.OWN_COMPLIANCE_READ,
  ],

  [SystemRole.INSTITUTE]: [
    Permissions.INSTITUTE_READ,
    Permissions.STUDENTS_MANAGE,
    Permissions.CAMPUS_DRIVES_MANAGE,
    Permissions.INTERVIEWS_MANAGE,
    Permissions.SELECTIONS_MANAGE,
    Permissions.JOINING_STATUS_READ,
  ],

  [SystemRole.EMPLOYEE]: [
    Permissions.SELF_PROFILE_READ,
    Permissions.SELF_ATTENDANCE_READ,
    Permissions.SELF_ATTENDANCE_PUNCH,
    Permissions.SELF_LEAVE_CREATE,
    Permissions.SELF_LEAVE_READ,
    Permissions.SELF_PAYROLL_READ,
    Permissions.SELF_PAYSLIP_READ,
    Permissions.SELF_COMPLIANCE_READ,
    Permissions.SELF_ANNOUNCEMENTS_READ,
    Permissions.SELF_TRAINING_READ,
    Permissions.SUPERVISOR_ATTENDANCE_RECORD,
    Permissions.SUPERVISOR_ROSTER_READ,
  ],
};

/**
 * Check if a role possesses a specific permission.
 */
export function hasPermission(
  role: SystemRoleType | string,
  permission: Permission,
): boolean {
  const allowed = RolePermissions[role as SystemRoleType];
  if (!allowed) {
    return false;
  }
  return allowed.includes(permission);
}

/**
 * Get all permissions granted to a role.
 */
export function getPermissionsForRole(
  role: SystemRoleType | string,
): readonly Permission[] {
  return RolePermissions[role as SystemRoleType] || [];
}
