import { SystemRole } from "@vd/shared";
import { WebAppContext } from "../types";
import { getNavigationForRole, PORTAL_METADATA } from "../navigation";

/**
 * Render Header component with branding, portal indicator, user context, and logout.
 */
export function renderAppHeader(context: WebAppContext): string {
  const role = context.role;
  const portalMeta = role ? PORTAL_METADATA[role] : null;
  const userIdentifier = context.user?.email || context.user?.phone || "User";

  let tenantBadge = "";
  if (role === SystemRole.CLIENT && context.user?.clientCompanyId) {
    tenantBadge = `
      <div class="vd-header-tenant" title="Verified Tenant ID: ${context.user.clientCompanyId}">
        <span class="vd-badge vd-badge-tenant">🏢 Client: ${context.clientTenantName || context.user.clientCompanyId.substring(0, 8) + "..."}</span>
      </div>
    `;
  } else if (role === SystemRole.INSTITUTE && context.user?.instituteId) {
    tenantBadge = `
      <div class="vd-header-tenant" title="Verified Institute ID: ${context.user.instituteId}">
        <span class="vd-badge vd-badge-tenant">🏫 Institute: ${context.user.instituteId.substring(0, 8)}...</span>
      </div>
    `;
  }

  return `
<header class="vd-app-header" role="banner">
  <div class="vd-header-left">
    <button class="vd-sidebar-toggle" aria-label="Toggle navigation" onclick="document.body.classList.toggle('vd-sidebar-collapsed')">
      ☰
    </button>
    <a href="/" class="vd-header-logo">
      <span class="vd-logo-mark">VD</span>
      <span class="vd-logo-text">WORKFORCE</span>
    </a>
    <span class="vd-env-tag">DEV / EDGE</span>
    ${
      portalMeta
        ? `<div class="vd-portal-badge" style="border-left: 3px solid ${portalMeta.themeColor};">
             <span class="vd-portal-title">${portalMeta.title}</span>
           </div>`
        : ""
    }
  </div>

  <div class="vd-header-right">
    <div class="vd-role-switcher" style="display: flex; gap: 4px; align-items: center; margin-right: 8px;">
      <span style="font-size: 11px; color: var(--text-secondary); margin-right: 2px;">Switch:</span>
      <button type="button" class="vd-btn vd-btn-sm ${role === 'OPS' ? 'vd-btn-primary' : 'vd-btn-outline'}" style="padding: 3px 8px; font-size: 11px;" onclick="window.switchRole && window.switchRole('OPS')" title="Switch to Operations Control Panel">🏢 Ops</button>
      <button type="button" class="vd-btn vd-btn-sm ${role === 'CLIENT' ? 'vd-btn-primary' : 'vd-btn-outline'}" style="padding: 3px 8px; font-size: 11px;" onclick="window.switchRole && window.switchRole('CLIENT')" title="Switch to Corporate Client Portal">🤝 Client</button>
      <button type="button" class="vd-btn vd-btn-sm ${role === 'INSTITUTE' ? 'vd-btn-primary' : 'vd-btn-outline'}" style="padding: 3px 8px; font-size: 11px;" onclick="window.switchRole && window.switchRole('INSTITUTE')" title="Switch to Institute Placement Portal">🏫 Institute</button>
    </div>
    ${tenantBadge}
    <div class="vd-user-profile">
      <div class="vd-avatar">${userIdentifier.charAt(0).toUpperCase()}</div>
      <div class="vd-user-info">
        <span class="vd-user-id">${userIdentifier}</span>
        <span class="vd-user-role">${role || "GUEST"}</span>
      </div>
    </div>
    <button class="vd-logout-btn" onclick="window.vdAuth && window.vdAuth.logout()" title="Sign Out">
      Sign Out
    </button>
  </div>
</header>
`;
}

/**
 * Render Sidebar component with role-specific navigation.
 */
export function renderSidebar(context: WebAppContext): string {
  const navItems = getNavigationForRole(context.role);
  const activePath = context.activePath;

  const itemsHtml = navItems
    .map((item) => {
      const isActive =
        activePath === item.path ||
        (item.path !== "/" &&
          item.path !== "/ops" &&
          item.path !== "/client" &&
          item.path !== "/institute" &&
          activePath.startsWith(item.path));

      const comingSoonBadge = item.isComingSoon
        ? `<span class="vd-nav-soon" title="Scheduled for ${item.scheduledPhase || "later phase"}">Coming Soon</span>`
        : "";

      return `
      <li class="vd-nav-item">
        <a href="${item.path}" class="vd-nav-link ${isActive ? "active" : ""} ${item.isComingSoon ? "is-soon" : ""}">
          <span class="vd-nav-icon">▪</span>
          <span class="vd-nav-label">${item.label}</span>
          ${comingSoonBadge}
        </a>
      </li>
    `;
    })
    .join("\n");

  return `
<aside class="vd-app-sidebar" role="navigation">
  <div class="vd-sidebar-section-title">Navigation Menu</div>
  <ul class="vd-nav-list">
    ${itemsHtml}
  </ul>
</aside>
`;
}

/**
 * Render Main Content wrapper with breadcrumbs and title area.
 */
export function renderMainContent(
  title: string,
  breadcrumbs: string[],
  contentHtml: string,
): string {
  const crumbsHtml = breadcrumbs
    .map((c, i) =>
      i === breadcrumbs.length - 1
        ? `<span class="vd-crumb active">${c}</span>`
        : `<span class="vd-crumb">${c}</span> <span class="vd-crumb-sep">/</span> `,
    )
    .join("");

  return `
<main class="vd-app-main" role="main">
  <div class="vd-page-header">
    <div class="vd-breadcrumbs">${crumbsHtml}</div>
    <h1 class="vd-page-title">${title}</h1>
  </div>
  <div class="vd-page-body">
    ${contentHtml}
  </div>
</main>
`;
}

/**
 * Complete Web Application Shell
 */
export function renderAppShell(
  context: WebAppContext,
  pageTitle: string,
  breadcrumbs: string[],
  pageContentHtml: string,
): string {
  const headerHtml = renderAppHeader(context);
  const sidebarHtml = renderSidebar(context);
  const mainHtml = renderMainContent(pageTitle, breadcrumbs, pageContentHtml);

  return `
<div class="vd-app-shell role-${(context.role || "unknown").toLowerCase()}">
  ${headerHtml}
  <div class="vd-shell-body">
    ${sidebarHtml}
    ${mainHtml}
  </div>
</div>
`;
}
