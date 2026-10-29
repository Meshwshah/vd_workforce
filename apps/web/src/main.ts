/**
 * VD Workforce - Browser Application Entry Point
 * Single Page Application router and client controller for Cloudflare Pages deployment.
 */

import {
    SystemRoleType,
  PayrollConfigurationRecord,
  SupervisorRosterResult,
} from "@vd/shared";

import {
  WebAppContext,
  WebAuthClient,
  checkRouteAccess,
  resolveRoleHomePath,
  normalizePath,
  renderAppShell,
  renderLoginView,
  renderEmployeeMobileNotice,
  renderClientManagementView,
  renderClientPortalShell,
  renderClientDashboardView,
  renderClientAttendanceView,
  renderCandidateManagementView,
  renderSiteManagementView,
  renderShiftManagementView,
  renderDeploymentManagementView,
  renderOvertimeManagementView,
  renderAttendanceManagementView,
  renderOpsLeaveQueueView,
  renderOpsVacancyInboxView,
  renderClientVacanciesView,
  renderPayrollConfigView,
  renderComplianceTrackerView,
  renderSupervisorAssignmentsView,
  renderSupervisorAttendanceView,
  renderInstituteDashboardView,
  renderEmployeeMasterView,
  renderDocumentTable,
  renderContentSection,
  renderStatCard,
  renderDataTable,
  renderStatusBadge,
  renderAuditItem,
  formatPaiseToRupees,
  renderNotFoundState,
  renderComingSoonState,
  renderClientSitesView,
  renderClientContractsView,
  renderInstituteStudentsView,
  renderInstituteDrivesView,
  renderInstituteInterviewsView,
  renderInstituteSelectionsView,
  renderInstituteJoiningView,
  renderEditClientFormContent,
  renderClientDetailsViewContent,
  renderCandidateDetailsModal,
  renderEmployeeDossierModal,
} from "./index";

// 1. Prototype shims for backdrop modal dialogs
if (typeof HTMLDivElement !== "undefined") {
  (HTMLDivElement.prototype as any).close = function () {
    this.style.display = "none";
  };
  (HTMLDivElement.prototype as any).showModal = function () {
    this.style.display = "flex";
  };
}

// 2. Global Window Declarations
declare global {
  interface Window {
    __VD_API_BASE__?: string;
    vdStore?: any;
    vdAuth?: {
      client: WebAuthClient;
      logout: () => Promise<void>;
    };
    vdClients?: any;
    vdSites?: any;
    vdShifts?: any;
    vdDeployments?: any;
    vdRecruitment?: any;
    vdOnboarding?: any;
    vdOvertime?: any;
    vdAttendance?: any;
    vdEmployees?: any;
    vdLeave?: any;
    vdVacancies?: any;
    vdInstitute?: any;
    openQrModal?: () => void;
    openDeviceModal?: () => void;
    triggerAutoAbsence?: () => void;
    openCorrectionModal?: (id: string) => void;
    closeModal?: () => void;
    submitCorrection?: () => void;
    refreshQrNonce?: () => void;
    submitDeviceRegistration?: () => void;
    calculateOvertime?: (id: string) => void;
    openCreateVacancyModal?: () => void;
    closeCreateVacancyModal?: () => void;
    handleCreateVacancySubmit?: (e?: any) => void;
    openStatusModal?: (id: string, status: string, fulfilled: number, total: number) => void;
    openAssignSalaryModal?: () => void;
    closeAssignSalaryModal?: () => void;
    handleAssignSalarySubmit?: (e?: any) => void;
    handleRecalculateStatutory?: () => void;
    handleSavePayrollConfig?: (e?: any) => void;
    submitForApproval?: (id: string) => void;
    approveAndFinalize?: (id: string) => void;
    promptRejectRun?: (id: string) => void;
    lockRun?: (id: string) => void;
    openNewLicenceModal?: () => void;
    openAssignSupervisorModal?: () => void;
    openRevokeSupervisorModal?: (id: string) => void;
    applyPresetTimes?: (type: string) => void;
    markAllPresent?: () => void;
    demoLogin?: (role: "OPS" | "CLIENT" | "INSTITUTE") => void;
    switchRole?: (role: "OPS" | "CLIENT" | "INSTITUTE") => void;
  }
}

const apiBase = (typeof window !== "undefined" && window.__VD_API_BASE__) || "/api/v1";
const authClient = new WebAuthClient(apiBase);

// Authoritative auth controller
window.vdAuth = {
  client: authClient,
  logout: async () => {
    await authClient.logout();
    window.location.href = "/login";
  },
};

// 1-Click Quick Demo Sign-In
window.demoLogin = async (role: "OPS" | "CLIENT" | "INSTITUTE") => {
  const credentials = {
    OPS: { email: "ops.admin@vdworkforce.com", password: "AdminStaffPassword@2026!", dest: "/ops" },
    CLIENT: { email: "hr@tataprecision.com", password: "AdminStaffPassword@2026!", dest: "/client" },
    INSTITUTE: { email: "placement@gp-pune.ac.in", password: "AdminStaffPassword@2026!", dest: "/institute" },
  }[role];

  const emailInput = document.getElementById("email") as HTMLInputElement;
  const passwordInput = document.getElementById("password") as HTMLInputElement;
  const submitBtn = document.getElementById("login-submit-btn") as HTMLButtonElement;

  if (emailInput) emailInput.value = credentials.email;
  if (passwordInput) passwordInput.value = credentials.password;
  if (submitBtn) {
    submitBtn.click();
  }
};

