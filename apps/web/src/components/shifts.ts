/**
 * VD Workforce - Work Shifts Master UI Components
 * Day 16 Implementation: Work shifts directory, overnight shift computation,
 * break durations, site applicability, and active rotation status.
 */

import {
  ShiftRecord,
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
import { renderForbiddenState } from "./states";

export interface ShiftManagementPageOptions {
  shifts: ShiftRecord[];
  total: number;
  page: number;
  limit: number;
  search?: string;
  clientFilter?: string;
  siteFilter?: string;
  statusFilter?: string;
  isLoading?: boolean;
  errorMessage?: string | null;
  selectedShift?: ShiftRecord | null;
  clientsList?: { id: string; name: string }[];
  sitesList?: { id: string; name: string; clientId: string }[];
}

export function renderShiftManagementView(
  ctx: WebAppContext,
  options: ShiftManagementPageOptions,
): string {
  if (!ctx.user || ctx.user.roleName !== SystemRole.OPS) {
    return renderForbiddenState(
      "You do not have administrative authorization to access the Work Shifts Master.",
    );
  }

  // 1. Breadcrumbs
  const breadcrumbsHtml = renderBreadcrumbs([
    { label: "Home", href: "/ops" },
    { label: "Worksite Operations", href: "/ops/sites" },
    { label: "Work Shifts Master" },
  ]);

  // 2. Page Header
  const headerActionsHtml = `
    <button 
      type="button" 
      class="vd-btn vd-btn-primary" 
      id="vd-btn-create-shift"
      onclick="window.vdShifts && window.vdShifts.openCreateModal()"
      style="display: inline-flex; align-items: center; gap: 8px;"
    >
      <span>⏰ Create Work Shift</span>
    </button>
  `;

  const headerHtml = renderPageHeader(
    "Work Shifts Master",
    "Define client operational shifts, scheduled start/end timings, break durations, overnight spans, and worksite applicability.",
    headerActionsHtml,
  );

  // 3. KPI Metric Cards
  const totalCount = options.total;
  const activeCount = options.shifts.filter((s) => s.status === "ACTIVE").length;
  const overnightCount = options.shifts.filter((s) => s.isOvernight).length;
  const clientDefaultCount = options.shifts.filter((s) => !s.siteId).length;

  const kpisHtml = `
    <div class="vd-stat-grid" style="display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 16px; margin-bottom: 24px;">
      ${renderStatCard({ title: "Configured Shifts", value: totalCount.toString(), subtitle: "All shifts across clients", icon: "⏰" })}
      ${renderStatCard({ title: "Active Shifts", value: activeCount.toString(), subtitle: "Currently assignable", icon: "✅" })}
      ${renderStatCard({ title: "Overnight Shifts", value: overnightCount.toString(), subtitle: "Spanning midnight", icon: "🌙" })}
      ${renderStatCard({ title: "Client Default", value: clientDefaultCount.toString(), subtitle: "Company-wide scope", icon: "🏢" })}
    </div>
  `;

  // 4. Search & Filters Toolbar
  const searchInputHtml = renderSearchField(
    "vd-shift-search",
    "Search shifts by name or shift code...",
    options.search || "",
  );

  const statusFilterHtml = renderFilterSelect(
    "vd-shift-status-filter",
    "Status",
    [
      { value: "ALL", label: "All Statuses" },
      { value: "ACTIVE", label: "Active" },
      { value: "INACTIVE", label: "Inactive" },
    ],
    options.statusFilter || "ALL",
  );

  const resetFiltersBtn = `
    <button 
      type="button" 
      class="vd-btn vd-btn-outline" 
      id="vd-btn-reset-shift-filters"
      onclick="window.vdShifts && window.vdShifts.resetFilters()"
      style="white-space: nowrap;"
    >
      <span>✕ Reset Filters</span>
    </button>
  `;

  const toolbarHtml = renderTableToolbar(
    searchInputHtml,
    `${statusFilterHtml} ${resetFiltersBtn}`,
  );

  // 5. Data Table Definition
  const columns: DataTableColumn<ShiftRecord>[] = [
    {
      key: "shiftName",
      header: "Shift Name & Code",
      render: (shift: ShiftRecord) => `
        <div>
          <div style="font-weight: 600; color: var(--vd-color-text-primary, #0f172a);">${shift.shiftName}</div>
          <div style="font-size: 12px; color: var(--vd-color-text-secondary, #64748b);">
            ${shift.shiftCode ? `<span class="vd-badge vd-badge-secondary" style="font-family: monospace;">${shift.shiftCode}</span>` : "—"}
          </div>
        </div>
      `,
    },
    {
      key: "scope",
      header: "Applicability Scope",
      render: (shift: ShiftRecord) => `
        <div>
          <div style="font-weight: 500;">${shift.clientCompanyName || shift.clientCompanyId}</div>
          <div style="font-size: 12px; color: var(--vd-color-text-secondary, #64748b); margin-top: 2px;">
            ${shift.siteName ? `📍 ${shift.siteName}` : "🏢 Client-Wide Default"}
          </div>
        </div>
      `,
    },
    {
      key: "timings",
      header: "Timings & Duration",
      render: (shift: ShiftRecord) => {
        const hours = Math.floor(shift.workingDurationMinutes / 60);
        const mins = shift.workingDurationMinutes % 60;
        const durationText = `${hours}h ${mins > 0 ? `${mins}m` : ""}`.trim();
        return `
          <div>
            <div style="font-weight: 600; display: inline-flex; align-items: center; gap: 6px;">
              <span>${shift.startTime} – ${shift.endTime}</span>
              ${shift.isOvernight ? `<span class="vd-badge" style="background: rgba(139, 92, 246, 0.1); color: #7c3aed; font-size: 10px;">🌙 Overnight</span>` : ""}
            </div>
            <div style="font-size: 12px; color: var(--vd-color-text-secondary, #64748b); margin-top: 2px;">
              Net: ${durationText} | Break: ${shift.breakDurationMinutes}m | Grace: ${shift.graceTimeMinutes}m
            </div>
          </div>
        `;
      },
    },
    {
      key: "status",
      header: "Status",
      render: (shift: ShiftRecord) => renderStatusBadge(shift.status),
    },
    {
      key: "actions",
      header: "Actions",
      align: "right",
      render: (shift: ShiftRecord) => `
        <div style="display: flex; gap: 6px; justify-content: flex-end;">
          <button 
            type="button" 
            class="vd-btn vd-btn-outline vd-btn-sm" 
            onclick="window.vdShifts && window.vdShifts.openEditModal('${shift.id}')"
            title="Edit shift timings & breaks"
          >
            ✏️ Edit
          </button>
          <button 
            type="button" 
            class="vd-btn vd-btn-outline vd-btn-sm" 
            onclick="window.vdShifts && window.vdShifts.toggleStatus('${shift.id}', '${shift.status === "ACTIVE" ? "INACTIVE" : "ACTIVE"}')"
            title="${shift.status === "ACTIVE" ? "Deactivate shift" : "Activate shift"}"
          >
            ${shift.status === "ACTIVE" ? "Deactivate" : "Activate"}
          </button>
        </div>
      `,
    },
  ];

  let contentHtml = "";
  if (options.isLoading) {
    contentHtml = renderSkeletonTable(5, 5);
  } else if (options.shifts.length === 0) {
    contentHtml = `
      <div style="text-align: center; padding: 48px 24px; background: white; border: 1px solid var(--vd-color-border, #e2e8f0); border-radius: 8px;">
        <div style="font-size: 36px; margin-bottom: 12px;">⏰</div>
        <h3 style="margin: 0 0 8px 0; color: var(--vd-color-text-primary, #0f172a);">No Work Shifts Configured</h3>
        <p style="color: var(--vd-color-text-secondary, #64748b); max-width: 440px; margin: 0 auto 16px auto;">
          ${options.search || (options.statusFilter && options.statusFilter !== "ALL")
            ? "No shifts match the active filters. Clear search filters to view all."
            : "No operational shifts have been created yet. Create shifts to assign deployment schedules."}
        </p>
        <button 
          type="button" 
          class="vd-btn vd-btn-primary" 
          onclick="window.vdShifts && window.vdShifts.openCreateModal()"
        >
          <span>⏰ Create First Shift</span>
        </button>
      </div>
    `;
  } else {
    const tableHtml = renderDataTable(columns, options.shifts);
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
    "Configured Shift Schedules",
    `${toolbarHtml} ${contentHtml}`,
  );

  const createModalHtml = renderCreateShiftModal(
    options.clientsList || [],
    options.sitesList || [],
  );

  const errorAlertHtml = options.errorMessage
    ? renderAlert({
        variant: "danger",
        title: "Shift Error",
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
    ${createModalHtml}
  `);
}

/**
 * Renders Create Shift Modal dialog
 */
export function renderCreateShiftModal(
  clients: { id: string; name: string }[],
  _sites: { id: string; name: string; clientId: string }[],
): string {
  const clientOptions = clients.map(
    (c) => `<option value="${c.id}">${c.name}</option>`,
  ).join("");

  const formBody = `
    <form id="vd-create-shift-form" onsubmit="event.preventDefault(); window.vdShifts && window.vdShifts.submitCreateForm();">
      <div style="display: flex; flex-direction: column; gap: 16px;">
        <div>
          <label style="display: block; font-size: 13px; font-weight: 600; margin-bottom: 6px;">
            Client Company <span style="color: red;">*</span>
          </label>
          <select 
            id="vd-shift-client-id" 
            class="vd-input" 
            required 
            style="width: 100%;"
            onchange="window.vdShifts && window.vdShifts.onClientChange(this.value)"
          >
            <option value="">Select Client Company...</option>
            ${clientOptions}
          </select>
        </div>

        <div>
          <label style="display: block; font-size: 13px; font-weight: 600; margin-bottom: 6px;">
            Worksite Scope (Optional)
          </label>
          <select id="vd-shift-site-id" class="vd-input" style="width: 100%;">
            <option value="">Client-Wide Default (Applies to all sites)</option>
          </select>
          <div style="font-size: 11px; color: var(--vd-color-text-muted, #94a3b8); margin-top: 4px;">
            Leave blank for client-wide default shift, or select a site for site-specific timing.
          </div>
        </div>

        <div style="display: grid; grid-template-columns: 2fr 1fr; gap: 12px;">
          <div>
            <label style="display: block; font-size: 13px; font-weight: 600; margin-bottom: 6px;">
              Shift Name <span style="color: red;">*</span>
            </label>
            <input 
              type="text" 
              id="vd-shift-name" 
              class="vd-input" 
              placeholder="e.g. General Day Shift, Night Rotation" 
              required 
              minlength="2"
              maxlength="100"
              style="width: 100%;"
            />
          </div>
          <div>
            <label style="display: block; font-size: 13px; font-weight: 600; margin-bottom: 6px;">
              Shift Code
            </label>
            <input 
              type="text" 
              id="vd-shift-code" 
              class="vd-input" 
              placeholder="e.g. GEN, S1, NIGHT" 
              maxlength="20"
              style="width: 100%;"
            />
          </div>
        </div>

        <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 12px;">
          <div>
            <label style="display: block; font-size: 13px; font-weight: 600; margin-bottom: 6px;">
              Start Time (HH:MM) <span style="color: red;">*</span>
            </label>
            <input 
              type="time" 
              id="vd-shift-start-time" 
              class="vd-input" 
              value="09:00"
              required 
              style="width: 100%;"
            />
          </div>
          <div>
            <label style="display: block; font-size: 13px; font-weight: 600; margin-bottom: 6px;">
              End Time (HH:MM) <span style="color: red;">*</span>
            </label>
            <input 
              type="time" 
              id="vd-shift-end-time" 
              class="vd-input" 
              value="18:00"
              required 
              style="width: 100%;"
            />
          </div>
        </div>

        <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 12px;">
          <div>
            <label style="display: block; font-size: 13px; font-weight: 600; margin-bottom: 6px;">
              Break Duration (minutes)
            </label>
            <input 
              type="number" 
              id="vd-shift-break-duration" 
              class="vd-input" 
              value="60"
              min="0"
              max="240"
              required 
              style="width: 100%;"
            />
          </div>
          <div>
            <label style="display: block; font-size: 13px; font-weight: 600; margin-bottom: 6px;">
              Grace Time (minutes)
            </label>
            <input 
              type="number" 
              id="vd-shift-grace-time" 
              class="vd-input" 
              value="15"
              min="0"
              max="120"
              required 
              style="width: 100%;"
            />
          </div>
        </div>

        <div style="font-size: 11px; color: var(--vd-color-text-muted, #94a3b8);">
          If End Time is earlier than Start Time, the shift is automatically identified as an overnight shift spanning past midnight.
        </div>

        <div style="display: flex; justify-content: flex-end; gap: 8px; margin-top: 12px;">
          <button 
            type="button" 
            class="vd-btn vd-btn-outline" 
            onclick="document.getElementById('vd-modal-create-shift').close()"
          >
            Cancel
          </button>
          <button type="submit" class="vd-btn vd-btn-primary">
            Save Shift
          </button>
        </div>
      </div>
    </form>
  `;

  return renderModal({
    id: "vd-modal-create-shift",
    title: "Create New Work Shift",
    bodyHtml: formBody,
    maxWidth: "600px",
  });
}
