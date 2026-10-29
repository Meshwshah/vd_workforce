import { SystemRole } from "@vd/shared";
import { WebAppContext } from "../types";
import { getNavigationForRole, PORTAL_METADATA } from "../navigation";

/**
 * High-definition crisp SVG icons for enterprise navigation (Stitch AI / Linear inspired)
 */
export function renderNavIcon(icon: string): string {
  const s = 'width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"';
  switch (icon) {
    case "layout-dashboard":
      return `<svg ${s}><rect width="7" height="9" x="3" y="3" rx="1"/><rect width="7" height="5" x="14" y="3" rx="1"/><rect width="7" height="9" x="14" y="12" rx="1"/><rect width="7" height="5" x="3" y="16" rx="1"/></svg>`;
    case "building-2":
    case "building":
      return `<svg ${s}><path d="M6 22V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v18Z"/><path d="M6 12H4a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h2"/><path d="M18 9h2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-2"/><path d="M10 6h4"/><path d="M10 10h4"/><path d="M10 14h4"/><path d="M10 18h4"/></svg>`;
    case "user-plus":
      return `<svg ${s}><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><line x1="19" x2="19" y1="8" y2="14"/><line x1="22" x2="16" y1="11" y2="11"/></svg>`;
    case "clipboard-check":
      return `<svg ${s}><rect width="8" height="4" x="8" y="2" rx="1" ry="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="m9 14 2 2 4-4"/></svg>`;
    case "users":
      return `<svg ${s}><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>`;
    case "briefcase":
      return `<svg ${s}><rect width="20" height="14" x="2" y="7" rx="2" ry="2"/><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/></svg>`;
    case "clock":
      return `<svg ${s}><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>`;
    case "zap":
      return `<svg ${s}><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>`;
    case "calendar":
      return `<svg ${s}><rect width="18" height="18" x="3" y="4" rx="2" ry="2"/><line x1="16" x2="16" y1="2" y2="6"/><line x1="8" x2="8" y1="2" y2="6"/><line x1="3" x2="21" y1="10" y2="10"/></svg>`;
    case "inbox":
      return `<svg ${s}><polyline points="22 12 16 12 14 15 10 15 8 12 2 12"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/></svg>`;
    case "calculator":
    case "dollar-sign":
      return `<svg ${s}><rect width="16" height="20" x="4" y="2" rx="2"/><line x1="8" x2="16" y1="6" y2="6"/><line x1="16" x2="16" y1="14" y2="18"/><path d="M16 10h.01"/><path d="M12 10h.01"/><path d="M8 10h.01"/><path d="M12 14h.01"/><path d="M8 14h.01"/><path d="M12 18h.01"/><path d="M8 18h.01"/></svg>`;
    case "shield-check":
    case "shield":
      return `<svg ${s}><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10"/><path d="m9 12 2 2 4-4"/></svg>`;
    case "file-text":
    case "receipt":
      return `<svg ${s}><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" x2="8" y1="13" y2="13"/><line x1="16" x2="8" y1="17" y2="17"/><polyline points="10 9 9 9 8 9"/></svg>`;
    case "map-pin":
      return `<svg ${s}><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/></svg>`;
    case "graduation-cap":
      return `<svg ${s}><path d="M22 10v6M2 10l10-5 10 5-10 5z"/><path d="M6 12v5c3 3 9 3 12 0v-5"/></svg>`;
    case "award":
      return `<svg ${s}><circle cx="12" cy="8" r="6"/><path d="M15.477 12.89 17 22l-5-3-5 3 1.523-9.11"/></svg>`;
    case "check-circle":
      return `<svg ${s}><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>`;
    case "bell":
      return `<svg ${s}><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg>`;
    case "book-open":
      return `<svg ${s}><path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/></svg>`;
    default:
      return `<svg ${s}><circle cx="12" cy="12" r="4"/></svg>`;
  }
}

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
        <span class="vd-badge vd-badge-tenant">
          <span class="vd-tenant-dot"></span>
          <span>Tata Precision Ltd</span>
        </span>
      </div>
    `;
  } else if (role === SystemRole.INSTITUTE && context.user?.instituteId) {
    tenantBadge = `
      <div class="vd-header-tenant" title="Verified Institute ID: ${context.user.instituteId}">
        <span class="vd-badge vd-badge-tenant">
          <span class="vd-tenant-dot" style="background: #10b981;"></span>
          <span>Govt Polytechnic College</span>
        </span>
      </div>
    `;
  }

  return `
