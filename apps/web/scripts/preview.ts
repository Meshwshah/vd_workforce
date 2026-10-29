/**
 * VD Workforce - Local Development & Interactive Preview Server
 * Serves the full multi-role web platform and Day 1–8 UI components.
 */

import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import {
  SystemRole,
  ClientCompanyRecord,
  CandidateRecord,
  SiteRecord,
  ShiftRecord,
  DeploymentRecord,
  OvertimeRecord,
  AttendanceRecord,
  AttendanceLiveSummaryMetrics,
  VacancyRequestRecord,
  PayrollConfigurationRecord,
  SalaryStructureRecord,
  AttendanceSupervisorAssignmentRecord,
  SupervisorRosterResult,
} from "@vd/shared";
import {
  WebAppContext,
  renderAppShell,
  renderLoginView,
  renderEmployeeMobileNotice,
  renderDocumentUploadForm,
  renderDocumentTable,
  renderBreadcrumbs,
  renderPageHeader,
  renderPageContainer,
  renderContentSection,
  renderDataTable,
  renderTableToolbar,
  renderSearchField,
  renderFilterSelect,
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
  renderAlert,
  renderConfirmationDialog,
  renderModal,
  renderStatusBadge,
  renderRoleBadge,
  renderStatCard,
  renderDocumentCard,
  renderEmployeeSummaryCard,
  renderClientSummaryCard,
  renderAuditItem,
  renderMaskedAadhaar,
  renderMaskedPan,
  renderMaskedBankAccount,
  renderMaskedPhone,
  formatPaiseToRupees,
  renderSkeletonTable,
  renderSkeletonStat,
  renderClientManagementView,
  renderEditClientFormContent,
  renderClientDetailsViewContent,
  renderClientPortalShell,
  renderClientDashboardView,
  renderClientAttendanceView,
  renderProvisionClientUserModal,
  renderCandidateManagementView,
  renderSiteManagementView,
  renderShiftManagementView,
  renderDeploymentManagementView,
  renderOvertimeManagementView,
  renderAttendanceManagementView,
  renderOpsLeaveQueueView,
  renderOpsVacancyInboxView,
  renderClientVacanciesView,
  renderCreateVacancyModal,
  renderPayrollConfigView,
  renderEmployeeSalaryStructureView,
  renderAssignSalaryStructureModal,
  renderPayrollRunPreviewView,
  renderStatutoryBreakdownView,
  renderPayrollRegisterView,
  renderComplianceTrackerView,
  renderSupervisorAssignmentsView,
  renderSupervisorAttendanceView,
  renderInstituteDashboardView,
} from "../src/index";

const PORT = parseInt(process.env.PORT || "3000", 10);
const THEME_CSS_PATH = path.resolve(__dirname, "../src/styles/theme.css");

/**
 * Top Preview Navigation Switcher
 */
function renderPreviewBanner(currentPath: string): string {
  const links = [
    { label: "🖥️ Ops Overview", path: "/ops" },
    { label: "👥 Clients", path: "/ops/clients" },
    { label: "📍 Worksites", path: "/ops/sites" },
    { label: "⏰ Shifts", path: "/ops/shifts" },
    { label: "📋 Deployments", path: "/ops/deployments" },
    { label: "⏱️ Overtime Hub", path: "/ops/overtime" },
    { label: "📋 Attendance & Bio", path: "/ops/attendance" },
    { label: "🌴 Leave Queue", path: "/ops/leaves" },
    { label: "📥 Vacancy Inbox", path: "/ops/vacancies" },
    { label: "💰 Payroll & Register", path: "/ops/payroll" },
    { label: "⚖️ Compliance & Licences", path: "/ops/compliance" },
    { label: "👷 Supervisors", path: "/ops/supervisors" },
    { label: "📱 Supervisor Roster", path: "/supervisor/attendance" },
    { label: "🎯 Recruitment", path: "/ops/recruitment" },
    { label: "📇 Employees", path: "/ops/employees" },
    { label: "📁 Documents", path: "/ops/documents" },
    { label: "🧩 Component Gallery", path: "/ops/components" },
    { label: "🏢 Client Portal", path: "/client" },
    { label: "🏫 Institute Portal", path: "/institute" },
    { label: "📱 Mobile Notice", path: "/employee-notice" },
    { label: "🔑 Login View", path: "/login" },
  ];

  const pillsHtml = links
    .map(
      (l) =>
        `<a href="${l.path}" class="vd-preview-pill ${currentPath === l.path ? "active" : ""}">${l.label}</a>`,
    )
    .join(" ");

  return `
<div class="vd-preview-banner">
  <div><strong>VD WORKFORCE</strong> <span style="opacity: 0.7; font-size: 11px;">Day 1–9 Local Preview</span></div>
  <div class="vd-preview-links">
    ${pillsHtml}
  </div>
</div>
`;
}

/**
 * Wraps content in complete HTML document
 */
function wrapHtmlDocument(title: string, currentPath: string, bodyHtml: string): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${title} — VD Workforce</title>
  <link rel="stylesheet" href="/styles/theme.css">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=JetBrains+Mono:wght@400;500;600&display=swap" rel="stylesheet">
  <style>
    body { margin: 0; padding: 0; }
  </style>
</head>
<body>
  ${renderPreviewBanner(currentPath)}
  ${bodyHtml}
  <script>
    // Client-side interactions for preview
    function toggleMobileMenu() {
      const drawer = document.getElementById('vd-mobile-drawer');
      if (drawer) {
        drawer.style.display = drawer.style.display === 'none' ? 'block' : 'none';
      }
    }

    // Interactive PII Reveal demonstration
    document.addEventListener('click', function(e) {
      const target = e.target;
      if (target && target.matches && target.matches('.vd-pii-reveal-btn')) {
        const btn = target;
        const container = btn.closest('.vd-pii-container');
        const field = btn.getAttribute('data-field');
        const span = container ? container.querySelector('.vd-pii-value') : null;
        
        let sampleRevealed = '';
        if (field === 'aadhaar') sampleRevealed = '2345 6789 9012';
        else if (field === 'pan') sampleRevealed = 'ABCDE1234F';
        else if (field === 'bank_account') sampleRevealed = '98765432101234';
        
        if (span && span.innerText === sampleRevealed) {
          alert('PII field already unmasked in current session.');
        } else if (span) {
          span.innerText = sampleRevealed;
          span.style.color = '#2563EB';
          btn.innerText = '🔒';
          btn.title = 'Audit Logged: PII Revealed at ' + new Date().toLocaleTimeString();
          alert('AUDIT LOG GENERATED:\nAction: PII_REVEAL\nField: ' + field + '\nActor: OPS_ADMIN\nStatus: SUCCESS');
        }
      }
    });

    // Modal dialog shims for backdrop divs
    if (typeof HTMLDivElement !== 'undefined') {
      HTMLDivElement.prototype.close = function() { this.style.display = 'none'; };
      HTMLDivElement.prototype.showModal = function() { this.style.display = 'flex'; };
    }

    // Worksite Management handlers
    window.vdSites = {
      openAddModal: function() {
        const m = document.getElementById('vd-modal-add-site');
        if (m) m.style.display = 'flex';
      },
      closeModal: function() {
        const m = document.getElementById('vd-modal-add-site');
        if (m) m.style.display = 'none';
      },
      submitAddForm: function() {
        alert('Worksite registered successfully! Geofence boundary and punch policy validated.');
        const m = document.getElementById('vd-modal-add-site');
        if (m) m.style.display = 'none';
      }
    };

    // Work Shifts Master handlers
    window.vdShifts = {
      openCreateModal: function() {
        const m = document.getElementById('vd-modal-create-shift');
        if (m) m.style.display = 'flex';
      },
      closeModal: function() {
        const m = document.getElementById('vd-modal-create-shift');
        if (m) m.style.display = 'none';
      },
      submitCreateForm: function() {
        alert('Work shift registered successfully! Timings, breaks, and overnight calculations saved.');
        const m = document.getElementById('vd-modal-create-shift');
        if (m) m.style.display = 'none';
      },
      onClientChange: function(clientId) {}
    };

    // Deployments Lifecycle handlers
    window.vdDeployments = {
      openAssignModal: function() {
        const m = document.getElementById('vd-modal-assign-deployment');
        if (m) m.style.display = 'flex';
      },
      closeModal: function() {
        const m = document.getElementById('vd-modal-assign-deployment');
        if (m) m.style.display = 'none';
      },
      submitAssignForm: function() {
        alert('Employee deployed successfully! Client-site-shift bindings verified with integer paise billing rate.');
        const m = document.getElementById('vd-modal-assign-deployment');
        if (m) m.style.display = 'none';
      }
    };

    // Overtime Calculation & Approval Hub handlers (Day 17 & 18)
    window.vdOvertime = {
      openCalculateModal: function() {
        const m = document.getElementById('vd-modal-calculate-ot');
        if (m) m.style.display = 'flex';
      },
      closeCalculateModal: function() {
        const m = document.getElementById('vd-modal-calculate-ot');
        if (m) m.style.display = 'none';
      },
      submitCalculateForm: function() {
        alert('Overtime calculated successfully! 30m threshold, 15m block rounding, and statutory 2.0x integer paise pay verified.');
        const m = document.getElementById('vd-modal-calculate-ot');
        if (m) m.style.display = 'none';
      },
      openApproveModal: function(id, name, hours, date) {
        const m = document.getElementById('vd-modal-approve-ot');
        if (m) {
          m.style.display = 'flex';
          const input = document.getElementById('vd-approve-ot-id');
          if (input) input.value = id;
          const info = document.getElementById('vd-approve-ot-worker-title');
          if (info) info.innerText = name;
          const meta = document.getElementById('vd-approve-ot-meta');
          if (meta) meta.innerText = hours + ' hrs on ' + date;
        }
      },
      closeApproveModal: function() {
        const m = document.getElementById('vd-modal-approve-ot');
        if (m) m.style.display = 'none';
      },
      submitApproveForm: function() {
        alert('Overtime request approved! Audit log generated and status updated to APPROVED.');
        const m = document.getElementById('vd-modal-approve-ot');
        if (m) m.style.display = 'none';
      },
      openRejectModal: function(id, name) {
        const m = document.getElementById('vd-modal-reject-ot');
        if (m) {
          m.style.display = 'flex';
          const input = document.getElementById('vd-reject-ot-id');
          if (input) input.value = id;
          const info = document.getElementById('vd-reject-ot-worker-title');
          if (info) info.innerText = 'Reject Claim for ' + name;
        }
      },
      closeRejectModal: function() {
        const m = document.getElementById('vd-modal-reject-ot');
        if (m) m.style.display = 'none';
      },
      submitRejectForm: function() {
        alert('Overtime request rejected with mandatory reason! Audit log generated.');
        const m = document.getElementById('vd-modal-reject-ot');
        if (m) m.style.display = 'none';
      },
      openBatchModal: function() {
        const m = document.getElementById('vd-modal-batch-approve-ot');
        if (m) m.style.display = 'flex';
      },
      closeBatchModal: function() {
        const m = document.getElementById('vd-modal-batch-approve-ot');
        if (m) m.style.display = 'none';
      },
      submitBatchForm: function() {
        alert('Batch approval completed! All selected pending records transitioned.');
        const m = document.getElementById('vd-modal-batch-approve-ot');
        if (m) m.style.display = 'none';
      }
    };

    // Institute Portal handlers (Day 48 & Day 49)
    window.vdInstitute = {
      openCreateDriveModal: function() {
        const m = document.getElementById('vd-modal-create-drive');
        if (m) m.style.display = 'flex';
      },
      closeCreateDriveModal: function() {
        const m = document.getElementById('vd-modal-create-drive');
        if (m) m.style.display = 'none';
      },
      submitCreateDrive: function() {
        alert('Campus Placement Drive scheduled successfully! Drive is registered in institute calendar and student registrations are enabled.');
        const m = document.getElementById('vd-modal-create-drive');
        if (m) m.style.display = 'none';
      },
      viewDrive: function(id) {
        alert('Opening Candidate Roster and Results for Placement Drive: ' + id);
      },
      openUploadRosterModal: function(driveId) {
        const m = document.getElementById('vd-modal-upload-roster');
        if (m) {
          m.style.display = 'flex';
          const input = document.getElementById('vd-upload-drive-id');
          if (input) input.value = driveId || '';
        }
      },
      closeUploadRosterModal: function() {
        const m = document.getElementById('vd-modal-upload-roster');
        if (m) m.style.display = 'none';
      },
      dryRunValidateRoster: function() {
        alert('Validation preview completed! 2 valid student rows, 0 invalid rows, 0 duplicates detected.');
        const c = document.getElementById('vd-roster-preview-container');
        if (c) {
          c.style.display = 'block';
          c.innerHTML = '<span style="color: #16a34a; font-weight: 600;">✓ Validation Passed:</span> 2 rows ready to commit (Ramesh Patil - Fitter, Sunil Gaikwad - Electrician).';
        }
      },
      submitUploadRoster: function() {
        alert('Student roster uploaded successfully! Candidates added to sourcing pool and registered for this campus placement drive.');
        const m = document.getElementById('vd-modal-upload-roster');
        if (m) m.style.display = 'none';
      }
    };

    // Auto-open modal if specified in URL query for preview inspection
    try {
      const urlParams = new URLSearchParams(window.location.search);
      const requestedModal = urlParams.get('modal');
      if (requestedModal === 'add-site' || requestedModal === 'site') {
        const m = document.getElementById('vd-modal-add-site');
        if (m) m.style.display = 'flex';
      } else if (requestedModal === 'create-shift' || requestedModal === 'shift') {
        const m = document.getElementById('vd-modal-create-shift');
        if (m) m.style.display = 'flex';
      } else if (requestedModal === 'assign-deployment' || requestedModal === 'deployment') {
        const m = document.getElementById('vd-modal-assign-deployment');
        if (m) m.style.display = 'flex';
      } else if (requestedModal === 'calculate-overtime' || requestedModal === 'calculate' || requestedModal === 'calculate-ot') {
        const m = document.getElementById('vd-modal-calculate-ot');
        if (m) m.style.display = 'flex';
      } else if (requestedModal === 'approve-overtime' || requestedModal === 'approve' || requestedModal === 'approve-ot') {
        const m = document.getElementById('vd-modal-approve-ot');
        if (m) m.style.display = 'flex';
      } else if (requestedModal === 'reject-overtime' || requestedModal === 'reject' || requestedModal === 'reject-ot') {
        const m = document.getElementById('vd-modal-reject-ot');
        if (m) m.style.display = 'flex';
      } else if (requestedModal === 'batch-approve-overtime' || requestedModal === 'batch' || requestedModal === 'batch-approve-ot') {
        const m = document.getElementById('vd-modal-batch-approve-ot');
        if (m) m.style.display = 'flex';
      } else if (requestedModal === 'create-drive' || requestedModal === 'drive') {
        const m = document.getElementById('vd-modal-create-drive');
        if (m) m.style.display = 'flex';
      }
    } catch (e) {}
  </script>
