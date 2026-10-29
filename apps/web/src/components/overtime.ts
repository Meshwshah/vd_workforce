/**
 * VD Workforce - Overtime Calculation & Approval Queue UI Components
 * Day 17 & Day 18 Implementation: Overtime calculation engine, eligibility rules,
 * integer paise financial display, client/ops approval queues, and batch actions.
 */

import {
  OvertimeRecord,
  SystemRole,
} from "@vd/shared";
import { formatPaiseToRupees } from "./sensitive";
import { WebAppContext } from "../types";
import {
  renderBreadcrumbs,
  renderPageHeader,
  renderPageContainer,
  renderContentSection,
} from "./layout";
import {
  renderDataTable,
  renderTableToolbar,
  renderSearchField,
  renderFilterSelect,
  renderPagination,
  DataTableColumn,
} from "./data-table";
import { renderStatusBadge } from "./badges";
import { renderStatCard } from "./cards";
import { renderModal, renderAlert } from "./feedback";
import { renderSkeletonTable } from "./loading";
import { renderForbiddenState } from "./states";

export interface OvertimeManagementPageOptions {
  overtimeRequests: OvertimeRecord[];
  total: number;
  page: number;
  limit: number;
  search?: string;
  clientFilter?: string;
  statusFilter?: string;
  siteFilter?: string;
  startDate?: string;
  endDate?: string;
  sortBy?: string;
  sortOrder?: string;
  isLoading?: boolean;
  errorMessage?: string | null;
  selectedRequest?: OvertimeRecord | null;
  clientsList?: { id: string; name: string }[];
  sitesList?: { id: string; name: string; clientId: string }[];
  employeesList?: { id: string; employeeCode: string; name: string; trade: string }[];
}

