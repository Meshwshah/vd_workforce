import { VacancyRequestRecord, VacancyStatus, VacancyUrgency } from "@vd/shared";

export interface VacancyInboxViewOptions {
  vacancies: VacancyRequestRecord[];
  clientCompanies?: Array<{ id: string; name: string }>;
  sites?: Array<{ id: string; name: string }>;
  statusFilter?: string;
  urgencyFilter?: string;
  searchQuery?: string;
}

export interface ClientVacanciesViewOptions {
  vacancies: VacancyRequestRecord[];
  sites?: Array<{ id: string; name: string }>;
  clientName?: string;
  statusFilter?: string;
}

function renderStatusBadge(status: VacancyStatus): string {
  switch (status) {
    case "OPEN":
      return '<span class="vd-badge vd-badge-primary" style="background: #e0f2fe; color: #0369a1; font-weight: 700;">OPEN</span>';
    case "IN_REVIEW":
      return '<span class="vd-badge vd-badge-warning" style="background: #fef3c7; color: #b45309; font-weight: 700;">IN REVIEW</span>';
    case "FULFILLING":
      return '<span class="vd-badge" style="background: #f3e8ff; color: #7e22ce; font-weight: 700;">FULFILLING</span>';
    case "FULFILLED":
      return '<span class="vd-badge vd-badge-success" style="background: #dcfce7; color: #15803d; font-weight: 700;">FULFILLED</span>';
    case "CANCELLED":
      return '<span class="vd-badge" style="background: #f1f5f9; color: #64748b; font-weight: 700;">CANCELLED</span>';
    default:
      return `<span class="vd-badge">${status}</span>`;
  }
}

function renderUrgencyBadge(urgency: VacancyUrgency): string {
  switch (urgency) {
    case "CRITICAL":
      return '<span class="vd-badge" style="background: #fee2e2; color: #b91c1c; font-weight: 800; border: 1px solid #f87171;">CRITICAL</span>';
    case "HIGH":
      return '<span class="vd-badge" style="background: #ffedd5; color: #c2410c; font-weight: 700;">HIGH</span>';
    case "NORMAL":
      return '<span class="vd-badge" style="background: #f0fdf4; color: #15803d; font-weight: 600;">NORMAL</span>';
    case "LOW":
      return '<span class="vd-badge" style="background: #f8fafc; color: #64748b; font-weight: 500;">LOW</span>';
    default:
      return `<span class="vd-badge">${urgency}</span>`;
  }
}

/**
 * Operations Vacancy Inbox View
 * Directly bridges Client Staffing Requests with Recruitment Sourcing pipeline.
 */
