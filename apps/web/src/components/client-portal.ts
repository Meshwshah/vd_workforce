import {
  ClientCompanyRecord,
  ClientDashboardResponse,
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

  const pageContainer = renderPageContainer(
    headerHtml + kpisHtml + contractSectionHtml + downstreamSectionHtml,
  );

  return pageContainer;
}
