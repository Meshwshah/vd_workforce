/**
 * VD Workforce - Day 8 Automated Test Suite
 * Reusable Web UI Component Foundation + Security Review & Hardening
 */

import { describe, it, expect, beforeEach, vi } from "vitest";
import { SystemRole, SafeUser } from "@vd/shared";
import {
  checkRouteAccess,
  resolveRoleHomePath,
  getAuthoritativeClientTenantId,
  getNavigationForRole,
  OPS_NAVIGATION,
  CLIENT_NAVIGATION,
  INSTITUTE_NAVIGATION,
  renderBreadcrumbs,
  renderPageHeader,
  renderPageContainer,
  renderContentSection,
  renderMobileNav,
  renderAppShell,
  renderDataTable,
  renderSearchField,
  renderFilterSelect,
  renderTableToolbar,
  renderPagination,
  renderTextInput,
  renderPhoneInput,
  renderSelect,
  renderDateInput,
  renderNumberInput,
  renderCheckbox,
  renderRadioGroup,
  renderToggle,
  renderFileUpload,
  renderFormSection,
  renderValidationMessage,
  renderAlert,
  renderModal,
  renderConfirmationDialog,
  renderToast,
  renderToastContainer,
  renderStatusBadge,
  renderRoleBadge,
  renderStatCard,
  renderDocumentCard,
  renderEmployeeSummaryCard,
  renderClientSummaryCard,
  renderAuditItem,
  canUserViewSensitivePii,
  renderMaskedAadhaar,
  renderMaskedPan,
  renderMaskedBankAccount,
  renderMaskedPhone,
  renderMaskedEmail,
  formatPaiseToRupees,
  renderSkeletonTable,
  renderSkeletonCard,
  renderSkeletonStat,
  WebAuthClient,
  WebAppContext,
} from "../apps/web/src/index";