export function renderOpsVacancyInboxView(options: VacancyInboxViewOptions): string {
  const total = options.vacancies.length;
  const openCount = options.vacancies.filter((v) => v.status === "OPEN" || v.status === "IN_REVIEW").length;
  const fulfillingCount = options.vacancies.filter((v) => v.status === "FULFILLING").length;

  const totalRequired = options.vacancies.reduce((acc, v) => acc + v.requiredCount, 0);
  const totalFulfilled = options.vacancies.reduce((acc, v) => acc + (v.fulfilledCount || 0), 0);

  const rows = options.vacancies.length === 0
    ? `<tr><td colspan="8" style="padding: 48px; text-align: center; color: var(--text-secondary);">
        <div style="font-size: 32px; margin-bottom: 8px;">📋</div>
        <div style="font-weight: 600;">No vacancy requests match the selected filters.</div>
       </td></tr>`
    : options.vacancies.map((v) => {
        const percent = Math.min(100, Math.round(((v.fulfilledCount || 0) / (v.requiredCount || 1)) * 100));
        const matchedBadge = v.matchingCandidatesCount !== undefined
          ? `<span class="vd-badge" style="background: #eff6ff; color: #1d4ed8; font-weight: 700; border: 1px solid #bfdbfe;">
               ${v.matchingCandidatesCount} in Pool
             </span>`
          : '<span style="color: var(--text-secondary); font-size: 11px;">—</span>';

        return `
          <tr style="border-bottom: 1px solid var(--border-default);">
            <td style="padding: 12px 16px;">
              <div style="font-weight: 700; color: var(--text-primary);">${v.clientCompanyName || "Client"}</div>
              <div style="font-size: 11px; color: var(--text-secondary);">${v.siteName || "Worksite"}</div>
            </td>
            <td style="padding: 12px 16px;">
              <div style="font-weight: 700; color: var(--primary);">${v.trade}</div>
              <div style="font-size: 11px; color: var(--text-secondary);">${v.experienceYears || 0}+ yrs exp</div>
            </td>
            <td style="padding: 12px 16px;">
              ${renderUrgencyBadge(v.urgency)}
            </td>
            <td style="padding: 12px 16px;">
              <div style="display: flex; align-items: center; justify-content: space-between; font-size: 12px; margin-bottom: 4px;">
                <span style="font-weight: 700;">${v.fulfilledCount} / ${v.requiredCount}</span>
                <span style="color: var(--text-secondary);">${percent}%</span>
              </div>
              <div style="width: 100px; height: 6px; background: #e2e8f0; border-radius: 3px; overflow: hidden;">
                <div style="width: ${percent}%; height: 100%; background: ${percent === 100 ? '#10b981' : 'var(--primary)'};"></div>
              </div>
            </td>
            <td style="padding: 12px 16px; font-size: 12px; font-family: monospace;">
              ${v.requestedStartDate || "Immediate"}
            </td>
            <td style="padding: 12px 16px;">
              ${matchedBadge}
            </td>
            <td style="padding: 12px 16px;">
              ${renderStatusBadge(v.status)}
            </td>
            <td style="padding: 12px 16px; text-align: right; white-space: nowrap;">
              <a href="/ops/recruitment?trade=${encodeURIComponent(v.trade)}" class="vd-btn vd-btn-secondary" style="padding: 5px 10px; font-size: 11px; margin-right: 4px;">
                Source Pool (${v.matchingCandidatesCount ?? 0})
              </a>
              <button onclick="window.openStatusModal('${v.id}', '${v.status}', ${v.fulfilledCount}, ${v.requiredCount})" class="vd-btn vd-btn-outline" style="padding: 5px 10px; font-size: 11px;">
                Update Status
              </button>
            </td>
          </tr>
        `;
      }).join("");

  return `
    <div class="vd-page-container" style="padding: 24px;">
      <!-- Page Header -->
      <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 24px;">
        <div>
          <h1 style="font-size: 24px; font-weight: 800; margin: 0 0 6px 0; color: var(--text-primary);">Vacancy Request Inbox</h1>
          <p style="margin: 0; color: var(--text-secondary); font-size: 14px;">
            Manage and fulfill client workforce staffing demands directly linked to the candidate recruitment pipeline.
          </p>
        </div>
      </div>

      <!-- Metric Cards -->
      <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 16px; margin-bottom: 24px;">
        <div style="background: var(--bg-surface); border: 1px solid var(--border-default); border-radius: var(--radius-md); padding: 16px;">
          <div style="font-size: 11px; font-weight: 700; text-transform: uppercase; color: var(--text-secondary);">Total Requests</div>
          <div style="font-size: 26px; font-weight: 800; margin-top: 4px; color: var(--text-primary);">${total}</div>
        </div>
        <div style="background: var(--bg-surface); border: 1px solid var(--border-default); border-radius: var(--radius-md); padding: 16px;">
          <div style="font-size: 11px; font-weight: 700; text-transform: uppercase; color: #0284c7;">Open / In Review</div>
          <div style="font-size: 26px; font-weight: 800; margin-top: 4px; color: #0284c7;">${openCount}</div>
        </div>
        <div style="background: var(--bg-surface); border: 1px solid var(--border-default); border-radius: var(--radius-md); padding: 16px;">
          <div style="font-size: 11px; font-weight: 700; text-transform: uppercase; color: #7e22ce;">Fulfilling in Progress</div>
          <div style="font-size: 26px; font-weight: 800; margin-top: 4px; color: #7e22ce;">${fulfillingCount}</div>
        </div>
        <div style="background: var(--bg-surface); border: 1px solid var(--border-default); border-radius: var(--radius-md); padding: 16px;">
          <div style="font-size: 11px; font-weight: 700; text-transform: uppercase; color: #16a34a;">Fulfillment Headcount</div>
          <div style="font-size: 26px; font-weight: 800; margin-top: 4px; color: #16a34a;">${totalFulfilled} / ${totalRequired}</div>
        </div>
      </div>

      <!-- Filters -->
      <div style="background: var(--bg-surface); border: 1px solid var(--border-default); border-radius: var(--radius-md); padding: 16px; margin-bottom: 20px;">
        <form method="GET" action="/ops/vacancies" id="vd-vacancy-filter-form" style="display: flex; gap: 12px; align-items: flex-end; flex-wrap: wrap;">
          <div style="flex: 2; min-width: 200px;">
            <label style="display: block; font-size: 11px; font-weight: 700; text-transform: uppercase; color: var(--text-secondary); margin-bottom: 4px;">Search Vacancies</label>
            <input type="text" name="search" id="vd-vacancy-search" value="${options.searchQuery || ""}" placeholder="Search by trade, client, or site..." class="vd-input" style="width: 100%; padding: 7px 10px; font-size: 13px; border: 1px solid var(--border-default); border-radius: 6px;" />
          </div>
          <div style="flex: 1; min-width: 160px;">
            <label style="display: block; font-size: 11px; font-weight: 700; text-transform: uppercase; color: var(--text-secondary); margin-bottom: 4px;">Status</label>
            <select name="status" id="vd-vacancy-status-filter" class="vd-form-select" style="width: 100%; padding: 7px 10px; font-size: 13px;">
              <option value="">All Statuses</option>
              <option value="OPEN" ${options.statusFilter === "OPEN" ? "selected" : ""}>Open</option>
              <option value="IN_REVIEW" ${options.statusFilter === "IN_REVIEW" ? "selected" : ""}>In Review</option>
              <option value="FULFILLING" ${options.statusFilter === "FULFILLING" ? "selected" : ""}>Fulfilling</option>
              <option value="FULFILLED" ${options.statusFilter === "FULFILLED" ? "selected" : ""}>Fulfilled</option>
              <option value="CANCELLED" ${options.statusFilter === "CANCELLED" ? "selected" : ""}>Cancelled</option>
            </select>
          </div>
          <div style="flex: 1; min-width: 160px;">
            <label style="display: block; font-size: 11px; font-weight: 700; text-transform: uppercase; color: var(--text-secondary); margin-bottom: 4px;">Urgency</label>
            <select name="urgency" id="vd-vacancy-urgency-filter" class="vd-form-select" style="width: 100%; padding: 7px 10px; font-size: 13px;">
              <option value="">All Urgencies</option>
              <option value="CRITICAL" ${options.urgencyFilter === "CRITICAL" ? "selected" : ""}>Critical</option>
              <option value="HIGH" ${options.urgencyFilter === "HIGH" ? "selected" : ""}>High</option>
              <option value="NORMAL" ${options.urgencyFilter === "NORMAL" ? "selected" : ""}>Normal</option>
              <option value="LOW" ${options.urgencyFilter === "LOW" ? "selected" : ""}>Low</option>
            </select>
          </div>
          <div>
            <button type="submit" class="vd-btn vd-btn-primary" style="padding: 7px 16px; font-size: 13px;">Filter</button>
            <a href="/ops/vacancies" class="vd-btn vd-btn-secondary" style="padding: 7px 12px; font-size: 13px; margin-left: 6px;">Reset</a>
          </div>
        </form>
      </div>

      <!-- Vacancies Table -->
      <div style="background: var(--bg-surface); border: 1px solid var(--border-default); border-radius: var(--radius-md); overflow-x: auto;">
        <table style="width: 100%; border-collapse: collapse; text-align: left; font-size: 13px;">
          <thead>
            <tr style="background: #f8fafc; border-bottom: 2px solid var(--border-default); font-size: 11px; text-transform: uppercase; color: var(--text-secondary); font-weight: 700;">
              <th style="padding: 12px 16px;">Client & Worksite</th>
              <th style="padding: 12px 16px;">Trade Demanded</th>
              <th style="padding: 12px 16px;">Urgency</th>
              <th style="padding: 12px 16px;">Fulfillment</th>
              <th style="padding: 12px 16px;">Start Date</th>
              <th style="padding: 12px 16px;">Recruitment Match</th>
              <th style="padding: 12px 16px;">Status</th>
              <th style="padding: 12px 16px; text-align: right;">Actions</th>
            </tr>
          </thead>
          <tbody>
            ${rows}
          </tbody>
        </table>
      </div>

      <!-- Update Vacancy Status Modal -->
      <div id="vd-update-vacancy-modal" class="vd-modal-backdrop" style="display: none;">
        <div class="vd-modal" style="max-width: 500px;">
          <div class="vd-modal-header">
            <h2 class="vd-modal-title">Update Staffing Vacancy Status</h2>
            <button type="button" class="vd-modal-close-btn" onclick="document.getElementById('vd-update-vacancy-modal').style.display='none'">✕</button>
          </div>
          <form id="vd-update-vacancy-form" onsubmit="event.preventDefault(); window.vdVacancies && window.vdVacancies.submitStatusUpdate(this);">
            <div class="vd-modal-body" style="display: flex; flex-direction: column; gap: 16px;">
              <input type="hidden" id="vac-update-id" name="id" value="" />
              <div>
                <label style="display: block; font-size: 11px; font-weight: 700; text-transform: uppercase; color: var(--text-secondary); margin-bottom: 4px;">Fulfillment Status</label>
                <select id="vac-update-status" name="status" class="vd-form-select" style="width: 100%; padding: 8px 12px; font-size: 13px;">
                  <option value="OPEN">OPEN - Awaiting candidate sourcing</option>
                  <option value="IN_REVIEW">IN_REVIEW - Evaluating candidate profiles</option>
                  <option value="FULFILLING">FULFILLING - Onboarding / assigning candidates</option>
                  <option value="FULFILLED">FULFILLED - Requirement completely met</option>
                  <option value="CANCELLED">CANCELLED - Closed by client request</option>
                </select>
              </div>
              <div>
                <label style="display: block; font-size: 11px; font-weight: 700; text-transform: uppercase; color: var(--text-secondary); margin-bottom: 4px;">Fulfilled Headcount</label>
                <input type="number" id="vac-update-fulfilled" name="fulfilledCount" min="0" max="100" style="width: 100%; border: 1px solid #cbd5e1; border-radius: 6px; padding: 8px 12px; font-size: 13px;" />
              </div>
              <div style="display: flex; justify-content: flex-end; gap: 8px; margin-top: 8px;">
                <button type="button" class="vd-btn vd-btn-secondary" onclick="document.getElementById('vd-update-vacancy-modal').style.display='none'">Cancel</button>
                <button type="submit" class="vd-btn vd-btn-primary">Save Status</button>
              </div>
            </div>
          </form>
        </div>
      </div>
    </div>
  `;
}
/**
 * Client Portal Vacancy Requests View
 */
