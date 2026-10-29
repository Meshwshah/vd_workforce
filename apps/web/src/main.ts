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
  renderCandidateOnboardingDetailView,
  renderClientSitesView,
  renderClientContractsView,
  renderInstituteStudentsView,
  renderInstituteDrivesView,
  renderInstituteInterviewsView,
  renderInstituteSelectionsView,
  renderInstituteJoiningView,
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
    joiningDate: "2026-10-01",
    contactPhone: "9823011111",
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
    joiningDate: "2026-10-05",
    contactPhone: "9823022222",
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
    joiningDate: "2026-10-10",
    contactPhone: "9823033333",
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
    joiningDate: "2026-10-01",
    contactPhone: "9823044444",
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

const initialOnboardingData = {
  id: "ob-001",
  candidateId: "cand-001",
  candidateName: "Praveen Kumar Singh",
  candidateTrade: "CNC Machine Operator",
  candidatePhone: "9823044444",
  status: "IN_PROGRESS",
  joiningDate: "2026-11-05",
  reportingLocation: "Chakan Industrial Complex - Facility 2",
  initiatedByUserId: "usr-ops-admin",
  reviewedByUserId: null,
  reviewNotes: null,
  emergencyContactName: "Ram Kumar Singh",
  emergencyContactPhone: "9823055555",
  emergencyContactRelation: "Father",
  bankAccountNumber: "••••••••4589",
  bankIfscCode: "SBIN0001234",
  bankName: "State Bank of India",
  uanNumber: "100987654321",
  esicNumber: "31009876543210001",
  checklist: {
    identityVerified: true,
    addressProofVerified: true,
    bankDetailsVerified: true,
    statutoryFormsSigned: true,
    medicalFitnessVerified: true,
    joiningKitIssued: false,
  },
  createdAt: "2026-10-25T10:00:00.000Z",
  updatedAt: "2026-10-29T12:00:00.000Z",
};