describe("Day 8: Web Foundation & Security Hardening", () => {
  // Test User Fixtures
  const opsUser: SafeUser = {
    id: "usr-ops-001",
    roleId: "role-ops",
    roleName: SystemRole.OPS,
    clientCompanyId: null,
    instituteId: null,
    employeeId: null,
    email: "ops@vdworkforce.com",
    phone: "9876543210",
    status: "ACTIVE",
    lastLoginAt: "2026-10-06T10:00:00Z",
    createdAt: "2026-10-01T00:00:00Z",
    permissions: ["dashboard.read", "users.manage", "clients.read"],
  };

  const clientUser: SafeUser = {
    id: "usr-client-001",
    roleId: "role-client",
    roleName: SystemRole.CLIENT,
    clientCompanyId: "client-comp-999",
    instituteId: null,
    employeeId: null,
    email: "client@acme-corp.com",
    phone: "9876543211",
    status: "ACTIVE",
    lastLoginAt: "2026-10-06T10:00:00Z",
    createdAt: "2026-10-01T00:00:00Z",
    permissions: ["own_workers.read", "own_attendance.read"],
  };

  const instituteUser: SafeUser = {
    id: "usr-inst-001",
    roleId: "role-institute",
    roleName: SystemRole.INSTITUTE,
    clientCompanyId: null,
    instituteId: "inst-col-888",
    employeeId: null,
    email: "tpo@polytechnic.ac.in",
    phone: "9876543212",
    status: "ACTIVE",
    lastLoginAt: "2026-10-06T10:00:00Z",
    createdAt: "2026-10-01T00:00:00Z",
    permissions: ["institute.read", "students.manage"],
  };

  const employeeUser: SafeUser = {
    id: "usr-emp-001",
    roleId: "role-employee",
    roleName: SystemRole.EMPLOYEE,
    clientCompanyId: null,
    instituteId: null,
    employeeId: "emp-rec-777",
    email: null,
    phone: "9876543213",
    status: "ACTIVE",
    lastLoginAt: "2026-10-06T10:00:00Z",
    createdAt: "2026-10-01T00:00:00Z",
    permissions: ["self.profile.read", "self.attendance.punch"],
  };

  // =========================================================================
  // 1. ROUTING & ACCESS CONTROL SECURITY RE-VERIFICATION
  // =========================================================================
  describe("1. Role Routing & Security Boundaries", () => {
    it("allows OPS access to ops portal routes and redirects from root", () => {
      const opsAccess = checkRouteAccess("/ops", opsUser);
      expect(opsAccess.allowed).toBe(true);

      const opsDetail = checkRouteAccess("/ops/clients", opsUser);
      expect(opsDetail.allowed).toBe(true);

      const rootAccess = checkRouteAccess("/", opsUser);
      expect(rootAccess.allowed).toBe(false);
      expect(rootAccess.redirectTo).toBe("/ops");
    });

    it("prevents OPS from entering client-only or institute-only portals directly", () => {
      const clientAccess = checkRouteAccess("/client", opsUser);
      expect(clientAccess.allowed).toBe(false);
      expect(clientAccess.redirectTo).toBe("/ops");

      const instAccess = checkRouteAccess("/institute", opsUser);
      expect(instAccess.allowed).toBe(false);
      expect(instAccess.redirectTo).toBe("/ops");
    });

    it("allows CLIENT access to client portal and blocks access to OPS or INSTITUTE", () => {
      const clientAccess = checkRouteAccess("/client", clientUser);
      expect(clientAccess.allowed).toBe(true);

      const clientWorkers = checkRouteAccess("/client/workers", clientUser);
      expect(clientWorkers.allowed).toBe(true);

      // Blocked from OPS
      const opsAccess = checkRouteAccess("/ops", clientUser);
      expect(opsAccess.allowed).toBe(false);
      expect(opsAccess.redirectTo).toBe("/client");

      // Blocked from INSTITUTE
      const instAccess = checkRouteAccess("/institute", clientUser);
      expect(instAccess.allowed).toBe(false);
      expect(instAccess.redirectTo).toBe("/client");
    });

    it("enforces authoritative client tenant derivation from session only", () => {
      expect(getAuthoritativeClientTenantId(clientUser)).toBe("client-comp-999");
      expect(getAuthoritativeClientTenantId(opsUser)).toBeNull();
      expect(getAuthoritativeClientTenantId(instituteUser)).toBeNull();
      expect(getAuthoritativeClientTenantId(employeeUser)).toBeNull();
      expect(getAuthoritativeClientTenantId(null)).toBeNull();
    });

    it("strictly isolates field EMPLOYEE users to mobile notice view", () => {
      // Direct ops attempt
      const opsAttempt = checkRouteAccess("/ops", employeeUser);
      expect(opsAttempt.allowed).toBe(false);
      expect(opsAttempt.redirectTo).toBe("/employee-notice");
      expect(opsAttempt.isEmployeeMobileOnly).toBe(true);

      // Client portal attempt
      const clientAttempt = checkRouteAccess("/client", employeeUser);
      expect(clientAttempt.allowed).toBe(false);
      expect(clientAttempt.redirectTo).toBe("/employee-notice");

      // Notice view itself is allowed
      const noticeAccess = checkRouteAccess("/employee-notice", employeeUser);
      expect(noticeAccess.allowed).toBe(true);
      expect(noticeAccess.isEmployeeMobileOnly).toBe(true);
    });

    it("redirects unauthenticated requests to /login", () => {
      const unauthOps = checkRouteAccess("/ops", null);
      expect(unauthOps.allowed).toBe(false);
      expect(unauthOps.redirectTo).toBe("/login");

      const unauthClient = checkRouteAccess("/client", null);
      expect(unauthClient.allowed).toBe(false);
      expect(unauthClient.redirectTo).toBe("/login");

      const loginAccess = checkRouteAccess("/login", null);
      expect(loginAccess.allowed).toBe(true);
    });
  });

  // =========================================================================
  // 2. LAYOUT & NAVIGATION COMPONENTS
  // =========================================================================
  describe("2. Layout & Navigation Components", () => {
    it("renders semantic breadcrumbs with landmarks and active state", () => {
      const crumbs = [
        { label: "Home", href: "/ops" },
        { label: "Clients", href: "/ops/clients" },
        { label: "Acme Corp" },
      ];
      const html = renderBreadcrumbs(crumbs);
      expect(html).toContain('<nav class="vd-breadcrumbs-nav" aria-label="Breadcrumb">');
      expect(html).toContain('href="/ops"');
      expect(html).toContain('href="/ops/clients"');
      expect(html).toContain('aria-current="page">Acme Corp</span>');
      expect(html).toContain('aria-hidden="true">/</span>');
    });

    it("renders page header with title, subtitle, and action bar", () => {
      const actions = '<button class="vd-btn vd-btn-primary">Add Client</button>';
      const html = renderPageHeader("Client Management", "Overview of client accounts", actions);
      expect(html).toContain('<h1 class="vd-page-title">Client Management</h1>');
      expect(html).toContain('<p class="vd-page-subtitle">Overview of client accounts</p>');
      expect(html).toContain(actions);
    });

    it("renders page container with max-width style", () => {
      const html = renderPageContainer("<p>Content</p>", "1024px");
      expect(html).toContain('style="max-width: 1024px;"');
      expect(html).toContain("<p>Content</p>");
    });

    it("renders content section with aria-labelledby and actions", () => {
      const html = renderContentSection(
        "Deployment Roster",
        "<div>Roster Table</div>",
        "Active staff at plant",
        "<button>Export</button>",
      );
      expect(html).toContain('aria-labelledby="section-title-deployment-roster"');
      expect(html).toContain('id="section-title-deployment-roster"');
      expect(html).toContain("Active staff at plant");
      expect(html).toContain("<div>Roster Table</div>");
    });

    it("renders mobile navigation drawer with role-scoped nav items", () => {
      const context: WebAppContext = {
        user: opsUser,
        role: SystemRole.OPS,
        token: "tok-123",
        isAuthenticated: true,
        isLoading: false,
        error: null,
        activePath: "/ops",
      };
      const html = renderMobileNav(context);
      expect(html).toContain('id="vd-mobile-drawer"');
      expect(html).toContain('role="dialog"');
      expect(html).toContain('aria-modal="true"');
      expect(html).toContain('href="/ops"');
      expect(html).toContain('href="/ops/clients"');
    });

    it("renders complete application shell", () => {
      const context: WebAppContext = {
        user: opsUser,
        role: SystemRole.OPS,
        token: "tok-123",
        isAuthenticated: true,
        isLoading: false,
        error: null,
        activePath: "/ops",
      };
      const html = renderAppShell(context, "Ops Dashboard", ["Home", "Ops"], "<div>Stats</div>");
      expect(html).toContain("vd-app-shell role-ops");
      expect(html).toContain("vd-app-header");
      expect(html).toContain("vd-app-sidebar");
      expect(html).toContain("vd-app-main");
      expect(html).toContain("Ops Dashboard");
      expect(html).toContain("<div>Stats</div>");
    });
  });

  // =========================================================================
  // 3. DATA TABLE SYSTEM
  // =========================================================================
  describe("3. Data Table & Data Presentation Components", () => {
    interface TestRow {
      id: string;
      code: string;
      name: string;
      status: string;
    }

    const testColumns = [
      { key: "code", header: "Code", sortable: true },
      { key: "name", header: "Full Name", sortable: true },
      {
        key: "status",
        header: "Status",
        render: (row: TestRow) => renderStatusBadge(row.status),
      },
    ];

    const testData: TestRow[] = [
      { id: "1", code: "VDWF-001", name: "Ramesh Kumar", status: "ACTIVE" },
      { id: "2", code: "VDWF-002", name: "Suresh Patel", status: "PROBATION" },
    ];

    it("renders data table with headers, sorting indicators, and custom renderers", () => {
      const html = renderDataTable(testColumns, testData, {
        currentSortKey: "code",
        currentSortDirection: "asc",
        selectable: true,
      });

      expect(html).toContain('<table class="vd-table vd-table-striped">');
      expect(html).toContain("Code ▲");
      expect(html).toContain("Ramesh Kumar");
      expect(html).toContain("Suresh Patel");
      expect(html).toContain("vd-badge-success");
      expect(html).toContain("vd-badge-warning");
      expect(html).toContain('type="checkbox"');
    });

    it("renders empty state fallback when dataset is empty", () => {
      const html = renderDataTable(testColumns, []);
      expect(html).toContain("No matching records found.");
    });

    it("renders search field with accessible icon and role", () => {
      const html = renderSearchField("search-input", "Search employees...", "Ramesh");
      expect(html).toContain('role="search"');
      expect(html).toContain('id="search-input"');
      expect(html).toContain('value="Ramesh"');
    });

    it("renders filter select dropdown", () => {
      const options = [
        { value: "ALL", label: "All Statuses" },
        { value: "ACTIVE", label: "Active" },
      ];
      const html = renderFilterSelect("status-filter", "Status", options, "ACTIVE");
      expect(html).toContain('id="status-filter"');
      expect(html).toContain('<option value="ACTIVE" selected>Active</option>');
    });

    it("renders table toolbar containing search and actions", () => {
      const search = renderSearchField("search-tb");
      const filter = renderFilterSelect("f1", "Filter", [{ value: "1", label: "One" }]);
      const actions = '<button class="vd-btn">Bulk Edit</button>';
      const html = renderTableToolbar(search, filter, actions);
      expect(html).toContain('role="toolbar"');
      expect(html).toContain("vd-search-field");
      expect(html).toContain("vd-filter-item");
      expect(html).toContain("Bulk Edit");
    });

    it("renders accessible pagination with active pages and disabled boundary buttons", () => {
      const html = renderPagination(1, 5, 45, 10);
      expect(html).toContain('aria-label="Table Pagination"');
      expect(html).toContain("Showing <span class=\"vd-mono\">1</span> to <span class=\"vd-mono\">10</span> of <span class=\"vd-mono\">45</span> records");
      expect(html).toContain('disabled aria-disabled=\'true\''); // prev disabled on page 1
      expect(html).toContain('aria-current="page"');
    });
  });

  // =========================================================================
  // 4. FORMS & INPUT COMPONENTS
  // =========================================================================
  describe("4. Form Components & Input Controls", () => {
    it("renders text input with error state and aria-describedby", () => {
      const html = renderTextInput({
        id: "full-name",
        name: "fullName",
        label: "Full Name",
        placeholder: "Enter full name",
        required: true,
        error: "Full name is required",
      });
      expect(html).toContain('for="full-name"');
      expect(html).toContain('class="vd-required-indicator"');
      expect(html).toContain('class="vd-input has-error"');
      expect(html).toContain('aria-describedby="full-name-error"');
      expect(html).toContain('aria-invalid="true"');
      expect(html).toContain("Full name is required");
    });

    it("renders Indian phone input with +91 country prefix badge and numeric pattern", () => {
      const html = renderPhoneInput({
        id: "mobile-phone",
        name: "phone",
        label: "Mobile Number",
        value: "9876543210",
        required: true,
      });
      expect(html).toContain('<span class="vd-phone-prefix" aria-label="Country Code">+91</span>');
      expect(html).toContain('type="tel"');
      expect(html).toContain('inputmode="numeric"');
      expect(html).toContain('maxlength="10"');
      expect(html).toContain('pattern="[6-9][0-9]{9}"');
      expect(html).toContain('value="9876543210"');
    });

    it("renders select dropdown with disabled placeholder", () => {
      const html = renderSelect({
        id: "trade-select",
        name: "trade",
        label: "Trade Specialization",
        placeholder: "Choose trade...",
        options: [
          { value: "FITTER", label: "Fitter" },
          { value: "ELECTRICIAN", label: "Electrician" },
        ],
        required: true,
      });
      expect(html).toContain('for="trade-select"');
      expect(html).toContain('<option value="" disabled selected>Choose trade...</option>');
      expect(html).toContain('<option value="FITTER">Fitter</option>');
    });

    it("renders date input with min and max bounds", () => {
      const html = renderDateInput({
        id: "dob",
        name: "dateOfBirth",
        label: "Date of Birth",
        min: "1960-01-01",
        max: "2008-12-31",
      });
      expect(html).toContain('type="date"');
      expect(html).toContain('min="1960-01-01"');
      expect(html).toContain('max="2008-12-31"');
    });

    it("renders number input with step attribute", () => {
      const html = renderNumberInput({
        id: "experience",
        name: "experienceYears",
        label: "Years of Experience",
        min: 0,
        max: 40,
        step: 1,
      });
      expect(html).toContain('type="number"');
      expect(html).toContain('min="0"');
      expect(html).toContain('max="40"');
      expect(html).toContain('step="1"');
    });

    it("renders accessible checkbox and radio groups", () => {
      const checkboxHtml = renderCheckbox({
        id: "agree-terms",
        name: "terms",
        label: "I agree to statutory terms",
        checked: true,
      });
      expect(checkboxHtml).toContain('type="checkbox"');
      expect(checkboxHtml).toContain("checked");
      expect(checkboxHtml).toContain("I agree to statutory terms");

      const radioHtml = renderRadioGroup({
        name: "gender",
        label: "Gender",
        options: [
          { value: "MALE", label: "Male" },
          { value: "FEMALE", label: "Female" },
        ],
        selectedValue: "FEMALE",
      });
      expect(radioHtml).toContain("<legend class=\"vd-label\">Gender</legend>");
      expect(radioHtml).toContain('value="FEMALE"');
      expect(radioHtml).toContain("checked");
    });

    it("renders toggle switch with role='switch' and aria-checked", () => {
      const html = renderToggle({
        id: "auto-assign",
        name: "autoAssign",
        label: "Automatic Shift Assignment",
        checked: true,
      });
      expect(html).toContain('role="switch"');
      expect(html).toContain('aria-checked="true"');
      expect(html).toContain("Automatic Shift Assignment");
    });

    it("renders file upload dropzone with allowed formats and file size indicator", () => {
      const html = renderFileUpload({
        id: "contract-doc",
        name: "contractFile",
        label: "Client Master Service Agreement",
        accept: ".pdf",
        maxSizeMb: 10,
      });
      expect(html).toContain("vd-file-dropzone");
      expect(html).toContain("Click to select file");
      expect(html).toContain("Accepted: <code>.pdf</code> (Max 10MB)");
      expect(html).toContain('accept=".pdf"');
    });

    it("renders form section wrapper with legend", () => {
      const html = renderFormSection("Statutory Details", "Required under Factories Act", "<input />");
      expect(html).toContain('<legend class="vd-section-title">Statutory Details</legend>');
      expect(html).toContain("Required under Factories Act");
    });

    it("renders accessible validation message with role='alert'", () => {
      const html = renderValidationMessage("err-1", "Invalid PAN card format");
      expect(html).toContain('role="alert"');
      expect(html).toContain("Invalid PAN card format");
    });
  });

  // =========================================================================
  // 5. FEEDBACK & DIALOG COMPONENTS
  // =========================================================================
  describe("5. Feedback & Dialog System", () => {
    it("renders semantic alerts with appropriate icons and styling", () => {
      const alertInfo = renderAlert({ variant: "info", title: "Note", message: "System maintenance at midnight" });
      expect(alertInfo).toContain("vd-alert-info");
      expect(alertInfo).toContain("System maintenance at midnight");

      const alertDanger = renderAlert({ variant: "danger", title: "Error", message: "Failed to allocate shift", dismissible: true });
      expect(alertDanger).toContain("vd-alert-danger");
      expect(alertDanger).toContain("Failed to allocate shift");
      expect(alertDanger).toContain("Dismiss alert");
    });

    it("renders accessible modal dialog with backdrop and aria attributes", () => {
      const html = renderModal({
        id: "sample-modal",
        title: "Assign Worker to Shift",
        bodyHtml: "<p>Select shift details below.</p>",
        footerHtml: "<button>Save</button>",
      });
      expect(html).toContain('id="sample-modal"');
      expect(html).toContain('role="dialog"');
      expect(html).toContain('aria-modal="true"');
      expect(html).toContain('aria-labelledby="sample-modal-title"');
      expect(html).toContain("Assign Worker to Shift");
      expect(html).toContain("Select shift details below.");
    });

    it("renders destructive confirmation dialog with danger styling", () => {
      const html = renderConfirmationDialog({
        id: "confirm-delete",
        title: "Terminate Deployment",
        message: "Are you sure you want to terminate this deployment?",
        confirmText: "Terminate Immediately",
        isDestructive: true,
      });
      expect(html).toContain("vd-btn-danger");
      expect(html).toContain("Terminate Immediately");
      expect(html).toContain("Are you sure you want to terminate this deployment?");
    });

    it("renders toast container and toast notification", () => {
      const containerHtml = renderToastContainer();
      expect(containerHtml).toContain('id="vd-toast-container"');
      expect(containerHtml).toContain('aria-live="polite"');

      const toastHtml = renderToast({
        id: "toast-1",
        variant: "success",
        title: "Saved",
        message: "Employee records synchronized successfully",
      });
      expect(toastHtml).toContain("vd-toast-success");
      expect(toastHtml).toContain("Employee records synchronized successfully");
    });
  });

  // =========================================================================
  // 6. BUSINESS BADGES & STAT CARDS
  // =========================================================================
  describe("6. Business Badges & Stat Cards", () => {
    it("maps operational domain status codes to correct badge tokens", () => {
      expect(renderStatusBadge("ACTIVE")).toContain("vd-badge-success");
      expect(renderStatusBadge("PROBATION")).toContain("vd-badge-warning");
      expect(renderStatusBadge("TERMINATED")).toContain("vd-badge-danger");
      expect(renderStatusBadge("PRESENT")).toContain("vd-badge-success");
      expect(renderStatusBadge("ABSENT")).toContain("vd-badge-danger");
      expect(renderStatusBadge("PENDING")).toContain("vd-badge-warning");
      expect(renderStatusBadge("APPROVED")).toContain("vd-badge-success");
      expect(renderStatusBadge("VERIFIED")).toContain("vd-badge-success");
      expect(renderStatusBadge("EXPIRED")).toContain("vd-badge-danger");
      expect(renderStatusBadge("DISBURSED")).toContain("vd-badge-success");
    });

    it("renders role badges for all system actors", () => {
      expect(renderRoleBadge(SystemRole.OPS)).toContain("vd-role-badge-ops");
      expect(renderRoleBadge(SystemRole.OPS)).toContain("VD Ops Staff");

      expect(renderRoleBadge(SystemRole.CLIENT)).toContain("vd-role-badge-client");
      expect(renderRoleBadge(SystemRole.CLIENT)).toContain("Client Portal");

      expect(renderRoleBadge(SystemRole.INSTITUTE)).toContain("vd-role-badge-institute");
      expect(renderRoleBadge(SystemRole.INSTITUTE)).toContain("Institute Portal");

      expect(renderRoleBadge(SystemRole.EMPLOYEE)).toContain("vd-role-badge-employee");
      expect(renderRoleBadge(SystemRole.EMPLOYEE)).toContain("Field Worker");
    });

    it("renders stat cards with trend indicators", () => {
      const html = renderStatCard({
        title: "Total Deployed Headcount",
        value: 1248,
        subtitle: "Across 14 client sites",
        trend: { direction: "up", text: "+12% this month" },
        icon: "👥",
      });
      expect(html).toContain("Total Deployed Headcount");
      expect(html).toContain("1248");
      expect(html).toContain("vd-stat-trend-up");
      expect(html).toContain("+12% this month");
      expect(html).toContain("Across 14 client sites");
    });

    it("renders document card with verification status and stream action", () => {
      const html = renderDocumentCard({
        id: "doc-uuid-1",
        documentType: "AADHAAR",
        originalFilename: "aadhaar_card.pdf",
        fileSizeBytes: 1048576,
        uploadStatus: "VERIFIED",
        createdAt: "2026-10-06T12:00:00Z",
        streamUrl: "/api/v1/documents/doc-uuid-1",
      });
      expect(html).toContain("aadhaar_card.pdf");
      expect(html).toContain("1.0 MB");
      expect(html).toContain("vd-badge-success");
      expect(html).toContain("/api/v1/documents/doc-uuid-1");
    });

    it("renders employee summary card with masked phone and trade", () => {
      const html = renderEmployeeSummaryCard({
        id: "emp-1",
        employeeCode: "VDWF-2026-0042",
        fullName: "Anand Verma",
        trade: "CNC Machine Operator",
        phoneMasked: "XXXXXX3210",
        employmentStatus: "ACTIVE",
        clientCompanyName: "Tata Precision Ltd",
      });
      expect(html).toContain("Anand Verma");
      expect(html).toContain("VDWF-2026-0042");
      expect(html).toContain("CNC Machine Operator");
      expect(html).toContain("XXXXXX3210");
      expect(html).toContain("Tata Precision Ltd");
      expect(html).toContain("vd-badge-success");
    });

    it("renders client summary card with deployments count", () => {
      const html = renderClientSummaryCard({
        id: "client-1",
        companyName: "Bajaj Automotive Components",
        primaryContactName: "Rajesh Malhotra",
        primaryContactPhoneMasked: "XXXXXX4321",
        status: "ACTIVE",
        activeDeploymentsCount: 180,
      });
      expect(html).toContain("Bajaj Automotive Components");
      expect(html).toContain("Rajesh Malhotra");
      expect(html).toContain("180");
      expect(html).toContain("vd-badge-success");
    });

    it("renders audit timeline item with sanitized metadata", () => {
      const html = renderAuditItem({
        id: "aud-1",
        actorRole: "OPS",
        action: "UPDATE",
        entityType: "EMPLOYEE",
        entityId: "emp-uuid-12345678",
        createdAt: "2026-10-06 14:00:00",
        status: "SUCCESS",
        reason: "Updated statutory bank account IFSC after IFSC merger",
      });
      expect(html).toContain("UPDATE");
      expect(html).toContain("EMPLOYEE");
      expect(html).toContain("emp-uuid");
      expect(html).toContain("Updated statutory bank account IFSC after IFSC merger");
    });
  });

  // =========================================================================
  // 7. SENSITIVE PII DATA PRESENTATION & AUTHORIZATION CHECKS
  // =========================================================================
  describe("7. Sensitive PII Protection & Currency Formatting", () => {
    it("strictly grants PII reveal authorization only to OPS role", () => {
      expect(canUserViewSensitivePii(SystemRole.OPS)).toBe(true);
      expect(canUserViewSensitivePii(SystemRole.CLIENT)).toBe(false);
      expect(canUserViewSensitivePii(SystemRole.INSTITUTE)).toBe(false);
      expect(canUserViewSensitivePii(SystemRole.EMPLOYEE)).toBe(false);
      expect(canUserViewSensitivePii(null)).toBe(false);
      expect(canUserViewSensitivePii(undefined)).toBe(false);
    });

    it("renders masked Aadhaar with reveal trigger for authorized OPS users", () => {
      const rawAadhaar = "123456789012";
      const html = renderMaskedAadhaar(rawAadhaar, {
        userRole: SystemRole.OPS,
        entityId: "emp-101",
      });
      expect(html).toContain("XXXX-XXXX-9012");
      expect(html).toContain("vd-pii-reveal-btn");
      expect(html).toContain('data-employee-id="emp-101"');
      expect(html).toContain('data-field="aadhaar"');
    });

    it("renders masked Aadhaar with padlock and NO reveal trigger for CLIENT users", () => {
      const rawAadhaar = "123456789012";
      const html = renderMaskedAadhaar(rawAadhaar, {
        userRole: SystemRole.CLIENT,
        entityId: "emp-101",
      });
      expect(html).toContain("XXXX-XXXX-9012");
      expect(html).not.toContain("vd-pii-reveal-btn");
      expect(html).toContain("vd-pii-locked");
    });

    it("renders masked PAN with authorization gating", () => {
      const rawPan = "ABCDE1234F";
      const opsHtml = renderMaskedPan(rawPan, {
        userRole: SystemRole.OPS,
        entityId: "emp-102",
      });
      expect(opsHtml).toContain("XXXXX1234F");
      expect(opsHtml).toContain("vd-pii-reveal-btn");

      const clientHtml = renderMaskedPan(rawPan, {
        userRole: SystemRole.CLIENT,
        entityId: "emp-102",
      });
      expect(clientHtml).toContain("XXXXX1234F");
      expect(clientHtml).not.toContain("vd-pii-reveal-btn");
      expect(clientHtml).toContain("vd-pii-locked");
    });

    it("renders masked bank account with authorization gating", () => {
      const rawBank = "12345678901234";
      const opsHtml = renderMaskedBankAccount(rawBank, {
        userRole: SystemRole.OPS,
        entityId: "emp-103",
      });
      expect(opsHtml).toContain("XXXXXXXXXX1234");
      expect(opsHtml).toContain("vd-pii-reveal-btn");

      const clientHtml = renderMaskedBankAccount(rawBank, {
        userRole: SystemRole.CLIENT,
        entityId: "emp-103",
      });
      expect(clientHtml).toContain("XXXXXXXXXX1234");
      expect(clientHtml).not.toContain("vd-pii-reveal-btn");
    });

    it("renders masked phone and masked email correctly", () => {
      expect(renderMaskedPhone("9876543210")).toContain("XXXXXX3210");
      expect(renderMaskedEmail("meshw.shah@domain.com")).toContain("m***h@domain.com");
    });

    it("formats monetary integer paise to INR rupees using Indian numbering system", () => {
      expect(formatPaiseToRupees(2145000)).toBe("₹21,450.00");
      expect(formatPaiseToRupees(50000000)).toBe("₹5,00,000.00");
      expect(formatPaiseToRupees(150)).toBe("₹1.50");
      expect(formatPaiseToRupees(0)).toBe("₹0.00");
      expect(formatPaiseToRupees(-50000)).toBe("-₹500.00");
    });
  });

  // =========================================================================
  // 8. SKELETON LOADERS
  // =========================================================================
  describe("8. Skeleton Loading States", () => {
    it("renders accessible skeleton table with pulse animation", () => {
      const html = renderSkeletonTable(4, 3);
      expect(html).toContain('aria-busy="true"');
      expect(html).toContain("vd-skeleton");
      expect(html).toContain("<table class=\"vd-table\">");
    });

    it("renders skeleton cards and stats", () => {
      const cardHtml = renderSkeletonCard(2);
      expect(cardHtml).toContain("vd-card-grid");
      expect(cardHtml).toContain('aria-busy="true"');

      const statHtml = renderSkeletonStat(3);
      expect(statHtml).toContain("vd-stat-grid");
      expect(statHtml).toContain('aria-busy="true"');
    });
  });

  // =========================================================================
  // 9. WEB AUTHENTICATION CLIENT (WebAuthClient)
  // =========================================================================
  describe("9. WebAuthClient Security & Session Management", () => {
    let client: WebAuthClient;

    beforeEach(() => {
      client = new WebAuthClient("/api/v1");
      vi.restoreAllMocks();
    });

    it("handles null session token safely without network calls", async () => {
      const result = await client.resolveSession(null);
      expect(result.user).toBeNull();
      expect(result.error).toBeNull();
    });

    it("resolves valid user profile when backend returns success 200", async () => {
      const mockFetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          success: true,
          data: opsUser,
        }),
      });
      global.fetch = mockFetch;

      const result = await client.resolveSession("valid-jwt-token");
      expect(result.user).not.toBeNull();
      expect(result.user?.id).toBe("usr-ops-001");
      expect(result.user?.roleName).toBe(SystemRole.OPS);
      expect(result.error).toBeNull();
      expect(mockFetch).toHaveBeenCalledWith(
        "/api/v1/auth/me",
        expect.objectContaining({
          headers: expect.objectContaining({
            Authorization: "Bearer valid-jwt-token",
          }),
        }),
      );
    });

    it("clears token and returns error on 401 unauthorized response", async () => {
      const mockFetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 401,
      });
      global.fetch = mockFetch;

      const result = await client.resolveSession("expired-or-revoked-token");
      expect(result.user).toBeNull();
      expect(result.error).toBe("Session expired or invalid");
    });

    it("handles network failure gracefully without throwing exceptions", async () => {
      const mockFetch = vi.fn().mockRejectedValue(new Error("Network connection dropped"));
      global.fetch = mockFetch;

      const result = await client.resolveSession("valid-token");
      expect(result.user).toBeNull();
      expect(result.error).toBe("Network connection dropped");
    });
  });
});
