import { SafeUser } from "@vd/shared";

/**
 * Reusable Loading State
 */
export function renderLoadingState(): string {
  return `
<div class="vd-loading-container" role="status" aria-live="polite">
  <div class="vd-spinner"></div>
  <p class="vd-loading-text">Authenticating and loading portal...</p>
</div>
`;
}

/**
 * Reusable Unauthorized State (HTTP 401)
 */
export function renderUnauthorizedState(loginUrl = "/login"): string {
  return `
<div class="vd-state-card vd-state-unauthorized">
  <div class="vd-state-icon">🔒</div>
  <h2 class="vd-state-title">Authentication Required</h2>
  <p class="vd-state-desc">Your session has expired or you are not logged in. Please sign in to continue.</p>
  <a href="${loginUrl}" class="vd-btn vd-btn-primary">Sign In to VD Workforce</a>
</div>
`;
}

/**
 * Reusable Forbidden State (HTTP 403)
 */
export function renderForbiddenState(
  reason = "You do not have administrative permissions to view this resource.",
): string {
  return `
<div class="vd-state-card vd-state-forbidden">
  <div class="vd-state-icon">🚫</div>
  <h2 class="vd-state-title">Access Forbidden</h2>
  <p class="vd-state-desc">${reason}</p>
  <div class="vd-state-actions">
    <a href="/" class="vd-btn vd-btn-secondary">Return to Portal Home</a>
  </div>
</div>
`;
}

/**
 * Reusable Not Found State (HTTP 404)
 */
export function renderNotFoundState(requestedPath = ""): string {
  return `
<div class="vd-state-card vd-state-not-found">
  <div class="vd-state-icon">🔍</div>
  <h2 class="vd-state-title">Resource Not Found</h2>
  <p class="vd-state-desc">The requested page or resource <code>${requestedPath}</code> could not be found.</p>
  <div class="vd-state-actions">
    <a href="/" class="vd-btn vd-btn-secondary">Return to Portal Home</a>
  </div>
</div>
`;
}

/**
 * Generic Application Error State (HTTP 500)
 */
export function renderErrorState(
  errorMessage = "An unexpected error occurred",
  requestId?: string,
): string {
  return `
<div class="vd-state-card vd-state-error">
  <div class="vd-state-icon">⚠️</div>
  <h2 class="vd-state-title">System Error</h2>
  <p class="vd-state-desc">${errorMessage}</p>
  ${
    requestId
      ? `<p class="vd-state-meta">Trace Request ID: <code>${requestId}</code></p>`
      : ""
  }
  <div class="vd-state-actions">
    <button onclick="window.location.reload()" class="vd-btn vd-btn-secondary">Reload Application</button>
  </div>
</div>
`;
}

/**
 * Controlled Employee Mobile Prompt
 * Section 10: Placed field workers use the dedicated Flutter mobile app.
 */
export function renderEmployeeMobileNotice(user?: SafeUser | null): string {
  const identifier = user?.phone || user?.email || "Worker";
  return `
<div class="vd-state-card vd-state-mobile-notice">
  <div class="vd-state-icon">📱</div>
  <h2 class="vd-state-title">Welcome, ${identifier}</h2>
  <div class="vd-badge vd-badge-warning">Employee Role Detected</div>
  <p class="vd-state-desc">
    Field worker self-service features (geofenced attendance punch, shift schedules, 
    leave applications, and monthly payslips) are provided exclusively through the 
    <strong>VD Workforce Mobile Application</strong>.
  </p>
  <div class="vd-mobile-app-box">
    <div class="vd-mobile-app-item">
      <strong>Android APK:</strong> Install the VD Workforce app on your Android device to submit site punches.
    </div>
    <div class="vd-mobile-app-item">
      <strong>Login Method:</strong> Log in using your registered mobile phone number and OTP.
    </div>
  </div>
  <div class="vd-state-actions">
    <button onclick="window.vdAuth && window.vdAuth.logout()" class="vd-btn vd-btn-secondary">Sign Out</button>
  </div>
</div>
`;
}

/**
 * Coming Soon Placeholder for future roadmap days
 */
export function renderComingSoonState(
  moduleName: string,
  scheduledDay = "Upcoming Phase",
): string {
  return `
<div class="vd-card vd-coming-soon-card">
  <div class="vd-coming-soon-header">
    <div class="vd-badge vd-badge-info">Scheduled Module: ${scheduledDay}</div>
    <h3 class="vd-card-title">${moduleName}</h3>
  </div>
  <p class="vd-card-desc">
    This operational module is part of the approved 60-day development plan. 
    The underlying schema and backend services are staged and will be activated on schedule.
  </p>
  <div class="vd-coming-soon-meta">
    <span>Architecture: Cloudflare-First</span> • <span>RBAC Guard: Active</span>
  </div>
</div>
`;
}
