import {
  ClientCompanyRecord,
  ClientDashboardResponse,
  AttendanceRecord,
} from "@vd/shared";
import { WebAppContext } from "../types";
import {
  renderBreadcrumbs,
  renderPageHeader,
  renderPageContainer,
} from "./layout";
import { renderStatusBadge } from "./badges";
import { renderStatCard } from "./cards";
import { formatPaiseToRupees } from "./sensitive";
import { renderAlert } from "./feedback";

export interface ClientDashboardViewOptions {
  data?: ClientDashboardResponse | null;
  isLoading?: boolean;
  errorMessage?: string | null;
}

/**
 * Day 10: Render dedicated authenticated Client Corporate Portal Shell.
 * Provides client-specific branding, company identity, contract badge, navigation, and user actions.
 */
export function renderClientPortalShell(
  context: WebAppContext,
  _title: string,
  breadcrumbs: string[],
  contentHtml: string,
  clientRecord?: ClientCompanyRecord | null,
): string {
  const companyName = clientRecord?.companyName || context.clientTenantName || "Corporate Portal";
  const tradeName = clientRecord?.tradeName ? ` &bull; ${clientRecord.tradeName}` : "";
  const contractStatus = clientRecord?.contractStatus || "ACTIVE";
  const userIdentifier = context.user?.email || context.user?.phone || "Corporate User";

  return `
<div class="vd-app-layout" id="vd-client-app-shell">
  <!-- Client Corporate Header -->
  <header class="vd-app-header vd-client-header" role="banner" style="border-bottom: 2px solid var(--brand-primary);">
    <div class="vd-header-left">
      <button class="vd-sidebar-toggle" aria-label="Toggle navigation" onclick="document.body.classList.toggle('vd-sidebar-collapsed')">
        ☰
      </button>
      <a href="/client" class="vd-header-logo">
        <span class="vd-logo-mark" style="background-color: var(--brand-primary); color: #fff;">VD</span>
        <span class="vd-logo-text">WORKFORCE</span>
      </a>
      <div class="vd-portal-badge" style="border-left: 3px solid #2563eb; padding-left: 8px;">
        <span class="vd-portal-title" style="color: var(--text-primary); font-weight: 700;">🏢 ${companyName}${tradeName}</span>
      </div>
      <div style="margin-left: 8px;">
        ${renderStatusBadge(contractStatus)}
      </div>
    </div>

    <div class="vd-header-right">
      <div class="vd-user-profile">
        <div class="vd-avatar" style="background-color: #2563eb; color: #fff;">${userIdentifier.charAt(0).toUpperCase()}</div>
        <div class="vd-user-info">
          <span class="vd-user-id">${userIdentifier}</span>
          <span class="vd-user-role" style="color: #2563eb; font-weight: 600;">CLIENT PORTAL</span>
        </div>
      </div>
      <button class="vd-logout-btn" onclick="window.vdAuth && window.vdAuth.logout()" title="Sign Out of Corporate Portal">
        Sign Out
      </button>
    </div>
  </header>

  <div class="vd-app-body">
    <!-- Client Portal Navigation Sidebar -->
    <aside class="vd-app-sidebar" role="navigation" aria-label="Client Portal Navigation">
      <div class="vd-sidebar-section-title">Corporate Services</div>
      <ul class="vd-nav-list">
        <li class="vd-nav-item">
          <a href="/client" class="vd-nav-link ${context.activePath === "/client" || context.activePath === "/client/dashboard" ? "active" : ""}">
            <span class="vd-nav-icon">📊</span>
            <span class="vd-nav-label">Dashboard Overview</span>
          </a>
        </li>
        <li class="vd-nav-item">
          <a href="/client/attendance" class="vd-nav-link ${context.activePath === "/client/attendance" ? "active" : ""}">
            <span class="vd-nav-icon">⏱️</span>
            <span class="vd-nav-label">Live Attendance</span>
          </a>
        </li>
        <li class="vd-nav-item">
          <a href="/client/overtime" class="vd-nav-link ${context.activePath === "/client/overtime" ? "active" : ""}">
            <span class="vd-nav-icon">⏳</span>
            <span class="vd-nav-label">Overtime Approvals</span>
          </a>
        </li>
        <li class="vd-nav-item">
          <a href="/client/vacancies" class="vd-nav-link ${context.activePath === "/client/vacancies" ? "active" : ""}">
            <span class="vd-nav-icon">📋</span>
            <span class="vd-nav-label">Vacancy Requests</span>
          </a>
        </li>
        <li class="vd-nav-item">
          <a href="/client/sites" class="vd-nav-link ${context.activePath === "/client/sites" ? "active" : ""} is-soon">
            <span class="vd-nav-icon">📍</span>
            <span class="vd-nav-label">Sites & Locations</span>
            <span class="vd-nav-soon">Phase 4</span>
          </a>
        </li>
        <li class="vd-nav-item">
          <a href="/client/workers" class="vd-nav-link ${context.activePath === "/client/workers" ? "active" : ""} is-soon">
            <span class="vd-nav-icon">👥</span>
            <span class="vd-nav-label">Deployed Workers</span>
            <span class="vd-nav-soon">Phase 4</span>
          </a>
        </li>
        <li class="vd-nav-item">
          <a href="/client/contracts" class="vd-nav-link ${context.activePath === "/client/contracts" ? "active" : ""} is-soon">
            <span class="vd-nav-icon">🧾</span>
            <span class="vd-nav-label">Contracts & Billing</span>
            <span class="vd-nav-soon">Phase 5</span>
          </a>
        </li>
      </ul>
      <div style="margin-top: auto; padding: 16px; border-top: 1px solid var(--border-default); font-size: 11px; color: var(--text-secondary);">
        <div><strong>Tenant ID:</strong></div>
        <div class="vd-mono" style="word-break: break-all; margin-top: 2px;">${context.user?.clientCompanyId || "—"}</div>
      </div>
    </aside>

    <!-- Main Content Area -->
    <main class="vd-app-content" role="main">
      ${renderBreadcrumbs(breadcrumbs.map((b, i) => (i === breadcrumbs.length - 1 ? { label: b } : { label: b, href: "/client" })))}
      ${contentHtml}
    </main>
  </div>
</div>
`;
}

