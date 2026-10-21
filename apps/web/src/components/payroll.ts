import {
  PayrollConfigurationRecord,
  SalaryStructureRecord,
  EmployeeEarningsCalculation,
  StatutoryCalculationRecord,
  StatutoryPeriodSummary,
} from "@vd/shared";
import { formatPaiseToRupees } from "./sensitive";

export interface PayrollConfigViewOptions {
  config: PayrollConfigurationRecord;
  successMessage?: string;
}

export interface EmployeeSalaryStructureViewOptions {
  employee: {
    id: string;
    employeeCode: string;
    fullName: string;
    trade: string;
  };
  activeStructure: SalaryStructureRecord | null;
  history: SalaryStructureRecord[];
}

export interface PayrollRunPreviewOptions {
  period: {
    periodMonth: number;
    periodYear: number;
    startDate: string;
    endDate: string;
    totalCalendarDays: number;
  };
  calculations: EmployeeEarningsCalculation[];
  totalGrossEarningsPaise: number;
  totalApprovedOtPayPaise: number;
}

export interface StatutoryBreakdownViewOptions {
  period: {
    id?: string;
    periodMonth: number;
    periodYear: number;
    startDate: string;
    endDate: string;
    totalCalendarDays?: number;
  };
  summary: StatutoryPeriodSummary;
  calculations: Array<StatutoryCalculationRecord & {
    employeeCode?: string;
    fullName?: string;
    trade?: string;
  }>;
}

/**
 * Operations Editable Payroll Configuration View
 * Renders editable statutory rates, pay cycle rules, and wage ceilings.
 */
