import { SystemRole, SystemRoleType } from "@vd/shared";
import { NavItem, PortalMeta } from "./types";

/**
 * OPS Role Navigation Configuration
 * Preparing space for all future operational modules (Day 5 Foundation)
 */
export const OPS_NAVIGATION: readonly NavItem[] = [
  {
    id: "ops-dashboard",
    label: "Dashboard",
    icon: "layout-dashboard",
    path: "/ops",
    isComingSoon: false,
  },
  {
    id: "ops-clients",
    label: "Client Management",
    icon: "building-2",
    path: "/ops/clients",
    isComingSoon: false,
    scheduledPhase: "Day 9",
  },
  {
    id: "ops-recruitment",
    label: "Recruitment & Sourcing",
    icon: "user-plus",
    path: "/ops/recruitment",
    isComingSoon: false,
    scheduledPhase: "Day 12",
  },
  {
    id: "ops-onboarding",
    label: "Onboarding & KYC",
    icon: "clipboard-check",
    path: "/ops/onboarding",
    isComingSoon: false,
    scheduledPhase: "Day 14",
  },
  {
    id: "ops-employees",
    label: "Employee Master",
    icon: "users",
    path: "/ops/employees",
    isComingSoon: false,
    scheduledPhase: "Day 15 & 16",
  },
  {
    id: "ops-deployments",
    label: "Deployments",
    icon: "briefcase",
    path: "/ops/deployments",
    isComingSoon: false,
    scheduledPhase: "Day 15 & 16",
  },
  {
    id: "ops-attendance",
    label: "Attendance & Punches",
    icon: "clock",
    path: "/ops/attendance",
    isComingSoon: false,
  },
  {
    id: "ops-overtime",
    label: "Overtime Hub",
    icon: "clock",
    path: "/ops/overtime",
    isComingSoon: false,
  },
  {
    id: "ops-leaves",
    label: "Leave Queue",
    icon: "calendar-clock",
    path: "/ops/leaves",
    isComingSoon: false,
  },
  {
    id: "ops-vacancies",
    label: "Vacancy Inbox",
    icon: "briefcase",
    path: "/ops/vacancies",
    isComingSoon: false,
  },
  {
    id: "ops-payroll",
    label: "Payroll Engine",
    icon: "banknote",
    path: "/ops/payroll",
    isComingSoon: false,
    scheduledPhase: "Day 31 & 32",
  },
  {
    id: "ops-compliance",
    label: "Statutory Compliance",
    icon: "shield-check",
    path: "/ops/compliance",
    isComingSoon: true,
    scheduledPhase: "Phase 4 / Day 29",
  },
  {
    id: "ops-billing",
    label: "Invoices & Billing",
    icon: "receipt",
    path: "/ops/billing",
    isComingSoon: true,
    scheduledPhase: "Phase 5 / Days 35–37",
  },
  {
    id: "ops-announcements",
    label: "Announcements",
    icon: "megaphone",
    path: "/ops/announcements",
    isComingSoon: true,
    scheduledPhase: "Phase 5 / Day 39",
  },
  {
    id: "ops-training",
    label: "Training & Safety",
    icon: "graduation-cap",
    path: "/ops/training",
    isComingSoon: true,
    scheduledPhase: "Phase 6",
  },
  {
    id: "ops-institutes",
    label: "Partner Institutes",
    icon: "school",
    path: "/ops/institutes",
    isComingSoon: true,
    scheduledPhase: "Phase 6 / Days 48–50",
  },
  {
    id: "ops-audit",
    label: "Security Audit Logs",
    icon: "file-text",
    path: "/ops/audit",
    isComingSoon: false,
  },
];

/**
 * CLIENT Role Navigation Configuration
 * Dedicated Corporate Client View
 */