export function renderOvertimeManagementView(
  ctx: WebAppContext,
  options: OvertimeManagementPageOptions,
): string {
  // Authorization check: OPS or CLIENT
  if (!ctx.user || (ctx.user.roleName !== SystemRole.OPS && ctx.user.roleName !== SystemRole.CLIENT)) {
    return renderForbiddenState(
      "You do not have authorization to access the Overtime Management & Verification Hub.",
    );
  }

  const isOps = ctx.user.roleName === SystemRole.OPS;

  // 1. Breadcrumbs
  const breadcrumbsHtml = renderBreadcrumbs([
    { label: "Home", href: isOps ? "/ops" : "/client" },
    { label: "Workforce Operations", href: isOps ? "/ops/overtime" : "/client/overtime" },
    { label: "Overtime Hub" },
  ]);

  // 2. Page Header
  const headerActionsHtml = isOps
    ? `
    <div style="display: flex; gap: 8px; flex-wrap: wrap;">
      <button 
        type="button" 
        class="vd-btn vd-btn-secondary" 
        id="vd-btn-batch-approve-ot"
        onclick="window.vdOvertime && window.vdOvertime.openBatchModal()"
        style="display: inline-flex; align-items: center; gap: 8px;"
      >
        <span>⚡ Batch Approve Verified</span>
      </button>
      <button 
        type="button" 
        class="vd-btn vd-btn-primary" 
        id="vd-btn-calculate-ot"
        onclick="window.vdOvertime && window.vdOvertime.openCalculateModal()"
        style="display: inline-flex; align-items: center; gap: 8px;"
      >
        <span>⏱️ Calculate Overtime</span>
      </button>
    </div>
  `
    : `
    <div style="display: flex; gap: 8px; flex-wrap: wrap;">
      <button 
        type="button" 
        class="vd-btn vd-btn-primary" 
        id="vd-btn-batch-approve-ot"
        onclick="window.vdOvertime && window.vdOvertime.openBatchModal()"
        style="display: inline-flex; align-items: center; gap: 8px;"
      >
        <span>⚡ Approve Verified OT</span>
      </button>
    </div>
  `;

  const headerHtml = renderPageHeader(
    isOps ? "Overtime Verification & Calculation Hub" : "Corporate Overtime Approval Inbox",
    isOps
      ? "Automated daily excess work calculation, threshold checks, statutory 2.0x multipliers, and pre-payroll approval queues."
      : "Verify and approve overtime hours claimed at your worksites prior to monthly billing and payroll finalization.",
    headerActionsHtml,
  );

  // 3. KPI Metric Cards
  const totalCount = options.total;
  const pendingCount = options.overtimeRequests.filter((r) => r.status === "PENDING").length;
  const approvedCount = options.overtimeRequests.filter((r) => r.status === "APPROVED").length;
  const totalApprovedHours = options.overtimeRequests
    .filter((r) => r.status === "APPROVED")
    .reduce((acc, r) => acc + (typeof r.otHours === "number" ? r.otHours : ((r as any).actualOvertimeHours || (r.otMinutes ? r.otMinutes / 60 : 0))), 0);
  const totalEstimatedCostPaise = options.overtimeRequests
    .filter((r) => r.status === "APPROVED")
    .reduce((acc, r) => acc + (r.estimatedPayPaise || (r as any).totalPayablePaise || 0), 0);

  const kpisHtml = `
    <div class="vd-stat-grid" style="display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 16px; margin-bottom: 24px;">
      ${renderStatCard({
        title: "Total OT Requests",
        value: totalCount.toString(),
        subtitle: "Claims in active period",
        icon: "⏱️",
      })}
      ${renderStatCard({
        title: "Pending Approval",
        value: pendingCount.toString(),
        subtitle: "Awaiting supervisor sign-off",
        icon: "⏳",
      })}
      ${renderStatCard({
        title: "Approved Hours",
        value: `${totalApprovedHours.toFixed(1)} hrs`,
        subtitle: `${approvedCount} requests approved`,
        icon: "✅",
      })}
      ${renderStatCard({
        title: "Approved OT Billing",
        value: formatPaiseToRupees(totalEstimatedCostPaise),
        subtitle: "Guaranteed integer paise",
        icon: "💰",
      })}
    </div>
  `;

  // 4. Search & Filters Toolbar
  const searchInputHtml = renderSearchField(
    "ot-search",
    "Search worker name, code, trade, or notes...",
    options.search || "",
  );

  const statusFilterHtml = renderFilterSelect(
    "ot-status-filter",
    "Status",
    [
      { value: "ALL", label: "All Statuses" },
      { value: "PENDING", label: "Pending Approval" },
      { value: "APPROVED", label: "Approved" },
      { value: "REJECTED", label: "Rejected" },
    ],
    options.statusFilter || "ALL",
  );

  const clientFilterHtml = isOps && options.clientsList
    ? renderFilterSelect(
        "ot-client-filter",
        "Client",
        [
          { value: "ALL", label: "All Clients" },
          ...options.clientsList.map((c) => ({ value: c.id, label: c.name })),
        ],
        options.clientFilter || "ALL",
      )
    : "";

  const toolbarHtml = renderTableToolbar(
    searchInputHtml,
    `<div style="display: flex; gap: 8px;">${statusFilterHtml}${clientFilterHtml}</div>`,
    `<button type="button" class="vd-btn vd-btn-outline" onclick="window.location.reload()">🔄 Refresh</button>`,
  );

  // 5. Data Table Definition
  const columns: DataTableColumn<OvertimeRecord>[] = [
    {
      key: "employee",
      header: "Employee",
      render: (r) => `
        <div style="display: flex; flex-direction: column;">
          <span style="font-weight: 600; color: var(--vd-color-text-primary, #0f172a);">
            ${r.employeeName || "Worker " + r.employeeId.slice(0, 8)}
          </span>
          <span style="font-size: 11px; font-family: monospace; color: var(--vd-color-text-muted, #64748b);">
            ${r.employeeCode || "EMP-" + r.employeeId.slice(0, 6)} • ${r.employeeTrade || "Associate"}
          </span>
        </div>
      `,
    },
    {
      key: "assignment",
      header: "Client & Worksite",
      render: (r) => `
        <div style="display: flex; flex-direction: column;">
          <span style="font-weight: 500;">${r.clientCompanyName || "Client Company"}</span>
          <span style="font-size: 11px; color: var(--vd-color-text-muted, #64748b);">
            📍 ${r.siteName || "Main Facility"}
          </span>
        </div>
      `,
    },
    {
      key: "overtimeDate",
      header: "OT Date",
      render: (r) => `
        <span style="font-family: monospace; font-size: 12px; font-weight: 600;">
          ${r.overtimeDate}
        </span>
      `,
    },
    {
      key: "hours",
      header: "Claimed Hours",
      render: (r) => {
        const anyR = r as any;
        const hoursNum = typeof r.otHours === "number" ? r.otHours : (anyR.actualOvertimeHours || (r.otMinutes ? r.otMinutes / 60 : 0));
        const minsNum = typeof r.otMinutes === "number" ? r.otMinutes : (anyR.plannedMinutes || Math.round(hoursNum * 60));
        return `
        <div style="display: flex; flex-direction: column;">
          <span style="font-weight: 700; font-family: monospace; color: #1e293b;">
            ${hoursNum.toFixed(2)} hrs
          </span>
          <span style="font-size: 11px; color: var(--vd-color-text-muted, #64748b);">
            (${minsNum} mins net excess)
          </span>
        </div>
      `;
      },
    },
    {
      key: "rate",
      header: "Statutory Rate",
      render: (r) => `
        <div style="display: flex; flex-direction: column;">
          <span style="font-weight: 600; font-family: monospace;">
            ${formatPaiseToRupees(r.hourlyRatePaise)}/hr
          </span>
          <span style="font-size: 11px; color: var(--vd-color-primary, #2563eb); font-weight: 600;">
            ${r.rateMultiplier}x multiplier
          </span>
        </div>
      `,
    },
    {
      key: "estimatedCost",
      header: "Calculated Pay",
      render: (r) => `
        <span style="font-weight: 700; font-family: monospace; color: #059669;">
          ${formatPaiseToRupees(r.estimatedPayPaise)}
        </span>
      `,
    },
    {
      key: "status",
      header: "Status",
      render: (r) => renderStatusBadge(r.status),
    },
    {
      key: "actions",
      header: "Actions",
      render: (r) => {
        if (r.status === "PENDING") {
          return `
            <div style="display: flex; gap: 6px;">
              <button 
                type="button" 
                class="vd-btn vd-btn-primary" 
                style="padding: 4px 8px; font-size: 11px;"
                onclick="window.vdOvertime && window.vdOvertime.openApproveModal('${r.id}', '${r.employeeName || "Worker"}', '${r.otHours}', '${r.overtimeDate}')"
              >
                Approve
              </button>
              <button 
                type="button" 
                class="vd-btn vd-btn-outline" 
                style="padding: 4px 8px; font-size: 11px; color: #dc2626; border-color: #fca5a5;"
                onclick="window.vdOvertime && window.vdOvertime.openRejectModal('${r.id}', '${r.employeeName || "Worker"}')"
              >
                Reject
              </button>
            </div>
          `;
        }
        return `
          <button 
            type="button" 
            class="vd-btn vd-btn-ghost" 
            style="padding: 4px 8px; font-size: 11px;"
            onclick="window.vdOvertime && window.vdOvertime.openDetailsModal('${r.id}')"
          >
            Details
          </button>
        `;
      },
    },
  ];

  let contentHtml = "";
  if (options.isLoading) {
    contentHtml = renderSkeletonTable(5, 7);
  } else if (options.overtimeRequests.length === 0) {
    contentHtml = `
      <div style="text-align: center; padding: 48px 24px; background: white; border: 1px solid var(--vd-color-border, #e2e8f0); border-radius: 8px;">
        <div style="font-size: 36px; margin-bottom: 12px;">⏱️</div>
        <h3 style="margin: 0 0 8px 0; color: var(--vd-color-text-primary, #0f172a);">No Overtime Records Found</h3>
        <p style="color: var(--vd-color-text-secondary, #64748b); max-width: 440px; margin: 0 auto 16px auto;">
          ${options.search || (options.statusFilter && options.statusFilter !== "ALL")
            ? "No overtime records match the active filter criteria. Try adjusting your filters."
            : "No overtime records have been calculated for this cycle yet. Trigger calculation when attendance is consolidated."}
        </p>
        ${isOps ? `
          <button 
            type="button" 
            class="vd-btn vd-btn-primary" 
            onclick="window.vdOvertime && window.vdOvertime.openCalculateModal()"
          >
            <span>⏱️ Calculate Overtime</span>
          </button>
        ` : ""}
      </div>
    `;
  } else {
    const tableHtml = renderDataTable(columns, options.overtimeRequests);
    const totalPages = Math.ceil(options.total / options.limit) || 1;
    const paginationHtml = renderPagination(
      options.page,
      totalPages,
      options.total,
      options.limit,
    );
    contentHtml = tableHtml + paginationHtml;
  }

  const tableSectionHtml = renderContentSection(
    "Overtime Verification Register",
    toolbarHtml + contentHtml,
    "Calculated and submitted overtime hours subject to client supervisor verification",
  );

  // Modals
  const calculateModalHtml = isOps
    ? renderCalculateOvertimeModal(options.employeesList || [])
    : "";
  const approveModalHtml = renderOvertimeApprovalModal();
  const rejectModalHtml = renderOvertimeRejectionModal();
  const batchApproveModalHtml = renderBatchOvertimeApprovalModal();
  const detailsModalHtml = renderOvertimeDetailsModal();

  const errorAlertHtml = options.errorMessage
    ? renderAlert({
        variant: "danger",
        title: "Overtime Error",
        message: options.errorMessage,
        dismissible: true,
      })
    : "";

  return renderPageContainer(`
    ${breadcrumbsHtml}
    ${errorAlertHtml}
    ${headerHtml}
    ${kpisHtml}
    ${tableSectionHtml}
    ${calculateModalHtml}
    ${approveModalHtml}
    ${rejectModalHtml}
    ${batchApproveModalHtml}
    ${detailsModalHtml}
  `);
}