export function renderPayrollConfigView(options: PayrollConfigViewOptions): string {
  const c = options.config;

  const successAlert = options.successMessage
    ? `<div class="vd-alert vd-alert-success" style="margin-bottom: 20px;">
        ${options.successMessage}
       </div>`
    : "";

  return `
    <div class="vd-page-container" style="padding: 24px; max-width: 960px; margin: 0 auto;">
      <!-- Page Header -->
      <div style="margin-bottom: 24px;">
        <h1 style="font-size: 24px; font-weight: 800; margin: 0 0 6px 0; color: var(--text-primary);">Payroll Engine Configuration</h1>
        <p style="margin: 0; color: var(--text-secondary); font-size: 14px;">
          Configure operational pay cycles, payable days calculations, and statutory deduction parameters. All changes are immutable and audit-logged.
        </p>
      </div>

      ${successAlert}

      <form id="payroll-config-form" onsubmit="window.handleSavePayrollConfig(event)">
        <!-- 1. Pay Cycle & Computation Basis -->
        <div class="vd-card" style="background: var(--bg-surface); border: 1px solid var(--border-default); border-radius: var(--radius-md); padding: 20px; margin-bottom: 20px;">
          <h3 style="font-size: 16px; font-weight: 700; margin: 0 0 16px 0; color: var(--primary);">1. Pay Cycle & Attendance Basis</h3>
          
          <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 16px;">
            <div>
              <label style="display: block; font-size: 12px; font-weight: 700; margin-bottom: 6px;">Policy Name *</label>
              <input type="text" name="name" value="${c.name}" required class="vd-form-input" style="width: 100%; padding: 8px 12px;" />
            </div>

            <div>
              <label style="display: block; font-size: 12px; font-weight: 700; margin-bottom: 6px;">Payable Days Mode *</label>
              <select name="payableDaysMode" class="vd-form-select" style="width: 100%; padding: 8px 12px;">
                <option value="CALENDAR_DAYS" ${c.payableDaysMode === "CALENDAR_DAYS" ? "selected" : ""}>Calendar Days in Month (28-31)</option>
                <option value="FIXED_26" ${c.payableDaysMode === "FIXED_26" ? "selected" : ""}>Fixed 26 Working Days (Factories Act)</option>
                <option value="FIXED_30" ${c.payableDaysMode === "FIXED_30" ? "selected" : ""}>Fixed 30 Days Standard</option>
              </select>
            </div>

            <div>
              <label style="display: block; font-size: 12px; font-weight: 700; margin-bottom: 6px;">Pay Cycle Start Day (1-31)</label>
              <input type="number" name="payCycleStartDay" min="1" max="31" value="${c.payCycleStartDay}" required class="vd-form-input" style="width: 100%; padding: 8px 12px;" />
            </div>

            <div>
              <label style="display: block; font-size: 12px; font-weight: 700; margin-bottom: 6px;">Pay Cycle End Day (1-31)</label>
              <input type="number" name="payCycleEndDay" min="1" max="31" value="${c.payCycleEndDay}" required class="vd-form-input" style="width: 100%; padding: 8px 12px;" />
            </div>
          </div>
        </div>

        <!-- 2. Overtime Calculation Rules -->
        <div class="vd-card" style="background: var(--bg-surface); border: 1px solid var(--border-default); border-radius: var(--radius-md); padding: 20px; margin-bottom: 20px;">
          <h3 style="font-size: 16px; font-weight: 700; margin: 0 0 16px 0; color: var(--primary);">2. Overtime & Working Hours Settings</h3>
          
          <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 16px;">
            <div>
              <label style="display: block; font-size: 12px; font-weight: 700; margin-bottom: 6px;">Standard Shift Work Hours</label>
              <input type="number" step="0.5" name="workHoursPerDay" min="1" max="24" value="${c.workHoursPerDay}" required class="vd-form-input" style="width: 100%; padding: 8px 12px;" />
              <div style="font-size: 11px; color: var(--text-secondary); margin-top: 4px;">Standard shift length used for hourly wage derivation</div>
            </div>

            <div>
              <label style="display: block; font-size: 12px; font-weight: 700; margin-bottom: 6px;">Overtime Multiplier (x Base Rate)</label>
              <input type="number" step="0.1" name="otMultiplier" min="1.0" max="5.0" value="${c.otMultiplier}" required class="vd-form-input" style="width: 100%; padding: 8px 12px;" />
              <div style="font-size: 11px; color: var(--text-secondary); margin-top: 4px;">Factories Act 1948 statutory standard is 2.0x normal wage</div>
            </div>
          </div>
        </div>

        <!-- 3. Statutory Provident Fund (PF) Settings -->
        <div class="vd-card" style="background: var(--bg-surface); border: 1px solid var(--border-default); border-radius: var(--radius-md); padding: 20px; margin-bottom: 20px;">
          <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 16px;">
            <h3 style="font-size: 16px; font-weight: 700; margin: 0; color: var(--primary);">3. Employees' Provident Fund (EPF Act 1952) Parameters</h3>
            <span class="vd-badge vd-badge-success" style="font-size: 11px;">Authoritative Math &bull; 100% Paise</span>
          </div>
          
          <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 16px; margin-bottom: 16px;">
            <div>
              <label style="display: block; font-size: 12px; font-weight: 700; margin-bottom: 6px;">Employee PF Contribution (%)</label>
              <input type="number" step="0.1" name="pfEmployeePercent" min="0" max="50" value="${c.pfEmployeePercent}" required class="vd-form-input" style="width: 100%; padding: 8px 12px;" />
            </div>

            <div>
              <label style="display: block; font-size: 12px; font-weight: 700; margin-bottom: 6px;">Employer PF Total Contribution (%)</label>
              <input type="number" step="0.1" name="pfEmployerPercent" min="0" max="50" value="${c.pfEmployerPercent}" required class="vd-form-input" style="width: 100%; padding: 8px 12px;" />
            </div>

            <div>
              <label style="display: block; font-size: 12px; font-weight: 700; margin-bottom: 6px;">PF Monthly Wage Ceiling (Paise)</label>
              <input type="number" name="pfWageCeilingPaise" min="0" value="${c.pfWageCeilingPaise}" required class="vd-form-input" style="width: 100%; padding: 8px 12px;" />
              <div style="font-size: 11px; color: var(--text-secondary); margin-top: 4px;">Currently ₹${(c.pfWageCeilingPaise / 100).toLocaleString('en-IN')}</div>
            </div>
          </div>

          <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 16px; padding-top: 12px; border-top: 1px dashed var(--border-default);">
            <div>
              <label style="display: block; font-size: 12px; font-weight: 700; margin-bottom: 6px;">Pension Scheme (EPS) Share (%)</label>
              <input type="number" step="0.01" name="pfEpsPercent" min="0" max="100" value="${c.pfEpsPercent ?? 8.33}" class="vd-form-input" style="width: 100%; padding: 8px 12px;" />
              <div style="font-size: 11px; color: var(--text-secondary); margin-top: 4px;">Capped strictly at ₹1,250 (125,000 paise)</div>
            </div>

            <div>
              <label style="display: block; font-size: 12px; font-weight: 700; margin-bottom: 6px;">EDLI Insurance Share (%)</label>
              <input type="number" step="0.01" name="pfEdliPercent" min="0" max="10" value="${c.pfEdliPercent ?? 0.50}" class="vd-form-input" style="width: 100%; padding: 8px 12px;" />
            </div>

            <div>
              <label style="display: block; font-size: 12px; font-weight: 700; margin-bottom: 6px;">EPF Admin Charges (%)</label>
              <input type="number" step="0.01" name="pfAdminPercent" min="0" max="10" value="${c.pfAdminPercent ?? 0.50}" class="vd-form-input" style="width: 100%; padding: 8px 12px;" />
            </div>
          </div>
        </div>

        <!-- 4. Employee State Insurance (ESIC) Settings -->
        <div class="vd-card" style="background: var(--bg-surface); border: 1px solid var(--border-default); border-radius: var(--radius-md); padding: 20px; margin-bottom: 20px;">
          <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 16px;">
            <h3 style="font-size: 16px; font-weight: 700; margin: 0; color: var(--primary);">4. Employees' State Insurance (ESI Act 1948) Parameters</h3>
            <span class="vd-badge vd-badge-success" style="font-size: 11px;">Rule 57 Rounding &bull; 100% Paise</span>
          </div>
          
          <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 16px; margin-bottom: 16px;">
            <div>
              <label style="display: block; font-size: 12px; font-weight: 700; margin-bottom: 6px;">Employee ESIC Contribution (%)</label>
              <input type="number" step="0.05" name="esicEmployeePercent" min="0" max="50" value="${c.esicEmployeePercent}" required class="vd-form-input" style="width: 100%; padding: 8px 12px;" />
            </div>

            <div>
              <label style="display: block; font-size: 12px; font-weight: 700; margin-bottom: 6px;">Employer ESIC Contribution (%)</label>
              <input type="number" step="0.05" name="esicEmployerPercent" min="0" max="50" value="${c.esicEmployerPercent}" required class="vd-form-input" style="width: 100%; padding: 8px 12px;" />
            </div>

            <div>
              <label style="display: block; font-size: 12px; font-weight: 700; margin-bottom: 6px;">ESIC Monthly Wage Ceiling (Paise)</label>
              <input type="number" name="esicWageCeilingPaise" min="0" value="${c.esicWageCeilingPaise}" required class="vd-form-input" style="width: 100%; padding: 8px 12px;" />
              <div style="font-size: 11px; color: var(--text-secondary); margin-top: 4px;">Currently ₹${(c.esicWageCeilingPaise / 100).toLocaleString('en-IN')} (OT excluded for eligibility)</div>
            </div>
          </div>

          <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 16px; padding-top: 12px; border-top: 1px dashed var(--border-default);">
            <div>
              <label style="display: block; font-size: 12px; font-weight: 700; margin-bottom: 6px;">Daily Wage Exemption Limit (Paise)</label>
              <input type="number" name="esicDailyWageExemptionPaise" min="0" value="${c.esicDailyWageExemptionPaise ?? 17600}" class="vd-form-input" style="width: 100%; padding: 8px 12px;" />
              <div style="font-size: 11px; color: var(--text-secondary); margin-top: 4px;">Daily wage &le; ₹${((c.esicDailyWageExemptionPaise ?? 17600) / 100).toFixed(0)} exempts employee contribution</div>
            </div>

            <div>
              <label style="display: block; font-size: 12px; font-weight: 700; margin-bottom: 6px;">Rounding Rule (ESI Rule 57)</label>
              <select name="esicRoundingRule" class="vd-form-select" style="width: 100%; padding: 8px 12px;">
                <option value="ROUND_UP_RUPEE" ${c.esicRoundingRule === 'ROUND_UP_RUPEE' || !c.esicRoundingRule ? 'selected' : ''}>Statutory Rule 57: Round up to next higher rupee</option>
                <option value="ROUND_HALF_UP_RUPEE" ${c.esicRoundingRule === 'ROUND_HALF_UP_RUPEE' ? 'selected' : ''}>Standard: Round half-up to nearest rupee</option>
                <option value="NEAREST_PAISE" ${c.esicRoundingRule === 'NEAREST_PAISE' ? 'selected' : ''}>Exact: Nearest integer paise</option>
              </select>
            </div>
          </div>
        </div>

        <!-- Submit Button -->
        <div style="display: flex; justify-content: flex-end; gap: 12px;">
          <button type="submit" class="vd-btn vd-btn-primary" style="padding: 10px 24px; font-size: 14px; font-weight: 700;">
            Save Payroll Configuration
          </button>
        </div>
      </form>
    </div>
  `;
}

/**
 * Renders the Employee Salary Structure Dossier view inside Employee Master.
 * Shows active compensation breakdown and previous salary revisions.
 */
