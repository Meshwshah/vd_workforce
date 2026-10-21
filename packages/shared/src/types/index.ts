export type UserStatus =
  "ACTIVE" | "INACTIVE" | "SUSPENDED" | "PENDING_VERIFICATION";

export type ClientCompanyStatus = "ACTIVE" | "INACTIVE" | "SUSPENDED";

export type EmploymentStatus =
  | "ACTIVE"
  | "PROBATION"
  | "NOTICE_PERIOD"
  | "SUSPENDED"
  | "RESIGNED"
  | "TERMINATED";

export type CandidateStatus =
  | "SOURCED"
  | "SCREENING"
  | "INTERVIEW_SCHEDULED"
  | "SELECTED"
  | "REJECTED"
  | "ONBOARDING"
  | "HIRED";

export type DocumentOwnerType =
  "CANDIDATE" | "EMPLOYEE" | "CLIENT" | "INSTITUTE";

export type DocumentType =
  | "AADHAAR"
  | "PAN"
  | "BANK_PASSBOOK"
  | "PASSPORT_PHOTO"
  | "RESUME"
  | "VOTER_ID"
  | "DRIVING_LICENSE"
  | "EDUCATION_CERTIFICATE"
  | "POLICE_VERIFICATION"
  | "CLIENT_CONTRACT"
  | "ESTABLISHMENT_LICENSE"
  | "OTHER";

export type DocumentUploadStatus =
  "PENDING_UPLOAD" | "UPLOADED" | "VERIFIED" | "REJECTED";

// Day 2 Domain Types
export type SiteStatus = "ACTIVE" | "INACTIVE";
export type PunchPolicy = "BIOMETRIC" | "FACE" | "GPS" | "QR";
export type ShiftStatus = "ACTIVE" | "INACTIVE";
export type DeploymentStatus =
  "ACTIVE" | "COMPLETED" | "TERMINATED" | "TRANSFERRED";
export type AttendanceStatus =
  "PRESENT" | "ABSENT" | "HALF_DAY" | "ON_LEAVE" | "WEEKLY_OFF" | "HOLIDAY";
export type PunchType = "IN" | "OUT";
export type PunchMethod = "GPS" | "QR" | "FACE" | "BIOMETRIC" | "SUPERVISOR";
export type OvertimeStatus = "PENDING" | "APPROVED" | "REJECTED";
export type LeaveType = "CASUAL" | "SICK" | "EARNED" | "UNPAID";
export type LeaveStatus = "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED";
export type PayrollPeriodStatus =
  "OPEN" | "PROCESSING" | "LOCKED" | "DISBURSED";
export type PayrollRunStatus =
  | "DRAFT"
  | "PREVIEW"
  | "PENDING_APPROVAL"
  | "FINALIZED"
  | "LOCKED"
  | "SUPERSEDED"
  | "CANCELLED";
export type PaymentStatus = "UNPAID" | "PAID" | "ON_HOLD";
export type ComplianceType =
  | "PF_CHALLAN"
  | "ESIC_CHALLAN"
  | "CLRA_LICENSE"
  | "LABOUR_LICENSE"
  | "FORM_A_REGISTER"
  | "FORM_B_REGISTER"
  | "BONUS_RETURN";
export type ComplianceStatus = "PENDING" | "COMPLIED" | "EXPIRED" | "OVERDUE";
export type InvoiceStatus = "DRAFT" | "ISSUED" | "PAID" | "CANCELLED";
export type AnnouncementStatus = "DRAFT" | "PUBLISHED" | "ARCHIVED";
export type TrainingStatus = "ASSIGNED" | "IN_PROGRESS" | "COMPLETED";
export type CampusDriveStatus = "SCHEDULED" | "COMPLETED" | "CANCELLED";
export type CampusInterviewStatus =
  "REGISTERED" | "INTERVIEWED" | "SELECTED" | "REJECTED";
export type CampusJoiningStatus =
  "PENDING" | "ONBOARDING" | "JOINED" | "DROPPED";
export type AuditAction =
  "CREATE" | "UPDATE" | "DELETE" | "STATUS_CHANGE" | "CORRECTION" | "LOCK";

// Day 3 Auth Types
export interface SafeUser {
  id: string;
  roleId: string;
  roleName?: string;
  clientCompanyId: string | null;
  instituteId: string | null;
  employeeId: string | null;
  email: string | null;
  phone: string | null;
  status: UserStatus;
  lastLoginAt: string | null;
  createdAt: string;
  permissions?: readonly string[];
}

export interface AuthSessionResponse {
  token: string;
  expiresAt: string;
  user: SafeUser;
}

// Day 4 Authorization & Identity Context
export interface AuthContext {
  userId: string;
  role: string;
  roleName?: string;
  clientCompanyId: string | null;
  instituteId: string | null;
  employeeId: string | null;
  sessionId: string;
  requestId: string;
}

// Day 9 Client Management Domain Types
export type ContractStatus = "DRAFT" | "ACTIVE" | "EXPIRED" | "TERMINATED";
export type BillingUnit = "HOURLY" | "DAILY" | "MONTHLY";

