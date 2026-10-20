/**
 * VD Workforce - Candidate Directory, Search, Filtering & Sensitive-Data Security
 * Day 12 Implementation: Recruitment management interface, candidate directory,
 * search/filter controls, pagination, candidate details, pipeline state visibility, and PII protection.
 */

import {
  CandidateRecord,
  CandidateStatus,
  SourcingChannel,
  SystemRole,
} from "@vd/shared";
import { WebAppContext } from "../types";
import {
  renderBreadcrumbs,
  renderPageHeader,
  renderPageContainer,
  renderContentSection,
} from "./layout";
import {
  renderDataTable,
  renderTableToolbar,
  renderSearchField,
  renderFilterSelect,
  renderPagination,
  DataTableColumn,
} from "./data-table";
import { renderStatusBadge } from "./badges";
import { renderStatCard } from "./cards";
import { renderModal, renderAlert } from "./feedback";
import { renderSkeletonTable } from "./loading";
import {
  renderMaskedAadhaar,
  renderMaskedPan,
  renderMaskedPhone,
  renderMaskedEmail,
} from "./sensitive";
import { renderForbiddenState } from "./states";

export interface CandidateManagementPageOptions {
  candidates: CandidateRecord[];
  total: number;
  page: number;
  limit: number;
  search?: string;
  statusFilter?: string;
  channelFilter?: string;
  tradeFilter?: string;
  sortBy?: string;
  sortOrder?: string;
  isLoading?: boolean;
  errorMessage?: string | null;
  selectedCandidate?: CandidateRecord | null;
}

/**
 * Format ISO date string into Indian locale display date.
 */
