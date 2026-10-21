/**
 * VD Workforce - Local Development & Interactive Preview Server
 * Serves the full multi-role web platform and Day 1–8 UI components.
 */

import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { SystemRole, ClientCompanyRecord, CandidateRecord } from "@vd/shared";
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
  renderProvisionClientUserModal,
  renderCandidateManagementView,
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
          alert('AUDIT LOG GENERATED:\\nAction: PII_REVEAL\\nField: ' + field + '\\nActor: OPS_ADMIN\\nStatus: SUCCESS');
        }
      }
    });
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
      activeSiteCount: 0,
      deployedWorkerCount: 0,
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

function buildInstitutePortal(): string {
  const crumbs = renderBreadcrumbs([{ label: "Institute Home", href: "/institute" }, { label: "Placement Drives" }]);
  const header = renderPageHeader(
    "Government Polytechnic — Campus Placement Portal",
    "Track student batches, registered interviews, and offer letters for industrial deployment",
    `<button class="vd-btn vd-btn-primary" onclick="alert('Opening Student Batch Upload Wizard')">+ Upload Student Roster</button>`,
  );

  const stats = `
<div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 16px; margin-bottom: 24px;">
  ${renderStatCard({ title: "Registered ITI / Diploma Candidates", value: 450, icon: "🎓" })}
  ${renderStatCard({ title: "Screened & Interviewed", value: 320, trend: { direction: "up", text: "71% pass rate" }, icon: "📋" })}
  ${renderStatCard({ title: "Offers Extended", value: 180, icon: "💼" })}
  ${renderStatCard({ title: "Successfully Joined", value: 142, subtitle: "Deployed to automotive plants", trend: { direction: "up", text: "+14 this week" }, icon: "🏭" })}
</div>`;

  const drives = [
    { title: "Annual Campus Drive — Mechanical & Automobile 2026", date: "15 Oct 2026", target: "80 Candidates", status: "PENDING" },
    { title: "Specialized CNC & Fitter Drive — Batch B", date: "28 Sep 2026", target: "50 Candidates", status: "APPROVED" },
  ];

  const columns = [
    { key: "title", header: "Drive Title" },
    { key: "date", header: "Scheduled Date", render: (r: any) => `<span class="vd-mono">${r.date}</span>` },
    { key: "target", header: "Deployment Target" },
    { key: "status", header: "Status", render: (r: any) => renderStatusBadge(r.status) },
  ];

  const table = renderDataTable(columns, drives);
  const content = renderContentSection("Upcoming & Completed Placement Drives", stats + table);

  const pageBody = renderPageContainer(crumbs + header + content);
  return renderAppShell(mockInstituteContext, "Institute Portal", ["Institute", "Drives"], pageBody);
}

// ==============================================================================
// HTTP REQUEST ROUTING
// ==============================================================================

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
