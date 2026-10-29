/**
 * VD Workforce - Deployments Lifecycle & Assignment Engine UI
 * Day 15 & Day 16 Implementation: Deployment directory, cross-client verification,
 * start/end/transfer operations, and multi-client history timelines.
 */

import {
  DeploymentRecord,
  SystemRole,
} from "@vd/shared";
import { formatPaiseToRupees } from "./sensitive";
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
import { renderForbiddenState } from "./states";

export interface DeploymentManagementPageOptions {
  deployments: DeploymentRecord[];
  total: number;
  page: number;
  limit: number;
  search?: string;
  clientFilter?: string;
  siteFilter?: string;
  statusFilter?: string;
  sortBy?: string;
  sortOrder?: string;
  isLoading?: boolean;
  errorMessage?: string | null;
  selectedDeployment?: DeploymentRecord | null;
  employeesList?: { id: string; employeeCode: string; name: string; trade: string }[];
  clientsList?: { id: string; name: string }[];
  sitesList?: { id: string; name: string; clientId: string }[];
  shiftsList?: { id: string; name: string; clientId: string; siteId: string | null }[];
}

export function renderDeploymentManagementView(
  ctx: WebAppContext,
  options: DeploymentManagementPageOptions,
): string {
  if (!ctx.user || (ctx.user.roleName !== SystemRole.OPS && ctx.user.roleName !== SystemRole.CLIENT)) {
    return renderForbiddenState(
      "You do not have administrative authorization to access the Workforce Deployments Engine.",
    );
  }

  const isClient = ctx.user.roleName === SystemRole.CLIENT;

  // 1. Breadcrumbs
  const breadcrumbsHtml = renderBreadcrumbs(
    isClient
      ? [
          { label: "Home", href: "/client" },
          { label: "Workforce", href: "/client/workers" },
          { label: "Deployed Workers" },
        ]
      : [
          { label: "Home", href: "/ops" },
          { label: "Workforce Operations", href: "/ops/deployments" },
          { label: "Deployments" },
        ]
  );

  // 2. Page Header
  const headerActionsHtml = isClient
    ? ""
    : `
    <button 
      type="button" 
      class="vd-btn vd-btn-primary" 
      id="vd-btn-assign-deployment"
      onclick="window.vdDeployments && window.vdDeployments.openAssignModal()"
      style="display: inline-flex; align-items: center; gap: 8px;"
    >
      <span>📋 Assign Worker Deployment</span>
    </button>
  `;

  const headerHtml = renderPageHeader(
    isClient ? "Deployed Workforce & Rosters" : "Workforce Deployments Engine",
    isClient
      ? "Review active field employees deployed at your company facilities, shift assignments, and operational rosters."
      : "Deploy verified employees to client operational worksites, configure billable rates in integer paise, and manage lifecycle transfers.",
    headerActionsHtml,
  );

  // 3. KPI Summary
  const totalCount = options.total;
  const activeCount = options.deployments.filter((d) => d.status === "ACTIVE").length;
  const completedCount = options.deployments.filter(
    (d) => d.status === "COMPLETED" || d.status === "TERMINATED",
  ).length;
  const transferredCount = options.deployments.filter(
    (d) => d.status === "TRANSFERRED",
  ).length;

  const kpisHtml = `
    <div class="vd-stat-grid" style="display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 16px; margin-bottom: 24px;">
      ${renderStatCard({ title: "Total Deployments", value: totalCount.toString(), subtitle: "Historical assignments", icon: "📋" })}
      ${renderStatCard({ title: "Active Workers", value: activeCount.toString(), subtitle: "Currently on-site", icon: "👷" })}
      ${renderStatCard({ title: "Completed / Ended", value: completedCount.toString(), subtitle: "Successfully closed", icon: "🏁" })}
      ${renderStatCard({ title: "Transferred", value: transferredCount.toString(), subtitle: "Site / client shifts", icon: "🔄" })}
    </div>
  `;

  // 4. Search & Filters Toolbar
  const searchInputHtml = renderSearchField(
    "vd-deployment-search",
    "Search deployments by worker name, code, trade, or notes...",
    options.search || "",
  );

  const statusFilterHtml = renderFilterSelect(
    "vd-deployment-status-filter",
    "Status",
    [
      { value: "ALL", label: "All Statuses" },
      { value: "ACTIVE", label: "Active" },
      { value: "COMPLETED", label: "Completed" },
      { value: "TRANSFERRED", label: "Transferred" },
      { value: "TERMINATED", label: "Terminated" },
    ],
    options.statusFilter || "ALL",
  );

  const sortValue = `${options.sortBy || "createdAt"}:${options.sortOrder || "desc"}`;
  const sortSelectHtml = renderFilterSelect(
    "vd-deployment-sort-select",
    "Sort By",
    [
      { value: "createdAt:desc", label: "Recently Assigned" },
      { value: "startDate:desc", label: "Start Date (Newest)" },
      { value: "startDate:asc", label: "Start Date (Oldest)" },
      { value: "billingRatePaise:desc", label: "Billing Rate (High to Low)" },
    ],
    sortValue,
  );

  const resetFiltersBtn = `
    <button 
      type="button" 
      class="vd-btn vd-btn-outline" 
      id="vd-btn-reset-deployment-filters"
      onclick="window.vdDeployments && window.vdDeployments.resetFilters()"
      style="white-space: nowrap;"
    >
      <span>✕ Reset Filters</span>
    </button>
  `;

  const toolbarHtml = renderTableToolbar(
    searchInputHtml,
    `${statusFilterHtml} ${sortSelectHtml} ${resetFiltersBtn}`,
  );

  // 5. Data Table Definition
  const columns: DataTableColumn<DeploymentRecord>[] = [
    {
      key: "employee",
      header: "Employee & Trade",
      render: (d: DeploymentRecord) => `
        <div>
          <div style="font-weight: 600; color: var(--vd-color-text-primary, #0f172a);">
            ${d.employeeName || "Worker Record"}
          </div>
          <div style="font-size: 12px; color: var(--vd-color-text-secondary, #64748b);">
            ${d.employeeCode ? `<span class="vd-badge vd-badge-secondary" style="font-family: monospace;">${d.employeeCode}</span>` : ""}
            <span style="margin-left: 4px;">• ${d.trade}</span>
          </div>
        </div>
      `,
    },
    {
      key: "clientSite",
      header: "Client & Worksite",
      render: (d: DeploymentRecord) => `
        <div>
          <div style="font-weight: 500;">${d.clientCompanyName || d.clientCompanyId}</div>
          <div style="font-size: 12px; color: var(--vd-color-text-secondary, #64748b); margin-top: 2px;">
            📍 ${d.siteName || d.siteId}
          </div>
        </div>
      `,
    },
    {
      key: "shiftRate",
      header: "Shift & Billable Rate",
      render: (d: DeploymentRecord) => `
        <div>
          <div style="font-weight: 600; color: var(--vd-color-text-primary, #0f172a);">
            ${formatPaiseToRupees(d.billingRatePaise)} / ${(d.billingCycle || "MONTHLY").toLowerCase()}
          </div>
          <div style="font-size: 12px; color: var(--vd-color-text-secondary, #64748b); margin-top: 2px;">
            ⏰ ${d.shiftName || "Standard Assignment"}
          </div>
        </div>
      `,
    },
    {
      key: "tenure",
      header: "Assignment Tenure",
      render: (d: DeploymentRecord) => `
        <div style="font-size: 13px;">
          <div>Start: <strong>${d.startDate}</strong></div>
          <div style="font-size: 12px; color: var(--vd-color-text-secondary, #64748b); margin-top: 2px;">
            End: ${d.endDate ? `<strong>${d.endDate}</strong>` : "<span style='color: #059669;'>Open-ended</span>"}
          </div>
        </div>
      `,
    },
    {
      key: "status",
      header: "Status",
      render: (d: DeploymentRecord) => renderStatusBadge(d.status),
    },
    {
      key: "actions",
      header: "Actions",
      align: "right",
      render: (d: DeploymentRecord) => {
        const isActive = d.status === "ACTIVE";
        const isClient = ctx.user?.roleName === SystemRole.CLIENT;
        return `
          <div style="display: flex; gap: 4px; justify-content: flex-end; flex-wrap: wrap;">
            ${isActive && !isClient ? `
              <button 
                type="button" 
                class="vd-btn vd-btn-outline vd-btn-sm" 
                onclick="window.vdDeployments && window.vdDeployments.openTransferModal('${d.id}')"
                title="Transfer worker to new site / shift"
              >
                🔄 Transfer
              </button>
              <button 
                type="button" 
                class="vd-btn vd-btn-outline vd-btn-sm" 
                onclick="window.vdDeployments && window.vdDeployments.openEndModal('${d.id}')"
                title="End worker deployment"
              >
                🛑 End
              </button>
            ` : ""}
            <button 
              type="button" 
              class="vd-btn vd-btn-outline vd-btn-sm" 
              onclick="window.vdDeployments && window.vdDeployments.viewTimeline('${d.employeeId}')"
              title="View worker multi-client deployment timeline"
            >
              📜 Timeline
            </button>
          </div>
        `;
      },
    },
  ];

  let contentHtml = "";
  if (options.isLoading) {
    contentHtml = renderSkeletonTable(5, 5);
  } else if (options.deployments.length === 0) {
    contentHtml = `
      <div style="text-align: center; padding: 48px 24px; background: white; border: 1px solid var(--vd-color-border, #e2e8f0); border-radius: 8px;">
        <div style="font-size: 36px; margin-bottom: 12px;">📋</div>
        <h3 style="margin: 0 0 8px 0; color: var(--vd-color-text-primary, #0f172a);">No Worker Deployments Found</h3>
        <p style="color: var(--vd-color-text-secondary, #64748b); max-width: 440px; margin: 0 auto 16px auto;">
          ${options.search || (options.statusFilter && options.statusFilter !== "ALL")
            ? "No deployments match the selected filters. Try clearing filters."
            : "No workforce deployments are active. Assign an onboarded employee to a client worksite to begin operations."}
        </p>
        <button 
          type="button" 
          class="vd-btn vd-btn-primary" 
          onclick="window.vdDeployments && window.vdDeployments.openAssignModal()"
        >
          <span>📋 Assign First Deployment</span>
        </button>
      </div>
    `;
  } else {
    const tableHtml = renderDataTable(columns, options.deployments);
    const totalPages = Math.ceil(options.total / options.limit) || 1;
    const paginationHtml = renderPagination(
      options.page,
      totalPages,
      options.total,
      options.limit,
    );

    contentHtml = `
      ${tableHtml}
      ${paginationHtml}
    `;
  }

  const tableSectionHtml = renderContentSection(
    "Workforce Deployment Roster",
    `${toolbarHtml} ${contentHtml}`,
  );

  const assignModalHtml = renderAssignDeploymentModal(
    options.employeesList || [],
    options.clientsList || [],
  );
  const transferModalHtml = renderTransferDeploymentModal(options.clientsList || []);
  const timelineModalHtml = renderDeploymentTimelineModal();

  const errorAlertHtml = options.errorMessage
    ? renderAlert({
        variant: "danger",
        title: "Deployment Error",
        message: options.errorMessage,
        dismissible: true,
      })
    : "";

  return renderPageContainer(`
    ${breadcrumbsHtml}
    ${errorAlertHtml}
    ${headerHtml}
    ${kpisHtml}
    ${tableSectionHtml}
    ${assignModalHtml}
    ${transferModalHtml}
    ${timelineModalHtml}
  `);
}