</body>
</html>`;
}

// Mock User Contexts for Preview
const mockOpsContext: WebAppContext = {
  user: {
    id: "usr-ops-lead",
    roleId: "role-ops",
    roleName: SystemRole.OPS,
    clientCompanyId: null,
    instituteId: null,
    employeeId: null,
    email: "operations.lead@vdworkforce.com",
    phone: "9876543210",
    status: "ACTIVE",
    lastLoginAt: new Date().toISOString(),
    createdAt: "2026-10-01T00:00:00Z",
  },
  role: SystemRole.OPS,
  token: "mock-session-token",
  isAuthenticated: true,
  isLoading: false,
  error: null,
  activePath: "/ops",
};

const mockClientContext: WebAppContext = {
  user: {
    id: "usr-client-mgr",
    roleId: "role-client",
    roleName: SystemRole.CLIENT,
    clientCompanyId: "client-tata-prec-001",
    instituteId: null,
    employeeId: null,
    email: "hr.manager@tataprecision.com",
    phone: "9876543211",
    status: "ACTIVE",
    lastLoginAt: new Date().toISOString(),
    createdAt: "2026-10-01T00:00:00Z",
  },
  role: SystemRole.CLIENT,
  token: "mock-session-token",
  isAuthenticated: true,
  isLoading: false,
  error: null,
  activePath: "/client",
  clientTenantName: "Tata Precision Ltd",
};

const mockInstituteContext: WebAppContext = {
  user: {
    id: "usr-inst-coord",
    roleId: "role-institute",
    roleName: SystemRole.INSTITUTE,
    clientCompanyId: null,
    instituteId: "inst-polytech-01",
    employeeId: null,
    email: "placement@government-polytechnic.edu.in",
    phone: "9876543212",
    status: "ACTIVE",
    lastLoginAt: new Date().toISOString(),
    createdAt: "2026-10-01T00:00:00Z",
  },
  role: SystemRole.INSTITUTE,
  token: "mock-session-token",
  isAuthenticated: true,
  isLoading: false,
  error: null,
  activePath: "/institute",
};

// ==============================================================================
// VIEW GENERATORS
// ==============================================================================

function buildOpsOverview(): string {
  const crumbs = renderBreadcrumbs([{ label: "Home", href: "/ops" }, { label: "Ops Overview" }]);
  const header = renderPageHeader(
    "VD Ops Control Panel",
    "Real-time operational metrics across deployed sites and workforce",
    `<button class="vd-btn vd-btn-primary" onclick="alert('Navigating to candidate intake wizard')">+ New Onboarding</button>`,
  );

  const statsGrid = `
<div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 16px; margin-bottom: 24px;">
  ${renderStatCard({
    title: "Total Deployed Headcount",
    value: "1,248",
    subtitle: "Across 14 client industrial sites",
    trend: { direction: "up", text: "+8.4% this month" },
    icon: "👥",
  })}
  ${renderStatCard({
    title: "Active Corporate Clients",
    value: "24",
    subtitle: "Automotive, Engineering, Precision",
    trend: { direction: "neutral", text: "100% active SLAs" },
    icon: "🏢",
  })}
  ${renderStatCard({
    title: "Pending KYC Verifications",
    value: "38",
    subtitle: "Aadhaar & Bank passbook pending",
    trend: { direction: "down", text: "-12 from yesterday" },
    icon: "📄",
  })}
  ${renderStatCard({
    title: "Monthly Payroll Volume",
    value: formatPaiseToRupees(2685000000),
    subtitle: "Guaranteed integer paise calculations",
    trend: { direction: "up", text: "Disbursed on 1st" },
    icon: "💰",
  })}
