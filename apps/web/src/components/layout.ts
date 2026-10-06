/**
 * VD Workforce - Reusable Layout & Navigation Components
 * Day 8 Implementation: Responsive corporate layout, accessible landmarks, and mobile nav
 */

import { WebAppContext } from "../types";
import { getNavigationForRole, PORTAL_METADATA } from "../navigation";

export interface BreadcrumbItem {
  label: string;
  href?: string;
}

/**
 * Render Accessible Breadcrumb Navigation
 */
export function renderBreadcrumbs(crumbs: BreadcrumbItem[]): string {
  if (!crumbs || crumbs.length === 0) return "";

  const itemsHtml = crumbs
    .map((crumb, index) => {
      const isLast = index === crumbs.length - 1;
      if (isLast) {
        return `
        <li class="vd-crumb-item">
          <span class="vd-crumb-active" aria-current="page">${crumb.label}</span>
        </li>`;
      }
      return `
      <li class="vd-crumb-item">
        ${
          crumb.href
            ? `<a href="${crumb.href}" class="vd-crumb-link">${crumb.label}</a>`
            : `<span class="vd-crumb-text">${crumb.label}</span>`
        }
        <span class="vd-crumb-sep" aria-hidden="true">/</span>
      </li>`;
    })
    .join("");

  return `
<nav class="vd-breadcrumbs-nav" aria-label="Breadcrumb">
  <ol class="vd-breadcrumbs">
    ${itemsHtml}
  </ol>
</nav>
`;
}

/**
 * Render Standard Page Header with Title, Subtitle, and Optional Action Bar
 */
export function renderPageHeader(
  title: string,
  subtitle?: string,
  actionsHtml?: string,
): string {
  return `
<header class="vd-page-header">
  <div class="vd-page-header-row">
    <div class="vd-page-header-text">
      <h1 class="vd-page-title">${title}</h1>
      ${subtitle ? `<p class="vd-page-subtitle">${subtitle}</p>` : ""}
    </div>
    ${actionsHtml ? `<div class="vd-page-actions">${actionsHtml}</div>` : ""}
  </div>
</header>
`;
}

/**
 * Render Page Container wrapper with max-width and responsive padding
 */
export function renderPageContainer(
  childrenHtml: string,
  maxWidth = "1280px",
): string {
  return `
<div class="vd-page-container" style="max-width: ${maxWidth};">
  ${childrenHtml}
</div>
`;
}

/**
 * Render Content Section / Card Container with Title and Actions
 */
export function renderContentSection(
  title: string,
  contentHtml: string,
  description?: string,
  actionHtml?: string,
): string {
  return `
<section class="vd-content-section" aria-labelledby="section-title-${title.toLowerCase().replace(/\s+/g, "-")}">
  <div class="vd-section-header">
    <div>
      <h2 id="section-title-${title.toLowerCase().replace(/\s+/g, "-")}" class="vd-section-title">${title}</h2>
      ${description ? `<p class="vd-section-desc">${description}</p>` : ""}
    </div>
    ${actionHtml ? `<div class="vd-section-actions">${actionHtml}</div>` : ""}
  </div>
  <div class="vd-section-body">
    ${contentHtml}
  </div>
</section>
`;
}

/**
 * Render Mobile Navigation Drawer
 */
export function renderMobileNav(context: WebAppContext): string {
  const navItems = getNavigationForRole(context.role);
  const portalMeta = context.role ? PORTAL_METADATA[context.role] : null;

  const linksHtml = navItems
    .map((item) => {
      const isActive = context.activePath === item.path;
      return `
      <li class="vd-mobile-nav-item">
        <a href="${item.path}" class="vd-mobile-nav-link ${isActive ? "active" : ""}">
          <span class="vd-mobile-nav-label">${item.label}</span>
          ${item.isComingSoon ? `<span class="vd-badge vd-badge-neutral">Soon</span>` : ""}
        </a>
      </li>`;
    })
    .join("\n");

  return `
<div id="vd-mobile-drawer" class="vd-mobile-drawer" role="dialog" aria-modal="true" aria-label="Mobile Navigation" style="display: none;">
  <div class="vd-mobile-drawer-header">
    <div class="vd-mobile-brand">
      <span class="vd-logo-mark">VD</span>
      <span class="vd-logo-text">${portalMeta ? portalMeta.title : "WORKFORCE"}</span>
    </div>
    <button class="vd-mobile-close-btn" aria-label="Close menu" onclick="document.getElementById('vd-mobile-drawer').style.display='none'">✕</button>
  </div>
  <ul class="vd-mobile-nav-list">
    ${linksHtml}
  </ul>
</div>
`;
}