/**
 * Renders modal for viewing complete overtime details and statutory breakdown.
 */
export function renderOvertimeDetailsModal(): string {
  const body = `
    <div id="vd-overtime-details-modal-body" style="display: flex; flex-direction: column; gap: 16px;">
      <div style="text-align: center; color: var(--text-secondary); padding: 24px;">Loading details...</div>
    </div>
  `;
  return renderModal({
    id: "vd-modal-overtime-details",
    title: "Overtime Claim Breakdown & Statutory Audit",
    bodyHtml: body,
    maxWidth: "600px",
  });
}

/**
 * Renders modal for calculating overtime on an employee attendance record.
 */
export function renderCalculateOvertimeModal(
  employees: { id: string; employeeCode: string; name: string; trade: string }[],
): string {
  const employeeOptions = employees
    .map(
      (e) => `<option value="${e.id}">${e.name} (${e.employeeCode} • ${e.trade})</option>`,
    )
    .join("");

  const formBody = `
    <form id="vd-calculate-ot-form" onsubmit="event.preventDefault(); window.vdOvertime && window.vdOvertime.submitCalculateForm();">
      <div style="display: flex; flex-direction: column; gap: 16px;">
        <div>
          <label style="display: block; font-size: 13px; font-weight: 600; margin-bottom: 6px;">
            Target Employee <span style="color: red;">*</span>
          </label>
          <select id="vd-ot-emp-id" class="vd-input" required style="width: 100%;">
            <option value="">Select Employee...</option>
            ${employeeOptions}
          </select>
        </div>

        <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 12px;">
          <div>
            <label style="display: block; font-size: 13px; font-weight: 600; margin-bottom: 6px;">
              Overtime Date <span style="color: red;">*</span>
            </label>
            <input 
              type="date" 
              id="vd-ot-date" 
              class="vd-input" 
              required 
              value="${new Date().toISOString().split("T")[0]}"
              style="width: 100%;"
            />
          </div>
          <div>
            <label style="display: block; font-size: 13px; font-weight: 600; margin-bottom: 6px;">
              Actual Work Duration (Minutes) <span style="color: red;">*</span>
            </label>
            <input 
              type="number" 
              id="vd-ot-actual-minutes" 
              class="vd-input" 
              placeholder="e.g. 630" 
              min="30"
              max="1440"
              required 
              style="width: 100%;"
            />
          </div>
        </div>

        <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 12px;">
          <div>
            <label style="display: block; font-size: 13px; font-weight: 600; margin-bottom: 6px;">
              Scheduled Shift Work Minutes
            </label>
            <input 
              type="number" 
              id="vd-ot-scheduled-minutes" 
              class="vd-input" 
              value="480" 
              min="60"
              max="720"
              style="width: 100%;"
            />
            <div style="font-size: 11px; color: var(--vd-color-text-muted, #94a3b8); margin-top: 4px;">
              Standard net 8 hours = 480 minutes.
            </div>
          </div>
          <div>
            <label style="display: block; font-size: 13px; font-weight: 600; margin-bottom: 6px;">
              Rate Multiplier
            </label>
            <select id="vd-ot-multiplier" class="vd-input" style="width: 100%;">
              <option value="2.0" selected>2.0x (Factories Act Standard)</option>
              <option value="1.5">1.5x (Client Specific SLA)</option>
              <option value="1.0">1.0x (Single Hourly Wage)</option>
            </select>
          </div>
        </div>

        <div>
          <label style="display: block; font-size: 13px; font-weight: 600; margin-bottom: 6px;">
            Operational Remarks / Reason
          </label>
          <textarea 
            id="vd-ot-notes" 
            class="vd-input" 
            rows="2" 
            placeholder="e.g. Extended assembly run to complete export shipment..."
            style="width: 100%;"
          ></textarea>
        </div>

        <div style="display: flex; justify-content: flex-end; gap: 8px; margin-top: 12px;">
          <button 
            type="button" 
            class="vd-btn vd-btn-outline" 
            onclick="document.getElementById('vd-modal-calculate-ot').style.display='none'"
          >
            Cancel
          </button>
          <button type="submit" class="vd-btn vd-btn-primary">
            Compute & Record OT
          </button>
        </div>
      </div>
    </form>
  `;

  return renderModal({
    id: "vd-modal-calculate-ot",
    title: "Calculate Daily Employee Overtime",
    bodyHtml: formBody,
    maxWidth: "580px",
  });
}

