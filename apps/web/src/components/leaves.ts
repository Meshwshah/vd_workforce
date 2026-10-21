/**
 * VD Workforce - Operations Leave Approval Queue & Decision UI
 * Day 29 Implementation: Ops leave queue, decisions (Approve/Reject),
 * paid/unpaid indicators, and attendance/payroll impact visibility.
 */

import { LeaveRequestRecord, SystemRole } from "@vd/shared";
import { WebAppContext } from "../types";
import {
  renderBreadcrumbs,
  renderPageHeader,
  renderPageContainer,
} from "./layout";
import {
  renderTableToolbar,
  renderSearchField,
  renderFilterSelect,
} from "./data-table";
import { renderStatusBadge } from "./badges";
import { renderStatCard } from "./cards";
import { renderModal, renderAlert } from "./feedback";
import { renderSkeletonTable } from "./loading";
import { renderForbiddenState } from "./states";

export interface OpsLeaveQueuePageOptions {
  leaveRequests: LeaveRequestRecord[];
  total: number;
  page: number;
  limit: number;
  search?: string;
  statusFilter?: string;
  leaveTypeFilter?: string;
  isLoading?: boolean;
  errorMessage?: string | null;
}

export function renderOpsLeaveQueueView(
  ctx: WebAppContext,
  options: OpsLeaveQueuePageOptions,
): string {
  if (!ctx.user || ctx.user.roleName !== SystemRole.OPS) {
    return renderForbiddenState(
      "You do not have authorization to access the Operations Leave Approval Queue.",
    );
  }

  // 1. Breadcrumbs
  const breadcrumbsHtml = renderBreadcrumbs([
    { label: "Home", href: "/ops" },
    { label: "Workforce Operations", href: "/ops/attendance" },
    { label: "Leave Approval Queue" },
  ]);

  // 2. Page Header
  const headerHtml = renderPageHeader(
    "Leave Approval Queue & Decision Hub",
    "Review employee leave submissions, evaluate statutory leave quotas, and authorize paid vs unpaid leaves prior to attendance auto-marking and payroll finalization.",
  );

  const alertHtml = options.errorMessage
    ? renderAlert({
        variant: "danger",
        title: "Leave Error",
        message: options.errorMessage,
        dismissible: true,
      })
    : "";

  // 3. KPI Stat Cards
  const totalCount = options.total;
  const pendingCount = options.leaveRequests.filter((r) => r.status === "PENDING").length;
  const approvedCount = options.leaveRequests.filter((r) => r.status === "APPROVED").length;
  const unpaidCount = options.leaveRequests.filter((r) => !r.isPaid || r.leaveType === "UNPAID").length;

  const kpisHtml = `
    <div class="vd-stat-grid" style="display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 16px; margin-bottom: 24px;">
      ${renderStatCard({
        title: "Total Leave Applications",
        value: totalCount.toString(),
        subtitle: "Submissions across sites",
        icon: "📋",
      })}
      ${renderStatCard({
        title: "Pending Approval",
        value: pendingCount.toString(),
        subtitle: "Awaiting supervisor action",
        icon: "⏳",
      })}
      ${renderStatCard({
        title: "Approved Leaves",
        value: approvedCount.toString(),
        subtitle: "Authorised for payroll",
        icon: "✅",
      })}
      ${renderStatCard({
        title: "Unpaid / LOP Applications",
        value: unpaidCount.toString(),
        subtitle: "Loss of pay exclusions",
        icon: "⚠️",
      })}
    </div>
  `;

  // 4. Filters Toolbar
  const searchInputHtml = renderSearchField(
    "leave-search",
    "Search worker name, code, trade, or reason...",
    options.search || "",
  );

  const statusFilterHtml = renderFilterSelect(
    "leave-status-filter",
    "Status",
    [
      { value: "ALL", label: "All Statuses" },
      { value: "PENDING", label: "Pending Approval" },
      { value: "APPROVED", label: "Approved" },
      { value: "REJECTED", label: "Rejected" },
      { value: "CANCELLED", label: "Cancelled" },
    ],
    options.statusFilter || "ALL",
  );

  const typeFilterHtml = renderFilterSelect(
    "leave-type-filter",
    "Leave Type",
    [
      { value: "ALL", label: "All Types" },
      { value: "CASUAL", label: "Casual Leave (Paid)" },
      { value: "SICK", label: "Sick Leave (Paid)" },
      { value: "EARNED", label: "Earned Leave (Paid)" },
      { value: "UNPAID", label: "Loss of Pay (Unpaid)" },
    ],
    options.leaveTypeFilter || "ALL",
  );

  const toolbarHtml = renderTableToolbar(
    searchInputHtml,
    `<div style="display: flex; gap: 8px;">${statusFilterHtml}${typeFilterHtml}</div>`,
    `<button type="button" class="vd-btn vd-btn-outline" onclick="window.location.reload()">🔄 Refresh</button>`,
  );

  // 5. Data Table or Empty/Loading State
  let tableContent = "";

  if (options.isLoading) {
    tableContent = renderSkeletonTable(5, 6);
  } else if (options.leaveRequests.length === 0) {
    tableContent = `
      <div style="padding: 48px; text-align: center; background: var(--bg-surface); border: 1px solid var(--border-default); border-radius: var(--radius-md);">
        <div style="font-size: 32px; margin-bottom: 8px;">🌴</div>
        <div style="font-weight: 600; color: var(--text-primary); margin-bottom: 4px;">No Leave Applications Found</div>
        <div style="font-size: 13px; color: var(--text-secondary);">There are currently no leave requests matching the active filter criteria.</div>
      </div>
    `;
  } else {
    const rowsHtml = options.leaveRequests
      .map((r) => {
        const isPaidBadge = r.isPaid
          ? `<span class="vd-badge vd-badge-success" style="font-size: 10px; padding: 2px 6px;">PAID LEAVE</span>`
          : `<span class="vd-badge vd-badge-secondary" style="font-size: 10px; padding: 2px 6px;">UNPAID (LOP)</span>`;

        let actionCell = "—";
        if (r.status === "PENDING") {
          actionCell = `
            <div style="display: flex; gap: 6px;">
              <button 
                type="button" 
                class="vd-btn vd-btn-primary" 
                style="padding: 4px 8px; font-size: 11px;"
                onclick="window.vdLeave && window.vdLeave.openApproveModal('${r.id}', '${r.employeeName || "Worker"}', '${r.daysCount}', '${r.leaveType}')"
              >
                Approve
              </button>
              <button 
                type="button" 
                class="vd-btn vd-btn-outline" 
                style="padding: 4px 8px; font-size: 11px; color: #dc2626; border-color: #fca5a5;"
                onclick="window.vdLeave && window.vdLeave.openRejectModal('${r.id}', '${r.employeeName || "Worker"}')"
              >
                Reject
              </button>
            </div>
          `;
        } else if (r.status === "APPROVED") {
          actionCell = `<span style="font-size: 11px; color: #16a34a; font-weight: 600;">✓ Approved</span>`;
        } else if (r.status === "REJECTED") {
          actionCell = `<span style="font-size: 11px; color: #dc2626;" title="${r.rejectionReason || ""}">✕ Rejected: ${r.rejectionReason || "Declined"}</span>`;
        } else if (r.status === "CANCELLED") {
          actionCell = `<span style="font-size: 11px; color: #64748b;">Cancelled</span>`;
        }

        return `
          <tr style="border-bottom: 1px solid var(--border-default);">
            <td style="padding: 12px 16px;">
              <div style="font-weight: 700; color: var(--text-primary);">${r.employeeName || "Worker"}</div>
              <div style="font-size: 11px; font-family: monospace; color: var(--text-secondary);">${r.employeeCode || r.employeeId}</div>
            </td>
            <td style="padding: 12px 16px;">
              <div style="font-weight: 600; font-size: 13px;">${r.leaveType}</div>
              <div style="margin-top: 4px;">${isPaidBadge}</div>
            </td>
            <td style="padding: 12px 16px;">
              <div style="font-size: 13px; font-weight: 600;">
                ${r.startDate === r.endDate ? r.startDate : `${r.startDate} ➔ ${r.endDate}`}
              </div>
              <div style="font-size: 11px; color: var(--text-secondary); margin-top: 2px;">
                ${r.daysCount} day${r.daysCount > 1 ? "s" : ""}
              </div>
            </td>
            <td style="padding: 12px 16px; font-size: 12px; color: var(--text-secondary); max-width: 250px;">
              <div style="overflow: hidden; text-overflow: ellipsis; white-space: nowrap;" title="${r.reason}">
                ${r.reason}
              </div>
            </td>
            <td style="padding: 12px 16px;">
              ${renderStatusBadge(r.status)}
            </td>
            <td style="padding: 12px 16px;">
              ${actionCell}
            </td>
          </tr>
        `;
      })
      .join("");

    tableContent = `
      <div style="background: var(--bg-surface); border: 1px solid var(--border-default); border-radius: var(--radius-md); overflow-x: auto;">
        <table style="width: 100%; border-collapse: collapse; text-align: left; font-size: 13px;">
          <thead>
            <tr style="background: #f8fafc; border-bottom: 2px solid var(--border-default); font-size: 11px; text-transform: uppercase; color: var(--text-secondary); font-weight: 700;">
              <th style="padding: 12px 16px;">Worker</th>
              <th style="padding: 12px 16px;">Leave Type</th>
              <th style="padding: 12px 16px;">Period & Duration</th>
              <th style="padding: 12px 16px;">Reason</th>
              <th style="padding: 12px 16px;">Status</th>
              <th style="padding: 12px 16px;">Decision Actions</th>
            </tr>
          </thead>
          <tbody>
            ${rowsHtml}
          </tbody>
        </table>
        <div style="padding: 12px 16px; border-top: 1px solid var(--border-default); display: flex; justify-content: space-between; align-items: center; font-size: 12px; color: var(--text-secondary);">
          <div>Showing <strong>${options.leaveRequests.length}</strong> of <strong>${options.total}</strong> application(s)</div>
          <div>Page ${options.page} of ${Math.ceil(options.total / options.limit) || 1}</div>
        </div>
      </div>
    `;
  }

  // 6. Modals
  const approveModalHtml = renderLeaveApprovalModal();
  const rejectModalHtml = renderLeaveRejectionModal();

  return renderPageContainer(
    breadcrumbsHtml +
      alertHtml +
      headerHtml +
      kpisHtml +
      toolbarHtml +
      tableContent +
      approveModalHtml +
      rejectModalHtml,
  );
}