</div>`;

  const recentEmployees = [
    { id: "1", code: "VDWF-2026-0042", name: "Anand Verma", trade: "CNC Operator", status: "ACTIVE", client: "Tata Precision" },
    { id: "2", code: "VDWF-2026-0043", name: "Pooja Sharma", trade: "Quality Inspector", status: "PROBATION", client: "Bajaj Auto" },
    { id: "3", code: "VDWF-2026-0044", name: "Ramesh Patel", trade: "Industrial Electrician", status: "ACTIVE", client: "Mahindra Heavy" },
    { id: "4", code: "VDWF-2026-0045", name: "Suresh Yadav", trade: "Welder (MIG/TIG)", status: "ACTIVE", client: "Tata Precision" },
  ];

  const columns = [
    { key: "code", header: "Emp Code", width: "140px", render: (r: any) => `<span class="vd-mono">${r.code}</span>` },
    { key: "name", header: "Full Name", width: "180px", sortable: true },
    { key: "trade", header: "Trade Specialization" },
    { key: "client", header: "Deployed Client" },
    { key: "status", header: "Status", width: "120px", render: (r: any) => renderStatusBadge(r.status) },
  ];

  const tableHtml = renderDataTable(columns, recentEmployees, { striped: true, selectable: true });
  const tableSection = renderContentSection("Recently Deployed Workforce", tableHtml, "Latest deployment assignments across industrial manufacturing clients");

  const recentAudits = [
    renderAuditItem({
      id: "aud-01",
      actorRole: "OPS_ADMIN",
      action: "UPDATE",
      entityType: "EMPLOYEE",
      entityId: "emp-9876-0012",
      createdAt: "Today at 14:32",
      status: "SUCCESS",
      reason: "Updated statutory bank IFSC code following bank branch consolidation",
    }),
    renderAuditItem({
      id: "aud-02",
      actorRole: "RECRUITER",
      action: "CREATE",
      entityType: "DOCUMENT",
      entityId: "doc-aadhaar-0045",
      createdAt: "Today at 12:15",
      status: "SUCCESS",
      reason: "Uploaded verified Aadhaar card to private Cloudflare R2 bucket",
    }),
  ];

  const auditSection = renderContentSection("Recent Immutable Audit Trail", recentAudits.join(""), "Append-only security log with correlated actor and entity records");

  const pageBody = renderPageContainer(crumbs + header + statsGrid + tableSection + auditSection);
  return renderAppShell(mockOpsContext, "VD Ops Control Panel", ["Home", "Ops"], pageBody);
}

const sampleClients: ClientCompanyRecord[] = [
  {
    id: "client-tata-prec-001",
    companyName: "Tata Precision Ltd",
    tradeName: "Automotive Precision Machining",
    billingAddress: "Plot 42, GIDC Industrial Estate, Sanand, Ahmedabad, Gujarat 382170",
    gstin: "24AAACT1234A1Z5",
    pan: "AAACT1234A",
    primaryContactName: "Rajesh Malhotra",
    primaryContactPhone: "9876543211",
    primaryContactEmail: "hr.manager@tataprecision.com",
    contractStartDate: "2026-01-01",
    contractEndDate: "2026-12-31",
    contractReference: "TATA-VDWF-2026-01",
    contractStatus: "ACTIVE",
    contractTerms: "Turnkey staffing for CNC & Quality teams with 30-day notice for scaling headcount.",
    billingRatePaise: 2850000,
    billingUnit: "MONTHLY",
    paymentTermsDays: 30,
    status: "ACTIVE",
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-10-01T00:00:00Z",
  },
  {
    id: "client-bajaj-auto-002",
    companyName: "Bajaj Automotive Components",
    tradeName: "Forging & Assembly",
    billingAddress: "Sector 18, Waluj MIDC, Chhatrapati Sambhajinagar, Maharashtra 431136",
    gstin: "27AAACB5678B1Z2",
    pan: "AAACB5678B",
    primaryContactName: "Sunil Kulkarni",
    primaryContactPhone: "9876543222",
    primaryContactEmail: "plant.hr@bajajauto.example.com",
    contractStartDate: "2025-06-01",
    contractEndDate: "2026-05-31",
    contractReference: "BAJAJ-SLA-4412",
    contractStatus: "ACTIVE",
    contractTerms: "Industrial assembly floor technicians on 2-shift rotation.",
    billingRatePaise: 2400000,
    billingUnit: "MONTHLY",
    paymentTermsDays: 45,
    status: "ACTIVE",
    createdAt: "2025-06-01T00:00:00Z",
    updatedAt: "2026-09-15T00:00:00Z",
  },
  {
    id: "client-mah-heavy-003",
    companyName: "Mahindra Heavy Engineering",
    tradeName: "Structural Fabrication",
    billingAddress: "Gate 3, Heavy Industrial Area, Pimpri, Pune, Maharashtra 411018",
    gstin: "27AAACM9012C1Z9",
    pan: "AAACM9012C",
    primaryContactName: "Vikram Singhania",
    primaryContactPhone: "9876543233",
    primaryContactEmail: "procurement@mahindraheavy.example.com",
    contractStartDate: "2026-03-01",
    contractEndDate: "2027-02-28",
    contractReference: "MAH-ENG-2026-09",
    contractStatus: "ACTIVE",
    contractTerms: "Certified welders and structural fabricators under direct supervisor oversight.",
    billingRatePaise: 3200000,
    billingUnit: "MONTHLY",
    paymentTermsDays: 15,
    status: "ACTIVE",
    createdAt: "2026-03-01T00:00:00Z",
    updatedAt: "2026-09-20T00:00:00Z",
  },
  {
    id: "client-bharat-gear-004",
    companyName: "Bharat Gear Systems",
    tradeName: "Gear Manufacturing",
    billingAddress: "Plot 88, Sector 24, Faridabad, Haryana 121005",
    gstin: "06AAACB3456D1Z1",
    pan: "AAACB3456D",
    primaryContactName: "Praveen Deshmukh",
    primaryContactPhone: "9876543244",
    primaryContactEmail: "praveen.d@bharatgear.example.com",
    contractStartDate: "2025-01-01",
    contractEndDate: "2025-12-31",
    contractReference: "BGS-CON-2025-01",
    contractStatus: "EXPIRED",
    contractTerms: "Annual renewal pending commercial terms negotiation.",
    billingRatePaise: 18000,
    billingUnit: "HOURLY",
    paymentTermsDays: 30,
    status: "INACTIVE",
    createdAt: "2025-01-01T00:00:00Z",
    updatedAt: "2026-01-02T00:00:00Z",
  },
];

function buildOpsClients(): string {
  const pageBody = renderClientManagementView(mockOpsContext, {
    clients: sampleClients,
    total: sampleClients.length,
    page: 1,
    limit: 10,
  });

  const samplePortalUsers: Record<string, any[]> = {
    "client-tata-prec-001": [
      {
        id: "usr-client-001",
        email: "hr.manager@tataprecision.com",
        phone: "9876543211",
        status: "ACTIVE",
        roleName: "CLIENT",
        clientCompanyId: "client-tata-prec-001",
        lastLoginAt: "2026-10-06T14:20:00Z",
        createdAt: "2026-01-01T00:00:00Z",
        updatedAt: "2026-10-06T14:20:00Z",
      },
      {
        id: "usr-client-002",
        email: "plant.supervisor@tataprecision.com",
        phone: "9876543212",
        status: "ACTIVE",
        roleName: "CLIENT",
        clientCompanyId: "client-tata-prec-001",
        lastLoginAt: null,
        createdAt: "2026-03-15T00:00:00Z",
        updatedAt: "2026-03-15T00:00:00Z",
      },
    ],
  };

  const detailsMap: Record<string, string> = {};
  const editsMap: Record<string, string> = {};
  for (const c of sampleClients) {
    detailsMap[c.id] = renderClientDetailsViewContent(c, samplePortalUsers[c.id] || []);
    editsMap[c.id] = renderEditClientFormContent(c);
  }

  const provisionModalHtml = `
    <div id="vd-provision-user-modal-container">
      ${renderProvisionClientUserModal("client-tata-prec-001")}
    </div>
  `;

  const clientScript = `
  <script>
    window.vdClientsData = {
      details: ${JSON.stringify(detailsMap)},
      edits: ${JSON.stringify(editsMap)},
    };
    window.vdClients = {
      openAddModal: function() {
        const m = document.getElementById('vd-add-client-modal');
        if (m) m.style.display = 'flex';
      },
      closeModal: function(modalId) {
        const m = document.getElementById(modalId);
        if (m) m.style.display = 'none';
      },
      openEditModal: function(clientId) {
        const content = window.vdClientsData.edits[clientId];
        const body = document.getElementById('vd-edit-client-modal-body');
        if (body && content) body.innerHTML = content;
        const m = document.getElementById('vd-edit-client-modal');
        if (m) m.style.display = 'flex';
      },
      openDetailsModal: function(clientId) {
        const content = window.vdClientsData.details[clientId];
        const body = document.getElementById('vd-client-details-modal-body');
        if (body && content) body.innerHTML = content;
        const m = document.getElementById('vd-client-details-modal');
        if (m) m.style.display = 'flex';
      },
      openAddUserModal: function(clientId) {
        const m = document.getElementById('vd-provision-user-modal');
        if (m) m.style.display = 'flex';
      },
      submitAddForm: function(form) {
        alert('Client Company Created successfully! (Validated with integer paise billing rate)');
        this.closeModal('vd-add-client-modal');
      },
      submitEditForm: function(form, clientId) {
        alert('Client Company updated successfully! (Audit log: CLIENT_UPDATED)');
        this.closeModal('vd-edit-client-modal');
      },
      submitProvisionUserForm: function(form, clientId) {
        const email = form.email.value;
        alert('Portal Login Provisioned successfully for: ' + email + ' (Bound to CLIENT role and tenant ' + clientId + ')');
        this.closeModal('vd-provision-user-modal');
      },
      confirmToggleUserStatus: function(clientId, userId, newStatus, email) {
        if (confirm('Are you sure you want to change status to ' + newStatus + ' for user: ' + email + '? Active sessions will be revoked.')) {
          alert('User status updated to ' + newStatus + ' (Audit log: CLIENT_USER_STATUS_CHANGED)');
        }
      },
      confirmResetUserPassword: function(clientId, userId, email) {
        if (confirm('Initiate secure password reset for ' + email + '? Any active sessions will be immediately terminated.')) {
          alert('Password reset initiated successfully! (Single-use token generated and recorded)');
        }
      }
    };
  </script>
  `;

  return renderAppShell(
    { ...mockOpsContext, activePath: "/ops/clients" },
    "Client Management",
    ["Home", "Clients"],
    pageBody + provisionModalHtml + clientScript,
  );
}

const sampleSites: SiteRecord[] = [
  {
    id: "site-tata-sanand-01",
    clientCompanyId: "client-tata-prec-001",
    clientCompanyName: "Tata Precision Ltd",
    siteName: "Sanand Plant 1 (Assembly & Precision Machining)",
    siteCode: "TATA-SND-01",
    description: "Main automotive transmission manufacturing facility",
    address: "Plot 42, GIDC Phase II, Sanand Industrial Estate, Ahmedabad, Gujarat 382170",
    latitude: 22.9868,
    longitude: 72.3789,
    geofenceRadiusMeters: 300,
    punchPolicy: "GPS",
    status: "ACTIVE",
    createdAt: "2026-01-15T00:00:00Z",
    updatedAt: "2026-10-01T00:00:00Z",
  },
  {
    id: "site-bajaj-chakan-02",
    clientCompanyId: "client-bajaj-auto-002",
    clientCompanyName: "Bajaj Automotive Components",
    siteName: "Chakan Plant 2 (Forging & Heat Treatment)",
    siteCode: "BAJAJ-CHK-02",
    description: "Component forging and thermal treatment line",
    address: "Plot 18, MIDC Phase III, Chakan, Pune, Maharashtra 410501",
    latitude: 18.7583,
    longitude: 73.8567,
    geofenceRadiusMeters: 250,
    punchPolicy: "BIOMETRIC",
    status: "ACTIVE",
    createdAt: "2026-02-01T00:00:00Z",
    updatedAt: "2026-09-15T00:00:00Z",
  },
  {
    id: "site-mah-pimpri-03",
    clientCompanyId: "client-mah-heavy-003",
    clientCompanyName: "Mahindra Heavy Engineering",
    siteName: "Pimpri Heavy Fabrication Yard",
    siteCode: "MAH-PMP-03",
    description: "Heavy structural chassis welding and hydraulic testing yard",
    address: "Gate 3, Heavy Industrial Area, Pimpri, Pune, Maharashtra 411018",
    latitude: 18.6298,
    longitude: 73.7997,
    geofenceRadiusMeters: 500,
    punchPolicy: "FACE",
    status: "ACTIVE",
    createdAt: "2026-03-01T00:00:00Z",
    updatedAt: "2026-09-20T00:00:00Z",
  },
];

const sampleShifts: ShiftRecord[] = [
  {
    id: "shift-tata-gen-01",
    clientCompanyId: "client-tata-prec-001",
    clientCompanyName: "Tata Precision Ltd",
    siteId: "site-tata-sanand-01",
    siteName: "Sanand Plant 1 (Assembly & Precision Machining)",
    shiftName: "General Day Shift (G)",
    shiftCode: "GEN-D",
    startTime: "09:00",
    endTime: "18:00",
    graceTimeMinutes: 15,
    breakDurationMinutes: 60,
    workingDurationMinutes: 480,
    isOvernight: false,
    status: "ACTIVE",
    createdAt: "2026-01-15T00:00:00Z",
    updatedAt: "2026-01-15T00:00:00Z",
  },
  {
    id: "shift-tata-morning-02",
    clientCompanyId: "client-tata-prec-001",
    clientCompanyName: "Tata Precision Ltd",
    siteId: "site-tata-sanand-01",
    siteName: "Sanand Plant 1 (Assembly & Precision Machining)",
    shiftName: "Morning Shift (A)",
    shiftCode: "MORN-A",
    startTime: "06:00",
    endTime: "14:30",
    graceTimeMinutes: 10,
    breakDurationMinutes: 45,
    workingDurationMinutes: 465,
    isOvernight: false,
    status: "ACTIVE",
    createdAt: "2026-01-15T00:00:00Z",
    updatedAt: "2026-01-15T00:00:00Z",
  },
  {
    id: "shift-tata-night-03",
    clientCompanyId: "client-tata-prec-001",
    clientCompanyName: "Tata Precision Ltd",
    siteId: "site-tata-sanand-01",
    siteName: "Sanand Plant 1 (Assembly & Precision Machining)",
    shiftName: "Night Shift (C - Overnight)",
    shiftCode: "NGT-C",
    startTime: "22:00",
    endTime: "06:30",
    graceTimeMinutes: 15,
    breakDurationMinutes: 45,
    workingDurationMinutes: 465,
    isOvernight: true,
    status: "ACTIVE",
    createdAt: "2026-01-15T00:00:00Z",
    updatedAt: "2026-01-15T00:00:00Z",
  },
];

const sampleDeployments: DeploymentRecord[] = [
  {
    id: "dep-001",
    employeeId: "emp-101",
    employeeCode: "VDWF-2026-0042",
    employeeName: "Anand Verma",
    employeePhone: "9876543210",
    clientCompanyId: "client-tata-prec-001",
    clientCompanyName: "Tata Precision Ltd",
    siteId: "site-tata-sanand-01",
    siteName: "Sanand Plant 1 (Assembly & Precision Machining)",
    shiftId: "shift-tata-gen-01",
    shiftName: "General Day Shift (G)",
    startDate: "2026-02-01",
    endDate: null,
    billingRatePaise: 2850000,
    billingCycle: "MONTHLY",
    trade: "CNC Machine Operator",
    status: "ACTIVE",
    notes: "Primary 5-axis CNC operator assigned to transmission assembly lines.",
    createdAt: "2026-02-01T00:00:00Z",
    updatedAt: "2026-10-01T00:00:00Z",
  },
  {
    id: "dep-002",
    employeeId: "emp-102",
    employeeCode: "VDWF-2026-0043",
    employeeName: "Pooja Sharma",
    employeePhone: "9876543211",
    clientCompanyId: "client-bajaj-auto-002",
    clientCompanyName: "Bajaj Automotive Components",
    siteId: "site-bajaj-chakan-02",
    siteName: "Chakan Plant 2 (Forging & Heat Treatment)",
    shiftId: "shift-tata-morning-02",
    shiftName: "Morning Shift (A)",
    startDate: "2026-03-01",
    endDate: null,
    billingRatePaise: 2400000,
    billingCycle: "MONTHLY",
    trade: "Quality Inspector",
    status: "ACTIVE",
    notes: "CMM machine quality inspection and ISO audit documentation.",
    createdAt: "2026-03-01T00:00:00Z",
    updatedAt: "2026-09-15T00:00:00Z",
  },
  {
    id: "dep-003",
    employeeId: "emp-103",
    employeeCode: "VDWF-2026-0044",
    employeeName: "Ramesh Patel",
    employeePhone: "9876543212",
    clientCompanyId: "client-mah-heavy-003",
    clientCompanyName: "Mahindra Heavy Engineering",
    siteId: "site-mah-pimpri-03",
    siteName: "Pimpri Heavy Fabrication Yard",
    shiftId: null,
    shiftName: null,
    startDate: "2026-03-15",
    endDate: null,
    billingRatePaise: 3200000,
    billingCycle: "MONTHLY",
    trade: "Industrial Electrician",
    status: "ACTIVE",
    notes: "Substation and panel wiring maintenance across fabrication yard.",
    createdAt: "2026-03-15T00:00:00Z",
    updatedAt: "2026-09-20T00:00:00Z",
  },
];

const sampleOvertimeRequests: OvertimeRecord[] = [
  {
    id: "ot-rec-001",
    employeeId: "emp-101",
    employeeCode: "VDWF-2026-0042",
    employeeName: "Anand Verma",
    employeeTrade: "CNC Machine Operator",
    deploymentId: "dep-001",
    attendanceRecordId: "att-rec-901",
    clientCompanyId: "client-tata-prec-001",
    clientCompanyName: "Tata Precision Ltd",
    siteId: "site-tata-sanand-01",
    siteName: "Sanand Plant 1 (Machining)",
    shiftId: "shift-tata-gen-01",
    shiftName: "General Day Shift (G)",
    overtimeDate: "2026-10-20",
    otMinutes: 150,
    otHours: 2.5,
    hourlyRatePaise: 13702,
    rateMultiplier: 2.0,
    estimatedPayPaise: 68510,
    status: "PENDING",
    approvedByUserId: null,
    approvedByName: null,
    approvedAt: null,
    rejectionReason: null,
    notes: "Urgent automotive batch run for tooling calibration",
    approvalChannel: null,
    createdAt: "2026-10-20T19:30:00Z",
    updatedAt: "2026-10-20T19:30:00Z",
  },
  {
    id: "ot-rec-002",
    employeeId: "emp-102",
    employeeCode: "VDWF-2026-0043",
    employeeName: "Pooja Sharma",
    employeeTrade: "Quality Inspector",
    deploymentId: "dep-002",
    attendanceRecordId: "att-rec-902",
    clientCompanyId: "client-bajaj-auto-002",
    clientCompanyName: "Bajaj Automotive Components",
    siteId: "site-bajaj-chakan-02",
    siteName: "Chakan Plant 2 (Forging)",
    shiftId: "shift-tata-morning-02",
    shiftName: "Morning Shift (A)",
    overtimeDate: "2026-10-20",
    otMinutes: 90,
    otHours: 1.5,
    hourlyRatePaise: 11538,
    rateMultiplier: 2.0,
    estimatedPayPaise: 34614,
    status: "APPROVED",
    approvedByUserId: "usr-client-01",
    approvedByName: "Vikram Mehta (Plant Ops Manager)",
    approvedAt: "2026-10-21T09:15:00Z",
    rejectionReason: null,
    notes: "Verified against QA batch inspection log sheet",
    approvalChannel: "CLIENT",
    createdAt: "2026-10-20T18:45:00Z",
    updatedAt: "2026-10-21T09:15:00Z",
  },
  {
    id: "ot-rec-003",
    employeeId: "emp-103",
    employeeCode: "VDWF-2026-0044",
    employeeName: "Ramesh Patel",
    employeeTrade: "Industrial Electrician",
    deploymentId: "dep-003",
    attendanceRecordId: "att-rec-903",
    clientCompanyId: "client-lt-heavy-003",
    clientCompanyName: "L&T Heavy Engineering",
    siteId: "site-lt-hazira-03",
    siteName: "Hazira Heavy Fab Yard",
    shiftId: "shift-tata-gen-01",
    shiftName: "General Day Shift (G)",
    overtimeDate: "2026-10-19",
    otMinutes: 120,
    otHours: 2.0,
    hourlyRatePaise: 15385,
    rateMultiplier: 2.0,
    estimatedPayPaise: 61540,
    status: "APPROVED",
    approvedByUserId: "usr-ops-01",
    approvedByName: "Central Operations Desk Admin",
    approvedAt: "2026-10-20T11:00:00Z",
    rejectionReason: null,
    notes: "Emergency transformer maintenance overtime pre-cleared by site head",
    approvalChannel: "OPS",
    createdAt: "2026-10-19T19:00:00Z",
    updatedAt: "2026-10-20T11:00:00Z",
  },
  {
    id: "ot-rec-004",
    employeeId: "emp-101",
    employeeCode: "VDWF-2026-0042",
    employeeName: "Anand Verma",
    employeeTrade: "CNC Machine Operator",
    deploymentId: "dep-001",
    attendanceRecordId: "att-rec-904",
    clientCompanyId: "client-tata-prec-001",
    clientCompanyName: "Tata Precision Ltd",
    siteId: "site-tata-sanand-01",
    siteName: "Sanand Plant 1 (Machining)",
    shiftId: "shift-tata-gen-01",
    shiftName: "General Day Shift (G)",
    overtimeDate: "2026-10-18",
    otMinutes: 30,
    otHours: 0.5,
    hourlyRatePaise: 13702,
    rateMultiplier: 2.0,
    estimatedPayPaise: 13702,
    status: "REJECTED",
    approvedByUserId: "usr-client-01",
    approvedByName: "Vikram Mehta",
    approvedAt: "2026-10-19T08:30:00Z",
    rejectionReason: "Biometric clock-out discrepancy - work station was shutdown at scheduled shift end",
    notes: "Shift supervisor flagged line log conflict",
    approvalChannel: "CLIENT",
    createdAt: "2026-10-18T18:15:00Z",
    updatedAt: "2026-10-19T08:30:00Z",
  },
];

function buildOpsSites(openModal?: boolean): string {
  let pageBody = renderSiteManagementView(mockOpsContext, {
    sites: sampleSites,
    total: sampleSites.length,
    page: 1,
    limit: 10,
    clientsList: sampleClients.map((c) => ({ id: c.id, name: c.companyName })),
  });
  if (openModal) {
    pageBody = pageBody.replace('id="vd-modal-add-site" class="vd-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="vd-modal-add-site-title" style="display: none;"', 'id="vd-modal-add-site" class="vd-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="vd-modal-add-site-title" style="display: flex;"');
  }
  return renderAppShell(
    { ...mockOpsContext, activePath: "/ops/sites" },
    "Worksites & Geofencing Directory",
    ["Home", "Worksites"],
    pageBody,
  );
}

function buildOpsShifts(openModal?: boolean): string {
  let pageBody = renderShiftManagementView(mockOpsContext, {
    shifts: sampleShifts,
    total: sampleShifts.length,
    page: 1,
    limit: 10,
    clientsList: sampleClients.map((c) => ({ id: c.id, name: c.companyName })),
    sitesList: sampleSites.map((s) => ({ id: s.id, name: s.siteName, clientId: s.clientCompanyId })),
  });
  if (openModal) {
    pageBody = pageBody.replace('id="vd-modal-create-shift" class="vd-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="vd-modal-create-shift-title" style="display: none;"', 'id="vd-modal-create-shift" class="vd-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="vd-modal-create-shift-title" style="display: flex;"');
  }
  return renderAppShell(
    { ...mockOpsContext, activePath: "/ops/shifts" },
    "Work Shifts Master",
    ["Home", "Shifts"],
    pageBody,
  );
}

function buildOpsDeployments(openModal?: boolean): string {
  let pageBody = renderDeploymentManagementView(mockOpsContext, {
    deployments: sampleDeployments,
    total: sampleDeployments.length,
    page: 1,
    limit: 10,
    employeesList: [
      { id: "emp-101", employeeCode: "VDWF-2026-0042", name: "Anand Verma", trade: "CNC Machine Operator" },
      { id: "emp-102", employeeCode: "VDWF-2026-0043", name: "Pooja Sharma", trade: "Quality Inspector" },
      { id: "emp-103", employeeCode: "VDWF-2026-0044", name: "Ramesh Patel", trade: "Industrial Electrician" },
    ],
    clientsList: sampleClients.map((c) => ({ id: c.id, name: c.companyName })),
    sitesList: sampleSites.map((s) => ({ id: s.id, name: s.siteName, clientId: s.clientCompanyId })),
    shiftsList: sampleShifts.map((s) => ({ id: s.id, name: s.shiftName, clientId: s.clientCompanyId, siteId: s.siteId })),
  });
  if (openModal) {
    pageBody = pageBody.replace('id="vd-modal-assign-deployment" class="vd-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="vd-modal-assign-deployment-title" style="display: none;"', 'id="vd-modal-assign-deployment" class="vd-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="vd-modal-assign-deployment-title" style="display: flex;"');
  }
  return renderAppShell(
    { ...mockOpsContext, activePath: "/ops/deployments" },
    "Workforce Deployments Engine",
    ["Home", "Deployments"],
    pageBody,
  );
}

function buildOpsOvertime(openModal?: string | null): string {
  let pageBody = renderOvertimeManagementView(mockOpsContext, {
    overtimeRequests: sampleOvertimeRequests,
    total: sampleOvertimeRequests.length,
    page: 1,
    limit: 10,
    clientsList: sampleClients.map((c) => ({ id: c.id, name: c.companyName })),
    sitesList: sampleSites.map((s) => ({ id: s.id, name: s.siteName, clientId: s.clientCompanyId })),
    employeesList: [
      { id: "emp-101", employeeCode: "VDWF-2026-0042", name: "Anand Verma", trade: "CNC Machine Operator" },
      { id: "emp-102", employeeCode: "VDWF-2026-0043", name: "Pooja Sharma", trade: "Quality Inspector" },
      { id: "emp-103", employeeCode: "VDWF-2026-0044", name: "Ramesh Patel", trade: "Industrial Electrician" },
    ],
  });

  if (openModal === "calculate-overtime" || openModal === "calculate" || openModal === "calculate-ot") {
    pageBody = pageBody.replace(
      'id="vd-modal-calculate-ot" class="vd-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="vd-modal-calculate-ot-title" style="display: none;"',
      'id="vd-modal-calculate-ot" class="vd-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="vd-modal-calculate-ot-title" style="display: flex;"',
    );
  } else if (openModal === "approve-overtime" || openModal === "approve" || openModal === "approve-ot") {
    pageBody = pageBody.replace(
      'id="vd-modal-approve-ot" class="vd-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="vd-modal-approve-ot-title" style="display: none;"',
      'id="vd-modal-approve-ot" class="vd-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="vd-modal-approve-ot-title" style="display: flex;"',
    );
  } else if (openModal === "reject-overtime" || openModal === "reject" || openModal === "reject-ot") {
    pageBody = pageBody.replace(
      'id="vd-modal-reject-ot" class="vd-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="vd-modal-reject-ot-title" style="display: none;"',
      'id="vd-modal-reject-ot" class="vd-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="vd-modal-reject-ot-title" style="display: flex;"',
    );
  } else if (openModal === "batch-approve-overtime" || openModal === "batch" || openModal === "batch-approve-ot") {
    pageBody = pageBody.replace(
      'id="vd-modal-batch-approve-ot" class="vd-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="vd-modal-batch-approve-ot-title" style="display: none;"',
      'id="vd-modal-batch-approve-ot" class="vd-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="vd-modal-batch-approve-ot-title" style="display: flex;"',
    );
  }

  return renderAppShell(
    { ...mockOpsContext, activePath: "/ops/overtime" },
    "Overtime Verification & Calculation Hub",
    ["Home", "Workforce Operations", "Overtime"],
    pageBody,
  );
}

const sampleAttendanceRecords: AttendanceRecord[] = [
  {
    id: "att-rec-001",
    employeeId: "emp-101",
    employeeName: "Anand Verma",
    employeeCode: "VDWF-2026-0042",
    employeeTrade: "CNC Machine Operator",
    clientCompanyId: "client-001",
    clientCompanyName: "Tata Precision Engineering",
    siteId: "site-001",
    siteName: "Tata Precision Plant 1 - Pune",
    shiftId: "shift-001",
    shiftName: "Day General (08:00 - 17:00)",
    attendanceDate: "2026-10-21",
    status: "PRESENT",
    firstInTime: "2026-10-21T07:55:00.000Z",
    lastOutTime: "2026-10-21T17:05:00.000Z",
    totalWorkMinutes: 550,
    overtimeMinutes: 70,
    isLate: false,
    lateMinutes: 0,
    isCorrected: false,
    createdAt: "2026-10-21T07:55:00.000Z",
    updatedAt: "2026-10-21T17:05:00.000Z",
  },
  {
    id: "att-rec-002",
    employeeId: "emp-102",
    employeeName: "Pooja Sharma",
    employeeCode: "VDWF-2026-0043",
    employeeTrade: "Quality Inspector",
    clientCompanyId: "client-001",
    clientCompanyName: "Tata Precision Engineering",
    siteId: "site-001",
    siteName: "Tata Precision Plant 1 - Pune",
    shiftId: "shift-001",
    shiftName: "Day General (08:00 - 17:00)",
    attendanceDate: "2026-10-21",
    status: "PRESENT",
    firstInTime: "2026-10-21T08:28:00.000Z",
    lastOutTime: "2026-10-21T17:00:00.000Z",
    totalWorkMinutes: 512,
    overtimeMinutes: 0,
    isLate: true,
    lateMinutes: 28,
    isCorrected: false,
    createdAt: "2026-10-21T08:28:00.000Z",
    updatedAt: "2026-10-21T17:00:00.000Z",
  },
  {
    id: "att-rec-003",
    employeeId: "emp-103",
    employeeName: "Ramesh Patel",
    employeeCode: "VDWF-2026-0044",
    employeeTrade: "Industrial Electrician",
    clientCompanyId: "client-002",
    clientCompanyName: "Mahindra Logistics Hub",
    siteId: "site-002",
    siteName: "Chakan Distribution Center",
    shiftId: "shift-002",
    shiftName: "Morning Shift (07:00 - 15:30)",
    attendanceDate: "2026-10-21",
    status: "ABSENT",
    firstInTime: null,
    lastOutTime: null,
    totalWorkMinutes: 0,
    overtimeMinutes: 0,
    isLate: false,
    lateMinutes: 0,
    isCorrected: false,
    createdAt: "2026-10-21T09:00:00.000Z",
    updatedAt: "2026-10-21T09:00:00.000Z",
  },
  {
    id: "att-rec-004",
    employeeId: "emp-104",
    employeeName: "Sunil Gaikwad",
    employeeCode: "VDWF-2026-0045",
    employeeTrade: "Heavy Crane Rigger",
    clientCompanyId: "client-001",
    clientCompanyName: "Tata Precision Engineering",
    siteId: "site-001",
    siteName: "Tata Precision Plant 1 - Pune",
    shiftId: "shift-001",
    shiftName: "Day General (08:00 - 17:00)",
    attendanceDate: "2026-10-21",
    status: "PRESENT",
    firstInTime: "2026-10-21T08:00:00.000Z",
    lastOutTime: "2026-10-21T17:00:00.000Z",
    totalWorkMinutes: 540,
    overtimeMinutes: 0,
    isLate: false,
    lateMinutes: 0,
    isCorrected: true,
    correctionReason: "Optical turnstile scanner cable fault; supervisor verified manual muster roll entry",
    correctedByName: "ops@vdworkforce.com",
    createdAt: "2026-10-21T08:00:00.000Z",
    updatedAt: "2026-10-21T18:00:00.000Z",
  },
  {
    id: "att-rec-005",
    employeeId: "emp-105",
    employeeName: "Dinesh Rawat",
    employeeCode: "VDWF-2026-0046",
    employeeTrade: "Structural Welder",
    clientCompanyId: "client-002",
    clientCompanyName: "Mahindra Logistics Hub",
    siteId: "site-002",
    siteName: "Chakan Distribution Center",
    shiftId: "shift-002",
    shiftName: "Morning Shift (07:00 - 15:30)",
    attendanceDate: "2026-10-21",
    status: "ON_LEAVE",
    firstInTime: null,
    lastOutTime: null,
    totalWorkMinutes: 0,
    overtimeMinutes: 0,
    isLate: false,
    lateMinutes: 0,
    isCorrected: false,
    createdAt: "2026-10-21T07:00:00.000Z",
    updatedAt: "2026-10-21T07:00:00.000Z",
  },
];

function buildOpsAttendance(openModal?: string | null): string {
  let activeModal: "CORRECTION" | "QR_CODE" | "DEVICE_REGISTER" | null = null;
  if (openModal === "correction") activeModal = "CORRECTION";
  if (openModal === "qr" || openModal === "qr-nonce") activeModal = "QR_CODE";
  if (openModal === "device" || openModal === "register-device") activeModal = "DEVICE_REGISTER";

  let pageBody = renderAttendanceManagementView(mockOpsContext, {
    attendanceRecords: sampleAttendanceRecords,
    summaryMetrics: {
      totalDeployedToday: 120,
      presentCount: 104,
      absentCount: 11,
      lateCount: 8,
      onLeaveCount: 5,
      attendancePercentage: 87,
    },
    total: sampleAttendanceRecords.length,
    page: 1,
    limit: 10,
    selectedRecord: sampleAttendanceRecords[3], // Sunil Gaikwad (corrected)
    activeModal,
    clientsList: sampleClients.map((c) => ({ id: c.id, name: c.companyName })),
    sitesList: sampleSites.map((s) => ({ id: s.id, name: s.siteName, siteCode: s.siteCode })),
  });

  if (activeModal === "CORRECTION") {
    pageBody = pageBody.replace(
      'id="correction-modal" class="vd-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="correction-modal-title" style="display: none;"',
      'id="correction-modal" class="vd-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="correction-modal-title" style="display: flex;"',
    );
  } else if (activeModal === "QR_CODE") {
    pageBody = pageBody.replace(
      'id="qr-modal" class="vd-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="qr-modal-title" style="display: none;"',
      'id="qr-modal" class="vd-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="qr-modal-title" style="display: flex;"',
    );
  } else if (activeModal === "DEVICE_REGISTER") {
    pageBody = pageBody.replace(
      'id="device-modal" class="vd-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="device-modal-title" style="display: none;"',
      'id="device-modal" class="vd-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="device-modal-title" style="display: flex;"',
    );
  }

  return renderAppShell(
    { ...mockOpsContext, activePath: "/ops/attendance" },
    "Attendance & Biometric Operations",
    ["Home", "Workforce Operations", "Attendance"],
    pageBody,
  );
}

const sampleLeaveRequests: LeaveRequestRecord[] = [
  {
    id: "leave-rec-001",
    employeeId: "emp-101",
    employeeName: "Anand Verma",
    employeeCode: "VDWF-2026-0042",
    leaveType: "CASUAL",
    startDate: "2026-10-26",
    endDate: "2026-10-27",
    daysCount: 2.0,
    isPaid: true,
    reason: "Family wedding ceremonies in hometown",
    status: "PENDING",
    approvedByUserId: null,
    approvedByName: null,
    approvedAt: null,
    rejectionReason: null,
    createdAt: "2026-10-21T09:00:00Z",
    updatedAt: "2026-10-21T09:00:00Z",
  },
  {
    id: "leave-rec-002",
    employeeId: "emp-102",
    employeeName: "Pooja Sharma",
    employeeCode: "VDWF-2026-0043",
    leaveType: "SICK",
    startDate: "2026-10-22",
    endDate: "2026-10-22",
    daysCount: 1.0,
    isPaid: true,
    reason: "Doctor consultation and blood tests",
    status: "APPROVED",
    approvedByUserId: "usr-ops-mgr",
    approvedByName: "ops@vdworkforce.com",
    approvedAt: "2026-10-21T11:00:00Z",
    rejectionReason: null,
    createdAt: "2026-10-21T08:30:00Z",
    updatedAt: "2026-10-21T11:00:00Z",
  },
  {
    id: "leave-rec-003",
    employeeId: "emp-103",
    employeeName: "Deepak Patel",
    employeeCode: "VDWF-2026-0044",
    leaveType: "UNPAID",
    startDate: "2026-10-28",
    endDate: "2026-10-30",
    daysCount: 3.0,
    isPaid: false,
    reason: "Personal urgent leave beyond statutory quota",
    status: "PENDING",
    approvedByUserId: null,
    approvedByName: null,
    approvedAt: null,
    rejectionReason: null,
    createdAt: "2026-10-21T12:00:00Z",
    updatedAt: "2026-10-21T12:00:00Z",
  },
];

function buildOpsLeaves(): string {
  const content = renderOpsLeaveQueueView(mockOpsContext, {
    leaveRequests: sampleLeaveRequests,
    total: sampleLeaveRequests.length,
    page: 1,
    limit: 10,
  });

  return renderAppShell(
    { ...mockOpsContext, activePath: "/ops/leaves" },
    "Leave Approval Queue",
    ["Home", "Workforce Operations", "Leave Queue"],
    content,
  );
}

const sampleVacancyRequests: VacancyRequestRecord[] = [
  {
    id: "vac-001",
    clientCompanyId: "client-tata-prec-001",
    clientCompanyName: "Tata Precision Ltd",
    siteId: "site-tata-01",
    siteName: "Tata Precision Sanand Plant 1",
    trade: "FITTER",
    requiredCount: 5,
    fulfilledCount: 3,
    experienceYears: 2,
    requestedStartDate: "2026-11-01",
    urgency: "HIGH",
    status: "FULFILLING",
    notes: "Requires mechanical assembly and torque tool proficiency for Line 3 expansion.",
    matchingCandidatesCount: 4,
    createdByUserId: "usr-client-001",
    createdAt: "2026-10-21T08:00:00.000Z",
    updatedAt: "2026-10-21T10:00:00.000Z",
  },
  {
    id: "vac-002",
    clientCompanyId: "client-tata-prec-001",
    clientCompanyName: "Tata Precision Ltd",
    siteId: "site-tata-02",
    siteName: "Tata Precision Assembly Line B",
    trade: "WELDER",
    requiredCount: 8,
    fulfilledCount: 0,
    experienceYears: 3,
    requestedStartDate: "2026-10-28",
    urgency: "CRITICAL",
    status: "OPEN",
    notes: "TIG welding certification required for high pressure vessel fabrication.",
    matchingCandidatesCount: 3,
    createdByUserId: "usr-client-001",
    createdAt: "2026-10-21T09:30:00.000Z",
    updatedAt: "2026-10-21T09:30:00.000Z",
  },
  {
    id: "vac-003",
    clientCompanyId: "client-bajaj-auto-002",
    clientCompanyName: "Bajaj Auto Components",
    siteId: "site-bajaj-01",
    siteName: "Bajaj Chakan Facility",
    trade: "CNC_OPERATOR",
    requiredCount: 4,
    fulfilledCount: 4,
    experienceYears: 2,
    requestedStartDate: "2026-10-15",
    urgency: "NORMAL",
    status: "FULFILLED",
    notes: "Fanuc and Siemens CNC turning center operators.",
    matchingCandidatesCount: 6,
    createdByUserId: "usr-client-002",
    createdAt: "2026-10-15T08:00:00.000Z",
    updatedAt: "2026-10-19T14:00:00.000Z",
  },
];

function buildOpsVacancies(): string {
  const content = renderOpsVacancyInboxView({
    vacancies: sampleVacancyRequests,
    clientCompanies: sampleClients.map((c) => ({ id: c.id, name: c.companyName })),
    sites: sampleSites.map((s) => ({ id: s.id, name: s.siteName })),
  });

  return renderAppShell(
    { ...mockOpsContext, activePath: "/ops/vacancies" },
    "Vacancy Request Inbox",
    ["Home", "Workforce Operations", "Vacancy Inbox"],
    content,
  );
}

function buildClientVacancies(): string {
  const clientVacancies = sampleVacancyRequests.filter(
    (v) => v.clientCompanyId === "client-tata-prec-001",
  );

  const clientSites = sampleSites
    .filter((s) => s.clientCompanyId === "client-tata-prec-001")
    .map((s) => ({ id: s.id, name: s.siteName }));

  const mainContent = renderClientVacanciesView({
    vacancies: clientVacancies,
    sites: clientSites,
    clientName: "Tata Precision Ltd",
  });

  const modalHtml = renderCreateVacancyModal({
    sites: clientSites,
  });

  const scriptHtml = `
    <script>
      window.openCreateVacancyModal = function() {
        var el = document.getElementById('create-vacancy-modal');
        if (el) el.style.display = 'flex';
      };
      window.closeCreateVacancyModal = function() {
        var el = document.getElementById('create-vacancy-modal');
        if (el) el.style.display = 'none';
      };
      window.handleCreateVacancySubmit = function(e) {
        e.preventDefault();
        alert('Vacancy Request submitted successfully! Ops team has been notified.');
        window.closeCreateVacancyModal();
      };
    </script>
  `;

  return renderClientPortalShell(
    { ...mockClientContext, activePath: "/client/vacancies" },
    "Corporate Portal",
    ["Corporate", "Staffing Requests"],
    mainContent + modalHtml + scriptHtml,
    sampleClients[0]!,
  );
}

const samplePayrollConfig: PayrollConfigurationRecord = {
  id: "default-config",
  name: "Standard Industrial Payroll Policy",
  payCycleStartDay: 1,
  payCycleEndDay: 31,
  payableDaysMode: "CALENDAR_DAYS",
  workHoursPerDay: 8.0,
  otMultiplier: 2.0,
  pfEmployeePercent: 12.0,
  pfEmployerPercent: 12.0,
  pfWageCeilingPaise: 1500000,
  pfRestrictToCeiling: true,
  pfEpsPercent: 8.33,
  pfEdliPercent: 0.50,
  pfAdminPercent: 0.50,
  esicEmployeePercent: 0.75,
  esicEmployerPercent: 3.25,
  esicWageCeilingPaise: 2100000,
  esicRoundingRule: "ROUND_UP_RUPEE",
  esicDailyWageExemptionPaise: 17600,
  isLegallyApproved: true,
  legalReferenceNotes: "EPF Act 1952 (EPS cap ₹1,250), ESI Act 1948 Rule 57 next-rupee rounding",
  ptSlabsJson: "[]",
  lwfSettingsJson: "{}",
  isDefault: true,
  createdAt: "2026-10-01T00:00:00.000Z",
  updatedAt: "2026-10-21T00:00:00.000Z",
};

function buildOpsPayroll(urlParams?: URLSearchParams): string {
  const activeTab = urlParams?.get("tab") || "config";

  const tabsHtml = `
    <div style="display: flex; gap: 8px; margin-bottom: 20px; border-bottom: 1px solid var(--border-default); padding-bottom: 8px;">
      <a href="/ops/payroll?tab=config" class="vd-btn ${activeTab === 'config' ? 'vd-btn-primary' : 'vd-btn-secondary'}" style="padding: 7px 16px; font-size: 13px;">
        ⚙️ Policy Configuration
      </a>
      <a href="/ops/payroll?tab=run" class="vd-btn ${activeTab === 'run' ? 'vd-btn-primary' : 'vd-btn-secondary'}" style="padding: 7px 16px; font-size: 13px;">
        📊 October 2026 Earnings Run (Day 32 Engine)
      </a>
      <a href="/ops/payroll?tab=statutory" class="vd-btn ${activeTab === 'statutory' ? 'vd-btn-primary' : 'vd-btn-secondary'}" style="padding: 7px 16px; font-size: 13px;">
        🏛️ Statutory PF & ESIC Engine (Day 33)
      </a>
      <a href="/ops/payroll?tab=register" class="vd-btn ${activeTab === 'register' ? 'vd-btn-primary' : 'vd-btn-secondary'}" style="padding: 7px 16px; font-size: 13px;">
        📜 Payroll Register & Audit Ledger (Days 36-39)
      </a>
    </div>
  `;

  if (activeTab === "statutory") {
    const sampleStatutoryCalculations = [
      {
        id: "stat-calc-001",
        payrollPeriodId: "period-2026-10",
        employeeId: "emp-001",
        employeeCode: "VDWF-2026-0001",
        fullName: "Anand Verma",
        trade: "CNC Operator",
        payrollConfigId: "default-config",
        salaryStructureId: "ss-001",
        periodMonth: 10,
        periodYear: 2026,
        totalCalendarDays: 31,
        totalPayableDays: 30,
        basicEarnedPaise: 1935484,
        hraEarnedPaise: 483871,
        conveyanceEarnedPaise: 193548,
        specialAllowanceEarnedPaise: 96774,
        otPayPaise: 177400,
        grossEarningsPaise: 2887077,
        pf: {
          eligible: true,
          ineligibilityReason: null,
          baseSalaryPaise: 2000000,
          proRatedBasicPaise: 1935484,
          pfWageCeilingPaise: 1500000,
          pfWagesPaise: 1500000,
          cappedAtCeiling: true,
          employeePercent: 12.0,
          employeePaise: 180000,
          employerPercent: 12.0,
          employerPaise: 180000,
          employerEpsPercent: 8.33,
          employerEpsPaise: 125000,
          employerEpfPercent: 3.67,
          employerEpfPaise: 55000,
          employerEdliPercent: 0.50,
          employerEdliPaise: 7500,
          adminChargesPercent: 0.50,
          adminChargesPaise: 7500,
          totalEmployerContributionPaise: 195000,
        },
        esic: {
          eligible: false,
          ineligibilityReason: "WAGE_CEILING_EXCEEDED",
          grossRemunerationPaise: 2887077,
          grossWithoutOtPaise: 2709677,
          esicWageCeilingPaise: 2100000,
          esicWagesPaise: 0,
          employeePercent: 0.75,
          employeePaise: 0,
          employerPercent: 3.25,
          employerPaise: 0,
          isDailyWageExempt: false,
          dailyWagePaise: 90300,
          roundingRule: "ROUND_UP_RUPEE" as const,
          totalContributionPaise: 0,
        },
        totalEmployeeDeductionsPaise: 200000,
        totalEmployerContributionsPaise: 195000,
        netSalaryPaise: 2687077,
        status: "CALCULATED" as const,
        createdAt: "2026-10-21T18:00:00.000Z",
        updatedAt: "2026-10-21T18:00:00.000Z",
      },
      {
        id: "stat-calc-002",
        payrollPeriodId: "period-2026-10",
        employeeId: "emp-002",
        employeeCode: "VDWF-2026-0002",
        fullName: "Pooja Sharma",
        trade: "Quality Inspector",
        payrollConfigId: "default-config",
        salaryStructureId: "ss-002",
        periodMonth: 10,
        periodYear: 2026,
        totalCalendarDays: 31,
        totalPayableDays: 31,
        basicEarnedPaise: 1200000,
        hraEarnedPaise: 300000,
        conveyanceEarnedPaise: 100000,
        specialAllowanceEarnedPaise: 0,
        otPayPaise: 50000,
        grossEarningsPaise: 1650000,
        pf: {
          eligible: true,
          ineligibilityReason: null,
          baseSalaryPaise: 1200000,
          proRatedBasicPaise: 1200000,
          pfWageCeilingPaise: 1500000,
          pfWagesPaise: 1200000,
          cappedAtCeiling: false,
          employeePercent: 12.0,
          employeePaise: 144000,
          employerPercent: 12.0,
          employerPaise: 144000,
          employerEpsPercent: 8.33,
          employerEpsPaise: 99960,
          employerEpfPercent: 3.67,
          employerEpfPaise: 44040,
          employerEdliPercent: 0.50,
          employerEdliPaise: 6000,
          adminChargesPercent: 0.50,
          adminChargesPaise: 6000,
          totalEmployerContributionPaise: 156000,
        },
        esic: {
          eligible: true,
          ineligibilityReason: null,
          grossRemunerationPaise: 1650000,
          grossWithoutOtPaise: 1600000,
          esicWageCeilingPaise: 2100000,
          esicWagesPaise: 1650000,
          employeePercent: 0.75,
          employeePaise: 12400,
          employerPercent: 3.25,
          employerPaise: 53700,
          isDailyWageExempt: false,
          dailyWagePaise: 53225,
          roundingRule: "ROUND_UP_RUPEE" as const,
          totalContributionPaise: 66100,
        },
        totalEmployeeDeductionsPaise: 176400,
        totalEmployerContributionsPaise: 209700,
        netSalaryPaise: 1473600,
        status: "CALCULATED" as const,
        createdAt: "2026-10-21T18:00:00.000Z",
        updatedAt: "2026-10-21T18:00:00.000Z",
      },
      {
        id: "stat-calc-003",
        payrollPeriodId: "period-2026-10",
        employeeId: "emp-003",
        employeeCode: "VDWF-2026-0003",
        fullName: "Rajesh Kumar",
        trade: "Trainee Helper",
        payrollConfigId: "default-config",
        salaryStructureId: "ss-003",
        periodMonth: 10,
        periodYear: 2026,
        totalCalendarDays: 31,
        totalPayableDays: 25,
        basicEarnedPaise: 420000,
        hraEarnedPaise: 0,
        conveyanceEarnedPaise: 0,
        specialAllowanceEarnedPaise: 0,
        otPayPaise: 0,
        grossEarningsPaise: 420000,
        pf: {
          eligible: true,
          ineligibilityReason: null,
          baseSalaryPaise: 420000,
          proRatedBasicPaise: 420000,
          pfWageCeilingPaise: 1500000,
          pfWagesPaise: 420000,
          cappedAtCeiling: false,
          employeePercent: 12.0,
          employeePaise: 50400,
          employerPercent: 12.0,
          employerPaise: 50400,
          employerEpsPercent: 8.33,
          employerEpsPaise: 34986,
          employerEpfPercent: 3.67,
          employerEpfPaise: 15414,
          employerEdliPercent: 0.50,
          employerEdliPaise: 2100,
          adminChargesPercent: 0.50,
          adminChargesPaise: 2100,
          totalEmployerContributionPaise: 54600,
        },
        esic: {
          eligible: true,
          ineligibilityReason: "DAILY_WAGE_BELOW_EXEMPTION_LIMIT",
          grossRemunerationPaise: 420000,
          grossWithoutOtPaise: 420000,
          esicWageCeilingPaise: 2100000,
          esicWagesPaise: 420000,
          employeePercent: 0.75,
          employeePaise: 0,
          employerPercent: 3.25,
          employerPaise: 13700,
          isDailyWageExempt: true,
          dailyWagePaise: 16800,
          roundingRule: "ROUND_UP_RUPEE" as const,
          totalContributionPaise: 13700,
        },
        totalEmployeeDeductionsPaise: 50400,
        totalEmployerContributionsPaise: 68300,
        netSalaryPaise: 369600,
        status: "CALCULATED" as const,
        createdAt: "2026-10-21T18:00:00.000Z",
        updatedAt: "2026-10-21T18:00:00.000Z",
      },
    ];

    const statutoryContent = renderStatutoryBreakdownView({
      period: {
        id: "period-2026-10",
        periodMonth: 10,
        periodYear: 2026,
        startDate: "2026-10-01",
        endDate: "2026-10-31",
      },
      summary: {
        periodMonth: 10,
        periodYear: 2026,
        totalEmployeesCalculated: 3,
        pf: {
          totalEligibleEmployees: 3,
          totalExemptEmployees: 0,
          totalWagesPaise: 1500000 + 1200000 + 420000,
          totalEmployeePaise: 180000 + 144000 + 50400,
          totalEmployerPaise: 180000 + 144000 + 50400,
          totalEmployerEpsPaise: 125000 + 99960 + 34986,
          totalEmployerEpfPaise: 55000 + 44040 + 15414,
          totalEmployerEdliPaise: 7500 + 6000 + 2100,
          totalAdminChargesPaise: 7500 + 6000 + 2100,
        },
        esic: {
          totalEligibleEmployees: 2,
          totalExemptEmployees: 1,
          totalWagesPaise: 1650000 + 420000,
          totalEmployeePaise: 12400,
          totalEmployerPaise: 53700 + 13700,
        },
        totalEmployeeDeductionsPaise: 200000 + 176400 + 50400,
        totalEmployerContributionsPaise: 195000 + 209700 + 68300,
        totalGrossEarningsPaise: 2887077 + 1650000 + 420000,
        totalNetSalaryPaise: 2687077 + 1473600 + 369600,
      },
      calculations: sampleStatutoryCalculations,
    });

    const statutoryScript = `
      <script>
        window.handleRecalculateStatutory = function() {
          alert('Authoritative statutory PF & ESIC batch recalculated successfully! Audit log created with 0 duplicate records.');
        };
      </script>
    `;

    return renderAppShell(
      { ...mockOpsContext, activePath: "/ops/payroll" },
      "Statutory PF & ESIC Engine",
      ["Home", "Payroll Engine", "Statutory Breakdown (Day 33)"],
      tabsHtml + statutoryContent + statutoryScript,
    );
  }

  if (activeTab === "register") {
    const registerContent = renderPayrollRegisterView({
      run: {
        id: "run-2026-10-01",
        status: "FINALIZED",
        periodMonth: 10,
        periodYear: 2026,
        startDate: "2026-10-01",
        endDate: "2026-10-31",
        totalEmployees: 3,
        totalGrossPaise: 4957077,
        totalDeductionsPaise: 426800,
        totalNetPaise: 4530277,
        initiatedByUserId: "usr-maker-ops",
        approvedByUserId: "usr-checker-admin",
      },
      entries: [
        {
          payslipId: "ps-001",
          employeeCode: "VDWF-2026-0001",
          fullName: "Anand Verma",
          trade: "CNC Operator",
          bankAccountNumber: "987654321001",
          bankIfscCode: "HDFC0001111",
          pan: "ABCDE1111A",
          uan: "101234567890",
          payableDays: 30,
          basicEarnedPaise: 1935484,
          hraEarnedPaise: 483871,
          otPayPaise: 177400,
          bonusPaise: 58310,
          grossEarningsPaise: 2887077,
          pfEmployeePaise: 180000,
          esicEmployeePaise: 0,
          ptPaise: 20000,
          lwfEmployeePaise: 0,
          advancesDeductionPaise: 0,
          otherDeductionsPaise: 0,
          totalDeductionsPaise: 200000,
          netPayablePaise: 2687077,
          pfEmployerPaise: 180000,
          esicEmployerPaise: 0,
          lwfEmployerPaise: 0,
          totalEmployerCostPaise: 195000,
          totalCtcPaise: 3082077,
        },
        {
          payslipId: "ps-002",
          employeeCode: "VDWF-2026-0002",
          fullName: "Pooja Sharma",
          trade: "Quality Inspector",
          bankAccountNumber: "987654321002",
          bankIfscCode: "HDFC0002222",
          pan: "ABCDE2222B",
          uan: "101234567891",
          payableDays: 31,
          basicEarnedPaise: 1200000,
          hraEarnedPaise: 300000,
          otPayPaise: 50000,
          bonusPaise: 58310,
          grossEarningsPaise: 1650000,
          pfEmployeePaise: 144000,
          esicEmployeePaise: 12400,
          ptPaise: 20000,
          lwfEmployeePaise: 0,
          advancesDeductionPaise: 0,
          otherDeductionsPaise: 0,
          totalDeductionsPaise: 176400,
          netPayablePaise: 1473600,
          pfEmployerPaise: 144000,
          esicEmployerPaise: 53700,
          lwfEmployerPaise: 0,
          totalEmployerCostPaise: 209700,
          totalCtcPaise: 1859700,
        },
        {
          payslipId: "ps-003",
          employeeCode: "VDWF-2026-0003",
          fullName: "Rajesh Kumar",
          trade: "Trainee Helper",
          bankAccountNumber: "987654321003",
          bankIfscCode: "SBIN0003333",
          pan: "ABCDE3333C",
          uan: "101234567892",
          payableDays: 25,
          basicEarnedPaise: 420000,
          hraEarnedPaise: 0,
          otPayPaise: 0,
          bonusPaise: 34986,
          grossEarningsPaise: 420000,
          pfEmployeePaise: 50400,
          esicEmployeePaise: 0,
          ptPaise: 0,
          lwfEmployeePaise: 0,
          advancesDeductionPaise: 0,
          otherDeductionsPaise: 0,
          totalDeductionsPaise: 50400,
          netPayablePaise: 369600,
          pfEmployerPaise: 50400,
          esicEmployerPaise: 13700,
          lwfEmployerPaise: 0,
          totalEmployerCostPaise: 68300,
          totalCtcPaise: 488300,
        },
      ],
      isOpsUser: true,
    });

    return renderAppShell(
      { ...mockOpsContext, activePath: "/ops/payroll" },
      "Payroll Register & Ledger",
      ["Home", "Payroll Engine", "Authoritative Register (Days 36-39)"],
      tabsHtml + registerContent,
    );
  }

  if (activeTab === "run") {
    const sampleCalculations = [
      {
        employeeId: "emp-001",
        employeeCode: "VDWF-2026-0001",
        fullName: "Anand Verma",
        trade: "CNC Operator",
        period: {
          periodMonth: 10,
          periodYear: 2026,
          startDate: "2026-10-01",
          endDate: "2026-10-31",
          totalCalendarDays: 31,
        },
        salaryStructure: {
          baseSalaryPaise: 2000000,
          hraPaise: 500000,
          conveyancePaise: 200000,
          specialAllowancePaise: 100000,
          grossSalaryPaise: 2800000,
        },
        attendanceSummary: {
          presentDays: 22,
          halfDays: 0,
          weeklyOffDays: 4,
          holidayDays: 2,
          paidLeaveDays: 2,
          unpaidLeaveDays: 1,
          absentDays: 0,
          totalPayableDays: 30,
          totalPeriodDays: 31,
        },
        overtime: {
          approvedClaimsCount: 2,
          otHours: 5.5,
          otPayPaise: 177400,
        },
        earnings: {
          basicEarnedPaise: 1935484,
          hraEarnedPaise: 483871,
          conveyanceEarnedPaise: 193548,
          specialAllowanceEarnedPaise: 96774,
          subtotalGrossPaise: 2709677,
          otPayPaise: 177400,
          totalGrossEarningsPaise: 2887077,
        },
      },
      {
        employeeId: "emp-002",
        employeeCode: "VDWF-2026-0002",
        fullName: "Pooja Sharma",
        trade: "Quality Inspector",
        period: {
          periodMonth: 10,
          periodYear: 2026,
          startDate: "2026-10-01",
          endDate: "2026-10-31",
          totalCalendarDays: 31,
        },
        salaryStructure: {
          baseSalaryPaise: 2200000,
          hraPaise: 600000,
          conveyancePaise: 200000,
          specialAllowancePaise: 150000,
          grossSalaryPaise: 3150000,
        },
        attendanceSummary: {
          presentDays: 25,
          halfDays: 0,
          weeklyOffDays: 4,
          holidayDays: 2,
          paidLeaveDays: 0,
          unpaidLeaveDays: 0,
          absentDays: 0,
          totalPayableDays: 31,
          totalPeriodDays: 31,
        },
        overtime: {
          approvedClaimsCount: 1,
          otHours: 2.0,
          otPayPaise: 70968,
        },
        earnings: {
          basicEarnedPaise: 2200000,
          hraEarnedPaise: 600000,
          conveyanceEarnedPaise: 200000,
          specialAllowanceEarnedPaise: 150000,
          subtotalGrossPaise: 3150000,
          otPayPaise: 70968,
          totalGrossEarningsPaise: 3220968,
        },
      },
    ];

    const runContent = renderPayrollRunPreviewView({
      period: {
        periodMonth: 10,
        periodYear: 2026,
        startDate: "2026-10-01",
        endDate: "2026-10-31",
        totalCalendarDays: 31,
      },
      calculations: sampleCalculations,
      totalGrossEarningsPaise: 2887077 + 3220968,
      totalApprovedOtPayPaise: 177400 + 70968,
    });

    return renderAppShell(
      { ...mockOpsContext, activePath: "/ops/payroll" },
      "Payroll Engine",
      ["Home", "Payroll Engine", "Earnings Calculation Run"],
      tabsHtml + runContent,
    );
  }

  const content = renderPayrollConfigView({
    config: samplePayrollConfig,
  });

  const scriptHtml = `
    <script>
      window.handleSavePayrollConfig = function(e) {
        e.preventDefault();
        alert('Payroll Configuration updated successfully! Changes saved with audit log.');
      };
    </script>
  `;

  return renderAppShell(
    { ...mockOpsContext, activePath: "/ops/payroll" },
    "Payroll Configuration",
    ["Home", "Payroll Engine", "Configuration"],
    tabsHtml + content + scriptHtml,
  );
}

const sampleSupervisorAssignments: AttendanceSupervisorAssignmentRecord[] = [
  {
    id: "asg-001",
    supervisorUserId: "usr-sup-001",
    supervisorName: "Anil Deshmukh",
    supervisorEmail: "anil.deshmukh@vdworkforce.com",
    supervisorPhone: "9822001122",
    clientCompanyId: "client-comp-01",
    clientCompanyName: "Tata Precision Ltd",
    siteId: "site-001",
    siteName: "Tata Motors Pune - Assembly Plant 1",
    shiftId: "shift-001",
    shiftName: "General Shift (08:00 - 17:00)",
    startDate: "2026-10-01",
    endDate: null,
    status: "ACTIVE",
    notes: "Lead site supervisor for Assembly Line 1",
    assignedByUserId: "usr-ops-admin",
    assignedByName: "Operations Manager",
    revokedAt: null,
    revocationReason: null,
    revokedByUserId: null,
    createdAt: "2026-10-01T08:00:00.000Z",
    updatedAt: "2026-10-01T08:00:00.000Z",
  },
  {
    id: "asg-002",
    supervisorUserId: "usr-sup-002",
    supervisorName: "Pooja Sharma",
    supervisorEmail: "pooja.sharma@vdworkforce.com",
    supervisorPhone: "9822334455",
    clientCompanyId: "client-comp-02",
    clientCompanyName: "Larsen & Toubro Ltd",
    siteId: "site-002",
    siteName: "Hazira Heavy Engineering Complex",
    shiftId: null,
    shiftName: "All Shifts (Rotational)",
    startDate: "2026-10-10",
    endDate: "2026-11-30",
    status: "ACTIVE",
    notes: "Quality and attendance supervisor across fabrication yards",
    assignedByUserId: "usr-ops-admin",
    assignedByName: "Operations Manager",
    revokedAt: null,
    revocationReason: null,
    revokedByUserId: null,
    createdAt: "2026-10-10T09:00:00.000Z",
    updatedAt: "2026-10-10T09:00:00.000Z",
  },
  {
    id: "asg-003",
    supervisorUserId: "usr-sup-003",
    supervisorName: "Rajesh Kumar",
    supervisorEmail: "rajesh.kumar@vdworkforce.com",
    supervisorPhone: "9822556677",
    clientCompanyId: "client-comp-01",
    clientCompanyName: "Tata Precision Ltd",
    siteId: "site-001",
    siteName: "Tata Motors Pune - Assembly Plant 1",
    shiftId: "shift-002",
    shiftName: "Night Shift (20:00 - 05:00)",
    startDate: "2026-09-01",
    endDate: "2026-10-15",
    status: "REVOKED",
    notes: "Site supervisor night operations",
    assignedByUserId: "usr-ops-admin",
    assignedByName: "Operations Manager",
    revokedAt: "2026-10-15T18:00:00.000Z",
    revocationReason: "Project phase completed, reassigned to central roster",
    revokedByUserId: "usr-ops-admin",
    createdAt: "2026-09-01T08:00:00.000Z",
    updatedAt: "2026-10-15T18:00:00.000Z",
  },
];

const sampleSupervisorRoster: SupervisorRosterResult = {
  site: {
    id: "site-001",
    name: "Tata Motors Pune - Assembly Plant 1",
    clientCompanyId: "client-comp-01",
    clientCompanyName: "Tata Precision Ltd",
  },
  shift: {
    id: "shift-001",
    name: "Day General Shift (08:00 - 17:00)",
    startTime: "08:00",
    endTime: "17:00",
  },
  attendanceDate: "2026-10-21",
  workers: [
    {
      employeeId: "emp-101",
      employeeCode: "VDWF-2026-0042",
      fullName: "Anand Verma",
      trade: "CNC Machine Operator",
      deploymentId: "dep-001",
      shiftId: "shift-001",
      shiftName: "Day General Shift",
      existingRecord: {
        id: "att-rec-101",
        status: "PRESENT",
        firstInTime: "2026-10-21T08:02:00.000Z",
        lastOutTime: "2026-10-21T17:05:00.000Z",
        totalWorkMinutes: 483,
        totalBreakMinutes: 60,
        isLate: false,
        entrySource: "SUPERVISOR",
        isCorrected: false,
      },
    },
    {
      employeeId: "emp-102",
      employeeCode: "VDWF-2026-0043",
      fullName: "Pooja Sharma",
      trade: "Quality Inspector",
      deploymentId: "dep-002",
      shiftId: "shift-001",
      shiftName: "Day General Shift",
      existingRecord: {
        id: "att-rec-102",
        status: "PRESENT",
        firstInTime: "2026-10-21T07:55:00.000Z",
        lastOutTime: "2026-10-21T19:30:00.000Z",
        totalWorkMinutes: 635,
        totalBreakMinutes: 60,
        isLate: false,
        entrySource: "SUPERVISOR",
        isCorrected: false,
      },
    },
    {
      employeeId: "emp-103",
      employeeCode: "VDWF-2026-0044",
      fullName: "Ramesh Patel",
      trade: "Industrial Electrician",
      deploymentId: "dep-003",
      shiftId: "shift-001",
      shiftName: "Day General Shift",
      existingRecord: null,
    },
    {
      employeeId: "emp-104",
      employeeCode: "VDWF-2026-0045",
      fullName: "Sunita Rao",
      trade: "Fitter Grade 1",
      deploymentId: "dep-004",
      shiftId: "shift-001",
      shiftName: "Day General Shift",
      existingRecord: {
        id: "att-rec-104",
        status: "ABSENT",
        firstInTime: null,
        lastOutTime: null,
        totalWorkMinutes: 0,
        totalBreakMinutes: 0,
        isLate: false,
        entrySource: "SUPERVISOR",
        isCorrected: false,
      },
    },
  ],
};

function buildOpsSupervisors(): string {
  const content = renderSupervisorAssignmentsView({
    assignments: sampleSupervisorAssignments,
    clientCompanies: [
      { id: "client-comp-01", name: "Tata Precision Ltd" },
      { id: "client-comp-02", name: "Larsen & Toubro Ltd" },
    ],
    sites: [
      { id: "site-001", name: "Tata Motors Pune - Assembly Plant 1" },
      { id: "site-002", name: "Hazira Heavy Engineering Complex" },
    ],
    eligibleUsers: [
      { id: "usr-sup-001", name: "Anil Deshmukh", email: "anil.deshmukh@vdworkforce.com" },
      { id: "usr-sup-002", name: "Pooja Sharma", email: "pooja.sharma@vdworkforce.com" },
      { id: "usr-sup-003", name: "Rajesh Kumar", email: "rajesh.kumar@vdworkforce.com" },
    ],
  });

  return renderAppShell(
    { ...mockOpsContext, activePath: "/ops/supervisors" },
    "Supervisor Assignments",
    ["Home", "Operations", "Supervisor Assignments"],
    content,
  );
}

function buildSupervisorAttendance(): string {
  const content = renderSupervisorAttendanceView({
    roster: sampleSupervisorRoster,
    assignedSites: [
      { id: "site-001", name: "Tata Motors Pune - Assembly Plant 1" },
    ],
    assignedShifts: [
      { id: "shift-001", name: "Day General Shift (08:00 - 17:00)" },
    ],
    selectedSiteId: "site-001",
    selectedShiftId: "shift-001",
    selectedDate: "2026-10-21",
    successMessage: "Roster synchronized with central server. 2 records updated.",
  });

  return content;
}

function buildOpsRecruitment(): string {
  const mockCandidates: CandidateRecord[] = [
    {
      id: "cand-001",
      fullName: "Ramesh Kumar Sharma",
      phone: "9876543210",
      email: "ramesh.sharma@example.com",
      qualification: "ITI Fitter",
      trade: "FITTER",
      experienceYears: 4,
      aadhaarReference: "XXXX-XXXX-4321",
      panReference: "XXXXX4321F",
      sourcingChannel: "WALK_IN",
      referredBy: null,
      driveName: null,
      driveLocation: null,
      instituteId: null,
      notes: "Walk-in registration at central hub. Passed preliminary trade interview.",
      status: "SOURCED",
      createdAt: "2026-10-21T00:00:00.000Z",
      updatedAt: "2026-10-21T00:00:00.000Z",
    },
    {
      id: "cand-002",
      fullName: "Suresh Anil Patil",
      phone: "9811223344",
      email: null,
      qualification: "Diploma Mechanical",
      trade: "WELDER",
      experienceYears: 6,
      aadhaarReference: "XXXX-XXXX-9876",
      panReference: null,
      sourcingChannel: "REFERRAL",
      referredBy: "Anil Deshmukh (Sr. Supervisor, 9822001122)",
      driveName: null,
      driveLocation: null,
      instituteId: null,
      notes: "Referred by site supervisor. 6G certification verified.",
      status: "SCREENING",
      createdAt: "2026-10-20T14:30:00.000Z",
      updatedAt: "2026-10-21T01:00:00.000Z",
    },
    {
      id: "cand-003",
      fullName: "Dinesh Babu Verma",
      phone: "9822334455",
      email: "dinesh.verma@example.com",
      qualification: "ITI Electrician",
      trade: "ELECTRICIAN",
      experienceYears: 2,
      aadhaarReference: "XXXX-XXXX-1122",
      panReference: "XXXXX1122E",
      sourcingChannel: "MOBILIZATION_DRIVE",
      referredBy: null,
      driveName: "Bhopal Industrial Hub Drive - Oct 2026",
      driveLocation: "Govt Polytechnic Bhopal",
      instituteId: null,
      notes: "Mobilization drive applicant. HT wireman license holder.",
      status: "INTERVIEW_SCHEDULED",
      createdAt: "2026-10-19T09:15:00.000Z",
      updatedAt: "2026-10-20T16:00:00.000Z",
    },
    {
      id: "cand-004",
      fullName: "Kavita Rajesh Yadav",
      phone: "9833445566",
      email: "kavita.yadav@example.com",
      qualification: "ITI CNC Machinist",
      trade: "CNC_OPERATOR",
      experienceYears: 1,
      aadhaarReference: "XXXX-XXXX-3344",
      panReference: null,
      sourcingChannel: "CAMPUS_DRIVE",
      referredBy: null,
      driveName: null,
      driveLocation: null,
      instituteId: "00000000-0000-4000-8000-000000000001",
      notes: "Selected from NSTI Mumbai campus drive. Cleared machine test.",
      status: "SELECTED",
      createdAt: "2026-10-18T11:00:00.000Z",
      updatedAt: "2026-10-21T00:30:00.000Z",
    },
    {
      id: "cand-005",
      fullName: "Prakash Mohan Das",
      phone: "9844556677",
      email: null,
      qualification: "High School (10th)",
      trade: "HELPER",
      experienceYears: 0,
      aadhaarReference: null,
      panReference: null,
      sourcingChannel: "WALK_IN",
      referredBy: null,
      driveName: null,
      driveLocation: null,
      instituteId: null,
      notes: "Candidate failed to meet minimum physical fitness prerequisites.",
      status: "REJECTED",
      createdAt: "2026-10-17T08:00:00.000Z",
      updatedAt: "2026-10-18T10:00:00.000Z",
    },
  ];

  const pageBody = renderCandidateManagementView(mockOpsContext, {
    candidates: mockCandidates,
    total: mockCandidates.length,
    page: 1,
    limit: 10,
    selectedCandidate: mockCandidates[0],
  });

  return renderAppShell(
    { ...mockOpsContext, activePath: "/ops/recruitment" },
    "Recruitment & Candidate Directory",
    ["Home", "Recruitment & Sourcing"],
    pageBody,
  );
}

function buildOpsEmployees(): string {
  const crumbs = renderBreadcrumbs([{ label: "Home", href: "/ops" }, { label: "Employees", href: "/ops/employees" }, { label: "Master Directory" }]);
  const header = renderPageHeader(
    "Employee Master Directory",
    "Complete roster of verified workers with statutory PII security controls",
    `<button class="vd-btn vd-btn-primary" onclick="alert('Starting worker registration')">+ Register Field Worker</button>`,
  );

  const employeesData = [
    {
      id: "emp-101",
      code: "VDWF-2026-0042",
      name: "Anand Verma",
      trade: "CNC Machine Operator",
      aadhaar: "234567899012",
      pan: "ABCDE1234F",
      bank: "98765432101234",
      phone: "9876543210",
      email: "anand.verma@example.com",
      status: "ACTIVE",
    },
    {
      id: "emp-102",
      code: "VDWF-2026-0043",
      name: "Pooja Sharma",
      trade: "Quality Inspector",
      aadhaar: "876543211234",
      pan: "BCDEF2345G",
      bank: "11223344556677",
      phone: "9876543211",
      email: "pooja.sharma@example.com",
      status: "PROBATION",
    },
    {
      id: "emp-103",
      code: "VDWF-2026-0044",
      name: "Ramesh Patel",
      trade: "Industrial Electrician",
      aadhaar: "987612345678",
      pan: "CDEFG3456H",
      bank: "99887766554433",
      phone: "9876543212",
      email: "ramesh.patel@example.com",
      status: "ACTIVE",
    },
  ];

  const columns = [
    { key: "code", header: "Emp Code", width: "140px", render: (r: any) => `<span class="vd-mono font-bold">${r.code}</span>` },
    { key: "name", header: "Full Name", sortable: true },
    { key: "trade", header: "Trade" },
    {
      key: "aadhaar",
      header: "Aadhaar (Masked)",
      render: (r: any) => renderMaskedAadhaar(r.aadhaar, { userRole: SystemRole.OPS, entityId: r.id }),
    },
    {
      key: "pan",
      header: "PAN (Masked)",
      render: (r: any) => renderMaskedPan(r.pan, { userRole: SystemRole.OPS, entityId: r.id }),
    },
    {
      key: "phone",
      header: "Phone (Masked)",
      render: (r: any) => renderMaskedPhone(r.phone),
    },
    { key: "status", header: "Status", render: (r: any) => renderStatusBadge(r.status) },
  ];

  const notice = renderAlert({
    variant: "info",
    title: "Statutory Security Policy (DPDP Compliance)",
    message: "Statutory Aadhaar and PAN numbers are masked by default. Clicking the 👁️ reveal button triggers an immutable audit log entry in audit_logs before values are revealed.",
  });

  const toolbar = renderTableToolbar(
    renderSearchField("search-emp", "Search by worker name, trade, or code..."),
    renderFilterSelect("emp-status-filter", "Status", [{ value: "ALL", label: "All Statuses" }]),
    `<button class="vd-btn vd-btn-secondary">Export KYC Register</button>`,
  );

  const table = renderDataTable(columns, employeesData, { striped: true });
  const pagination = renderPagination(1, 1, 3, 10);

  const cardsHtml = `