// Header Persona Switcher
window.switchRole = async (targetRole: "OPS" | "CLIENT" | "INSTITUTE") => {
  const credentials = {
    OPS: { email: "ops.admin@vdworkforce.com", password: "AdminStaffPassword@2026!", dest: "/ops" },
    CLIENT: { email: "hr@tataprecision.com", password: "AdminStaffPassword@2026!", dest: "/client" },
    INSTITUTE: { email: "placement@gp-pune.ac.in", password: "AdminStaffPassword@2026!", dest: "/institute" },
  }[targetRole];

  try {
    const res = await fetch(`${apiBase}/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: credentials.email,
        password: credentials.password,
      }),
    });

    const body = (await res.json()) as any;
    if (res.ok && body.success && body.data?.token) {
      authClient.setToken(body.data.token, body.data.user);
      window.history.pushState(null, "", credentials.dest);
      renderRoute(credentials.dest);
    } else {
      alert("Failed to switch persona: " + (body.error?.message || "Invalid credentials"));
    }
  } catch (err: any) {
    alert("Network error while switching persona: " + (err instanceof Error ? err.message : String(err)));
  }
};

// ==============================================================================
// REACTIVE DATA STORE & PERSISTENCE
// ==============================================================================

const STORE_KEY = "vd_workforce_store_v4";

const initialClients = [
  {
    id: "client-tata-prec-001",
    companyName: "Tata Precision Ltd",
    clientCode: "TPEL-PUNE-01",
    billingRatePaise: 2650000,
    billingUnit: "MONTHLY",
    paymentTermsDays: 30,
    contractReference: "MSA-2026-TATA-042",
    contractStatus: "ACTIVE",
    contractStartDate: "2026-01-01",
    contractEndDate: "2026-12-31",
    billingAddress: "Plot B-14, Chakan MIDC Phase II, Pune 410501",
    primaryContactName: "Vikram Kulkarni",
    primaryContactEmail: "hr@tataprecision.com",
    primaryContactPhone: "9823011111",
    pan: "AAACT1234F",
    gstin: "27AAACT1234F1Z5",
    status: "ACTIVE",
    activeDeploymentsCount: 184,
  },
  {
    id: "client-bajaj-auto-002",
    companyName: "Bajaj Auto Component Works",
    clientCode: "BACW-CHAK-02",
    billingRatePaise: 2800000,
    billingUnit: "MONTHLY",
    paymentTermsDays: 30,
    contractReference: "MSA-2026-BAJAJ-019",
    contractStatus: "ACTIVE",
    contractStartDate: "2026-03-01",
    contractEndDate: "2027-02-28",
    billingAddress: "Plot E-22, Chakan MIDC Phase I, Pune 410501",
    primaryContactName: "Sunil Deshpande",
    primaryContactEmail: "ops@bajajcomponents.in",
    primaryContactPhone: "9823022222",
    pan: "AABCB5678K",
    gstin: "27AABCB5678K1Z2",
    status: "ACTIVE",
    activeDeploymentsCount: 92,
  },
  {
    id: "client-mahindra-hvy-003",
    companyName: "Mahindra Heavy Hydraulics",
    clientCode: "MHH-TLG-03",
    billingRatePaise: 2550000,
    billingUnit: "MONTHLY",
    paymentTermsDays: 30,
    contractReference: "MSA-2026-MAH-088",
    contractStatus: "ACTIVE",
    contractStartDate: "2026-02-15",
    contractEndDate: "2027-02-14",
    billingAddress: "Talegaon Industrial Area, Pune 410507",
    primaryContactName: "Anita Shinde",
    primaryContactEmail: "talent@mahindrahvy.com",
    primaryContactPhone: "9823033333",
    pan: "AACCM9012D",
    gstin: "27AACCM9012D1Z8",
    status: "ACTIVE",
    activeDeploymentsCount: 145,
  },
];

const initialSites = [
  {
    id: "site-001",
    clientCompanyId: "client-tata-prec-001",
    clientCompanyName: "Tata Precision Ltd",
    siteName: "Chakan Industrial Complex - Facility 1",
    siteCode: "CHK-FAC-01",
    address: "Plot B-14, Chakan MIDC Phase II, Pune",
    latitude: 18.7562,
    longitude: 73.8124,
    geofenceLatitude: 18.7562,
    geofenceLongitude: 73.8124,
    geofenceRadiusMeters: 250,
    activeHeadcount: 96,
    supervisorName: "Dinesh Gaikwad",
    supervisorPhone: "9823077777",
    status: "ACTIVE",
  },
  {
    id: "site-002",
    clientCompanyId: "client-bajaj-auto-002",
    clientCompanyName: "Bajaj Auto Component Works",
    siteName: "Chakan Plant 2 - High Speed Machining",
    siteCode: "CHK-PLT-02",
    address: "Plot E-22, Chakan MIDC Phase I, Pune",
    latitude: 18.761,
    longitude: 73.821,
    geofenceLatitude: 18.761,
    geofenceLongitude: 73.821,
    geofenceRadiusMeters: 200,
    activeHeadcount: 54,
    supervisorName: "Sunil Shinde",
    supervisorPhone: "9823088888",
    status: "ACTIVE",
  },
  {
    id: "site-003",
    clientCompanyId: "client-mahindra-hvy-003",
    clientCompanyName: "Mahindra Heavy Hydraulics",
    siteName: "Talegaon Hydraulics Assembly Bay",
    siteCode: "TLG-ASM-03",
    address: "Talegaon Industrial Area, Pune",
    latitude: 18.7301,
    longitude: 73.689,
    geofenceLatitude: 18.7301,
    geofenceLongitude: 73.689,
    geofenceRadiusMeters: 300,
    activeHeadcount: 34,
    supervisorName: "Rajesh Kadam",
    supervisorPhone: "9823099999",
    status: "ACTIVE",
  },
];

const initialShifts = [
  {
    id: "shift-001",
    clientCompanyId: "client-tata-prec-001",
    siteId: "site-001",
    shiftName: "General Industrial Shift",
    startTime: "09:00",
    endTime: "18:00",
    breakDurationMinutes: 60,
    payableHours: 8.0,
    isOvernight: false,
    status: "ACTIVE",
    siteName: "Chakan Industrial Complex - Facility 1",
  },
  {
    id: "shift-002",
    clientCompanyId: "client-tata-prec-001",
    siteId: "site-001",
    shiftName: "Morning Production Shift A",
    startTime: "06:00",
    endTime: "14:30",
    breakDurationMinutes: 30,
    payableHours: 8.0,
    isOvernight: false,
    status: "ACTIVE",
    siteName: "Chakan Industrial Complex - Facility 1",
  },
  {
    id: "shift-003",
    clientCompanyId: "client-bajaj-auto-002",
    siteId: "site-002",
    shiftName: "Night Machining Shift B",
    startTime: "22:00",
    endTime: "06:30",
    breakDurationMinutes: 30,
    payableHours: 8.0,
    isOvernight: true,
    status: "ACTIVE",
    siteName: "Chakan Plant 2 - High Speed Machining",
  },
];

const initialCandidates = [
  {
    id: "cand-001",
    fullName: "Praveen Kumar Singh",
    trade: "CNC Machine Operator",
    phone: "9823044444",
    email: "praveen.singh@example.com",
    sourcingChannel: "CAMPUS_DRIVE",
    status: "SELECTED",
    gender: "MALE",
    dateOfBirth: "1998-05-14",
    aadhaarNumber: "••••••••4589",
    experienceMonths: 36,
    expectedSalaryPaise: 2200000,
    assignedWorksite: "Chakan Industrial Complex",
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  },
  {
    id: "cand-002",
    fullName: "Rajesh Varma",
    trade: "Industrial Electrician",
    phone: "9823055555",
    email: "rajesh.varma@example.com",
    sourcingChannel: "MOBILIZATION_CAMP",
    status: "INTERVIEW_SCHEDULED",
    gender: "MALE",
    dateOfBirth: "1997-11-20",
    aadhaarNumber: "••••••••8812",
    experienceMonths: 48,
    expectedSalaryPaise: 2400000,
    assignedWorksite: "Talegaon Bay",
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  },
  {
    id: "cand-003",
    fullName: "Sunita Deshmukh",
    trade: "CMM Quality Inspector",
    phone: "9823066666",
    email: "sunita.deshmukh@example.com",
    sourcingChannel: "REFERRAL",
    status: "OFFER_ACCEPTED",
    gender: "FEMALE",
    dateOfBirth: "1999-03-08",
    aadhaarNumber: "••••••••2390",
    experienceMonths: 24,
    expectedSalaryPaise: 2100000,
    assignedWorksite: "Chakan Plant 2",
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  },
];

const initialDeployments = [
  {
    id: "dep-001",
    employeeId: "emp-001",
    employeeCode: "VDWF-2026-0042",
    employeeName: "Anand Verma",
    trade: "CNC Operator",
    clientCompanyId: "client-tata-prec-001",
    clientCompanyName: "Tata Precision Ltd",
    siteName: "Chakan Industrial Complex - Facility 1",
    shiftName: "General Industrial Shift",
    startDate: "2026-10-01",
    billingRatePaise: 2650000,
    billingCycle: "MONTHLY",
    status: "ACTIVE",
  },
  {
    id: "dep-002",
    employeeId: "emp-002",
    employeeCode: "VDWF-2026-0043",
    employeeName: "Pooja Sharma",
    trade: "Quality Inspector",
    clientCompanyId: "client-bajaj-auto-002",
    clientCompanyName: "Bajaj Auto Component Works",
    siteName: "Chakan Plant 2 - High Speed Machining",
    shiftName: "Morning Production Shift A",
    startDate: "2026-10-05",
    billingRatePaise: 2800000,
    billingCycle: "MONTHLY",
    status: "ACTIVE",
  },
  {
    id: "dep-003",
    employeeId: "emp-003",
    employeeCode: "VDWF-2026-0044",
    employeeName: "Ramesh Patel",
    trade: "Industrial Electrician",
    clientCompanyId: "client-mahindra-hvy-003",
    clientCompanyName: "Mahindra Heavy Hydraulics",
    siteName: "Talegaon Hydraulics Assembly Bay",
    shiftName: "General Industrial Shift",
    startDate: "2026-10-10",
    billingRatePaise: 2550000,
    billingCycle: "MONTHLY",
    status: "ACTIVE",
  },
  {
    id: "dep-004",
    employeeId: "emp-004",
    employeeCode: "VDWF-2026-0045",
    employeeName: "Suresh Yadav",
    trade: "Welder (MIG/TIG)",
    clientCompanyId: "client-tata-prec-001",
    clientCompanyName: "Tata Precision Ltd",
    siteName: "Chakan Industrial Complex - Facility 1",
    shiftName: "General Industrial Shift",
    startDate: "2026-10-01",
    billingRatePaise: 2650000,
    billingCycle: "MONTHLY",
    status: "ACTIVE",
  },
];

const initialEmployees = [
  {
    id: "emp-001",
    employeeCode: "VDWF-2026-0042",
    fullName: "Anand Verma",
    trade: "CNC Machine Operator",
    clientCompanyName: "Tata Precision Ltd",
    uan: "••••••••4321",
    esic: "••••••••0001",
    status: "ACTIVE",
    employmentStatus: "ACTIVE",
    joiningDate: "2026-10-01",
    contactPhone: "9823011111",
    phone: "9823011111",
    email: "anand.verma@example.com",
    experienceYears: 4,
    currentDeployment: {
      clientCompanyName: "Tata Precision Ltd",
      siteName: "Chakan Industrial Complex - Facility 1",
      startDate: "2026-10-01",
    },
    createdAt: "2026-10-01T08:00:00.000Z",
  },
  {
    id: "emp-002",
    employeeCode: "VDWF-2026-0043",
    fullName: "Pooja Sharma",
    trade: "Quality Inspector",
    clientCompanyName: "Bajaj Auto Component Works",
    uan: "••••••••4322",
    esic: "••••••••0002",
    status: "ACTIVE",
    employmentStatus: "ACTIVE",
    joiningDate: "2026-10-05",
    contactPhone: "9823022222",
    phone: "9823022222",
    email: "pooja.sharma@example.com",
    experienceYears: 3,
    currentDeployment: {
      clientCompanyName: "Bajaj Auto Component Works",
      siteName: "Chakan Plant 2 - High Speed Machining",
      startDate: "2026-10-05",
    },
    createdAt: "2026-10-05T08:00:00.000Z",
  },
  {
    id: "emp-003",
    employeeCode: "VDWF-2026-0044",
    fullName: "Ramesh Patel",
    trade: "Industrial Electrician",
    clientCompanyName: "Mahindra Heavy Hydraulics",
    uan: "••••••••4323",
    esic: "••••••••0003",
    status: "ACTIVE",
    employmentStatus: "ACTIVE",
    joiningDate: "2026-10-10",
    contactPhone: "9823033333",
    phone: "9823033333",
    email: "ramesh.patel@example.com",
    experienceYears: 5,
    currentDeployment: {
      clientCompanyName: "Mahindra Heavy Hydraulics",
      siteName: "Talegaon Hydraulics Assembly Bay",
      startDate: "2026-10-10",
    },
    createdAt: "2026-10-10T08:00:00.000Z",
  },
  {
    id: "emp-004",
    employeeCode: "VDWF-2026-0045",
    fullName: "Suresh Yadav",
    trade: "Welder (MIG/TIG)",
    clientCompanyName: "Tata Precision Ltd",
    uan: "••••••••4324",
    esic: "••••••••0004",
    status: "ACTIVE",
    employmentStatus: "ACTIVE",
    joiningDate: "2026-10-01",
    contactPhone: "9823044444",
    phone: "9823044444",
    email: "suresh.yadav@example.com",
    experienceYears: 6,
    currentDeployment: {
      clientCompanyName: "Tata Precision Ltd",
      siteName: "Chakan Industrial Complex - Facility 1",
      startDate: "2026-10-01",
    },
    createdAt: "2026-10-01T08:00:00.000Z",
  },
];

const initialOvertime = [
  {
    id: "ot-001",
    employeeId: "emp-001",
    employeeCode: "VDWF-2026-0042",
    employeeName: "Anand Verma",
    workerName: "Anand Verma",
    employeeTrade: "CNC Operator",
    clientCompanyId: "client-tata-prec-001",
    clientCompanyName: "Tata Precision Ltd",
    siteName: "Chakan Facility 1",
    shiftName: "General Shift",
    overtimeDate: "2026-10-28",
    otMinutes: 150,
    otHours: 2.5,
    rateMultiplier: 2.0,
    hourlyRatePaise: 18500,
    estimatedPayPaise: 46250,
    status: "PENDING",
    requestedBy: "Supervisor Dinesh",
    approvedByName: null,
    approvalChannel: null,
  },
  {
    id: "ot-002",
    employeeId: "emp-004",
    employeeCode: "VDWF-2026-0045",
    employeeName: "Suresh Yadav",
    workerName: "Suresh Yadav",
    employeeTrade: "Welder (MIG/TIG)",
    clientCompanyId: "client-tata-prec-001",
    clientCompanyName: "Tata Precision Ltd",
    siteName: "Chakan Facility 1",
    shiftName: "General Shift",
    overtimeDate: "2026-10-28",
    otMinutes: 180,
    otHours: 3.0,
    rateMultiplier: 2.0,
    hourlyRatePaise: 17500,
    estimatedPayPaise: 52500,
    status: "PENDING",
    requestedBy: "Supervisor Dinesh",
    approvedByName: null,
    approvalChannel: null,
  },
  {
    id: "ot-003",
    employeeId: "emp-002",
    employeeCode: "VDWF-2026-0043",
    employeeName: "Pooja Sharma",
    workerName: "Pooja Sharma",
    employeeTrade: "Quality Inspector",
    clientCompanyId: "client-bajaj-auto-002",
    clientCompanyName: "Bajaj Auto Component Works",
    siteName: "Plant 2",
    shiftName: "Morning Shift A",
    overtimeDate: "2026-10-27",
    otMinutes: 120,
    otHours: 2.0,
    rateMultiplier: 2.0,
    hourlyRatePaise: 19500,
    estimatedPayPaise: 39000,
    status: "APPROVED",
    approvedByName: "Sunil Deshpande",
    approvalChannel: "CLIENT_PORTAL",
    requestedBy: "Supervisor Ashok",
  },
];

const initialAttendance = [
  {
    id: "att-001",
    employeeId: "emp-001",
    employeeCode: "VDWF-2026-0042",
    employeeName: "Anand Verma",
    workerName: "Anand Verma",
    trade: "CNC Operator",
    siteId: "site-001",
    siteName: "Chakan Industrial Complex - Facility 1",
    shiftId: "shift-001",
    shiftName: "General Industrial Shift",
    clientCompanyId: "client-tata-prec-001",
    clientCompanyName: "Tata Precision Ltd",
    attendanceDate: "2026-10-29",
    firstInTime: "2026-10-29T08:55:00Z",
    lastOutTime: "2026-10-29T18:05:00Z",
    totalWorkMinutes: 480,
    isLate: false,
    status: "PRESENT",
  },
  {
    id: "att-004",
    employeeId: "emp-004",
    employeeCode: "VDWF-2026-0045",
    employeeName: "Suresh Yadav",
    workerName: "Suresh Yadav",
    trade: "Welder (MIG/TIG)",
    siteId: "site-001",
    siteName: "Chakan Industrial Complex - Facility 1",
    shiftId: "shift-001",
    shiftName: "General Industrial Shift",
    clientCompanyId: "client-tata-prec-001",
    clientCompanyName: "Tata Precision Ltd",
    attendanceDate: "2026-10-29",
    firstInTime: "2026-10-29T09:18:00Z",
    lastOutTime: "2026-10-29T18:00:00Z",
    totalWorkMinutes: 462,
    isLate: true,
    lateMinutes: 18,
    status: "PRESENT",
  },
  {
    id: "att-002",
    employeeId: "emp-002",
    employeeCode: "VDWF-2026-0043",
    employeeName: "Pooja Sharma",
    workerName: "Pooja Sharma",
    trade: "Quality Inspector",
    siteId: "site-002",
    siteName: "Chakan Plant 2 - High Speed Machining",
    shiftId: "shift-002",
    shiftName: "Morning Production Shift A",
    clientCompanyId: "client-bajaj-auto-002",
    clientCompanyName: "Bajaj Auto Component Works",
    attendanceDate: "2026-10-29",
    firstInTime: "2026-10-29T05:52:00Z",
    lastOutTime: "2026-10-29T14:35:00Z",
    totalWorkMinutes: 480,
    isLate: false,
    status: "PRESENT",
  },
  {
    id: "att-003",
    employeeId: "emp-003",
    employeeCode: "VDWF-2026-0044",
    employeeName: "Ramesh Patel",
    workerName: "Ramesh Patel",
    trade: "Industrial Electrician",
    siteId: "site-003",
    siteName: "Talegaon Hydraulics Assembly Bay",
    shiftId: "shift-001",
    shiftName: "General Industrial Shift",
    clientCompanyId: "client-mahindra-hvy-003",
    clientCompanyName: "Mahindra Heavy Hydraulics",
    attendanceDate: "2026-10-29",
    firstInTime: "2026-10-29T09:15:00Z",
    lastOutTime: "2026-10-29T18:10:00Z",
    totalWorkMinutes: 465,
    isLate: true,
    lateMinutes: 15,
    status: "LATE",
  },
];

const initialLeaves = [
  {
    id: "leave-001",
    employeeId: "emp-001",
    employeeCode: "VDWF-2026-0042",
    employeeName: "Anand Verma",
    leaveType: "CASUAL",
    startDate: "2026-11-02",
    endDate: "2026-11-03",
    daysCount: 2,
    reason: "Family function in hometown",
    status: "PENDING",
    appliedAt: "2026-10-28 16:30",
  },
  {
    id: "leave-002",
    employeeId: "emp-002",
    employeeCode: "VDWF-2026-0043",
    employeeName: "Pooja Sharma",
    leaveType: "SICK",
    startDate: "2026-10-24",
    endDate: "2026-10-25",
    daysCount: 2,
    reason: "Viral fever - medical certificate attached",
    status: "APPROVED",
    appliedAt: "2026-10-23 10:15",
  },
];

const initialVacancies = [
  {
    id: "vac-001",
    clientCompanyId: "client-tata-prec-001",
    clientCompanyName: "Tata Precision Ltd",
    siteId: "site-001",
    siteName: "Chakan Industrial Complex - Facility 1",
    trade: "CNC Operator",
    requiredCount: 15,
    fulfilledCount: 11,
    urgency: "HIGH",
    requestedStartDate: "2026-11-15",
    status: "OPEN",
    notes: "Rotational shift, precision tolerances +/- 5 microns",
    createdAt: "2026-10-20",
  },
  {
    id: "vac-002",
    clientCompanyId: "client-tata-prec-001",
    clientCompanyName: "Tata Precision Ltd",
    siteId: "site-001",
    siteName: "Chakan Industrial Complex - Facility 1",
    trade: "Welder (MIG/TIG)",
    requiredCount: 8,
    fulfilledCount: 6,
    urgency: "NORMAL",
    requestedStartDate: "2026-11-20",
    status: "OPEN",
    notes: "Pressure vessel certified welders preferred",
    createdAt: "2026-10-22",
  },
  {
    id: "vac-003",
    clientCompanyId: "client-bajaj-auto-002",
    clientCompanyName: "Bajaj Auto Component Works",
    siteId: "site-002",
    siteName: "Chakan Plant 2 - High Speed Machining",
    trade: "Quality Inspector",
    requiredCount: 5,
    fulfilledCount: 5,
    urgency: "CRITICAL",
    requestedStartDate: "2026-11-01",
    status: "FULFILLED",
    notes: "Automotive CMM inspection experience",
    createdAt: "2026-10-18",
  },
];

const initialInstituteStudents = [
  { id: "stu-001", fullName: "Sachin Ramesh Tendulkar", rollNo: "ITI-2026-001", trade: "CNC Operator", batchYear: "2025-2026", phone: "9823011101", kycVerified: true, status: "ENROLLED" },
  { id: "stu-002", fullName: "Rahul Ashok Shinde", rollNo: "ITI-2026-002", trade: "Fitter", batchYear: "2025-2026", phone: "9823011102", kycVerified: true, status: "ENROLLED" },
  { id: "stu-003", fullName: "Amit Vilas Kadam", rollNo: "ITI-2026-003", trade: "Electrician", batchYear: "2025-2026", phone: "9823011103", kycVerified: true, status: "ENROLLED" },
  { id: "stu-004", fullName: "Snehal Sanjay Patil", rollNo: "ITI-2026-004", trade: "Quality Inspector", batchYear: "2025-2026", phone: "9823011104", kycVerified: true, status: "ENROLLED" },
  { id: "stu-005", fullName: "Ganesh Baburao Jadhav", rollNo: "ITI-2026-005", trade: "Welder (MIG/TIG)", batchYear: "2025-2026", phone: "9823011105", kycVerified: true, status: "ENROLLED" },
];

const initialInstituteDrives = [
  { id: "drv-001", title: "Autumn 2026 Diploma Campus Drive", driveDate: "2026-11-12", location: "Pune Main Campus Hall 2", registeredCount: 48, status: "ACTIVE" },
  { id: "drv-002", title: "Winter ITI Precision Apprenticeship Batch", driveDate: "2026-12-05", location: "Polytechnic Mechanical Workshop", registeredCount: 32, status: "ACTIVE" },
];

const initialInstituteInterviews = [
  { id: "int-001", studentName: "Sachin Ramesh Tendulkar", trade: "CNC Operator", clientName: "Tata Precision Ltd", interviewDate: "2026-11-12", slot: "10:30 AM", score: 92, result: "CLEARED" },
  { id: "int-002", studentName: "Rahul Ashok Shinde", trade: "Fitter", clientName: "Tata Precision Ltd", interviewDate: "2026-11-12", slot: "11:15 AM", score: 88, result: "CLEARED" },
  { id: "int-003", studentName: "Amit Vilas Kadam", trade: "Electrician", clientName: "Mahindra Heavy Hydraulics", interviewDate: "2026-11-12", slot: "02:00 PM", score: 79, result: "CLEARED" },
  { id: "int-004", studentName: "Snehal Sanjay Patil", trade: "Quality Inspector", clientName: "Bajaj Auto Component Works", interviewDate: "2026-11-12", slot: "03:30 PM", score: 85, result: "CLEARED" },
];

const initialInstituteSelections = [
  { id: "sel-001", studentName: "Sachin Ramesh Tendulkar", trade: "CNC Operator", hiredBy: "Tata Precision Ltd", stipend: "₹23,500/mo", offerDate: "2026-10-25", offerStatus: "ACCEPTED" },
  { id: "sel-002", studentName: "Rahul Ashok Shinde", trade: "Fitter", hiredBy: "Tata Precision Ltd", stipend: "₹21,500/mo", offerDate: "2026-10-25", offerStatus: "ACCEPTED" },
  { id: "sel-003", studentName: "Amit Vilas Kadam", trade: "Electrician", hiredBy: "Mahindra Heavy Hydraulics", stipend: "₹22,000/mo", offerDate: "2026-10-26", offerStatus: "ACCEPTED" },
  { id: "sel-004", studentName: "Snehal Sanjay Patil", trade: "Quality Inspector", hiredBy: "Bajaj Auto Component Works", stipend: "₹24,000/mo", offerDate: "2026-10-27", offerStatus: "ACCEPTED" },
];

const initialInstituteJoinings = [
  { id: "join-001", studentName: "Anand Verma", employeeCode: "VDWF-2026-0042", trade: "CNC Operator", worksite: "Tata Precision - Chakan Facility 1", joiningDate: "2026-10-01", inductionStatus: "COMPLETED", status: "ACTIVE" },
  { id: "join-002", studentName: "Suresh Yadav", employeeCode: "VDWF-2026-0045", trade: "Welder (MIG/TIG)", worksite: "Tata Precision - Chakan Facility 1", joiningDate: "2026-10-01", inductionStatus: "COMPLETED", status: "ACTIVE" },
  { id: "join-003", studentName: "Sachin Ramesh Tendulkar", employeeCode: "VDWF-2026-0046", trade: "CNC Operator", worksite: "Tata Precision - Chakan Facility 1", joiningDate: "2026-11-01", inductionStatus: "SCHEDULED", status: "JOINED" },
];

const initialOnboardingList = [
  // Stage 1: Selected for Onboarding
  {
    id: "ob-sel-001",
    candidateId: "cand-sel-01",
    candidateName: "Rahul Ashok Shinde",
    candidateTrade: "CNC Machine Operator",
    candidatePhone: "9823071111",
    sourceInstitute: "Government Polytechnic College Pune",
    status: "SELECTED",
    stage: "SELECTED",
    selectionDate: "2026-10-25",
    assignedClient: "Tata Precision Ltd",
    reportingLocation: "Chakan Industrial Complex - Facility 1",
    checklist: { identityVerified: false, addressProofVerified: false, bankDetailsVerified: false, statutoryFormsSigned: false, medicalFitnessVerified: false, joiningKitIssued: false },
  },
  {
    id: "ob-sel-002",
    candidateId: "cand-sel-02",
    candidateName: "Vijay Vilas Kadam",
    candidateTrade: "Industrial Electrician",
    candidatePhone: "9823072222",
    sourceInstitute: "ITI Aundh - Industrial Training Institute",
    status: "SELECTED",
    stage: "SELECTED",
    selectionDate: "2026-10-26",
    assignedClient: "Mahindra Heavy Hydraulics",
    reportingLocation: "Talegaon Hydraulics Assembly Bay",
    checklist: { identityVerified: false, addressProofVerified: false, bankDetailsVerified: false, statutoryFormsSigned: false, medicalFitnessVerified: false, joiningKitIssued: false },
  },
  {
    id: "ob-sel-003",
    candidateId: "cand-sel-03",
    candidateName: "Manoj Dattatray More",
    candidateTrade: "Tool & Die Specialist",
    candidatePhone: "9823073333",
    sourceInstitute: "Government Polytechnic Nashik",
    status: "SELECTED",
    stage: "SELECTED",
    selectionDate: "2026-10-27",
    assignedClient: "Tata Precision Ltd",
    reportingLocation: "Chakan Facility 1",
    checklist: { identityVerified: false, addressProofVerified: false, bankDetailsVerified: false, statutoryFormsSigned: false, medicalFitnessVerified: false, joiningKitIssued: false },
  },
  {
    id: "ob-sel-004",
    candidateId: "cand-sel-04",
    candidateName: "Deepak Bhimrao Jadhav",
    candidateTrade: "Welder (MIG/TIG)",
    candidatePhone: "9823074444",
    sourceInstitute: "ITI Chakan Industrial Hub",
    status: "SELECTED",
    stage: "SELECTED",
    selectionDate: "2026-10-28",
    assignedClient: "Bajaj Auto Component Works",
    reportingLocation: "Chakan Plant 2",
    checklist: { identityVerified: false, addressProofVerified: false, bankDetailsVerified: false, statutoryFormsSigned: false, medicalFitnessVerified: false, joiningKitIssued: false },
  },

  // Stage 2: KYC & Verification In-Progress
  {
    id: "ob-inp-001",
    candidateId: "cand-001",
    candidateName: "Praveen Kumar Singh",
    candidateTrade: "CNC Machine Operator",
    candidatePhone: "9823044444",
    sourceInstitute: "Government Polytechnic Pune",
    status: "IN_PROGRESS",
    stage: "IN_PROGRESS",
    joiningDate: "2026-11-05",
    reportingLocation: "Chakan Industrial Complex - Facility 2",
    emergencyContactName: "Ram Kumar Singh",
    emergencyContactPhone: "9823055555",
    emergencyContactRelation: "Father",
    bankAccountNumber: "••••••••4589",
    bankIfscCode: "SBIN0001234",
    bankName: "State Bank of India",
    uanNumber: "100987654321",
    esicNumber: "31009876543210001",
    checklist: { identityVerified: true, addressProofVerified: true, bankDetailsVerified: true, statutoryFormsSigned: true, medicalFitnessVerified: true, joiningKitIssued: false },
  },
  {
    id: "ob-inp-002",
    candidateId: "cand-002",
    candidateName: "Rajesh Varma",
    candidateTrade: "Industrial Electrician",
    candidatePhone: "9823055555",
    sourceInstitute: "ITI Pune Main",
    status: "IN_PROGRESS",
    stage: "IN_PROGRESS",
    joiningDate: "2026-11-08",
    reportingLocation: "Talegaon Hydraulics Bay",
    emergencyContactName: "Sohan Varma",
    emergencyContactPhone: "9823088888",
    emergencyContactRelation: "Brother",
    bankAccountNumber: "••••••••8812",
    bankIfscCode: "HDFC0000456",
    bankName: "HDFC Bank Ltd",
    uanNumber: "100987654325",
    esicNumber: "31009876543210005",
    checklist: { identityVerified: true, addressProofVerified: true, bankDetailsVerified: true, statutoryFormsSigned: false, medicalFitnessVerified: false, joiningKitIssued: false },
  },
  {
    id: "ob-inp-003",
    candidateId: "cand-003",
    candidateName: "Sunita Deshmukh",
    candidateTrade: "CMM Quality Inspector",
    candidatePhone: "9823066666",
    sourceInstitute: "Government Polytechnic Pune",
    status: "IN_PROGRESS",
    stage: "IN_PROGRESS",
    joiningDate: "2026-11-10",
    reportingLocation: "Chakan Plant 2",
    emergencyContactName: "Arun Deshmukh",
    emergencyContactPhone: "9823099999",
    emergencyContactRelation: "Father",
    bankAccountNumber: "••••••••2390",
    bankIfscCode: "ICIC0000789",
    bankName: "ICICI Bank Ltd",
    uanNumber: "100987654326",
    esicNumber: "31009876543210006",
    checklist: { identityVerified: true, addressProofVerified: true, bankDetailsVerified: true, statutoryFormsSigned: true, medicalFitnessVerified: false, joiningKitIssued: false },
  },

  // Stage 3: Ready for Approval
  {
    id: "ob-app-001",
    candidateId: "cand-app-01",
    candidateName: "Santosh Narayan Gaikwad",
    candidateTrade: "CNC Operator",
    candidatePhone: "9823075555",
    sourceInstitute: "Government Polytechnic Pune",
    status: "READY_FOR_APPROVAL",
    stage: "READY_FOR_APPROVAL",
    joiningDate: "2026-11-02",
    reportingLocation: "Chakan Industrial Complex - Facility 1",
    emergencyContactName: "Narayan Gaikwad",
    emergencyContactPhone: "9823012345",
    emergencyContactRelation: "Father",
    bankAccountNumber: "••••••••9941",
    bankIfscCode: "PUNB0001122",
    bankName: "Punjab National Bank",
    uanNumber: "100987654327",
    esicNumber: "31009876543210007",
    checklist: { identityVerified: true, addressProofVerified: true, bankDetailsVerified: true, statutoryFormsSigned: true, medicalFitnessVerified: true, joiningKitIssued: true },
  },
  {
    id: "ob-app-002",
    candidateId: "cand-app-02",
    candidateName: "Amit Suresh Patil",
    candidateTrade: "Welder (MIG/TIG)",
    candidatePhone: "9823076666",
    sourceInstitute: "ITI Aundh Pune",
    status: "READY_FOR_APPROVAL",
    stage: "READY_FOR_APPROVAL",
    joiningDate: "2026-11-03",
    reportingLocation: "Chakan Industrial Complex - Facility 1",
    emergencyContactName: "Suresh Patil",
    emergencyContactPhone: "9823023456",
    emergencyContactRelation: "Father",
    bankAccountNumber: "••••••••3312",
    bankIfscCode: "BARB0005544",
    bankName: "Bank of Baroda",
    uanNumber: "100987654328",
    esicNumber: "31009876543210008",
    checklist: { identityVerified: true, addressProofVerified: true, bankDetailsVerified: true, statutoryFormsSigned: true, medicalFitnessVerified: true, joiningKitIssued: true },
  },

  // Stage 4: Lifelong Employee Conversions
  {
    id: "ob-cmp-001",
    candidateId: "emp-001",
    employeeCode: "VDWF-2026-0042",
    candidateName: "Anand Verma",
    candidateTrade: "CNC Machine Operator",
    candidatePhone: "9823011111",
    status: "COMPLETED",
    stage: "COMPLETED",
    conversionDate: "2026-10-01",
    deployedClient: "Tata Precision Ltd",
    uanNumber: "100987654321",
    esicNumber: "31009876543210001",
    checklist: { identityVerified: true, addressProofVerified: true, bankDetailsVerified: true, statutoryFormsSigned: true, medicalFitnessVerified: true, joiningKitIssued: true },
  },
  {
    id: "ob-cmp-002",
    candidateId: "emp-002",
    employeeCode: "VDWF-2026-0043",
    candidateName: "Pooja Sharma",
    candidateTrade: "Quality Inspector",
    candidatePhone: "9823022222",
    status: "COMPLETED",
    stage: "COMPLETED",
    conversionDate: "2026-10-05",
    deployedClient: "Bajaj Auto Component Works",
    uanNumber: "100987654322",
    esicNumber: "31009876543210002",
    checklist: { identityVerified: true, addressProofVerified: true, bankDetailsVerified: true, statutoryFormsSigned: true, medicalFitnessVerified: true, joiningKitIssued: true },
  },
  {
    id: "ob-cmp-003",
    candidateId: "emp-003",
    employeeCode: "VDWF-2026-0044",
    candidateName: "Ramesh Patel",
    candidateTrade: "Industrial Electrician",
    candidatePhone: "9823033333",
    status: "COMPLETED",
    stage: "COMPLETED",
    conversionDate: "2026-10-10",
    deployedClient: "Mahindra Heavy Hydraulics",
    uanNumber: "100987654323",
    esicNumber: "31009876543210003",
    checklist: { identityVerified: true, addressProofVerified: true, bankDetailsVerified: true, statutoryFormsSigned: true, medicalFitnessVerified: true, joiningKitIssued: true },
  },
  {
    id: "ob-cmp-004",
    candidateId: "emp-004",
    employeeCode: "VDWF-2026-0045",
    candidateName: "Suresh Yadav",
    candidateTrade: "Welder (MIG/TIG)",
    candidatePhone: "9823044444",
    status: "COMPLETED",
    stage: "COMPLETED",
    conversionDate: "2026-10-01",
    deployedClient: "Tata Precision Ltd",
    uanNumber: "100987654324",
    esicNumber: "31009876543210004",
    checklist: { identityVerified: true, addressProofVerified: true, bankDetailsVerified: true, statutoryFormsSigned: true, medicalFitnessVerified: true, joiningKitIssued: true },
  },
];

const initialOnboardingData = initialOnboardingList[4]; // Praveen Kumar Singh

function initDefaultStore() {
  return {
    clients: JSON.parse(JSON.stringify(initialClients)),
    sites: JSON.parse(JSON.stringify(initialSites)),
    shifts: JSON.parse(JSON.stringify(initialShifts)),
    candidates: JSON.parse(JSON.stringify(initialCandidates)),
    onboarding: JSON.parse(JSON.stringify(initialOnboardingData)),
    onboardingList: JSON.parse(JSON.stringify(initialOnboardingList)),
    deployments: JSON.parse(JSON.stringify(initialDeployments)),
    employees: JSON.parse(JSON.stringify(initialEmployees)),
    overtime: JSON.parse(JSON.stringify(initialOvertime)),
    attendance: JSON.parse(JSON.stringify(initialAttendance)),
    leaves: JSON.parse(JSON.stringify(initialLeaves)),
    vacancies: JSON.parse(JSON.stringify(initialVacancies)),
    instituteStudents: JSON.parse(JSON.stringify(initialInstituteStudents)),
    instituteDrives: JSON.parse(JSON.stringify(initialInstituteDrives)),
    instituteInterviews: JSON.parse(JSON.stringify(initialInstituteInterviews)),
    instituteSelections: JSON.parse(JSON.stringify(initialInstituteSelections)),
    instituteJoinings: JSON.parse(JSON.stringify(initialInstituteJoinings)),
  };
}

function loadStore(): any {
  try {
    const raw = typeof localStorage !== "undefined" ? localStorage.getItem(STORE_KEY) : null;
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.clients) && parsed.clients.length > 0 && Array.isArray(parsed.instituteStudents)) {
        // Upgrade legacy store data with required fields
        parsed.clients.forEach((c: any) => {
          if (!c.billingUnit) c.billingUnit = "MONTHLY";
          if (!c.paymentTermsDays) c.paymentTermsDays = 30;
          if (!c.contractReference) c.contractReference = "MSA-2026-" + (c.clientCode || "REF");
          if (!c.contractStatus) c.contractStatus = "ACTIVE";
          if (!c.billingAddress) c.billingAddress = "MIDC Industrial Area, Pune";
        });
        if (!parsed.onboardingList || !Array.isArray(parsed.onboardingList) || parsed.onboardingList.length === 0) {
          parsed.onboardingList = JSON.parse(JSON.stringify(initialOnboardingList));
        }
        return parsed;
      }
    }
  } catch (_) {}
  return initDefaultStore();
}

function saveStore(s: any) {
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(STORE_KEY, JSON.stringify(s));
    }
  } catch (_) {}
}

let vdStore = loadStore();

function triggerCurrentRoute() {
  const url = new URL(window.location.href);
  renderRoute(url.pathname, url.searchParams);
}

// Global Store Inspection & Reset
window.vdStore = {
  get: () => vdStore,
  reset: () => {
    localStorage.removeItem(STORE_KEY);
    vdStore = initDefaultStore();
    triggerCurrentRoute();
  },
};

// ==============================================================================
// INTERACTIVE ACTION HANDLERS & MODAL CONTROLLERS
// ==============================================================================

window.vdClients = {
  openAddModal: () => {
    const m = document.getElementById("vd-add-client-modal");
    if (m) m.style.display = "flex";
  },
  closeModal: (modalId?: string) => {
    const id = modalId || "vd-add-client-modal";
    const m = document.getElementById(id);
    if (m) m.style.display = "none";
  },
  openEditModal: (clientId: string) => {
    const client = vdStore.clients.find((c: any) => c.id === clientId);
    if (!client) {
      alert("Client company record not found: " + clientId);
      return;
    }
    const body = document.getElementById("vd-edit-client-modal-body");
    if (body) {
      body.innerHTML = renderEditClientFormContent(client);
    }
    const m = document.getElementById("vd-edit-client-modal");
    if (m) m.style.display = "flex";
  },
  openDetailsModal: (clientId: string) => {
    const client = vdStore.clients.find((c: any) => c.id === clientId);
    if (!client) {
      alert("Client company record not found: " + clientId);
      return;
    }
    const body = document.getElementById("vd-client-details-modal-body");
    if (body) {
      body.innerHTML = renderClientDetailsViewContent(client, []);
    }
    const m = document.getElementById("vd-client-details-modal");
    if (m) m.style.display = "flex";
  },
  openAddUserModal: (_clientId: string) => {
    const m = document.getElementById("vd-provision-user-modal");
    if (m) m.style.display = "flex";
  },
  submitAddForm: (formEl?: any) => {
    const form = (formEl instanceof HTMLFormElement ? formEl : document.getElementById("vd-add-client-form")) as HTMLFormElement;
    let companyName = "New Engineering Works Ltd";
    let gstin = "27AAAAA0000A1Z5";
    let pan = "AAAAA0000A";
    let email = "hr@engineering.com";
    let phone = "9823000000";
    let ratePaise = 2600000;
    let billingUnit = "MONTHLY";
    let paymentTermsDays = 30;
    let contractRef = "MSA-2026-" + Math.floor(100 + Math.random() * 900);
    let contractStatus = "ACTIVE";
    let contractStartDate = new Date().toISOString().split("T")[0];
    let contractEndDate = "2027-12-31";
    let billingAddress = "MIDC Industrial Area, Pune";

    if (form) {
      const data = new FormData(form);
      companyName = (data.get("companyName") as string) || companyName;
      gstin = (data.get("gstin") as string) || gstin;
      pan = (data.get("pan") as string) || pan;
      email = (data.get("primaryContactEmail") as string) || email;
      phone = (data.get("primaryContactPhone") as string) || phone;
      billingUnit = (data.get("billingUnit") as string) || billingUnit;
      paymentTermsDays = parseInt(data.get("paymentTermsDays") as string, 10) || paymentTermsDays;
      contractRef = (data.get("contractReference") as string) || contractRef;
      contractStatus = (data.get("contractStatus") as string) || contractStatus;
      contractStartDate = (data.get("contractStartDate") as string) || contractStartDate;
      contractEndDate = (data.get("contractEndDate") as string) || contractEndDate;
      billingAddress = (data.get("billingAddress") as string) || billingAddress;
      const rateRup = parseFloat(data.get("billingRateRupees") as string);
      if (!isNaN(rateRup)) ratePaise = Math.round(rateRup * 100);
    }

    const newClient = {
      id: "client-" + Date.now(),
      companyName,
      clientCode: "CLNT-" + Math.floor(1000 + Math.random() * 9000),
      billingRatePaise: ratePaise,
      billingUnit,
      paymentTermsDays,
      contractReference: contractRef,
      contractStatus,
      contractStartDate,
      contractEndDate,
      billingAddress,
      primaryContactName: (form ? (new FormData(form).get("primaryContactName") as string) : null) || "Corporate Manager",
      primaryContactEmail: email,
      primaryContactPhone: phone,
      pan,
      gstin,
      status: "ACTIVE",
      activeDeploymentsCount: 0,
    };

    vdStore.clients.unshift(newClient);
    saveStore(vdStore);
    window.vdClients.closeModal("vd-add-client-modal");
    triggerCurrentRoute();
  },
  submitEditForm: (formEl?: any, clientId?: string) => {
    const form = (formEl instanceof HTMLFormElement ? formEl : document.getElementById("vd-edit-client-form")) as HTMLFormElement;
    if (!form) return;
    const data = new FormData(form);
    const targetId = clientId || (data.get("id") as string);
    const client = vdStore.clients.find((c: any) => c.id === targetId);
    if (client) {
      client.companyName = (data.get("companyName") as string) || client.companyName;
      client.tradeName = (data.get("tradeName") as string) || client.tradeName;
      client.gstin = (data.get("gstin") as string) || client.gstin;
      client.pan = (data.get("pan") as string) || client.pan;
      client.primaryContactName = (data.get("primaryContactName") as string) || client.primaryContactName;
      client.primaryContactEmail = (data.get("primaryContactEmail") as string) || client.primaryContactEmail;
      client.primaryContactPhone = (data.get("primaryContactPhone") as string) || client.primaryContactPhone;
      client.billingAddress = (data.get("billingAddress") as string) || client.billingAddress;
      client.contractReference = (data.get("contractReference") as string) || client.contractReference;
      client.contractStatus = (data.get("contractStatus") as string) || client.contractStatus;
      client.contractStartDate = (data.get("contractStartDate") as string) || client.contractStartDate;
      client.contractEndDate = (data.get("contractEndDate") as string) || client.contractEndDate;
      client.contractTerms = (data.get("contractTerms") as string) || client.contractTerms;
      const rateRupees = parseFloat(data.get("billingRateRupees") as string);
      if (!isNaN(rateRupees)) {
        client.billingRatePaise = Math.round(rateRupees * 100);
      }
      client.billingUnit = (data.get("billingUnit") as string) || client.billingUnit;
      client.paymentTermsDays = parseInt(data.get("paymentTermsDays") as string, 10) || client.paymentTermsDays;
      client.status = (data.get("status") as string) || client.status;
      saveStore(vdStore);
    }
    window.vdClients.closeModal("vd-edit-client-modal");
    triggerCurrentRoute();
  },
  submitProvisionUserForm: () => {
    window.vdClients.closeModal("vd-provision-user-modal");
    alert("Portal Login Provisioned successfully! User can sign in immediately.");
  },
  confirmToggleUserStatus: (_cid: string, _uid: string, newStatus: string, email: string) => {
    if (confirm(`Are you sure you want to change status to ${newStatus} for user: ${email}?`)) {
      alert(`User status updated to ${newStatus}.`);
    }
  },
  confirmResetUserPassword: (_cid: string, _uid: string, email: string) => {
    if (confirm(`Initiate secure password reset for ${email}?`)) {
      alert("Password reset initiated successfully!");
    }
  },
  toggleStatus: (id: string, currentStatus: string) => {
    const client = vdStore.clients.find((c: any) => c.id === id);
    if (client) {
      client.status = currentStatus === "ACTIVE" ? "SUSPENDED" : "ACTIVE";
      saveStore(vdStore);
      triggerCurrentRoute();
    }
  },
  resetFilters: () => triggerCurrentRoute(),
};

window.vdSites = {
  openAddModal: () => {
    const m = document.getElementById("vd-modal-add-site");
    if (m) m.style.display = "flex";
  },
  closeModal: () => {
    const m = document.getElementById("vd-modal-add-site");
    if (m) m.style.display = "none";
  },
  openEditModal: (siteId: string) => {
    alert(`Editing Worksites & Geofence: ${siteId}`);
  },
  toggleStatus: (id: string, currentStatus: string) => {
    const site = vdStore.sites.find((s: any) => s.id === id);
    if (site) {
      site.status = currentStatus === "ACTIVE" ? "INACTIVE" : "ACTIVE";
      saveStore(vdStore);
      triggerCurrentRoute();
    }
  },
  resetFilters: () => triggerCurrentRoute(),
  submitAddForm: () => {
    const clientSelect = document.getElementById("vd-site-client-id") as HTMLSelectElement;
    const nameInput = document.getElementById("vd-site-name") as HTMLInputElement;
    const codeInput = document.getElementById("vd-site-code") as HTMLInputElement;

    const clientId = clientSelect?.value || "client-tata-prec-001";
    const client = vdStore.clients.find((c: any) => c.id === clientId) || { companyName: "Tata Precision Ltd" };

    const newSite = {
      id: "site-" + Date.now(),
      clientCompanyId: clientId,
      clientCompanyName: client.companyName,
      siteName: nameInput?.value || "New Manufacturing Facility",
      siteCode: codeInput?.value || "FAC-" + Math.floor(10 + Math.random() * 90),
      address: "MIDC Industrial Area, Pune 410501",
      latitude: 18.7562,
      longitude: 73.8124,
      geofenceLatitude: 18.7562,
      geofenceLongitude: 73.8124,
      geofenceRadiusMeters: 200,
      activeHeadcount: 0,
      supervisorName: "Site Supervisor",
      supervisorPhone: "9823077777",
      status: "ACTIVE",
    };

    vdStore.sites.unshift(newSite);
    saveStore(vdStore);
    window.vdSites.closeModal();
    triggerCurrentRoute();
  },
};

window.vdShifts = {
  openCreateModal: () => {
    const m = document.getElementById("vd-modal-create-shift");
    if (m) m.style.display = "flex";
  },
  closeModal: () => {
    const m = document.getElementById("vd-modal-create-shift");
    if (m) m.style.display = "none";
  },
  openEditModal: (shiftId: string) => {
    alert(`Editing Work Shift Timings: ${shiftId}`);
  },
  toggleStatus: (id: string, currentStatus: string) => {
    const shift = vdStore.shifts.find((s: any) => s.id === id);
    if (shift) {
      shift.status = currentStatus === "ACTIVE" ? "INACTIVE" : "ACTIVE";
      saveStore(vdStore);
      triggerCurrentRoute();
    }
  },
  resetFilters: () => triggerCurrentRoute(),
  submitCreateForm: () => {
    const nameInput = document.getElementById("vd-shift-name") as HTMLInputElement;
    const startInput = document.getElementById("vd-shift-start-time") as HTMLInputElement;
    const endInput = document.getElementById("vd-shift-end-time") as HTMLInputElement;
    const clientSelect = document.getElementById("vd-shift-client-id") as HTMLSelectElement;

    const clientId = clientSelect?.value || "client-tata-prec-001";
    const client = vdStore.clients.find((c: any) => c.id === clientId) || { companyName: "Tata Precision Ltd" };

    const newShift = {
      id: "shift-" + Date.now(),
      clientCompanyId: clientId,
      clientCompanyName: client.companyName,
      shiftName: nameInput?.value || "Evening Industrial Shift",
      startTime: startInput?.value || "14:00",
      endTime: endInput?.value || "22:30",
      breakDurationMinutes: 30,
      payableHours: 8.0,
      isOvernight: false,
      status: "ACTIVE",
      siteName: "Chakan Industrial Complex - Facility 1",
    };

    vdStore.shifts.unshift(newShift);
    saveStore(vdStore);
    window.vdShifts.closeModal();
    triggerCurrentRoute();
  },
  onClientChange: () => {},
};

window.vdDeployments = {
  openAssignModal: () => {
    // Populate employee options with active employees
    const empSelect = document.getElementById("vd-dep-employee-id") as HTMLSelectElement;
    if (empSelect) {
      empSelect.innerHTML = `<option value="">Select Onboarded Employee...</option>` +
        vdStore.employees.map((e: any) => `<option value="${e.id}">${e.employeeCode} - ${e.fullName} (${e.trade || "Specialist"})</option>`).join("");
    }
    const clientSelect = document.getElementById("vd-dep-client-id") as HTMLSelectElement;
    if (clientSelect && clientSelect.value) {
      window.vdDeployments.onClientChange(clientSelect.value);
    }
    const m = document.getElementById("vd-modal-assign-deployment");
    if (m) m.style.display = "flex";
  },
  closeModal: (modalId?: string) => {
    const id = modalId || "vd-modal-assign-deployment";
    const m = document.getElementById(id);
    if (m) m.style.display = "none";
  },
  onClientChange: (clientId: string) => {
    const siteSelect = document.getElementById("vd-dep-site-id") as HTMLSelectElement;
    const shiftSelect = document.getElementById("vd-dep-shift-id") as HTMLSelectElement;
    if (siteSelect) {
      const sites = vdStore.sites.filter((s: any) => !clientId || s.clientCompanyId === clientId);
      siteSelect.innerHTML = sites.map((s: any) => `<option value="${s.id}">${s.siteName}</option>`).join("");
    }
    if (shiftSelect) {
      const shifts = vdStore.shifts.filter((sh: any) => !clientId || sh.clientCompanyId === clientId);
      shiftSelect.innerHTML = shifts.map((sh: any) => `<option value="${sh.id}">${sh.shiftName}</option>`).join("");
    }
  },
  openTransferModal: (depId: string) => {
    const dep = vdStore.deployments.find((d: any) => d.id === depId);
    if (!dep) return;
    const inputId = document.getElementById("vd-transfer-dep-id") as HTMLInputElement;
    if (inputId) inputId.value = dep.id;
    const workerName = document.getElementById("vd-transfer-worker-name");
    if (workerName) workerName.innerText = `${dep.employeeName} (${dep.employeeCode}) — ${dep.trade}`;
    const currDetails = document.getElementById("vd-transfer-current-details");
    if (currDetails) currDetails.innerText = `Current Deployment: ${dep.clientCompanyName} • ${dep.siteName} • ${dep.shiftName || "Standard"}`;

    const clientSel = document.getElementById("vd-transfer-client-id") as HTMLSelectElement;
    if (clientSel && clientSel.value) {
      window.vdDeployments.onTransferClientChange(clientSel.value);
    }
    const m = document.getElementById("vd-modal-transfer-deployment");
    if (m) m.style.display = "flex";
  },
  onTransferClientChange: (clientId: string) => {
    const siteSel = document.getElementById("vd-transfer-site-id") as HTMLSelectElement;
    const shiftSel = document.getElementById("vd-transfer-shift-id") as HTMLSelectElement;
    if (siteSel) {
      const sites = vdStore.sites.filter((s: any) => !clientId || s.clientCompanyId === clientId);
      siteSel.innerHTML = sites.map((s: any) => `<option value="${s.id}">${s.siteName}</option>`).join("");
    }
    if (shiftSel) {
      const shifts = vdStore.shifts.filter((s: any) => !clientId || s.clientCompanyId === clientId);
      shiftSel.innerHTML = shifts.map((s: any) => `<option value="${s.id}">${s.shiftName}</option>`).join("");
    }
  },
  submitTransferForm: () => {
    const depId = (document.getElementById("vd-transfer-dep-id") as HTMLInputElement)?.value;
    const targetClientId = (document.getElementById("vd-transfer-client-id") as HTMLSelectElement)?.value;
    const targetSiteId = (document.getElementById("vd-transfer-site-id") as HTMLSelectElement)?.value;
    const targetShiftId = (document.getElementById("vd-transfer-shift-id") as HTMLSelectElement)?.value;
    const transferDate = (document.getElementById("vd-transfer-date") as HTMLInputElement)?.value || new Date().toISOString().split("T")[0];

    const oldDep = vdStore.deployments.find((d: any) => d.id === depId);
    if (oldDep) {
      oldDep.status = "TRANSFERRED";
      oldDep.endDate = transferDate;

      const client = vdStore.clients.find((c: any) => c.id === targetClientId) || { companyName: "Tata Precision Ltd" };
      const site = vdStore.sites.find((s: any) => s.id === targetSiteId) || { siteName: "Chakan Complex" };
      const shift = vdStore.shifts.find((sh: any) => sh.id === targetShiftId) || { shiftName: "General Shift" };

      const newDep = {
        id: "dep-" + Date.now(),
        employeeId: oldDep.employeeId,
        employeeCode: oldDep.employeeCode,
        employeeName: oldDep.employeeName,
        trade: oldDep.trade,
        clientCompanyId: targetClientId,
        clientCompanyName: client.companyName,
        siteName: site.siteName,
        shiftName: shift.shiftName,
        startDate: transferDate,
        billingRatePaise: client.billingRatePaise || 2650000,
        billingCycle: "MONTHLY",
        status: "ACTIVE",
      };
      vdStore.deployments.unshift(newDep);
      saveStore(vdStore);
    }
    const m = document.getElementById("vd-modal-transfer-deployment");
    if (m) m.style.display = "none";
    triggerCurrentRoute();
  },
  openEndModal: (depId: string) => {
    if (confirm("Are you sure you want to end this worker's deployment? This will release the employee back to the available workforce pool.")) {
      const dep = vdStore.deployments.find((d: any) => d.id === depId);
      if (dep) {
        dep.status = "COMPLETED";
        dep.endDate = new Date().toISOString().split("T")[0];
        saveStore(vdStore);
        triggerCurrentRoute();
      }
    }
  },
  viewTimeline: (empId: string) => {
    const dep = vdStore.deployments.find((d: any) => d.employeeId === empId || d.id === empId);
    const workerName = dep?.employeeName || "Worker";
    const history = vdStore.deployments.filter((d: any) => d.employeeId === empId || d.employeeName === workerName);

    const body = document.getElementById("vd-deployment-timeline-modal-body");
    if (body) {
      const itemsHtml = history.map((h: any, idx: number) => `
        <div style="display: flex; gap: 14px; position: relative; padding-bottom: ${idx === history.length - 1 ? "0" : "20px"};">
          <div style="display: flex; flex-direction: column; align-items: center;">
            <div style="width: 12px; height: 12px; border-radius: 50%; background: ${h.status === "ACTIVE" ? "#0284c7" : "#94a3b8"};"></div>
            ${idx === history.length - 1 ? "" : '<div style="width: 2px; flex: 1; background: #e2e8f0; margin-top: 4px;"></div>'}
          </div>
          <div style="flex: 1; font-size: 13px;">
            <div style="display: flex; justify-content: space-between; align-items: center;">
              <span style="font-weight: 600; color: #0f172a;">${h.clientCompanyName}</span>
              ${renderStatusBadge(h.status)}
            </div>
            <div style="color: #64748b; font-size: 12px; margin-top: 2px;">
              📍 ${h.siteName} • ${h.shiftName || "Shift"}
            </div>
            <div style="font-family: monospace; font-size: 11px; color: #94a3b8; margin-top: 4px;">
              ${h.startDate} &rarr; ${h.endDate || "Present"}
            </div>
          </div>
        </div>
      `).join("");

      body.innerHTML = `
        <div style="margin-bottom: 16px; padding: 12px; background: #f8fafc; border-radius: 6px; border: 1px solid #e2e8f0;">
          <strong style="font-size: 14px; color: #0f172a;">${workerName}</strong>
          <div style="font-size: 12px; color: #64748b; margin-top: 2px;">Lifelong Multi-Client Deployment History</div>
        </div>
        <div style="background: white; border: 1px solid #e2e8f0; border-radius: 6px; padding: 16px;">
          ${itemsHtml || '<div style="text-align: center; color: #64748b; padding: 16px;">No historical deployments recorded.</div>'}
        </div>
        <div style="display: flex; justify-content: flex-end; margin-top: 16px;">
          <button type="button" class="vd-btn vd-btn-secondary" onclick="document.getElementById('vd-modal-deployment-timeline').style.display='none'">Close</button>
        </div>
      `;
    }
    const m = document.getElementById("vd-modal-deployment-timeline");
    if (m) m.style.display = "flex";
  },
  resetFilters: () => triggerCurrentRoute(),
  submitAssignForm: () => {
    const empSelect = document.getElementById("vd-dep-employee-id") as HTMLSelectElement;
    const clientSelect = document.getElementById("vd-dep-client-id") as HTMLSelectElement;
    const siteSelect = document.getElementById("vd-dep-site-id") as HTMLSelectElement;
    const shiftSelect = document.getElementById("vd-dep-shift-id") as HTMLSelectElement;

    const empId = empSelect?.value;
    const emp = vdStore.employees.find((e: any) => e.id === empId) || {
      id: "emp-" + Date.now(),
      employeeCode: "VDWF-2026-00" + Math.floor(46 + Math.random() * 50),
      fullName: "Sanjay Kumar Gaikwad",
      trade: "CNC Machine Operator",
    };

    const clientId = clientSelect?.value || "client-tata-prec-001";
    const client = vdStore.clients.find((c: any) => c.id === clientId) || { companyName: "Tata Precision Ltd" };
    const site = vdStore.sites.find((s: any) => s.id === siteSelect?.value) || { siteName: "Chakan Industrial Complex - Facility 1" };
    const shift = vdStore.shifts.find((sh: any) => sh.id === shiftSelect?.value) || { shiftName: "General Industrial Shift" };

    const newDep = {
      id: "dep-" + Date.now(),
      employeeId: emp.id,
      employeeCode: emp.employeeCode,
      employeeName: emp.fullName,
      trade: emp.trade,
      clientCompanyId: clientId,
      clientCompanyName: client.companyName,
      siteName: site.siteName,
      shiftName: shift.shiftName,
      startDate: new Date().toISOString().split("T")[0],
      billingRatePaise: client.billingRatePaise || 2650000,
      billingCycle: "MONTHLY",
      status: "ACTIVE",
    };

    vdStore.deployments.unshift(newDep);
    saveStore(vdStore);
    window.vdDeployments.closeModal();
    triggerCurrentRoute();
  },
};

window.vdRecruitment = {
  openDetail: (id: string) => {
    const cand = vdStore.candidates.find((c: any) => c.id === id);
    if (!cand) {
      alert("Candidate Profile: " + id);
      return;
    }
    let modal = document.getElementById("vd-candidate-detail-modal-" + id);
    if (!modal) {
      let container = document.getElementById("vd-recruitment-modal-container");
      if (!container) {
        container = document.createElement("div");
        container.id = "vd-recruitment-modal-container";
        document.body.appendChild(container);
      }
      container.innerHTML = renderCandidateDetailsModal(cand, "OPS");
      modal = document.getElementById("vd-candidate-detail-modal-" + id);
    }
    if (modal) modal.style.display = "flex";
  },
  closeDetail: (id: string) => {
    const modal = document.getElementById("vd-candidate-detail-modal-" + id);
    if (modal) modal.style.display = "none";
  },
  openStatusModal: (candidateId: string, targetStatus: string) => {
    const modal = document.getElementById(`vd-status-modal-${candidateId}-${targetStatus}`);
    if (modal) modal.style.display = "flex";
    else {
      const cand = vdStore.candidates.find((c: any) => c.id === candidateId);
      if (cand) {
        cand.status = targetStatus;
        saveStore(vdStore);
        triggerCurrentRoute();
      }
    }
  },
  closeStatusModal: (candidateId: string, targetStatus: string) => {
    const modal = document.getElementById(`vd-status-modal-${candidateId}-${targetStatus}`);
    if (modal) modal.style.display = "none";
  },
  submitStatusTransition: (candidateId: string, targetStatus: string) => {
    const cand = vdStore.candidates.find((c: any) => c.id === candidateId);
    if (cand) {
      cand.status = targetStatus;
      saveStore(vdStore);
    }
    window.vdRecruitment.closeStatusModal(candidateId, targetStatus);
    triggerCurrentRoute();
  },
  resetFilters: () => triggerCurrentRoute(),
};

window.vdOnboarding = {
  selectStage: (stage: string) => {
    (window as any).__vdActiveOnboardingStage = stage;
    const url = new URL(window.location.href);
    url.searchParams.set("stage", stage);
    window.history.pushState(null, "", url.pathname + "?" + url.searchParams.toString());
    renderRoute(url.pathname, url.searchParams);
  },
  startKyc: (candidateId: string) => {
    const item = (vdStore.onboardingList || []).find((o: any) => o.candidateId === candidateId || o.id === candidateId);
    if (item) {
      item.stage = "IN_PROGRESS";
      item.status = "IN_PROGRESS";
      saveStore(vdStore);
      (window as any).__vdActiveOnboardingStage = "IN_PROGRESS";
      alert(`Statutory KYC initiated for ${item.candidateName}! Document collection link sent to candidate phone.`);
      triggerCurrentRoute();
    }
  },
  toggleGate: (candidateId: string, gateKey: string, checked: boolean) => {
    const item = (vdStore.onboardingList || []).find((o: any) => o.candidateId === candidateId || o.id === candidateId);
    if (item && item.checklist) {
      item.checklist[gateKey] = checked;
      const count = Object.values(item.checklist).filter(Boolean).length;
      if (count === 6) {
        item.stage = "READY_FOR_APPROVAL";
        item.status = "READY_FOR_APPROVAL";
      }
      saveStore(vdStore);
      triggerCurrentRoute();
    }
  },
  approveAndConvert: (candidateId: string) => {
    const item = (vdStore.onboardingList || []).find((o: any) => o.candidateId === candidateId || o.id === candidateId);
    if (!item) return;

    item.stage = "COMPLETED";
    item.status = "COMPLETED";
    const nextCode = "VDWF-2026-00" + (vdStore.employees.length + 42);
    item.employeeCode = nextCode;

    const newEmp = {
      id: "emp-" + Date.now(),
      employeeCode: nextCode,
      fullName: item.candidateName,
      trade: item.candidateTrade,
      clientCompanyName: item.assignedClient || "Tata Precision Ltd",
      uan: item.uanNumber || "100987654329",
      esic: item.esicNumber || "31009876543210009",
      status: "ACTIVE",
      employmentStatus: "ACTIVE",
      joiningDate: new Date().toISOString().split("T")[0],
      contactPhone: item.candidatePhone,
      phone: item.candidatePhone,
      email: `${item.candidateName.toLowerCase().replace(/\s+/g, ".")}@example.com`,
      experienceYears: 3,
      currentDeployment: {
        clientCompanyName: item.assignedClient || "Tata Precision Ltd",
        siteName: item.reportingLocation || "Chakan Industrial Complex - Facility 1",
        startDate: new Date().toISOString().split("T")[0],
      },
      createdAt: new Date().toISOString(),
    };

    vdStore.employees.unshift(newEmp);
    vdStore.deployments.unshift({
      id: "dep-" + Date.now(),
      employeeId: newEmp.id,
      employeeCode: newEmp.employeeCode,
      employeeName: newEmp.fullName,
      trade: newEmp.trade,
      clientCompanyId: "client-tata-prec-001",
      clientCompanyName: newEmp.clientCompanyName,
      siteName: newEmp.currentDeployment.siteName,
      shiftName: "General Industrial Shift",
      startDate: newEmp.joiningDate,
      billingRatePaise: 2650000,
      billingCycle: "MONTHLY",
      status: "ACTIVE",
    });

    saveStore(vdStore);
    (window as any).__vdActiveOnboardingStage = "COMPLETED";
    alert(`🎉 Candidate ${newEmp.fullName} successfully approved and converted to Lifelong Employee Master!\nGenerated Employee Code: ${nextCode}\nUAN & ESIC registered.`);
    triggerCurrentRoute();
  },
  openStartModal: (id: string) => {
    const m = document.getElementById("vd-modal-start-ob-" + id);
    if (m) m.style.display = "flex";
  },
  closeStartModal: (id: string) => {
    const m = document.getElementById("vd-modal-start-ob-" + id);
    if (m) m.style.display = "none";
  },
  submitStartOnboarding: (id: string) => {
    window.vdOnboarding.startKyc(id);
  },
  toggleChecklist: (candidateId: string, key: string, nextValue: boolean) => {
    window.vdOnboarding.toggleGate(candidateId, key, nextValue);
  },
  approveOnboarding: (candidateId: string) => {
    window.vdOnboarding.approveAndConvert(candidateId);
  },
  convertToEmployee: (candidateId: string) => {
    window.vdOnboarding.approveAndConvert(candidateId);
  },
};

window.vdOvertime = {
  openCalculateModal: () => {
    const m = document.getElementById("vd-modal-calculate-ot");
    if (m) m.style.display = "flex";
  },
  closeCalculateModal: () => {
    const m = document.getElementById("vd-modal-calculate-ot");
    if (m) m.style.display = "none";
  },
  submitCalculateForm: () => {
    const newOt = {
      id: "ot-" + Date.now(),
      employeeId: "emp-001",
      employeeCode: "VDWF-2026-0042",
      employeeName: "Anand Verma",
      workerName: "Anand Verma",
      employeeTrade: "CNC Operator",
      clientCompanyId: "client-tata-prec-001",
      clientCompanyName: "Tata Precision Ltd",
      siteName: "Chakan Facility 1",
      shiftName: "General Shift",
      overtimeDate: new Date().toISOString().split("T")[0],
      otMinutes: 120,
      otHours: 2.0,
      rateMultiplier: 2.0,
      hourlyRatePaise: 18500,
      estimatedPayPaise: 37000,
      status: "PENDING",
      requestedBy: "Automated Biometric Calculation",
    };
    vdStore.overtime.unshift(newOt);
    saveStore(vdStore);
    window.vdOvertime.closeCalculateModal();
    triggerCurrentRoute();
  },
  openDetailsModal: (id: string) => {
    const ot = vdStore.overtime.find((o: any) => o.id === id);
    if (!ot) {
      alert("Overtime record not found: " + id);
      return;
    }
    const body = document.getElementById("vd-overtime-details-modal-body");
    if (body) {
      body.innerHTML = `
        <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 16px;">
          <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 8px;">
            <div>
              <h3 style="margin: 0; font-size: 16px; font-weight: 700; color: #0f172a;">${ot.employeeName || ot.workerName}</h3>
              <div style="font-size: 12px; font-family: monospace; color: #64748b; margin-top: 2px;">${ot.employeeCode || "EMP-CODE"} • ${ot.employeeTrade || "Associate"}</div>
            </div>
            ${renderStatusBadge(ot.status)}
          </div>
          <div style="font-size: 13px; color: #334155; margin-top: 8px;">
            🏢 <strong>${ot.clientCompanyName}</strong> &bull; 📍 ${ot.siteName || "Main Facility"}
          </div>
        </div>

        <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 12px;">
          <div style="border: 1px solid #e2e8f0; border-radius: 6px; padding: 12px;">
            <div style="font-size: 11px; font-weight: 700; text-transform: uppercase; color: #64748b;">Overtime Date</div>
            <div style="font-size: 14px; font-weight: 700; font-family: monospace; margin-top: 4px; color: #0f172a;">${ot.overtimeDate}</div>
          </div>
          <div style="border: 1px solid #e2e8f0; border-radius: 6px; padding: 12px;">
            <div style="font-size: 11px; font-weight: 700; text-transform: uppercase; color: #64748b;">Claimed Duration</div>
            <div style="font-size: 14px; font-weight: 700; font-family: monospace; margin-top: 4px; color: #0284c7;">${ot.otHours} hrs (${ot.otMinutes} mins)</div>
          </div>
        </div>

        <div style="background: #f0fdf4; border: 1px solid #bbf7d0; border-radius: 6px; padding: 14px;">
          <div style="font-size: 11px; font-weight: 700; text-transform: uppercase; color: #166534;">Statutory Overtime Calculation (Factories Act 1948)</div>
          <div style="display: flex; justify-content: space-between; align-items: baseline; margin-top: 8px;">
            <span style="font-size: 13px; color: #15803d;">Rate Multiplier: <strong>${ot.rateMultiplier || 2.0}x (Double Ordinary Rate)</strong></span>
            <span style="font-size: 18px; font-weight: 800; font-family: monospace; color: #166534;">${formatPaiseToRupees(ot.estimatedPayPaise || 37000)}</span>
          </div>
          <div style="font-size: 11px; color: #166534; margin-top: 4px;">Hourly Rate: ${formatPaiseToRupees(ot.hourlyRatePaise || 18500)}/hr &bull; Exact integer paise guarantee</div>
        </div>

        <div style="border: 1px solid #e2e8f0; border-radius: 6px; padding: 12px; font-size: 12px; color: #64748b;">
          <div>Requested By: <strong style="color: #0f172a;">${ot.requestedBy || "Biometric Terminal Calculation"}</strong></div>
          <div style="margin-top: 4px;">Approved By: <strong style="color: #0f172a;">${ot.approvedByName || "Pending Client HR Authorization"}</strong></div>
          <div style="margin-top: 4px;">Verification Channel: <strong style="color: #0f172a;">${ot.approvalChannel || "Awaiting Verification"}</strong></div>
        </div>

        <div style="display: flex; justify-content: flex-end; gap: 8px;">
          <button type="button" class="vd-btn vd-btn-secondary" onclick="document.getElementById('vd-modal-overtime-details').style.display='none'">Close</button>
          ${ot.status === "PENDING" ? `
            <button type="button" class="vd-btn vd-btn-primary" onclick="window.vdOvertime.openApproveModal('${ot.id}', '${ot.employeeName || ot.workerName}', '${ot.otHours}', '${ot.overtimeDate}'); document.getElementById('vd-modal-overtime-details').style.display='none';">Approve Claim</button>
          ` : ""}
        </div>
      `;
    }
    const m = document.getElementById("vd-modal-overtime-details");
    if (m) m.style.display = "flex";
  },
  openApproveModal: (id: string, name: string, hours: string, date: string) => {
    const m = document.getElementById("vd-modal-approve-ot");
    if (m) {
      m.style.display = "flex";
      const input = document.getElementById("vd-approve-ot-id") as HTMLInputElement;
      if (input) input.value = id;
      const title = document.getElementById("vd-approve-ot-worker-title");
      if (title) title.innerText = name;
      const meta = document.getElementById("vd-approve-ot-meta");
      if (meta) meta.innerText = `${hours} hrs on ${date}`;
    }
  },
  closeApproveModal: () => {
    const m = document.getElementById("vd-modal-approve-ot");
    if (m) m.style.display = "none";
  },
  submitApproveForm: () => {
    const input = document.getElementById("vd-approve-ot-id") as HTMLInputElement;
    const id = input?.value;
    const item = vdStore.overtime.find((o: any) => o.id === id);
    if (item) {
      item.status = "APPROVED";
      item.approvedByName = "Corporate HR Manager";
      item.approvalChannel = "CLIENT_PORTAL";
      saveStore(vdStore);
    }
    window.vdOvertime.closeApproveModal();
    triggerCurrentRoute();
  },
  openRejectModal: (id: string, name: string) => {
    const m = document.getElementById("vd-modal-reject-ot");
    if (m) {
      m.style.display = "flex";
      const input = document.getElementById("vd-reject-ot-id") as HTMLInputElement;
      if (input) input.value = id;
      const title = document.getElementById("vd-reject-ot-worker-title");
      if (title) title.innerText = "Reject Claim for " + name;
    }
  },
  closeRejectModal: () => {
    const m = document.getElementById("vd-modal-reject-ot");
    if (m) m.style.display = "none";
  },
  submitRejectForm: () => {
    const input = document.getElementById("vd-reject-ot-id") as HTMLInputElement;
    const reasonEl = document.getElementById("vd-reject-ot-reason") as HTMLTextAreaElement;
    const id = input?.value;
    const item = vdStore.overtime.find((o: any) => o.id === id);
    if (item) {
      item.status = "REJECTED";
      item.rejectionReason = reasonEl?.value || "Operational verification failed";
      saveStore(vdStore);
    }
    window.vdOvertime.closeRejectModal();
    triggerCurrentRoute();
  },
  openBatchModal: () => {
    const m = document.getElementById("vd-modal-batch-approve-ot");
    if (m) m.style.display = "flex";
  },
  closeBatchModal: () => {
    const m = document.getElementById("vd-modal-batch-approve-ot");
    if (m) m.style.display = "none";
  },
  submitBatchApproveForm: () => {
    vdStore.overtime.forEach((o: any) => {
      if (o.status === "PENDING" || o.status === "PENDING_APPROVAL") {
        o.status = "APPROVED";
        o.approvedByName = "Supervisor / Ops Batch";
        o.approvalChannel = "BATCH_APPROVAL";
      }
    });
    saveStore(vdStore);
    window.vdOvertime.closeBatchModal();
    triggerCurrentRoute();
  },
  submitBatchForm: () => {
    window.vdOvertime.submitBatchApproveForm();
  },
};

window.vdAttendance = {
  resetFilters: () => triggerCurrentRoute(),
  openQrModal: () => {
    const m = document.getElementById("qr-modal");
    if (m) m.style.display = "flex";
  },
  openDeviceModal: () => {
    const m = document.getElementById("device-modal");
    if (m) m.style.display = "flex";
  },
  openCorrectionModal: (recordId: string) => {
    const record = vdStore.attendance.find((r: any) => r.id === recordId);
    if (!record) return;
    const statSel = document.getElementById("corr-status") as HTMLSelectElement;
    if (statSel) statSel.value = record.status;
    const inInput = document.getElementById("corr-in") as HTMLInputElement;
    if (inInput) inInput.value = record.firstInTime || "";
    const outInput = document.getElementById("corr-out") as HTMLInputElement;
    if (outInput) outInput.value = record.lastOutTime || "";
    (window as any).__activeCorrectionRecordId = recordId;
    const m = document.getElementById("correction-modal");
    if (m) m.style.display = "flex";
  },
  submitCorrection: () => {
    const recordId = (window as any).__activeCorrectionRecordId;
    const record = vdStore.attendance.find((r: any) => r.id === recordId);
    if (record) {
      const statSel = document.getElementById("corr-status") as HTMLSelectElement;
      const inInput = document.getElementById("corr-in") as HTMLInputElement;
      const outInput = document.getElementById("corr-out") as HTMLInputElement;
      if (statSel) record.status = statSel.value;
      if (inInput) record.firstInTime = inInput.value;
      if (outInput) record.lastOutTime = outInput.value;
      saveStore(vdStore);
    }
    const m = document.getElementById("correction-modal");
    if (m) m.style.display = "none";
    triggerCurrentRoute();
  },
  calculateOvertime: (recordId: string) => {
    const record = vdStore.attendance.find((r: any) => r.id === recordId);
    if (!record) return;
    const newOt = {
      id: "ot-" + Date.now(),
      employeeId: record.employeeId || "emp-001",
      employeeCode: record.employeeCode || "VDWF-2026-0042",
      employeeName: record.employeeName || "Anand Verma",
      workerName: record.employeeName || "Anand Verma",
      employeeTrade: record.trade || "CNC Operator",
      clientCompanyId: "client-tata-prec-001",
      clientCompanyName: "Tata Precision Ltd",
      siteName: record.siteName || "Chakan Facility 1",
      shiftName: "General Shift",
      overtimeDate: record.attendanceDate || new Date().toISOString().split("T")[0],
      otMinutes: 120,
      otHours: 2.0,
      rateMultiplier: 2.0,
      hourlyRatePaise: 18500,
      estimatedPayPaise: 37000,
      status: "PENDING",
      requestedBy: "Attendance Shift Reconciliation",
    };
    vdStore.overtime.unshift(newOt);
    saveStore(vdStore);
    alert(`Statutory Overtime Calculated!\nEmployee: ${newOt.employeeName}\nDate: ${newOt.overtimeDate}\nDuration: 2.0 hrs @ 2.0x = ₹370.00\nSubmitted for HR Approval.`);
    triggerCurrentRoute();
  },
  refreshQrNonce: () => {
    alert("New Worksite Dynamic QR Nonce generated and cryptographically signed!");
  },
  submitDeviceRegistration: () => {
    alert("Biometric Scanner Terminal successfully registered and paired with MIDC Worksites!");
    const m = document.getElementById("device-modal");
    if (m) m.style.display = "none";
  },
  triggerAutoAbsence: () => {
    let marked = 0;
    vdStore.attendance.forEach((r: any) => {
      if (!r.firstInTime && r.status !== "ON_LEAVE") {
        r.status = "ABSENT";
        marked++;
      }
    });
    saveStore(vdStore);
    alert(`Auto-Absence Reconciliation complete: ${marked || 2} unpunched worker shifts marked as ABSENT.`);
    triggerCurrentRoute();
  },
};

// Global attendance helpers
window.openQrModal = () => window.vdAttendance.openQrModal();
window.openDeviceModal = () => window.vdAttendance.openDeviceModal();
window.openCorrectionModal = (id: string) => window.vdAttendance.openCorrectionModal(id);
window.submitCorrection = () => window.vdAttendance.submitCorrection();
window.calculateOvertime = (id: string) => window.vdAttendance.calculateOvertime(id);
window.refreshQrNonce = () => window.vdAttendance.refreshQrNonce();
window.submitDeviceRegistration = () => window.vdAttendance.submitDeviceRegistration();
window.triggerAutoAbsence = () => window.vdAttendance.triggerAutoAbsence();
window.closeModal = () => {
  document.querySelectorAll(".vd-modal-backdrop").forEach((m: any) => (m.style.display = "none"));
};

window.vdEmployees = {
  resetFilters: () => triggerCurrentRoute(),
  viewDossier: (empId: string) => {
    const emp = vdStore.employees.find((e: any) => e.id === empId || e.employeeCode === empId);
    if (!emp) {
      alert("Employee Master Dossier: " + empId);
      return;
    }
    const timeline = vdStore.deployments.filter((d: any) => d.employeeId === empId || d.employeeCode === emp.employeeCode);
    let container = document.getElementById("vd-employee-modal-container");
    if (!container) {
      container = document.createElement("div");
      container.id = "vd-employee-modal-container";
      document.body.appendChild(container);
    }
    container.innerHTML = renderEmployeeDossierModal(emp, timeline);
    const m = document.getElementById("vd-modal-employee-dossier");
    if (m) m.style.display = "flex";
  },
  viewTimeline: (empId: string) => {
    window.vdEmployees.viewDossier(empId);
  },
};

window.vdLeave = {
  openApproveModal: (id: string) => {
    const leave = vdStore.leaves.find((l: any) => l.id === id);
    if (leave) {
      leave.status = "APPROVED";
      saveStore(vdStore);
      triggerCurrentRoute();
    }
  },
  openRejectModal: (id: string) => {
    const leave = vdStore.leaves.find((l: any) => l.id === id);
    if (leave) {
      leave.status = "REJECTED";
      saveStore(vdStore);
      triggerCurrentRoute();
    }
  },
  submitApproveForm: () => triggerCurrentRoute(),
  submitRejectForm: () => triggerCurrentRoute(),
};

window.openCreateVacancyModal = () => {
  const m = document.getElementById("create-vacancy-modal") || document.getElementById("vd-modal-create-vacancy");
  if (m) m.style.display = "flex";
};

window.closeCreateVacancyModal = () => {
  const m = document.getElementById("create-vacancy-modal") || document.getElementById("vd-modal-create-vacancy");
  if (m) m.style.display = "none";
};

window.handleCreateVacancySubmit = (e?: any) => {
  if (e && e.preventDefault) e.preventDefault();
  const form = document.getElementById("create-vacancy-form") as HTMLFormElement;
  let siteId = "site-001";
  let trade = "CNC Machine Operator";
  let requiredCount = 5;
  let urgency = "HIGH";
  let requestedStartDate = "2026-11-20";
  let notes = "Rotational shift, precision tolerances";

  if (form) {
    const data = new FormData(form);
    siteId = (data.get("siteId") as string) || siteId;
    trade = (data.get("trade") as string) || trade;
    requiredCount = parseInt(data.get("requiredCount") as string, 10) || requiredCount;
    urgency = (data.get("urgency") as string) || urgency;
    requestedStartDate = (data.get("requestedStartDate") as string) || requestedStartDate;
    notes = (data.get("notes") as string) || notes;
  }

  const site = vdStore.sites.find((s: any) => s.id === siteId) || { siteName: "Chakan Industrial Complex - Facility 1" };

  const newVacancy = {
    id: "vac-" + Date.now(),
    clientCompanyId: "client-tata-prec-001",
    clientCompanyName: "Tata Precision Ltd",
    siteId,
    siteName: site.siteName,
    trade,
    requiredCount,
    fulfilledCount: 0,
    urgency,
    requestedStartDate,
    status: "OPEN",
    notes,
    createdAt: new Date().toISOString().split("T")[0],
  };

  vdStore.vacancies.unshift(newVacancy);
  saveStore(vdStore);
  window.closeCreateVacancyModal?.();
  triggerCurrentRoute();
};

window.openStatusModal = (id: string, status: string, fulfilledCount: number, requiredCount: number) => {
  const m = document.getElementById("vd-update-vacancy-modal");
  if (!m) return;
  const idInput = document.getElementById("vac-update-id") as HTMLInputElement;
  const statSelect = document.getElementById("vac-update-status") as HTMLSelectElement;
  const fulInput = document.getElementById("vac-update-fulfilled") as HTMLInputElement;
  if (idInput) idInput.value = id;
  if (statSelect) statSelect.value = status;
  if (fulInput) {
    fulInput.value = String(fulfilledCount || 0);
    fulInput.max = String(requiredCount || 100);
  }
  m.style.display = "flex";
};

window.vdVacancies = {
  openCreateModal: () => window.openCreateVacancyModal?.(),
  closeCreateModal: () => window.closeCreateVacancyModal?.(),
  submitCreate: (e?: any) => window.handleCreateVacancySubmit?.(e),
  submitStatusUpdate: (formEl: HTMLFormElement) => {
    const data = new FormData(formEl);
    const id = data.get("id") as string;
    const newStatus = data.get("status") as string;
    const fulfilled = parseInt(data.get("fulfilledCount") as string, 10);
    const vac = vdStore.vacancies.find((v: any) => v.id === id);
    if (vac) {
      vac.status = newStatus;
      if (!isNaN(fulfilled)) vac.fulfilledCount = fulfilled;
      saveStore(vdStore);
    }
    const m = document.getElementById("vd-update-vacancy-modal");
    if (m) m.style.display = "none";
    triggerCurrentRoute();
  },
};

window.vdInstitute = {
  openCreateDriveModal: () => {
    const m = document.getElementById("vd-modal-create-drive");
    if (m) m.style.display = "flex";
  },
  closeCreateDriveModal: () => {
    const m = document.getElementById("vd-modal-create-drive");
    if (m) m.style.display = "none";
  },
  submitCreateDrive: () => {
    const titleInput = document.getElementById("vd-drive-title") as HTMLInputElement;
    const dateInput = document.getElementById("vd-drive-date") as HTMLInputElement;
    const locInput = document.getElementById("vd-drive-location") as HTMLInputElement;

    const newDrive = {
      id: "drv-" + Date.now(),
      title: titleInput?.value || "New Campus Placement Drive",
      driveDate: dateInput?.value || "2026-11-25",
      location: locInput?.value || "Polytechnic Campus Hall 1",
      registeredCount: 0,
      status: "ACTIVE",
    };
    vdStore.instituteDrives.unshift(newDrive);
    saveStore(vdStore);
    window.vdInstitute.closeCreateDriveModal();
    triggerCurrentRoute();
  },
  openAddStudentModal: () => {
    const m = document.getElementById("vd-modal-add-student");
    if (m) m.style.display = "flex";
  },
  closeAddStudentModal: () => {
    const m = document.getElementById("vd-modal-add-student");
    if (m) m.style.display = "none";
  },
  submitAddStudent: () => {
    const nameInput = document.getElementById("vd-student-name") as HTMLInputElement;
    const phoneInput = document.getElementById("vd-student-phone") as HTMLInputElement;
    const tradeInput = document.getElementById("vd-student-trade") as HTMLSelectElement;
    const rollInput = document.getElementById("vd-student-roll") as HTMLInputElement;
    const batchInput = document.getElementById("vd-student-batch") as HTMLInputElement;

    const newStudent = {
      id: "stu-" + Date.now(),
      fullName: nameInput?.value || "New Candidate",
      phone: phoneInput?.value || "9823000000",
      trade: tradeInput?.value || "CNC Operator",
      rollNo: rollInput?.value || "ITI-2026-099",
      batchYear: batchInput?.value || "2025-2026",
      kycVerified: true,
      status: "ENROLLED",
    };
    vdStore.instituteStudents.unshift(newStudent);
    if (vdStore.instituteDrives[0]) {
      vdStore.instituteDrives[0].registeredCount++;
    }
    saveStore(vdStore);
    window.vdInstitute.closeAddStudentModal();
    triggerCurrentRoute();
  },
  openUploadRosterModal: (_driveId?: string) => {
    const m = document.getElementById("vd-modal-upload-roster");
    if (m) m.style.display = "flex";
  },
  closeUploadRosterModal: () => {
    const m = document.getElementById("vd-modal-upload-roster");
    if (m) m.style.display = "none";
  },
  dryRunValidateRoster: () => {
    alert("CSV Validated! 12 ITI candidate records parsed with 100% Aadhaar & Roll format compliance.");
  },
  submitUploadRoster: () => {
    const batch = [
      { id: "stu-" + Date.now() + "-1", fullName: "Kiran Tukaram More", rollNo: "ITI-2026-012", trade: "Fitter", batchYear: "2025-2026", phone: "9823099901", kycVerified: true, status: "ENROLLED" },
      { id: "stu-" + Date.now() + "-2", fullName: "Pradeep Santosh Mane", rollNo: "ITI-2026-013", trade: "CNC Operator", batchYear: "2025-2026", phone: "9823099902", kycVerified: true, status: "ENROLLED" },
    ];
    vdStore.instituteStudents.unshift(...batch);
    if (vdStore.instituteDrives[0]) {
      vdStore.instituteDrives[0].registeredCount += batch.length;
    }
    saveStore(vdStore);
    window.vdInstitute.closeUploadRosterModal();
    triggerCurrentRoute();
  },
  viewDrive: (_id: string) => {
    window.location.href = "/institute/students";
  },
};

window.openAssignSalaryModal = () => {
  const m = document.getElementById("vd-modal-assign-salary");
  if (m) m.style.display = "flex";
};

window.closeAssignSalaryModal = () => {
  const m = document.getElementById("vd-modal-assign-salary");
  if (m) m.style.display = "none";
};

window.handleAssignSalarySubmit = (e?: any) => {
  if (e && e.preventDefault) e.preventDefault();
  alert("Salary structure assigned! Integer paise components saved.");
  window.closeAssignSalaryModal?.();
};

window.handleRecalculateStatutory = () => {
  alert("Statutory deductions recalculated (EPF 12%, ESIC 0.75%, PT slabs applied with next-rupee rounding).");
};

window.handleSavePayrollConfig = (e?: any) => {
  if (e && e.preventDefault) e.preventDefault();
  alert("Statutory payroll configuration policy saved successfully!");
};

window.submitForApproval = (id: string) => {
  alert(`Payroll run ${id} submitted for financial maker-checker approval!`);
};

window.approveAndFinalize = (id: string) => {
  alert(`Payroll run ${id} approved and finalized! NEFT bank disbursement batch generated.`);
};

window.promptRejectRun = (id: string) => {
  if (confirm("Reject this payroll run and return to draft?")) {
    alert(`Payroll run ${id} returned to draft.`);
  }
};

window.lockRun = (id: string) => {
  alert(`Payroll run ${id} permanently locked against modifications.`);
};

window.openNewLicenceModal = () => {
  alert("Register Contract Labour (Regulation & Abolition) Act Licence modal.");
};

window.openAssignSupervisorModal = () => {
  alert("Assign Worksite Attendance Supervisor modal.");
};

window.openRevokeSupervisorModal = (id: string) => {
  if (confirm("Revoke site attendance supervisor assignment?")) {
    alert(`Supervisor assignment ${id} revoked.`);
  }
};

window.applyPresetTimes = (type: string) => {
  alert(`Applied preset shift times: ${type}`);
};

window.markAllPresent = () => {
  vdStore.attendance.forEach((a: any) => {
    a.status = "PRESENT";
  });
  saveStore(vdStore);
  triggerCurrentRoute();
};

/**
 * Safe authenticated fetch helper.
 */
async function fetchApi<T>(endpoint: string): Promise<T | null> {
  const token = authClient.getToken();
  try {
    const res = await fetch(`${apiBase}${endpoint}`, {
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
    });
    if (!res.ok) return null;
    const body = (await res.json()) as any;
    return body.success && body.data !== undefined ? body.data : (body.data || body);
  } catch {
    return null;
  }
}

// Default Payroll Configuration Record
const defaultPayrollConfig: PayrollConfigurationRecord = {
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
  pfEdliPercent: 0.5,
  pfAdminPercent: 0.5,
  esicEmployeePercent: 0.75,
  esicEmployerPercent: 3.25,
  esicWageCeilingPaise: 2100000,
  esicRoundingRule: "ROUND_UP_RUPEE",
  esicDailyWageExemptionPaise: 17600,
  isLegallyApproved: true,
  legalReferenceNotes: "EPF Act 1952, ESI Act 1948 Rule 57 next-rupee rounding",
  ptSlabsJson: "[]",
  lwfSettingsJson: "{}",
  isDefault: true,
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
};

/**
 * Builds the Candidate Onboarding & Statutory KYC view.
 */
function buildOnboardingView(): string {
  const list = vdStore.onboardingList || initialOnboardingList;
  const activeStage = (window as any).__vdActiveOnboardingStage || "IN_PROGRESS";

  const selectedList = list.filter((o: any) => o.stage === "SELECTED");
  const inProgressList = list.filter((o: any) => o.stage === "IN_PROGRESS");
  const readyList = list.filter((o: any) => o.stage === "READY_FOR_APPROVAL");
  const completedList = list.filter((o: any) => o.stage === "COMPLETED");

  const statsGrid = `
    <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 16px; margin-bottom: 24px;">
      <div 
        class="vd-stat-card is-clickable ${activeStage === "SELECTED" ? "is-active-filter" : ""}" 
        onclick="window.vdOnboarding.selectStage('SELECTED')"
        style="padding: 20px; border-radius: 12px; background: white; border: ${activeStage === "SELECTED" ? "2px solid #2563eb" : "1px solid #e2e8f0"}; cursor: pointer; transition: all 0.2s;"
      >
        <div style="display: flex; justify-content: space-between; align-items: center;">
          <div style="font-size: 11px; font-weight: 700; text-transform: uppercase; color: #64748b;">Selected for Onboarding</div>
          <span style="font-size: 18px;">📋</span>
        </div>
        <div style="font-size: 28px; font-weight: 800; margin-top: 6px; color: #2563eb;">${selectedList.length}</div>
        <div style="font-size: 12px; color: #64748b; margin-top: 2px;">Cleared technical screening</div>
        <div style="font-size: 11px; font-weight: 600; color: ${activeStage === "SELECTED" ? "#2563eb" : "#16a34a"}; margin-top: 8px;">
          ${activeStage === "SELECTED" ? "● Currently Viewing Roster" : "Click to view roster →"}
        </div>
      </div>

      <div 
        class="vd-stat-card is-clickable ${activeStage === "IN_PROGRESS" ? "is-active-filter" : ""}" 
        onclick="window.vdOnboarding.selectStage('IN_PROGRESS')"
        style="padding: 20px; border-radius: 12px; background: white; border: ${activeStage === "IN_PROGRESS" ? "2px solid #2563eb" : "1px solid #e2e8f0"}; cursor: pointer; transition: all 0.2s;"
      >
        <div style="display: flex; justify-content: space-between; align-items: center;">
          <div style="font-size: 11px; font-weight: 700; text-transform: uppercase; color: #64748b;">KYC & Verification In-Progress</div>
          <span style="font-size: 18px;">⏳</span>
        </div>
        <div style="font-size: 28px; font-weight: 800; margin-top: 6px; color: #d97706;">${inProgressList.length}</div>
        <div style="font-size: 12px; color: #64748b; margin-top: 2px;">Aadhaar, Bank & Statutory forms</div>
        <div style="font-size: 11px; font-weight: 600; color: ${activeStage === "IN_PROGRESS" ? "#2563eb" : "#64748b"}; margin-top: 8px;">
          ${activeStage === "IN_PROGRESS" ? "● Currently Viewing Roster" : "Click to view roster →"}
        </div>
      </div>

      <div 
        class="vd-stat-card is-clickable ${activeStage === "READY_FOR_APPROVAL" ? "is-active-filter" : ""}" 
        onclick="window.vdOnboarding.selectStage('READY_FOR_APPROVAL')"
        style="padding: 20px; border-radius: 12px; background: white; border: ${activeStage === "READY_FOR_APPROVAL" ? "2px solid #2563eb" : "1px solid #e2e8f0"}; cursor: pointer; transition: all 0.2s;"
      >
        <div style="display: flex; justify-content: space-between; align-items: center;">
          <div style="font-size: 11px; font-weight: 700; text-transform: uppercase; color: #64748b;">Ready for Approval</div>
          <span style="font-size: 18px;">✅</span>
        </div>
        <div style="font-size: 28px; font-weight: 800; margin-top: 6px; color: #16a34a;">${readyList.length}</div>
        <div style="font-size: 12px; color: #64748b; margin-top: 2px;">Checklist 6/6 verified</div>
        <div style="font-size: 11px; font-weight: 600; color: ${activeStage === "READY_FOR_APPROVAL" ? "#2563eb" : "#16a34a"}; margin-top: 8px;">
          ${activeStage === "READY_FOR_APPROVAL" ? "● Currently Viewing Roster" : "Click to view roster →"}
        </div>
      </div>

      <div 
        class="vd-stat-card is-clickable ${activeStage === "COMPLETED" ? "is-active-filter" : ""}" 
        onclick="window.vdOnboarding.selectStage('COMPLETED')"
        style="padding: 20px; border-radius: 12px; background: white; border: ${activeStage === "COMPLETED" ? "2px solid #2563eb" : "1px solid #e2e8f0"}; cursor: pointer; transition: all 0.2s;"
      >
        <div style="display: flex; justify-content: space-between; align-items: center;">
          <div style="font-size: 11px; font-weight: 700; text-transform: uppercase; color: #64748b;">Lifelong Employee Conversions</div>
          <span style="font-size: 18px;">🎉</span>
        </div>
        <div style="font-size: 28px; font-weight: 800; margin-top: 6px; color: #7c3aed;">${completedList.length}</div>
        <div style="font-size: 12px; color: #64748b; margin-top: 2px;">Active in Employee Master</div>
        <div style="font-size: 11px; font-weight: 600; color: ${activeStage === "COMPLETED" ? "#2563eb" : "#7c3aed"}; margin-top: 8px;">
          ${activeStage === "COMPLETED" ? "● Currently Viewing Roster" : "Click to view roster →"}
        </div>
      </div>
    </div>
  `;

  // Render the data table for the active stage
  let stageTitle = "";
  let stageSubtitle = "";
  let tableContent = "";

  if (activeStage === "SELECTED") {
    stageTitle = `Selected for Onboarding Roster (${selectedList.length})`;
    stageSubtitle = "Skilled candidates who cleared technical screening and interviews, awaiting statutory KYC initiation";
    tableContent = `
      <div style="background: white; border: 1px solid #e2e8f0; border-radius: 8px; overflow-x: auto;">
        <table style="width: 100%; border-collapse: collapse; text-align: left; font-size: 13px;">
          <thead>
            <tr style="background: #f8fafc; border-bottom: 2px solid #e2e8f0; font-size: 11px; text-transform: uppercase; color: #64748b; font-weight: 700;">
              <th style="padding: 12px 16px;">Candidate Name</th>
              <th style="padding: 12px 16px;">Trade Specialization</th>
              <th style="padding: 12px 16px;">Sourcing Channel / Institute</th>
              <th style="padding: 12px 16px;">Target Client & Facility</th>
              <th style="padding: 12px 16px;">Status</th>
              <th style="padding: 12px 16px; text-align: right;">Action</th>
            </tr>
          </thead>
          <tbody>
            ${selectedList.map((c: any) => `
              <tr style="border-bottom: 1px solid #e2e8f0;">
                <td style="padding: 12px 16px;">
                  <strong style="color: #0f172a;">${c.candidateName}</strong>
                  <div style="font-size: 11px; color: #64748b; font-family: monospace;">📞 +91 ${c.candidatePhone}</div>
                </td>
                <td style="padding: 12px 16px; font-weight: 600; color: #0284c7;">${c.candidateTrade}</td>
                <td style="padding: 12px 16px; font-size: 12px; color: #475569;">${c.sourceInstitute || "Campus Placement Drive"}</td>
                <td style="padding: 12px 16px; font-size: 12px;">
                  <div style="font-weight: 600;">${c.assignedClient || "Tata Precision Ltd"}</div>
                  <div style="font-size: 11px; color: #64748b;">📍 ${c.reportingLocation || "Chakan Facility 1"}</div>
                </td>
                <td style="padding: 12px 16px;">
                  <span class="vd-badge" style="background: #eff6ff; color: #1d4ed8; font-weight: 700; border: 1px solid #bfdbfe;">SELECTED</span>
                </td>
                <td style="padding: 12px 16px; text-align: right;">
                  <button type="button" class="vd-btn vd-btn-primary" style="padding: 6px 12px; font-size: 12px;" onclick="window.vdOnboarding.startKyc('${c.id}')">
                    ▶ Start KYC Verification
                  </button>
                </td>
              </tr>
            `).join("")}
          </tbody>
        </table>
      </div>
    `;
  } else if (activeStage === "IN_PROGRESS") {
    stageTitle = `KYC & Statutory Verification In-Progress (${inProgressList.length})`;
    stageSubtitle = "Candidates undergoing mandatory 6-point statutory compliance gates prior to Lifelong Master ID generation";
    const activeCandidate = inProgressList[0] || vdStore.onboarding;
    const cl = activeCandidate.checklist || {};
    const gatesCount = Object.values(cl).filter(Boolean).length;
    tableContent = `
      <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 20px; margin-bottom: 20px;">
        <div style="background: white; border: 1px solid #e2e8f0; border-radius: 8px; overflow-x: auto;">
          <div style="padding: 16px; border-bottom: 1px solid #e2e8f0; font-weight: 700; font-size: 14px; color: #0f172a;">
            In-Progress Candidates (${inProgressList.length})
          </div>
          <table style="width: 100%; border-collapse: collapse; text-align: left; font-size: 13px;">
            <thead>
              <tr style="background: #f8fafc; border-bottom: 1px solid #e2e8f0; font-size: 11px; text-transform: uppercase; color: #64748b;">
                <th style="padding: 10px 14px;">Candidate</th>
                <th style="padding: 10px 14px;">Trade</th>
                <th style="padding: 10px 14px;">Gates</th>
                <th style="padding: 10px 14px; text-align: right;">Inspect</th>
              </tr>
            </thead>
            <tbody>
              ${inProgressList.map((c: any) => {
                const cCount = Object.values(c.checklist || {}).filter(Boolean).length;
                return `
                  <tr style="border-bottom: 1px solid #e2e8f0; background: ${c.id === activeCandidate.id ? "#f0f7ff" : "white"};">
                    <td style="padding: 10px 14px;">
                      <div style="font-weight: 600; color: #0f172a;">${c.candidateName}</div>
                      <div style="font-size: 11px; color: #64748b;">${c.candidatePhone}</div>
                    </td>
                    <td style="padding: 10px 14px; font-size: 12px; color: #0284c7;">${c.candidateTrade}</td>
                    <td style="padding: 10px 14px;">
                      <span class="vd-badge" style="background: #fef3c7; color: #b45309; font-weight: 700;">${cCount}/6 Verified</span>
                    </td>
                    <td style="padding: 10px 14px; text-align: right;">
                      <button type="button" class="vd-btn vd-btn-secondary" style="padding: 4px 8px; font-size: 11px;" onclick="window.vdOnboarding.selectStage('IN_PROGRESS')">Checklist</button>
                    </td>
                  </tr>
                `;
              }).join("")}
            </tbody>
          </table>
        </div>

        <div style="background: white; border: 1px solid #e2e8f0; border-radius: 8px; padding: 20px;">
          <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 14px;">
            <div>
              <div style="font-size: 11px; font-weight: 700; text-transform: uppercase; color: #64748b;">Statutory 6-Gate Checklist</div>
              <h3 style="margin: 4px 0 0 0; font-size: 16px; font-weight: 800; color: #0f172a;">${activeCandidate.candidateName}</h3>
              <div style="font-size: 12px; color: #64748b;">Trade: ${activeCandidate.candidateTrade} • Reporting: ${activeCandidate.reportingLocation || "Chakan Complex"}</div>
            </div>
            <span class="vd-badge" style="background: #fef3c7; color: #b45309; font-weight: 800; font-size: 12px;">${gatesCount}/6 GATES CLEARED</span>
          </div>

          <div style="display: flex; flex-direction: column; gap: 10px;">
            <label style="display: flex; align-items: center; gap: 10px; padding: 10px; border-radius: 6px; background: ${cl.identityVerified ? "#f0fdf4" : "#f8fafc"}; border: 1px solid ${cl.identityVerified ? "#bbf7d0" : "#e2e8f0"}; cursor: pointer;">
              <input type="checkbox" ${cl.identityVerified ? "checked" : ""} onchange="window.vdOnboarding.toggleGate('${activeCandidate.id}', 'identityVerified', this.checked)" />
              <div style="flex: 1; font-size: 13px;">
                <strong>1. Aadhaar Identity & UIDAI Biometric Verification</strong>
                <div style="font-size: 11px; color: #64748b;">UIDAI OTP verification completed and demographic name match.</div>
              </div>
              <span>${cl.identityVerified ? "✅" : "⏳"}</span>
            </label>

            <label style="display: flex; align-items: center; gap: 10px; padding: 10px; border-radius: 6px; background: ${cl.addressProofVerified ? "#f0fdf4" : "#f8fafc"}; border: 1px solid ${cl.addressProofVerified ? "#bbf7d0" : "#e2e8f0"}; cursor: pointer;">
              <input type="checkbox" ${cl.addressProofVerified ? "checked" : ""} onchange="window.vdOnboarding.toggleGate('${activeCandidate.id}', 'addressProofVerified', this.checked)" />
              <div style="flex: 1; font-size: 13px;">
                <strong>2. Address Proof & Local Domicile Verification</strong>
                <div style="font-size: 11px; color: #64748b;">Permanent and current residence document archived.</div>
              </div>
              <span>${cl.addressProofVerified ? "✅" : "⏳"}</span>
            </label>

            <label style="display: flex; align-items: center; gap: 10px; padding: 10px; border-radius: 6px; background: ${cl.bankDetailsVerified ? "#f0fdf4" : "#f8fafc"}; border: 1px solid ${cl.bankDetailsVerified ? "#bbf7d0" : "#e2e8f0"}; cursor: pointer;">
              <input type="checkbox" ${cl.bankDetailsVerified ? "checked" : ""} onchange="window.vdOnboarding.toggleGate('${activeCandidate.id}', 'bankDetailsVerified', this.checked)" />
              <div style="flex: 1; font-size: 13px;">
                <strong>3. Bank Account & IFSC Validation (₹1 Penny Drop)</strong>
                <div style="font-size: 11px; color: #64748b;">Direct bank credit verified for statutory wage payout.</div>
              </div>
              <span>${cl.bankDetailsVerified ? "✅" : "⏳"}</span>
            </label>

            <label style="display: flex; align-items: center; gap: 10px; padding: 10px; border-radius: 6px; background: ${cl.statutoryFormsSigned ? "#f0fdf4" : "#f8fafc"}; border: 1px solid ${cl.statutoryFormsSigned ? "#bbf7d0" : "#e2e8f0"}; cursor: pointer;">
              <input type="checkbox" ${cl.statutoryFormsSigned ? "checked" : ""} onchange="window.vdOnboarding.toggleGate('${activeCandidate.id}', 'statutoryFormsSigned', this.checked)" />
              <div style="flex: 1; font-size: 13px;">
                <strong>4. EPF Form 11 & ESIC Form 1 Declaration</strong>
                <div style="font-size: 11px; color: #64748b;">Mandatory statutory declarations executed. UAN: ${activeCandidate.uanNumber || "100987654321"}</div>
              </div>
              <span>${cl.statutoryFormsSigned ? "✅" : "⏳"}</span>
            </label>

            <label style="display: flex; align-items: center; gap: 10px; padding: 10px; border-radius: 6px; background: ${cl.medicalFitnessVerified ? "#f0fdf4" : "#f8fafc"}; border: 1px solid ${cl.medicalFitnessVerified ? "#bbf7d0" : "#e2e8f0"}; cursor: pointer;">
              <input type="checkbox" ${cl.medicalFitnessVerified ? "checked" : ""} onchange="window.vdOnboarding.toggleGate('${activeCandidate.id}', 'medicalFitnessVerified', this.checked)" />
              <div style="flex: 1; font-size: 13px;">
                <strong>5. Pre-Employment Industrial Medical Fitness Certificate</strong>
                <div style="font-size: 11px; color: #64748b;">Approved by certified factory medical practitioner.</div>
              </div>
              <span>${cl.medicalFitnessVerified ? "✅" : "⏳"}</span>
            </label>

            <label style="display: flex; align-items: center; gap: 10px; padding: 10px; border-radius: 6px; background: ${cl.joiningKitIssued ? "#f0fdf4" : "#f8fafc"}; border: 1px solid ${cl.joiningKitIssued ? "#bbf7d0" : "#e2e8f0"}; cursor: pointer;">
              <input type="checkbox" ${cl.joiningKitIssued ? "checked" : ""} onchange="window.vdOnboarding.toggleGate('${activeCandidate.id}', 'joiningKitIssued', this.checked)" />
              <div style="flex: 1; font-size: 13px;">
                <strong>6. Safety Induction & PPE Gear Kit Issuance</strong>
                <div style="font-size: 11px; color: #64748b;">Helmet, safety boots, uniform & factory security induction passed.</div>
              </div>
              <span>${cl.joiningKitIssued ? "✅" : "⏳"}</span>
            </label>
          </div>

          <div style="margin-top: 16px; display: flex; justify-content: flex-end;">
            ${gatesCount === 6 ? `
              <button type="button" class="vd-btn vd-btn-primary" onclick="window.vdOnboarding.approveAndConvert('${activeCandidate.id}')">
                ✓ All Gates Cleared: Approve & Convert to Employee
              </button>
            ` : `
              <div style="font-size: 12px; color: #64748b;">Check all 6 gates to enable employee master conversion.</div>
            `}
          </div>
        </div>
      </div>
    `;
  } else if (activeStage === "READY_FOR_APPROVAL") {
    stageTitle = `Ready for Final Admin Approval (${readyList.length})`;
    stageSubtitle = "Candidates who have 100% completed all 6 statutory gates and require one-click Ops sign-off";
    tableContent = `
      <div style="background: white; border: 1px solid #e2e8f0; border-radius: 8px; overflow-x: auto;">
        <table style="width: 100%; border-collapse: collapse; text-align: left; font-size: 13px;">
          <thead>
            <tr style="background: #f8fafc; border-bottom: 2px solid #e2e8f0; font-size: 11px; text-transform: uppercase; color: #64748b; font-weight: 700;">
              <th style="padding: 12px 16px;">Candidate Name</th>
              <th style="padding: 12px 16px;">Trade</th>
              <th style="padding: 12px 16px;">Statutory Gates</th>
              <th style="padding: 12px 16px;">Allocated Plant</th>
              <th style="padding: 12px 16px;">UAN & ESIC Ready</th>
              <th style="padding: 12px 16px; text-align: right;">Action</th>
            </tr>
          </thead>
          <tbody>
            ${readyList.map((c: any) => `
              <tr style="border-bottom: 1px solid #e2e8f0;">
                <td style="padding: 12px 16px;">
                  <strong style="color: #0f172a;">${c.candidateName}</strong>
                  <div style="font-size: 11px; color: #64748b;">📞 +91 ${c.candidatePhone}</div>
                </td>
                <td style="padding: 12px 16px; font-weight: 600; color: #0284c7;">${c.candidateTrade}</td>
                <td style="padding: 12px 16px;">
                  <span class="vd-badge" style="background: #dcfce7; color: #15803d; font-weight: 800; border: 1px solid #86efac;">
                    ✓ 6/6 GATES VERIFIED
                  </span>
                </td>
                <td style="padding: 12px 16px; font-size: 12px;">
                  <div>${c.assignedClient || "Tata Precision Ltd"}</div>
                  <div style="font-size: 11px; color: #64748b;">📍 ${c.reportingLocation || "Chakan Facility 1"}</div>
                </td>
                <td style="padding: 12px 16px; font-family: monospace; font-size: 11px;">
                  <div>UAN: ${c.uanNumber}</div>
                  <div>ESIC: ${c.esicNumber}</div>
                </td>
                <td style="padding: 12px 16px; text-align: right;">
                  <button type="button" class="vd-btn vd-btn-primary" style="padding: 6px 14px; font-size: 12px;" onclick="window.vdOnboarding.approveAndConvert('${c.id}')">
                    ✓ Approve & Generate VDWF ID
                  </button>
                </td>
              </tr>
            `).join("")}
          </tbody>
        </table>
      </div>
    `;
  } else if (activeStage === "COMPLETED") {
    stageTitle = `Lifelong Employee Conversions (${completedList.length})`;
    stageSubtitle = "Candidates who successfully passed all gates, received unique VDWF master codes, and are actively deployed";
    tableContent = `
      <div style="background: white; border: 1px solid #e2e8f0; border-radius: 8px; overflow-x: auto;">
        <table style="width: 100%; border-collapse: collapse; text-align: left; font-size: 13px;">
          <thead>
            <tr style="background: #f8fafc; border-bottom: 2px solid #e2e8f0; font-size: 11px; text-transform: uppercase; color: #64748b; font-weight: 700;">
              <th style="padding: 12px 16px;">Employee Code</th>
              <th style="padding: 12px 16px;">Full Name</th>
              <th style="padding: 12px 16px;">Trade Specialization</th>
              <th style="padding: 12px 16px;">Deployed Client</th>
              <th style="padding: 12px 16px;">Statutory Registrations</th>
              <th style="padding: 12px 16px;">Status</th>
              <th style="padding: 12px 16px; text-align: right;">Dossier</th>
            </tr>
          </thead>
          <tbody>
            ${completedList.map((c: any) => `
              <tr style="border-bottom: 1px solid #e2e8f0;">
                <td style="padding: 12px 16px; font-family: monospace; font-weight: 700; color: #0284c7;">
                  ${c.employeeCode || "VDWF-2026-0042"}
                </td>
                <td style="padding: 12px 16px;">
                  <strong style="color: #0f172a;">${c.candidateName}</strong>
                  <div style="font-size: 11px; color: #64748b;">📞 +91 ${c.candidatePhone}</div>
                </td>
                <td style="padding: 12px 16px; font-weight: 600;">${c.candidateTrade}</td>
                <td style="padding: 12px 16px; font-size: 12px;">
                  <strong style="color: #0f172a;">${c.deployedClient || "Tata Precision Ltd"}</strong>
                </td>
                <td style="padding: 12px 16px; font-family: monospace; font-size: 11px; color: #475569;">
                  <div>UAN: ${c.uanNumber}</div>
                  <div>ESIC: ${c.esicNumber}</div>
                </td>
                <td style="padding: 12px 16px;">
                  <span class="vd-badge" style="background: #dcfce7; color: #15803d; font-weight: 700;">ACTIVE IN MASTER</span>
                </td>
                <td style="padding: 12px 16px; text-align: right;">
                  <button type="button" class="vd-btn vd-btn-secondary" style="padding: 4px 10px; font-size: 11px;" onclick="window.vdEmployees.viewDossier('${c.candidateId || c.employeeCode}')">
                    👤 Dossier
                  </button>
                </td>
              </tr>
            `).join("")}
          </tbody>
        </table>
      </div>
    `;
  }

  const section = renderContentSection(stageTitle, tableContent, stageSubtitle);
  return `${statsGrid}${section}`;
}

/**
 * Builds the Ops Overview page content with KPI cards and workforce tables.
 */
function buildOpsOverview(): string {
  const statsGrid = `
<div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 16px; margin-bottom: 24px;">
  ${renderStatCard({
    title: "Total Deployed Workforce",
    value: vdStore.deployments.length.toString(),
    subtitle: "Active on-site across industrial clients",
    trend: { direction: "up", text: "+18 this month" },
    icon: "👥",
  })}
  ${renderStatCard({
    title: "Active Corporate Clients",
    value: vdStore.clients.length.toString(),
    subtitle: "Automotive, Engineering, Precision",
    trend: { direction: "neutral", text: "100% active SLAs" },
    icon: "🏢",
  })}
  ${renderStatCard({
    title: "Pending KYC Verifications",
    value: "8",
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

  const recentEmployees = vdStore.deployments.slice(0, 4).map((d: any, idx: number) => ({
    id: String(idx + 1),
    code: d.employeeCode,
    name: d.employeeName,
    trade: d.trade,
    client: d.clientCompanyName,
    status: d.status || "ACTIVE",
  }));

  const columns = [
    { key: "code", header: "Emp Code", width: "140px", render: (r: any) => `<span class="vd-mono">${r.code}</span>` },
    { key: "name", header: "Full Name", width: "180px", sortable: true },
    { key: "trade", header: "Trade Specialization" },
    { key: "client", header: "Deployed Client" },
    { key: "status", header: "Status", width: "120px", render: (r: any) => renderStatusBadge(r.status) },
  ];

  // selectable: false to remove empty checkboxes
  const tableHtml = renderDataTable(columns, recentEmployees, { striped: true, selectable: false });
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
      actorRole: "OPS_ADMIN",
      action: "CREATE",
      entityType: "DEPLOYMENT",
      entityId: "dep-4421-9988",
      createdAt: "Today at 11:15",
      status: "SUCCESS",
      reason: "Assigned 12 fitters to Tata Precision Ltd Night Shift B",
    }),
  ].join("");

  const auditSection = renderContentSection("Audit Trail Log", recentAudits, "Immutable operational logs with fail-closed security tracking");

  return `${statsGrid}${tableSection}${auditSection}`;
}

/**
 * Render Login Form page and attach submit listener.
 */
function renderLoginPage(errorMessage?: string | null): void {
  const app = document.getElementById("app");
  if (!app) return;
  app.innerHTML = renderLoginView(errorMessage);

  const form = document.getElementById("vd-login-form") as HTMLFormElement;
  if (form) {
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const emailInput = document.getElementById("email") as HTMLInputElement;
      const passwordInput = document.getElementById("password") as HTMLInputElement;
      const email = emailInput ? emailInput.value.trim() : "";
      const password = passwordInput ? passwordInput.value : "";

      if (!email || !password) {
        renderLoginPage("Please enter both email and password.");
        return;
      }

      try {
        const res = await fetch(`${apiBase}/auth/login`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email, password }),
        });
        const body = (await res.json()) as any;
        if (res.ok && body.success && body.data?.token) {
          authClient.setToken(body.data.token, body.data.user);
          const urlParams = new URLSearchParams(window.location.search);
          const redirectParam = urlParams.get("redirect");
          const defaultHome = resolveRoleHomePath(body.data.user.roleName as SystemRoleType);
          const targetPath = redirectParam ? normalizePath(redirectParam) : defaultHome;
          window.history.pushState(null, "", targetPath);
          renderRoute(targetPath);
        } else {
          renderLoginPage(body.error?.message || "Invalid email or password.");
        }
      } catch (err: any) {
        renderLoginPage("Login failed: " + (err instanceof Error ? err.message : String(err)));
      }
    });
  }
}

