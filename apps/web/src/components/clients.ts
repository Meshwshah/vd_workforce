import { ClientCompanyRecord, ClientPortalUserRecord } from "@vd/shared";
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
import {
  renderTextInput,
  renderPhoneInput,
  renderDateInput,
  renderNumberInput,
  renderSelect,
} from "./forms";
import { renderModal, renderAlert } from "./feedback";
import { renderSkeletonTable } from "./loading";
import { formatPaiseToRupees } from "./sensitive";

export interface ClientManagementPageOptions {
  clients: ClientCompanyRecord[];
  total: number;
  page: number;
  limit: number;
  search?: string;
  statusFilter?: string;
  contractStatusFilter?: string;
  isLoading?: boolean;
  errorMessage?: string | null;
}

/**
 * Render complete Client Management operational page.
 * Displays KPI summary, client enterprise table, contract validity, and billing rates.
 */
export function renderClientManagementView(
  _context: WebAppContext,
  options: ClientManagementPageOptions,
): string {
  // Breadcrumbs
  const breadcrumbsHtml = renderBreadcrumbs([
    { label: "Home", href: "/ops" },
    { label: "Clients", href: "/ops/clients" },
    { label: "Management & Contracts" },
  ]);

  // Primary action button
  const pageActions = `
    <button 
      type="button" 
      class="vd-btn vd-btn-primary" 
      id="vd-btn-open-add-client"
      onclick="window.vdClients && window.vdClients.openAddModal()"
      aria-haspopup="dialog"
    >
      <span>+ Add Client</span>
    </button>
  `;

  const headerHtml = renderPageHeader(
    "Client Management",
    "Manage client enterprise accounts, contract terms, SLAs, and client billing rates.",
    pageActions,
  );

  // Error Alert if present
  const errorAlertHtml = options.errorMessage
    ? renderAlert({
        variant: "danger",
        title: "Failed to Load Client Roster",
        message: options.errorMessage,
      })
    : "";

  // KPI Metrics Calculation (strictly database-derived)
  const totalCount = options.total;
  const activeContracts = options.clients.filter(
    (c) => c.contractStatus === "ACTIVE" && c.status === "ACTIVE",
  ).length;
  const expiredOrTerminated = options.clients.filter(
    (c) => c.contractStatus === "EXPIRED" || c.contractStatus === "TERMINATED",
  ).length;

  // Average billing rate calculation
  const totalBillingPaise = options.clients.reduce((acc, c) => acc + (c.billingRatePaise || 0), 0);
  const avgBillingPaise = options.clients.length > 0 ? Math.round(totalBillingPaise / options.clients.length) : 0;

  const kpisHtml = `
    <div class="vd-stat-grid" style="display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 16px; margin-bottom: 24px;">
      ${renderStatCard({
        title: "Total Client Companies",
        value: totalCount.toString(),
        subtitle: "Registered staffing partners",
        icon: "🏢",
      })}
      ${renderStatCard({
        title: "Active Contracts",
        value: activeContracts.toString(),
        subtitle: "Currently valid staffing agreements",
        trend: { direction: "up", text: `${activeContracts} operational` },
        icon: "📋",
      })}
      ${renderStatCard({
        title: "Expired / Terminated",
        value: expiredOrTerminated.toString(),
        subtitle: "Requires renewal or exit review",
        trend: expiredOrTerminated > 0 ? { direction: "down", text: "Action required" } : undefined,
        icon: "⚠️",
      })}
      ${renderStatCard({
        title: "Avg Monthly Rate",
        value: formatPaiseToRupees(avgBillingPaise),
        subtitle: "Across active billing accounts",
        icon: "💰",
      })}
    </div>
  `;

  // Search & Filter Toolbar
  const searchInputHtml = renderSearchField(
    "vd-client-search",
    "Search by company, GSTIN, PAN, or contact...",
    options.search || "",
  );

  const statusFilterHtml = renderFilterSelect(
    "vd-client-status-filter",
    "Account Status",
    [
      { value: "ALL", label: "All Account Statuses" },
      { value: "ACTIVE", label: "Active" },
      { value: "INACTIVE", label: "Inactive" },
      { value: "SUSPENDED", label: "Suspended" },
    ],
    options.statusFilter || "ALL",
  );

  const contractFilterHtml = renderFilterSelect(
    "vd-client-contract-filter",
    "Contract Status",
    [
      { value: "ALL", label: "All Contract Statuses" },
      { value: "ACTIVE", label: "Active Contracts" },
      { value: "DRAFT", label: "Draft Contracts" },
      { value: "EXPIRED", label: "Expired Contracts" },
      { value: "TERMINATED", label: "Terminated Contracts" },
    ],
    options.contractStatusFilter || "ALL",
  );

  const toolbarHtml = renderTableToolbar(
    searchInputHtml,
    statusFilterHtml,
    contractFilterHtml,
  );

  // Table Columns Definition
  const columns: DataTableColumn<ClientCompanyRecord>[] = [
    {
      key: "companyName",
      header: "Company Enterprise",
      sortable: true,
      render: (client: ClientCompanyRecord) => `
        <div class="vd-client-company-cell">
          <div style="font-weight: 600; color: var(--text-primary);">${client.companyName}</div>
          <div style="font-size: 11px; color: var(--text-secondary); display: flex; gap: 8px; margin-top: 2px;">
            ${client.tradeName ? `<span>Trade: ${client.tradeName}</span>` : ""}
            ${client.gstin ? `<span class="vd-mono">GST: ${client.gstin}</span>` : ""}
          </div>
        </div>
      `,
    },
    {
      key: "primaryContactName",
      header: "Primary Contact",
      render: (client: ClientCompanyRecord) => `
        <div>
          <div>${client.primaryContactName || "—"}</div>
          <div style="font-size: 11px; color: var(--text-secondary); margin-top: 2px;" class="vd-mono">
            ${client.primaryContactPhone ? `+91 ${client.primaryContactPhone}` : ""}
          </div>
        </div>
      `,
    },
    {
      key: "contractReference",
      header: "Contract Terms",
      render: (client: ClientCompanyRecord) => `
        <div>
          <div style="display: flex; align-items: center; gap: 6px;">
            <span class="vd-mono font-bold" style="font-size: 12px;">${client.contractReference || "NO-REF"}</span>
            ${renderStatusBadge(client.contractStatus)}
          </div>
          <div style="font-size: 11px; color: var(--text-secondary); margin-top: 2px;">
            ${client.contractStartDate || "—"} &rarr; ${client.contractEndDate || "—"}
          </div>
        </div>
      `,
    },
    {
      key: "billingRatePaise",
      header: "Billing Rate",
      align: "right",
      render: (client: ClientCompanyRecord) => `
        <div style="text-align: right;">
          <div style="font-weight: 700; color: var(--brand-primary); font-family: var(--font-mono);">
            ${formatPaiseToRupees(client.billingRatePaise)}
          </div>
          <div style="font-size: 11px; color: var(--text-secondary); margin-top: 2px;">
            ${client.billingUnit || "MONTHLY_PER_WORKER"} &bull; ${client.paymentTermsDays || 30}d Net
          </div>
        </div>
      `,
    },
    {
      key: "status",
      header: "Status",
      width: "100px",
      align: "center",
      render: (client: ClientCompanyRecord) => renderStatusBadge(client.status),
    },
    {
      key: "actions",
      header: "Actions",
      width: "140px",
      align: "right",
      render: (client: ClientCompanyRecord) => `
        <div style="display: flex; gap: 6px; justify-content: flex-end;">
          <button 
            type="button" 
            class="vd-btn vd-btn-secondary" 
            style="padding: 4px 8px; min-height: 28px; font-size: 11px;"
            onclick="window.vdClients && window.vdClients.openDetailsModal('${client.id}')"
            title="View full client details"
          >
            View
          </button>
          <button 
            type="button" 
            class="vd-btn vd-btn-secondary" 
            style="padding: 4px 8px; min-height: 28px; font-size: 11px;"
            onclick="window.vdClients && window.vdClients.openEditModal('${client.id}')"
            title="Edit company, contract, or billing configuration"
          >
            Edit
          </button>
        </div>
      `,
    },
  ];

  // Table Body / States
  let tableSectionHtml = "";
  if (options.isLoading) {
    tableSectionHtml = renderSkeletonTable(5, 6);
  } else if (options.clients.length === 0) {
    const emptyMsg = options.search
      ? `No client companies match the query "${options.search}". Try refining your search or status filter.`
      : "Get started by adding your first enterprise staffing client company.";
    tableSectionHtml = `
      <div class="vd-card" style="text-align: center; padding: 48px 24px;">
        <div style="font-size: 36px; margin-bottom: 12px;">🏢</div>
        <h3 style="font-size: 16px; font-weight: 700; color: var(--text-primary); margin: 0 0 6px 0;">No Client Companies Found</h3>
        <p style="font-size: 13px; color: var(--text-secondary); max-width: 440px; margin: 0 auto 16px auto;">${emptyMsg}</p>
        <button type="button" class="vd-btn vd-btn-primary" onclick="window.vdClients && window.vdClients.openAddModal()">+ Add Client</button>
      </div>
    `;
  } else {
    const totalPages = Math.ceil(options.total / options.limit) || 1;
    tableSectionHtml = `
      ${renderDataTable(columns, options.clients, { striped: true })}
      ${renderPagination(options.page, totalPages, options.total, options.limit)}
    `;
  }

  const tableCardHtml = renderContentSection(
    "Client Enterprise Accounts",
    toolbarHtml + tableSectionHtml,
  );

  // Modals markup container
  const modalsHtml = `
    ${renderAddClientModal()}
    ${renderEditClientModalPlaceholder()}
    ${renderClientDetailsModalPlaceholder()}
  `;

  const pageContainerHtml = renderPageContainer(
    breadcrumbsHtml + headerHtml + errorAlertHtml + kpisHtml + tableCardHtml + modalsHtml,
  );

  return pageContainerHtml;
}

