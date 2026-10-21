/**
 * VD Workforce - Worksites Management & Geofencing UI Components
 * Day 15 Implementation: Worksite directory, geospatial validation,
 * radius configuration, punch policy, and client scoping.
 */

import {
  SiteRecord,
  PunchPolicy,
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

export interface SiteManagementPageOptions {
  sites: SiteRecord[];
  total: number;
  page: number;
  limit: number;
  search?: string;
  clientFilter?: string;
  statusFilter?: string;
  punchPolicyFilter?: string;
  isLoading?: boolean;
  errorMessage?: string | null;
  selectedSite?: SiteRecord | null;
  clientsList?: { id: string; name: string }[];
}

export function renderSiteManagementView(
  ctx: WebAppContext,
  options: SiteManagementPageOptions,
): string {
  // RBAC Access Check
  if (!ctx.user || ctx.user.roleName !== SystemRole.OPS) {
    return renderForbiddenState(
      "You do not have administrative authorization to access the Worksites Management Directory.",
    );
  }

  // 1. Breadcrumbs
  const breadcrumbsHtml = renderBreadcrumbs([
    { label: "Home", href: "/ops" },
    { label: "Client Management", href: "/ops/clients" },
    { label: "Worksites & Geofencing" },
  ]);

  // 2. Page Header
  const headerActionsHtml = `
    <button 
      type="button" 
      class="vd-btn vd-btn-primary" 
      id="vd-btn-add-site"
      onclick="window.vdSites && window.vdSites.openAddModal()"
      style="display: inline-flex; align-items: center; gap: 8px;"
    >
      <span>📍 Add Worksite</span>
    </button>
  `;

  const headerHtml = renderPageHeader(
    "Worksites & Geofencing Directory",
    "Configure client job sites, geographic coordinates, geofence radius boundaries, and punch verification policies.",
    headerActionsHtml,
  );

  // 3. KPI Metric Summary
  const totalCount = options.total;
  const activeCount = options.sites.filter((s) => s.status === "ACTIVE").length;
  const inactiveCount = options.sites.filter((s) => s.status === "INACTIVE").length;
  const geofencedCount = options.sites.filter(
    (s) => s.latitude !== null && s.longitude !== null,
  ).length;

  const kpisHtml = `
    <div class="vd-stat-grid" style="display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 16px; margin-bottom: 24px;">
      ${renderStatCard({ title: "Total Worksites", value: totalCount.toString(), subtitle: "All configured sites", icon: "📍" })}
      ${renderStatCard({ title: "Active Worksites", value: activeCount.toString(), subtitle: "Accepting deployments", icon: "✅" })}
      ${renderStatCard({ title: "GPS Geofenced", value: geofencedCount.toString(), subtitle: "Coordinates bound", icon: "🌐" })}
      ${renderStatCard({ title: "Inactive Sites", value: inactiveCount.toString(), subtitle: "Suspended or archived", icon: "⏸️" })}
    </div>
  `;

  // 4. Search & Filters Toolbar
  const searchInputHtml = renderSearchField(
    "vd-site-search",
    "Search worksites by name, site code, or address...",
    options.search || "",
  );

  const statusFilterHtml = renderFilterSelect(
    "vd-site-status-filter",
    "Operational Status",
    [
      { value: "ALL", label: "All Statuses" },
      { value: "ACTIVE", label: "Active" },
      { value: "INACTIVE", label: "Inactive" },
    ],
    options.statusFilter || "ALL",
  );

  const policyFilterHtml = renderFilterSelect(
    "vd-site-policy-filter",
    "Punch Policy",
    [
      { value: "ALL", label: "All Policies" },
      { value: "GPS", label: "GPS Geofence" },
      { value: "QR", label: "Dynamic QR" },
      { value: "FACE", label: "Facial Recognition" },
      { value: "BIOMETRIC", label: "Biometric Hardware" },
    ],
    options.punchPolicyFilter || "ALL",
  );

  const resetFiltersBtn = `
    <button 
      type="button" 
      class="vd-btn vd-btn-outline" 
      id="vd-btn-reset-site-filters"
      onclick="window.vdSites && window.vdSites.resetFilters()"
      style="white-space: nowrap;"
    >
      <span>✕ Reset Filters</span>
    </button>
  `;

  const toolbarHtml = renderTableToolbar(
    searchInputHtml,
    `${statusFilterHtml} ${policyFilterHtml} ${resetFiltersBtn}`,
  );

  // 5. Data Table Definition
  const columns: DataTableColumn<SiteRecord>[] = [
    {
      key: "siteName",
      header: "Worksite Name & Code",
      render: (site: SiteRecord) => `
        <div>
          <div style="font-weight: 600; color: var(--vd-color-text-primary, #0f172a);">${site.siteName}</div>
          <div style="font-size: 12px; color: var(--vd-color-text-secondary, #64748b);">
            ${site.siteCode ? `<span class="vd-badge vd-badge-secondary" style="font-family: monospace;">${site.siteCode}</span>` : "—"}
          </div>
        </div>
      `,
    },
    {
      key: "clientName",
      header: "Owning Client",
      render: (site: SiteRecord) => `
        <div style="font-weight: 500;">
          ${site.clientCompanyName || site.clientCompanyId}
        </div>
      `,
    },
    {
      key: "location",
      header: "Address & Coordinates",
      render: (site: SiteRecord) => `
        <div style="font-size: 13px;">
          <div>${site.address || "—"}</div>
          <div style="font-size: 11px; color: var(--vd-color-text-muted, #94a3b8); margin-top: 2px;">
            ${site.latitude !== null && site.longitude !== null
              ? `📍 ${site.latitude.toFixed(5)}, ${site.longitude.toFixed(5)} (±${site.geofenceRadiusMeters}m)`
              : "⚠️ No GPS coordinates configured"}
          </div>
        </div>
      `,
    },
    {
      key: "punchPolicy",
      header: "Punch Policy",
      render: (site: SiteRecord) => {
        const badgeColors: Record<PunchPolicy, string> = {
          GPS: "var(--vd-color-primary, #0284c7)",
          QR: "#8b5cf6",
          FACE: "#ec4899",
          BIOMETRIC: "#f59e0b",
        };
        return `
          <span class="vd-badge" style="background: rgba(2, 132, 199, 0.1); color: ${badgeColors[site.punchPolicy] || "#0284c7"}; font-weight: 600; font-size: 11px;">
            ${site.punchPolicy}
          </span>
        `;
      },
    },
    {
      key: "status",
      header: "Status",
      render: (site: SiteRecord) => renderStatusBadge(site.status),
    },
    {
      key: "actions",
      header: "Actions",
      align: "right",
      render: (site: SiteRecord) => `
        <div style="display: flex; gap: 6px; justify-content: flex-end;">
          <button 
            type="button" 
            class="vd-btn vd-btn-outline vd-btn-sm" 
            onclick="window.vdSites && window.vdSites.openEditModal('${site.id}')"
            title="Edit worksite details & geofence"
          >
            ✏️ Edit
          </button>
          <button 
            type="button" 
            class="vd-btn vd-btn-outline vd-btn-sm" 
            onclick="window.vdSites && window.vdSites.toggleStatus('${site.id}', '${site.status === "ACTIVE" ? "INACTIVE" : "ACTIVE"}')"
            title="${site.status === "ACTIVE" ? "Deactivate worksite" : "Activate worksite"}"
          >
            ${site.status === "ACTIVE" ? "Deactivate" : "Activate"}
          </button>
        </div>
      `,
    },
  ];

  let contentHtml = "";
  if (options.isLoading) {
    contentHtml = renderSkeletonTable(5, 5);
  } else if (options.sites.length === 0) {
    contentHtml = `
      <div style="text-align: center; padding: 48px 24px; background: white; border: 1px solid var(--vd-color-border, #e2e8f0); border-radius: 8px;">
        <div style="font-size: 36px; margin-bottom: 12px;">📍</div>
        <h3 style="margin: 0 0 8px 0; color: var(--vd-color-text-primary, #0f172a);">No Worksites Found</h3>
        <p style="color: var(--vd-color-text-secondary, #64748b); max-width: 440px; margin: 0 auto 16px auto;">
          ${options.search || (options.statusFilter && options.statusFilter !== "ALL")
            ? "No worksites match the active search filters. Try clearing your filters."
            : "No client worksites have been registered yet. Add a worksite to start deploying workforce members."}
        </p>
        <button 
          type="button" 
          class="vd-btn vd-btn-primary" 
          onclick="window.vdSites && window.vdSites.openAddModal()"
        >
          <span>📍 Add First Worksite</span>
        </button>
      </div>
    `;
  } else {
    const tableHtml = renderDataTable(columns, options.sites);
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
    "Worksite Locations & Geofence Boundaries",
    `${toolbarHtml} ${contentHtml}`,
  );

  // Add / Edit Modal Placeholders
  const addModalHtml = renderAddSiteModal(options.clientsList || []);

  const errorAlertHtml = options.errorMessage
    ? renderAlert({
        variant: "danger",
        title: "Worksite Error",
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
    ${addModalHtml}
  `);
}

/**
 * Renders Add Worksite Modal dialog
 */
export function renderAddSiteModal(
  clients: { id: string; name: string }[],
): string {
  const clientOptions = clients.map(
    (c) => `<option value="${c.id}">${c.name}</option>`,
  ).join("");

  const formBody = `
    <form id="vd-add-site-form" onsubmit="event.preventDefault(); window.vdSites && window.vdSites.submitAddForm();">
      <div style="display: flex; flex-direction: column; gap: 16px;">
        <div>
          <label style="display: block; font-size: 13px; font-weight: 600; margin-bottom: 6px;">
            Owning Client Company <span style="color: red;">*</span>
          </label>
          <select 
            id="vd-site-client-id" 
            class="vd-input" 
            required 
            style="width: 100%;"
          >
            <option value="">Select Client Company...</option>
            ${clientOptions}
          </select>
        </div>

        <div style="display: grid; grid-template-columns: 2fr 1fr; gap: 12px;">
          <div>
            <label style="display: block; font-size: 13px; font-weight: 600; margin-bottom: 6px;">
              Worksite Name <span style="color: red;">*</span>
            </label>
            <input 
              type="text" 
              id="vd-site-name" 
              class="vd-input" 
              placeholder="e.g. Bhiwandi Central Warehouse" 
              required 
              minlength="2"
              maxlength="255"
              style="width: 100%;"
            />
          </div>
          <div>
            <label style="display: block; font-size: 13px; font-weight: 600; margin-bottom: 6px;">
              Site Code
            </label>
            <input 
              type="text" 
              id="vd-site-code" 
              class="vd-input" 
              placeholder="e.g. WH-01" 
              maxlength="50"
              style="width: 100%;"
            />
          </div>
        </div>

        <div>
          <label style="display: block; font-size: 13px; font-weight: 600; margin-bottom: 6px;">
            Physical Address
          </label>
          <textarea 
            id="vd-site-address" 
            class="vd-input" 
            rows="2" 
            placeholder="Plot No, Industrial Area, City, State, PIN..."
            maxlength="500"
            style="width: 100%;"
          ></textarea>
        </div>

        <div>
          <label style="display: block; font-size: 13px; font-weight: 600; margin-bottom: 6px;">
            Operational Description
          </label>
          <textarea 
            id="vd-site-description" 
            class="vd-input" 
            rows="2" 
            placeholder="Operational notes, shift gate rules, emergency contacts..."
            maxlength="1000"
            style="width: 100%;"
          ></textarea>
        </div>

        <div style="background: var(--vd-color-surface-subtle, #f8fafc); border: 1px solid var(--vd-color-border, #e2e8f0); border-radius: 6px; padding: 14px;">
          <div style="font-weight: 600; font-size: 13px; margin-bottom: 8px; color: var(--vd-color-text-primary, #0f172a);">
            🌐 Geospatial Coordinates & Geofencing Policy
          </div>
          <div style="display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 12px;">
            <div>
              <label style="display: block; font-size: 12px; font-weight: 500; margin-bottom: 4px;">
                Latitude (-90 to 90)
              </label>
              <input 
                type="number" 
                step="any" 
                id="vd-site-latitude" 
                class="vd-input" 
                placeholder="e.g. 19.2968" 
                min="-90"
                max="90"
                style="width: 100%;"
              />
            </div>
            <div>
              <label style="display: block; font-size: 12px; font-weight: 500; margin-bottom: 4px;">
                Longitude (-180 to 180)
              </label>
              <input 
                type="number" 
                step="any" 
                id="vd-site-longitude" 
                class="vd-input" 
                placeholder="e.g. 73.0631" 
                min="-180"
                max="180"
                style="width: 100%;"
              />
            </div>
            <div>
              <label style="display: block; font-size: 12px; font-weight: 500; margin-bottom: 4px;">
                Radius (meters)
              </label>
              <input 
                type="number" 
                id="vd-site-radius" 
                class="vd-input" 
                value="100" 
                min="10"
                max="10000"
                required 
                style="width: 100%;"
              />
            </div>
          </div>
          <div style="font-size: 11px; color: var(--vd-color-text-muted, #94a3b8); margin-top: 6px;">
            Geofencing establishes a distance check for mobile punch verification. Both latitude and longitude must be provided together.
          </div>
        </div>

        <div>
          <label style="display: block; font-size: 13px; font-weight: 600; margin-bottom: 6px;">
            Punch Verification Policy
          </label>
          <select id="vd-site-punch-policy" class="vd-input" style="width: 100%;">
            <option value="GPS" selected>GPS Geofence Only</option>
            <option value="QR">Dynamic On-Site QR Code</option>
            <option value="FACE">Facial Recognition Attendance</option>
            <option value="BIOMETRIC">Biometric Hardware Terminal</option>
          </select>
        </div>

        <div style="display: flex; justify-content: flex-end; gap: 8px; margin-top: 12px;">
          <button 
            type="button" 
            class="vd-btn vd-btn-outline" 
            onclick="document.getElementById('vd-modal-add-site').close()"
          >
            Cancel
          </button>
          <button type="submit" class="vd-btn vd-btn-primary">
            Save Worksite
          </button>
        </div>
      </div>
    </form>
  `;

  return renderModal({
    id: "vd-modal-add-site",
    title: "Add New Client Worksite",
    bodyHtml: formBody,
    maxWidth: "600px",
  });
}