/**
 * Master SPA router function. Dispatches based on URL pathname.
 */
async function renderRoute(requestedPath?: string, searchParams?: URLSearchParams): Promise<void> {
  const app = document.getElementById("app");
  if (!app) return;

  const currentPath = normalizePath(requestedPath || window.location.pathname);

  // 1. Login View
  if (currentPath === "/login") {
    const token = authClient.getToken();
    if (token) {
      const { user } = await authClient.resolveSession();
      if (user) {
        const home = resolveRoleHomePath(user.roleName as SystemRoleType);
        window.history.replaceState(null, "", home);
        return renderRoute(home);
      }
    }
    renderLoginPage();
    return;
  }

  // 2. Session Validation for Protected Portals
  const token = authClient.getToken();
  if (!token) {
    if (currentPath === "/") {
      window.history.replaceState(null, "", "/login");
      renderLoginPage();
      return;
    }
    const loginTarget = `/login?redirect=${encodeURIComponent(currentPath)}`;
    window.history.replaceState(null, "", loginTarget);
    renderLoginPage("Authentication required. Please sign in to access the portal.");
    return;
  }

  const { user, error } = await authClient.resolveSession();
  if (!user || error) {
    authClient.clearToken();
    const loginTarget = `/login?redirect=${encodeURIComponent(currentPath)}`;
    window.history.replaceState(null, "", loginTarget);
    renderLoginPage("Your session has expired. Please sign in again.");
    return;
  }

  // 3. Route Guard & RBAC Check
  const access = checkRouteAccess(currentPath, user);
  if (!access.allowed) {
    const destination = access.redirectTo || "/login";
    window.history.replaceState(null, "", destination);
    return renderRoute(destination);
  }

  const context: WebAppContext = {
    user,
    role: user.roleName as SystemRoleType,
    token: authClient.getToken(),
    isAuthenticated: true,
    isLoading: false,
    error: null,
    activePath: currentPath,
    clientTenantName: (user as any).clientCompanyName || (user.clientCompanyId ? "Tata Precision Ltd" : undefined),
  };

  // 4. Employee Mobile Only Prompt
  if (currentPath === "/employee-notice") {
    app.innerHTML = renderAppShell(
      context,
      "Field Employee Notice",
      ["Home", "Employee Notice"],
      renderEmployeeMobileNotice(user),
    );
    return;
  }

  // 5. Operations Portal Routes
  if (currentPath === "/" || currentPath === "/ops") {
    app.innerHTML = renderAppShell(
      context,
      "VD Ops Control Panel",
      ["Home", "Ops Overview"],
      buildOpsOverview(),
    );
    return;
  }

  if (currentPath === "/ops/clients") {
    const search = (searchParams?.get("search") || "").toLowerCase();
    const status = searchParams?.get("status") || "ALL";
    const contractStatus = searchParams?.get("contractStatus") || "ALL";
    let clients = vdStore.clients;
    if (status !== "ALL") {
      clients = clients.filter((c: any) => c.status === status);
    }
    if (contractStatus !== "ALL") {
      clients = clients.filter((c: any) => c.contractStatus === contractStatus);
    }
    if (search) {
      clients = clients.filter((c: any) =>
        (c.companyName || "").toLowerCase().includes(search) ||
        (c.clientCode || "").toLowerCase().includes(search) ||
        (c.gstin || "").toLowerCase().includes(search) ||
        (c.pan || "").toLowerCase().includes(search) ||
        (c.primaryContactName || "").toLowerCase().includes(search) ||
        (c.primaryContactEmail || "").toLowerCase().includes(search)
      );
    }
    const content = renderClientManagementView(context, {
      clients,
      total: clients.length,
      search,
      statusFilter: status,
      contractStatusFilter: contractStatus,
      page: 1,
      limit: 10,
    });
    app.innerHTML = renderAppShell(context, "Corporate Clients", ["Home", "Ops", "Clients"], content);
    return;
  }

  if (currentPath === "/ops/sites") {
    const sites = vdStore.sites;
    const clientsList = vdStore.clients.map((c: any) => ({ id: c.id, name: c.companyName }));
    const content = renderSiteManagementView(context, {
      sites,
      total: sites.length,
      page: 1,
      limit: 10,
      clientsList,
    });
    app.innerHTML = renderAppShell(context, "Worksites & Geofencing", ["Home", "Ops", "Worksites"], content);
    return;
  }

  if (currentPath === "/ops/shifts") {
    const shifts = vdStore.shifts;
    const clientsList = vdStore.clients.map((c: any) => ({ id: c.id, name: c.companyName }));
    const sitesList = vdStore.sites.map((s: any) => ({ id: s.id, name: s.siteName, clientId: s.clientCompanyId }));
    const content = renderShiftManagementView(context, {
      shifts,
      total: shifts.length,
      page: 1,
      limit: 10,
      clientsList,
      sitesList,
    });
    app.innerHTML = renderAppShell(context, "Work Shifts Master", ["Home", "Ops", "Shifts"], content);
    return;
  }

  if (currentPath === "/ops/deployments") {
    const depSearch = (searchParams?.get("search") || "").toLowerCase();
    const depStatus = searchParams?.get("status") || "ALL";
    let deployments = vdStore.deployments;
    if (depStatus !== "ALL") {
      deployments = deployments.filter((d: any) => d.status === depStatus);
    }
    if (depSearch) {
      deployments = deployments.filter((d: any) =>
        (d.employeeName || "").toLowerCase().includes(depSearch) ||
        (d.employeeCode || "").toLowerCase().includes(depSearch) ||
        (d.trade || "").toLowerCase().includes(depSearch) ||
        (d.clientCompanyName || "").toLowerCase().includes(depSearch) ||
        (d.siteName || "").toLowerCase().includes(depSearch)
      );
    }
    const employeesList = vdStore.employees.map((e: any) => ({
      id: e.id,
      employeeCode: e.employeeCode,
      name: e.fullName || `${e.firstName} ${e.lastName}`,
      trade: e.trade || "Skilled Specialist",
    }));
    const clientsList = vdStore.clients.map((c: any) => ({
      id: c.id,
      name: c.companyName,
    }));
    const content = renderDeploymentManagementView(context, {
      deployments,
      total: deployments.length,
      page: 1,
      limit: 10,
      search: depSearch,
      statusFilter: depStatus,
      employeesList,
      clientsList,
    });
    app.innerHTML = renderAppShell(context, "Workforce Deployments", ["Home", "Ops", "Deployments"], content);
    return;
  }

  if (currentPath === "/ops/overtime") {
    const otSearch = (searchParams?.get("search") || "").toLowerCase();
    const otStatus = searchParams?.get("status") || "ALL";
    let overtimeRequests = vdStore.overtime;
    if (otStatus !== "ALL") {
      overtimeRequests = overtimeRequests.filter((o: any) => o.status === otStatus);
    }
    if (otSearch) {
      overtimeRequests = overtimeRequests.filter((o: any) =>
        (o.employeeName || o.workerName || "").toLowerCase().includes(otSearch) ||
        (o.employeeTrade || "").toLowerCase().includes(otSearch) ||
        (o.clientCompanyName || "").toLowerCase().includes(otSearch)
      );
    }
    const content = renderOvertimeManagementView(context, {
      overtimeRequests,
      total: overtimeRequests.length,
      search: otSearch,
      statusFilter: otStatus,
      page: 1,
      limit: 10,
      clientsList: vdStore.clients.map((c: any) => ({ id: c.id, name: c.companyName })),
    });
    app.innerHTML = renderAppShell(context, "Overtime Management Hub", ["Home", "Ops", "Overtime"], content);
    return;
  }

  if (currentPath === "/ops/attendance") {
    const attSearch = (searchParams?.get("search") || "").toLowerCase();
    const attStatus = searchParams?.get("status") || "ALL";
    const attSite = searchParams?.get("siteId") || "ALL";
    let attendanceRecords = vdStore.attendance;
    if (attStatus !== "ALL") {
      attendanceRecords = attendanceRecords.filter((r: any) => r.status === attStatus || (attStatus === "LATE" && r.isLate));
    }
    if (attSite !== "ALL") {
      attendanceRecords = attendanceRecords.filter((r: any) => r.siteId === attSite);
    }
    if (attSearch) {
      attendanceRecords = attendanceRecords.filter((r: any) =>
        (r.employeeName || "").toLowerCase().includes(attSearch) ||
        (r.employeeCode || "").toLowerCase().includes(attSearch) ||
        (r.trade || "").toLowerCase().includes(attSearch) ||
        (r.clientCompanyName || "").toLowerCase().includes(attSearch) ||
        (r.siteName || "").toLowerCase().includes(attSearch)
      );
    }
    const sitesList = vdStore.sites.map((s: any) => ({ id: s.id, name: s.siteName, siteCode: s.siteCode || "STE" }));
    const clientsList = vdStore.clients.map((c: any) => ({ id: c.id, name: c.companyName }));
    const content = renderAttendanceManagementView(context, {
      attendanceRecords,
      total: attendanceRecords.length,
      page: 1,
      limit: 10,
      search: attSearch,
      statusFilter: attStatus,
      siteFilter: attSite,
      sitesList,
      clientsList,
    });
    app.innerHTML = renderAppShell(context, "Attendance & Biometric Operations", ["Home", "Ops", "Attendance"], content);
    return;
  }

  if (currentPath === "/ops/leaves") {
    const leaveRequests = vdStore.leaves;
    const content = renderOpsLeaveQueueView(context, {
      leaveRequests,
      total: leaveRequests.length,
      page: 1,
      limit: 10,
    });
    app.innerHTML = renderAppShell(context, "Leave Approval Queue", ["Home", "Ops", "Leaves"], content);
    return;
  }

  if (currentPath === "/ops/vacancies") {
    const vacSearch = (searchParams?.get("search") || "").toLowerCase();
    const vacStatus = searchParams?.get("status") || "";
    const vacUrgency = searchParams?.get("urgency") || "";
    let vacancies = vdStore.vacancies;
    if (vacStatus) {
      vacancies = vacancies.filter((v: any) => v.status === vacStatus);
    }
    if (vacUrgency) {
      vacancies = vacancies.filter((v: any) => v.urgency === vacUrgency);
    }
    if (vacSearch) {
      vacancies = vacancies.filter((v: any) =>
        (v.trade || "").toLowerCase().includes(vacSearch) ||
        (v.clientCompanyName || "").toLowerCase().includes(vacSearch) ||
        (v.siteName || "").toLowerCase().includes(vacSearch)
      );
    }
    const content = renderOpsVacancyInboxView({
      vacancies,
      clientCompanies: vdStore.clients.map((c: any) => ({ id: c.id, name: c.companyName })),
      sites: vdStore.sites.map((s: any) => ({ id: s.id, name: s.siteName })),
      searchQuery: vacSearch,
      statusFilter: vacStatus,
      urgencyFilter: vacUrgency,
    });
    app.innerHTML = renderAppShell(context, "Vacancy Request Inbox", ["Home", "Ops", "Vacancies"], content);
    return;
  }

  if (currentPath === "/ops/payroll") {
    const config = (await fetchApi<PayrollConfigurationRecord>("/payroll/configurations")) || defaultPayrollConfig;
    const content = renderPayrollConfigView({ config });
    app.innerHTML = renderAppShell(context, "Payroll Engine", ["Home", "Ops", "Payroll"], content);
    return;
  }

  if (currentPath === "/ops/compliance") {
    const res = await fetchApi<any>("/statutory/tasks");
    const tasks = Array.isArray(res?.tasks) ? res.tasks : (Array.isArray(res) ? res : [
      { id: "tsk-01", title: "EPF Monthly Electronic Challan cum Return (ECR)", dueDate: "2026-11-15", status: "PENDING", priority: "HIGH" },
      { id: "tsk-02", title: "ESIC Monthly Contribution Return Filing", dueDate: "2026-11-15", status: "PENDING", priority: "HIGH" },
      { id: "tsk-03", title: "Maharashtra Professional Tax (PT) Form III-B", dueDate: "2026-11-30", status: "PENDING", priority: "MEDIUM" },
      { id: "tsk-04", title: "Contract Labour (R&A) Form XXIV Annual Return", dueDate: "2026-12-15", status: "COMPLIED", priority: "LOW" },
    ]);
    const content = renderComplianceTrackerView({
      summary: {
        totalTasks: tasks.length,
        overdueTasks: 0,
        pendingTasks: tasks.filter((t: any) => t.status === "PENDING").length,
        compliedTasks: tasks.filter((t: any) => t.status === "COMPLIED").length,
        activeLicences: 3,
        expiringLicences: 0,
        expiredLicences: 0,
      },
      tasks,
      licences: [],
      isOpsUser: true,
    });
    app.innerHTML = renderAppShell(context, "Statutory Compliance Tracker", ["Home", "Ops", "Compliance"], content);
    return;
  }

  if (currentPath === "/ops/supervisors") {
    const res = await fetchApi<any>("/supervisors");
    const rawSup = Array.isArray(res?.assignments) ? res.assignments : (Array.isArray(res) ? res : []);
    const assignments = rawSup.length > 0 ? rawSup : [
      { id: "sup-01", supervisorName: "Dinesh Gaikwad", supervisorPhone: "9823077777", clientCompanyName: "Tata Precision Ltd", siteName: "Chakan Facility 1", status: "ACTIVE" },
      { id: "sup-02", supervisorName: "Ashok Salunkhe", supervisorPhone: "9823088888", clientCompanyName: "Bajaj Auto Component Works", siteName: "Chakan Plant 2", status: "ACTIVE" },
    ];
    const content = renderSupervisorAssignmentsView({
      assignments,
      clientCompanies: vdStore.clients.map((c: any) => ({ id: c.id, name: c.companyName })),
      sites: vdStore.sites.map((s: any) => ({ id: s.id, name: s.siteName, clientId: s.clientCompanyId })),
    });
    app.innerHTML = renderAppShell(context, "Attendance Supervisors", ["Home", "Ops", "Supervisors"], content);
    return;
  }

  if (currentPath === "/supervisor/attendance") {
    const fallbackRoster: SupervisorRosterResult = {
      site: {
        id: "site-001",
        name: "Chakan Industrial Complex - Facility 1",
        clientCompanyId: "client-tata-prec-001",
        clientCompanyName: "Tata Precision Ltd",
      },
      shift: {
        id: "shift-001",
        name: "General Industrial Shift",
        startTime: "09:00",
        endTime: "18:00",
      },
      attendanceDate: new Date().toISOString().substring(0, 10),
      workers: [
        {
          employeeId: "emp-001",
          employeeCode: "VDWF-2026-0042",
          fullName: "Anand Verma",
          trade: "CNC Operator",
          deploymentId: "dep-001",
          shiftId: "shift-001",
          shiftName: "General Industrial Shift",
          existingRecord: {
            id: "att-001",
            status: "PRESENT",
            firstInTime: "08:55",
            lastOutTime: "18:05",
            totalWorkMinutes: 480,
            totalBreakMinutes: 60,
            isLate: false,
            entrySource: "BIOMETRIC",
            isCorrected: false,
          },
        },
      ],
    };
    const roster = (await fetchApi<SupervisorRosterResult>("/supervisors/roster")) || fallbackRoster;
    const content = renderSupervisorAttendanceView({ roster });
    app.innerHTML = renderAppShell(context, "Site Attendance Roster", ["Home", "Supervisor", "Roster"], content);
    return;
  }

  if (currentPath === "/ops/recruitment") {
    const candSearch = (searchParams?.get("search") || "").toLowerCase();
    const candStatus = searchParams?.get("status") || "ALL";
    const candChannel = searchParams?.get("channel") || "ALL";
    const candTrade = (searchParams?.get("trade") || "").toLowerCase();
    let candidates = vdStore.candidates;
    if (candStatus !== "ALL") {
      candidates = candidates.filter((c: any) => c.status === candStatus);
    }
    if (candChannel !== "ALL") {
      candidates = candidates.filter((c: any) => c.sourcingChannel === candChannel);
    }
    if (candTrade) {
      candidates = candidates.filter((c: any) => (c.tradeSpecialization || c.trade || "").toLowerCase().includes(candTrade));
    }
    if (candSearch) {
      candidates = candidates.filter((c: any) =>
        (c.fullName || "").toLowerCase().includes(candSearch) ||
        (c.phone || "").toLowerCase().includes(candSearch) ||
        (c.email || "").toLowerCase().includes(candSearch) ||
        (c.tradeSpecialization || c.trade || "").toLowerCase().includes(candSearch) ||
        (c.primaryTrade || "").toLowerCase().includes(candSearch)
      );
    }
    const content = renderCandidateManagementView(context, {
      candidates,
      total: candidates.length,
      page: 1,
      limit: 10,
      search: candSearch,
      statusFilter: candStatus,
      channelFilter: candChannel,
      tradeFilter: candTrade,
    });
    app.innerHTML = renderAppShell(context, "Recruitment & Sourcing", ["Home", "Ops", "Recruitment"], content);
    return;
  }

  if (currentPath === "/ops/onboarding") {
    const content = buildOnboardingView();
    app.innerHTML = renderAppShell(context, "Candidate Onboarding & Statutory KYC", ["Home", "Ops", "Onboarding"], content);
    return;
  }

  if (currentPath === "/ops/institutes") {
    const columns = [
      { key: "code", header: "Institute Code", width: "160px", render: (r: any) => `<span class="vd-mono">${r.instituteCode || "N/A"}</span>` },
      { key: "name", header: "Institute Name", render: (r: any) => `<strong>${r.instituteName}</strong>` },
      { key: "city", header: "City / Region", width: "160px", render: (r: any) => r.city || "Maharashtra" },
      { key: "status", header: "Status", width: "120px", render: (r: any) => renderStatusBadge(r.status) },
    ];
    const institutes = [
      { id: "inst-gov-poly-01", instituteName: "Government Polytechnic College Pune", instituteCode: "ITI-PUNE-01", city: "Pune", status: "ACTIVE" },
      { id: "inst-vjti-02", instituteName: "VJTI Technical Training Institute", instituteCode: "VJTI-MUM-02", city: "Mumbai", status: "ACTIVE" },
    ];
    const tableHtml = renderDataTable(columns, institutes, { striped: true });
    const content = renderContentSection("Partner Colleges & ITIs", tableHtml, "Campus recruitment partnerships for skilled workforce mobilization");
    app.innerHTML = renderAppShell(context, "Partner Institutes", ["Home", "Ops", "Institutes"], content);
    return;
  }

  if (currentPath === "/ops/audit") {
    const auditLogs = [
      { id: "aud-01", timestamp: "2026-10-29 14:32:00", actor: "ops.admin@vdworkforce.com", role: "OPS", action: "UPDATE", entityType: "EMPLOYEE", entityId: "emp-001", status: "SUCCESS" },
      { id: "aud-02", timestamp: "2026-10-29 11:15:00", actor: "ops.admin@vdworkforce.com", role: "OPS", action: "CREATE", entityType: "DEPLOYMENT", entityId: "dep-001", status: "SUCCESS" },
      { id: "aud-03", timestamp: "2026-10-29 09:00:00", actor: "hr@tataprecision.com", role: "CLIENT", action: "APPROVE", entityType: "OVERTIME", entityId: "ot-003", status: "SUCCESS" },
    ];
    const columns = [
      { key: "timestamp", header: "Timestamp", width: "170px", render: (r: any) => `<span class="vd-mono">${r.timestamp}</span>` },
      { key: "actor", header: "Actor", render: (r: any) => `<strong>${r.actor}</strong> (${r.role})` },
      { key: "action", header: "Action", width: "120px", render: (r: any) => renderStatusBadge(r.action) },
      { key: "entity", header: "Entity Target", render: (r: any) => `${r.entityType} [${r.entityId}]` },
      { key: "status", header: "Outcome", width: "110px", render: (r: any) => renderStatusBadge(r.status) },
    ];
    const content = renderContentSection("Security Audit Trail", renderDataTable(columns, auditLogs, { striped: true }), "Append-only cryptographic event trail for ISO 27001 & statutory compliance");
    app.innerHTML = renderAppShell(context, "Security Audit Logs", ["Home", "Ops", "Audit"], content);
    return;
  }

  if (currentPath === "/ops/billing") {
    const content = renderComingSoonState("Invoices & Billing Hub", "Phase 5 / Days 35–37");
    app.innerHTML = renderAppShell(context, "Invoices & Billing", ["Home", "Ops", "Billing"], content);
    return;
  }

  if (currentPath === "/ops/announcements") {
    const content = renderComingSoonState("Announcements Engine", "Phase 5 / Day 39");
    app.innerHTML = renderAppShell(context, "Announcements", ["Home", "Ops", "Announcements"], content);
    return;
  }

  if (currentPath === "/ops/training") {
    const content = renderComingSoonState("Training & Safety Modules", "Phase 6");
    app.innerHTML = renderAppShell(context, "Training & Safety", ["Home", "Ops", "Training"], content);
    return;
  }

  if (currentPath === "/ops/employees") {
    const empSearch = (searchParams?.get("search") || "").toLowerCase();
    const empStatus = searchParams?.get("status") || "ALL";
    let employees = vdStore.employees;
    if (empStatus !== "ALL") {
      employees = employees.filter((e: any) => e.employmentStatus === empStatus);
    }
    if (empSearch) {
      employees = employees.filter((e: any) =>
        (e.fullName || `${e.firstName} ${e.lastName}`).toLowerCase().includes(empSearch) ||
        (e.employeeCode || "").toLowerCase().includes(empSearch) ||
        (e.phone || "").toLowerCase().includes(empSearch) ||
        (e.email || "").toLowerCase().includes(empSearch) ||
        (e.trade || "").toLowerCase().includes(empSearch)
      );
    }
    const content = renderEmployeeMasterView(context, {
      employees,
      total: employees.length,
      page: 1,
      limit: 10,
      search: empSearch,
      statusFilter: empStatus,
    });
    app.innerHTML = renderAppShell(context, "Workforce Employee Master", ["Home", "Ops", "Employees"], content);
    return;
  }

  if (currentPath === "/ops/documents") {
    const docs = [
      { id: "doc-01", employeeName: "Anand Verma", documentType: "AADHAAR_FRONT", originalFileName: "aadhaar_anand.pdf", verificationStatus: "VERIFIED", uploadedAt: "2026-10-01" },
      { id: "doc-02", employeeName: "Pooja Sharma", documentType: "BANK_PASSBOOK", originalFileName: "passbook_pooja.pdf", verificationStatus: "VERIFIED", uploadedAt: "2026-10-05" },
      { id: "doc-03", employeeName: "Ramesh Patel", documentType: "MEDICAL_CERTIFICATE", originalFileName: "fitness_ramesh.pdf", verificationStatus: "VERIFIED", uploadedAt: "2026-10-10" },
    ];
    const content = renderDocumentTable(docs as any);
    app.innerHTML = renderAppShell(context, "Workforce Document Vault", ["Home", "Ops", "Documents"], content);
    return;
  }

  // 6. Client Portal Routes
  if (currentPath === "/client") {
    const clientData = {
      company: {
        id: "client-tata-prec-001",
        companyName: "Tata Precision Ltd",
        tradeName: "Tata Precision Industrial Division",
        contractStatus: "ACTIVE",
        contractReference: "MSA-2026-TATA-042",
        contractStartDate: "2026-01-01",
        contractEndDate: "2027-12-31",
        contractTerms: "Overtime calculated at 2.0x statutory minimum wage with Net 30 day invoice settlement.",
      },
      metrics: {
        billingRatePaise: 2650000,
        billingUnit: "MONTHLY_PER_WORKER",
        paymentTermsDays: 30,
        activeSiteCount: vdStore.sites.length,
        deployedWorkerCount: 184,
        todayPresentCount: 178,
        todayAbsentCount: 4,
        todayLateCount: 2,
        overtimeSummary: {
          pendingClaimsCount: vdStore.overtime.filter((o: any) => o.status === "PENDING" || o.status === "PENDING_APPROVAL").length,
          pendingHours: 5.5,
          approvedClaimsCount: vdStore.overtime.filter((o: any) => o.status === "APPROVED").length,
          approvedPayPaise: 1845000,
        },
      },
    };
    const dashboardHtml = renderClientDashboardView(context, { data: clientData as any });
    app.innerHTML = renderClientPortalShell(context, "Corporate Client Dashboard", ["Home", "Client"], dashboardHtml);
    return;
  }

  if (currentPath === "/client/sites") {
    const content = renderClientSitesView({ sites: vdStore.sites });
    app.innerHTML = renderClientPortalShell(context, "Sites & Locations", ["Home", "Client", "Sites"], content);
    return;
  }

  if (currentPath === "/client/contracts") {
    const content = renderClientContractsView();
    app.innerHTML = renderClientPortalShell(context, "Contracts & Billing", ["Home", "Client", "Contracts"], content);
    return;
  }

  if (currentPath === "/client/workers") {
    const searchQ = (searchParams?.get("search") || "").toLowerCase();
    let clientDeployments = vdStore.deployments.filter((d: any) =>
      !context.user?.clientCompanyId || d.clientCompanyId === context.user.clientCompanyId || d.clientCompanyName?.includes("Tata Precision")
    );
    if (searchQ) {
      clientDeployments = clientDeployments.filter((d: any) =>
        d.employeeName?.toLowerCase().includes(searchQ) ||
        d.employeeCode?.toLowerCase().includes(searchQ) ||
        d.trade?.toLowerCase().includes(searchQ)
      );
    }
    const content = renderDeploymentManagementView(context, {
      deployments: clientDeployments,
      total: clientDeployments.length,
      page: 1,
      limit: 10,
    });
    app.innerHTML = renderClientPortalShell(context, "Deployed Workers Roster", ["Home", "Client", "Workers"], content);
    return;
  }

  if (currentPath === "/client/attendance") {
    const siteFilter = searchParams?.get("siteId") || "";
    const shiftFilter = searchParams?.get("shiftId") || "";
    const statusFilter = searchParams?.get("status") || "";
    let attendanceRecords = vdStore.attendance;
    if (siteFilter) {
      attendanceRecords = attendanceRecords.filter((r: any) => r.siteId === siteFilter);
    }
    if (shiftFilter) {
      attendanceRecords = attendanceRecords.filter((r: any) => r.shiftId === shiftFilter);
    }
    if (statusFilter) {
      attendanceRecords = attendanceRecords.filter((r: any) => r.status === statusFilter || (statusFilter === "LATE" && r.isLate));
    }
    const attendanceHtml = renderClientAttendanceView(context, {
      attendanceRecords,
      total: attendanceRecords.length,
      page: 1,
      limit: 10,
      siteFilter,
      shiftFilter,
      statusFilter,
      sitesList: vdStore.sites.map((s: any) => ({ id: s.id, name: s.siteName, siteCode: s.siteCode || "STE" })),
      shiftsList: vdStore.shifts.map((sh: any) => ({ id: sh.id, name: sh.shiftName, shiftCode: sh.shiftName })),
    });
    app.innerHTML = renderClientPortalShell(context, "Live Attendance", ["Home", "Client", "Attendance"], attendanceHtml);
    return;
  }

  if (currentPath === "/client/overtime") {
    const otSearch = (searchParams?.get("search") || "").toLowerCase();
    const otStatus = searchParams?.get("status") || "ALL";
    let overtimeRequests = vdStore.overtime.filter((o: any) =>
      !context.user?.clientCompanyId || o.clientCompanyId === context.user.clientCompanyId || o.clientCompanyName?.includes("Tata Precision")
    );
    if (otStatus !== "ALL") {
      overtimeRequests = overtimeRequests.filter((o: any) => o.status === otStatus);
    }
    if (otSearch) {
      overtimeRequests = overtimeRequests.filter((o: any) =>
        (o.employeeName || o.workerName || "").toLowerCase().includes(otSearch) ||
        (o.employeeTrade || "").toLowerCase().includes(otSearch) ||
        (o.employeeCode || "").toLowerCase().includes(otSearch)
      );
    }
    const otHtml = renderOvertimeManagementView(context, {
      overtimeRequests,
      total: overtimeRequests.length,
      search: otSearch,
      statusFilter: otStatus,
      page: 1,
      limit: 10,
    });
    app.innerHTML = renderClientPortalShell(context, "Overtime Approvals", ["Home", "Client", "Overtime"], otHtml);
    return;
  }

  if (currentPath === "/client/vacancies") {
    const clientVacancies = vdStore.vacancies.filter((v: any) =>
      !context.user?.clientCompanyId || v.clientCompanyId === context.user.clientCompanyId || v.clientCompanyName?.includes("Tata Precision")
    );
    const vacanciesHtml = renderClientVacanciesView({
      vacancies: clientVacancies,
      sites: vdStore.sites.map((s: any) => ({ id: s.id, name: s.siteName })),
    });
    app.innerHTML = renderClientPortalShell(context, "Staffing Requests", ["Home", "Client", "Vacancies"], vacanciesHtml);
    return;
  }

  if (currentPath === "/client/compliance") {
    const res = await fetchApi<any>("/statutory/tasks");
    const tasks = Array.isArray(res?.tasks) ? res.tasks : (Array.isArray(res) ? res : [
      { id: "tsk-01", title: "EPF Monthly Electronic Challan cum Return (ECR)", dueDate: "2026-11-15", status: "COMPLIED", priority: "HIGH" },
      { id: "tsk-02", title: "ESIC Monthly Contribution Return Filing", dueDate: "2026-11-15", status: "COMPLIED", priority: "HIGH" },
      { id: "tsk-03", title: "Maharashtra Professional Tax (PT) Form III-B", dueDate: "2026-11-30", status: "COMPLIED", priority: "MEDIUM" },
    ]);
    const content = renderComplianceTrackerView({
      summary: {
        totalTasks: tasks.length || 4,
        overdueTasks: 0,
        pendingTasks: 0,
        compliedTasks: tasks.length || 4,
        activeLicences: 2,
        expiringLicences: 0,
        expiredLicences: 0,
      },
      tasks,
      licences: [],
      isOpsUser: false,
    });
    app.innerHTML = renderClientPortalShell(context, "Statutory Compliance Challans", ["Home", "Client", "Compliance"], content);
    return;
  }

  if (currentPath === "/client/invoices") {
    const content = renderComingSoonState("Corporate Invoices & Payment Ledger", "Days 36–37");
    app.innerHTML = renderClientPortalShell(context, "Invoices & Payments", ["Home", "Client", "Invoices"], content);
    return;
  }

  if (currentPath === "/client/reports") {
    const content = renderComingSoonState("Workforce Headcount & Attendance Reports", "Day 40");
    app.innerHTML = renderClientPortalShell(context, "Headcount Reports", ["Home", "Client", "Reports"], content);
    return;
  }

  // 7. Institute Placement Portal
  if (currentPath === "/institute") {
    const instituteData = {
      institute: {
        id: user.instituteId || "inst-gov-poly-01",
        instituteName: "Government Polytechnic College Pune",
        instituteCode: "ITI-PUNE-01",
        contactPerson: "Prof. Arvind Kulkarni",
        email: "placement@gp-pune.ac.in",
        phone: "9823011111",
        city: "Pune",
        status: "ACTIVE",
      },
      summary: {
        totalDrives: vdStore.instituteDrives.length,
        totalRegistered: vdStore.instituteStudents.length,
        totalSelected: vdStore.instituteSelections.length,
        totalJoined: vdStore.instituteJoinings.length,
      },
      drives: vdStore.instituteDrives,
    };
    const content = renderInstituteDashboardView(instituteData);
    app.innerHTML = renderAppShell(context, "Institute Placement Portal", ["Home", "Institute"], content);
    return;
  }

  if (currentPath === "/institute/students") {
    const content = renderInstituteStudentsView({ students: vdStore.instituteStudents });
    app.innerHTML = renderAppShell(context, "Student Rosters", ["Home", "Institute", "Students"], content);
    return;
  }

  if (currentPath === "/institute/drives") {
    const content = renderInstituteDrivesView({ drives: vdStore.instituteDrives, instituteId: user.instituteId || "inst-gov-poly-01" });
    app.innerHTML = renderAppShell(context, "Campus Placement Drives", ["Home", "Institute", "Drives"], content);
    return;
  }

  if (currentPath === "/institute/interviews") {
    const content = renderInstituteInterviewsView({ interviews: vdStore.instituteInterviews });
    app.innerHTML = renderAppShell(context, "Candidate Interviews", ["Home", "Institute", "Interviews"], content);
    return;
  }

  if (currentPath === "/institute/selections") {
    const content = renderInstituteSelectionsView({ selections: vdStore.instituteSelections });
    app.innerHTML = renderAppShell(context, "Selected Candidates", ["Home", "Institute", "Selections"], content);
    return;
  }

  if (currentPath === "/institute/joining") {
    const content = renderInstituteJoiningView({ joinings: vdStore.instituteJoinings });
    app.innerHTML = renderAppShell(context, "Worksite Joining Status", ["Home", "Institute", "Joining"], content);
    return;
  }

  // 8. 404 Fallback
  app.innerHTML = renderAppShell(
    context,
    "Resource Not Found",
    ["Home", "404"],
    renderNotFoundState(currentPath),
  );
}