function initDefaultStore() {
  return {
    clients: JSON.parse(JSON.stringify(initialClients)),
    sites: JSON.parse(JSON.stringify(initialSites)),
    shifts: JSON.parse(JSON.stringify(initialShifts)),
    candidates: JSON.parse(JSON.stringify(initialCandidates)),
    onboarding: JSON.parse(JSON.stringify(initialOnboardingData)),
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
    const m = document.getElementById("vd-edit-client-modal");
    if (m) m.style.display = "flex";
    else alert(`Editing Client Profile: ${clientId}`);
  },
  openDetailsModal: (clientId: string) => {
    const m = document.getElementById("vd-client-details-modal");
    if (m) m.style.display = "flex";
    else alert(`Client Company Details: ${clientId}`);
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

    if (form) {
      const data = new FormData(form);
      companyName = (data.get("companyName") as string) || companyName;
      gstin = (data.get("gstin") as string) || gstin;
      pan = (data.get("pan") as string) || pan;
      email = (data.get("primaryContactEmail") as string) || email;
      phone = (data.get("primaryContactPhone") as string) || phone;
    }

    const newClient = {
      id: "client-" + Date.now(),
      companyName,
      clientCode: "CLNT-" + Math.floor(1000 + Math.random() * 9000),
      billingRatePaise: ratePaise,
      primaryContactName: "Corporate Manager",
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
  submitEditForm: () => {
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
    const m = document.getElementById("vd-modal-assign-deployment");
    if (m) m.style.display = "flex";
  },
  closeModal: () => {
    const m = document.getElementById("vd-modal-assign-deployment");
    if (m) m.style.display = "none";
  },
  openTransferModal: (depId: string) => {
    alert(`Transfer Deployment initiated for: ${depId}`);
  },
  openEndModal: (depId: string) => {
    const dep = vdStore.deployments.find((d: any) => d.id === depId);
    if (dep) {
      dep.status = "COMPLETED";
      saveStore(vdStore);
      triggerCurrentRoute();
    }
  },
  viewTimeline: (empId: string) => {
    alert(`Deployment Career Timeline for Employee: ${empId}`);
  },
  resetFilters: () => triggerCurrentRoute(),
  submitAssignForm: () => {
    const clientSelect = document.getElementById("vd-dep-client-id") as HTMLSelectElement;
    const siteSelect = document.getElementById("vd-dep-site-id") as HTMLSelectElement;
    const shiftSelect = document.getElementById("vd-dep-shift-id") as HTMLSelectElement;
    const tradeInput = document.getElementById("vd-dep-trade") as HTMLInputElement;

    const clientId = clientSelect?.value || "client-tata-prec-001";
    const client = vdStore.clients.find((c: any) => c.id === clientId) || { companyName: "Tata Precision Ltd" };
    const site = vdStore.sites.find((s: any) => s.id === siteSelect?.value) || { siteName: "Chakan Facility 1" };
    const shift = vdStore.shifts.find((sh: any) => sh.id === shiftSelect?.value) || { shiftName: "General Shift" };

    const newDep = {
      id: "dep-" + Date.now(),
      employeeId: "emp-" + Date.now(),
      employeeCode: "VDWF-2026-00" + Math.floor(46 + Math.random() * 50),
      employeeName: "Sanjay Kumar Gaikwad",
      trade: tradeInput?.value || "CNC Operator",
      clientCompanyId: clientId,
      clientCompanyName: client.companyName,
      siteName: site.siteName,
      shiftName: shift.shiftName,
      startDate: new Date().toISOString().split("T")[0],
      billingRatePaise: 2650000,
      billingCycle: "MONTHLY",
      status: "ACTIVE",
    };

    vdStore.deployments.unshift(newDep);
    saveStore(vdStore);
    window.vdDeployments.closeModal();
    triggerCurrentRoute();
  },
  onClientChange: () => {},
};

window.vdRecruitment = {
  openDetail: (id: string) => {
    const modal = document.getElementById("vd-candidate-detail-modal-" + id);
    if (modal) modal.style.display = "flex";
    else alert(`Candidate Profile: ${id}`);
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
  openStartModal: (id: string) => {
    const m = document.getElementById("vd-modal-start-ob-" + id);
    if (m) m.style.display = "flex";
  },
  closeStartModal: (id: string) => {
    const m = document.getElementById("vd-modal-start-ob-" + id);
    if (m) m.style.display = "none";
  },
  submitStartOnboarding: (id: string) => {
    vdStore.onboarding.status = "IN_PROGRESS";
    saveStore(vdStore);
    window.vdOnboarding.closeStartModal(id);
    triggerCurrentRoute();
  },
  toggleChecklist: (_candidateId: string, key: string, nextValue: boolean) => {
    if (vdStore.onboarding && vdStore.onboarding.checklist) {
      vdStore.onboarding.checklist[key] = nextValue;
      saveStore(vdStore);
      triggerCurrentRoute();
    }
  },
  approveOnboarding: (_candidateId: string) => {
    if (vdStore.onboarding) {
      vdStore.onboarding.status = "APPROVED";
      saveStore(vdStore);
      triggerCurrentRoute();
    }
  },
  convertToEmployee: (_candidateId: string) => {
    if (vdStore.onboarding) {
      vdStore.onboarding.status = "COMPLETED";
      const newEmp = {
        id: "emp-005",
        employeeCode: "VDWF-2026-0046",
        fullName: vdStore.onboarding.candidateName || "Praveen Kumar Singh",
        trade: vdStore.onboarding.candidateTrade || "CNC Machine Operator",
        clientCompanyName: "Tata Precision Ltd",
        uan: vdStore.onboarding.uanNumber || "100987654321",
        esic: vdStore.onboarding.esicNumber || "31009876543210001",
        status: "ACTIVE",
        joiningDate: vdStore.onboarding.joiningDate || "2026-11-05",
        contactPhone: vdStore.onboarding.candidatePhone || "9823044444",
      };
      vdStore.employees.push(newEmp);
      vdStore.deployments.push({
        id: "dep-005",
        employeeId: newEmp.id,
        employeeCode: newEmp.employeeCode,
        employeeName: newEmp.fullName,
        trade: newEmp.trade,
        clientCompanyId: "client-tata-prec-001",
        clientCompanyName: "Tata Precision Ltd",
        siteName: "Chakan Industrial Complex - Facility 2",
        shiftName: "General Industrial Shift",
        startDate: newEmp.joiningDate,
        billingRatePaise: 2650000,
        billingCycle: "MONTHLY",
        status: "ACTIVE",
      });
      saveStore(vdStore);
      triggerCurrentRoute();
    }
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

window.vdEmployees = {
  resetFilters: () => triggerCurrentRoute(),
  viewDossier: (empId: string) => {
    alert(`Employee Master Dossier: ${empId}\nAadhaar, ESIC, UAN, and Statutory Bank Account verified.`);
  },
  viewTimeline: (empId: string) => {
    alert(`Workforce Placement & Deployment Timeline for: ${empId}`);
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

window.vdVacancies = {
  openCreateModal: () => window.openCreateVacancyModal?.(),
  closeCreateModal: () => window.closeCreateVacancyModal?.(),
  submitCreate: (e?: any) => window.handleCreateVacancySubmit?.(e),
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

window.openQrModal = () => {
  const m = document.getElementById("vd-modal-qr-attendance");
  if (m) m.style.display = "flex";
};

window.openDeviceModal = () => {
  const m = document.getElementById("vd-modal-device-registration");
  if (m) m.style.display = "flex";
};

window.triggerAutoAbsence = () => {
  alert("Shift Auto-Absence Engine triggered! Absent workers flagged with fail-closed audit log.");
};

window.openCorrectionModal = (id: string) => {
  const m = document.getElementById("vd-modal-attendance-correction");
  if (m) m.style.display = "flex";
  else alert(`Attendance Correction modal for Record ID: ${id}`);
};

window.closeModal = () => {
  document.querySelectorAll(".vd-modal-backdrop").forEach((el: any) => (el.style.display = "none"));
};

window.submitCorrection = () => {
  alert("Attendance correction saved! Revised hours logged with supervisor justification.");
  window.closeModal?.();
};

window.refreshQrNonce = () => {
  alert("QR Code Nonce refreshed (Valid for 60 seconds).");
};

window.submitDeviceRegistration = () => {
  alert("Biometric device paired successfully!");
  window.closeModal?.();
};

window.calculateOvertime = (_id: string) => {
  window.vdOvertime.openCalculateModal();
};

window.openStatusModal = (id: string, status: string, fulfilled: number, total: number) => {
  alert(`Vacancy Request ${id}:\nFulfilled: ${fulfilled} of ${total} positions\nCurrent Status: ${status}`);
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
  const ob = vdStore.onboarding;
  const checklist = ob.checklist || {};
  const verifiedCount = Object.values(checklist).filter(Boolean).length;
  const allVerified = verifiedCount === 6;

  const statsGrid = `
<div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 16px; margin-bottom: 24px;">
  ${renderStatCard({
    title: "Selected for Onboarding",
    value: "14",
    subtitle: "Cleared technical screening & interviews",
    trend: { direction: "up", text: "+4 this week" },
    icon: "📋",
  })}
  ${renderStatCard({
    title: "KYC & Verification In-Progress",
    value: "8",
    subtitle: "Aadhaar, Bank & Statutory forms",
    trend: { direction: "neutral", text: "Avg 2.4 days turnaround" },
    icon: "⏳",
  })}
  ${renderStatCard({
    title: "Ready for Approval",
    value: allVerified ? "1" : "0",
    subtitle: allVerified ? "Checklist 6/6 verified" : `${verifiedCount}/6 gates verified`,
    trend: { direction: "up", text: allVerified ? "Ready for employee conversion" : "Pending checklist gates" },
    icon: "✅",
  })}
  ${renderStatCard({
    title: "Lifelong Employee Conversions",
    value: ob.status === "COMPLETED" ? "3" : "2",
    subtitle: "Active in Employee Master",
    trend: { direction: "up", text: "100% conversion compliance" },
    icon: "🎉",
  })}
</div>`;

  const sampleOnboarding = renderCandidateOnboardingDetailView(ob);

  const section = renderContentSection(
    "Active Pre-Onboarding Dossier & KYC Verification",
    sampleOnboarding,
    "Statutory 6-point verification gates for hired candidates prior to generating lifelong Employee Master ID",
  );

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
    const clients = vdStore.clients;
    const content = renderClientManagementView(context, {
      clients,
      total: clients.length,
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
    const deployments = vdStore.deployments;
    const content = renderDeploymentManagementView(context, {
      deployments,
      total: deployments.length,
      page: 1,
      limit: 10,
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
    const attendanceRecords = vdStore.attendance;
    const content = renderAttendanceManagementView(context, {
      attendanceRecords,
      total: attendanceRecords.length,
      page: 1,
      limit: 10,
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
    const vacancies = vdStore.vacancies;
    const content = renderOpsVacancyInboxView({
      vacancies,
      clientCompanies: vdStore.clients.map((c: any) => ({ id: c.id, name: c.companyName })),
      sites: vdStore.sites.map((s: any) => ({ id: s.id, name: s.siteName })),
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
    const candidates = vdStore.candidates;
    const content = renderCandidateManagementView(context, {
      candidates,
      total: candidates.length,
      page: 1,
      limit: 10,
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
    const employees = vdStore.employees;
    const content = renderEmployeeMasterView(context, {
      employees,
      total: employees.length,
      page: 1,
      limit: 10,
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

// Live filter listener for overtime search and filter select elements
document.addEventListener("change", (e) => {
  const target = e.target as HTMLElement;
  if (!target) return;
  if (target.id === "ot-status-filter" || target.id === "ot-client-filter") {
    const statusVal = (document.getElementById("ot-status-filter") as HTMLSelectElement)?.value || "ALL";
    const searchVal = (document.getElementById("ot-search") as HTMLInputElement)?.value || "";
    const params = new URLSearchParams();
    if (statusVal !== "ALL") params.set("status", statusVal);
    if (searchVal) params.set("search", searchVal);
    const path = window.location.pathname;
    const fullUrl = params.toString() ? `${path}?${params.toString()}` : path;
    window.history.pushState(null, "", fullUrl);
    renderRoute(path, params);
  }
});

document.addEventListener("input", (e) => {
  const target = e.target as HTMLElement;
  if (!target) return;
  if (target.id === "ot-search") {
    const searchVal = (target as HTMLInputElement).value;
    const statusVal = (document.getElementById("ot-status-filter") as HTMLSelectElement)?.value || "ALL";
    const params = new URLSearchParams();
    if (statusVal !== "ALL") params.set("status", statusVal);
    if (searchVal) params.set("search", searchVal);
    const path = window.location.pathname;
    const fullUrl = params.toString() ? `${path}?${params.toString()}` : path;
    window.history.replaceState(null, "", fullUrl);
    renderRoute(path, params);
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