function formatDate(isoString: string | null | undefined): string {
  if (!isoString) return "—";
  try {
    const d = new Date(isoString);
    if (isNaN(d.getTime())) return isoString;
    return d.toLocaleDateString("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    });
  } catch {
    return isoString;
  }
}

/**
 * Render Semantic Sourcing Channel Badge with Attribution
 */
export function renderSourcingChannelBadge(
  channel: SourcingChannel | string,
  attribution?: string | null,
): string {
  const norm = (channel || "").toUpperCase();
  let badgeTone = "neutral";
  let label = norm.replace(/_/g, " ");

  switch (norm) {
    case "WALK_IN":
      badgeTone = "neutral";
      label = "Walk-in";
      break;
    case "REFERRAL":
      badgeTone = "info";
      label = "Referral";
      break;
    case "MOBILIZATION_DRIVE":
      badgeTone = "warning";
      label = "Mobilization Drive";
      break;
    case "CAMPUS_DRIVE":
      badgeTone = "success";
      label = "Campus Drive";
      break;
  }

  const attributionHtml = attribution
    ? `<div style="font-size: 11px; color: var(--text-secondary); margin-top: 2px; max-width: 180px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;" title="${attribution}">${attribution}</div>`
    : "";

  return `
    <span class="vd-badge vd-badge-${badgeTone}" style="display: inline-block;">
      <span>${label}</span>
    </span>
    ${attributionHtml}
  `;
}

/**
 * Render Complete Candidate Directory & Sourcing Management Page.
 * Connected to live database candidate records via GET /api/v1/candidates.
 * Strictly gated to OPS administrators with RECRUITMENT_READ permission.
 */
export function renderCandidateManagementView(
  context: WebAppContext,
  options: CandidateManagementPageOptions,
): string {
  // 1. Authorization Guard: Confined to OPS role
  if (
    context.role !== SystemRole.OPS &&
    context.user?.roleName !== SystemRole.OPS
  ) {
    return renderForbiddenState(
      "Recruitment candidate pipeline data is restricted exclusively to Operations staff with RECRUITMENT_READ clearance.",
    );
  }

  // 2. Breadcrumbs
  const breadcrumbsHtml = renderBreadcrumbs([
    { label: "Home", href: "/ops" },
    { label: "Recruitment & Sourcing", href: "/ops/recruitment" },
    { label: "Candidate Directory" },
  ]);

  // 3. Page Header
  const headerHtml = renderPageHeader(
    "Recruitment & Candidate Directory",
    "Talent acquisition pipeline, multi-channel intake records, screening evaluations, and candidate identity verification.",
    "",
  );

  // 4. Error Alert if present
  const errorAlertHtml = options.errorMessage
    ? renderAlert({
        variant: "danger",
        title: "Failed to Load Candidates",
        message: options.errorMessage,
        dismissible: true,
      })
    : "";

  // 5. Database-Derived KPI Stat Cards (Zero Fake Data)
  const totalCount = options.total;
  const activePipelineCount = options.candidates.filter((c) =>
    ["SOURCED", "SCREENING", "INTERVIEW_SCHEDULED"].includes(c.status),
  ).length;
  const selectedCount = options.candidates.filter(
    (c) => c.status === "SELECTED",
  ).length;
  const rejectedCount = options.candidates.filter(
    (c) => c.status === "REJECTED",
  ).length;

  const kpisHtml = `
    <div class="vd-stat-grid" style="display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 16px; margin-bottom: 24px;">
      ${renderStatCard({
        title: "Total Sourced",
        value: totalCount.toString(),
        subtitle: "Intake pipeline total",
        icon: "👥",
      })}
      ${renderStatCard({
        title: "Active Pipeline",
        value: activePipelineCount.toString(),
        subtitle: "In Sourced, Screening & Interview",
        trend: { direction: "up", text: `${activePipelineCount} in progress` },
        icon: "⚡",
      })}
      ${renderStatCard({
        title: "Selected for Onboarding",
        value: selectedCount.toString(),
        subtitle: "Assessment cleared (Ready for Day 13+)",
        trend: selectedCount > 0 ? { direction: "up", text: "Ready to deploy" } : undefined,
        icon: "✅",
      })}
      ${renderStatCard({
        title: "Disqualified / Rejected",
        value: rejectedCount.toString(),
        subtitle: "Failed criteria or assessment",
        trend: rejectedCount > 0 ? { direction: "down", text: "Terminal exit" } : undefined,
        icon: "🚫",
      })}
    </div>
  `;

  // 6. Search & Filter Toolbar
  const searchInputHtml = renderSearchField(
    "vd-candidate-search",
    "Search by candidate name, phone, trade, or email...",
    options.search || "",
  );

  const statusFilterHtml = renderFilterSelect(
    "vd-candidate-status-filter",
    "Pipeline Status",
    [
      { value: "ALL", label: "All Statuses" },
      { value: "SOURCED", label: "Sourced (Intake)" },
      { value: "SCREENING", label: "In Screening" },
      { value: "INTERVIEW_SCHEDULED", label: "Interview Scheduled" },
      { value: "SELECTED", label: "Selected" },
      { value: "REJECTED", label: "Rejected" },
    ],
    options.statusFilter || "ALL",
  );

  const channelFilterHtml = renderFilterSelect(
    "vd-candidate-channel-filter",
    "Sourcing Channel",
    [
      { value: "ALL", label: "All Sourcing Channels" },
      { value: "WALK_IN", label: "Walk-in" },
      { value: "REFERRAL", label: "Referral" },
      { value: "MOBILIZATION_DRIVE", label: "Mobilization Drive" },
      { value: "CAMPUS_DRIVE", label: "Campus Drive" },
    ],
    options.channelFilter || "ALL",
  );

  const sortValue = `${options.sortBy || "createdAt"}:${options.sortOrder || "desc"}`;
  const sortSelectHtml = renderFilterSelect(
    "vd-candidate-sort-select",
    "Sort By",
    [
      { value: "createdAt:desc", label: "Newest Sourced" },
      { value: "createdAt:asc", label: "Oldest Sourced" },
      { value: "fullName:asc", label: "Name (A–Z)" },
      { value: "fullName:desc", label: "Name (Z–A)" },
      { value: "experienceYears:desc", label: "Experience (High to Low)" },
    ],
    sortValue,
  );

  const resetFiltersBtn = `
    <button 
      type="button" 
      class="vd-btn vd-btn-outline" 
      id="vd-btn-reset-candidate-filters"
      onclick="window.vdRecruitment && window.vdRecruitment.resetFilters()"
      title="Clear all search keywords and reset filter dropdowns"
      style="white-space: nowrap;"
    >
      <span>✕ Reset Filters</span>
    </button>
  `;

  const toolbarHtml = renderTableToolbar(
    searchInputHtml,
    `
      <div style="display: flex; gap: 8px; flex-wrap: wrap; align-items: flex-end;">
        ${statusFilterHtml}
        ${channelFilterHtml}
        ${sortSelectHtml}
        ${resetFiltersBtn}
      </div>
    `,
  );

  // 7. Table Columns Configuration
  const columns: DataTableColumn<CandidateRecord>[] = [
    {
      key: "fullName",
      header: "Candidate Name",
      render: (c: CandidateRecord) => `
        <div>
          <strong style="color: var(--text-primary); font-size: 14px;">${c.fullName}</strong>
          <div style="font-size: 11px; color: var(--text-secondary); margin-top: 2px;">
            ${c.qualification ? c.qualification : "No qualification specified"}
          </div>
        </div>
      `,
    },
    {
      key: "phone",
      header: "Protected Phone",
      render: (c: CandidateRecord) => `
        <div>
          ${renderMaskedPhone(c.phone)}
          ${c.email ? `<div style="font-size: 11px; color: var(--text-secondary); margin-top: 2px;">${renderMaskedEmail(c.email)}</div>` : ""}
        </div>
      `,
    },
    {
      key: "trade",
      header: "Trade & Experience",
      render: (c: CandidateRecord) => `
        <div>
          <span class="vd-badge vd-badge-neutral" style="font-weight: 600;">${c.trade}</span>
          <div style="font-size: 11px; color: var(--text-secondary); margin-top: 3px;">
            ${c.experienceYears > 0 ? `${c.experienceYears} Years Exp` : "Fresher (0 Exp)"}
          </div>
        </div>
      `,
    },
    {
      key: "sourcingChannel",
      header: "Sourcing Channel",
      render: (c: CandidateRecord) => {
        let attribution: string | undefined = undefined;
        if (c.sourcingChannel === "REFERRAL" && c.referredBy) {
          attribution = `Ref: ${c.referredBy}`;
        } else if (c.sourcingChannel === "MOBILIZATION_DRIVE" && c.driveName) {
          attribution = c.driveName;
        } else if (c.sourcingChannel === "CAMPUS_DRIVE" && c.instituteId) {
          attribution = `Campus ID: ${c.instituteId.slice(0, 8)}...`;
        }
        return renderSourcingChannelBadge(c.sourcingChannel, attribution);
      },
    },
    {
      key: "status",
      header: "Pipeline Status",
      render: (c: CandidateRecord) => renderStatusBadge(c.status),
    },
    {
      key: "createdAt",
      header: "Sourced Date",
      render: (c: CandidateRecord) => `
        <span class="vd-mono" style="font-size: 12px; color: var(--text-secondary);">
          ${formatDate(c.createdAt)}
        </span>
      `,
    },
    {
      key: "actions",
      header: "Actions",
      align: "right",
      render: (c: CandidateRecord) => `
        <div style="display: flex; gap: 6px; justify-content: flex-end;">
          <button 
            type="button" 
            class="vd-btn vd-btn-outline vd-btn-sm" 
            onclick="window.vdRecruitment && window.vdRecruitment.openDetail('${c.id}')"
            title="Inspect candidate recruitment details"
          >
            <span>View Details</span>
          </button>
        </div>
      `,
    },
  ];

  // 8. Empty & Loading State Rendering
  let tableContentHtml = "";
  if (options.isLoading) {
    tableContentHtml = renderSkeletonTable(6, 7);
  } else if (options.candidates.length === 0) {
    const isFiltered = Boolean(
      options.search ||
        (options.statusFilter && options.statusFilter !== "ALL") ||
        (options.channelFilter && options.channelFilter !== "ALL") ||
        options.tradeFilter,
    );

    tableContentHtml = `
      <div class="vd-empty-state" style="padding: 48px 16px; text-align: center; border: 1px dashed var(--border-default); border-radius: 8px; margin-top: 16px;">
        <div style="font-size: 32px; margin-bottom: 8px;">🔍</div>
        <h3 style="font-size: 16px; font-weight: 600; color: var(--text-primary); margin-bottom: 4px;">
          ${isFiltered ? "No Matching Candidates Found" : "No Candidates in Recruitment Pipeline"}
        </h3>
        <p style="font-size: 13px; color: var(--text-secondary); max-width: 480px; margin: 0 auto 16px;">
          ${
            isFiltered
              ? "No candidate records matched your search query or active filter criteria. Try clearing search keywords or resetting status filters."
              : "Candidates will appear here as they are sourced through walk-in desk registration, employee referrals, mobilization camps, or partner campus drives."
          }
        </p>
        ${
          isFiltered
            ? `<button type="button" class="vd-btn vd-btn-secondary" onclick="window.vdRecruitment && window.vdRecruitment.resetFilters()">Reset All Filters</button>`
            : ""
        }
      </div>
    `;
  } else {
    tableContentHtml = renderDataTable(columns, options.candidates);
  }

  // 9. Pagination
  const totalPages = Math.ceil(options.total / options.limit) || 1;
  const paginationHtml =
    options.total > 0
      ? renderPagination(options.page, totalPages, options.total, options.limit)
      : "";

  // 10. Selected Candidate Details Modal
  const userRole = context.user?.roleName || context.role || undefined;
  const detailsModalHtml = options.selectedCandidate
    ? renderCandidateDetailsModal(options.selectedCandidate, userRole)
    : "";

  // 11. Client Interactivity Script
  const clientScriptHtml = `
<script>
(function() {
  window.vdRecruitment = {
    openDetail: function(id) {
      const modal = document.getElementById('vd-candidate-detail-modal-' + id);
      if (modal) {
        modal.style.display = 'flex';
      } else {
        // Fallback: navigate with query param
        const url = new URL(window.location.href);
        url.searchParams.set('candidateId', id);
        window.location.href = url.toString();
      }
    },
    closeDetail: function(id) {
      const modal = document.getElementById('vd-candidate-detail-modal-' + id);
      if (modal) {
        modal.style.display = 'none';
      }
    },
    openStatusModal: function(candidateId, targetStatus) {
      const modal = document.getElementById('vd-status-modal-' + candidateId + '-' + targetStatus);
      if (modal) modal.style.display = 'flex';
    },
    closeStatusModal: function(candidateId, targetStatus) {
      const modal = document.getElementById('vd-status-modal-' + candidateId + '-' + targetStatus);
      if (modal) modal.style.display = 'none';
    },
    submitStatusTransition: async function(candidateId, targetStatus) {
      const notesInput = document.getElementById('vd-status-notes-' + candidateId + '-' + targetStatus);
      const notes = notesInput ? notesInput.value.trim() : '';

      try {
        const response = await fetch('/api/v1/candidates/' + encodeURIComponent(candidateId) + '/status', {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': 'Bearer ' + (localStorage.getItem('vd_auth_token') || '')
          },
          body: JSON.stringify({ status: targetStatus, notes: notes || undefined })
        });

        const resData = await response.json();
        if (response.ok && resData.success) {
          window.location.reload();
        } else {
          alert('Failed to update status: ' + (resData.error?.message || 'Unknown error'));
        }
      } catch (err) {
        alert('Network error while updating candidate status.');
      }
    },
    resetFilters: function() {
      const url = new URL(window.location.href);
      url.searchParams.delete('search');
      url.searchParams.delete('status');
      url.searchParams.delete('sourcingChannel');
      url.searchParams.delete('trade');
      url.searchParams.delete('sortBy');
      url.searchParams.delete('sortOrder');
      url.searchParams.set('page', '1');
      window.location.href = url.toString();
    }
  };

  // Bind toolbar event listeners
  const searchInput = document.getElementById('vd-candidate-search');
  if (searchInput) {
    searchInput.addEventListener('keydown', function(e) {
      if (e.key === 'Enter') {
        const url = new URL(window.location.href);
        if (this.value.trim()) {
          url.searchParams.set('search', this.value.trim());
        } else {
          url.searchParams.delete('search');
        }
        url.searchParams.set('page', '1');
        window.location.href = url.toString();
      }
    });
  }

  const statusFilter = document.getElementById('vd-candidate-status-filter');
  if (statusFilter) {
    statusFilter.addEventListener('change', function() {
      const url = new URL(window.location.href);
      if (this.value && this.value !== 'ALL') {
        url.searchParams.set('status', this.value);
      } else {
        url.searchParams.delete('status');
      }
      url.searchParams.set('page', '1');
      window.location.href = url.toString();
    });
  }

  const channelFilter = document.getElementById('vd-candidate-channel-filter');
  if (channelFilter) {
    channelFilter.addEventListener('change', function() {
      const url = new URL(window.location.href);
      if (this.value && this.value !== 'ALL') {
        url.searchParams.set('sourcingChannel', this.value);
      } else {
        url.searchParams.delete('sourcingChannel');
      }
      url.searchParams.set('page', '1');
      window.location.href = url.toString();
    });
  }

  const sortSelect = document.getElementById('vd-candidate-sort-select');
  if (sortSelect) {
    sortSelect.addEventListener('change', function() {
      const url = new URL(window.location.href);
      const parts = this.value.split(':');
      if (parts[0]) url.searchParams.set('sortBy', parts[0]);
      if (parts[1]) url.searchParams.set('sortOrder', parts[1]);
      window.location.href = url.toString();
    });
  }
})();
</script>
`;

  return renderPageContainer(`
    ${breadcrumbsHtml}
    ${headerHtml}
    ${errorAlertHtml}
    ${kpisHtml}
    ${renderContentSection(
      "Candidate Pipeline Directory",
      `
        ${toolbarHtml}
        ${tableContentHtml}
        ${paginationHtml}
      `,
    )}
    ${detailsModalHtml}
    ${clientScriptHtml}
  `);
}

/**
 * Render Candidate Details Modal with complete profile, identity protection,
 * sourcing attribution, and confirmation-based pipeline status transitions.
 */
export function renderCandidateDetailsModal(
  candidate: CandidateRecord,
  userRole?: string,
): string {
  const modalId = `vd-candidate-detail-modal-${candidate.id}`;

  const bodyHtml = renderCandidateDetailsContent(candidate, userRole);

  const footerHtml = `
    <div style="display: flex; justify-content: space-between; align-items: center; width: 100%;">
      <span style="font-size: 12px; color: var(--text-secondary);">
        Candidate ID: <code class="vd-mono">${candidate.id}</code>
      </span>
      <button 
        type="button" 
        class="vd-btn vd-btn-secondary" 
        onclick="window.vdRecruitment && window.vdRecruitment.closeDetail('${candidate.id}')"
      >
        Close
      </button>
    </div>
  `;

  const transitionModalsHtml = renderStatusTransitionModals(candidate);

  return `
    ${renderModal({
      id: modalId,
      title: `Candidate Dossier: ${candidate.fullName}`,
      bodyHtml,
      footerHtml,
      maxWidth: "680px",
    })}
    ${transitionModalsHtml}
  `;
}

/**
 * Render inner content for Candidate Details View.
 */
export function renderCandidateDetailsContent(
  candidate: CandidateRecord,
  userRole?: string,
): string {
  // Sourcing Channel Details
  let channelAttributionHtml = "";
  if (candidate.sourcingChannel === "REFERRAL") {
    channelAttributionHtml = `
      <div class="vd-detail-row">
        <span class="vd-detail-label">Referred By:</span>
        <span class="vd-detail-value">${candidate.referredBy || "Not Specified"}</span>
      </div>
    `;
  } else if (candidate.sourcingChannel === "MOBILIZATION_DRIVE") {
    channelAttributionHtml = `
      <div class="vd-detail-row">
        <span class="vd-detail-label">Drive Campaign:</span>
        <span class="vd-detail-value">${candidate.driveName || "Not Specified"}</span>
      </div>
      <div class="vd-detail-row">
        <span class="vd-detail-label">Drive Venue/City:</span>
        <span class="vd-detail-value">${candidate.driveLocation || "Not Specified"}</span>
      </div>
    `;
  } else if (candidate.sourcingChannel === "CAMPUS_DRIVE") {
    channelAttributionHtml = `
      <div class="vd-detail-row">
        <span class="vd-detail-label">Institute ID:</span>
        <span class="vd-detail-value vd-mono">${candidate.instituteId || "Not Specified"}</span>
      </div>
    `;
  }

  // Statutory Identity Protection Info
  const aadhaarDisplay = candidate.aadhaarReference
    ? renderMaskedAadhaar(candidate.aadhaarReference, { userRole })
    : `<span style="color: var(--text-secondary);">Not Provided at Intake</span>`;

  const panDisplay = candidate.panReference
    ? renderMaskedPan(candidate.panReference, { userRole })
    : `<span style="color: var(--text-secondary);">Not Provided at Intake</span>`;

  // Pipeline Status Progression Action Buttons
  const pipelineActionsHtml = renderPipelineActionButtons(candidate);

  return `
    <div class="vd-candidate-dossier" style="display: flex; flex-direction: column; gap: 20px;">
      <!-- Profile Card Summary -->
      <div style="display: flex; justify-content: space-between; align-items: flex-start; padding: 16px; background: var(--bg-surface-secondary); border-radius: 8px; border: 1px solid var(--border-default);">
        <div>
          <h3 style="font-size: 18px; font-weight: 700; color: var(--text-primary); margin: 0 0 4px;">
            ${candidate.fullName}
          </h3>
          <div style="display: flex; gap: 8px; align-items: center; flex-wrap: wrap;">
            <span class="vd-badge vd-badge-neutral" style="font-weight: 600;">${candidate.trade}</span>
            <span style="font-size: 12px; color: var(--text-secondary);">
              ${candidate.experienceYears > 0 ? `${candidate.experienceYears} Years Experience` : "Fresher"}
            </span>
          </div>
        </div>
        <div>
          ${renderStatusBadge(candidate.status)}
        </div>
      </div>

      <!-- Contact & Personal Details -->
      <div class="vd-card" style="padding: 16px;">
        <h4 style="font-size: 14px; font-weight: 600; margin: 0 0 12px; border-bottom: 1px solid var(--border-default); padding-bottom: 6px;">
          Contact & Identification
        </h4>
        <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px;">
          <div class="vd-detail-row">
            <span class="vd-detail-label">Protected Phone:</span>
            <span class="vd-detail-value">${renderMaskedPhone(candidate.phone)}</span>
          </div>
          <div class="vd-detail-row">
            <span class="vd-detail-label">Protected Email:</span>
            <span class="vd-detail-value">${candidate.email ? renderMaskedEmail(candidate.email) : "Not Provided"}</span>
          </div>
          <div class="vd-detail-row">
            <span class="vd-detail-label">Qualification:</span>
            <span class="vd-detail-value">${candidate.qualification || "Not Specified"}</span>
          </div>
          <div class="vd-detail-row">
            <span class="vd-detail-label">Trade Discipline:</span>
            <span class="vd-detail-value">${candidate.trade}</span>
          </div>
          <div class="vd-detail-row">
            <span class="vd-detail-label">Aadhaar (Masked):</span>
            <span class="vd-detail-value">${aadhaarDisplay}</span>
          </div>
          <div class="vd-detail-row">
            <span class="vd-detail-label">PAN (Masked):</span>
            <span class="vd-detail-value">${panDisplay}</span>
          </div>
        </div>
      </div>

      <!-- Sourcing Attribution Details -->
      <div class="vd-card" style="padding: 16px;">
        <h4 style="font-size: 14px; font-weight: 600; margin: 0 0 12px; border-bottom: 1px solid var(--border-default); padding-bottom: 6px;">
          Sourcing & Intake Attribution
        </h4>
        <div class="vd-detail-row">
          <span class="vd-detail-label">Sourcing Channel:</span>
          <span class="vd-detail-value">${renderSourcingChannelBadge(candidate.sourcingChannel)}</span>
        </div>
        ${channelAttributionHtml}
        <div class="vd-detail-row" style="margin-top: 6px;">
          <span class="vd-detail-label">Intake Notes:</span>
          <span class="vd-detail-value" style="font-style: italic;">${candidate.notes || "No intake notes recorded."}</span>
        </div>
        <div class="vd-detail-row">
          <span class="vd-detail-label">Registration Date:</span>
          <span class="vd-detail-value vd-mono">${formatDate(candidate.createdAt)}</span>
        </div>
        <div class="vd-detail-row">
          <span class="vd-detail-label">Last Status Update:</span>
          <span class="vd-detail-value vd-mono">${formatDate(candidate.updatedAt)}</span>
        </div>
      </div>

      <!-- Pipeline Action Management -->
      <div class="vd-card" style="padding: 16px; background: var(--bg-surface-secondary);">
        <h4 style="font-size: 14px; font-weight: 600; margin: 0 0 10px;">
          Recruitment Pipeline Progression
        </h4>
        <p style="font-size: 12px; color: var(--text-secondary); margin: 0 0 14px;">
          Execute authorized status transitions along the recruitment state machine. All status updates are permanently recorded in the immutable compliance audit trail.
        </p>
        ${pipelineActionsHtml}
      </div>
    </div>
  `;
}

/**
 * Render pipeline action buttons based on the candidate's current status.
 */
function renderPipelineActionButtons(candidate: CandidateRecord): string {
  switch (candidate.status) {
    case "SOURCED":
      return `
        <div style="display: flex; gap: 8px; flex-wrap: wrap;">
          <button 
            type="button" 
            class="vd-btn vd-btn-primary vd-btn-sm" 
            onclick="window.vdRecruitment && window.vdRecruitment.openStatusModal('${candidate.id}', 'SCREENING')"
          >
            <span>Advance to Screening →</span>
          </button>
          <button 
            type="button" 
            class="vd-btn vd-btn-danger vd-btn-sm" 
            onclick="window.vdRecruitment && window.vdRecruitment.openStatusModal('${candidate.id}', 'REJECTED')"
          >
            <span>Disqualify Candidate</span>
          </button>
        </div>
      `;

    case "SCREENING":
      return `
        <div style="display: flex; gap: 8px; flex-wrap: wrap;">
          <button 
            type="button" 
            class="vd-btn vd-btn-primary vd-btn-sm" 
            onclick="window.vdRecruitment && window.vdRecruitment.openStatusModal('${candidate.id}', 'INTERVIEW_SCHEDULED')"
          >
            <span>Schedule Interview →</span>
          </button>
          <button 
            type="button" 
            class="vd-btn vd-btn-danger vd-btn-sm" 
            onclick="window.vdRecruitment && window.vdRecruitment.openStatusModal('${candidate.id}', 'REJECTED')"
          >
            <span>Disqualify Candidate</span>
          </button>
        </div>
      `;

    case "INTERVIEW_SCHEDULED":
      return `
        <div style="display: flex; gap: 8px; flex-wrap: wrap;">
          <button 
            type="button" 
            class="vd-btn vd-btn-primary vd-btn-sm" 
            onclick="window.vdRecruitment && window.vdRecruitment.openStatusModal('${candidate.id}', 'SELECTED')"
          >
            <span>Mark as Selected ✓</span>
          </button>
          <button 
            type="button" 
            class="vd-btn vd-btn-danger vd-btn-sm" 
            onclick="window.vdRecruitment && window.vdRecruitment.openStatusModal('${candidate.id}', 'REJECTED')"
          >
            <span>Disqualify Candidate</span>
          </button>
        </div>
      `;

    case "SELECTED":
      return `
        <div style="display: flex; align-items: center; gap: 8px;">
          <span class="vd-badge vd-badge-success">Selected for Onboarding</span>
          <span style="font-size: 12px; color: var(--text-secondary);">
            Candidate has cleared assessment. Ready for Pre-Onboarding & KYC verification on Day 13+.
          </span>
        </div>
      `;

    case "REJECTED":
      return `
        <div style="display: flex; align-items: center; gap: 8px;">
          <span class="vd-badge vd-badge-danger">Disqualified</span>
          <span style="font-size: 12px; color: var(--text-secondary);">
            Candidate was disqualified from the active pipeline. Terminal recruitment status.
          </span>
        </div>
      `;

    default:
      return `
        <div>${renderStatusBadge(candidate.status)}</div>
      `;
  }
}

/**
 * Render Confirmation Modals for available status transitions.
 */
function renderStatusTransitionModals(candidate: CandidateRecord): string {
  const modals: string[] = [];

  const transitions: Array<{
    targetStatus: CandidateStatus;
    title: string;
    description: string;
    isDestructive?: boolean;
  }> = [];

  if (candidate.status === "SOURCED") {
    transitions.push(
      {
        targetStatus: "SCREENING",
        title: `Advance ${candidate.fullName} to Screening`,
        description:
          "Candidate will be marked as under active trade competency and preliminary identity screening.",
      },
      {
        targetStatus: "REJECTED",
        title: `Disqualify ${candidate.fullName}`,
        description:
          "Candidate will be marked as REJECTED and removed from the active intake pipeline.",
        isDestructive: true,
      },
    );
  } else if (candidate.status === "SCREENING") {
    transitions.push(
      {
        targetStatus: "INTERVIEW_SCHEDULED",
        title: `Schedule Interview for ${candidate.fullName}`,
        description:
          "Candidate has cleared preliminary screening. Move to INTERVIEW_SCHEDULED for technical assessment.",
      },
      {
        targetStatus: "REJECTED",
        title: `Disqualify ${candidate.fullName}`,
        description:
          "Candidate will be marked as REJECTED and removed from the active intake pipeline.",
        isDestructive: true,
      },
    );
  } else if (candidate.status === "INTERVIEW_SCHEDULED") {
    transitions.push(
      {
        targetStatus: "SELECTED",
        title: `Select ${candidate.fullName} for Deployment`,
        description:
          "Candidate has successfully cleared interview assessments. Move to SELECTED status.",
      },
      {
        targetStatus: "REJECTED",
        title: `Disqualify ${candidate.fullName}`,
        description:
          "Candidate will be marked as REJECTED due to failed assessment.",
        isDestructive: true,
      },
    );
  }

  for (const t of transitions) {
    const modalId = `vd-status-modal-${candidate.id}-${t.targetStatus}`;
    const notesId = `vd-status-notes-${candidate.id}-${t.targetStatus}`;

    const bodyHtml = `
      <p style="font-size: 13px; color: var(--text-secondary); margin: 0 0 16px;">
        ${t.description}
      </p>
      <div class="vd-form-group">
        <label for="${notesId}" class="vd-form-label">
          Evaluation Notes / Reason (Optional)
        </label>
        <textarea 
          id="${notesId}" 
          class="vd-form-control" 
          rows="3" 
          maxlength="500" 
          placeholder="Enter assessment feedback, interview notes, or rejection reason..."
          style="width: 100%; box-sizing: border-box; resize: vertical;"
        ></textarea>
      </div>
    `;

    const footerHtml = `
      <div style="display: flex; gap: 8px; justify-content: flex-end; width: 100%;">
        <button 
          type="button" 
          class="vd-btn vd-btn-secondary" 
          onclick="window.vdRecruitment && window.vdRecruitment.closeStatusModal('${candidate.id}', '${t.targetStatus}')"
        >
          Cancel
        </button>
        <button 
          type="button" 
          class="vd-btn ${t.isDestructive ? "vd-btn-danger" : "vd-btn-primary"}" 
          onclick="window.vdRecruitment && window.vdRecruitment.submitStatusTransition('${candidate.id}', '${t.targetStatus}')"
        >
          <span>Confirm Status Change</span>
        </button>
      </div>
    `;

    modals.push(
      renderModal({
        id: modalId,
        title: t.title,
        bodyHtml,
        footerHtml,
        maxWidth: "500px",
      }),
    );
  }

  return modals.join("\n");
}
