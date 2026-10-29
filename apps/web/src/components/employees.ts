/**
 * VD Workforce - Employee Master Directory & Employment History UI
 * Day 15 & Day 16 Implementation: Searchable lifelong employee master,
 * profile dossier, statutory PII masking, and multi-client employment history timeline.
 */

import {
  EmployeeRecord,
  EmployeeDeploymentTimelineItem,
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
import {
  renderMaskedAadhaar,
  renderMaskedPan,
  renderMaskedBankAccount,
  renderMaskedPhone,
  renderMaskedEmail,
} from "./sensitive";
import { renderForbiddenState } from "./states";

export interface EmployeeMasterPageOptions {
  employees: EmployeeRecord[];
  total: number;
  page: number;
  limit: number;
  search?: string;
  statusFilter?: string;
  tradeFilter?: string;
  sortBy?: string;
  sortOrder?: string;
  isLoading?: boolean;
  errorMessage?: string | null;
  selectedEmployee?: EmployeeRecord | null;
  selectedTimeline?: EmployeeDeploymentTimelineItem[] | null;
}

export function renderEmployeeMasterView(
  ctx: WebAppContext,
  options: EmployeeMasterPageOptions,
): string {
  if (!ctx.user || ctx.user.roleName !== SystemRole.OPS) {
    return renderForbiddenState(
      "You do not have administrative authorization to access the Employee Master Directory.",
    );
  }

  // 1. Breadcrumbs
  const breadcrumbsHtml = renderBreadcrumbs([
    { label: "Home", href: "/ops" },
    { label: "Workforce Management", href: "/ops/employees" },
    { label: "Employee Master" },
  ]);

  // 2. Page Header
  const headerHtml = renderPageHeader(
    "Employee Master Directory",
    "Comprehensive lifelong repository of all workers ever employed by VD Workforce. Independent of client deployment assignments.",
  );

  // 3. KPI Metrics
  const totalCount = options.total;
  const activeCount = options.employees.filter(
    (e) => e.employmentStatus === "ACTIVE",
  ).length;
  const probationCount = options.employees.filter(
    (e) => e.employmentStatus === "PROBATION",
  ).length;
  const currentlyDeployedCount = options.employees.filter(
    (e) => Boolean(e.currentDeployment),
  ).length;

  const kpisHtml = `
    <div class="vd-stat-grid" style="display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 16px; margin-bottom: 24px;">
      ${renderStatCard({ title: "Total Lifelong Master", value: totalCount.toString(), subtitle: "All employees ever registered", icon: "👥" })}
      ${renderStatCard({ title: "Active Workforce", value: activeCount.toString(), subtitle: "Legally employed", icon: "✅" })}
      ${renderStatCard({ title: "On Probation", value: probationCount.toString(), subtitle: "Initial evaluation period", icon: "⏳" })}
      ${renderStatCard({ title: "Currently Deployed", value: currentlyDeployedCount.toString(), subtitle: "Active on client sites", icon: "🏢" })}
    </div>
  `;

  // 4. Search & Filters Toolbar
  const searchInputHtml = renderSearchField(
    "vd-employee-search",
    "Search by employee code, full name, or phone...",
    options.search || "",
  );

  const statusFilterHtml = renderFilterSelect(
    "vd-employee-status-filter",
    "Employment Status",
    [
      { value: "ALL", label: "All Statuses" },
      { value: "ACTIVE", label: "Active" },
      { value: "PROBATION", label: "Probation" },
      { value: "SUSPENDED", label: "Suspended" },
      { value: "RESIGNED", label: "Resigned" },
      { value: "TERMINATED", label: "Terminated" },
    ],
    options.statusFilter || "ALL",
  );

  const sortValue = `${options.sortBy || "createdAt"}:${options.sortOrder || "desc"}`;
  const sortSelectHtml = renderFilterSelect(
    "vd-employee-sort-select",
    "Sort By",
    [
      { value: "createdAt:desc", label: "Recently Created" },
      { value: "fullName:asc", label: "Name (A–Z)" },
      { value: "employeeCode:asc", label: "Employee Code" },
      { value: "experienceYears:desc", label: "Experience (High to Low)" },
    ],
    sortValue,
  );

  const resetFiltersBtn = `
    <button 
      type="button" 
      class="vd-btn vd-btn-outline" 
      id="vd-btn-reset-employee-filters"
      onclick="window.vdEmployees && window.vdEmployees.resetFilters()"
      style="white-space: nowrap;"
    >
      <span>✕ Reset Filters</span>
    </button>
  `;

  const toolbarHtml = renderTableToolbar(
    searchInputHtml,
    `${statusFilterHtml} ${sortSelectHtml} ${resetFiltersBtn}`,
  );

  // 5. Data Table Definition
  const columns: DataTableColumn<EmployeeRecord>[] = [
    {
      key: "employeeCode",
      header: "Employee Code",
      render: (e: EmployeeRecord) => `
        <span class="vd-badge vd-badge-secondary" style="font-family: monospace; font-weight: 700; font-size: 13px;">
          ${e.employeeCode}
        </span>
      `,
    },
    {
      key: "workerDetails",
      header: "Full Name & Trade",
      render: (e: EmployeeRecord) => `
        <div>
          <div style="font-weight: 600; color: var(--vd-color-text-primary, #0f172a);">${e.fullName}</div>
          <div style="font-size: 12px; color: var(--vd-color-text-secondary, #64748b);">
            ${e.trade} (${e.experienceYears} yrs exp)
          </div>
        </div>
      `,
    },
    {
      key: "contact",
      header: "Protected Contact",
      render: (e: EmployeeRecord) => `
        <div style="font-size: 12px;">
          <div>📞 ${renderMaskedPhone(e.phone)}</div>
          ${e.email ? `<div>✉️ ${renderMaskedEmail(e.email)}</div>` : ""}
        </div>
      `,
    },
    {
      key: "deployment",
      header: "Current Deployment",
      render: (e: EmployeeRecord) => {
        if (!e.currentDeployment) {
          return `
            <span class="vd-badge" style="background: rgba(148, 163, 184, 0.15); color: #475569; font-size: 11px;">
              ⏸️ Unassigned
            </span>
          `;
        }
        return `
          <div style="font-size: 12px;">
            <div style="font-weight: 600; color: var(--vd-color-primary, #0284c7);">
              🏢 ${e.currentDeployment.clientCompanyName || "Client"}
            </div>
            <div style="color: var(--vd-color-text-secondary, #64748b);">
              📍 ${e.currentDeployment.siteName || "Site"} (${e.currentDeployment.startDate})
            </div>
          </div>
        `;
      },
    },
    {
      key: "status",
      header: "Employment Status",
      render: (e: EmployeeRecord) => renderStatusBadge(e.employmentStatus),
    },
    {
      key: "actions",
      header: "Actions",
      align: "right",
      render: (e: EmployeeRecord) => `
        <div style="display: flex; gap: 6px; justify-content: flex-end;">
          <button 
            type="button" 
            class="vd-btn vd-btn-outline vd-btn-sm" 
            onclick="window.vdEmployees && window.vdEmployees.viewDossier('${e.id}')"
            title="View complete worker dossier"
          >
            👤 Dossier
          </button>
          <button 
            type="button" 
            class="vd-btn vd-btn-outline vd-btn-sm" 
            onclick="window.vdEmployees && window.vdEmployees.viewTimeline('${e.id}')"
            title="View multi-client employment history timeline"
          >
            📜 Timeline
          </button>
        </div>
      `,
    },
  ];

  let contentHtml = "";
  if (options.isLoading) {
    contentHtml = renderSkeletonTable(5, 5);
  } else if (options.employees.length === 0) {
    contentHtml = `
      <div style="text-align: center; padding: 48px 24px; background: white; border: 1px solid var(--vd-color-border, #e2e8f0); border-radius: 8px;">
        <div style="font-size: 36px; margin-bottom: 12px;">👥</div>
        <h3 style="margin: 0 0 8px 0; color: var(--vd-color-text-primary, #0f172a);">No Employees Found</h3>
        <p style="color: var(--vd-color-text-secondary, #64748b); max-width: 440px; margin: 0 auto 16px auto;">
          ${options.search || (options.statusFilter && options.statusFilter !== "ALL")
            ? "No employees match your search criteria. Try resetting filters."
            : "No employees exist in the Employee Master. Complete onboarding of selected candidates to generate employee master records."}
        </p>
      </div>
    `;
  } else {
    const tableHtml = renderDataTable(columns, options.employees);
    const totalPages = Math.ceil(options.total / options.limit) || 1;
    const paginationHtml = renderPagination(
      options.page,
      totalPages,
      options.total,
      options.limit,
    );

    contentHtml = `
      ${tableHtml}
      ${paginationHtml}
    `;
  }

  const tableSectionHtml = renderContentSection(
    "Lifelong Workforce Master Roster",
    `${toolbarHtml} ${contentHtml}`,
  );

  const errorAlertHtml = options.errorMessage
    ? renderAlert({
        variant: "danger",
        title: "Employee Master Error",
        message: options.errorMessage,
        dismissible: true,
      })
    : "";

  const fallbackEmp: EmployeeRecord = options.selectedEmployee || options.employees[0] || ({
    id: "emp-001",
    employeeCode: "VDWF-2026-0042",
    candidateId: "cand-001",
    fullName: "Anand Verma",
    phone: "9823011111",
    email: "anand.verma@example.com",
    dateOfBirth: "1998-05-12",
    gender: "MALE",
    address: "Pune, Maharashtra",
    qualification: "Diploma in Mechanical Engineering",
    trade: "CNC Operator",
    experienceYears: 4,
    aadhaarReference: "XXXX-XXXX-4589",
    panReference: "ABCDE1234F",
    bankAccountNumber: "XXXXXX5678",
    bankIfscCode: "SBIN0001234",
    bankName: "State Bank of India",
    uanReference: "100904561234",
    esicReference: "31245678901234567",
    employmentStatus: "ACTIVE",
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  } as any);

  const dossierModalHtml = `
    <div id="vd-employee-modal-container">
      ${renderEmployeeDossierModal(fallbackEmp, options.selectedTimeline || [])}
    </div>
  `;

  return renderPageContainer(`
    ${breadcrumbsHtml}
    ${errorAlertHtml}
    ${headerHtml}
    ${kpisHtml}
    ${tableSectionHtml}
    ${dossierModalHtml}
  `);
}

/**
 * Renders Employee Dossier Modal with Statutory PII protection and multi-client history
 */
export function renderEmployeeDossierModal(
  employee: EmployeeRecord,
  timeline: EmployeeDeploymentTimelineItem[] = [],
): string {
  const timelineItemsHtml =
    timeline.length === 0
      ? `
        <div style="text-align: center; padding: 24px; background: var(--vd-color-surface-subtle, #f8fafc); border: 1px dashed var(--vd-color-border, #e2e8f0); border-radius: 6px;">
          <div style="font-size: 20px; margin-bottom: 4px;">📭</div>
          <div style="font-size: 13px; color: var(--vd-color-text-secondary, #64748b);">No historical deployments recorded yet.</div>
        </div>
      `
      : timeline
          .map(
            (t, idx) => `
          <div style="display: flex; gap: 14px; position: relative; padding-bottom: ${idx === timeline.length - 1 ? "0" : "20px"};">
            <div style="display: flex; flex-direction: column; align-items: center;">
              <div style="width: 12px; height: 12px; border-radius: 50%; background: ${t.status === "ACTIVE" ? "#0284c7" : "#94a3b8"};"></div>
              ${idx === timeline.length - 1 ? "" : `<div style="width: 2px; flex: 1; background: #e2e8f0; margin-top: 4px;"></div>`}
            </div>
            <div style="flex: 1; font-size: 13px;">
              <div style="display: flex; justify-content: space-between; align-items: center;">
                <span style="font-weight: 600; color: var(--vd-color-text-primary, #0f172a);">${t.clientCompanyName}</span>
                ${renderStatusBadge(t.status)}
              </div>
              <div style="color: var(--vd-color-text-secondary, #64748b); margin-top: 2px;">
                📍 ${t.siteName} • ${t.trade} • ${t.shiftName || "Standard Shift"}
              </div>
              <div style="font-size: 12px; color: var(--vd-color-text-muted, #94a3b8); margin-top: 2px;">
                Tenure: ${t.startDate} → ${t.endDate || "Present"} (${formatPaiseToRupees(t.billingRatePaise)} / ${t.billingCycle.toLowerCase()})
              </div>
              ${t.notes ? `<div style="font-size: 11px; background: #f1f5f9; padding: 4px 8px; border-radius: 4px; margin-top: 4px; color: #475569;">${t.notes}</div>` : ""}
            </div>
          </div>
        `,
          )
          .join("");

  const modalContent = `
    <div style="display: flex; flex-direction: column; gap: 20px;">
      <!-- Employee Profile Header -->
      <div style="display: flex; gap: 16px; align-items: center; border-bottom: 1px solid var(--vd-color-border, #e2e8f0); padding-bottom: 16px;">
        <div style="width: 54px; height: 54px; border-radius: 50%; background: var(--vd-color-primary, #0284c7); color: white; display: flex; align-items: center; justify-content: center; font-size: 22px; font-weight: 700;">
          ${employee.fullName.charAt(0).toUpperCase()}
        </div>
        <div style="flex: 1;">
          <div style="display: flex; align-items: center; gap: 10px;">
            <h3 style="margin: 0; font-size: 18px; color: var(--vd-color-text-primary, #0f172a);">${employee.fullName}</h3>
            <span class="vd-badge vd-badge-secondary" style="font-family: monospace;">${employee.employeeCode}</span>
            ${renderStatusBadge(employee.employmentStatus)}
          </div>
          <div style="font-size: 13px; color: var(--vd-color-text-secondary, #64748b); margin-top: 4px;">
            Trade: <strong>${employee.trade}</strong> • Experience: <strong>${employee.experienceYears} Years</strong>
          </div>
        </div>
      </div>

      <!-- Statutory & Personal Identifiers -->
      <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 14px; font-size: 13px;">
        <div>
          <span style="color: var(--vd-color-text-secondary, #64748b);">Phone:</span>
          <div style="font-weight: 600;">📞 ${renderMaskedPhone(employee.phone)}</div>
        </div>
        <div>
          <span style="color: var(--vd-color-text-secondary, #64748b);">Email:</span>
          <div style="font-weight: 600;">✉️ ${employee.email ? renderMaskedEmail(employee.email) : "—"}</div>
        </div>
        <div>
          <span style="color: var(--vd-color-text-secondary, #64748b);">Aadhaar Reference:</span>
          <div style="font-weight: 600; font-family: monospace;">
            ${employee.aadhaarReference ? `${renderMaskedAadhaar(employee.aadhaarReference)} <span title="Protected PII">🔒</span>` : "—"}
          </div>
        </div>
        <div>
          <span style="color: var(--vd-color-text-secondary, #64748b);">PAN Reference:</span>
          <div style="font-weight: 600; font-family: monospace;">
            ${employee.panReference ? renderMaskedPan(employee.panReference) : "—"}
          </div>
        </div>
        <div>
          <span style="color: var(--vd-color-text-secondary, #64748b);">Bank Account:</span>
          <div style="font-weight: 600; font-family: monospace;">
            ${employee.bankAccountNumber ? renderMaskedBankAccount(employee.bankAccountNumber) : "—"}
          </div>
        </div>
        <div>
          <span style="color: var(--vd-color-text-secondary, #64748b);">UAN (EPF):</span>
          <div style="font-weight: 600; font-family: monospace;">${employee.uanReference || "—"}</div>
        </div>
        <div>
          <span style="color: var(--vd-color-text-secondary, #64748b);">ESIC Reference:</span>
          <div style="font-weight: 600; font-family: monospace;">${employee.esicReference || "—"}</div>
        </div>
      </div>

      <!-- Multi-Client Employment History Timeline -->
      <div>
        <h4 style="margin: 0 0 12px 0; font-size: 14px; color: var(--vd-color-text-primary, #0f172a); border-bottom: 1px solid var(--vd-color-border, #e2e8f0); padding-bottom: 6px;">
          📜 Complete Employment & Deployment Timeline
        </h4>
        <div style="background: var(--vd-color-surface-subtle, #f8fafc); border: 1px solid var(--vd-color-border, #e2e8f0); border-radius: 6px; padding: 16px;">
          ${timelineItemsHtml}
        </div>
      </div>

      <div style="display: flex; justify-content: flex-end; margin-top: 8px;">
        <button 
          type="button" 
          class="vd-btn vd-btn-outline" 
          onclick="document.getElementById('vd-modal-employee-dossier').style.display='none'"
        >
          Close Dossier
        </button>
      </div>
    </div>
  `;

  return renderModal({
    id: "vd-modal-employee-dossier",
    title: "Employee Master Profile & History",
    bodyHtml: modalContent,
    maxWidth: "680px",
  });
}