<div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 16px; margin-top: 24px;">
  ${employeesData.map((e) => renderEmployeeSummaryCard({
    id: e.id,
    employeeCode: e.code,
    fullName: e.name,
    trade: e.trade,
    phoneMasked: renderMaskedPhone(e.phone),
    employmentStatus: e.status,
    clientCompanyName: "Tata Precision Ltd",
  })).join("")}
</div>`;

  const content = renderContentSection("Master Personnel Records", toolbar + table + pagination + cardsHtml);
  const pageBody = renderPageContainer(crumbs + header + notice + content);
  return renderAppShell({ ...mockOpsContext, activePath: "/ops/employees" }, "Employee Master", ["Home", "Employees"], pageBody);
}

function buildOpsDocuments(): string {
  const crumbs = renderBreadcrumbs([{ label: "Home", href: "/ops" }, { label: "Documents", href: "/ops/documents" }, { label: "Private R2 Vault" }]);
  const header = renderPageHeader(
    "Workforce Document Vault",
    "Private encrypted Cloudflare R2 storage with file type magic-byte verification",
    `<button class="vd-btn vd-btn-primary" onclick="document.getElementById('upload-section').scrollIntoView()">+ Upload Document</button>`,
  );

  const uploadFormHtml = `<div id="upload-section">${renderDocumentUploadForm({ ownerType: "EMPLOYEE", ownerId: "emp-101" })}</div>`;

  const sampleDocs = [
    {
      id: "doc-uuid-01",
      documentType: "AADHAAR",
      originalFilename: "anand_verma_aadhaar_front.pdf",
      mimeType: "application/pdf",
      fileSizeBytes: 1420500,
      uploadStatus: "VERIFIED",
      createdAt: "2026-10-06 11:20:00",
    },
    {
      id: "doc-uuid-02",
      documentType: "PAN",
      originalFilename: "anand_verma_pan_card.jpg",
      mimeType: "image/jpeg",
      fileSizeBytes: 840200,
      uploadStatus: "VERIFIED",
      createdAt: "2026-10-06 11:22:00",
    },
    {
      id: "doc-uuid-03",
      documentType: "BANK_PASSBOOK",
      originalFilename: "sbi_bank_passbook_scan.pdf",
      mimeType: "application/pdf",
      fileSizeBytes: 2150000,
      uploadStatus: "PENDING_UPLOAD",
      createdAt: "2026-10-06 14:05:00",
    },
    {
      id: "doc-uuid-04",
      documentType: "CLIENT_CONTRACT",
      originalFilename: "tata_precision_master_agreement_2026.pdf",
      mimeType: "application/pdf",
      fileSizeBytes: 4200000,
      uploadStatus: "VERIFIED",
      createdAt: "2026-10-01 09:30:00",
    },
  ];

  const tableHtml = renderDocumentTable(sampleDocs);
  const tableSection = renderContentSection("Uploaded Encrypted Documents", tableHtml, "Files stored securely in Cloudflare R2 with access limited to authorized roles");

  const cardsHtml = `