/**
 * Renders modal for approving an overtime request.
 */
export function renderOvertimeApprovalModal(): string {
  const formBody = `
    <form id="vd-approve-ot-form" onsubmit="event.preventDefault(); window.vdOvertime && window.vdOvertime.submitApproveForm();">
      <input type="hidden" id="vd-approve-ot-id" />
      <div style="display: flex; flex-direction: column; gap: 14px;">
        <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px; padding: 12px;">
          <div style="font-size: 13px; font-weight: 600;" id="vd-approve-ot-worker-title">Worker Name</div>
          <div style="font-size: 12px; color: #64748b; margin-top: 4px;" id="vd-approve-ot-meta">Claim Details</div>
        </div>

        <div>
          <label style="display: block; font-size: 13px; font-weight: 600; margin-bottom: 6px;">
            Verified Overtime Hours
          </label>
          <input 
            type="number" 
            step="0.25" 
            id="vd-approve-ot-hours" 
            class="vd-input" 
            required 
            style="width: 100%;"
          />
          <div style="font-size: 11px; color: #64748b; margin-top: 4px;">
            Supervisor may adjust verified billable OT hours if actual approved duration differed.
          </div>
        </div>

        <div>
          <label style="display: block; font-size: 13px; font-weight: 600; margin-bottom: 6px;">
            Approval Notes (Optional)
          </label>
          <textarea 
            id="vd-approve-ot-notes" 
            class="vd-input" 
            rows="2" 
            placeholder="Verified against shop-floor log..."
            style="width: 100%;"
          ></textarea>
        </div>

        <div style="display: flex; justify-content: flex-end; gap: 8px; margin-top: 8px;">
          <button 
            type="button" 
            class="vd-btn vd-btn-outline" 
            onclick="document.getElementById('vd-modal-approve-ot').style.display='none'"
          >
            Cancel
          </button>
          <button type="submit" class="vd-btn vd-btn-primary">
            Confirm & Sign-Off OT
          </button>
        </div>
      </div>
    </form>
  `;

  return renderModal({
    id: "vd-modal-approve-ot",
    title: "Approve Overtime Claim",
    bodyHtml: formBody,
    maxWidth: "500px",
  });
}