export function renderLeaveApprovalModal(): string {
  const formHtml = `
    <form id="vd-approve-leave-form" onsubmit="event.preventDefault(); window.vdLeave && window.vdLeave.submitApproveForm();">
      <input type="hidden" id="vd-approve-leave-id" />
      <div style="display: flex; flex-direction: column; gap: 14px;">
        <div style="background: #f0fdf4; border: 1px solid #bbf7d0; border-radius: 6px; padding: 12px;">
          <div style="font-size: 13px; font-weight: 600; color: #15803d;" id="vd-approve-leave-worker-title">Worker Leave Request</div>
          <div style="font-size: 12px; color: #166534; margin-top: 4px;" id="vd-approve-leave-meta">Application Details</div>
        </div>

        <div style="font-size: 12px; color: #64748b; line-height: 1.5;">
          Approving this leave will:
          <ul style="margin: 4px 0 0 16px; padding: 0;">
            <li>Deduct days from the employee's annual leave balance</li>
            <li>Instruct the attendance engine to auto-mark <strong>ON_LEAVE</strong> on scheduled dates</li>
            <li>Maintain paid status for statutory payable-days payroll calculation</li>
          </ul>
        </div>

        <div style="display: flex; justify-content: flex-end; gap: 8px; margin-top: 8px;">
          <button 
            type="button" 
            class="vd-btn vd-btn-outline" 
            onclick="document.getElementById('vd-modal-approve-leave').style.display='none'"
          >
            Cancel
          </button>
          <button type="submit" class="vd-btn vd-btn-primary" style="background: #16a34a; border-color: #16a34a;">
            Confirm & Authorize Leave
          </button>
        </div>
      </div>
    </form>
  `;

  return renderModal({
    id: "vd-modal-approve-leave",
    title: "Authorize Employee Leave",
    bodyHtml: formHtml,
  });
}