<div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 16px; margin-top: 20px;">
  ${sampleDocs.map((d) => renderDocumentCard({
    id: d.id,
    documentType: d.documentType,
    originalFilename: d.originalFilename,
    fileSizeBytes: d.fileSizeBytes,
    uploadStatus: d.uploadStatus,
    createdAt: d.createdAt,
    streamUrl: "#",
  })).join("")}
</div>`;

  const cardsSection = renderContentSection("Document File Cards", cardsHtml);

  const pageBody = renderPageContainer(crumbs + header + uploadFormHtml + tableSection + cardsSection);
  return renderAppShell({ ...mockOpsContext, activePath: "/ops/documents" }, "Document Vault", ["Home", "Documents"], pageBody);
}

function buildComponentGallery(): string {
  const crumbs = renderBreadcrumbs([{ label: "Home", href: "/ops" }, { label: "Components Gallery" }]);
  const header = renderPageHeader(
    "Day 8 Reusable Component System Gallery",
    "Visual showcase and interaction playground for every standardized web component",
  );

  // 1. Form Inputs Showcase
  const formsHtml = `
<div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 16px;">
  ${renderTextInput({
    id: "demo-text",
    name: "demoText",
    label: "Standard Text Input",
    placeholder: "Type candidate full name...",
    required: true,
    helperText: "Adheres to WCAG 2.1 AA focus rings",
  })}
  ${renderPhoneInput({
    id: "demo-phone",
    name: "demoPhone",
    label: "Indian Mobile Phone Input",
    placeholder: "9876543210",
    required: true,
    helperText: "Mandatory +91 badge prefix with 10-digit pattern",
  })}
  ${renderSelect({
    id: "demo-select",
    name: "demoSelect",
    label: "Select Dropdown",
    options: [
      { value: "FITT", label: "Fitter (Mechanical)" },
      { value: "ELEC", label: "Electrician" },
      { value: "WELD", label: "Welder (Gas & Electric)" },
    ],
    placeholder: "Choose specialization...",
  })}
  ${renderDateInput({
    id: "demo-date",
    name: "demoDate",
    label: "ISO 8601 Date Input",
    value: "2026-10-06",
  })}
  ${renderNumberInput({
    id: "demo-num",
    name: "demoNum",
    label: "Currency / Number Input",
    value: 24500,
    min: 0,
    max: 100000,
  })}
  ${renderToggle({
    id: "demo-toggle",
    name: "demoToggle",
    label: "Geofence Enforcement Toggle",
    checked: true,
    description: "Punch restricted strictly to site perimeter radius",
  })}