/**
 * Renders modal for rejecting an overtime claim.
 */
export function renderOvertimeRejectionModal(): string {
  const formBody = `
    <form id="vd-reject-ot-form" onsubmit="event.preventDefault(); window.vdOvertime && window.vdOvertime.submitRejectForm();">
      <input type="hidden" id="vd-reject-ot-id" />
      <div style="display: flex; flex-direction: column; gap: 14px;">
        <div style="background: #fef2f2; border: 1px solid #fecaca; border-radius: 6px; padding: 12px;">
          <div style="font-size: 13px; font-weight: 600; color: #b91c1c;" id="vd-reject-ot-worker-title">Disqualify Overtime Claim</div>
          <div style="font-size: 12px; color: #991b1b; margin-top: 4px;">
            Rejection prevents this overtime entry from being included in client invoices or payroll disbursements.
          </div>
        </div>

        <div>
          <label style="display: block; font-size: 13px; font-weight: 600; margin-bottom: 6px;">
            Mandatory Rejection Reason <span style="color: red;">*</span>
          </label>
          <textarea 
            id="vd-reject-ot-reason" 
            class="vd-input" 
            rows="3" 
            required
            minlength="3"
            maxlength="500"
            placeholder="Provide explicit operational reason for rejection (e.g. Unauthorized stay on shop floor after shift end)..."
            style="width: 100%;"
          ></textarea>
        </div>

        <div style="display: flex; justify-content: flex-end; gap: 8px; margin-top: 8px;">
          <button 
            type="button" 
            class="vd-btn vd-btn-outline" 
            onclick="document.getElementById('vd-modal-reject-ot').style.display='none'"
          >
            Cancel
          </button>
          <button type="submit" class="vd-btn vd-btn-primary" style="background: #dc2626; border-color: #dc2626;">
            Confirm Rejection
          </button>
        </div>
      </div>
    </form>
  `;

  return renderModal({
    id: "vd-modal-reject-ot",
    title: "Reject Overtime Claim",
    bodyHtml: formBody,
    maxWidth: "500px",
  });
}