export function renderEmployeeSalaryStructureView(options: EmployeeSalaryStructureViewOptions): string {
  const { employee, activeStructure, history } = options;

  let activeBreakdownHtml = "";
  if (!activeStructure) {
    activeBreakdownHtml = `
      <div style="padding: 32px; text-align: center; background: #fffbeb; border: 1px dashed #f59e0b; border-radius: var(--radius-md); margin-bottom: 24px;">
        <div style="font-size: 28px; margin-bottom: 8px;">⚠️</div>
        <div style="font-weight: 700; font-size: 15px; color: #92400e;">No Active Salary Structure Assigned</div>
        <p style="margin: 4px 0 16px 0; font-size: 13px; color: #b45309;">
          This employee has no active compensation structure. Payable days and gross earnings cannot be calculated until a salary structure is assigned.
        </p>
        <button onclick="window.openAssignSalaryModal()" class="vd-btn vd-btn-primary" style="padding: 8px 18px;">
          + Assign Salary Structure
        </button>
      </div>
    `;
  } else {
    activeBreakdownHtml = `
      <div class="vd-card" style="background: var(--bg-surface); border: 1px solid var(--border-default); border-radius: var(--radius-md); padding: 20px; margin-bottom: 24px;">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 16px; border-bottom: 1px solid var(--border-default); padding-bottom: 12px;">
          <div>
            <span class="vd-badge vd-badge-success" style="font-weight: 700; margin-right: 8px;">ACTIVE STRUCTURE</span>
            <span style="font-size: 13px; color: var(--text-secondary);">Effective since: <strong>${activeStructure.effectiveFrom}</strong></span>
          </div>
          <button onclick="window.openAssignSalaryModal()" class="vd-btn vd-btn-secondary" style="padding: 6px 14px; font-size: 12px;">
            Revise Salary Structure
          </button>
        </div>

        <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 16px; margin-bottom: 16px;">
          <div style="background: #f8fafc; padding: 12px; border-radius: var(--radius-sm); border: 1px solid #e2e8f0;">
            <div style="font-size: 11px; font-weight: 700; text-transform: uppercase; color: var(--text-secondary);">Basic Pay</div>
            <div style="font-size: 20px; font-weight: 800; color: var(--text-primary); margin-top: 4px;">
              ${formatPaiseToRupees(activeStructure.baseSalaryPaise)}
            </div>
          </div>

          <div style="background: #f8fafc; padding: 12px; border-radius: var(--radius-sm); border: 1px solid #e2e8f0;">
            <div style="font-size: 11px; font-weight: 700; text-transform: uppercase; color: var(--text-secondary);">HRA Allowance</div>
            <div style="font-size: 20px; font-weight: 800; color: var(--text-primary); margin-top: 4px;">
              ${formatPaiseToRupees(activeStructure.hraPaise)}
            </div>
          </div>

          <div style="background: #f8fafc; padding: 12px; border-radius: var(--radius-sm); border: 1px solid #e2e8f0;">
            <div style="font-size: 11px; font-weight: 700; text-transform: uppercase; color: var(--text-secondary);">Conveyance</div>
            <div style="font-size: 20px; font-weight: 800; color: var(--text-primary); margin-top: 4px;">
              ${formatPaiseToRupees(activeStructure.conveyancePaise)}
            </div>
          </div>

          <div style="background: #f8fafc; padding: 12px; border-radius: var(--radius-sm); border: 1px solid #e2e8f0;">
            <div style="font-size: 11px; font-weight: 700; text-transform: uppercase; color: var(--text-secondary);">Special Allowance</div>
            <div style="font-size: 20px; font-weight: 800; color: var(--text-primary); margin-top: 4px;">
              ${formatPaiseToRupees(activeStructure.specialAllowancePaise)}
            </div>
          </div>

          <div style="background: #f0fdf4; padding: 12px; border-radius: var(--radius-sm); border: 1px solid #bbf7d0;">
            <div style="font-size: 11px; font-weight: 700; text-transform: uppercase; color: #166534;">Monthly Gross Pay</div>
            <div style="font-size: 22px; font-weight: 900; color: #15803d; margin-top: 4px;">
              ${formatPaiseToRupees(activeStructure.grossSalaryPaise)}
            </div>
          </div>
        </div>

        <div style="display: flex; gap: 12px; align-items: center; font-size: 12px; color: var(--text-secondary);">
          <span>Statutory Deductions:</span>
          <span class="vd-badge ${activeStructure.pfApplicable ? 'vd-badge-primary' : ''}">PF: ${activeStructure.pfApplicable ? 'YES' : 'EXEMPT'}</span>
          <span class="vd-badge ${activeStructure.esicApplicable ? 'vd-badge-primary' : ''}">ESIC: ${activeStructure.esicApplicable ? 'YES' : 'EXEMPT'}</span>
          <span class="vd-badge ${activeStructure.ptApplicable ? 'vd-badge-primary' : ''}">PT: ${activeStructure.ptApplicable ? 'YES' : 'EXEMPT'}</span>
        </div>
      </div>
    `;
  }

  // History table
  const historyRows = history.length === 0
    ? `<tr><td colspan="6" style="padding: 24px; text-align: center; color: var(--text-secondary);">No historical revisions on record.</td></tr>`
    : history.map((h) => `
        <tr style="border-bottom: 1px solid var(--border-default);">
          <td style="padding: 10px 14px; font-family: monospace; font-size: 12px;">${h.effectiveFrom}</td>
          <td style="padding: 10px 14px; font-family: monospace; font-size: 12px;">${h.effectiveTo || "Present"}</td>
          <td style="padding: 10px 14px; font-weight: 600;">${formatPaiseToRupees(h.baseSalaryPaise)}</td>
          <td style="padding: 10px 14px; font-weight: 700; color: var(--text-primary);">${formatPaiseToRupees(h.grossSalaryPaise)}</td>
          <td style="padding: 10px 14px;">
            <span class="vd-badge ${h.status === 'ACTIVE' ? 'vd-badge-success' : ''}" style="font-size: 11px;">${h.status}</span>
          </td>
          <td style="padding: 10px 14px; font-size: 11px; color: var(--text-secondary);">
            PF:${h.pfApplicable ? 'Y' : 'N'} | ESIC:${h.esicApplicable ? 'Y' : 'N'} | PT:${h.ptApplicable ? 'Y' : 'N'}
          </td>
        </tr>
      `).join("");

  return `
    <div class="vd-page-container" style="padding: 24px;">
      <!-- Employee Banner -->
      <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 24px;">
        <div>
          <div style="font-size: 12px; color: var(--text-secondary); text-transform: uppercase; font-weight: 700; margin-bottom: 4px;">
            Employee Master Dossier &bull; Compensation & Salary
          </div>
          <h1 style="font-size: 24px; font-weight: 800; margin: 0; color: var(--text-primary);">
            ${employee.fullName} <span style="font-weight: 400; font-family: monospace; font-size: 16px; color: var(--text-secondary);">(${employee.employeeCode})</span>
          </h1>
          <div style="font-size: 13px; color: var(--primary); font-weight: 600; margin-top: 4px;">
            Trade: ${employee.trade}
          </div>
        </div>
        <a href="/ops/employees" class="vd-btn vd-btn-secondary" style="padding: 8px 16px; font-size: 13px;">
          &larr; Back to Employees
        </a>
      </div>

      <!-- Active Breakdown Section -->
      ${activeBreakdownHtml}

      <!-- Revisions History Section -->
      <div style="background: var(--bg-surface); border: 1px solid var(--border-default); border-radius: var(--radius-md); overflow: hidden;">
        <div style="padding: 16px 20px; border-bottom: 1px solid var(--border-default); font-weight: 700; font-size: 14px;">
          Salary Structure Revision History
        </div>
        <table style="width: 100%; border-collapse: collapse; text-align: left; font-size: 13px;">
          <thead>
            <tr style="background: #f8fafc; border-bottom: 2px solid var(--border-default); font-size: 11px; text-transform: uppercase; color: var(--text-secondary); font-weight: 700;">
              <th style="padding: 10px 14px;">Effective From</th>
              <th style="padding: 10px 14px;">Effective To</th>
              <th style="padding: 10px 14px;">Base Pay</th>
              <th style="padding: 10px 14px;">Gross Pay</th>
              <th style="padding: 10px 14px;">Status</th>
              <th style="padding: 10px 14px;">Statutory</th>
            </tr>
          </thead>
          <tbody>
            ${historyRows}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

/**
 * Modal to assign or revise Employee Salary Structure
 */
export function renderAssignSalaryStructureModal(options: { employeeId: string; employeeName: string }): string {
  return `
    <div id="assign-salary-modal" class="vd-modal-overlay" style="display: none; position: fixed; inset: 0; background: rgba(0,0,0,0.5); z-index: 1000; align-items: center; justify-content: center;">
      <div class="vd-modal-content" style="background: var(--bg-surface); border-radius: var(--radius-lg); width: 100%; max-width: 500px; padding: 24px; box-shadow: var(--shadow-lg);">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 20px;">
          <h3 style="margin: 0; font-size: 18px; font-weight: 700;">Assign Salary Structure</h3>
          <button onclick="window.closeAssignSalaryModal()" style="border: none; background: transparent; font-size: 20px; cursor: pointer;">&times;</button>
        </div>
        
        <form id="assign-salary-form" onsubmit="window.handleAssignSalarySubmit(event, '${options.employeeId}')">
          <div style="margin-bottom: 16px;">
            <label style="display: block; font-size: 12px; font-weight: 700; margin-bottom: 6px;">Effective From Date *</label>
            <input type="date" name="effectiveFrom" value="${new Date().toISOString().split('T')[0]}" required class="vd-form-input" style="width: 100%; padding: 8px 12px;" />
          </div>

          <div style="margin-bottom: 16px;">
            <label style="display: block; font-size: 12px; font-weight: 700; margin-bottom: 6px;">Basic Pay (Paise) *</label>
            <input type="number" name="baseSalaryPaise" min="100000" step="100" placeholder="e.g. 1500000 (₹15,000)" required class="vd-form-input" style="width: 100%; padding: 8px 12px;" />
          </div>

          <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-bottom: 16px;">
            <div>
              <label style="display: block; font-size: 12px; font-weight: 700; margin-bottom: 6px;">HRA (Paise)</label>
              <input type="number" name="hraPaise" min="0" step="100" value="0" class="vd-form-input" style="width: 100%; padding: 8px 12px;" />
            </div>
            <div>
              <label style="display: block; font-size: 12px; font-weight: 700; margin-bottom: 6px;">Conveyance (Paise)</label>
              <input type="number" name="conveyancePaise" min="0" step="100" value="0" class="vd-form-input" style="width: 100%; padding: 8px 12px;" />
            </div>
          </div>

          <div style="margin-bottom: 16px;">
            <label style="display: block; font-size: 12px; font-weight: 700; margin-bottom: 6px;">Special Allowance (Paise)</label>
            <input type="number" name="specialAllowancePaise" min="0" step="100" value="0" class="vd-form-input" style="width: 100%; padding: 8px 12px;" />
          </div>

          <div style="background: #f8fafc; padding: 12px; border-radius: var(--radius-sm); border: 1px solid #e2e8f0; margin-bottom: 20px;">
            <div style="font-size: 12px; font-weight: 700; margin-bottom: 8px;">Statutory Deduction Eligibility:</div>
            <div style="display: flex; gap: 16px;">
              <label style="display: flex; align-items: center; gap: 6px; font-size: 12px;">
                <input type="checkbox" name="pfApplicable" checked /> PF
              </label>
              <label style="display: flex; align-items: center; gap: 6px; font-size: 12px;">
                <input type="checkbox" name="esicApplicable" checked /> ESIC
              </label>
              <label style="display: flex; align-items: center; gap: 6px; font-size: 12px;">
                <input type="checkbox" name="ptApplicable" checked /> PT
              </label>
            </div>
          </div>

          <div style="display: flex; justify-content: flex-end; gap: 10px;">
            <button type="button" onclick="window.closeAssignSalaryModal()" class="vd-btn vd-btn-secondary" style="padding: 8px 16px;">Cancel</button>
            <button type="submit" class="vd-btn vd-btn-primary" style="padding: 8px 20px;">Save Salary Structure</button>
          </div>
        </form>
      </div>
    </div>
  `;
}

/**
 * Operations Payroll Earnings Run Preview View
 * Demonstrates payable days calculation, pro-ration, and approved overtime pay.
 */
export function renderPayrollRunPreviewView(options: PayrollRunPreviewOptions): string {
  const { period, calculations, totalGrossEarningsPaise, totalApprovedOtPayPaise } = options;

  const monthNames = [
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December",
  ];
  const monthName = monthNames[period.periodMonth - 1] || `Month ${period.periodMonth}`;

  const rowsHtml = calculations.length === 0
    ? `<tr><td colspan="7" style="padding: 32px; text-align: center; color: var(--text-secondary);">No calculated earnings for this period.</td></tr>`
    : calculations.map((c) => {
        const att = c.attendanceSummary;
        return `
          <tr style="border-bottom: 1px solid var(--border-default);">
            <td style="padding: 12px 14px;">
              <div style="font-weight: 700; color: var(--text-primary);">${c.fullName || "Worker"}</div>
              <div style="font-size: 11px; font-family: monospace; color: var(--text-secondary);">${c.employeeCode || c.employeeId}</div>
              <div style="font-size: 11px; color: var(--primary);">${c.trade || "Skilled"}</div>
            </td>
            <td style="padding: 12px 14px;">
              <div style="font-size: 13px; font-weight: 700; color: var(--text-primary);">
                ${att.totalPayableDays} / ${att.totalPeriodDays} days
              </div>
              <div style="font-size: 11px; color: var(--text-secondary); margin-top: 2px;">
                P:${att.presentDays} | HD:${att.halfDays} | WO:${att.weeklyOffDays} | H:${att.holidayDays} | L:${att.paidLeaveDays} | A:${att.absentDays}
              </div>
            </td>
            <td style="padding: 12px 14px; font-weight: 600;">
              ${formatPaiseToRupees(c.earnings.basicEarnedPaise)}
              <div style="font-size: 10px; color: var(--text-secondary);">Base ₹${(c.salaryStructure.baseSalaryPaise / 100).toLocaleString('en-IN')}</div>
            </td>
            <td style="padding: 12px 14px; font-weight: 600;">
              ${formatPaiseToRupees(c.earnings.hraEarnedPaise + c.earnings.conveyanceEarnedPaise + c.earnings.specialAllowanceEarnedPaise)}
            </td>
            <td style="padding: 12px 14px;">
              <div style="font-weight: 700; color: #b45309;">
                ${formatPaiseToRupees(c.earnings.otPayPaise)}
              </div>
              <div style="font-size: 11px; color: var(--text-secondary);">
                ${c.overtime.otHours} hrs (${c.overtime.approvedClaimsCount} claims)
              </div>
            </td>
            <td style="padding: 12px 14px;">
              <div style="font-size: 15px; font-weight: 800; color: #15803d;">
                ${formatPaiseToRupees(c.earnings.totalGrossEarningsPaise)}
              </div>
            </td>
            <td style="padding: 12px 14px;">
              <span class="vd-badge vd-badge-success" style="font-size: 10px; font-weight: 700;">CALCULATED</span>
            </td>
          </tr>
        `;
      }).join("");

  return `
    <div class="vd-page-container" style="padding: 24px;">
      <!-- Page Header -->
      <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 24px;">
        <div>
          <h1 style="font-size: 24px; font-weight: 800; margin: 0 0 4px 0; color: var(--text-primary);">
            Payroll Earnings Calculation: ${monthName} ${period.periodYear}
          </h1>
          <p style="margin: 0; color: var(--text-secondary); font-size: 14px;">
            Pay cycle: ${period.startDate} to ${period.endDate} (${period.totalCalendarDays} days). Pro-rated payable days and approved overtime.
          </p>
        </div>
        <div style="display: flex; gap: 8px;">
          <a href="/ops/payroll" class="vd-btn vd-btn-secondary" style="padding: 8px 14px; font-size: 13px;">
            Policy Settings
          </a>
        </div>
      </div>

      <!-- Stat Cards -->
      <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 16px; margin-bottom: 24px;">
        <div style="background: var(--bg-surface); border: 1px solid var(--border-default); border-radius: var(--radius-md); padding: 16px;">
          <div style="font-size: 11px; font-weight: 700; text-transform: uppercase; color: var(--text-secondary);">Workers Processed</div>
          <div style="font-size: 26px; font-weight: 800; margin-top: 4px; color: var(--text-primary);">${calculations.length}</div>
        </div>

        <div style="background: var(--bg-surface); border: 1px solid var(--border-default); border-radius: var(--radius-md); padding: 16px;">
          <div style="font-size: 11px; font-weight: 700; text-transform: uppercase; color: #15803d;">Total Gross Earnings</div>
          <div style="font-size: 26px; font-weight: 900; margin-top: 4px; color: #15803d;">
            ${formatPaiseToRupees(totalGrossEarningsPaise)}
          </div>
        </div>

        <div style="background: var(--bg-surface); border: 1px solid var(--border-default); border-radius: var(--radius-md); padding: 16px;">
          <div style="font-size: 11px; font-weight: 700; text-transform: uppercase; color: #b45309;">Approved Overtime Pay</div>
          <div style="font-size: 26px; font-weight: 800; margin-top: 4px; color: #b45309;">
            ${formatPaiseToRupees(totalApprovedOtPayPaise)}
          </div>
        </div>
      </div>

      <!-- Calculations Table -->
      <div style="background: var(--bg-surface); border: 1px solid var(--border-default); border-radius: var(--radius-md); overflow-x: auto;">
        <table style="width: 100%; border-collapse: collapse; text-align: left; font-size: 13px;">
          <thead>
            <tr style="background: #f8fafc; border-bottom: 2px solid var(--border-default); font-size: 11px; text-transform: uppercase; color: var(--text-secondary); font-weight: 700;">
              <th style="padding: 12px 14px;">Employee</th>
              <th style="padding: 12px 14px;">Attendance Breakdown</th>
              <th style="padding: 12px 14px;">Earned Basic</th>
              <th style="padding: 12px 14px;">Earned Allowances</th>
              <th style="padding: 12px 14px;">Approved OT Pay</th>
              <th style="padding: 12px 14px;">Total Gross Pay</th>
              <th style="padding: 12px 14px;">Status</th>
            </tr>
          </thead>
          <tbody>
            ${rowsHtml}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

/**
 * Operations Statutory PF and ESIC Calculation Breakdown View (Day 33)
 * Demonstrates authoritative backend PF/ESIC computation with integer paise accuracy,
 * employer/employee split, EPS statutory capping, and Rule 57 rounding.
 */
export function renderStatutoryBreakdownView(options: StatutoryBreakdownViewOptions): string {
  const { period, summary, calculations } = options;

  const monthNames = [
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December",
  ];
  const monthName = monthNames[period.periodMonth - 1] || `Month ${period.periodMonth}`;

  const rowsHtml = calculations.length === 0
    ? `<tr><td colspan="8" style="padding: 32px; text-align: center; color: var(--text-secondary);">No statutory calculations recorded for this period.</td></tr>`
    : calculations.map((c) => {
        // PF details
        const pfHtml = c.pf.eligible
          ? `
            <div>
              <div style="font-weight: 700; color: var(--primary);">
                ${formatPaiseToRupees(c.pf.employeePaise)}
              </div>
              <div style="font-size: 11px; color: var(--text-secondary);">
                12% on ${formatPaiseToRupees(c.pf.pfWagesPaise)}
              </div>
            </div>
          `
          : `<span class="vd-badge" style="font-size: 10px;">EXEMPT</span>`;

        // Employer PF split
        const pfEmployerHtml = c.pf.eligible
          ? `
            <div>
              <div style="font-weight: 700; color: #1e293b;">
                ${formatPaiseToRupees(c.pf.employerPaise)}
              </div>
              <div style="font-size: 10px; color: var(--text-secondary); margin-top: 2px;">
                EPS: ${formatPaiseToRupees(c.pf.employerEpsPaise)} | EPF: ${formatPaiseToRupees(c.pf.employerEpfPaise)}
              </div>
              <div style="font-size: 10px; color: var(--text-secondary);">
                EDLI: ${formatPaiseToRupees(c.pf.employerEdliPaise)} | Admin: ${formatPaiseToRupees(c.pf.adminChargesPaise)}
              </div>
            </div>
          `
          : `<span style="font-size: 11px; color: var(--text-secondary);">&mdash;</span>`;

        // ESIC details
        let esicHtml = "";
        let esicEmployerHtml = "";
        if (!c.esic.eligible) {
          esicHtml = `
            <div>
              <span class="vd-badge" style="font-size: 10px;">EXEMPT</span>
              <div style="font-size: 10px; color: var(--text-secondary); margin-top: 2px;">
                ${c.esic.ineligibilityReason || "WAGE_CEILING_EXCEEDED"}
              </div>
            </div>
          `;
          esicEmployerHtml = `<span style="font-size: 11px; color: var(--text-secondary);">&mdash;</span>`;
        } else if (c.esic.isDailyWageExempt || (c.esic.employeePaise === 0 && c.esic.employerPaise > 0)) {
          esicHtml = `
            <div>
              <span class="vd-badge vd-badge-warning" style="font-size: 10px;">DAILY WAGE &le; ₹176</span>
              <div style="font-weight: 700; color: #15803d; margin-top: 2px;">₹0.00 (Exempt)</div>
            </div>
          `;
          esicEmployerHtml = `
            <div>
              <div style="font-weight: 700; color: #1e293b;">
                ${formatPaiseToRupees(c.esic.employerPaise)}
              </div>
              <div style="font-size: 10px; color: var(--text-secondary);">
                3.25% on ${formatPaiseToRupees(c.esic.esicWagesPaise)}
              </div>
            </div>
          `;
        } else {
          esicHtml = `
            <div>
              <div style="font-weight: 700; color: #b45309;">
                ${formatPaiseToRupees(c.esic.employeePaise)}
              </div>
              <div style="font-size: 11px; color: var(--text-secondary);">
                0.75% on ${formatPaiseToRupees(c.esic.esicWagesPaise)}
              </div>
            </div>
          `;
          esicEmployerHtml = `
            <div>
              <div style="font-weight: 700; color: #1e293b;">
                ${formatPaiseToRupees(c.esic.employerPaise)}
              </div>
              <div style="font-size: 10px; color: var(--text-secondary);">
                3.25% on ${formatPaiseToRupees(c.esic.esicWagesPaise)}
              </div>
            </div>
          `;
        }

        const ptHtml = c.pt?.eligible
          ? `
            <div>
              <div style="font-weight: 700; color: #4338ca;">
                ${formatPaiseToRupees(c.ptPaise || 0)}
              </div>
              <div style="font-size: 11px; color: var(--text-secondary);">
                ${c.pt.state || "GUJARAT"}
              </div>
            </div>
          `
          : `<span class="vd-badge" style="font-size: 10px;">EXEMPT</span>`;

        const lwfHtml = c.lwf?.eligible
          ? `
            <div>
              <div style="font-weight: 700; color: #0284c7;">
                ${formatPaiseToRupees(c.lwfEmployeePaise || 0)}
              </div>
              <div style="font-size: 10px; color: var(--text-secondary);">
                Empr: ${formatPaiseToRupees(c.lwfEmployerPaise || 0)}
              </div>
            </div>
          `
          : `<span class="vd-badge" style="font-size: 10px;">EXEMPT</span>`;

        const bonusHtml = c.bonus?.eligible
          ? `
            <div>
              <div style="font-weight: 700; color: #059669;">
                +${formatPaiseToRupees(c.bonusPaise || 0)}
              </div>
              <div style="font-size: 10px; color: var(--text-secondary);">
                ${c.bonus.bonusPercent}% statutory
              </div>
            </div>
          `
          : `<span style="font-size: 11px; color: var(--text-secondary);">&mdash;</span>`;

        return `
          <tr style="border-bottom: 1px solid var(--border-default);">
            <td style="padding: 12px 14px;">
              <div style="font-weight: 700; color: var(--text-primary);">${c.fullName || "Worker"}</div>
              <div style="font-size: 11px; font-family: monospace; color: var(--text-secondary);">${c.employeeCode || c.employeeId}</div>
              <div style="font-size: 11px; color: var(--primary);">${c.trade || "Skilled"}</div>
            </td>
            <td style="padding: 12px 14px;">
              <div style="font-size: 13px; font-weight: 700; color: var(--text-primary);">
                ${formatPaiseToRupees(c.grossEarningsPaise)}
              </div>
              ${c.otPayPaise > 0 ? `<div style="font-size: 11px; color: #b45309;">Incl. ${formatPaiseToRupees(c.otPayPaise)} OT</div>` : ""}
            </td>
            <td style="padding: 12px 14px;">
              ${pfHtml}
            </td>
            <td style="padding: 12px 14px;">
              ${pfEmployerHtml}
            </td>
            <td style="padding: 12px 14px;">
              ${esicHtml}
            </td>
            <td style="padding: 12px 14px;">
              ${esicEmployerHtml}
            </td>
            <td style="padding: 12px 14px;">
              ${ptHtml}
            </td>
            <td style="padding: 12px 14px;">
              ${lwfHtml}
            </td>
            <td style="padding: 12px 14px;">
              ${bonusHtml}
            </td>
            <td style="padding: 12px 14px;">
              <div style="font-size: 14px; font-weight: 800; color: #15803d;">
                ${formatPaiseToRupees(c.netSalaryPaise)}
              </div>
              <div style="font-size: 11px; color: #dc2626;">
                -${formatPaiseToRupees(c.totalEmployeeDeductionsPaise)} deductions
              </div>
            </td>
            <td style="padding: 12px 14px;">
              <span class="vd-badge vd-badge-success" style="font-size: 10px; font-weight: 700;">${c.status || "CALCULATED"}</span>
            </td>
          </tr>
        `;
      }).join("");

  return `
    <div class="vd-page-container" style="padding: 24px;">
      <!-- Page Header -->
      <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 24px;">
        <div>
          <h1 style="font-size: 24px; font-weight: 800; margin: 0 0 4px 0; color: var(--text-primary);">
            Statutory PF & ESIC Engine: ${monthName} ${period.periodYear}
          </h1>
          <p style="margin: 0; color: var(--text-secondary); font-size: 14px;">
            Authoritative computation for ${period.startDate} to ${period.endDate}. Integer paise precision, PF, ESIC, State PT Slabs, LWF, and Bonus Act 1965.
          </p>
        </div>
        <div style="display: flex; gap: 8px;">
          <button onclick="window.handleRecalculateStatutory()" class="vd-btn vd-btn-primary" style="padding: 8px 16px; font-size: 13px;">
            ⚡ Recalculate Period
          </button>
        </div>
      </div>

      <!-- Statutory Compliance & Legal Reference Callout -->
      <div style="background: #eff6ff; border: 1px solid #bfdbfe; border-radius: var(--radius-md); padding: 16px 20px; margin-bottom: 24px; display: flex; gap: 14px; align-items: flex-start;">
        <span style="font-size: 24px; line-height: 1;">⚖️</span>
        <div>
          <div style="font-weight: 800; font-size: 14px; color: #1e40af; margin-bottom: 4px;">
            Statutory Compliance Baselines &bull; Central & State Acts
          </div>
          <div style="font-size: 12px; color: #1e3a8a; line-height: 1.5;">
            <strong>EPF Act 1952:</strong> 12.0% employee share on basic wages (capped at ₹15,000 / 1,500,000 paise). Employer contribution 12.0% (EPS capped at ₹1,250, EPF balance, EDLI 0.50%, Admin 0.50%).<br/>
            <strong>ESI Act 1948:</strong> Threshold ₹21,000 strictly excludes overtime. 0.75% employee + 3.25% employer, rounded up under Rule 57.<br/>
            <strong>Professional Tax (PT):</strong> State slab evaluations (Gujarat ₹200 > ₹12k; Maharashtra ₹175/₹200 with Feb ₹300 adjustment; Karnataka ₹200 &ge; ₹15k).<br/>
            <strong>Labour Welfare Fund & Bonus:</strong> LWF half-yearly rates (June/Dec) + Payment of Bonus Act 1965 (8.33% on min ₹7,000 wage ceiling with 30-day eligibility).
          </div>
        </div>
      </div>

      <!-- Stat Cards -->
      <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 16px; margin-bottom: 24px;">
        <div style="background: var(--bg-surface); border: 1px solid var(--border-default); border-radius: var(--radius-md); padding: 16px;">
          <div style="font-size: 11px; font-weight: 700; text-transform: uppercase; color: var(--primary);">PF Employee (12%)</div>
          <div style="font-size: 22px; font-weight: 800; margin-top: 4px; color: var(--primary);">
            ${formatPaiseToRupees(summary.pf.totalEmployeePaise)}
          </div>
          <div style="font-size: 11px; color: var(--text-secondary); margin-top: 4px;">
            Base: ${formatPaiseToRupees(summary.pf.totalWagesPaise)}
          </div>
        </div>

        <div style="background: var(--bg-surface); border: 1px solid var(--border-default); border-radius: var(--radius-md); padding: 16px;">
          <div style="font-size: 11px; font-weight: 700; text-transform: uppercase; color: #b45309;">ESIC Total</div>
          <div style="font-size: 22px; font-weight: 800; margin-top: 4px; color: #b45309;">
            ${formatPaiseToRupees(summary.esic.totalEmployeePaise + summary.esic.totalEmployerPaise)}
          </div>
          <div style="font-size: 11px; color: var(--text-secondary); margin-top: 4px;">
            Emp: ${formatPaiseToRupees(summary.esic.totalEmployeePaise)}
          </div>
        </div>

        <div style="background: var(--bg-surface); border: 1px solid var(--border-default); border-radius: var(--radius-md); padding: 16px;">
          <div style="font-size: 11px; font-weight: 700; text-transform: uppercase; color: #4338ca;">Professional Tax (PT)</div>
          <div style="font-size: 22px; font-weight: 800; margin-top: 4px; color: #4338ca;">
            ${formatPaiseToRupees(summary.pt?.totalDeductionPaise || 0)}
          </div>
          <div style="font-size: 11px; color: var(--text-secondary); margin-top: 4px;">
            ${summary.pt?.totalEligibleEmployees || 0} Eligible Workers
          </div>
        </div>

        <div style="background: var(--bg-surface); border: 1px solid var(--border-default); border-radius: var(--radius-md); padding: 16px;">
          <div style="font-size: 11px; font-weight: 700; text-transform: uppercase; color: #0284c7;">Labour Welfare Fund</div>
          <div style="font-size: 22px; font-weight: 800; margin-top: 4px; color: #0284c7;">
            ${formatPaiseToRupees((summary.lwf?.totalEmployeePaise || 0) + (summary.lwf?.totalEmployerPaise || 0))}
          </div>
          <div style="font-size: 11px; color: var(--text-secondary); margin-top: 4px;">
            Emp: ${formatPaiseToRupees(summary.lwf?.totalEmployeePaise || 0)}
          </div>
        </div>

        <div style="background: var(--bg-surface); border: 1px solid var(--border-default); border-radius: var(--radius-md); padding: 16px;">
          <div style="font-size: 11px; font-weight: 700; text-transform: uppercase; color: #15803d;">Total Net Disbursal</div>
          <div style="font-size: 22px; font-weight: 900; margin-top: 4px; color: #15803d;">
            ${formatPaiseToRupees(summary.totalNetSalaryPaise)}
          </div>
          <div style="font-size: 11px; color: var(--text-secondary); margin-top: 4px;">
            ${summary.totalEmployeesCalculated} Workers Processed
          </div>
        </div>
      </div>

      <!-- Statutory Calculations Table -->
      <div style="background: var(--bg-surface); border: 1px solid var(--border-default); border-radius: var(--radius-md); overflow-x: auto;">
        <table style="width: 100%; border-collapse: collapse; text-align: left; font-size: 13px;">
          <thead>
            <tr style="background: #f8fafc; border-bottom: 2px solid var(--border-default); font-size: 11px; text-transform: uppercase; color: var(--text-secondary); font-weight: 700;">
              <th style="padding: 12px 14px;">Employee</th>
              <th style="padding: 12px 14px;">Earned Gross</th>
              <th style="padding: 12px 14px;">PF Emp (12%)</th>
              <th style="padding: 12px 14px;">PF Empr Split</th>
              <th style="padding: 12px 14px;">ESIC Emp (0.75%)</th>
              <th style="padding: 12px 14px;">ESIC Empr (3.25%)</th>
              <th style="padding: 12px 14px;">PT Deduct</th>
              <th style="padding: 12px 14px;">LWF (Emp/Empr)</th>
              <th style="padding: 12px 14px;">Bonus Accrual</th>
              <th style="padding: 12px 14px;">Net Take-Home</th>
              <th style="padding: 12px 14px;">Status</th>
            </tr>
          </thead>
          <tbody>
            ${rowsHtml}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

export interface PayrollRegisterViewOptions {
  run: {
    id: string;
    status: string;
    periodMonth: number;
    periodYear: number;
    startDate: string;
    endDate: string;
    totalEmployees?: number | null;
    totalGrossPaise?: number | null;
    totalDeductionsPaise?: number | null;
    totalNetPaise?: number | null;
    initiatedByUserId?: string | null;
    approvedByUserId?: string | null;
    rejectionReason?: string | null;
  };
  entries: Array<{
    payslipId: string;
    employeeCode: string;
    fullName: string;
    trade: string;
    bankAccountNumber: string;
    bankIfscCode: string | null;
    pan: string;
    uan: string;
    payableDays: number;
    basicEarnedPaise: number;
    hraEarnedPaise: number;
    otPayPaise: number;
    bonusPaise: number;
    grossEarningsPaise: number;
    pfEmployeePaise: number;
    esicEmployeePaise: number;
    ptPaise: number;
    lwfEmployeePaise: number;
    advancesDeductionPaise: number;
    otherDeductionsPaise: number;
    totalDeductionsPaise: number;
    netPayablePaise: number;
    pfEmployerPaise: number;
    esicEmployerPaise: number;
    lwfEmployerPaise: number;
    totalEmployerCostPaise: number;
    totalCtcPaise: number;
  }>;
  isOpsUser: boolean;
}

/**
 * Renders the authoritative Ops/Client Payroll Register View
 */
export function renderPayrollRegisterView(options: PayrollRegisterViewOptions): string {
  const { run, entries, isOpsUser } = options;

  const statusBadge =
    run.status === "LOCKED"
      ? `<span class="vd-badge" style="background: #166534; color: #fff; padding: 4px 10px; border-radius: 9999px; font-weight: 700; font-size: 11px;">🔒 LOCKED</span>`
      : run.status === "FINALIZED"
      ? `<span class="vd-badge" style="background: #1e40af; color: #fff; padding: 4px 10px; border-radius: 9999px; font-weight: 700; font-size: 11px;">✓ FINALIZED</span>`
      : run.status === "PENDING_APPROVAL"
      ? `<span class="vd-badge" style="background: #b45309; color: #fff; padding: 4px 10px; border-radius: 9999px; font-weight: 700; font-size: 11px;">⏳ PENDING CHECKER APPROVAL</span>`
      : run.status === "REJECTED"
      ? `<span class="vd-badge" style="background: #991b1b; color: #fff; padding: 4px 10px; border-radius: 9999px; font-weight: 700; font-size: 11px;">✕ REJECTED</span>`
      : `<span class="vd-badge" style="background: #4b5563; color: #fff; padding: 4px 10px; border-radius: 9999px; font-weight: 700; font-size: 11px;">📝 DRAFT</span>`;

  const rejectionAlert = run.rejectionReason
    ? `<div style="margin-bottom: 20px; padding: 14px 18px; background: #fef2f2; border: 1px solid #fecaca; border-radius: var(--radius-md); color: #991b1b; font-size: 13px;">
        <strong>Checker Rejection Reason:</strong> ${run.rejectionReason}
       </div>`
    : "";

  let actionButtonsHtml = "";
  if (isOpsUser) {
    if (run.status === "DRAFT") {
      actionButtonsHtml = `
        <button onclick="window.submitForApproval('${run.id}')" class="vd-button vd-button-primary" style="padding: 8px 16px; font-weight: 700;">
          Submit for Checker Approval
        </button>
      `;
    } else if (run.status === "PENDING_APPROVAL") {
      actionButtonsHtml = `
        <button onclick="window.approveAndFinalize('${run.id}')" class="vd-button vd-button-success" style="padding: 8px 16px; font-weight: 700; background: #15803d; color: white;">
          ✓ Approve & Finalize (Checker)
        </button>
        <button onclick="window.promptRejectRun('${run.id}')" class="vd-button" style="padding: 8px 16px; font-weight: 700; background: #dc2626; color: white; margin-left: 8px;">
          ✕ Reject Run
        </button>
      `;
    } else if (run.status === "FINALIZED") {
      actionButtonsHtml = `
        <button onclick="window.lockRun('${run.id}')" class="vd-button" style="padding: 8px 16px; font-weight: 700; background: #0f172a; color: white;">
          🔒 Lock Payroll
        </button>
        <a href="/api/v1/payroll/runs/${run.id}/bank-export" class="vd-button vd-button-secondary" style="padding: 8px 16px; font-weight: 700; margin-left: 8px; text-decoration: none;">
          Export NEFT CSV
        </a>
      `;
    }
  }

  const rowsHtml = entries.map((e) => `
    <tr style="border-bottom: 1px solid var(--border-default); hover: background: #f8fafc;">
      <td style="padding: 10px 14px;">
        <div style="font-weight: 700;">${e.fullName}</div>
        <div style="font-size: 11px; color: var(--text-secondary);">${e.employeeCode} · ${e.trade}</div>
      </td>
      <td style="padding: 10px 14px; font-family: monospace; font-size: 11px;">
        <div>${e.bankAccountNumber}</div>
        <div style="color: var(--text-secondary);">${e.bankIfscCode || "—"}</div>
      </td>
      <td style="padding: 10px 14px; text-align: center; font-weight: 700;">${e.payableDays}</td>
      <td style="padding: 10px 14px; text-align: right; font-weight: 700; color: #1e40af;">
        ${formatPaiseToRupees(e.grossEarningsPaise)}
      </td>
      <td style="padding: 10px 14px; text-align: right;">${formatPaiseToRupees(e.pfEmployeePaise)}</td>
      <td style="padding: 10px 14px; text-align: right;">${formatPaiseToRupees(e.esicEmployeePaise)}</td>
      <td style="padding: 10px 14px; text-align: right;">${formatPaiseToRupees(e.ptPaise)}</td>
      <td style="padding: 10px 14px; text-align: right;">${formatPaiseToRupees(e.advancesDeductionPaise)}</td>
      <td style="padding: 10px 14px; text-align: right; font-weight: 700; color: #b91c1c;">
        ${formatPaiseToRupees(e.totalDeductionsPaise)}
      </td>
      <td style="padding: 10px 14px; text-align: right; font-weight: 800; color: #15803d; font-size: 14px;">
        ${formatPaiseToRupees(e.netPayablePaise)}
      </td>
      <td style="padding: 10px 14px; text-align: right; color: var(--text-secondary);">
        ${formatPaiseToRupees(e.totalEmployerCostPaise)}
      </td>
      <td style="padding: 10px 14px; text-align: center;">
        <a href="/api/v1/payroll/payslips/${e.payslipId}/html" target="_blank" class="vd-link" style="font-size: 11px; font-weight: 700;">
          Payslip ↗
        </a>
      </td>
    </tr>
  `).join("");

  return `
    <div class="vd-page-container" style="padding: 24px; max-width: 1400px; margin: 0 auto;">
      <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 20px;">
        <div>
          <div style="display: flex; align-items: center; gap: 10px;">
            <h1 style="font-size: 24px; font-weight: 800; margin: 0; color: var(--text-primary);">
              Payroll Register & Audit Ledger
            </h1>
            ${statusBadge}
          </div>
          <p style="margin: 4px 0 0 0; color: var(--text-secondary); font-size: 14px;">
            Period: ${run.periodMonth}/${run.periodYear} (${run.startDate} to ${run.endDate}) · Authoritative Backend Records
          </p>
        </div>
        <div>
          ${actionButtonsHtml}
        </div>
      </div>

      ${rejectionAlert}

      <!-- KPI Summary Cards -->
      <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 14px; margin-bottom: 20px;">
        <div style="background: var(--bg-surface); border: 1px solid var(--border-default); border-radius: var(--radius-md); padding: 16px;">
          <div style="font-size: 11px; font-weight: 700; text-transform: uppercase; color: var(--text-secondary);">Headcount</div>
          <div style="font-size: 24px; font-weight: 800; margin-top: 4px;">${entries.length} Workers</div>
        </div>
        <div style="background: var(--bg-surface); border: 1px solid var(--border-default); border-radius: var(--radius-md); padding: 16px;">
          <div style="font-size: 11px; font-weight: 700; text-transform: uppercase; color: #1e40af;">Total Gross Wages</div>
          <div style="font-size: 24px; font-weight: 800; margin-top: 4px; color: #1e40af;">
            ${formatPaiseToRupees(run.totalGrossPaise || 0)}
          </div>
        </div>
        <div style="background: var(--bg-surface); border: 1px solid var(--border-default); border-radius: var(--radius-md); padding: 16px;">
          <div style="font-size: 11px; font-weight: 700; text-transform: uppercase; color: #b91c1c;">Total Deductions</div>
          <div style="font-size: 24px; font-weight: 800; margin-top: 4px; color: #b91c1c;">
            ${formatPaiseToRupees(run.totalDeductionsPaise || 0)}
          </div>
        </div>
        <div style="background: var(--bg-surface); border: 1px solid var(--border-default); border-radius: var(--radius-md); padding: 16px;">
          <div style="font-size: 11px; font-weight: 700; text-transform: uppercase; color: #15803d;">Total Net Payout</div>
          <div style="font-size: 24px; font-weight: 900; margin-top: 4px; color: #15803d;">
            ${formatPaiseToRupees(run.totalNetPaise || 0)}
          </div>
        </div>
      </div>

      <!-- Full Table -->
      <div style="background: var(--bg-surface); border: 1px solid var(--border-default); border-radius: var(--radius-md); overflow-x: auto;">
        <table style="width: 100%; border-collapse: collapse; text-align: left; font-size: 13px;">
          <thead>
            <tr style="background: #f8fafc; border-bottom: 2px solid var(--border-default); font-size: 11px; text-transform: uppercase; color: var(--text-secondary); font-weight: 700;">
              <th style="padding: 12px 14px;">Employee</th>
              <th style="padding: 12px 14px;">Bank & IFSC</th>
              <th style="padding: 12px 14px; text-align: center;">Days</th>
              <th style="padding: 12px 14px; text-align: right;">Gross Pay</th>
              <th style="padding: 12px 14px; text-align: right;">PF (12%)</th>
              <th style="padding: 12px 14px; text-align: right;">ESIC (0.75%)</th>
              <th style="padding: 12px 14px; text-align: right;">PT</th>
              <th style="padding: 12px 14px; text-align: right;">Advances</th>
              <th style="padding: 12px 14px; text-align: right;">Total Deduct</th>
              <th style="padding: 12px 14px; text-align: right;">Net Pay</th>
              <th style="padding: 12px 14px; text-align: right;">ER Liab</th>
              <th style="padding: 12px 14px; text-align: center;">Action</th>
            </tr>
          </thead>
          <tbody>
            ${rowsHtml}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