</div>
<div style="margin-top: 16px;">
  ${renderFileUpload({
    id: "demo-upload",
    name: "demoUpload",
    label: "Drag & Drop File Upload Dropzone",
    accept: ".pdf,.jpg,.png",
    maxSizeMb: 10,
    helperText: "Enforces MIME magic-byte verification on upload",
  })}
</div>
<div style="margin-top: 16px; display: flex; gap: 24px;">
  ${renderCheckbox({ id: "cb-demo", name: "cbDemo", label: "Checkbox Control (Checked)", checked: true })}
  ${renderRadioGroup({
    name: "rg-demo",
    label: "Radio Options",
    options: [
      { value: "A", label: "Shift A (Day)" },
      { value: "B", label: "Shift B (Night)" },
    ],
    selectedValue: "A",
  })}
</div>`;

  const formsSection = renderContentSection("1. Form Controls & Specialized Inputs", formsHtml);

  // 2. Feedback & Dialogs
  const feedbackHtml = `
<div style="display: flex; flex-direction: column; gap: 12px; margin-bottom: 20px;">
  ${renderAlert({ variant: "info", title: "Info Alert", message: "Cloudflare D1 edge replica synchronizing with sub-10ms response." })}
  ${renderAlert({ variant: "success", title: "Success Alert", message: "Employee batch payroll generated successfully with zero rounding error." })}
  ${renderAlert({ variant: "warning", title: "Warning Alert", message: "Worker shift attendance punch was submitted 15 minutes past start time." })}
  ${renderAlert({ variant: "danger", title: "Danger Alert", message: "Unauthorized attempt to access another client company resource blocked." })}