/**
 * Render Add Client Accessible Modal Dialog
 */
export function renderAddClientModal(): string {
  const formHtml = `
    <form id="vd-add-client-form" onsubmit="event.preventDefault(); window.vdClients && window.vdClients.submitAddForm(this);">
      <div style="display: flex; flex-direction: column; gap: 16px;">
        
        <!-- Section 1: Company Profile -->
        <fieldset style="border: 1px solid var(--border-default); border-radius: var(--radius-md); padding: 16px; margin: 0;">
          <legend style="font-weight: 700; font-size: 13px; color: var(--brand-primary); padding: 0 6px;">1. Company Profile</legend>
          <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 12px;">
            ${renderTextInput({
              id: "add-company-name",
              name: "companyName",
              label: "Company Legal Name",
              placeholder: "e.g. Tata Motors Precision Parts Ltd",
              required: true,
            })}
            ${renderTextInput({
              id: "add-trade-name",
              name: "tradeName",
              label: "Trade Name / Brand (Optional)",
              placeholder: "e.g. Tata Precision",
            })}
            ${renderTextInput({
              id: "add-gstin",
              name: "gstin",
              label: "GSTIN (15 Alphanumeric)",
              placeholder: "e.g. 27AAAAA0000A1Z5",
            })}
            ${renderTextInput({
              id: "add-pan",
              name: "pan",
              label: "Corporate PAN (10 Characters)",
              placeholder: "e.g. AAAAA0000A",
            })}
          </div>
          <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 12px; margin-top: 8px;">
            ${renderTextInput({
              id: "add-contact-name",
              name: "primaryContactName",
              label: "Primary Contact Person",
              placeholder: "e.g. Rajesh Kumar Malhotra",
            })}
            ${renderTextInput({
              id: "add-contact-email",
              name: "primaryContactEmail",
              label: "Official Contact Email",
              type: "email",
              placeholder: "e.g. contact@clientcorp.com",
            })}
            ${renderPhoneInput({
              id: "add-contact-phone",
              name: "primaryContactPhone",
              label: "Contact Mobile (+91)",
              placeholder: "9876543210",
            })}
          </div>
          <div style="margin-top: 8px;">
            ${renderTextInput({
              id: "add-billing-address",
              name: "billingAddress",
              label: "Corporate Billing Address",
              placeholder: "Plot No. 42, MIDC Industrial Area, Pune, Maharashtra",
            })}
          </div>
        </fieldset>

        <!-- Section 2: Contract Terms -->
        <fieldset style="border: 1px solid var(--border-default); border-radius: var(--radius-md); padding: 16px; margin: 0;">
          <legend style="font-weight: 700; font-size: 13px; color: var(--brand-primary); padding: 0 6px;">2. Contract Terms & Agreement</legend>
          <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 12px;">
            ${renderTextInput({
              id: "add-contract-ref",
              name: "contractReference",
              label: "Contract Identifier / Code",
              placeholder: "e.g. CNT-2026-001",
            })}
            ${renderSelect({
              id: "add-contract-status",
              name: "contractStatus",
              label: "Contract Status",
              options: [
                { value: "ACTIVE", label: "Active" },
                { value: "DRAFT", label: "Draft" },
                { value: "EXPIRED", label: "Expired" },
                { value: "TERMINATED", label: "Terminated" },
              ],
              selectedValue: "ACTIVE",
            })}
            ${renderDateInput({
              id: "add-contract-start",
              name: "contractStartDate",
              label: "Contract Start Date",
            })}
            ${renderDateInput({
              id: "add-contract-end",
              name: "contractEndDate",
              label: "Contract End Date",
            })}
          </div>
          <div style="margin-top: 8px;">
            ${renderTextInput({
              id: "add-contract-terms",
              name: "contractTerms",
              label: "Contract Terms & Special Notes",
              placeholder: "Industrial staffing terms: 8-hour general shifts, statutory EPF/ESIC compliant",
            })}
          </div>
        </fieldset>

        <!-- Section 3: Billing Configuration (Paise Guarantee) -->
        <fieldset style="border: 1px solid var(--border-default); border-radius: var(--radius-md); padding: 16px; margin: 0;">
          <legend style="font-weight: 700; font-size: 13px; color: var(--brand-primary); padding: 0 6px;">3. Billing Rate Configuration</legend>
          <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 12px;">
            ${renderNumberInput({
              id: "add-billing-rate",
              name: "billingRateRupees",
              label: "Standard Billing Rate (in ₹ Rupees)",
              placeholder: "e.g. 25000",
              min: 0,
              step: 1,
              helperText: "Saved internally as integer paise (₹25,000 = 2,500,000 paise)",
            })}
            ${renderSelect({
              id: "add-billing-unit",
              name: "billingUnit",
              label: "Billing Unit",
              options: [
                { value: "MONTHLY", label: "Monthly (Per Worker)" },
                { value: "HOURLY", label: "Hourly (Per Hour)" },
                { value: "DAILY", label: "Daily (Per Shift)" },
              ],
              selectedValue: "MONTHLY",
            })}
            ${renderNumberInput({
              id: "add-payment-terms",
              name: "paymentTermsDays",
              label: "Payment Terms (Net Days)",
              value: 30,
              min: 0,
              max: 365,
              step: 1,
              helperText: "Days allowed after invoice dispatch",
            })}
            ${renderSelect({
              id: "add-status",
              name: "status",
              label: "Account Status",
              options: [
                { value: "ACTIVE", label: "Active" },
                { value: "INACTIVE", label: "Inactive" },
                { value: "SUSPENDED", label: "Suspended" },
              ],
              selectedValue: "ACTIVE",
            })}
          </div>
        </fieldset>

        <!-- Form Error Display -->
        <div id="add-client-form-error" style="display: none; color: var(--status-danger-fg); font-size: 13px;"></div>

        <!-- Form Actions -->
        <div style="display: flex; justify-content: flex-end; gap: 8px; margin-top: 8px;">
          <button 
            type="button" 
            class="vd-btn vd-btn-secondary" 
            onclick="window.vdClients && window.vdClients.closeModal('vd-add-client-modal')"
          >
            Cancel
          </button>
          <button 
            type="submit" 
            class="vd-btn vd-btn-primary" 
            id="vd-btn-submit-add-client"
          >
            Create Client Enterprise
          </button>
        </div>
      </div>
    </form>
  `;

  return renderModal({
    id: "vd-add-client-modal",
    title: "Add New Client Enterprise",
    bodyHtml: formHtml,
    maxWidth: "800px",
  });
}