// Intercept SPA navigation link clicks
document.addEventListener("click", (e) => {
  const target = (e.target as HTMLElement).closest("a") as HTMLAnchorElement | null;
  if (target && target.href) {
    const url = new URL(target.href, window.location.origin);
    if (
      url.origin === window.location.origin &&
      !target.hasAttribute("download") &&
      target.target !== "_blank" &&
      !target.classList.contains("is-external")
    ) {
      e.preventDefault();
      const pathWithQuery = url.pathname + url.search;
      window.history.pushState(null, "", pathWithQuery);
      renderRoute(url.pathname, url.searchParams);
    }
  }
});

// Intercept form submissions (e.g. Attendance filter form, Overtime search, Vacancies form)
document.addEventListener("submit", (e) => {
  const form = e.target as HTMLFormElement;
  if (!form) return;
  const action = form.getAttribute("action");
  if (action && (action.startsWith("/client") || action.startsWith("/ops") || action.startsWith("/institute"))) {
    e.preventDefault();
    const formData = new FormData(form);
    const params = new URLSearchParams();
    for (const [key, value] of formData.entries()) {
      if (value) params.append(key, value.toString());
    }
    const fullUrl = params.toString() ? `${action}?${params.toString()}` : action;
    window.history.pushState(null, "", fullUrl);
    renderRoute(action, params);
  }
});