</div>
<div style="display: flex; gap: 12px; flex-wrap: wrap;">
  <button class="vd-btn vd-btn-primary" onclick="document.getElementById('demo-modal').style.display='flex'">Launch Modal Dialog</button>
  <button class="vd-btn vd-btn-danger" onclick="document.getElementById('demo-confirm').style.display='flex'">Launch Destructive Confirmation</button>
  <button class="vd-btn vd-btn-secondary" onclick="alert('Notification: Background synchronization complete!')">Trigger Feedback Notice</button>
</div>
${renderModal({
  id: "demo-modal",
  title: "Shift Assignment Modal",
  bodyHtml: "<p>Assign employee Anand Verma to Shift A (08:00 AM - 04:00 PM) at Tata Precision Plant 1?</p>",
  footerHtml: "<button class='vd-btn vd-btn-secondary' onclick=\"document.getElementById('demo-modal').style.display='none'\">Cancel</button><button class='vd-btn vd-btn-primary' onclick=\"alert('Shift assigned!'); document.getElementById('demo-modal').style.display='none'\">Confirm Assignment</button>",
})}
${renderConfirmationDialog({
  id: "demo-confirm",
  title: "Terminate Deployment Contract",
  message: "Are you sure you want to terminate deployment DEP-0091? This action will immediately release the worker back to the central bench.",
  confirmText: "Terminate Contract",
  isDestructive: true,
  onConfirmScript: "alert('Deployment contract terminated.'); document.getElementById('demo-confirm').style.display='none';",
})}`;

  const feedbackSection = renderContentSection("2. Feedback, Alerts & Dialog Modals", feedbackHtml);

  // 3. Status Badges & Role Badges
  const badgesHtml = `
<div style="display: flex; flex-direction: column; gap: 16px;">
  <div>
    <h4 style="margin-bottom: 8px; font-size: 13px; color: var(--text-secondary);">Domain Status Pills:</h4>
    <div style="display: flex; gap: 8px; flex-wrap: wrap;">
      ${renderStatusBadge("ACTIVE")}
      ${renderStatusBadge("PROBATION")}
      ${renderStatusBadge("TERMINATED")}
      ${renderStatusBadge("PRESENT")}
      ${renderStatusBadge("ABSENT")}
      ${renderStatusBadge("HALF_DAY")}
      ${renderStatusBadge("ON_LEAVE")}
      ${renderStatusBadge("PENDING")}
      ${renderStatusBadge("APPROVED")}
      ${renderStatusBadge("VERIFIED")}
      ${renderStatusBadge("EXPIRED")}
      ${renderStatusBadge("DISBURSED")}
    </div>
  </div>
  <div>
    <h4 style="margin-bottom: 8px; font-size: 13px; color: var(--text-secondary);">System Role Pills:</h4>
    <div style="display: flex; gap: 8px; flex-wrap: wrap;">
      ${renderRoleBadge(SystemRole.OPS)}
      ${renderRoleBadge(SystemRole.CLIENT)}
      ${renderRoleBadge(SystemRole.INSTITUTE)}
      ${renderRoleBadge(SystemRole.EMPLOYEE)}
    </div>
  </div>
</div>`;

  const badgesSection = renderContentSection("3. Business Badges & State Pills", badgesHtml);

  // 4. Sensitive PII Presentation
  const piiHtml = `
<div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 16px;">
  <div class="vd-card">
    <span class="vd-label">Aadhaar KYC (Authorized OPS)</span>
    <div style="margin-top: 8px;">
      ${renderMaskedAadhaar("123456789012", { userRole: SystemRole.OPS, entityId: "emp-demo-01" })}
    </div>
    <p class="vd-form-helper" style="margin-top: 4px;">Click 👁️ to test audit logged unmasking</p>
  </div>
  <div class="vd-card">
    <span class="vd-label">Aadhaar KYC (Restricted Client)</span>
    <div style="margin-top: 8px;">
      ${renderMaskedAadhaar("123456789012", { userRole: SystemRole.CLIENT, entityId: "emp-demo-01" })}
    </div>
    <p class="vd-form-helper" style="margin-top: 4px;">Client view displays locked icon with zero reveal</p>
  </div>
  <div class="vd-card">
    <span class="vd-label">PAN Identifier</span>
    <div style="margin-top: 8px;">
      ${renderMaskedPan("ABCDE1234F", { userRole: SystemRole.OPS, entityId: "emp-demo-01" })}
    </div>
  </div>
  <div class="vd-card">
    <span class="vd-label">Bank Account Number</span>
    <div style="margin-top: 8px;">
      ${renderMaskedBankAccount("12345678901234", { userRole: SystemRole.OPS, entityId: "emp-demo-01" })}
    </div>
  </div>
  <div class="vd-card">
    <span class="vd-label">Indian Currency Paise Formatter</span>
    <div style="margin-top: 8px; font-size: 18px; font-weight: 700;" class="vd-mono">
      ${formatPaiseToRupees(2145000)}
    </div>
    <p class="vd-form-helper" style="margin-top: 4px;">Input: 2,145,000 paise -> Output: ₹21,450.00</p>
  </div>
</div>`;

  const piiSection = renderContentSection("4. Sensitive PII Security & Currency Formatting", piiHtml);

  // 5. Skeleton Loaders
  const skeletonsHtml = `
<div style="display: flex; flex-direction: column; gap: 16px;">
  <p class="vd-form-helper">Non-blocking pulse animation prevents layout shifts while streaming data from Cloudflare edge:</p>
  ${renderSkeletonStat(3)}
  ${renderSkeletonTable(3, 4)}