/**
 * Renders modal for batch approving verified overtime claims.
 */
export function renderBatchOvertimeApprovalModal(): string {
  const formBody = `
    <form id="vd-batch-approve-ot-form" onsubmit="event.preventDefault(); window.vdOvertime && window.vdOvertime.submitBatchApproveForm();">
      <div style="display: flex; flex-direction: column; gap: 14px;">
        <div style="background: #eff6ff; border: 1px solid #bfdbfe; border-radius: 6px; padding: 14px;">
          <div style="font-weight: 600; font-size: 13px; color: #1e40af;">⚡ Bulk Overtime Verification</div>
          <div style="font-size: 12px; color: #1e3a8a; margin-top: 4px;">
            You are about to sign off all pending verified overtime claims across selected active worksites for this pay cycle.
          </div>
        </div>

        <div>
          <label style="display: block; font-size: 13px; font-weight: 600; margin-bottom: 6px;">
            Supervisor Sign-off Remarks
          </label>
          <textarea 
            id="vd-batch-ot-notes" 
            class="vd-input" 
            rows="2" 
            placeholder="Batch sign-off after biometric roster reconciliation..."
            style="width: 100%;"
          ></textarea>
        </div>

        <div style="display: flex; justify-content: flex-end; gap: 8px; margin-top: 8px;">
          <button 
            type="button" 
            class="vd-btn vd-btn-outline" 
            onclick="document.getElementById('vd-modal-batch-approve-ot').style.display='none'"
          >
            Cancel
          </button>
          <button type="submit" class="vd-btn vd-btn-primary">
            Sign Off All Verified OT
          </button>
        </div>
      </div>
    </form>
  `;

  return renderModal({
    id: "vd-modal-batch-approve-ot",
    title: "Batch Approve Verified Overtime",
    bodyHtml: formBody,
    maxWidth: "520px",
  });
}