/**
 * Renders Assign Deployment Modal dialog
 */
export function renderAssignDeploymentModal(
  employees: { id: string; employeeCode: string; name: string; trade: string }[],
  clients: { id: string; name: string }[],
): string {
  const employeeOptions = employees
    .map(
      (e) =>
        `<option value="${e.id}">${e.employeeCode} - ${e.name} (${e.trade})</option>`,
    )
    .join("");

  const clientOptions = clients
    .map((c) => `<option value="${c.id}">${c.name}</option>`)
    .join("");

  const todayIso = new Date().toISOString().split("T")[0];

  const formBody = `
    <form id="vd-assign-deployment-form" onsubmit="event.preventDefault(); window.vdDeployments && window.vdDeployments.submitAssignForm();">
      <div style="display: flex; flex-direction: column; gap: 16px;">
        <div>
          <label style="display: block; font-size: 13px; font-weight: 600; margin-bottom: 6px;">
            Select Employee Master Worker <span style="color: red;">*</span>
          </label>
          <select id="vd-dep-employee-id" class="vd-input" required style="width: 100%;">
            <option value="">Select Onboarded Employee...</option>
            ${employeeOptions}
          </select>
          <div style="font-size: 11px; color: var(--vd-color-text-muted, #94a3b8); margin-top: 4px;">
            The employee identity master is strictly lifelong and contains no client company reference.
          </div>
        </div>

        <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 12px;">
          <div>
            <label style="display: block; font-size: 13px; font-weight: 600; margin-bottom: 6px;">
              Client Company <span style="color: red;">*</span>
            </label>
            <select 
              id="vd-dep-client-id" 
              class="vd-input" 
              required 
              style="width: 100%;"
              onchange="window.vdDeployments && window.vdDeployments.onClientChange(this.value)"
            >
              <option value="">Select Client...</option>
              ${clientOptions}
            </select>
          </div>
          <div>
            <label style="display: block; font-size: 13px; font-weight: 600; margin-bottom: 6px;">
              Client Worksite <span style="color: red;">*</span>
            </label>
            <select id="vd-dep-site-id" class="vd-input" required style="width: 100%;">
              <option value="">Select Client Worksite...</option>
            </select>
          </div>
        </div>

        <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 12px;">
          <div>
            <label style="display: block; font-size: 13px; font-weight: 600; margin-bottom: 6px;">
              Applicable Work Shift (Optional)
            </label>
            <select id="vd-dep-shift-id" class="vd-input" style="width: 100%;">
              <option value="">Standard / General Assignment</option>
            </select>
          </div>
          <div>
            <label style="display: block; font-size: 13px; font-weight: 600; margin-bottom: 6px;">
              Deployed Trade / Role <span style="color: red;">*</span>
            </label>
            <input 
              type="text" 
              id="vd-dep-trade" 
              class="vd-input" 
              placeholder="e.g. Electrician, Warehouse Associate" 
              required 
              minlength="2"
              maxlength="100"
              style="width: 100%;"
            />
          </div>
        </div>

        <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 12px;">
          <div>
            <label style="display: block; font-size: 13px; font-weight: 600; margin-bottom: 6px;">
              Billable Rate (in Rupees) <span style="color: red;">*</span>
            </label>
            <input 
              type="number" 
              id="vd-dep-rate-rupees" 
              class="vd-input" 
              placeholder="e.g. 25000" 
              min="1"
              required 
              style="width: 100%;"
            />
            <div style="font-size: 11px; color: var(--vd-color-text-muted, #94a3b8); margin-top: 4px;">
              Stored strictly as integer paise with no floating-point rounding errors.
            </div>
          </div>
          <div>
            <label style="display: block; font-size: 13px; font-weight: 600; margin-bottom: 6px;">
              Billing Cycle
            </label>
            <select id="vd-dep-cycle" class="vd-input" style="width: 100%;">
              <option value="MONTHLY" selected>Monthly Rate</option>
              <option value="DAILY">Daily Rate</option>
              <option value="HOURLY">Hourly Rate</option>
            </select>
          </div>
        </div>

        <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 12px;">
          <div>
            <label style="display: block; font-size: 13px; font-weight: 600; margin-bottom: 6px;">
              Deployment Start Date <span style="color: red;">*</span>
            </label>
            <input 
              type="date" 
              id="vd-dep-start-date" 
              class="vd-input" 
              value="${todayIso}"
              required 
              style="width: 100%;"
            />
          </div>
          <div>
            <label style="display: block; font-size: 13px; font-weight: 600; margin-bottom: 6px;">
              Deployment End Date (Optional)
            </label>
            <input 
              type="date" 
              id="vd-dep-end-date" 
              class="vd-input" 
              style="width: 100%;"
            />
          </div>
        </div>

        <div>
          <label style="display: block; font-size: 13px; font-weight: 600; margin-bottom: 6px;">
            Assignment Notes / Instructions
          </label>
          <textarea 
            id="vd-dep-notes" 
            class="vd-input" 
            rows="2" 
            placeholder="Special reporting instructions, supervisor contact, gate pass details..."
            maxlength="1000"
            style="width: 100%;"
          ></textarea>
        </div>

        <div style="display: flex; justify-content: flex-end; gap: 8px; margin-top: 12px;">
          <button 
            type="button" 
            class="vd-btn vd-btn-outline" 
            onclick="document.getElementById('vd-modal-assign-deployment').close()"
          >
            Cancel
          </button>
          <button type="submit" class="vd-btn vd-btn-primary">
            Deploy Worker
          </button>
        </div>
      </div>
    </form>
  `;

  return renderModal({
    id: "vd-modal-assign-deployment",
    title: "Assign Worker Deployment",
    bodyHtml: formBody,
    maxWidth: "600px",
  });
}