/**
 * Placeholder container for Edit Client Modal (dynamically populated or rendered)
 */
function renderEditClientModalPlaceholder(): string {
  return `
    <div id="vd-edit-client-modal-container">
      ${renderModal({
        id: "vd-edit-client-modal",
        title: "Edit Client Enterprise",
        bodyHtml: `
          <div id="vd-edit-client-modal-body">
            <div style="padding: 24px; text-align: center; color: var(--text-secondary);">Loading client information...</div>
          </div>
        `,
        maxWidth: "800px",
      })}
    </div>
  `;
}

/**
 * Placeholder container for Client Details Modal / Drawer
 */
function renderClientDetailsModalPlaceholder(): string {
  return `
    <div id="vd-client-details-modal-container">
      ${renderModal({
        id: "vd-client-details-modal",
        title: "Client Enterprise Details",
        bodyHtml: `
          <div id="vd-client-details-modal-body">
            <div style="padding: 24px; text-align: center; color: var(--text-secondary);">Loading client details...</div>
          </div>
        `,
        maxWidth: "800px",
      })}
    </div>
  `;
}

/**
 * Render Content inside Edit Client Modal with populated values and warning alert
 */
export function renderEditClientFormContent(client: ClientCompanyRecord): string {
  const billingRupees = Math.round(client.billingRatePaise / 100);

  const advisoryAlert = renderAlert({
    variant: "warning",
    title: "Downstream Workforce & Billing Impact",
    message: "Modifying contract dates or billing rate cards directly affects upcoming deployment rosters, attendance timesheets, and automated invoice calculations.",
  });

  return `
    <form id="vd-edit-client-form" onsubmit="event.preventDefault(); window.vdClients && window.vdClients.submitEditForm(this, '${client.id}');">
      <div style="display: flex; flex-direction: column; gap: 16px;">
        ${advisoryAlert}

        <!-- Section 1: Company Profile -->
        <fieldset style="border: 1px solid var(--border-default); border-radius: var(--radius-md); padding: 16px; margin: 0;">
          <legend style="font-weight: 700; font-size: 13px; color: var(--brand-primary); padding: 0 6px;">1. Company Profile</legend>
          <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 12px;">
            ${renderTextInput({
              id: "edit-company-name",
              name: "companyName",
              label: "Company Legal Name",
              value: client.companyName,
              required: true,
            })}
            ${renderTextInput({
              id: "edit-trade-name",
              name: "tradeName",
              label: "Trade Name / Brand",
              value: client.tradeName || "",
            })}
            ${renderTextInput({
              id: "edit-gstin",
              name: "gstin",
              label: "GSTIN",
              value: client.gstin || "",
            })}
            ${renderTextInput({
              id: "edit-pan",
              name: "pan",
              label: "Corporate PAN",
              value: client.pan || "",
            })}
          </div>
          <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 12px; margin-top: 8px;">
            ${renderTextInput({
              id: "edit-contact-name",
              name: "primaryContactName",
              label: "Primary Contact Person",
              value: client.primaryContactName || "",
            })}
            ${renderTextInput({
              id: "edit-contact-email",
              name: "primaryContactEmail",
              label: "Official Contact Email",
              type: "email",
              value: client.primaryContactEmail || "",
            })}
            ${renderPhoneInput({
              id: "edit-contact-phone",
              name: "primaryContactPhone",
              label: "Contact Mobile (+91)",
              value: client.primaryContactPhone || "",
            })}
          </div>
          <div style="margin-top: 8px;">
            ${renderTextInput({
              id: "edit-billing-address",
              name: "billingAddress",
              label: "Corporate Billing Address",
              value: client.billingAddress || "",
            })}
          </div>
        </fieldset>

        <!-- Section 2: Contract Terms -->
        <fieldset style="border: 1px solid var(--border-default); border-radius: var(--radius-md); padding: 16px; margin: 0;">
          <legend style="font-weight: 700; font-size: 13px; color: var(--brand-primary); padding: 0 6px;">2. Contract Terms & Agreement</legend>
          <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 12px;">
            ${renderTextInput({
              id: "edit-contract-ref",
              name: "contractReference",
              label: "Contract Identifier",
              value: client.contractReference || "",
            })}
            ${renderSelect({
              id: "edit-contract-status",
              name: "contractStatus",
              label: "Contract Status",
              options: [
                { value: "ACTIVE", label: "Active" },
                { value: "DRAFT", label: "Draft" },
                { value: "EXPIRED", label: "Expired" },
                { value: "TERMINATED", label: "Terminated" },
              ],
              selectedValue: client.contractStatus,
            })}
            ${renderDateInput({
              id: "edit-contract-start",
              name: "contractStartDate",
              label: "Contract Start Date",
              value: client.contractStartDate || "",
            })}
            ${renderDateInput({
              id: "edit-contract-end",
              name: "contractEndDate",
              label: "Contract End Date",
              value: client.contractEndDate || "",
            })}
          </div>
          <div style="margin-top: 8px;">
            ${renderTextInput({
              id: "edit-contract-terms",
              name: "contractTerms",
              label: "Contract Terms & Special Notes",
              value: client.contractTerms || "",
            })}
          </div>
        </fieldset>

        <!-- Section 3: Billing Configuration -->
        <fieldset style="border: 1px solid var(--border-default); border-radius: var(--radius-md); padding: 16px; margin: 0;">
          <legend style="font-weight: 700; font-size: 13px; color: var(--brand-primary); padding: 0 6px;">3. Billing Rate Configuration</legend>
          <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 12px;">
            ${renderNumberInput({
              id: "edit-billing-rate",
              name: "billingRateRupees",
              label: "Standard Billing Rate (₹ Rupees)",
              value: billingRupees,
              min: 0,
              step: 1,
              helperText: "Converted to integer paise upon save",
            })}
            ${renderSelect({
              id: "edit-billing-unit",
              name: "billingUnit",
              label: "Billing Unit",
              options: [
                { value: "MONTHLY", label: "Monthly" },
                { value: "HOURLY", label: "Hourly" },
                { value: "DAILY", label: "Daily" },
              ],
              selectedValue: client.billingUnit,
            })}
            ${renderNumberInput({
              id: "edit-payment-terms",
              name: "paymentTermsDays",
              label: "Payment Terms (Net Days)",
              value: client.paymentTermsDays,
              min: 0,
              max: 365,
              step: 1,
            })}
            ${renderSelect({
              id: "edit-status",
              name: "status",
              label: "Account Status",
              options: [
                { value: "ACTIVE", label: "Active" },
                { value: "INACTIVE", label: "Inactive" },
                { value: "SUSPENDED", label: "Suspended" },
              ],
              selectedValue: client.status,
            })}
          </div>
        </fieldset>

        <div id="edit-client-form-error" style="display: none; color: var(--status-danger-fg); font-size: 13px;"></div>

        <div style="display: flex; justify-content: flex-end; gap: 8px; margin-top: 8px;">
          <button 
            type="button" 
            class="vd-btn vd-btn-secondary" 
            onclick="window.vdClients && window.vdClients.closeModal('vd-edit-client-modal')"
          >
            Cancel
          </button>
          <button 
            type="submit" 
            class="vd-btn vd-btn-primary" 
            id="vd-btn-submit-edit-client"
          >
            Save Changes
          </button>
        </div>
      </div>
    </form>
  `;
}