export function renderLeaveRejectionModal(): string {
  const formHtml = `
    <form id="vd-reject-leave-form" onsubmit="event.preventDefault(); window.vdLeave && window.vdLeave.submitRejectForm();">
      <input type="hidden" id="vd-reject-leave-id" />
      <div style="display: flex; flex-direction: column; gap: 14px;">
        <div style="background: #fef2f2; border: 1px solid #fecaca; border-radius: 6px; padding: 12px;">
          <div style="font-size: 13px; font-weight: 600; color: #b91c1c;" id="vd-reject-leave-worker-title">Disqualify Leave Request</div>
          <div style="font-size: 12px; color: #991b1b; margin-top: 4px;">
            Rejection restores reserved balance to the employee and prevents automatic absence waiver.
          </div>
        </div>

        <div>
          <label style="display: block; font-size: 13px; font-weight: 600; margin-bottom: 6px;">
            Mandatory Rejection Reason <span style="color: red;">*</span>
          </label>
          <textarea 
            id="vd-reject-leave-reason" 
            class="vd-input" 
            rows="3" 
            required
            minlength="3"
            maxlength="500"
            placeholder="State operational reason for declining leave (e.g. Critical customer delivery schedule)..."
            style="width: 100%;"
          ></textarea>
        </div>

        <div style="display: flex; justify-content: flex-end; gap: 8px; margin-top: 8px;">
          <button 
            type="button" 
            class="vd-btn vd-btn-outline" 
            onclick="document.getElementById('vd-modal-reject-leave').style.display='none'"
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
    id: "vd-modal-reject-leave",
    title: "Reject Leave Request",
    bodyHtml: formHtml,
  });
}