/**
 * Day 10: Render initial real-data Client Dashboard view.
 * Displays 4 live database cards:
 * 1. Contract Status
 * 2. Billing Terms
 * 3. Active Physical Sites
 * 4. Currently Deployed Workers
 * Strictly adheres to the Zero Fake Data guarantee with honest empty states.
 */
export function renderClientDashboardView(
  _context: WebAppContext,
  options: ClientDashboardViewOptions,
): string {
  if (options.isLoading) {
    return `
      <div style="padding: 32px; text-align: center; color: var(--text-secondary);">
        <div style="font-size: 24px; margin-bottom: 8px;">⏳</div>
        <div>Loading corporate dashboard and workforce metrics from Cloudflare edge...</div>
      </div>
    `;
  }

  if (options.errorMessage) {
    return renderAlert({
      variant: "danger",
      title: "Unable to Load Client Dashboard",
      message: options.errorMessage,
    });
  }

  const data = options.data;
  if (!data || !data.company) {
    return renderAlert({
      variant: "warning",
      title: "No Corporate Profile Data",
      message: "No corporate profile details found for your authenticated account.",
    });
  }

  const { company, metrics } = data;

  const headerHtml = renderPageHeader(
    `${company.companyName}`,
    `${company.tradeName ? `${company.tradeName} &bull; ` : ""}Corporate Client Self-Service Portal & Real-Time Workforce Dashboard`,
    `<button class="vd-btn vd-btn-secondary" onclick="window.print()">Print Summary</button>`,
  );

  // 4 Real-Data Stat Cards
  const kpisHtml = `
    <div class="vd-stat-grid" style="display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 16px; margin-bottom: 24px;">
      
      <!-- Card 1: Contract Status -->
      ${renderStatCard({
        title: "Contract Status",
        value: company.contractStatus || "ACTIVE",
        subtitle: `Ref: ${company.contractReference || "Standard Staffing Agreement"}`,
        icon: "📋",
      })}

      <!-- Card 2: Billing Terms -->
      ${renderStatCard({
        title: "Agreed Billing Rate",
        value: `${formatPaiseToRupees(metrics.billingRatePaise)} / ${metrics.billingUnit}`,
        subtitle: `Payment Terms: ${metrics.paymentTermsDays} Days Net`,
        icon: "💳",
      })}

      <!-- Card 3: Active Physical Sites -->
      ${renderStatCard({
        title: "Active Physical Sites",
        value: metrics.activeSiteCount,
        subtitle: metrics.activeSiteCount > 0 ? "Registered operational facilities" : "Pending site onboarding (Phase 4)",
        icon: "📍",
      })}

      <!-- Card 4: Currently Deployed Workers -->
      ${renderStatCard({
        title: "Deployed Workforce",
        value: metrics.deployedWorkerCount,
        subtitle: metrics.deployedWorkerCount > 0 ? "Active field staff currently on duty" : "No active deployments (Phase 4)",
        icon: "👥",
      })}

    </div>
  `;

  // Contract Terms Detail Section
  const contractSectionHtml = `
    <div style="background-color: var(--bg-surface); border: 1px solid var(--border-default); border-radius: var(--radius-md); padding: 18px; margin-bottom: 24px;">
      <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 12px; border-bottom: 1px solid var(--border-default); padding-bottom: 10px;">
        <div>
          <h3 style="margin: 0; font-size: 15px; font-weight: 700; color: var(--text-primary);">Commercial Contract & Agreement Summary</h3>
          <div style="font-size: 12px; color: var(--text-secondary); margin-top: 2px;">
            Agreement Reference: <span class="vd-mono font-bold">${company.contractReference || "—"}</span>
          </div>
        </div>
        <div>
          ${renderStatusBadge(company.contractStatus)}
        </div>
      </div>

      <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 16px; font-size: 13px;">
        <div>
          <span style="color: var(--text-secondary); font-size: 11px; text-transform: uppercase; font-weight: 600;">Contract Validity Window</span>
          <div style="font-weight: 600; margin-top: 4px;">
            ${company.contractStartDate || "—"} &rarr; ${company.contractEndDate || "Open-ended"}
          </div>
        </div>
        <div>
          <span style="color: var(--text-secondary); font-size: 11px; text-transform: uppercase; font-weight: 600;">Standard Rate Card</span>
          <div style="font-weight: 600; margin-top: 4px; color: var(--brand-primary);">
            ${formatPaiseToRupees(metrics.billingRatePaise)} per ${metrics.billingUnit}
          </div>
        </div>
        <div>
          <span style="color: var(--text-secondary); font-size: 11px; text-transform: uppercase; font-weight: 600;">Payment Terms</span>
          <div style="font-weight: 600; margin-top: 4px;">
            ${metrics.paymentTermsDays} Days Net
          </div>
        </div>
        <div>
          <span style="color: var(--text-secondary); font-size: 11px; text-transform: uppercase; font-weight: 600;">Corporate Billing Address</span>
          <div style="font-weight: 600; margin-top: 4px;">
            ${company.billingAddress || "—"}
          </div>
        </div>
      </div>

      ${
        company.contractTerms
          ? `<div style="margin-top: 14px; padding-top: 10px; border-top: 1px dashed var(--border-default); font-size: 12px; color: var(--text-secondary);">
               <strong>Terms & Special Notes:</strong> ${company.contractTerms}
             </div>`
          : ""
      }
    </div>
  `;

  // Downstream Modules — Zero Fake Data Honest States
  const downstreamSectionHtml = `
    <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 16px;">
      
      <!-- Sites Card -->
      <div style="background-color: var(--bg-surface); border: 1px solid var(--border-default); border-radius: var(--radius-md); padding: 16px;">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
          <h4 style="margin: 0; font-size: 14px; font-weight: 700;">Physical Worksites</h4>
          <span class="vd-badge vd-badge-secondary">${metrics.activeSiteCount} Active</span>
        </div>
        <p style="font-size: 12px; color: var(--text-secondary); margin: 0 0 12px 0;">
          ${
            metrics.activeSiteCount === 0
              ? "No physical worksites registered for this client yet. Facility geofencing and shift policies will be configured during Phase 4."
              : `${metrics.activeSiteCount} active operational site(s) configured.`
          }
        </p>
        <div style="font-size: 11px; color: var(--text-muted); font-style: italic;">
          Scheduled: Phase 4 / Days 15–16
        </div>
      </div>

      <!-- Deployments Card -->
      <div style="background-color: var(--bg-surface); border: 1px solid var(--border-default); border-radius: var(--radius-md); padding: 16px;">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
          <h4 style="margin: 0; font-size: 14px; font-weight: 700;">Workforce Deployments</h4>
          <span class="vd-badge vd-badge-secondary">${metrics.deployedWorkerCount} Deployed</span>
        </div>
        <p style="font-size: 12px; color: var(--text-secondary); margin: 0 0 12px 0;">
          ${
            metrics.deployedWorkerCount === 0
              ? "No field workers currently deployed under active assignments. Workforce rosters and shift matching will activate in Phase 4."
              : `${metrics.deployedWorkerCount} verified worker(s) currently deployed.`
          }
        </p>
        <div style="font-size: 11px; color: var(--text-muted); font-style: italic;">
          Scheduled: Phase 4 / Days 15–22
        </div>
      </div>

      <!-- Billing Card -->
      <div style="background-color: var(--bg-surface); border: 1px solid var(--border-default); border-radius: var(--radius-md); padding: 16px;">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
          <h4 style="margin: 0; font-size: 14px; font-weight: 700;">Corporate Invoicing</h4>
          <span class="vd-badge vd-badge-secondary">Upcoming</span>
        </div>
        <p style="font-size: 12px; color: var(--text-secondary); margin: 0 0 12px 0;">
          Automated GST invoicing, attendance timesheets, and downloadable compliance challans will be generated at billing cycle close.
        </p>
        <div style="font-size: 11px; color: var(--text-muted); font-style: italic;">
          Scheduled: Phase 5 / Days 35–37
        </div>
      </div>

    </div>
  `;

  // Day 26 & 27: Operational Attendance & Overtime Snapshots
  const operationalSnapshotHtml = `
    <div style="margin-top: 24px; display: grid; grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); gap: 16px;">
      <!-- Daily Attendance Snapshot -->
      <div style="background-color: var(--bg-surface); border: 1px solid var(--border-default); border-radius: var(--radius-md); padding: 18px;">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 14px; border-bottom: 1px solid var(--border-default); padding-bottom: 10px;">
          <div>
            <h4 style="margin: 0; font-size: 15px; font-weight: 700;">⏱️ Today's Attendance Snapshot</h4>
            <div style="font-size: 12px; color: var(--text-secondary); margin-top: 2px;">Real-time presence across your physical sites</div>
          </div>
          <a href="/client/attendance" class="vd-btn vd-btn-secondary" style="font-size: 12px; padding: 4px 10px;">View Register &rarr;</a>
        </div>
        <div style="display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 12px; text-align: center;">
          <div style="background: #f0fdf4; border: 1px solid #bbf7d0; border-radius: 6px; padding: 12px 8px;">
            <div style="font-size: 11px; font-weight: 700; color: #166534; text-transform: uppercase;">Present</div>
            <div style="font-size: 22px; font-weight: 800; color: #15803d; margin-top: 4px;">${metrics.todayPresentCount ?? 0}</div>
          </div>
          <div style="background: #fef2f2; border: 1px solid #fecaca; border-radius: 6px; padding: 12px 8px;">
            <div style="font-size: 11px; font-weight: 700; color: #991b1b; text-transform: uppercase;">Absent</div>
            <div style="font-size: 22px; font-weight: 800; color: #b91c1c; margin-top: 4px;">${metrics.todayAbsentCount ?? 0}</div>
          </div>
          <div style="background: #fffbeb; border: 1px solid #fde68a; border-radius: 6px; padding: 12px 8px;">
            <div style="font-size: 11px; font-weight: 700; color: #92400e; text-transform: uppercase;">Late</div>
            <div style="font-size: 22px; font-weight: 800; color: #d97706; margin-top: 4px;">${metrics.todayLateCount ?? 0}</div>
          </div>
        </div>
      </div>

      <!-- Overtime Queue Snapshot -->
      <div style="background-color: var(--bg-surface); border: 1px solid var(--border-default); border-radius: var(--radius-md); padding: 18px;">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 14px; border-bottom: 1px solid var(--border-default); padding-bottom: 10px;">
          <div>
            <h4 style="margin: 0; font-size: 15px; font-weight: 700;">⏳ Overtime Verification</h4>
            <div style="font-size: 12px; color: var(--text-secondary); margin-top: 2px;">Pre-payroll supervisor verification queue</div>
          </div>
          <a href="/client/overtime" class="vd-btn vd-btn-secondary" style="font-size: 12px; padding: 4px 10px;">Review Queue &rarr;</a>
        </div>
        <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 12px;">
          <div style="background: #eff6ff; border: 1px solid #bfdbfe; border-radius: 6px; padding: 12px;">
            <div style="font-size: 11px; font-weight: 700; color: #1e40af; text-transform: uppercase;">Pending Approval</div>
            <div style="font-size: 18px; font-weight: 800; color: #2563eb; margin-top: 4px;">${metrics.overtimeSummary?.pendingClaimsCount ?? 0} Claims</div>
            <div style="font-size: 12px; color: #3b82f6; margin-top: 2px;">${metrics.overtimeSummary?.pendingHours ?? 0} hrs total</div>
          </div>
          <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px; padding: 12px;">
            <div style="font-size: 11px; font-weight: 700; color: #475569; text-transform: uppercase;">Approved OT</div>
            <div style="font-size: 18px; font-weight: 800; color: #0f172a; margin-top: 4px;">${metrics.overtimeSummary?.approvedClaimsCount ?? 0} Claims</div>
            <div style="font-size: 12px; color: #64748b; margin-top: 2px;">${formatPaiseToRupees(metrics.overtimeSummary?.approvedPayPaise ?? 0)}</div>
          </div>
        </div>
      </div>
    </div>
  `;

  const pageContainer = renderPageContainer(
    headerHtml + kpisHtml + contractSectionHtml + downstreamSectionHtml + operationalSnapshotHtml,
  );

  return pageContainer;
}