export const CLIENT_NAVIGATION: readonly NavItem[] = [
  {
    id: "client-dashboard",
    label: "Corporate Dashboard",
    icon: "layout-dashboard",
    path: "/client",
    isComingSoon: false,
  },
  {
    id: "client-workers",
    label: "Deployed Workers",
    icon: "users",
    path: "/client/workers",
    isComingSoon: true,
    scheduledPhase: "Day 32",
  },
  {
    id: "client-attendance",
    label: "Site Attendance",
    icon: "clock",
    path: "/client/attendance",
    isComingSoon: true,
    scheduledPhase: "Day 33",
  },
  {
    id: "client-overtime",
    label: "Overtime Approvals",
    icon: "calendar-check",
    path: "/client/overtime",
    isComingSoon: true,
    scheduledPhase: "Day 34",
  },
  {
    id: "client-vacancies",
    label: "Staffing Requests",
    icon: "user-plus",
    path: "/client/vacancies",
    isComingSoon: false,
    scheduledPhase: "Day 30",
  },
  {
    id: "client-invoices",
    label: "Invoices & Payments",
    icon: "receipt",
    path: "/client/invoices",
    isComingSoon: true,
    scheduledPhase: "Days 36–37",
  },
  {
    id: "client-reports",
    label: "Headcount Reports",
    icon: "bar-chart-3",
    path: "/client/reports",
    isComingSoon: true,
    scheduledPhase: "Day 40",
  },
  {
    id: "client-compliance",
    label: "Compliance Challans",
    icon: "shield-check",
    path: "/client/compliance",
    isComingSoon: true,
    scheduledPhase: "Day 38",
  },
];

/**
 * INSTITUTE Role Navigation Configuration
 * Partner College / ITI Placement Portal
 */
export const INSTITUTE_NAVIGATION: readonly NavItem[] = [
  {
    id: "inst-dashboard",
    label: "Institute Dashboard",
    icon: "layout-dashboard",
    path: "/institute",
    isComingSoon: false,
  },
  {
    id: "inst-students",
    label: "Student Rosters",
    icon: "users",
    path: "/institute/students",
    isComingSoon: true,
    scheduledPhase: "Day 50",
  },
  {
    id: "inst-drives",
    label: "Campus Drives",
    icon: "calendar",
    path: "/institute/drives",
    isComingSoon: true,
    scheduledPhase: "Day 49",
  },
  {
    id: "inst-interviews",
    label: "Interviews",
    icon: "video",
    path: "/institute/interviews",
    isComingSoon: true,
    scheduledPhase: "Day 49",
  },
  {
    id: "inst-selections",
    label: "Selected Candidates",
    icon: "award",
    path: "/institute/selections",
    isComingSoon: true,
    scheduledPhase: "Day 50",
  },
  {
    id: "inst-joining",
    label: "Joining Status",
    icon: "user-check",
    path: "/institute/joining",
    isComingSoon: true,
    scheduledPhase: "Day 50",
  },
];

/**
 * Portal Metadata Definitions
 */
export const PORTAL_METADATA: Record<SystemRoleType, PortalMeta> = {
  [SystemRole.OPS]: {
    role: SystemRole.OPS,
    title: "VD Ops Control Panel",
    subtitle: "Internal Workforce Operations & Governance",
    basePath: "/ops",
    themeColor: "#2563EB",
  },
  [SystemRole.CLIENT]: {
    role: SystemRole.CLIENT,
    title: "Client Corporate Portal",
    subtitle: "Corporate Workforce Rosters & Invoicing",
    basePath: "/client",
    themeColor: "#0F766E",
  },
  [SystemRole.INSTITUTE]: {
    role: SystemRole.INSTITUTE,
    title: "Institute Placement Portal",
    subtitle: "Partner Campus Drives & Student Batches",
    basePath: "/institute",
    themeColor: "#7C3AED",
  },
  [SystemRole.EMPLOYEE]: {
    role: SystemRole.EMPLOYEE,
    title: "Employee Field Services",
    subtitle: "Field Worker Mobile App Experience",
    basePath: "/mobile-only",
    themeColor: "#D97706",
  },
};

/**
 * Get navigation list for an authenticated role.
 */
export function getNavigationForRole(
  role: SystemRoleType | string | null,
): readonly NavItem[] {
  switch (role) {
    case SystemRole.OPS:
      return OPS_NAVIGATION;
    case SystemRole.CLIENT:
      return CLIENT_NAVIGATION;
    case SystemRole.INSTITUTE:
      return INSTITUTE_NAVIGATION;
    default:
      return [];
  }
}