export function renderClientVacanciesView(options: ClientVacanciesViewOptions): string {
  const total = options.vacancies.length;
  const activeCount = options.vacancies.filter((v) => v.status === "OPEN" || v.status === "IN_REVIEW" || v.status === "FULFILLING").length;
  const fulfilledCount = options.vacancies.filter((v) => v.status === "FULFILLED").length;

  const rows = options.vacancies.length === 0
    ? `<tr><td colspan="7" style="padding: 48px; text-align: center; color: var(--text-secondary);">
        <div style="font-size: 32px; margin-bottom: 8px;">👷</div>
        <div style="font-weight: 600;">No staffing vacancy requests submitted yet.</div>
        <div style="font-size: 13px; margin-top: 4px;">Click "Request Vacancy" to submit a new workforce requirement.</div>
       </td></tr>`
    : options.vacancies.map((v) => {
        const percent = Math.min(100, Math.round(((v.fulfilledCount || 0) / (v.requiredCount || 1)) * 100));

        return `
          <tr style="border-bottom: 1px solid var(--border-default);">
            <td style="padding: 12px 16px;">
              <div style="font-weight: 700; color: var(--text-primary);">${v.siteName || "Worksite"}</div>
              <div style="font-size: 11px; color: var(--text-secondary); font-family: monospace;">ID: ${v.id.slice(0, 8)}</div>
            </td>
            <td style="padding: 12px 16px;">
              <div style="font-weight: 700; color: var(--primary);">${v.trade}</div>
              <div style="font-size: 11px; color: var(--text-secondary);">${v.experienceYears || 0}+ yrs exp</div>
            </td>
            <td style="padding: 12px 16px;">
              ${renderUrgencyBadge(v.urgency)}
            </td>
            <td style="padding: 12px 16px;">
              <div style="display: flex; align-items: center; justify-content: space-between; font-size: 12px; margin-bottom: 4px;">
                <span style="font-weight: 700;">${v.fulfilledCount} / ${v.requiredCount} fulfilled</span>
                <span style="color: var(--text-secondary);">${percent}%</span>
              </div>
              <div style="width: 120px; height: 6px; background: #e2e8f0; border-radius: 3px; overflow: hidden;">
                <div style="width: ${percent}%; height: 100%; background: ${percent === 100 ? '#10b981' : 'var(--primary)'};"></div>
              </div>
            </td>
            <td style="padding: 12px 16px; font-size: 12px; font-family: monospace;">
              ${v.requestedStartDate || "Immediate"}
            </td>
            <td style="padding: 12px 16px;">
              ${renderStatusBadge(v.status)}
            </td>
            <td style="padding: 12px 16px; font-size: 12px; color: var(--text-secondary); max-width: 200px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">
              ${v.notes || "—"}
            </td>
          </tr>
        `;
      }).join("");

  return `
    <div class="vd-page-container" style="padding: 24px;">
      <!-- Page Header -->
      <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 24px;">
        <div>
          <h1 style="font-size: 24px; font-weight: 800; margin: 0 0 6px 0; color: var(--text-primary);">Staffing & Vacancy Requests</h1>
          <p style="margin: 0; color: var(--text-secondary); font-size: 14px;">
            Request new skilled and semi-skilled workforce deployments for your designated project worksites.
          </p>
        </div>
        <button onclick="window.openCreateVacancyModal()" class="vd-btn vd-btn-primary" style="padding: 9px 18px; font-size: 13px; font-weight: 700;">
          + Request Vacancy
        </button>
      </div>

      <!-- Metric Cards -->
      <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 16px; margin-bottom: 24px;">
        <div style="background: var(--bg-surface); border: 1px solid var(--border-default); border-radius: var(--radius-md); padding: 16px;">
          <div style="font-size: 11px; font-weight: 700; text-transform: uppercase; color: var(--text-secondary);">Total Requests</div>
          <div style="font-size: 26px; font-weight: 800; margin-top: 4px; color: var(--text-primary);">${total}</div>
        </div>
        <div style="background: var(--bg-surface); border: 1px solid var(--border-default); border-radius: var(--radius-md); padding: 16px;">
          <div style="font-size: 11px; font-weight: 700; text-transform: uppercase; color: #0284c7;">Active Deploying</div>
          <div style="font-size: 26px; font-weight: 800; margin-top: 4px; color: #0284c7;">${activeCount}</div>
        </div>
        <div style="background: var(--bg-surface); border: 1px solid var(--border-default); border-radius: var(--radius-md); padding: 16px;">
          <div style="font-size: 11px; font-weight: 700; text-transform: uppercase; color: #16a34a;">Fully Fulfilled</div>
          <div style="font-size: 26px; font-weight: 800; margin-top: 4px; color: #16a34a;">${fulfilledCount}</div>
        </div>
      </div>

      <!-- Vacancies Table -->
      <div style="background: var(--bg-surface); border: 1px solid var(--border-default); border-radius: var(--radius-md); overflow-x: auto;">
        <table style="width: 100%; border-collapse: collapse; text-align: left; font-size: 13px;">
          <thead>
            <tr style="background: #f8fafc; border-bottom: 2px solid var(--border-default); font-size: 11px; text-transform: uppercase; color: var(--text-secondary); font-weight: 700;">
              <th style="padding: 12px 16px;">Worksite</th>
              <th style="padding: 12px 16px;">Trade Demanded</th>
              <th style="padding: 12px 16px;">Urgency</th>
              <th style="padding: 12px 16px;">Fulfillment</th>
              <th style="padding: 12px 16px;">Required By</th>
              <th style="padding: 12px 16px;">Status</th>
              <th style="padding: 12px 16px;">Notes</th>
            </tr>
          </thead>
          <tbody>
            ${rows}
          </tbody>
        </table>
      </div>
    </div>
    ${renderCreateVacancyModal({
      sites: options.sites || [
        { id: "site-001", name: "Chakan Industrial Complex - Facility 1" },
        { id: "site-002", name: "Ranjangaon Auto Components Plant" },
        { id: "site-003", name: "Bhosari Heavy Precision Unit" },
      ],
    })}
  `;
}

