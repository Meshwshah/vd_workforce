/**
 * VD Workforce - Reusable Business Cards & Tiles
 * Day 8 Implementation: StatCard, DocumentCard, EmployeeSummaryCard, ClientSummaryCard, AuditItem
 */

import { renderStatusBadge } from "./badges";
import { formatFileSize } from "./documents";

export interface StatCardProps {
  title: string;
  value: string | number;
  subtitle?: string;
  trend?: {
    direction: "up" | "down" | "neutral";
    text: string;
  };
  icon?: string;
}

export interface DocumentCardProps {
  id: string;
  documentType: string;
  originalFilename: string;
  fileSizeBytes: number;
  uploadStatus: string;
  createdAt: string;
  streamUrl?: string;
}

export interface EmployeeSummaryProps {
  id: string;
  employeeCode: string;
  fullName: string;
  trade: string;
  phoneMasked: string;
  employmentStatus: string;
  clientCompanyName?: string;
  avatarInitials?: string;
}

export interface ClientSummaryProps {
  id: string;
  companyName: string;
  tradeName?: string;
  primaryContactName?: string;
  primaryContactPhoneMasked?: string;
  status: string;
  activeDeploymentsCount?: number;
}

export interface AuditItemProps {
  id: string;
  actorRole: string;
  action: string;
  entityType: string;
  entityId: string;
  createdAt: string;
  status: string;
  reason?: string;
}

/**
 * Render Metric / KPI Tile
 */
export function renderStatCard(props: StatCardProps): string {
  const { title, value, subtitle, trend, icon } = props;

  let trendHtml = "";
  if (trend) {
    const trendClass =
      trend.direction === "up"
        ? "vd-stat-trend-up"
        : trend.direction === "down"
          ? "vd-stat-trend-down"
          : "vd-stat-trend-neutral";
    const trendArrow =
      trend.direction === "up" ? "↑ " : trend.direction === "down" ? "↓ " : "";
    trendHtml = `<span class="${trendClass}">${trendArrow}${trend.text}</span>`;
  }

  return `
<div class="vd-stat-card">
  <div class="vd-stat-header">
    <span class="vd-stat-title">${title}</span>
    ${icon ? `<span class="vd-stat-icon" aria-hidden="true">${icon}</span>` : ""}
  </div>
  <div class="vd-stat-value vd-mono">${value}</div>
  ${
    subtitle || trendHtml
      ? `<div class="vd-stat-footer">
           ${trendHtml}
           ${subtitle ? `<span class="vd-stat-subtitle">${subtitle}</span>` : ""}
         </div>`
      : ""
  }
</div>
`;
}

/**
 * Render Document Item Card
 */
export function renderDocumentCard(props: DocumentCardProps): string {
  const {
    id,
    documentType,
    originalFilename,
    fileSizeBytes,
    uploadStatus,
    createdAt,
    streamUrl = `/api/v1/documents/${id}`,
  } = props;

  return `
<div class="vd-card vd-doc-card" id="doc-${id}">
  <div class="vd-doc-header">
    <div class="vd-doc-type-badge">
      <span class="vd-mono">${documentType}</span>
    </div>
    ${renderStatusBadge(uploadStatus)}
  </div>
  <div class="vd-doc-body">
    <p class="vd-doc-filename" title="${originalFilename}"><strong>${originalFilename}</strong></p>
    <div class="vd-doc-meta">
      <span>${formatFileSize(fileSizeBytes)}</span> • <span>${createdAt.substring(0, 10)}</span>
    </div>
  </div>
  <div class="vd-doc-actions">
    <a href="${streamUrl}" target="_blank" rel="noopener" class="vd-btn vd-btn-secondary" style="min-height: 32px; font-size: 12px;">
      View Stream
    </a>
  </div>
</div>
`;
}

/**
 * Render Employee Summary Card
 */
export function renderEmployeeSummaryCard(props: EmployeeSummaryProps): string {
  const {
    id,
    employeeCode,
    fullName,
    trade,
    phoneMasked,
    employmentStatus,
    clientCompanyName,
    avatarInitials,
  } = props;

  const initials =
    avatarInitials ||
    fullName
      .split(" ")
      .map((n) => n[0])
      .slice(0, 2)
      .join("")
      .toUpperCase();

  return `
<div class="vd-card vd-employee-card" id="emp-${id}">
  <div class="vd-employee-header">
    <div class="vd-avatar">${initials}</div>
    <div class="vd-employee-info">
      <h3 class="vd-employee-name">${fullName}</h3>
      <span class="vd-employee-code vd-mono">${employeeCode}</span>
    </div>
    <div class="vd-employee-status">
      ${renderStatusBadge(employmentStatus)}
    </div>
  </div>
  <div class="vd-employee-details">
    <div class="vd-detail-row">
      <span class="vd-detail-label">Trade:</span>
      <span class="vd-detail-value">${trade}</span>
    </div>
    <div class="vd-detail-row">
      <span class="vd-detail-label">Phone:</span>
      <span class="vd-detail-value vd-mono">${phoneMasked}</span>
    </div>
    ${
      clientCompanyName
        ? `<div class="vd-detail-row">
             <span class="vd-detail-label">Deployed Client:</span>
             <span class="vd-detail-value">${clientCompanyName}</span>
           </div>`
        : ""
    }
  </div>
</div>
`;
}

/**
 * Render Client Company Summary Card
 */
export function renderClientSummaryCard(props: ClientSummaryProps): string {
  const {
    id,
    companyName,
    tradeName,
    primaryContactName,
    primaryContactPhoneMasked,
    status,
    activeDeploymentsCount,
  } = props;

  return `
<div class="vd-card vd-client-card" id="client-${id}">
  <div class="vd-client-header">
    <div>
      <h3 class="vd-client-name">${companyName}</h3>
      ${tradeName ? `<span class="vd-client-trade">${tradeName}</span>` : ""}
    </div>
    <div>${renderStatusBadge(status)}</div>
  </div>
  <div class="vd-client-details">
    ${
      primaryContactName
        ? `<div class="vd-detail-row">
             <span class="vd-detail-label">Contact:</span>
             <span class="vd-detail-value">${primaryContactName}</span>
           </div>`
        : ""
    }
    ${
      primaryContactPhoneMasked
        ? `<div class="vd-detail-row">
             <span class="vd-detail-label">Phone:</span>
             <span class="vd-detail-value vd-mono">${primaryContactPhoneMasked}</span>
           </div>`
        : ""
    }
    ${
      activeDeploymentsCount !== undefined
        ? `<div class="vd-detail-row">
             <span class="vd-detail-label">Active Deployments:</span>
             <span class="vd-detail-value vd-mono font-bold">${activeDeploymentsCount}</span>
           </div>`
        : ""
    }
  </div>
</div>
`;
}

/**
 * Render Audit Trail Item
 */
export function renderAuditItem(props: AuditItemProps): string {
  const { id, actorRole, action, entityType, entityId, createdAt, status, reason } = props;

  return `
<div class="vd-audit-item" id="audit-${id}">
  <div class="vd-audit-header">
    <div class="vd-audit-action">
      <strong class="vd-mono">${action}</strong> on <code>${entityType}</code>
      <span class="vd-audit-id vd-mono">(${entityId.substring(0, 8)}...)</span>
    </div>
    ${renderStatusBadge(status)}
  </div>
  <div class="vd-audit-meta">
    <span>Actor: <strong>${actorRole}</strong></span> • 
    <span>${createdAt}</span>
  </div>
  ${reason ? `<div class="vd-audit-reason"><em>Reason: ${reason}</em></div>` : ""}
</div>
`;
}
