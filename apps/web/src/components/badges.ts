/**
 * VD Workforce - Reusable Status and Role Badges
 * Day 8 Implementation: Semantic badge tokens mapped to authoritative domain statuses
 */

import { SystemRole, SystemRoleType } from "@vd/shared";

export type BadgeTone = "success" | "warning" | "danger" | "info" | "neutral";

/**
 * Status tone mapping following DESIGN-VDWF-V1.0
 */
const STATUS_TONE_MAP: Record<string, BadgeTone> = {
  // Employee / Deployment
  ACTIVE: "success",
  PROBATION: "warning",
  TERMINATED: "danger",
  NOTICE_PERIOD: "warning",
  SUSPENDED: "danger",
  RESIGNED: "neutral",

  // Attendance
  PRESENT: "success",
  ABSENT: "danger",
  HALF_DAY: "warning",
  ON_LEAVE: "info",
  WEEKLY_OFF: "neutral",
  HOLIDAY: "neutral",

  // Candidates / Pipeline
  SOURCED: "neutral",
  SCREENING: "info",
  INTERVIEW_SCHEDULED: "info",
  SELECTED: "success",
  OFFERED: "info",
  REJECTED: "danger",
  JOINED: "success",
  HIRED: "success",

  // Invoices & Financials & Approvals
  PENDING: "warning",
  APPROVED: "success",
  PAID: "success",
  OVERDUE: "danger",
  UNPAID: "warning",
  ON_HOLD: "warning",

  // Document Verification
  PENDING_UPLOAD: "warning",
  UPLOADED: "info",
  VERIFIED: "success",

  // Compliance
  COMPLIED: "success",
  EXPIRED: "danger",

  // Payroll
  OPEN: "info",
  PROCESSING: "warning",
  LOCKED: "neutral",
  DISBURSED: "success",
  DRAFT: "neutral",
  PREVIEW: "info",
  FINALIZED: "success",
};

/**
 * Render Semantic Status Badge
 */
export function renderStatusBadge(status: string, customLabel?: string): string {
  const normalizedStatus = (status || "").trim().toUpperCase();
  const tone = STATUS_TONE_MAP[normalizedStatus] || "neutral";
  const displayLabel = customLabel || normalizedStatus.replace(/_/g, " ");

  return `
<span class="vd-badge vd-badge-${tone}" title="${normalizedStatus}">
  <span class="vd-badge-dot" aria-hidden="true"></span>
  <span>${displayLabel}</span>
</span>
`;
}

/**
 * Render Role Badge
 */
export function renderRoleBadge(role: SystemRoleType | string): string {
  const normalizedRole = (role || "").toUpperCase();
  let roleClass = "vd-role-badge-ops";
  let label = normalizedRole;

  switch (normalizedRole) {
    case SystemRole.OPS:
      roleClass = "vd-role-badge-ops";
      label = "VD Ops Staff";
      break;
    case SystemRole.CLIENT:
      roleClass = "vd-role-badge-client";
      label = "Client Portal";
      break;
    case SystemRole.INSTITUTE:
      roleClass = "vd-role-badge-institute";
      label = "Institute Portal";
      break;
    case SystemRole.EMPLOYEE:
      roleClass = "vd-role-badge-employee";
      label = "Field Worker";
      break;
    default:
      roleClass = "vd-role-badge-ops";
      label = normalizedRole;
  }

  return `
<span class="vd-badge ${roleClass}">
  <span>${label}</span>
</span>
`;
}