/**
 * Modal to submit new Vacancy Request
 */
export function renderCreateVacancyModal(options: { sites: Array<{ id: string; name: string }> }): string {
  const siteOptions = options.sites
    .map((s) => `<option value="${s.id}">${s.name}</option>`)
    .join("");

  return `
    <div id="create-vacancy-modal" class="vd-modal-overlay" style="display: none; position: fixed; inset: 0; background: rgba(0,0,0,0.5); z-index: 1000; align-items: center; justify-content: center;">
      <div class="vd-modal-content" style="background: var(--bg-surface); border-radius: var(--radius-lg); width: 100%; max-width: 520px; padding: 24px; box-shadow: var(--shadow-lg);">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 20px;">
          <h3 style="margin: 0; font-size: 18px; font-weight: 700;">Request New Workforce Vacancy</h3>
          <button onclick="window.closeCreateVacancyModal()" style="border: none; background: transparent; font-size: 20px; cursor: pointer;">&times;</button>
        </div>
        <form id="create-vacancy-form" onsubmit="window.handleCreateVacancySubmit(event)">
          <div style="margin-bottom: 16px;">
            <label style="display: block; font-size: 12px; font-weight: 700; margin-bottom: 6px;">Worksite *</label>
            <select name="siteId" required class="vd-form-select" style="width: 100%; padding: 8px 12px;">
              <option value="">Select Worksite</option>
              ${siteOptions}
            </select>
          </div>
          <div style="margin-bottom: 16px;">
            <label style="display: block; font-size: 12px; font-weight: 700; margin-bottom: 6px;">Trade / Skill Specialization *</label>
            <input type="text" name="trade" placeholder="e.g. Welder, Fitter, CNC Operator, Electrician" required class="vd-form-input" style="width: 100%; padding: 8px 12px;" />
          </div>
          <div style="display: flex; gap: 12px; margin-bottom: 16px;">
            <div style="flex: 1;">
              <label style="display: block; font-size: 12px; font-weight: 700; margin-bottom: 6px;">Required Headcount *</label>
              <input type="number" name="requiredCount" min="1" max="1000" value="1" required class="vd-form-input" style="width: 100%; padding: 8px 12px;" />
            </div>
            <div style="flex: 1;">
              <label style="display: block; font-size: 12px; font-weight: 700; margin-bottom: 6px;">Min. Experience (Yrs)</label>
              <input type="number" name="experienceYears" min="0" max="40" value="1" class="vd-form-input" style="width: 100%; padding: 8px 12px;" />
            </div>
          </div>
          <div style="display: flex; gap: 12px; margin-bottom: 16px;">
            <div style="flex: 1;">
              <label style="display: block; font-size: 12px; font-weight: 700; margin-bottom: 6px;">Urgency *</label>
              <select name="urgency" class="vd-form-select" style="width: 100%; padding: 8px 12px;">
                <option value="NORMAL" selected>Normal</option>
                <option value="HIGH">High Priority</option>
                <option value="CRITICAL">Critical (Immediate Deployment)</option>
                <option value="LOW">Low</option>
              </select>
            </div>
            <div style="flex: 1;">
              <label style="display: block; font-size: 12px; font-weight: 700; margin-bottom: 6px;">Target Deployment Date</label>
              <input type="date" name="requestedStartDate" class="vd-form-input" style="width: 100%; padding: 8px 12px;" />
            </div>
          </div>
          <div style="margin-bottom: 20px;">
            <label style="display: block; font-size: 12px; font-weight: 700; margin-bottom: 6px;">Deployment Notes / Shift Details</label>
            <textarea name="notes" rows="3" placeholder="Provide any shift timing, certification or special site requirements..." class="vd-form-textarea" style="width: 100%; padding: 8px 12px;"></textarea>
          </div>
          <div style="display: flex; justify-content: flex-end; gap: 10px;">
            <button type="button" onclick="window.closeCreateVacancyModal()" class="vd-btn vd-btn-secondary" style="padding: 8px 16px;">Cancel</button>
            <button type="submit" class="vd-btn vd-btn-primary" style="padding: 8px 20px;">Submit Vacancy Request</button>
          </div>
        </form>
      </div>
    </div>
  `;
}
