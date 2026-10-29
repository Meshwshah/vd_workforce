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

    <div style="margin-top: 20px; padding: 14px; background: #f8fafc; border: 1px dashed #cbd5e1; border-radius: 8px;">
      <div style="font-size: 11px; font-weight: 700; text-transform: uppercase; color: #475569; margin-bottom: 8px; display: flex; align-items: center; justify-content: space-between;">
        <span>⚡ Quick 1-Click Demo Login</span>
        <span style="font-size: 10px; color: #0284c7; background: #e0f2fe; padding: 2px 6px; border-radius: 4px;">Verified Staging</span>
      </div>
      <div style="display: flex; flex-direction: column; gap: 6px;">
        <button type="button" class="vd-btn vd-btn-outline" style="text-align: left; justify-content: flex-start; padding: 7px 10px; font-size: 12px; background: #ffffff;" onclick="window.demoLogin && window.demoLogin('OPS')">
          <span>🏢</span> <span style="font-weight: 600; margin-left: 6px;">Operations Admin</span> <span style="font-size: 10px; color: #64748b; margin-left: auto;">(ops.admin@vdworkforce.com)</span>
        </button>
        <button type="button" class="vd-btn vd-btn-outline" style="text-align: left; justify-content: flex-start; padding: 7px 10px; font-size: 12px; background: #ffffff;" onclick="window.demoLogin && window.demoLogin('CLIENT')">
          <span>🤝</span> <span style="font-weight: 600; margin-left: 6px;">Corporate Client</span> <span style="font-size: 10px; color: #64748b; margin-left: auto;">(hr@tataprecision.com)</span>
        </button>
        <button type="button" class="vd-btn vd-btn-outline" style="text-align: left; justify-content: flex-start; padding: 7px 10px; font-size: 12px; background: #ffffff;" onclick="window.demoLogin && window.demoLogin('INSTITUTE')">
          <span>🏫</span> <span style="font-weight: 600; margin-left: 6px;">Partner Institute</span> <span style="font-size: 10px; color: #64748b; margin-left: auto;">(placement@gp-pune.ac.in)</span>
        </button>
      </div>
    </div>

    <div class="vd-login-footer">
      <p>Protected by Cloudflare Edge Security & Fail-Closed RBAC</p>
    </div>
  </div>
</div>
`;
}