export interface ClientCompanyRecord {
  id: string;
  companyName: string;
  tradeName: string | null;
  pan: string | null;
  gstin: string | null;
  primaryContactName: string | null;
  primaryContactEmail: string | null;
  primaryContactPhone: string | null;
  billingAddress: string | null;
  status: ClientCompanyStatus;
  contractStartDate: string | null;
  contractEndDate: string | null;
  contractReference: string | null;
  contractStatus: ContractStatus;
  contractTerms: string | null;
  billingRatePaise: number;
  billingUnit: BillingUnit;
  paymentTermsDays: number;
  createdAt: string;
  updatedAt: string;
}

export interface ClientListResult {
  clients: ClientCompanyRecord[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

// Day 10 Client Portal Domain Types
export interface ClientPortalUserRecord {
  id: string;
  email: string;
  phone: string | null;
  status: UserStatus;
  roleName: string;
  clientCompanyId: string;
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ClientDashboardMetrics {
  contractStatus: ContractStatus;
  contractStartDate: string | null;
  contractEndDate: string | null;
  contractReference: string | null;
  billingRatePaise: number;
  billingUnit: BillingUnit;
  paymentTermsDays: number;
  activeSiteCount: number;
  deployedWorkerCount: number;
  todayPresentCount?: number;
  todayAbsentCount?: number;
  todayLateCount?: number;
  overtimeSummary?: {
    pendingClaimsCount: number;
    pendingHours: number;
    approvedClaimsCount: number;
    approvedHours: number;
    approvedPayPaise: number;
  };
}

export interface ClientDashboardResponse {
  company: ClientCompanyRecord;
  metrics: ClientDashboardMetrics;
}

export interface PasswordResetInitiationResponse {
  message: string;
  resetTokenId: string;
  deliveryStatus: "DELIVERED" | "PENDING_INTEGRATION";
  deliveryChannel: string;
}

// Day 11 Candidate Sourcing & Intake Domain Types
export type SourcingChannel =
  | "WALK_IN"
  | "REFERRAL"
  | "MOBILIZATION_DRIVE"
  | "CAMPUS_DRIVE";

export interface CandidateRecord {
  id: string;
  fullName: string;
  phone: string;
  email: string | null;
  qualification: string | null;
  trade: string;
  experienceYears: number;
  aadhaarReference: string | null;
  panReference: string | null;
  sourcingChannel: SourcingChannel;
  referredBy: string | null;
  driveName: string | null;
  driveLocation: string | null;
  instituteId: string | null;
  notes: string | null;
  status: CandidateStatus;
  createdAt: string;
  updatedAt: string;
}

export interface CandidateListResult {
  candidates: CandidateRecord[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

// Day 13 Candidate Screening, Trade-Specific Scoring and Interview Evaluation Types
export type AssessmentOutcome = "PASSED" | "FAILED" | "NEEDS_REVIEW";
export type InterviewType = "TECHNICAL" | "HR" | "CLIENT_PREVIEW" | "FINAL";
export type InterviewStatus = "SCHEDULED" | "COMPLETED" | "CANCELLED" | "NO_SHOW";
export type InterviewOutcome = "PENDING" | "SELECTED" | "REJECTED" | "HOLD";

export interface CandidateAssessmentRecord {
  id: string;
  candidateId: string;
  assessorUserId: string | null;
  trade: string;
  assessmentDate: string;
  technicalKnowledgeScore: number; // 0–25
  practicalSkillScore: number; // 0–25
  safetyAwarenessScore: number; // 0–25
  reliabilityAttitudeScore: number; // 0–25
  totalScore: number; // 0–100 (server-derived sum)
  outcome: AssessmentOutcome;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CandidateInterviewRecord {
  id: string;
  candidateId: string;
  assessmentId: string | null;
  interviewerUserId: string | null;
  interviewerName?: string | null;
  interviewType: InterviewType;
  scheduledAt: string;
  status: InterviewStatus;
  outcome: InterviewOutcome;
  feedback: string | null;
  rating: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface RecruitmentOverview {
  totalCandidates: number;
  sourcedCount: number;
  screeningCount: number;
  interviewScheduledCount: number;
  selectedCount: number;
  rejectedCount: number;
  onboardingCount: number;
  hiredCount: number;
  recentAssessments: CandidateAssessmentRecord[];
  upcomingInterviews: CandidateInterviewRecord[];
}

// Day 14 Candidate Onboarding, Joining Kit & Employee Master Creation Types
export type OnboardingStatus =
  | "INITIATED"
  | "IN_PROGRESS"
  | "APPROVED"
  | "REJECTED"
  | "COMPLETED";

export interface OnboardingChecklist {
  identityVerified: boolean;
  addressProofVerified: boolean;
  bankDetailsVerified: boolean;
  statutoryFormsSigned: boolean;
  medicalFitnessVerified: boolean;
  joiningKitIssued: boolean;
}

export interface CandidateOnboardingRecord {
  id: string;
  candidateId: string;
  candidateName?: string;
  candidatePhone?: string;
  candidateTrade?: string;
  status: OnboardingStatus;
  initiatedByUserId: string | null;
  reviewedByUserId: string | null;
  reviewNotes: string | null;
  joiningDate: string;
  reportingLocation: string;
  emergencyContactName: string | null;
  emergencyContactPhone: string | null;
  emergencyContactRelation: string | null;
  bankAccountNumber: string | null;
  bankIfscCode: string | null;
  bankName: string | null;
  uanNumber: string | null;
  esicNumber: string | null;
  checklist: OnboardingChecklist;
  createdAt: string;
  updatedAt: string;
}

export interface EmployeeMasterCreationResult {
  employeeId: string;
  employeeCode: string;
  candidateId: string;
  fullName: string;
  phone: string;
  trade: string;
  employmentStatus: string;
  createdAt: string;
}

export interface OnboardingOverview {
  totalOnboarding: number;
  initiatedCount: number;
  inProgressCount: number;
  approvedCount: number;
  completedCount: number;
  rejectedCount: number;
  recentOnboarding: CandidateOnboardingRecord[];
}

// Day 15 Worksites & Deployment Foundation Types
export interface SiteRecord {
  id: string;
  clientCompanyId: string;
  clientCompanyName?: string;
  siteName: string;
  siteCode: string | null;
  description: string | null;
  address: string | null;
  latitude: number | null;
  longitude: number | null;
  geofenceRadiusMeters: number;
  punchPolicy: PunchPolicy;
  status: SiteStatus;
  createdAt: string;
  updatedAt: string;
}

export interface SiteListResult {
  sites: SiteRecord[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

// Day 16 Shifts Master Types
export interface ShiftRecord {
  id: string;
  clientCompanyId: string;
  clientCompanyName?: string;
  siteId: string | null;
  siteName?: string | null;
  shiftName: string;
  shiftCode: string | null;
  startTime: string; // 'HH:MM'
  endTime: string; // 'HH:MM'
  graceTimeMinutes: number;
  breakDurationMinutes: number;
  workingDurationMinutes: number;
  isOvernight: boolean;
  status: ShiftStatus;
  createdAt: string;
  updatedAt: string;
}

export interface ShiftListResult {
  shifts: ShiftRecord[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

// Day 15 & 16 Deployments Lifecycle Types
export interface DeploymentRecord {
  id: string;
  employeeId: string;
  employeeCode?: string;
  employeeName?: string;
  employeePhone?: string;
  clientCompanyId: string;
  clientCompanyName?: string;
  siteId: string;
  siteName?: string;
  shiftId: string | null;
  shiftName?: string | null;
  startDate: string; // YYYY-MM-DD
  endDate: string | null; // YYYY-MM-DD
  billingRatePaise: number;
  billingCycle: BillingUnit;
  trade: string;
  status: DeploymentStatus;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface DeploymentListResult {
  deployments: DeploymentRecord[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

// Day 15 & 16 Employee Master Search & History Types
export interface EmployeeRecord {
  id: string;
  employeeCode: string;
  candidateId: string | null;
  fullName: string;
  phone: string;
  email: string | null;
  dateOfBirth: string | null;
  gender: string | null;
  address: string | null;
  qualification: string | null;
  trade: string;
  experienceYears: number;
  aadhaarReference: string | null;
  panReference: string | null;
  bankAccountNumber: string | null;
  bankIfscCode: string | null;
  bankName: string | null;
  uanReference: string | null;
  esicReference: string | null;
  employmentStatus: EmploymentStatus;
  currentDeployment?: DeploymentRecord | null;
  createdAt: string;
  updatedAt: string;
}

export interface EmployeeListResult {
  employees: EmployeeRecord[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface EmployeeDeploymentTimelineItem {
  deploymentId: string;
  clientCompanyId: string;
  clientCompanyName: string;
  siteId: string;
  siteName: string;
  shiftId: string | null;
  shiftName: string | null;
  trade: string;
  startDate: string;
  endDate: string | null;
  status: DeploymentStatus;
  billingRatePaise: number;
  billingCycle: string;
  notes: string | null;
}

export interface EmployeeHistoryResponse {
  employee: EmployeeRecord;
  deployments: EmployeeDeploymentTimelineItem[];
}

// Day 17 & 18 Overtime Calculation & Approval Types
export interface OvertimeRecord {
  id: string;
  employeeId: string;
  employeeCode?: string;
  employeeName?: string;
  employeeTrade?: string;
  deploymentId: string | null;
  attendanceRecordId: string | null;
  clientCompanyId: string | null;
  clientCompanyName?: string;
  siteId: string | null;
  siteName?: string;
  shiftId: string | null;
  shiftName?: string;
  overtimeDate: string; // 'YYYY-MM-DD'
  otMinutes: number;
  otHours: number;
  hourlyRatePaise: number;
  rateMultiplier: number;
  estimatedPayPaise: number;
  status: OvertimeStatus;
  approvedByUserId: string | null;
  approvedByName?: string | null;
  approvedAt: string | null;
  rejectionReason: string | null;
  notes: string | null;
  approvalChannel: "CLIENT" | "OPS" | null;
  createdAt: string;
  updatedAt: string;
}

export interface OvertimeListResult {
  overtimeRequests: OvertimeRecord[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface OvertimeCalculationBreakdown {
  actualWorkMinutes: number;
  scheduledMinutes: number;
  breakDurationMinutes: number;
  netScheduledMinutes: number;
  rawExcessMinutes: number;
  thresholdMinutes: number;
  eligibleOtMinutes: number;
  otHours: number;
  hourlyRatePaise: number;
  rateMultiplier: number;
  estimatedPayPaise: number;
  isEligible: boolean;
  ruleApplied: string;
  reason?: string;
}

export interface OvertimeSummaryMetrics {
  totalRequests: number;
  pendingCount: number;
  approvedCount: number;
  rejectedCount: number;
  totalOtHours: number;
  totalEstimatedPayPaise: number;
}

// ==============================================================================
// Day 19–25 Attendance & Biometric Integration Domain Types
// ==============================================================================

export interface AttendanceRecord {
  id: string;
  employeeId: string;
  employeeCode?: string;
  employeeName?: string;
  employeeTrade?: string;
  deploymentId: string | null;
  clientCompanyId: string | null;
  clientCompanyName?: string;
  siteId: string | null;
  siteName?: string;
  shiftId: string | null;
  shiftName?: string;
  attendanceDate: string; // 'YYYY-MM-DD'
  status: AttendanceStatus;
  firstInTime: string | null; // ISO-8601 UTC
  lastOutTime: string | null; // ISO-8601 UTC
  totalWorkMinutes: number;
  overtimeMinutes: number;
  isLate: boolean;
  lateMinutes: number;
  isCorrected: boolean;
  correctionReason: string | null;
  correctedByUserId: string | null;
  correctedByName?: string | null;
  isPaid?: boolean;
  leaveRequestId?: string | null;
  entrySource?: "SELF" | "SUPERVISOR" | "BIOMETRIC" | "OPS_CORRECTION";
  recordedByUserId?: string | null;
  recordedByUserName?: string | null;
  totalBreakMinutes?: number;
  breakIntervals?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AttendancePunchRecord {
  id: string;
  attendanceRecordId: string | null;
  employeeId: string;
  deploymentId: string | null;
  clientCompanyId: string | null;
  siteId: string | null;
  punchType: PunchType;
  punchMethod: PunchMethod;
  punchTime: string; // Server-authoritative timestamp
  latitude: number | null;
  longitude: number | null;
  deviceInfo: string | null;
  idempotencyKey: string | null;
  verified: boolean;
  verificationDetails: string | null;
  rawPayload: string | null;
  createdAt: string;
}

export interface AttendanceListResult {
  attendanceRecords: AttendanceRecord[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface AttendanceLiveSummaryMetrics {
  totalDeployedToday: number;
  presentCount: number;
  absentCount: number;
  lateCount: number;
  onLeaveCount: number;
  attendancePercentage: number;
}

export interface BiometricDeviceRecord {
  id: string;
  clientCompanyId: string;
  clientCompanyName?: string;
  siteId: string;
  siteName?: string;
  deviceName: string;
  deviceSerial: string;
  deviceModel: string;
  ipAddress: string | null;
  status: "ACTIVE" | "INACTIVE" | "OFFLINE";
  lastHeartbeatAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface BiometricSyncLogRecord {
  id: string;
  deviceId: string;
  eventId: string;
  syncStatus: "SUCCESS" | "FAILED" | "RETRYING" | "IGNORED_DUPLICATE";
  retryCount: number;
  errorMessage: string | null;
  payloadHash: string;
  syncedAt: string;
}

export interface SiteQrToken {
  siteId: string;
  nonce: string;
  token: string;
  expiresAt: string;
}

export interface AttendanceCorrectionRecord {
  id: string;
  attendanceRecordId: string;
  employeeId: string;
  clientCompanyId: string | null;
  previousStatus: string;
  newStatus: string;
  previousWorkMinutes: number;
  newWorkMinutes: number;
  reason: string;
  correctedByUserId: string;
  createdAt: string;
}

export interface LeaveRequestRecord {
  id: string;
  employeeId: string;
  employeeName?: string;
  employeeCode?: string;
  leaveType: LeaveType;
  startDate: string;
  endDate: string;
  daysCount: number;
  isPaid: boolean;
  reason: string;
  status: LeaveStatus;
  approvedByUserId?: string | null;
  approvedByName?: string | null;
  approvedAt?: string | null;
  rejectionReason?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface LeaveBalanceRecord {
  id: string;
  employeeId: string;
  year: number;
  leaveType: LeaveType;
  allocatedDays: number;
  usedDays: number;
  pendingDays: number;
  availableDays: number;
}

export interface LeaveListResult {
  leaveRequests: LeaveRequestRecord[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export type VacancyStatus = "OPEN" | "IN_REVIEW" | "IN_PROGRESS" | "FULFILLING" | "FULFILLED" | "CANCELLED";
export type VacancyUrgency = "LOW" | "NORMAL" | "STANDARD" | "HIGH" | "CRITICAL";

export interface VacancyRequestRecord {
  id: string;
  clientCompanyId: string;
  clientCompanyName?: string;
  siteId: string;
  siteName?: string;
  trade: string;
  requiredCount: number;
  fulfilledCount: number;
  experienceYears: number | null;
  requestedStartDate: string;
  urgency: VacancyUrgency;
  status: VacancyStatus;
  notes: string | null;
  createdByUserId: string;
  createdByName?: string | null;
  matchingCandidatesCount?: number;
  createdAt: string;
  updatedAt: string;
}

export interface VacancyListResult {
  vacancyRequests: VacancyRequestRecord[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface SalaryStructureRecord {
  id: string;
  employeeId: string;
  effectiveFrom: string;
  effectiveTo?: string | null;
  baseSalaryPaise: number;
  hraPaise: number;
  conveyancePaise: number;
  specialAllowancePaise: number;
  grossSalaryPaise: number;
  pfApplicable: boolean;
  esicApplicable: boolean;
  ptApplicable: boolean;
  status: "ACTIVE" | "SUPERSEDED";
  createdAt: string;
  updatedAt: string;
}

export interface PayrollConfigurationRecord {
  id: string;
  name: string;
  payCycleStartDay: number;
  payCycleEndDay: number;
  payableDaysMode: "CALENDAR_DAYS" | "FIXED_26" | "FIXED_30";
  workHoursPerDay: number;
  otMultiplier: number;
  pfEmployeePercent: number;
  pfEmployerPercent: number;
  pfWageCeilingPaise: number;
  esicEmployeePercent: number;
  esicEmployerPercent: number;
  esicWageCeilingPaise: number;
  pfRestrictToCeiling?: boolean;
  pfEpsPercent?: number;
  pfEdliPercent?: number;
  pfAdminPercent?: number;
  esicRoundingRule?: "ROUND_UP_RUPEE" | "ROUND_HALF_UP_RUPEE" | "NEAREST_PAISE";
  esicDailyWageExemptionPaise?: number;
  isLegallyApproved?: boolean;
  legalReferenceNotes?: string | null;
  ptSlabsJson?: string | null;
  lwfSettingsJson?: string | null;
  bonusApplicable?: boolean;
  bonusPercent?: number;
  bonusWageCeilingPaise?: number;
  bonusMinWorkingDays?: number;
  isDefault?: boolean;
  updatedByUserId?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PayableDaysSummary {
  presentDays: number;
  halfDays: number;
  weeklyOffDays: number;
  holidayDays: number;
  paidLeaveDays: number;
  unpaidLeaveDays: number;
  absentDays: number;
  totalPayableDays: number;
  totalPeriodDays: number;
}

export interface EmployeeEarningsCalculation {
  employeeId: string;
  employeeCode?: string;
  fullName?: string;
  trade?: string;
  period: {
    periodMonth: number;
    periodYear: number;
    startDate: string;
    endDate: string;
    totalCalendarDays: number;
  };
  salaryStructure: {
    baseSalaryPaise: number;
    hraPaise: number;
    conveyancePaise: number;
    specialAllowancePaise: number;
    grossSalaryPaise: number;
  };
  attendanceSummary: PayableDaysSummary;
  overtime: {
    approvedClaimsCount: number;
    otHours: number;
    otPayPaise: number;
  };
  earnings: {
    basicEarnedPaise: number;
    hraEarnedPaise: number;
    conveyanceEarnedPaise: number;
    specialAllowanceEarnedPaise: number;
    subtotalGrossPaise: number;
    otPayPaise: number;
    totalGrossEarningsPaise: number;
  };
}



// ==============================================================================
// ATTENDANCE SUPERVISOR SYSTEM TYPES
// ==============================================================================

export type SupervisorAssignmentStatus = "ACTIVE" | "REVOKED" | "EXPIRED";

export interface AttendanceSupervisorAssignmentRecord {
  id: string;
  supervisorUserId: string;
  supervisorName?: string;
  supervisorEmail?: string | null;
  supervisorPhone?: string | null;
  clientCompanyId: string;
  clientCompanyName?: string;
  siteId: string;
  siteName?: string;
  shiftId: string | null;
  shiftName?: string | null;
  startDate: string; // 'YYYY-MM-DD'
  endDate: string | null; // 'YYYY-MM-DD'
  status: SupervisorAssignmentStatus;
  notes: string | null;
  assignedByUserId: string;
  assignedByName?: string;
  revokedAt: string | null;
  revocationReason: string | null;
  revokedByUserId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SupervisorAssignmentInput {
  supervisorUserId: string;
  clientCompanyId: string;
  siteId: string;
  shiftId?: string | null;
  startDate: string; // 'YYYY-MM-DD'
  endDate?: string | null; // 'YYYY-MM-DD'
  notes?: string | null;
}

export interface SupervisorAssignmentRevokeInput {
  reason: string;
}

export interface SupervisorAssignmentQueryInput {
  clientCompanyId?: string;
  siteId?: string;
  supervisorUserId?: string;
  status?: SupervisorAssignmentStatus;
  page?: number;
  limit?: number;
}

export interface SupervisorBreakInterval {
  startTime: string; // ISO-8601 UTC
  endTime: string; // ISO-8601 UTC
  reason?: string;
}

export interface SupervisorAttendanceWorkerSubmission {
  employeeId: string;
  inTime: string; // ISO-8601 UTC
  outTime: string; // ISO-8601 UTC
  status?: AttendanceStatus;
  breaks?: SupervisorBreakInterval[];
  correctionReason?: string;
}

export interface SupervisorAttendanceSubmitInput {
  siteId: string;
  shiftId?: string;
  attendanceDate: string; // 'YYYY-MM-DD'
  idempotencyKey?: string;
  records: SupervisorAttendanceWorkerSubmission[];
}

export interface SupervisorRosterWorker {
  employeeId: string;
  employeeCode: string;
  fullName: string;
  trade: string;
  deploymentId: string;
  shiftId: string | null;
  shiftName?: string | null;
  existingRecord: {
    id: string;
    status: AttendanceStatus;
    firstInTime: string | null;
    lastOutTime: string | null;
    totalWorkMinutes: number;
    totalBreakMinutes: number;
    isLate: boolean;
    entrySource: string;
    isCorrected: boolean;
  } | null;
}

export interface SupervisorRosterResult {
  site: {
    id: string;
    name: string;
    clientCompanyId: string;
    clientCompanyName: string;
  };
  shift: {
    id: string;
    name: string;
    startTime: string;
    endTime: string;
  } | null;
  attendanceDate: string;
  workers: SupervisorRosterWorker[];
}

// ==============================================================================
// DAY 33: STATUTORY PF / ESIC CALCULATION ENGINE DOMAIN TYPES
// ==============================================================================

export interface PfCalculationBreakdown {
  eligible: boolean;
  ineligibilityReason?: string | null;
  baseSalaryPaise: number;
  proRatedBasicPaise: number;
  pfWageCeilingPaise: number;
  pfWagesPaise: number;
  cappedAtCeiling: boolean;
  employeePercent: number;
  employeePaise: number;
  employerPercent: number;
  employerPaise: number;
  employerEpsPercent: number;
  employerEpsPaise: number;
  employerEpfPercent: number;
  employerEpfPaise: number;
  employerEdliPercent: number;
  employerEdliPaise: number;
  adminChargesPercent: number;
  adminChargesPaise: number;
  totalEmployerContributionPaise: number;
}

export interface EsicCalculationBreakdown {
  eligible: boolean;
  ineligibilityReason?: string | null;
  grossRemunerationPaise: number;
  grossWithoutOtPaise: number;
  esicWageCeilingPaise: number;
  esicWagesPaise: number;
  employeePercent: number;
  employeePaise: number;
  employerPercent: number;
  employerPaise: number;
  isDailyWageExempt: boolean;
  dailyWagePaise: number;
  roundingRule: "ROUND_UP_RUPEE" | "ROUND_HALF_UP_RUPEE" | "NEAREST_PAISE";
  totalContributionPaise: number;
}

export interface StatutoryCalculationRecord {
  id: string;
  payrollPeriodId: string;
  employeeId: string;
  employeeCode?: string;
  fullName?: string;
  trade?: string;
  payrollConfigId: string;
  salaryStructureId: string;
  clientCompanyId?: string | null;
  clientCompanyName?: string | null;
  periodMonth: number;
  periodYear: number;
  totalCalendarDays: number;
  totalPayableDays: number;
  basicEarnedPaise: number;
  hraEarnedPaise: number;
  conveyanceEarnedPaise: number;
  specialAllowanceEarnedPaise: number;
  otPayPaise: number;
  grossEarningsPaise: number;
  pf: PfCalculationBreakdown;
  esic: EsicCalculationBreakdown;
  pt?: PtCalculationBreakdown;
  lwf?: LwfCalculationBreakdown;
  bonus?: BonusCalculationBreakdown;
  ptPaise?: number;
  lwfEmployeePaise?: number;
  lwfEmployerPaise?: number;
  bonusPaise?: number;
  totalEmployeeDeductionsPaise: number;
  totalEmployerContributionsPaise: number;
  netSalaryPaise: number;
  status: "CALCULATED" | "FINALIZED" | "SUPERSEDED";
  calculationDetailsJson?: string | null;
  calculatedByUserId?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface StatutoryPeriodSummary {
  periodMonth: number;
  periodYear: number;
  totalEmployeesCalculated: number;
  pf: {
    totalEligibleEmployees: number;
    totalExemptEmployees: number;
    totalWagesPaise: number;
    totalEmployeePaise: number;
    totalEmployerPaise: number;
    totalEmployerEpsPaise: number;
    totalEmployerEpfPaise: number;
    totalEmployerEdliPaise: number;
    totalAdminChargesPaise: number;
  };
  esic: {
    totalEligibleEmployees: number;
    totalExemptEmployees: number;
    totalWagesPaise: number;
    totalEmployeePaise: number;
    totalEmployerPaise: number;
  };
  pt?: {
    totalEligibleEmployees: number;
    totalDeductionPaise: number;
  };
  lwf?: {
    totalEligibleEmployees: number;
    totalEmployeePaise: number;
    totalEmployerPaise: number;
  };
  bonus?: {
    totalEligibleEmployees: number;
    totalBonusPaise: number;
  };
  totalEmployeeDeductionsPaise: number;
  totalEmployerContributionsPaise: number;
  totalGrossEarningsPaise: number;
  totalNetSalaryPaise: number;
}

export interface StatutoryCalculateInput {
  periodMonth: number;
  periodYear: number;
  employeeId?: string;
  clientCompanyId?: string;
  options?: {
    forceRecalculate?: boolean;
    roundingRule?: "ROUND_UP_RUPEE" | "ROUND_HALF_UP_RUPEE" | "NEAREST_PAISE";
  };
}

// ==============================================================================
// DAY 34: PT, LWF, STATUTORY BONUS DOMAIN TYPES
// ==============================================================================

export interface PtSlabItem {
  id: string;
  minGrossPaise: number;
  maxGrossPaise: number | null; // null for unbounded max
  ptPaise: number;
  februaryPtPaise?: number; // e.g. MH Feb ₹300
  gender?: "MALE" | "FEMALE" | "ALL";
}

export interface PtStateConfig {
  state: string;
  slabs: PtSlabItem[];
  frequency?: "MONTHLY" | "HALF_YEARLY" | "ANNUALLY";
}

export interface PtCalculationBreakdown {
  eligible: boolean;
  state: string;
  grossPaise: number;
  slabApplied: PtSlabItem | null;
  ptPaise: number;
  notes?: string;
}

export interface LwfSettings {
  state: string;
  employeeContributionPaise: number;
  employerContributionPaise: number;
  frequency: "MONTHLY" | "HALF_YEARLY" | "ANNUALLY";
  contributionMonths: number[]; // e.g. [6, 12] for June and Dec
}

export interface LwfCalculationBreakdown {
  eligible: boolean;
  state: string;
  isContributionMonth: boolean;
  employeePaise: number;
  employerPaise: number;
  totalContributionPaise: number;
  notes?: string;
}

export interface BonusCalculationBreakdown {
  eligible: boolean;
  ineligibilityReason?: string | null;
  annualWorkingDays: number;
  bonusEligibleWagesPaise: number;
  bonusPercent: number;
  bonusPaise: number;
  notes?: string;
}

// ==============================================================================
// DAY 35: ADVANCES, DEDUCTIONS, NET PAY & SALARY LEDGER DOMAIN TYPES
// ==============================================================================

export type AdvanceStatus = "PENDING_APPROVAL" | "ACTIVE" | "PAUSED" | "FULLY_RECOVERED" | "CANCELLED";
export type RecoveryScheduleStatus = "SCHEDULED" | "DEDUCTED" | "SKIPPED" | "WAIVED";
export type DeductionCategory = "UNIFORM" | "PPE_SAFETY_GEAR" | "MESS_CANTEEN" | "ACCOMMODATION" | "TRANSPORT" | "DISCIPLINARY_FINE" | "OTHER";
export type DeductionStatus = "PENDING" | "APPROVED" | "APPLIED" | "REJECTED";

export interface EmployeeAdvanceRecord {
  id: string;
  employeeId: string;
  employeeCode?: string;
  employeeName?: string;
  advanceAmountPaise: number;
  disbursementDate: string;
  purpose?: string | null;
  installmentCount: number;
  installmentAmountPaise: number;
  totalRecoveredPaise: number;
  remainingBalancePaise: number;
  status: AdvanceStatus;
  approvedByUserId?: string | null;
  approvedByName?: string | null;
  notes?: string | null;
  schedules?: AdvanceRecoveryScheduleRecord[];
  createdAt: string;
  updatedAt: string;
}

export interface AdvanceRecoveryScheduleRecord {
  id: string;
  advanceId: string;
  installmentNumber: number;
  payrollPeriodId?: string | null;
  scheduledAmountPaise: number;
  recoveredAmountPaise: number;
  recoveryDate?: string | null;
  payrollRunId?: string | null;
  status: RecoveryScheduleStatus;
  createdAt: string;
  updatedAt: string;
}

export interface PayrollDeductionRecord {
  id: string;
  employeeId: string;
  employeeCode?: string;
  employeeName?: string;
  deductionCategory: DeductionCategory;
  title: string;
  amountPaise: number;
  effectivePeriodId?: string | null;
  effectiveMonth?: number | null;
  effectiveYear?: number | null;
  status: DeductionStatus;
  approvedByUserId?: string | null;
  approvedByName?: string | null;
  notes?: string | null;
  createdAt: string;
  updatedAt: string;
}

export type LedgerEntryType = "EARNING" | "STATUTORY_DEDUCTION" | "OTHER_DEDUCTION" | "EMPLOYER_CONTRIBUTION" | "NET_PAY";
export type LedgerComponentType =
  | "BASIC"
  | "HRA"
  | "CONVEYANCE"
  | "SPECIAL_ALLOWANCE"
  | "OVERTIME"
  | "BONUS"
  | "PF_EMPLOYEE"
  | "ESIC_EMPLOYEE"
  | "PT"
  | "LWF_EMPLOYEE"
  | "ADVANCE_RECOVERY"
  | "UNIFORM_DEDUCTION"
  | "MESS_DEDUCTION"
  | "OTHER_DEDUCTION"
  | "PF_EMPLOYER"
  | "ESIC_EMPLOYER"
  | "LWF_EMPLOYER"
  | "NET_PAYABLE";

export interface SalaryLedgerEntryRecord {
  id: string;
  payrollRunId: string;
  payrollPeriodId: string;
  employeeId: string;
  employeeCode?: string;
  employeeName?: string;
  clientCompanyId?: string | null;
  entryType: LedgerEntryType;
  componentType: LedgerComponentType;
  componentName: string;
  amountPaise: number;
  effectiveDate: string;
  referenceId?: string | null;
  notes?: string | null;
  createdAt: string;
}

// ==============================================================================
// DAY 36: PAYROLL RUN LIFECYCLE & VALIDATION DOMAIN TYPES
// ==============================================================================

export interface PayrollValidationIssue {
  severity: "CRITICAL" | "WARNING" | "INFO";
  code: string;
  message: string;
  employeeId?: string;
  employeeName?: string;
  details?: Record<string, any>;
}

export interface PayrollRunValidationReport {
  passed: boolean;
  totalIssues: number;
  criticalCount: number;
  warningCount: number;
  issues: PayrollValidationIssue[];
  validatedAt: string;
}

// ==============================================================================
// DAY 37: BANK TRANSFER BATCH DOMAIN TYPES
// ==============================================================================

export interface BankTransferBatchRecord {
  id: string;
  payrollRunId: string;
  batchNumber: string;
  bankCode: string;
  paymentMode: string;
  totalRecords: number;
  totalAmountPaise: number;
  fileFormat: string;
  fileContent?: string | null;
  status: "GENERATED" | "EXPORTED" | "PROCESSED" | "RECONCILED";
  generatedByUserId?: string | null;
  exportedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface BankTransferBeneficiaryItem {
  beneficiaryName: string;
  accountNumber: string;
  ifscCode: string;
  amountPaise: number;
  amountRupees: number;
  employeeCode: string;
  narration: string;
}

// ==============================================================================
// DAY 40: COMPLIANCE & LABOUR LICENCES DOMAIN TYPES
// ==============================================================================

export type LabourLicenceType = "CLRA_PRINCIPAL" | "CLRA_CONTRACTOR" | "FACTORY_ACT" | "INTERSTATE_MIGRANT" | "SHOP_ESTABLISHMENT";
export type LabourLicenceStatus = "ACTIVE" | "EXPIRING_SOON" | "EXPIRED" | "RENEWAL_SUBMITTED";

export interface LabourLicenceRecord {
  id: string;
  licenceNumber: string;
  licenceType: LabourLicenceType;
  issuingAuthority: string;
  clientCompanyId?: string | null;
  clientCompanyName?: string | null;
  siteId?: string | null;
  siteName?: string | null;
  maxWorkersPermitted: number;
  validFrom: string;
  validTo: string;
  renewalDueDate: string;
  status: LabourLicenceStatus;
  documentId?: string | null;
  notes?: string | null;
  daysUntilExpiry?: number;
  createdAt: string;
  updatedAt: string;
}

export type ComplianceTaskType = "EPF_ECR" | "ESIC_MONTHLY" | "BONUS_FORM_C" | "CLRA_RETURN" | "PT_RETURN" | "LWF_RETURN";
export type ComplianceTaskStatus = "PENDING" | "GENERATED" | "SUBMITTED" | "COMPLIED" | "OVERDUE";

export interface ComplianceTaskRecord {
  id: string;
  complianceType: ComplianceTaskType;
  title: string;
  periodMonth: number;
  periodYear: number;
  clientCompanyId?: string | null;
  clientCompanyName?: string | null;
  jurisdictionState: string;
  dueDate: string;
  status: ComplianceTaskStatus;
  totalAmountPaise: number;
  employeeCount: number;
  payrollPeriodId?: string | null;
  payrollRunId?: string | null;
  generatedFileData?: string | null;
  challanReference?: string | null;
  filedDate?: string | null;
  assignedUserId?: string | null;
  createdAt: string;
  updatedAt: string;
}