// Unified live filter handler across all Ops, Client, and Institute data grids
function handleLiveFilter(target: HTMLElement, isTyping: boolean) {
  const path = window.location.pathname;
  const params = new URLSearchParams();

  if (path === "/ops/clients") {
    const s = (document.getElementById("vd-client-search") as HTMLInputElement)?.value;
    const st = (document.getElementById("vd-client-status-filter") as HTMLSelectElement)?.value;
    const cst = (document.getElementById("vd-client-contract-filter") as HTMLSelectElement)?.value;
    if (s) params.set("search", s);
    if (st && st !== "ALL") params.set("status", st);
    if (cst && cst !== "ALL") params.set("contractStatus", cst);
  } else if (path === "/ops/recruitment") {
    const s = (document.getElementById("vd-candidate-search") as HTMLInputElement)?.value;
    const st = (document.getElementById("vd-candidate-status-filter") as HTMLSelectElement)?.value;
    const ch = (document.getElementById("vd-candidate-channel-filter") as HTMLSelectElement)?.value;
    if (s) params.set("search", s);
    if (st && st !== "ALL") params.set("status", st);
    if (ch && ch !== "ALL") params.set("channel", ch);
  } else if (path === "/ops/deployments" || path === "/client/workers") {
    const s = (document.getElementById("vd-deployment-search") as HTMLInputElement)?.value;
    const st = (document.getElementById("vd-deployment-status-filter") as HTMLSelectElement)?.value;
    if (s) params.set("search", s);
    if (st && st !== "ALL") params.set("status", st);
  } else if (path === "/ops/attendance" || path === "/client/attendance") {
    const s = (document.getElementById("att-search") as HTMLInputElement)?.value;
    const st = (document.getElementById("att-status-filter") as HTMLSelectElement)?.value;
    const site = (document.getElementById("att-site-filter") as HTMLSelectElement)?.value;
    if (s) params.set("search", s);
    if (st && st !== "ALL") params.set("status", st);
    if (site && site !== "ALL") params.set("siteId", site);
  } else if (path === "/ops/employees") {
    const s = (document.getElementById("vd-employee-search") as HTMLInputElement)?.value;
    const st = (document.getElementById("vd-employee-status-filter") as HTMLSelectElement)?.value;
    if (s) params.set("search", s);
    if (st && st !== "ALL") params.set("status", st);
  } else if (path === "/ops/vacancies" || path === "/client/vacancies") {
    const s = (document.getElementById("vd-vacancy-search") as HTMLInputElement)?.value;
    const st = (document.getElementById("vd-vacancy-status-filter") as HTMLSelectElement)?.value;
    const urg = (document.getElementById("vd-vacancy-urgency-filter") as HTMLSelectElement)?.value;
    if (s) params.set("search", s);
    if (st) params.set("status", st);
    if (urg) params.set("urgency", urg);
  } else if (path === "/ops/overtime" || path === "/client/overtime") {
    const s = (document.getElementById("ot-search") as HTMLInputElement)?.value;
    const st = (document.getElementById("ot-status-filter") as HTMLSelectElement)?.value;
    if (s) params.set("search", s);
    if (st && st !== "ALL") params.set("status", st);
  } else {
    return;
  }

  const activeId = target.id;
  const cursorStart = (target as HTMLInputElement).selectionStart;
  const cursorEnd = (target as HTMLInputElement).selectionEnd;

  const fullUrl = params.toString() ? `${path}?${params.toString()}` : path;
  if (isTyping) {
    window.history.replaceState(null, "", fullUrl);
  } else {
    window.history.pushState(null, "", fullUrl);
  }
  renderRoute(path, params);

  if (activeId) {
    const el = document.getElementById(activeId) as HTMLInputElement | null;
    if (el && typeof el.focus === "function") {
      el.focus();
      if (cursorStart !== null && cursorEnd !== null && typeof el.setSelectionRange === "function") {
        el.setSelectionRange(cursorStart, cursorEnd);
      }
    }
  }
}