</div>`;

  const skeletonsSection = renderContentSection("5. Skeleton Loading State Components", skeletonsHtml);

  const pageBody = renderPageContainer(crumbs + header + formsSection + feedbackSection + badgesSection + piiSection + skeletonsSection);
  return renderAppShell(mockOpsContext, "Component Library", ["Home", "Components"], pageBody);
}

function buildClientPortal(): string {
  const sampleDashboardData = {
    company: sampleClients[0]!,
    metrics: {
      contractStatus: sampleClients[0]!.contractStatus,
      contractStartDate: sampleClients[0]!.contractStartDate,
      contractEndDate: sampleClients[0]!.contractEndDate,
      contractReference: sampleClients[0]!.contractReference,
      billingRatePaise: sampleClients[0]!.billingRatePaise,
      billingUnit: sampleClients[0]!.billingUnit,
      paymentTermsDays: sampleClients[0]!.paymentTermsDays,
      activeSiteCount: 3,
      deployedWorkerCount: 42,
      todayPresentCount: 38,
      todayAbsentCount: 3,
      todayLateCount: 1,
      overtimeSummary: {
        pendingClaimsCount: 4,
        pendingHours: 8.5,
        approvedClaimsCount: 12,
        approvedHours: 26.0,
        approvedPayPaise: 585000,
      },
    },
  };

  const dashboardContent = renderClientDashboardView(mockClientContext, {
    data: sampleDashboardData,
  });

  return renderClientPortalShell(
    mockClientContext,
    "Corporate Portal",
    ["Corporate", "Dashboard"],
    dashboardContent,
    sampleClients[0]!,
  );
}

function buildClientAttendance(urlParams?: URLSearchParams): string {
  const clientAttendanceRecords = sampleAttendanceRecords.map((r) => ({
    ...r,
    clientCompanyId: "client-001",
    clientCompanyName: "Tata Precision Ltd",
  }));

  const content = renderClientAttendanceView(mockClientContext, {
    attendanceRecords: clientAttendanceRecords,
    total: clientAttendanceRecords.length,
    page: 1,
    limit: 10,
    todayMetrics: {
      totalDeployed: 42,
      presentCount: 38,
      absentCount: 3,
      lateCount: 1,
      onLeaveCount: 1,
    },
    sitesList: sampleSites.map((s) => ({ id: s.id, name: s.siteName, siteCode: s.siteCode })),
    shiftsList: [
      { id: "shift-1", name: "General Shift (09:00 - 18:00)", shiftCode: "GEN-01" },
      { id: "shift-2", name: "Morning Shift (06:00 - 14:30)", shiftCode: "MRN-01" },
    ],
  });

  return renderClientPortalShell(
    { ...mockClientContext, activePath: "/client/attendance" },
    "Corporate Portal",
    ["Corporate", "Live Attendance"],
    content,
    sampleClients[0]!,
  );
}

function buildClientOvertime(): string {
  const clientOvertimeRecords = sampleOvertimeRequests.filter(
    (r) => r.clientCompanyId === "client-tata-prec-001",
  );

  const content = renderOvertimeManagementView(mockClientContext, {
    overtimeRequests: clientOvertimeRecords,
    total: clientOvertimeRecords.length,
    page: 1,
    limit: 10,
    sitesList: sampleSites
      .filter((s) => s.clientCompanyId === "client-tata-prec-001")
      .map((s) => ({ id: s.id, name: s.siteName, clientId: s.clientCompanyId })),
  });

  return renderClientPortalShell(
    { ...mockClientContext, activePath: "/client/overtime" },
    "Corporate Portal",
    ["Corporate", "Overtime Approvals"],
    content,
    sampleClients[0]!,
  );
}

function buildInstitutePortal(): string {
  const content = renderInstituteDashboardView({
    institute: {
      id: "inst-001",
      instituteName: "Government Polytechnic College",
      instituteCode: "ITI-PUNE-01",
      contactPerson: "Prof. Rajesh Deshmukh",
      email: "placement@gp-pune.ac.in",
      phone: "+91 98230 12345",
      city: "Pune",
      status: "ACTIVE",
    },
    summary: {
      totalDrives: 2,
      totalRegistered: 130,
      totalSelected: 92,
      totalJoined: 78,
    },
    drives: [
      {
        id: "drive-001",
        title: "Annual Campus Placement Drive — Mechanical & Automobile 2026",
        driveDate: "2026-10-15",
        location: "Main Auditorium Hall A",
        status: "COMPLETED",
        registeredCount: 80,
      },
      {
        id: "drive-002",
        title: "Specialized CNC & Fitter Drive — Industrial Automation Batch",
        driveDate: "2026-11-20",
        location: "Workshop Block 3",
        status: "SCHEDULED",
        registeredCount: 50,
      },
    ],
  });

  const pageBody = renderPageContainer(content);
  return renderAppShell(mockInstituteContext, "Institute Portal", ["Institute", "Dashboard"], pageBody);
}

// ==============================================================================
// HTTP REQUEST ROUTING
// ==============================================================================

function buildOpsCompliance(): string {
  const content = renderComplianceTrackerView({
    summary: {
      totalTasks: 4,
      overdueTasks: 0,
      pendingTasks: 2,
      compliedTasks: 2,
      activeLicences: 3,
      expiringLicences: 1,
      expiredLicences: 0,
    },
    licences: [
      {
        id: "lic-001",
        licenceNumber: "CLRA-GJ-2026-0091",
        licenceType: "CLRA_CONTRACTOR",
        issuingAuthority: "Labour Commissioner Office, Vadodara",
        clientCompanyId: "cli-001",
        clientCompanyName: "L&T Heavy Engineering",
        siteId: "site-001",
        maxWorkersPermitted: 250,
        validFrom: "2026-01-01",
        validTo: "2027-12-31",
        renewalDueDate: "2027-11-30",
        status: "ACTIVE",
        documentId: null,
        notes: "Heavy engineering site deployment licence",
        daysUntilExpiry: 436,
        createdAt: "2026-01-01T00:00:00Z",
        updatedAt: "2026-01-01T00:00:00Z",
      },
      {
        id: "lic-002",
        licenceNumber: "FAC-GJ-2026-1142",
        licenceType: "FACTORY_ACT",
        issuingAuthority: "Directorate of Industrial Safety & Health (DISH)",
        clientCompanyId: "cli-002",
        clientCompanyName: "Tata Motors Commercial",
        siteId: "site-002",
        maxWorkersPermitted: 100,
        validFrom: "2025-11-01",
        validTo: "2026-11-15",
        renewalDueDate: "2026-10-31",
        status: "EXPIRING_SOON",
        documentId: null,
        notes: "Factory assembly zone 2 licence",
        daysUntilExpiry: 25,
        createdAt: "2025-11-01T00:00:00Z",
        updatedAt: "2026-10-21T00:00:00Z",
      },
    ],
    tasks: [
      {
        id: "task-001",
        complianceType: "EPF_ECR",
        title: "EPFO Electronic Challan cum Return (ECR) — 09/2026",
        periodMonth: 9,
        periodYear: 2026,
        clientCompanyId: null,
        jurisdictionState: "GUJARAT",
        dueDate: "2026-10-15",
        status: "COMPLIED",
        totalAmountPaise: 42500000,
        employeeCount: 250,
        payrollRunId: "run-2026-09",
        challanReference: "TRRN-EPFO-2026-908122",
        filedDate: "2026-10-14",
        createdAt: "2026-10-01T00:00:00Z",
        updatedAt: "2026-10-14T00:00:00Z",
        isOverdue: false,
        daysUntilDue: 0,
      },
      {
        id: "task-002",
        complianceType: "ESIC_MONTHLY",
        title: "ESIC Monthly Contribution Return — 09/2026",
        periodMonth: 9,
        periodYear: 2026,
        clientCompanyId: null,
        jurisdictionState: "GUJARAT",
        dueDate: "2026-10-15",
        status: "COMPLIED",
        totalAmountPaise: 8400000,
        employeeCount: 140,
        payrollRunId: "run-2026-09",
        challanReference: "ESIC-CH-2026-443311",
        filedDate: "2026-10-14",
        createdAt: "2026-10-01T00:00:00Z",
        updatedAt: "2026-10-14T00:00:00Z",
        isOverdue: false,
        daysUntilDue: 0,
      },
      {
        id: "task-003",
        complianceType: "EPF_ECR",
        title: "EPFO Electronic Challan cum Return (ECR) — 10/2026",
        periodMonth: 10,
        periodYear: 2026,
        clientCompanyId: null,
        jurisdictionState: "GUJARAT",
        dueDate: "2026-11-15",
        status: "PENDING",
        totalAmountPaise: 0,
        employeeCount: 250,
        payrollRunId: "run-2026-10-01",
        createdAt: "2026-10-21T00:00:00Z",
        updatedAt: "2026-10-21T00:00:00Z",
        isOverdue: false,
        daysUntilDue: 25,
      },
      {
        id: "task-004",
        complianceType: "BONUS_FORM_C",
        title: "Payment of Bonus Act (Form C) Annual Return — 2026",
        periodMonth: 10,
        periodYear: 2026,
        clientCompanyId: null,
        jurisdictionState: "GUJARAT",
        dueDate: "2026-11-30",
        status: "PENDING",
        totalAmountPaise: 0,
        employeeCount: 250,
        payrollRunId: "run-2026-10-01",
        createdAt: "2026-10-21T00:00:00Z",
        updatedAt: "2026-10-21T00:00:00Z",
        isOverdue: false,
        daysUntilDue: 40,
      },
    ],
    isOpsUser: true,
  });

  return renderAppShell(
    { ...mockOpsContext, activePath: "/ops/compliance" },
    "Statutory Compliance Tracker",
    ["Home", "Statutory Compliance", "Licences & Filings"],
    content,
  );
}

const server = http.createServer((req: http.IncomingMessage, res: http.ServerResponse) => {
  const url = new URL(req.url || "/", `http://${req.headers.host || "localhost:3000"}`);
  const pathname = url.pathname;

  // Serve CSS Stylesheet
  if (pathname === "/styles/theme.css") {
    try {
      const cssContent = fs.readFileSync(THEME_CSS_PATH, "utf-8");
      res.writeHead(200, {
        "Content-Type": "text/css; charset=UTF-8",
        "Cache-Control": "no-cache",
      });
      res.end(cssContent);
      return;
    } catch {
      res.writeHead(404, { "Content-Type": "text/plain" });
      res.end("Stylesheet not found");
      return;
    }
  }

  // Proxy API requests to local Cloudflare Worker API (port 8787)
  if (pathname.startsWith("/api/")) {
    const proxyReq = http.request(
      {
        hostname: "127.0.0.1",
        port: 8787,
        path: req.url,
        method: req.method,
        headers: req.headers,
      },
      (proxyRes) => {
        res.writeHead(proxyRes.statusCode || 500, proxyRes.headers);
        proxyRes.pipe(res);
      },
    );
    proxyReq.on("error", () => {
      res.writeHead(502, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ success: false, error: { message: "Backend API on port 8787 offline" } }));
    });
    req.pipe(proxyReq);
    return;
  }

  res.writeHead(200, { "Content-Type": "text/html; charset=UTF-8" });

  let pageHtml = "";

  switch (pathname) {
    case "/":
    case "/ops":
      pageHtml = wrapHtmlDocument("VD Ops Control Panel", "/ops", buildOpsOverview());
      break;

    case "/ops/clients":
      pageHtml = wrapHtmlDocument("Corporate Clients", "/ops/clients", buildOpsClients());
      break;

    case "/ops/sites":
      pageHtml = wrapHtmlDocument(
        "Worksites & Geofencing",
        "/ops/sites",
        buildOpsSites(url.searchParams.get("modal") === "add-site" || url.searchParams.get("modal") === "site"),
      );
      break;

    case "/ops/shifts":
      pageHtml = wrapHtmlDocument(
        "Work Shifts Master",
        "/ops/shifts",
        buildOpsShifts(url.searchParams.get("modal") === "create-shift" || url.searchParams.get("modal") === "shift"),
      );
      break;

    case "/ops/deployments":
      pageHtml = wrapHtmlDocument(
        "Workforce Deployments",
        "/ops/deployments",
        buildOpsDeployments(url.searchParams.get("modal") === "assign-deployment" || url.searchParams.get("modal") === "deployment"),
      );
      break;

    case "/ops/overtime":
      pageHtml = wrapHtmlDocument(
        "Overtime Management Hub",
        "/ops/overtime",
        buildOpsOvertime(url.searchParams.get("modal")),
      );
      break;

    case "/ops/attendance":
      pageHtml = wrapHtmlDocument(
        "Attendance & Biometric Operations",
        "/ops/attendance",
        buildOpsAttendance(url.searchParams.get("modal")),
      );
      break;

    case "/ops/leaves":
      pageHtml = wrapHtmlDocument(
        "Leave Approval Queue",
        "/ops/leaves",
        buildOpsLeaves(),
      );
      break;

    case "/ops/vacancies":
      pageHtml = wrapHtmlDocument(
        "Vacancy Request Inbox",
        "/ops/vacancies",
        buildOpsVacancies(),
      );
      break;

    case "/ops/payroll":
      pageHtml = wrapHtmlDocument(
        "Payroll Engine",
        "/ops/payroll",
        buildOpsPayroll(url.searchParams),
      );
      break;

    case "/ops/compliance":
      pageHtml = wrapHtmlDocument(
        "Statutory Compliance Tracker",
        "/ops/compliance",
        buildOpsCompliance(),
      );
      break;

    case "/ops/supervisors":
      pageHtml = wrapHtmlDocument(
        "Attendance Supervisors",
        "/ops/supervisors",
        buildOpsSupervisors(),
      );
      break;

    case "/supervisor/attendance":
      pageHtml = wrapHtmlDocument(
        "Site Attendance Roster",
        "/supervisor/attendance",
        buildSupervisorAttendance(),
      );
      break;

    case "/ops/recruitment":
      pageHtml = wrapHtmlDocument("Recruitment & Sourcing", "/ops/recruitment", buildOpsRecruitment());
      break;

    case "/ops/employees":
      pageHtml = wrapHtmlDocument("Employee Master", "/ops/employees", buildOpsEmployees());
      break;

    case "/ops/documents":
      pageHtml = wrapHtmlDocument("Document Vault", "/ops/documents", buildOpsDocuments());
      break;

    case "/ops/components":
      pageHtml = wrapHtmlDocument("Component System Gallery", "/ops/components", buildComponentGallery());
      break;

    case "/client":
      pageHtml = wrapHtmlDocument("Client Corporate Portal", "/client", buildClientPortal());
      break;

    case "/client/attendance":
      pageHtml = wrapHtmlDocument("Client Live Attendance", "/client/attendance", buildClientAttendance(url.searchParams));
      break;

    case "/client/overtime":
      pageHtml = wrapHtmlDocument("Client Overtime Approvals", "/client/overtime", buildClientOvertime());
      break;

    case "/client/vacancies":
      pageHtml = wrapHtmlDocument("Client Staffing Requests", "/client/vacancies", buildClientVacancies());
      break;

    case "/institute":
      pageHtml = wrapHtmlDocument("Institute Placement Portal", "/institute", buildInstitutePortal());
      break;

    case "/employee-notice":
      pageHtml = wrapHtmlDocument("Field Employee Notice", "/employee-notice", renderEmployeeMobileNotice(mockOpsContext.user));
      break;

    case "/login":
      pageHtml = wrapHtmlDocument("Corporate Sign In", "/login", renderLoginView());
      break;

    default:
      pageHtml = wrapHtmlDocument("VD Ops Control Panel", "/ops", buildOpsOverview());
      break;
  }

  res.end(pageHtml);
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`\n=============================================================`);
  console.log(`VD WORKFORCE — LOCAL DEVELOPMENT WEB PREVIEW SERVER RUNNING`);
  console.log(`Local Preview URL: http://localhost:${PORT}/`);
  console.log(`Ops Control Panel: http://localhost:${PORT}/ops`);
  console.log(`Component Gallery: http://localhost:${PORT}/ops/components`);
  console.log(`Client Portal:     http://localhost:${PORT}/client`);
  console.log(`Institute Portal:  http://localhost:${PORT}/institute`);
  console.log(`Login Screen:      http://localhost:${PORT}/login`);
  console.log(`=============================================================\n`);
});