export interface ClientAttendanceViewOptions {
  attendanceRecords: AttendanceRecord[];
  total: number;
  page: number;
  limit: number;
  todayMetrics?: {
    totalDeployed?: number;
    presentCount?: number;
    absentCount?: number;
    lateCount?: number;
    onLeaveCount?: number;
  };
  siteFilter?: string;
  shiftFilter?: string;
  statusFilter?: string;
  dateFilter?: string;
  sitesList?: { id: string; name: string; siteCode: string }[];
  shiftsList?: { id: string; name: string; shiftCode: string }[];
  isLoading?: boolean;
  errorMessage?: string | null;
}

/**
 * Day 26: Render Client Portal Live Attendance Register View.
 * Displays live, server-scoped attendance list of the client's own deployed workforce.
 */
export function renderClientAttendanceView(
  context: WebAppContext,
  options: ClientAttendanceViewOptions,
): string {
  if (options.isLoading) {
    return renderPageContainer(`
      <div style="padding: 40px; text-align: center; color: var(--text-secondary);">
        <div style="font-size: 28px; margin-bottom: 8px;">⏳</div>
        <div>Loading deployed workforce attendance register from Cloudflare edge...</div>
      </div>
    `);
  }

  if (options.errorMessage) {
    return renderPageContainer(
      renderAlert({
        variant: "danger",
        title: "Unable to Load Attendance Register",
        message: options.errorMessage,
      }),
    );
  }

  const companyName = context.clientTenantName || "Corporate Client";
  const headerHtml = renderPageHeader(
    "Deployed Workforce Attendance",
    `Real-time verified punch register for ${companyName} field personnel across registered worksites.`,
    `<button class="vd-btn vd-btn-secondary" onclick="window.location.reload()">Refresh Data</button>`,
  );

  const metrics = options.todayMetrics || {
    totalDeployed: options.total || 0,
    presentCount: options.attendanceRecords.filter((r) => r.status === "PRESENT").length,
    absentCount: options.attendanceRecords.filter((r) => r.status === "ABSENT").length,
    lateCount: options.attendanceRecords.filter((r) => r.isLate).length,
    onLeaveCount: options.attendanceRecords.filter((r) => r.status === "ON_LEAVE").length,
  };

  const kpisHtml = `
    <div class="vd-stat-grid" style="display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 14px; margin-bottom: 24px;">
      ${renderStatCard({
        title: "Total Scheduled Today",
        value: metrics.totalDeployed ?? options.total,
        subtitle: "Active site deployments",
        icon: "👥",
      })}
      ${renderStatCard({
        title: "Present On Site",
        value: metrics.presentCount ?? 0,
        subtitle: "Verified punch-ins",
        icon: "✅",
      })}
      ${renderStatCard({
        title: "Absent",
        value: metrics.absentCount ?? 0,
        subtitle: "No punch recorded",
        icon: "❌",
      })}
      ${renderStatCard({
        title: "Late Arrivals",
        value: metrics.lateCount ?? 0,
        subtitle: "Past shift grace limit",
        icon: "⚠️",
      })}
    </div>
  `;

  // Filter toolbar
  const sitesOptions = (options.sitesList || [])
    .map((s) => `<option value="${s.id}" ${options.siteFilter === s.id ? "selected" : ""}>${s.name} (${s.siteCode})</option>`)
    .join("");

  const shiftsOptions = (options.shiftsList || [])
    .map((sh) => `<option value="${sh.id}" ${options.shiftFilter === sh.id ? "selected" : ""}>${sh.name}</option>`)
    .join("");

  const filterToolbarHtml = `
    <div style="background: var(--bg-surface); border: 1px solid var(--border-default); border-radius: var(--radius-md); padding: 14px 18px; margin-bottom: 20px;">
      <form method="GET" action="/client/attendance" style="display: flex; flex-wrap: wrap; gap: 12px; align-items: flex-end;">
        <div style="flex: 1; min-width: 160px;">
          <label style="display: block; font-size: 11px; font-weight: 700; text-transform: uppercase; color: var(--text-secondary); margin-bottom: 4px;">Worksite</label>
          <select name="siteId" class="vd-form-input" style="width: 100%; padding: 6px 10px; font-size: 13px;">
            <option value="">All Worksites</option>
            ${sitesOptions}
          </select>
        </div>
        <div style="flex: 1; min-width: 160px;">
          <label style="display: block; font-size: 11px; font-weight: 700; text-transform: uppercase; color: var(--text-secondary); margin-bottom: 4px;">Shift</label>
          <select name="shiftId" class="vd-form-input" style="width: 100%; padding: 6px 10px; font-size: 13px;">
            <option value="">All Shifts</option>
            ${shiftsOptions}
          </select>
        </div>
        <div style="flex: 1; min-width: 140px;">
          <label style="display: block; font-size: 11px; font-weight: 700; text-transform: uppercase; color: var(--text-secondary); margin-bottom: 4px;">Status</label>
          <select name="status" class="vd-form-input" style="width: 100%; padding: 6px 10px; font-size: 13px;">
            <option value="" ${!options.statusFilter ? "selected" : ""}>All Statuses</option>
            <option value="PRESENT" ${options.statusFilter === "PRESENT" ? "selected" : ""}>Present</option>
            <option value="ABSENT" ${options.statusFilter === "ABSENT" ? "selected" : ""}>Absent</option>
            <option value="LATE" ${options.statusFilter === "LATE" ? "selected" : ""}>Late</option>
            <option value="ON_LEAVE" ${options.statusFilter === "ON_LEAVE" ? "selected" : ""}>On Leave</option>
          </select>
        </div>
        <div style="flex: 1; min-width: 140px;">
          <label style="display: block; font-size: 11px; font-weight: 700; text-transform: uppercase; color: var(--text-secondary); margin-bottom: 4px;">Date</label>
          <input type="date" name="date" value="${options.dateFilter || new Date().toISOString().split("T")[0]}" class="vd-form-input" style="width: 100%; padding: 6px 10px; font-size: 13px;" />
        </div>
        <div>
          <button type="submit" class="vd-btn vd-btn-primary" style="padding: 7px 16px; font-size: 13px;">Apply Filters</button>
          <a href="/client/attendance" class="vd-btn vd-btn-secondary" style="padding: 7px 12px; font-size: 13px; margin-left: 6px;">Reset</a>
        </div>
      </form>
    </div>
  `;

  // Attendance Records Table
  let tableContent = "";
  if (!options.attendanceRecords || options.attendanceRecords.length === 0) {
    tableContent = `
      <div style="padding: 48px 24px; text-align: center; background: var(--bg-surface); border: 1px solid var(--border-default); border-radius: var(--radius-md);">
        <div style="font-size: 32px; margin-bottom: 8px;">📋</div>
        <h4 style="margin: 0 0 6px 0; font-size: 15px; font-weight: 700; color: var(--text-primary);">No Attendance Records Found</h4>
        <p style="margin: 0; font-size: 13px; color: var(--text-secondary); max-width: 440px; margin: 0 auto;">
          No punch records matched your selected criteria for this date. Check that workers have active deployments and have clocked in.
        </p>
      </div>
    `;
  } else {
    const rowsHtml = options.attendanceRecords
      .map((r) => {
        const inTime = r.firstInTime ? new Date(r.firstInTime).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "—";
        const outTime = r.lastOutTime ? new Date(r.lastOutTime).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "—";
        const lateBadge = r.isLate ? `<span class="vd-badge vd-badge-danger" style="font-size: 10px; padding: 2px 6px; margin-left: 4px;">LATE ${r.lateMinutes ? `+${r.lateMinutes}m` : ""}</span>` : "";
        const workHours = r.totalWorkMinutes ? `${(r.totalWorkMinutes / 60).toFixed(1)} hrs` : "—";

        return `
          <tr style="border-bottom: 1px solid var(--border-default);">
            <td style="padding: 12px 16px;">
              <div style="font-weight: 700; color: var(--text-primary);">${r.employeeName || "Worker"}</div>
              <div style="font-size: 11px; font-family: monospace; color: var(--text-secondary);">${r.employeeCode || r.employeeId}</div>
            </td>
            <td style="padding: 12px 16px;">
              <div style="font-size: 13px; font-weight: 600;">${r.siteName || "Site"}</div>
            </td>
            <td style="padding: 12px 16px;">
              <div style="font-size: 13px;">${r.shiftName || "Shift"}</div>
            </td>
            <td style="padding: 12px 16px; font-family: monospace; font-size: 12px;">
              ${r.attendanceDate}
            </td>
            <td style="padding: 12px 16px;">
              <div style="display: flex; align-items: center; gap: 6px;">
                <span style="font-weight: 600; font-family: monospace;">${inTime}</span>
                ${lateBadge}
              </div>
            </td>
            <td style="padding: 12px 16px;">
              <div style="display: flex; align-items: center; gap: 6px;">
                <span style="font-weight: 600; font-family: monospace;">${outTime}</span>
              </div>
            </td>
            <td style="padding: 12px 16px; font-weight: 600;">
              ${workHours}
            </td>
            <td style="padding: 12px 16px;">
              ${renderStatusBadge(r.status)}
            </td>
          </tr>
        `;
      })
      .join("");

    tableContent = `
      <div style="background: var(--bg-surface); border: 1px solid var(--border-default); border-radius: var(--radius-md); overflow-x: auto;">
        <table style="width: 100%; border-collapse: collapse; text-align: left; font-size: 13px;">
          <thead>
            <tr style="background: #f8fafc; border-bottom: 2px solid var(--border-default); font-size: 11px; text-transform: uppercase; color: var(--text-secondary); font-weight: 700;">
              <th style="padding: 12px 16px;">Worker</th>
              <th style="padding: 12px 16px;">Worksite</th>
              <th style="padding: 12px 16px;">Shift</th>
              <th style="padding: 12px 16px;">Date</th>
              <th style="padding: 12px 16px;">Punch In</th>
              <th style="padding: 12px 16px;">Punch Out</th>
              <th style="padding: 12px 16px;">Worked</th>
              <th style="padding: 12px 16px;">Status</th>
            </tr>
          </thead>
          <tbody>
            ${rowsHtml}
          </tbody>
        </table>
        <div style="padding: 12px 16px; border-top: 1px solid var(--border-default); display: flex; justify-content: space-between; align-items: center; font-size: 12px; color: var(--text-secondary);">
          <div>Showing <strong>${options.attendanceRecords.length}</strong> of <strong>${options.total}</strong> record(s)</div>
          <div>Page ${options.page} of ${Math.ceil(options.total / options.limit) || 1}</div>
        </div>
      </div>
    `;
  }

  return renderPageContainer(
    headerHtml + kpisHtml + filterToolbarHtml + tableContent,
  );
}
