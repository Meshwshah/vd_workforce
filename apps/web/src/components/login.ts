/**
 * Corporate Login View
 */
export function renderLoginView(errorMessage?: string | null): string {
  return `
<div class="vd-login-wrapper">
  <div class="vd-login-card">
    <div class="vd-login-brand">
      <div class="vd-login-logo">VD</div>
      <h1 class="vd-login-title">VD WORKFORCE</h1>
      <p class="vd-login-subtitle">Enterprise Workforce ERP & Client Portal</p>
    </div>

    ${
      errorMessage
        ? `<div class="vd-alert vd-alert-error" role="alert">${errorMessage}</div>`
        : ""
    }

    <form class="vd-login-form" id="vd-login-form" method="POST" action="/api/v1/auth/login">
      <div class="vd-form-group">
        <label for="email" class="vd-label">Corporate Email Address</label>
        <input 
          type="email" 
          id="email" 
          name="email" 
          class="vd-input" 
          placeholder="admin@vdworkforce.com" 
          required 
          autocomplete="username"
        />
      </div>

      <div class="vd-form-group">
        <label for="password" class="vd-label">Password</label>
        <input 
          type="password" 
          id="password" 
          name="password" 
          class="vd-input" 
          placeholder="••••••••" 
          required 
          autocomplete="current-password"
        />
      </div>

      <button type="submit" class="vd-btn vd-btn-primary vd-btn-block" id="login-submit-btn">
        Sign In to Portal
      </button>
    </form>

    <div class="vd-login-footer">
      <p>Protected by Cloudflare Edge Security & Fail-Closed RBAC</p>
    </div>
  </div>
</div>
`;
}