/**
 * Renders Transfer Deployment Modal dialog
 */
export function renderTransferDeploymentModal(clients: { id: string; name: string }[]): string {
  const clientOptions = clients.map((c) => `<option value="${c.id}">${c.name}</option>`).join("");
  const formBody = `
    <form id="vd-transfer-deployment-form" onsubmit="event.preventDefault(); window.vdDeployments && window.vdDeployments.submitTransferForm();">
      <input type="hidden" id="vd-transfer-dep-id" />
      <div style="display: flex; flex-direction: column; gap: 16px;">
        <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px; padding: 12px;">
          <div style="font-size: 13px; font-weight: 600;" id="vd-transfer-worker-name">Worker Name</div>
          <div style="font-size: 12px; color: #64748b; margin-top: 4px;" id="vd-transfer-current-details">Current: Client & Worksite</div>
        </div>

        <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 12px;">
          <div>
            <label style="display: block; font-size: 13px; font-weight: 600; margin-bottom: 6px;">Target Client Company <span style="color: red;">*</span></label>
            <select id="vd-transfer-client-id" class="vd-input" required style="width: 100%;" onchange="window.vdDeployments && window.vdDeployments.onTransferClientChange(this.value)">
              <option value="">Select Target Client...</option>
              ${clientOptions}
            </select>
          </div>
          <div>
            <label style="display: block; font-size: 13px; font-weight: 600; margin-bottom: 6px;">Target Worksite <span style="color: red;">*</span></label>
            <select id="vd-transfer-site-id" class="vd-input" required style="width: 100%;">
              <option value="">Select Worksite...</option>
            </select>
          </div>
        </div>

        <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 12px;">
          <div>
            <label style="display: block; font-size: 13px; font-weight: 600; margin-bottom: 6px;">Target Work Shift</label>
            <select id="vd-transfer-shift-id" class="vd-input" style="width: 100%;">
              <option value="">Standard Shift</option>
            </select>
          </div>
          <div>
            <label style="display: block; font-size: 13px; font-weight: 600; margin-bottom: 6px;">Effective Transfer Date <span style="color: red;">*</span></label>
            <input type="date" id="vd-transfer-date" class="vd-input" required value="${new Date().toISOString().split("T")[0]}" style="width: 100%;" />
          </div>
        </div>

        <div style="display: flex; justify-content: flex-end; gap: 8px; margin-top: 8px;">
          <button type="button" class="vd-btn vd-btn-secondary" onclick="window.vdDeployments && window.vdDeployments.closeModal('vd-modal-transfer-deployment')">Cancel</button>
          <button type="submit" class="vd-btn vd-btn-primary">Confirm Transfer</button>
        </div>
      </div>
    </form>
  `;

  return renderModal({
    id: "vd-modal-transfer-deployment",
    title: "Transfer Worker Deployment",
    bodyHtml: formBody,
    maxWidth: "600px",
  });
}

/**
 * Renders Deployment Timeline Modal dialog
 */
export function renderDeploymentTimelineModal(): string {
  return renderModal({
    id: "vd-modal-deployment-timeline",
    title: "Worker Deployment & Placement History Timeline",
    bodyHtml: `
      <div id="vd-deployment-timeline-modal-body" style="padding: 12px;">
        <div style="text-align: center; color: var(--text-secondary); padding: 24px;">Loading timeline...</div>
      </div>
    `,
    maxWidth: "640px",
  });
}
