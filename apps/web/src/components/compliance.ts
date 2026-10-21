import {
  LabourLicenceRecord,
  ComplianceTaskRecord,
} from "@vd/shared";

export interface ComplianceTrackerViewOptions {
  summary: {
    totalTasks: number;
    overdueTasks: number;
    pendingTasks: number;
    compliedTasks: number;
    activeLicences: number;
    expiringLicences: number;
    expiredLicences: number;
  };
  tasks: Array<ComplianceTaskRecord & { isOverdue?: boolean; daysUntilDue?: number }>;
  licences: LabourLicenceRecord[];
  isOpsUser: boolean;
}

/**
 * Operations Compliance Tracker View
 * Visual tracking for Labour Licences, EPFO ECR, ESIC Returns, Bonus Form C, and PT/LWF.
 */
export function renderComplianceTrackerView(options: ComplianceTrackerViewOptions): string {
  const { summary, tasks, licences, isOpsUser } = options;

  // Licence rows
  const licenceRows = licences.map((l) => {
    const statusBadge =
      l.status === "ACTIVE"
        ? `<span class="vd-badge" style="background: #166534; color: #fff; padding: 4px 8px; border-radius: 9999px; font-weight: 700; font-size: 11px;">✓ ACTIVE</span>`
        : l.status === "EXPIRING_SOON"
        ? `<span class="vd-badge" style="background: #b45309; color: #fff; padding: 4px 8px; border-radius: 9999px; font-weight: 700; font-size: 11px;">⚠️ EXPIRING SOON</span>`
        : l.status === "RENEWAL_SUBMITTED"
        ? `<span class="vd-badge" style="background: #1e40af; color: #fff; padding: 4px 8px; border-radius: 9999px; font-weight: 700; font-size: 11px;">⏳ RENEWAL FILED</span>`
        : `<span class="vd-badge" style="background: #991b1b; color: #fff; padding: 4px 8px; border-radius: 9999px; font-weight: 700; font-size: 11px;">✕ EXPIRED</span>`;

    const daysText =
      l.daysUntilExpiry !== undefined
        ? l.daysUntilExpiry > 0
          ? `${l.daysUntilExpiry} days left`
          : `${Math.abs(l.daysUntilExpiry)} days overdue`
        : "—";

    return `
      <tr style="border-bottom: 1px solid var(--border-default);">
        <td style="padding: 12px 14px; font-weight: 700;">
          <div>${l.licenceNumber}</div>
          <div style="font-size: 11px; color: var(--text-secondary);">${l.licenceType.replace(/_/g, " ")}</div>
        </td>
        <td style="padding: 12px 14px;">${l.issuingAuthority}</td>
        <td style="padding: 12px 14px; text-align: center; font-weight: 800; color: #1e40af;">
          ${l.maxWorkersPermitted} Workers
        </td>
        <td style="padding: 12px 14px; font-size: 12px;">
          <div>Valid to: <strong>${l.validTo}</strong></div>
          <div style="font-size: 11px; color: var(--text-secondary);">Renewal: ${l.renewalDueDate}</div>
        </td>
        <td style="padding: 12px 14px;">
          <div>${statusBadge}</div>
          <div style="font-size: 11px; color: var(--text-secondary); margin-top: 4px;">${daysText}</div>
        </td>
      </tr>
    `;
  }).join("");

  // Compliance task rows
  const taskRows = tasks.map((t) => {
    const statusBadge =
      t.status === "COMPLIED"
        ? `<span class="vd-badge" style="background: #166534; color: #fff; padding: 4px 8px; border-radius: 9999px; font-weight: 700; font-size: 11px;">✓ COMPLIED</span>`
        : t.status === "SUBMITTED"
        ? `<span class="vd-badge" style="background: #1e40af; color: #fff; padding: 4px 8px; border-radius: 9999px; font-weight: 700; font-size: 11px;">📤 SUBMITTED</span>`
        : t.status === "OVERDUE" || t.isOverdue
        ? `<span class="vd-badge" style="background: #991b1b; color: #fff; padding: 4px 8px; border-radius: 9999px; font-weight: 700; font-size: 11px;">✕ OVERDUE</span>`
        : `<span class="vd-badge" style="background: #b45309; color: #fff; padding: 4px 8px; border-radius: 9999px; font-weight: 700; font-size: 11px;">⏳ PENDING</span>`;

    let actionButton = "";
    if (t.complianceType === "EPF_ECR" && t.payrollRunId) {
      actionButton = `
        <a href="/api/v1/compliance/epf-ecr?runId=${t.payrollRunId}" class="vd-button vd-button-secondary" style="padding: 4px 10px; font-size: 11px; font-weight: 700; text-decoration: none;">
          Download ECR Text
        </a>
      `;
    } else if (t.complianceType === "ESIC_MONTHLY" && t.payrollRunId) {
      actionButton = `
        <a href="/api/v1/compliance/esic-return?runId=${t.payrollRunId}" class="vd-button vd-button-secondary" style="padding: 4px 10px; font-size: 11px; font-weight: 700; text-decoration: none;">
          Download ESIC CSV
        </a>
      `;
    } else if (t.complianceType === "BONUS_FORM_C") {
      actionButton = `
        <a href="/api/v1/compliance/bonus-form-c?year=${t.periodYear}" class="vd-button vd-button-secondary" style="padding: 4px 10px; font-size: 11px; font-weight: 700; text-decoration: none;">
          Download Form C
        </a>
      `;
    }

    return `
      <tr style="border-bottom: 1px solid var(--border-default);">
        <td style="padding: 12px 14px;">
          <div style="font-weight: 700;">${t.title}</div>
          <div style="font-size: 11px; color: var(--text-secondary);">${t.complianceType} · State: ${t.jurisdictionState}</div>
        </td>
        <td style="padding: 12px 14px; text-align: center; font-weight: 700;">
          ${t.periodMonth}/${t.periodYear}
        </td>
        <td style="padding: 12px 14px; font-weight: 700; color: ${t.isOverdue ? '#dc2626' : 'var(--text-primary)'};">
          ${t.dueDate}
        </td>
        <td style="padding: 12px 14px;">
          ${statusBadge}
          ${t.challanReference ? `<div style="font-size: 11px; font-family: monospace; color: var(--text-secondary); margin-top: 4px;">Ref: ${t.challanReference}</div>` : ""}
        </td>
        <td style="padding: 12px 14px; text-align: center;">
          ${actionButton}
        </td>
      </tr>
    `;
  }).join("");

  return `
    <div class="vd-page-container" style="padding: 24px; max-width: 1300px; margin: 0 auto;">
      <!-- Header -->
      <div style="margin-bottom: 24px;">
        <h1 style="font-size: 24px; font-weight: 800; margin: 0 0 6px 0; color: var(--text-primary);">
          Statutory Compliance Tracker & Labour Licences
        </h1>
        <p style="margin: 0; color: var(--text-secondary); font-size: 14px;">
          Central operations registry for CLRA licences, EPFO ECR filing, ESIC returns, Bonus Form C, and state statutory mandates.
        </p>
      </div>

      <!-- KPI Summary Cards -->
      <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 14px; margin-bottom: 24px;">
        <div style="background: var(--bg-surface); border: 1px solid var(--border-default); border-radius: var(--radius-md); padding: 16px;">
          <div style="font-size: 11px; font-weight: 700; text-transform: uppercase; color: #166534;">Active Licences</div>
          <div style="font-size: 24px; font-weight: 800; margin-top: 4px; color: #166534;">${summary.activeLicences}</div>
        </div>

        <div style="background: var(--bg-surface); border: 1px solid var(--border-default); border-radius: var(--radius-md); padding: 16px;">
          <div style="font-size: 11px; font-weight: 700; text-transform: uppercase; color: #b45309;">Expiring Licences</div>
          <div style="font-size: 24px; font-weight: 800; margin-top: 4px; color: #b45309;">${summary.expiringLicences}</div>
        </div>

        <div style="background: var(--bg-surface); border: 1px solid var(--border-default); border-radius: var(--radius-md); padding: 16px;">
          <div style="font-size: 11px; font-weight: 700; text-transform: uppercase; color: #1e40af;">Pending Returns</div>
          <div style="font-size: 24px; font-weight: 800; margin-top: 4px; color: #1e40af;">${summary.pendingTasks}</div>
        </div>

        <div style="background: var(--bg-surface); border: 1px solid var(--border-default); border-radius: var(--radius-md); padding: 16px;">
          <div style="font-size: 11px; font-weight: 700; text-transform: uppercase; color: #dc2626;">Overdue Filings</div>
          <div style="font-size: 24px; font-weight: 800; margin-top: 4px; color: #dc2626;">${summary.overdueTasks}</div>
        </div>

        <div style="background: var(--bg-surface); border: 1px solid var(--border-default); border-radius: var(--radius-md); padding: 16px;">
          <div style="font-size: 11px; font-weight: 700; text-transform: uppercase; color: #15803d;">Complied Items</div>
          <div style="font-size: 24px; font-weight: 800; margin-top: 4px; color: #15803d;">${summary.compliedTasks}</div>
        </div>
      </div>

      <!-- Section 1: Labour Licences -->
      <div style="margin-bottom: 32px;">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px;">
          <h2 style="font-size: 18px; font-weight: 800; margin: 0; color: var(--text-primary);">
            Labour Licences & Capacity Registry
          </h2>
          ${isOpsUser ? `
            <button onclick="window.openNewLicenceModal()" class="vd-button vd-button-primary" style="padding: 6px 14px; font-size: 12px; font-weight: 700;">
              + Register New Licence
            </button>
          ` : ""}
        </div>
        <div style="background: var(--bg-surface); border: 1px solid var(--border-default); border-radius: var(--radius-md); overflow-x: auto;">
          <table style="width: 100%; border-collapse: collapse; text-align: left; font-size: 13px;">
            <thead>
              <tr style="background: #f8fafc; border-bottom: 2px solid var(--border-default); font-size: 11px; text-transform: uppercase; color: var(--text-secondary); font-weight: 700;">
                <th style="padding: 12px 14px;">Licence & Type</th>
                <th style="padding: 12px 14px;">Issuing Authority</th>
                <th style="padding: 12px 14px; text-align: center;">Worker Capacity</th>
                <th style="padding: 12px 14px;">Validity Period</th>
                <th style="padding: 12px 14px;">Status & Expiry</th>
              </tr>
            </thead>
            <tbody>
              ${licenceRows || `<tr><td colspan="5" style="padding: 24px; text-align: center; color: var(--text-secondary);">No Labour Licences recorded yet.</td></tr>`}
            </tbody>
          </table>
        </div>
      </div>

      <!-- Section 2: Statutory Compliance Filing Tasks -->
      <div>
        <div style="margin-bottom: 12px;">
          <h2 style="font-size: 18px; font-weight: 800; margin: 0; color: var(--text-primary);">
            Statutory Returns & Filing Deadlines
          </h2>
          <p style="margin: 2px 0 0 0; color: var(--text-secondary); font-size: 13px;">
            EPF ECR text files, ESIC returns, and Payment of Bonus Act Form C derived directly from finalized payroll runs.
          </p>
        </div>
        <div style="background: var(--bg-surface); border: 1px solid var(--border-default); border-radius: var(--radius-md); overflow-x: auto;">
          <table style="width: 100%; border-collapse: collapse; text-align: left; font-size: 13px;">
            <thead>
              <tr style="background: #f8fafc; border-bottom: 2px solid var(--border-default); font-size: 11px; text-transform: uppercase; color: var(--text-secondary); font-weight: 700;">
                <th style="padding: 12px 14px;">Statutory Obligation</th>
                <th style="padding: 12px 14px; text-align: center;">Period</th>
                <th style="padding: 12px 14px;">Statutory Due Date</th>
                <th style="padding: 12px 14px;">Compliance Status</th>
                <th style="padding: 12px 14px; text-align: center;">Filing Artifact</th>
              </tr>
            </thead>
            <tbody>
              ${taskRows || `<tr><td colspan="5" style="padding: 24px; text-align: center; color: var(--text-secondary);">No compliance tasks active. Finalize a payroll run to generate statutory returns.</td></tr>`}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `;
}