/**
 * Day 10: Render Client Portal Logins management section.
 * Displays provisioned corporate portal users, account status, and credential controls.
 */
export function renderClientPortalLoginsSection(
  client: ClientCompanyRecord,
  users?: ClientPortalUserRecord[],
): string {
  const usersList = users || [];

  const userRowsHtml =
    usersList.length > 0
      ? usersList
          .map((u) => {
            const isUserActive = u.status === "ACTIVE";
            const toggleActionText = isUserActive ? "Disable" : "Enable";
            const toggleNewStatus = isUserActive ? "INACTIVE" : "ACTIVE";
            const toggleBtnClass = isUserActive ? "vd-btn-danger" : "vd-btn-primary";

            return `
            <tr>
              <td style="padding: 10px 12px;">
                <div style="font-weight: 600; color: var(--text-primary);">${u.email}</div>
                <div style="font-size: 11px; color: var(--text-muted);" class="vd-mono">ID: ${u.id.substring(0, 8)}...</div>
              </td>
              <td style="padding: 10px 12px;" class="vd-mono">
                ${u.phone ? `+91 ${u.phone}` : "—"}
              </td>
              <td style="padding: 10px 12px;">
                ${renderStatusBadge(u.status)}
              </td>
              <td style="padding: 10px 12px; font-size: 12px; color: var(--text-secondary);">
                ${u.lastLoginAt ? new Date(u.lastLoginAt).toLocaleString() : "Never"}
              </td>
              <td style="padding: 10px 12px; text-align: right;">
                <div style="display: flex; gap: 6px; justify-content: flex-end;">
                  <button 
                    type="button" 
                    class="vd-btn vd-btn-sm ${toggleBtnClass}" 
                    onclick="window.vdClients && window.vdClients.confirmToggleUserStatus('${client.id}', '${u.id}', '${toggleNewStatus}', '${u.email}')"
                    title="${toggleActionText} access for this portal account"
                  >
                    ${toggleActionText}
                  </button>
                  <button 
                    type="button" 
                    class="vd-btn vd-btn-sm vd-btn-secondary" 
                    onclick="window.vdClients && window.vdClients.confirmResetUserPassword('${client.id}', '${u.id}', '${u.email}')"
                    title="Initiate single-use password reset"
                  >
                    Reset Password
                  </button>
                </div>
              </td>
            </tr>
          `;
          })
          .join("")
      : `
        <tr>
          <td colspan="5" style="text-align: center; padding: 24px; color: var(--text-secondary);">
            <div style="font-size: 20px; margin-bottom: 4px;">🔐</div>
            <div style="font-weight: 600;">No Portal Accounts Provisioned</div>
            <div style="font-size: 12px; margin-top: 2px;">This client company has no active portal logins yet. Click '+ Provision Login' to grant access.</div>
          </td>
        </tr>
      `;

  return `
    <div style="border-top: 1px solid var(--border-default); padding-top: 18px;">
      <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px;">
        <div>
          <h3 style="margin: 0; font-size: 14px; font-weight: 700; color: var(--text-primary);">
            Client Corporate Portal Logins (${usersList.length})
          </h3>
          <div style="font-size: 11px; color: var(--text-secondary); margin-top: 2px;">
            Manage authorized staff logins for ${client.companyName} self-service corporate access.
          </div>
        </div>
        <button 
          type="button" 
          class="vd-btn vd-btn-sm vd-btn-primary" 
          onclick="window.vdClients && window.vdClients.openAddUserModal('${client.id}')"
          title="Create a new login credential for this client"
        >
          + Provision Login
        </button>
      </div>

      <div style="overflow-x: auto; border: 1px solid var(--border-default); border-radius: var(--radius-md);">
        <table style="width: 100%; border-collapse: collapse; font-size: 13px; text-align: left;">
          <thead>
            <tr style="background-color: var(--bg-subtle); border-bottom: 1px solid var(--border-default); color: var(--text-secondary); font-size: 11px; text-transform: uppercase;">
              <th style="padding: 8px 12px;">User / Email</th>
              <th style="padding: 8px 12px;">Mobile</th>
              <th style="padding: 8px 12px;">Status</th>
              <th style="padding: 8px 12px;">Last Login</th>
              <th style="padding: 8px 12px; text-align: right;">Actions</th>
            </tr>
          </thead>
          <tbody>
            ${userRowsHtml}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

/**
 * Day 10: Render Provision Client User Modal
 */
export function renderProvisionClientUserModal(clientId: string): string {
  return renderModal({
    id: "vd-provision-user-modal",
    title: "Provision Client Portal User",
    bodyHtml: `
      <form id="vd-provision-user-form" onsubmit="event.preventDefault(); window.vdClients && window.vdClients.submitProvisionUserForm(this, '${clientId}');">
        <div style="display: flex; flex-direction: column; gap: 14px;">
          ${renderAlert({
            variant: "info",
            title: "Client Portal Access Policy",
            message: "Accounts provisioned here receive the CLIENT role and are strictly isolated to this company's sites and deployed workers.",
          })}

          ${renderTextInput({
            id: "provision-user-email",
            name: "email",
            label: "Official Corporate Email",
            type: "email",
            required: true,
            placeholder: "client.admin@company.com",
            helperText: "Used as the primary login identifier",
          })}

          ${renderPhoneInput({
            id: "provision-user-phone",
            name: "phone",
            label: "Contact Mobile (+91)",
            placeholder: "9876543210",
            helperText: "Optional 10-digit mobile number for communication",
          })}

          ${renderTextInput({
            id: "provision-user-password",
            name: "temporaryPassword",
            label: "Initial / Temporary Password",
            type: "password",
            placeholder: "Leave blank to auto-generate",
            helperText: "Minimum 8 characters. If omitted, a cryptographically secure random password will be created.",
          })}

          <div id="provision-user-form-error" style="display: none; color: var(--status-danger-fg); font-size: 13px;"></div>

          <div style="display: flex; justify-content: flex-end; gap: 8px; margin-top: 8px;">
            <button 
              type="button" 
              class="vd-btn vd-btn-secondary" 
              onclick="window.vdClients && window.vdClients.closeModal('vd-provision-user-modal')"
            >
              Cancel
            </button>
            <button 
              type="submit" 
              class="vd-btn vd-btn-primary" 
              id="vd-btn-submit-provision-user"
            >
              Provision Account
            </button>
          </div>
        </div>
      </form>
    `,
    maxWidth: "540px",
  });
}

/**
 * Render Content inside Client Details View (Zero Fake Data Guarantee)
 * Enhanced for Day 10 with Client Portal Logins management section.
 */
export function renderClientDetailsViewContent(
  client: ClientCompanyRecord,
  portalUsers?: ClientPortalUserRecord[],
): string {
  return `
    <div style="display: flex; flex-direction: column; gap: 20px;">
      
      <!-- Header Row -->
      <div style="display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 1px solid var(--border-default); padding-bottom: 16px;">
        <div>
          <h2 style="margin: 0; font-size: 18px; font-weight: 700; color: var(--text-primary);">${client.companyName}</h2>
          <div style="font-size: 12px; color: var(--text-secondary); margin-top: 4px;">
            ${client.tradeName ? `Trade Brand: <strong>${client.tradeName}</strong> &bull; ` : ""}
            <span class="vd-mono">ID: ${client.id}</span>
          </div>
        </div>
        <div style="display: flex; gap: 8px;">
          ${renderStatusBadge(client.status)}
          ${renderStatusBadge(client.contractStatus)}
        </div>
      </div>

      <!-- Detail Grid -->
      <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 16px;">
        
        <!-- Company & Statutory -->
        <div style="background-color: var(--bg-subtle); padding: 14px; border-radius: var(--radius-md);">
          <div style="font-size: 11px; font-weight: 700; text-transform: uppercase; color: var(--text-secondary); margin-bottom: 8px;">Corporate & Tax Identifiers</div>
          <div style="display: flex; flex-direction: column; gap: 6px; font-size: 13px;">
            <div><strong>Primary Contact:</strong> ${client.primaryContactName || "—"}</div>
            <div><strong>Contact Phone:</strong> <span class="vd-mono">${client.primaryContactPhone ? `+91 ${client.primaryContactPhone}` : "—"}</span></div>
            <div><strong>Contact Email:</strong> <span class="vd-mono">${client.primaryContactEmail || "—"}</span></div>
            <div><strong>GSTIN:</strong> <span class="vd-mono font-bold">${client.gstin || "—"}</span></div>
            <div><strong>PAN:</strong> <span class="vd-mono font-bold">${client.pan || "—"}</span></div>
            <div><strong>Address:</strong> ${client.billingAddress || "—"}</div>
          </div>
        </div>

        <!-- Contract Terms & Rate Card -->
        <div style="background-color: var(--bg-subtle); padding: 14px; border-radius: var(--radius-md);">
          <div style="font-size: 11px; font-weight: 700; text-transform: uppercase; color: var(--text-secondary); margin-bottom: 8px;">Contract & Billing Configuration</div>
          <div style="display: flex; flex-direction: column; gap: 6px; font-size: 13px;">
            <div><strong>Contract Ref:</strong> <span class="vd-mono font-bold">${client.contractReference || "—"}</span></div>
            <div><strong>Validity Window:</strong> ${client.contractStartDate || "—"} to ${client.contractEndDate || "—"}</div>
            <div><strong>Standard Rate:</strong> <span class="vd-mono font-bold" style="color: var(--brand-primary); font-size: 15px;">${formatPaiseToRupees(client.billingRatePaise)}</span> / ${client.billingUnit}</div>
            <div><strong>Payment Terms:</strong> ${client.paymentTermsDays} Days Net</div>
            <div><strong>Terms & Notes:</strong> ${client.contractTerms || "Standard staffing SLA terms."}</div>
          </div>
        </div>
      </div>

      <!-- Day 10: Client Portal Logins Management Section -->
      ${renderClientPortalLoginsSection(client, portalUsers)}

      <!-- Future Modules Association (Strictly Zero Fake Data Policy) -->
      <div style="border-top: 1px solid var(--border-default); padding-top: 16px;">
        <div style="font-size: 12px; font-weight: 700; text-transform: uppercase; color: var(--text-secondary); margin-bottom: 12px;">Downstream Operational Modules</div>
        <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 12px;">
          
          <div style="border: 1px dashed var(--border-default); padding: 12px; border-radius: var(--radius-md); text-align: center;">
            <div style="font-size: 18px; margin-bottom: 4px;">📍</div>
            <div style="font-weight: 600; font-size: 12px;">Physical Sites</div>
            <div style="font-size: 11px; color: var(--text-secondary); margin-top: 2px;">No active sites registered yet (Phase 4 / Day 15)</div>
          </div>

          <div style="border: 1px dashed var(--border-default); padding: 12px; border-radius: var(--radius-md); text-align: center;">
            <div style="font-size: 18px; margin-bottom: 4px;">👥</div>
            <div style="font-weight: 600; font-size: 12px;">Workforce Deployments</div>
            <div style="font-size: 11px; color: var(--text-secondary); margin-top: 2px;">No active deployments yet (Phase 4 / Day 15)</div>
          </div>

          <div style="border: 1px dashed var(--border-default); padding: 12px; border-radius: var(--radius-md); text-align: center;">
            <div style="font-size: 18px; margin-bottom: 4px;">🧾</div>
            <div style="font-weight: 600; font-size: 12px;">Invoices & Billing</div>
            <div style="font-size: 11px; color: var(--text-secondary); margin-top: 2px;">No billing invoices generated yet (Phase 5 / Day 35)</div>
          </div>

        </div>
      </div>

      <!-- Close Button -->
      <div style="display: flex; justify-content: flex-end; margin-top: 8px;">
        <button 
          type="button" 
          class="vd-btn vd-btn-secondary" 
          onclick="window.vdClients && window.vdClients.closeModal('vd-client-details-modal')"
        >
          Close
        </button>
      </div>
    </div>
  `;
}