<header class="vd-app-header" role="banner">
  <div class="vd-header-left">
    <button class="vd-sidebar-toggle" aria-label="Toggle navigation" onclick="document.body.classList.toggle('vd-sidebar-collapsed')">
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="4" x2="20" y1="12" y2="12"/><line x1="4" x2="20" y1="6" y2="6"/><line x1="4" x2="20" y1="18" y2="18"/></svg>
    </button>
    <a href="/" class="vd-header-logo">
      <div class="vd-logo-badge">
        <span class="vd-logo-mark">VD</span>
      </div>
      <div class="vd-logo-brand-block">
        <span class="vd-logo-text">WORKFORCE</span>
        <span class="vd-logo-subtext">ENTERPRISE ERP</span>
      </div>
    </a>
    <div class="vd-live-edge-badge">
      <span class="vd-edge-dot"></span>
      <span>LIVE EDGE</span>
    </div>
    ${
      portalMeta
        ? `<div class="vd-portal-badge" style="border-left: 3px solid ${portalMeta.themeColor};">
             <span class="vd-portal-title">${portalMeta.title}</span>
           </div>`
        : ""
    }
  </div>

  <div class="vd-header-right">
    <!-- Segmented Role Switcher -->
    <div class="vd-segmented-role-switcher" role="radiogroup" aria-label="Portal Selection">
      <button 
        type="button" 
        class="vd-segment-pill ${role === 'OPS' ? 'is-active' : ''}" 
        onclick="window.switchRole && window.switchRole('OPS')" 
        title="Switch to Operations Control Room"
      >
        <span class="vd-pill-icon">🏢</span>
        <span class="vd-pill-label">Ops Panel</span>
      </button>
      <button 
        type="button" 
        class="vd-segment-pill ${role === 'CLIENT' ? 'is-active' : ''}" 
        onclick="window.switchRole && window.switchRole('CLIENT')" 
        title="Switch to Corporate Client Portal"
      >
        <span class="vd-pill-icon">🤝</span>
        <span class="vd-pill-label">Client Portal</span>
      </button>
      <button 
        type="button" 
        class="vd-segment-pill ${role === 'INSTITUTE' ? 'is-active' : ''}" 
        onclick="window.switchRole && window.switchRole('INSTITUTE')" 
        title="Switch to Institute Placement Portal"
      >
        <span class="vd-pill-icon">🏫</span>
        <span class="vd-pill-label">Institute</span>
      </button>
    </div>

    ${tenantBadge}

    <!-- Modern User Profile Card -->
    <div class="vd-user-profile-card">
      <div class="vd-avatar-glow">${userIdentifier.charAt(0).toUpperCase()}</div>
      <div class="vd-user-meta-block">
        <span class="vd-user-email-text" title="${userIdentifier}">${userIdentifier}</span>
        <span class="vd-user-role-badge">${role || "GUEST"}</span>
      </div>
    </div>

    <button class="vd-logout-button" onclick="window.vdAuth && window.vdAuth.logout()" title="Sign Out of Session">
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" x2="9" y1="12" y2="12"/></svg>
      <span>Sign Out</span>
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
        ? `<span class="vd-nav-badge-soon">Phase 5</span>`
        : "";

      return `
      <li class="vd-nav-item">
        <a href="${item.path}" class="vd-nav-link ${isActive ? "active" : ""} ${item.isComingSoon ? "is-soon" : ""}">
          <span class="vd-nav-svg-icon">${renderNavIcon(item.icon)}</span>
          <span class="vd-nav-label">${item.label}</span>
          ${comingSoonBadge}
        </a>
      </li>
    `;
    })
    .join("\n");

  return `
<aside class="vd-app-sidebar" role="navigation">
  <div class="vd-sidebar-nav-header">
    <span class="vd-sidebar-section-title">MAIN NAVIGATION</span>
    <span class="vd-sidebar-active-counter">${navItems.length} MODULES</span>
  </div>
  <ul class="vd-nav-list">
    ${itemsHtml}
  </ul>
  <div class="vd-sidebar-footer">
    <div class="vd-sidebar-compliance-badge">
      <span class="vd-shield-icon">🛡️</span>
      <div class="vd-compliance-info">
        <div class="vd-comp-title">Statutory Verified</div>
        <div class="vd-comp-sub">Factories Act &bull; ESIC &bull; PF</div>
      </div>
    </div>
  </div>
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
  <div class="vd-page-header-container">
    <div class="vd-breadcrumbs">${crumbsHtml}</div>
    <div class="vd-title-row">
      <h1 class="vd-page-title">${title}</h1>
    </div>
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