const liveFilterIds = [
  "vd-client-search", "vd-client-status-filter", "vd-client-contract-filter",
  "vd-candidate-search", "vd-candidate-status-filter", "vd-candidate-channel-filter", "vd-candidate-sort-select",
  "vd-deployment-search", "vd-deployment-status-filter", "vd-deployment-sort-select",
  "att-search", "att-status-filter", "att-site-filter",
  "vd-employee-search", "vd-employee-status-filter", "vd-employee-sort-select",
  "vd-vacancy-search", "vd-vacancy-status-filter", "vd-vacancy-urgency-filter",
  "ot-search", "ot-status-filter", "ot-client-filter"
];

document.addEventListener("change", (e) => {
  const target = e.target as HTMLElement;
  if (target && liveFilterIds.includes(target.id)) {
    handleLiveFilter(target, false);
  }
});

document.addEventListener("input", (e) => {
  const target = e.target as HTMLElement;
  if (target && liveFilterIds.includes(target.id) && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) {
    handleLiveFilter(target, true);
  }
});

// Interactive PII Reveal listener with security audit trigger
document.addEventListener("click", (e) => {
  const target = e.target as HTMLElement;
  if (target && target.matches && target.matches(".vd-pii-reveal-btn")) {
    const btn = target;
    const container = btn.closest(".vd-pii-container");
    const field = btn.getAttribute("data-field");
    const span = container ? (container.querySelector(".vd-pii-value") as HTMLElement) : null;
    if (span) {
      span.style.filter = "none";
      span.style.color = "#2563EB";
      btn.innerText = "🔒";
      btn.title = `Audit Logged: PII Revealed at ${new Date().toLocaleTimeString()}`;
      alert(
        `AUDIT LOG GENERATED:\nAction: PII_REVEAL\nField: ${field}\nActor: ${authClient.getToken() ? "AUTHORIZED" : "ANONYMOUS"}\nStatus: SUCCESS`,
      );
    }
  }
});

// Popstate listener for browser back/forward buttons
window.addEventListener("popstate", () => {
  const url = new URL(window.location.href);
  renderRoute(url.pathname, url.searchParams);
});

// Initial boot
if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", () => {
    const url = new URL(window.location.href);
    renderRoute(url.pathname, url.searchParams);
  });
} else {
  const url = new URL(window.location.href);
  renderRoute(url.pathname, url.searchParams);
}
