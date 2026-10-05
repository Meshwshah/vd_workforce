/**
 * System Roles for VD Workforce Platform
 * Based on approved Project Overview Report & Project Timeline
 */
export const SystemRole = {
  OPS: "OPS",             // Internal VD Workforce staff (Admins, Recruiters, Payroll, Compliance)
  CLIENT: "CLIENT",       // Client company representatives (Scoped to their company's deployed workers)
  INSTITUTE: "INSTITUTE", // Partner Colleges / ITIs for campus hiring
  EMPLOYEE: "EMPLOYEE",   // Placed field workers (Mobile app identity)
} as const;

export type SystemRoleType = (typeof SystemRole)[keyof typeof SystemRole];

/**
 * Extensible permission action nodes for server-side authorization
 */
export const PermissionScope = {
  GLOBAL: "GLOBAL",
  CLIENT_SCOPED: "CLIENT_SCOPED",
  INSTITUTE_SCOPED: "INSTITUTE_SCOPED",
  SELF_SCOPED: "SELF_SCOPED",
} as const;

export type PermissionScopeType = (typeof PermissionScope)[keyof typeof PermissionScope];
