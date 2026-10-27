import { createD1Client, D1Client } from "@vd/database";
import { Env, NotFoundError } from "./types";
import { getConfig } from "./config";
import {
  generateRequestId,
  jsonSuccess,
  handleCorsPreflight,
} from "./utils/response";
import { handleError } from "./middleware/error";
import { handleHealthCheck } from "./routes/health";
import { handleLogin, handleLogout, handleMe } from "./routes/auth";
import { handleAccessCheck, handleGetAuditLogs } from "./routes/scopes";
import {
  handleDocumentUpload,
  handleDocumentDownload,
  handleDocumentMetadata,
} from "./routes/documents";
import {
  handleEmployeeRequestOtp,
  handleEmployeeVerifyOtp,
  handleEmployeeSetupPin,
  handleEmployeeVerifyPin,
  handleEmployeePinStatus,
  handleEmployeeLogout,
} from "./routes/employee-auth";
import {
  handleListClients,
  handleCreateClient,
  handleGetClient,
  handleUpdateClient,
  handleCreateClientUser,
  handleListClientUsers,
  handleUpdateClientUserStatus,
  handleInitiatePasswordReset,
  handleCompletePasswordReset,
  handleGetClientDashboard,
} from "./routes/clients";
import {
  handleListCandidates,
  handleGetCandidate,
  handleCreateCandidate,
  handleUpdateCandidateStatus,
} from "./routes/candidates";
import {
  handleListCandidateAssessments,
  handleCreateCandidateAssessment,
  handleListCandidateInterviews,
  handleScheduleCandidateInterview,
  handleUpdateCandidateInterview,
  handleGetRecruitmentOverview,
} from "./routes/assessments";
import {
  handleStartCandidateOnboarding,
  handleGetCandidateOnboarding,
  handleUpdateOnboardingChecklist,
  handleApproveOnboarding,
  handleConvertToEmployeeMaster,
  handleGetOnboardingOverview,
} from "./routes/onboarding";
import {
  handleListSites,
  handleCreateSite,
  handleGetSite,
  handleUpdateSite,
  handleUpdateSiteStatus,
  handleListClientSites,
} from "./routes/sites";
import {
  handleListShifts,
  handleCreateShift,
  handleGetShift,
  handleUpdateShift,
  handleUpdateShiftStatus,
  handleListClientShifts,
} from "./routes/shifts";
import {
  handleListDeployments,
  handleCreateDeployment,
  handleGetDeployment,
  handleUpdateDeployment,
  handleEndDeployment,
  handleTransferDeployment,
  handleGetEmployeeDeploymentHistory,
} from "./routes/deployments";
import {
  handleListEmployees,
  handleGetEmployee,
  handleGetEmployeeProfile,
  handleGetEmployeeCurrentDeployment,
} from "./routes/employees";
import {
  handleCalculateOvertime,
  handleListOvertime,
  handleGetOvertimeSummary,
  handleGetOvertimeById,
  handleApproveOvertime,
  handleRejectOvertime,
  handleBatchApproveOvertime,
  handleGetClientOvertime,
} from "./routes/overtime";
import {
  handlePunchAttendance,
  handleUpdateClientPunchPolicy,
  handleGenerateSiteQrNonce,
  handleRegisterBiometricDevice,
  handleEnrollWorkerOnDevice,
  handleIngestBiometricPunches,
  handleListAttendance,
  handleGetAttendanceSummary,
  handleAutoMarkAbsences,
  handleCorrectAttendance,
  handleCalculateAttendanceOvertime,
  handleGetClientAttendance,
  handleGetEmployeeTodayAttendance,
  handleSyncOfflinePunches,
  handleGetEmployeeAttendanceCalendar,
} from "./routes/attendance";
import {
  handleApplyLeave,
  handleGetEmployeeLeaveBalances,
  handleListEmployeeLeaves,
  handleCancelLeave,
  handleListOpsLeaves,
  handleDecideOpsLeave,
} from "./routes/leaves";
import {
  handleCreateVacancy,
  handleListClientVacancies,
  handleListOpsVacancies,
  handleGetVacancyById,
  handleUpdateVacancyStatus,
} from "./routes/vacancies";
import {
  handleGetPayrollConfig,
  handleUpdatePayrollConfig,
  handleGetEmployeeSalaryStructure,
  handleAssignSalaryStructure,
  handleCalculateEarnings,
} from "./routes/payroll";
import {
  handleGetEligibleSupervisors,
  handleAssignSupervisor,
  handleListSupervisorAssignments,
  handleRevokeSupervisorAssignment,
  handleGetSupervisorRoster,
  handleSubmitSupervisorAttendance,
} from "./routes/supervisors";
import {
  handleCalculateStatutory,
  handleListStatutoryBreakdown,
  handleGetStatutorySummary,
} from "./routes/statutory";
import {
  handleListEmployeePayslips,
  handleGetEmployeePayslipDetails,
  handleDownloadEmployeePayslip,
} from "./routes/employee-payslips";
import {
  handleGetInstituteDashboard,
  handleListInstituteDrives,
  handleListOpsInstitutes,
  handleCreateOpsInstitute,
  handleCreateCampusDrive,
  handleGetCampusDriveDetails,
  handleUpdateCampusDrive,
  handleRegisterCandidateForDrive,
  handleUpdateRegistrationStatus,
  handleDownloadStudentRosterTemplate,
  handleUploadStudentRoster,
} from "./routes/institutes";
import {
  handleExportEmployees,
  handleExportAttendance,
  handleExportPayrollRegister,
} from "./routes/export";
import {
  handleSendNotification,
  handleListNotificationLogs,
} from "./routes/notifications";

export * from "./types";
export * from "./config";
export * from "./utils/crypto";
export * from "./utils/response";
export * from "./middleware/error";
export * from "./middleware/auth";
export * from "./middleware/rbac";
export * from "./middleware/tenant";
export * from "./services/auth.service";
export * from "./services/audit.service";
export * from "./services/scope.service";
export * from "./services/document.service";
export * from "./services/otp.service";
export * from "./services/otp-provider.service";
export * from "./services/reset-provider.service";
export * from "./services/client.service";
export * from "./services/candidate.service";
export * from "./services/site.service";
export * from "./services/shift.service";
export * from "./services/deployment.service";
export * from "./services/leave.service";
export * from "./services/vacancy.service";
export * from "./services/payroll.service";
export * from "./services/payroll-engine.service";
export * from "./services/statutory.service";
export * from "./services/supervisor.service";
export * from "./services/employee.service";
export * from "./routes/health";
export * from "./routes/auth";
export * from "./routes/scopes";
export * from "./routes/documents";
export * from "./routes/employee-auth";
export * from "./routes/clients";
export * from "./routes/candidates";
export * from "./routes/sites";
export * from "./routes/supervisors";
export * from "./routes/statutory";
export * from "./routes/shifts";
export * from "./routes/deployments";
export * from "./routes/employees";

export default {
  async fetch(request: Request, env: Env, _ctx: any): Promise<Response> {
    const requestId =
      request.headers.get("X-Request-Id") || generateRequestId();
    const origin = request.headers.get("Origin");
    const config = getConfig(env);
    const allowedOrigins = config.corsAllowedOrigins;

    // 1. CORS Preflight Handling
    if (request.method === "OPTIONS") {
      return handleCorsPreflight(request, requestId, allowedOrigins);
    }

    try {
      const url = new URL(request.url);
      const path = url.pathname;
      const method = request.method;

      // 2. Health Check
      if (
        (path === "/health" || path === "/api/v1/health") &&
        method === "GET"
      ) {
        return await handleHealthCheck(request, env, requestId, allowedOrigins);
      }

      // Initialize D1 Client
      let db: D1Client | null = null;
      if (env.DB) {
        db = createD1Client(env.DB);
      }

      // 3. Staff Authentication Routes
      if (
        (path === "/api/v1/auth/login" || path === "/api/auth/login") &&
        method === "POST"
      ) {
        if (!db) {
          throw new Error("Database service unavailable");
        }
        return await handleLogin(request, env, db, requestId, allowedOrigins);
      }

      if (
        (path === "/api/v1/auth/logout" || path === "/api/auth/logout") &&
        method === "POST"
      ) {
        if (!db) {
          throw new Error("Database service unavailable");
        }
        return await handleLogout(request, env, db, requestId, allowedOrigins);
      }

      if (
        (path === "/api/v1/auth/me" || path === "/api/auth/me") &&
        method === "GET"
      ) {
        if (!db) {
          throw new Error("Database service unavailable");
        }
        return await handleMe(request, env, db, requestId, allowedOrigins);
      }

      // 3.1 Day 7: Employee Mobile OTP Authentication Routes
      if (
        (path === "/api/v1/auth/employee/request-otp" ||
          path === "/api/auth/employee/request-otp") &&
        method === "POST"
      ) {
        if (!db) {
          throw new Error("Database service unavailable");
        }
        return await handleEmployeeRequestOtp(
          request,
          env,
          db,
          requestId,
          allowedOrigins,
        );
      }

      if (
        (path === "/api/v1/auth/employee/verify-otp" ||
          path === "/api/auth/employee/verify-otp") &&
        method === "POST"
      ) {
        if (!db) {
          throw new Error("Database service unavailable");
        }
        return await handleEmployeeVerifyOtp(
          request,
          env,
          db,
          requestId,
          allowedOrigins,
        );
      }

      if (
        (path === "/api/v1/auth/employee/setup-pin" ||
          path === "/api/auth/employee/setup-pin") &&
        method === "POST"
      ) {
        if (!db) {
          throw new Error("Database service unavailable");
        }
        return await handleEmployeeSetupPin(
          request,
          env,
          db,
          requestId,
          allowedOrigins,
        );
      }

      if (
        (path === "/api/v1/auth/employee/verify-pin" ||
          path === "/api/auth/employee/verify-pin") &&
        method === "POST"
      ) {
        if (!db) {
          throw new Error("Database service unavailable");
        }
        return await handleEmployeeVerifyPin(
          request,
          env,
          db,
          requestId,
          allowedOrigins,
        );
      }

      if (
        (path === "/api/v1/auth/employee/pin-status" ||
          path === "/api/auth/employee/pin-status") &&
        method === "GET"
      ) {
        if (!db) {
          throw new Error("Database service unavailable");
        }
        return await handleEmployeePinStatus(
          request,
          env,
          db,
          requestId,
          allowedOrigins,
        );
      }

      if (
        (path === "/api/v1/auth/employee/logout" ||
          path === "/api/auth/employee/logout") &&
        method === "POST"
      ) {
        if (!db) {
          throw new Error("Database service unavailable");
        }
        return await handleEmployeeLogout(
          request,
          env,
          db,
          requestId,
          allowedOrigins,
        );
      }

      // Day 42: Employee Mobile Profile & Current Deployment Routes
      if (
        (path === "/api/v1/employee/profile" ||
          path === "/api/employee/profile") &&
        method === "GET"
      ) {
        if (!db) throw new Error("Database service unavailable");
        return await handleGetEmployeeProfile(
          request,
          env,
          db,
          requestId,
          allowedOrigins,
        );
      }

      if (
        (path === "/api/v1/employee/current-deployment" ||
          path === "/api/employee/current-deployment") &&
        method === "GET"
      ) {
        if (!db) throw new Error("Database service unavailable");
        return await handleGetEmployeeCurrentDeployment(
          request,
          env,
          db,
          requestId,
          allowedOrigins,
        );
      }

      if (
        (path === "/api/v1/employee/attendance/today" ||
          path === "/api/employee/attendance/today" ||
          path === "/api/v1/attendance/today" ||
          path === "/api/attendance/today") &&
        method === "GET"
      ) {
        if (!db) throw new Error("Database service unavailable");
        return await handleGetEmployeeTodayAttendance(
          request,
          env,
          db,
          requestId,
          allowedOrigins,
        );
      }

      if (
        (path === "/api/v1/employee/attendance/calendar" ||
          path === "/api/employee/attendance/calendar" ||
          path === "/api/v1/employee/attendance/history" ||
          path === "/api/employee/attendance/history") &&
        method === "GET"
      ) {
        if (!db) throw new Error("Database service unavailable");
        return await handleGetEmployeeAttendanceCalendar(
          request,
          env,
          db,
          requestId,
          allowedOrigins,
        );
      }

      // 4. Day 4: Scope Verification & IDOR Protection Routes
      if (
        (path === "/api/v1/scopes/access-check" ||
          path === "/api/scopes/access-check") &&
        method === "GET"
      ) {
        if (!db) {
          throw new Error("Database service unavailable");
        }
        return await handleAccessCheck(
          request,
          env,
          db,
          requestId,
          allowedOrigins,
        );
      }

      // 5. Day 4: Protected Audit Logs Query (OPS Role Only)
      if (
        (path === "/api/v1/audit/logs" || path === "/api/audit/logs") &&
        method === "GET"
      ) {
        if (!db) {
          throw new Error("Database service unavailable");
        }
        return await handleGetAuditLogs(
          request,
          env,
          db,
          requestId,
          allowedOrigins,
        );
      }

      // 6. Day 5: Document Upload & Retrieval (Private R2)
      if (
        (path === "/api/v1/documents/upload" ||
          path === "/api/documents/upload") &&
        method === "POST"
      ) {
        if (!db) {
          throw new Error("Database service unavailable");
        }
        return await handleDocumentUpload(
          request,
          env,
          db,
          requestId,
          allowedOrigins,
        );
      }

      const docMetadataMatch = path.match(
        /^\/api(?:\/v1)?\/documents\/([^/]+)\/metadata$/,
      );
      if (docMetadataMatch && method === "GET") {
        if (!db) {
          throw new Error("Database service unavailable");
        }
        const documentId = docMetadataMatch[1]!;
        return await handleDocumentMetadata(
          request,
          env,
          db,
          documentId,
          requestId,
          allowedOrigins,
        );
      }

      const docDownloadMatch = path.match(
        /^\/api(?:\/v1)?\/documents\/([^/]+)(?:\/download)?$/,
      );
      if (docDownloadMatch && method === "GET") {
        if (!db) {
          throw new Error("Database service unavailable");
        }
        const documentId = docDownloadMatch[1]!;
        return await handleDocumentDownload(
          request,
          env,
          db,
          documentId,
          requestId,
          allowedOrigins,
        );
      }

      // 7. Day 9 & 10: Client Management & Client Portal Routes
      if (
        (path === "/api/v1/client/dashboard" || path === "/api/client/dashboard") &&
        method === "GET"
      ) {
        if (!db) {
          throw new Error("Database service unavailable");
        }
        return await handleGetClientDashboard(
          request,
          env,
          db,
          requestId,
          allowedOrigins,
        );
      }

      // Day 26: Client Portal Live Attendance Listing
      if (
        (path === "/api/v1/client/attendance" || path === "/api/client/attendance") &&
        method === "GET"
      ) {
        if (!db) {
          throw new Error("Database service unavailable");
        }
        return await handleGetClientAttendance(
          request,
          env,
          db,
          requestId,
          allowedOrigins,
        );
      }

      if (
        (path === "/api/v1/auth/reset-password" || path === "/api/auth/reset-password") &&
        method === "POST"
      ) {
        if (!db) {
          throw new Error("Database service unavailable");
        }
        return await handleCompletePasswordReset(
          request,
          env,
          db,
          requestId,
          allowedOrigins,
        );
      }

      if (
        (path === "/api/v1/clients" || path === "/api/clients") &&
        method === "GET"
      ) {
        if (!db) {
          throw new Error("Database service unavailable");
        }
        return await handleListClients(
          request,
          env,
          db,
          requestId,
          allowedOrigins,
        );
      }

      if (
        (path === "/api/v1/clients" || path === "/api/clients") &&
        method === "POST"
      ) {
        if (!db) {
          throw new Error("Database service unavailable");
        }
        return await handleCreateClient(
          request,
          env,
          db,
          requestId,
          allowedOrigins,
        );
      }

      // Day 10: Client Portal User Password Reset
      const clientUserResetMatch = path.match(
        /^\/api(?:\/v1)?\/clients\/([^/]+)\/users\/([^/]+)\/reset-password$/,
      );
      if (clientUserResetMatch && method === "POST") {
        if (!db) {
          throw new Error("Database service unavailable");
        }
        const clientId = clientUserResetMatch[1]!;
        const userId = clientUserResetMatch[2]!;
        return await handleInitiatePasswordReset(
          request,
          env,
          db,
          clientId,
          userId,
          requestId,
          allowedOrigins,
        );
      }

      // Day 10: Client Portal User Status Update
      const clientUserStatusMatch = path.match(
        /^\/api(?:\/v1)?\/clients\/([^/]+)\/users\/([^/]+)\/status$/,
      );
      if (clientUserStatusMatch && method === "PATCH") {
        if (!db) {
          throw new Error("Database service unavailable");
        }
        const clientId = clientUserStatusMatch[1]!;
        const userId = clientUserStatusMatch[2]!;
        return await handleUpdateClientUserStatus(
          request,
          env,
          db,
          clientId,
          userId,
          requestId,
          allowedOrigins,
        );
      }

      // Day 10: Client Portal Users Collection (List & Provision)
      const clientUsersMatch = path.match(/^\/api(?:\/v1)?\/clients\/([^/]+)\/users$/);
      if (clientUsersMatch) {
        const clientId = clientUsersMatch[1]!;
        if (method === "GET") {
          if (!db) {
            throw new Error("Database service unavailable");
          }
          return await handleListClientUsers(
            request,
            env,
            db,
            clientId,
            requestId,
            allowedOrigins,
          );
        }

        if (method === "POST") {
          if (!db) {
            throw new Error("Database service unavailable");
          }
          return await handleCreateClientUser(
            request,
            env,
            db,
            clientId,
            requestId,
            allowedOrigins,
          );
        }
      }

      const clientMatch = path.match(/^\/api(?:\/v1)?\/clients\/([^/]+)$/);
      if (clientMatch) {
        const clientId = clientMatch[1]!;
        if (method === "GET") {
          if (!db) {
            throw new Error("Database service unavailable");
          }
          return await handleGetClient(
            request,
            env,
            db,
            clientId,
            requestId,
            allowedOrigins,
          );
        }

        if (method === "PATCH") {
          if (!db) {
            throw new Error("Database service unavailable");
          }
          return await handleUpdateClient(
            request,
            env,
            db,
            clientId,
            requestId,
            allowedOrigins,
          );
        }
      }

      // Day 11: Candidate Sourcing & Intake Pipeline Routes
      if (
        (path === "/api/v1/candidates" || path === "/api/candidates") &&
        method === "GET"
      ) {
        if (!db) {
          throw new Error("Database service unavailable");
        }
        return await handleListCandidates(
          request,
          env,
          db,
          requestId,
          allowedOrigins,
        );
      }

      if (
        (path === "/api/v1/candidates" || path === "/api/candidates") &&
        method === "POST"
      ) {
        if (!db) {
          throw new Error("Database service unavailable");
        }
        return await handleCreateCandidate(
          request,
          env,
          db,
          requestId,
          allowedOrigins,
        );
      }

      const candidateStatusMatch = path.match(
        /^\/api(?:\/v1)?\/candidates\/([^/]+)\/status$/,
      );
      if (candidateStatusMatch && method === "PATCH") {
        if (!db) {
          throw new Error("Database service unavailable");
        }
        const candidateId = candidateStatusMatch[1]!;
        return await handleUpdateCandidateStatus(
          request,
          env,
          db,
          candidateId,
          requestId,
          allowedOrigins,
        );
      }

      const candidateDetailMatch = path.match(
        /^\/api(?:\/v1)?\/candidates\/([^/]+)$/,
      );
      if (candidateDetailMatch && method === "GET") {
        if (!db) {
          throw new Error("Database service unavailable");
        }
        const candidateId = candidateDetailMatch[1]!;
        return await handleGetCandidate(
          request,
          env,
          db,
          candidateId,
          requestId,
          allowedOrigins,
        );
      }

      // Day 13: Candidate Screening, Assessments & Interview Routes
      if (
        (path === "/api/v1/recruitment/overview" || path === "/api/recruitment/overview") &&
        method === "GET"
      ) {
        if (!db) {
          throw new Error("Database service unavailable");
        }
        return await handleGetRecruitmentOverview(
          request,
          env,
          db,
          requestId,
          allowedOrigins,
        );
      }

      const assessmentsMatch = path.match(
        /^\/api(?:\/v1)?\/candidates\/([^/]+)\/assessments$/,
      );
      if (assessmentsMatch && method === "GET") {
        if (!db) {
          throw new Error("Database service unavailable");
        }
        const candidateId = assessmentsMatch[1]!;
        return await handleListCandidateAssessments(
          request,
          env,
          db,
          candidateId,
          requestId,
          allowedOrigins,
        );
      }
      if (assessmentsMatch && method === "POST") {
        if (!db) {
          throw new Error("Database service unavailable");
        }
        const candidateId = assessmentsMatch[1]!;
        return await handleCreateCandidateAssessment(
          request,
          env,
          db,
          candidateId,
          requestId,
          allowedOrigins,
        );
      }

      const interviewsMatch = path.match(
        /^\/api(?:\/v1)?\/candidates\/([^/]+)\/interviews$/,
      );
      if (interviewsMatch && method === "GET") {
        if (!db) {
          throw new Error("Database service unavailable");
        }
        const candidateId = interviewsMatch[1]!;
        return await handleListCandidateInterviews(
          request,
          env,
          db,
          candidateId,
          requestId,
          allowedOrigins,
        );
      }
      if (interviewsMatch && method === "POST") {
        if (!db) {
          throw new Error("Database service unavailable");
        }
        const candidateId = interviewsMatch[1]!;
        return await handleScheduleCandidateInterview(
          request,
          env,
          db,
          candidateId,
          requestId,
          allowedOrigins,
        );
      }

      const interviewDetailMatch = path.match(
        /^\/api(?:\/v1)?\/candidates\/([^/]+)\/interviews\/([^/]+)$/,
      );
      if (interviewDetailMatch && method === "PATCH") {
        if (!db) {
          throw new Error("Database service unavailable");
        }
        const candidateId = interviewDetailMatch[1]!;
        const interviewId = interviewDetailMatch[2]!;
        return await handleUpdateCandidateInterview(
          request,
          env,
          db,
          candidateId,
          interviewId,
          requestId,
          allowedOrigins,
        );
      }

      // Day 14: Candidate Onboarding & Employee Master Creation Routes
      if (
        (path === "/api/v1/onboarding/overview" || path === "/api/onboarding/overview") &&
        method === "GET"
      ) {
        if (!db) {
          throw new Error("Database service unavailable");
        }
        return await handleGetOnboardingOverview(
          request,
          env,
          db,
          requestId,
          allowedOrigins,
        );
      }

      const onboardingMatch = path.match(
        /^\/api(?:\/v1)?\/candidates\/([^/]+)\/onboarding$/,
      );
      if (onboardingMatch && method === "POST") {
        if (!db) {
          throw new Error("Database service unavailable");
        }
        const candidateId = onboardingMatch[1]!;
        return await handleStartCandidateOnboarding(
          request,
          env,
          db,
          candidateId,
          requestId,
          allowedOrigins,
        );
      }
      if (onboardingMatch && method === "GET") {
        if (!db) {
          throw new Error("Database service unavailable");
        }
        const candidateId = onboardingMatch[1]!;
        return await handleGetCandidateOnboarding(
          request,
          env,
          db,
          candidateId,
          requestId,
          allowedOrigins,
        );
      }

      const onboardingChecklistMatch = path.match(
        /^\/api(?:\/v1)?\/candidates\/([^/]+)\/onboarding\/checklist$/,
      );
      if (onboardingChecklistMatch && method === "PATCH") {
        if (!db) {
          throw new Error("Database service unavailable");
        }
        const candidateId = onboardingChecklistMatch[1]!;
        return await handleUpdateOnboardingChecklist(
          request,
          env,
          db,
          candidateId,
          requestId,
          allowedOrigins,
        );
      }

      const onboardingApproveMatch = path.match(
        /^\/api(?:\/v1)?\/candidates\/([^/]+)\/onboarding\/approve$/,
      );
      if (onboardingApproveMatch && method === "POST") {
        if (!db) {
          throw new Error("Database service unavailable");
        }
        const candidateId = onboardingApproveMatch[1]!;
        return await handleApproveOnboarding(
          request,
          env,
          db,
          candidateId,
          requestId,
          allowedOrigins,
        );
      }

      const convertEmployeeMatch = path.match(
        /^\/api(?:\/v1)?\/candidates\/([^/]+)\/onboarding\/convert-to-employee$/,
      );
      if (convertEmployeeMatch && method === "POST") {
        if (!db) {
          throw new Error("Database service unavailable");
        }
        const candidateId = convertEmployeeMatch[1]!;
        return await handleConvertToEmployeeMaster(
          request,
          env,
          db,
          candidateId,
          requestId,
          allowedOrigins,
        );
      }

      // Day 15: Client Worksites & Geofencing Routes
      const clientSitesMatch = path.match(
        /^\/api(?:\/v1)?\/clients\/([^/]+)\/sites$/,
      );
      if (clientSitesMatch && method === "GET") {
        if (!db) throw new Error("Database service unavailable");
        const clientId = clientSitesMatch[1]!;
        return await handleListClientSites(
          request,
          env,
          db,
          clientId,
          requestId,
          allowedOrigins,
        );
      }

      const clientShiftsMatch = path.match(
        /^\/api(?:\/v1)?\/clients\/([^/]+)\/shifts$/,
      );
      if (clientShiftsMatch && method === "GET") {
        if (!db) throw new Error("Database service unavailable");
        const clientId = clientShiftsMatch[1]!;
        return await handleListClientShifts(
          request,
          env,
          db,
          clientId,
          requestId,
          allowedOrigins,
        );
      }

      if (
        (path === "/api/v1/sites" || path === "/api/sites") &&
        method === "GET"
      ) {
        if (!db) throw new Error("Database service unavailable");
        return await handleListSites(request, env, db, requestId, allowedOrigins);
      }

      if (
        (path === "/api/v1/sites" || path === "/api/sites") &&
        method === "POST"
      ) {
        if (!db) throw new Error("Database service unavailable");
        return await handleCreateSite(request, env, db, requestId, allowedOrigins);
      }

      const siteStatusMatch = path.match(
        /^\/api(?:\/v1)?\/sites\/([^/]+)\/status$/,
      );
      if (siteStatusMatch && method === "PATCH") {
        if (!db) throw new Error("Database service unavailable");
        const siteId = siteStatusMatch[1]!;
        return await handleUpdateSiteStatus(
          request,
          env,
          db,
          siteId,
          requestId,
          allowedOrigins,
        );
      }

      const siteDetailMatch = path.match(
        /^\/api(?:\/v1)?\/sites\/([^/]+)$/,
      );
      if (siteDetailMatch && method === "GET") {
        if (!db) throw new Error("Database service unavailable");
        const siteId = siteDetailMatch[1]!;
        return await handleGetSite(request, env, db, siteId, requestId, allowedOrigins);
      }

      if (siteDetailMatch && method === "PATCH") {
        if (!db) throw new Error("Database service unavailable");
        const siteId = siteDetailMatch[1]!;
        return await handleUpdateSite(
          request,
          env,
          db,
          siteId,
          requestId,
          allowedOrigins,
        );
      }

      // Day 16: Work Shifts Master Routes
      if (
        (path === "/api/v1/shifts" || path === "/api/shifts") &&
        method === "GET"
      ) {
        if (!db) throw new Error("Database service unavailable");
        return await handleListShifts(request, env, db, requestId, allowedOrigins);
      }

      if (
        (path === "/api/v1/shifts" || path === "/api/shifts") &&
        method === "POST"
      ) {
        if (!db) throw new Error("Database service unavailable");
        return await handleCreateShift(
          request,
          env,
          db,
          requestId,
          allowedOrigins,
        );
      }

      const shiftStatusMatch = path.match(
        /^\/api(?:\/v1)?\/shifts\/([^/]+)\/status$/,
      );
      if (shiftStatusMatch && method === "PATCH") {
        if (!db) throw new Error("Database service unavailable");
        const shiftId = shiftStatusMatch[1]!;
        return await handleUpdateShiftStatus(
          request,
          env,
          db,
          shiftId,
          requestId,
          allowedOrigins,
        );
      }

      const shiftDetailMatch = path.match(
        /^\/api(?:\/v1)?\/shifts\/([^/]+)$/,
      );
      if (shiftDetailMatch && method === "GET") {
        if (!db) throw new Error("Database service unavailable");
        const shiftId = shiftDetailMatch[1]!;
        return await handleGetShift(
          request,
          env,
          db,
          shiftId,
          requestId,
          allowedOrigins,
        );
      }

      if (shiftDetailMatch && method === "PATCH") {
        if (!db) throw new Error("Database service unavailable");
        const shiftId = shiftDetailMatch[1]!;
        return await handleUpdateShift(
          request,
          env,
          db,
          shiftId,
          requestId,
          allowedOrigins,
        );
      }

      // Day 15 & Day 16: Deployments Lifecycle & Client Portal Workers Routes
      if (
        (path === "/api/v1/deployments" ||
          path === "/api/deployments" ||
          path === "/api/v1/client/workers" ||
          path === "/api/client/workers") &&
        method === "GET"
      ) {
        if (!db) throw new Error("Database service unavailable");
        return await handleListDeployments(
          request,
          env,
          db,
          requestId,
          allowedOrigins,
        );
      }

      if (
        (path === "/api/v1/deployments" || path === "/api/deployments") &&
        method === "POST"
      ) {
        if (!db) throw new Error("Database service unavailable");
        return await handleCreateDeployment(
          request,
          env,
          db,
          requestId,
          allowedOrigins,
        );
      }

      const deploymentEndMatch = path.match(
        /^\/api(?:\/v1)?\/deployments\/([^/]+)\/end$/,
      );
      if (deploymentEndMatch && method === "POST") {
        if (!db) throw new Error("Database service unavailable");
        const deploymentId = deploymentEndMatch[1]!;
        return await handleEndDeployment(
          request,
          env,
          db,
          deploymentId,
          requestId,
          allowedOrigins,
        );
      }

      const deploymentTransferMatch = path.match(
        /^\/api(?:\/v1)?\/deployments\/([^/]+)\/transfer$/,
      );
      if (deploymentTransferMatch && method === "POST") {
        if (!db) throw new Error("Database service unavailable");
        const deploymentId = deploymentTransferMatch[1]!;
        return await handleTransferDeployment(
          request,
          env,
          db,
          deploymentId,
          requestId,
          allowedOrigins,
        );
      }

      const deploymentDetailMatch = path.match(
        /^\/api(?:\/v1)?\/deployments\/([^/]+)$/,
      );
      if (deploymentDetailMatch && method === "GET") {
        if (!db) throw new Error("Database service unavailable");
        const deploymentId = deploymentDetailMatch[1]!;
        return await handleGetDeployment(
          request,
          env,
          db,
          deploymentId,
          requestId,
          allowedOrigins,
        );
      }

      if (deploymentDetailMatch && method === "PATCH") {
        if (!db) throw new Error("Database service unavailable");
        const deploymentId = deploymentDetailMatch[1]!;
        return await handleUpdateDeployment(
          request,
          env,
          db,
          deploymentId,
          requestId,
          allowedOrigins,
        );
      }

      // Day 15 & Day 16: Employee Master & Deployment History Routes
      const employeeDeploymentsMatch = path.match(
        /^\/api(?:\/v1)?\/employees\/([^/]+)\/(?:deployments|history)$/,
      );
      if (employeeDeploymentsMatch && method === "GET") {
        if (!db) throw new Error("Database service unavailable");
        const employeeId = employeeDeploymentsMatch[1]!;
        return await handleGetEmployeeDeploymentHistory(
          request,
          env,
          db,
          employeeId,
          requestId,
          allowedOrigins,
        );
      }

      const employeeDetailMatch = path.match(
        /^\/api(?:\/v1)?\/employees\/([^/]+)$/,
      );
      if (employeeDetailMatch && method === "GET") {
        if (!db) throw new Error("Database service unavailable");
        const employeeId = employeeDetailMatch[1]!;
        return await handleGetEmployee(
          request,
          env,
          db,
          employeeId,
          requestId,
          allowedOrigins,
        );
      }

      if (
        (path === "/api/v1/employees" || path === "/api/employees") &&
        method === "GET"
      ) {
        if (!db) throw new Error("Database service unavailable");
        return await handleListEmployees(
          request,
          env,
          db,
          requestId,
          allowedOrigins,
        );
      }

      // Day 17 & Day 18: Overtime Calculation & Approval Routes
      if (
        (path === "/api/v1/overtime/calculate" || path === "/api/overtime/calculate") &&
        method === "POST"
      ) {
        if (!db) throw new Error("Database service unavailable");
        return await handleCalculateOvertime(request, env, db, requestId, allowedOrigins);
      }

      if (
        (path === "/api/v1/overtime/summary" || path === "/api/overtime/summary") &&
        method === "GET"
      ) {
        if (!db) throw new Error("Database service unavailable");
        return await handleGetOvertimeSummary(request, env, db, requestId, allowedOrigins);
      }

      if (
        (path === "/api/v1/overtime/batch-approve" || path === "/api/overtime/batch-approve") &&
        method === "POST"
      ) {
        if (!db) throw new Error("Database service unavailable");
        return await handleBatchApproveOvertime(request, env, db, requestId, allowedOrigins);
      }

      if (
        (path === "/api/v1/client/overtime" || path === "/api/client/overtime") &&
        method === "GET"
      ) {
        if (!db) throw new Error("Database service unavailable");
        return await handleGetClientOvertime(request, env, db, requestId, allowedOrigins);
      }

      const overtimeApproveMatch = path.match(
        /^\/api(?:\/v1)?\/overtime\/([^/]+)\/approve$/,
      );
      if (overtimeApproveMatch && (method === "POST" || method === "PATCH")) {
        if (!db) throw new Error("Database service unavailable");
        const overtimeId = overtimeApproveMatch[1]!;
        return await handleApproveOvertime(request, env, db, requestId, overtimeId, allowedOrigins);
      }

      const overtimeRejectMatch = path.match(
        /^\/api(?:\/v1)?\/overtime\/([^/]+)\/reject$/,
      );
      if (overtimeRejectMatch && (method === "POST" || method === "PATCH")) {
        if (!db) throw new Error("Database service unavailable");
        const overtimeId = overtimeRejectMatch[1]!;
        return await handleRejectOvertime(request, env, db, requestId, overtimeId, allowedOrigins);
      }

      const overtimeDetailMatch = path.match(
        /^\/api(?:\/v1)?\/overtime\/([^/]+)$/,
      );
      if (overtimeDetailMatch && method === "GET") {
        if (!db) throw new Error("Database service unavailable");
        const overtimeId = overtimeDetailMatch[1]!;
        return await handleGetOvertimeById(request, env, db, requestId, overtimeId, allowedOrigins);
      }

      if (
        (path === "/api/v1/overtime" || path === "/api/overtime") &&
        method === "GET"
      ) {
        if (!db) throw new Error("Database service unavailable");
        return await handleListOvertime(request, env, db, requestId, allowedOrigins);
      }

      // Day 19–25: Attendance & Biometric Integration Routes
      if (
        (path === "/api/v1/attendance/punch" || path === "/api/attendance/punch") &&
        method === "POST"
      ) {
        if (!db) throw new Error("Database service unavailable");
        return await handlePunchAttendance(request, env, db, requestId, allowedOrigins);
      }

      if (
        (path === "/api/v1/attendance/sync-offline" || path === "/api/attendance/sync-offline") &&
        method === "POST"
      ) {
        if (!db) throw new Error("Database service unavailable");
        return await handleSyncOfflinePunches(request, env, db, requestId, allowedOrigins);
      }

      const clientPunchPolicyMatch = path.match(
        /^\/api(?:\/v1)?\/clients\/([^/]+)\/punch-policy$/,
      );
      if (clientPunchPolicyMatch && (method === "PATCH" || method === "PUT")) {
        if (!db) throw new Error("Database service unavailable");
        const clientCompanyId = clientPunchPolicyMatch[1]!;
        return await handleUpdateClientPunchPolicy(request, env, db, requestId, clientCompanyId, allowedOrigins);
      }

      const siteQrNonceMatch = path.match(
        /^\/api(?:\/v1)?\/sites\/([^/]+)\/qr-nonce$/,
      );
      if (siteQrNonceMatch && method === "POST") {
        if (!db) throw new Error("Database service unavailable");
        const siteId = siteQrNonceMatch[1]!;
        return await handleGenerateSiteQrNonce(request, env, db, requestId, siteId, allowedOrigins);
      }

      if (
        (path === "/api/v1/biometric/devices" || path === "/api/biometric/devices") &&
        method === "POST"
      ) {
        if (!db) throw new Error("Database service unavailable");
        return await handleRegisterBiometricDevice(request, env, db, requestId, allowedOrigins);
      }

      const deviceEnrollMatch = path.match(
        /^\/api(?:\/v1)?\/biometric\/devices\/([^/]+)\/enroll$/,
      );
      if (deviceEnrollMatch && method === "POST") {
        if (!db) throw new Error("Database service unavailable");
        const deviceId = deviceEnrollMatch[1]!;
        return await handleEnrollWorkerOnDevice(request, env, db, requestId, deviceId, allowedOrigins);
      }

      if (
        (path === "/api/v1/biometric/ingest" || path === "/api/biometric/ingest") &&
        method === "POST"
      ) {
        if (!db) throw new Error("Database service unavailable");
        return await handleIngestBiometricPunches(request, env, db, requestId, allowedOrigins);
      }

      if (
        (path === "/api/v1/attendance/summary" || path === "/api/attendance/summary") &&
        method === "GET"
      ) {
        if (!db) throw new Error("Database service unavailable");
        return await handleGetAttendanceSummary(request, env, db, requestId, allowedOrigins);
      }

      if (
        (path === "/api/v1/attendance/auto-mark-absences" || path === "/api/attendance/auto-mark-absences") &&
        method === "POST"
      ) {
        if (!db) throw new Error("Database service unavailable");
        return await handleAutoMarkAbsences(request, env, db, requestId, allowedOrigins);
      }

      const attendanceCorrectMatch = path.match(
        /^\/api(?:\/v1)?\/attendance\/([^/]+)\/correct$/,
      );
      if (attendanceCorrectMatch && (method === "POST" || method === "PATCH")) {
        if (!db) throw new Error("Database service unavailable");
        const recordId = attendanceCorrectMatch[1]!;
        return await handleCorrectAttendance(request, env, db, requestId, recordId, allowedOrigins);
      }

      const attendanceOvertimeMatch = path.match(
        /^\/api(?:\/v1)?\/attendance\/([^/]+)\/calculate-overtime$/,
      );
      if (attendanceOvertimeMatch && method === "POST") {
        if (!db) throw new Error("Database service unavailable");
        const recordId = attendanceOvertimeMatch[1]!;
        return await handleCalculateAttendanceOvertime(request, env, db, requestId, recordId, allowedOrigins);
      }

      if (
        (path === "/api/v1/attendance" || path === "/api/attendance") &&
        method === "GET"
      ) {
        if (!db) throw new Error("Database service unavailable");
        return await handleListAttendance(request, env, db, requestId, allowedOrigins);
      }

      // Day 28 & 29: Leave Management Routes
      if (
        (path === "/api/v1/leaves/apply" ||
          path === "/api/leaves/apply" ||
          path === "/api/v1/employee/leaves/apply") &&
        method === "POST"
      ) {
        if (!db) throw new Error("Database service unavailable");
        return await handleApplyLeave(request, env, db, requestId, allowedOrigins);
      }

      if (
        (path === "/api/v1/employee/leave-balances" ||
          path === "/api/employee/leave-balances") &&
        method === "GET"
      ) {
        if (!db) throw new Error("Database service unavailable");
        return await handleGetEmployeeLeaveBalances(request, env, db, requestId, allowedOrigins);
      }

      if (
        (path === "/api/v1/employee/leaves" || path === "/api/employee/leaves") &&
        method === "GET"
      ) {
        if (!db) throw new Error("Database service unavailable");
        return await handleListEmployeeLeaves(request, env, db, requestId, allowedOrigins);
      }

      const cancelLeaveMatch = path.match(/^\/api(?:\/v1)?\/employee\/leaves\/([^/]+)\/cancel$/);
      if (cancelLeaveMatch && method === "POST") {
        if (!db) throw new Error("Database service unavailable");
        const leaveId = cancelLeaveMatch[1]!;
        return await handleCancelLeave(request, env, db, requestId, leaveId, allowedOrigins);
      }

      if (
        (path === "/api/v1/ops/leaves" || path === "/api/ops/leaves") &&
        method === "GET"
      ) {
        if (!db) throw new Error("Database service unavailable");
        return await handleListOpsLeaves(request, env, db, requestId, allowedOrigins);
      }

      const decideLeaveMatch = path.match(/^\/api(?:\/v1)?\/ops\/leaves\/([^/]+)\/decide$/);
      if (decideLeaveMatch && method === "POST") {
        if (!db) throw new Error("Database service unavailable");
        const leaveId = decideLeaveMatch[1]!;
        return await handleDecideOpsLeave(request, env, db, requestId, leaveId, allowedOrigins);
      }

      // Day 30: Client Portal Vacancy Requests & Operations Vacancy Inbox
      if (
        (path === "/api/v1/client/vacancies" || path === "/api/client/vacancies") &&
        method === "POST"
      ) {
        if (!db) throw new Error("Database service unavailable");
        return await handleCreateVacancy(request, env, db, requestId, allowedOrigins);
      }

      if (
        (path === "/api/v1/client/vacancies" || path === "/api/client/vacancies") &&
        method === "GET"
      ) {
        if (!db) throw new Error("Database service unavailable");
        return await handleListClientVacancies(request, env, db, requestId, allowedOrigins);
      }

      if (
        (path === "/api/v1/ops/vacancies" || path === "/api/ops/vacancies") &&
        method === "GET"
      ) {
        if (!db) throw new Error("Database service unavailable");
        return await handleListOpsVacancies(request, env, db, requestId, allowedOrigins);
      }

      if (
        (path === "/api/v1/ops/vacancies" || path === "/api/ops/vacancies") &&
        method === "POST"
      ) {
        if (!db) throw new Error("Database service unavailable");
        return await handleCreateVacancy(request, env, db, requestId, allowedOrigins);
      }

      const vacancyStatusMatch = path.match(/^\/api(?:\/v1)?\/ops\/vacancies\/([^/]+)\/status$/);
      if (vacancyStatusMatch && (method === "PATCH" || method === "POST")) {
        if (!db) throw new Error("Database service unavailable");
        const vacancyId = vacancyStatusMatch[1]!;
        return await handleUpdateVacancyStatus(request, env, db, requestId, vacancyId, allowedOrigins);
      }

      const getVacancyMatch = path.match(/^\/api(?:\/v1)?\/(?:ops|client|vacancies)\/vacancies\/([^/]+)$/) ||
                              path.match(/^\/api(?:\/v1)?\/vacancies\/([^/]+)$/);
      if (getVacancyMatch && method === "GET") {
        if (!db) throw new Error("Database service unavailable");
        const vacancyId = getVacancyMatch[1]!;
        return await handleGetVacancyById(request, env, db, requestId, vacancyId, allowedOrigins);
      }

      // Day 31: Editable Payroll Configuration & Salary Structure
      if (
        (path === "/api/v1/ops/payroll/config" || path === "/api/ops/payroll/config") &&
        method === "GET"
      ) {
        if (!db) throw new Error("Database service unavailable");
        return await handleGetPayrollConfig(request, env, db, requestId, allowedOrigins);
      }

      if (
        (path === "/api/v1/ops/payroll/config" || path === "/api/ops/payroll/config") &&
        (method === "PUT" || method === "PATCH" || method === "POST")
      ) {
        if (!db) throw new Error("Database service unavailable");
        return await handleUpdatePayrollConfig(request, env, db, requestId, allowedOrigins);
      }

      // Day 32: Payroll Payable-Days Engine & Gross Salary Plus Approved Overtime
      if (
        (path === "/api/v1/ops/payroll/calculate-earnings" ||
          path === "/api/ops/payroll/calculate-earnings" ||
          path === "/api/v1/ops/payroll/preview-earnings") &&
        (method === "POST" || method === "GET")
      ) {
        if (!db) throw new Error("Database service unavailable");
        return await handleCalculateEarnings(request, env, db, requestId, allowedOrigins);
      }

      const salaryStructureMatch = path.match(/^\/api(?:\/v1)?\/employees\/([^/]+)\/salary-structure$/);
      if (salaryStructureMatch) {
        if (!db) throw new Error("Database service unavailable");
        const employeeId = salaryStructureMatch[1]!;
        if (method === "GET") {
          return await handleGetEmployeeSalaryStructure(request, env, db, requestId, employeeId, allowedOrigins);
        }
        if (method === "POST" || method === "PUT") {
          return await handleAssignSalaryStructure(request, env, db, requestId, employeeId, allowedOrigins);
        }
      }

      // Day 33: Statutory PF & ESIC Calculation Engine Routes
      if (
        (path === "/api/v1/ops/payroll/statutory/calculate" ||
          path === "/api/ops/payroll/statutory/calculate" ||
          path === "/api/v1/ops/payroll/calculate-statutory") &&
        method === "POST"
      ) {
        if (!db) throw new Error("Database service unavailable");
        return await handleCalculateStatutory(request, env, db, requestId, allowedOrigins);
      }

      if (
        (path === "/api/v1/ops/payroll/statutory/breakdown" ||
          path === "/api/ops/payroll/statutory/breakdown" ||
          path === "/api/v1/client/compliance" ||
          path === "/api/client/compliance") &&
        method === "GET"
      ) {
        if (!db) throw new Error("Database service unavailable");
        return await handleListStatutoryBreakdown(request, env, db, requestId, allowedOrigins);
      }

      if (
        (path === "/api/v1/ops/payroll/statutory/summary" ||
          path === "/api/ops/payroll/statutory/summary") &&
        method === "GET"
      ) {
        if (!db) throw new Error("Database service unavailable");
        return await handleGetStatutorySummary(request, env, db, requestId, allowedOrigins);
      }

      // Attendance Supervisor System Milestone Routes
      if (
        (path === "/api/v1/ops/supervisors/eligible" || path === "/api/ops/supervisors/eligible") &&
        method === "GET"
      ) {
        if (!db) throw new Error("Database service unavailable");
        return await handleGetEligibleSupervisors(request, env, db, requestId, allowedOrigins);
      }

      if (
        (path === "/api/v1/ops/supervisors/assign" || path === "/api/ops/supervisors/assign" || path === "/api/v1/ops/supervisors" || path === "/api/ops/supervisors") &&
        method === "POST"
      ) {
        if (!db) throw new Error("Database service unavailable");
        return await handleAssignSupervisor(request, env, db, requestId, allowedOrigins);
      }

      if (
        (path === "/api/v1/ops/supervisors/assignments" || path === "/api/ops/supervisors/assignments" || path === "/api/v1/ops/supervisors" || path === "/api/ops/supervisors") &&
        method === "GET"
      ) {
        if (!db) throw new Error("Database service unavailable");
        return await handleListSupervisorAssignments(request, env, db, requestId, allowedOrigins);
      }

      const revokeSupervisorMatch = path.match(/^\/api(?:\/v1)?\/ops\/supervisors\/assignments\/([^/]+)\/revoke$/);
      if (revokeSupervisorMatch && method === "POST") {
        if (!db) throw new Error("Database service unavailable");
        const assignmentId = revokeSupervisorMatch[1]!;
        return await handleRevokeSupervisorAssignment(request, env, db, requestId, assignmentId, allowedOrigins);
      }

      if (
        (path === "/api/v1/supervisor/roster" || path === "/api/supervisor/roster") &&
        method === "GET"
      ) {
        if (!db) throw new Error("Database service unavailable");
        return await handleGetSupervisorRoster(request, env, db, requestId, allowedOrigins);
      }

      if (
        (path === "/api/v1/supervisor/attendance/submit" ||
          path === "/api/supervisor/attendance/submit" ||
          path === "/api/v1/supervisor/attendance" ||
          path === "/api/supervisor/attendance") &&
        method === "POST"
      ) {
        if (!db) throw new Error("Database service unavailable");
        return await handleSubmitSupervisorAttendance(request, env, db, requestId, allowedOrigins);
      }

      // Day 47: Mobile Payslip Viewing & PDF Download Routes
      if (
        (path === "/api/v1/employee/payslips" || path === "/api/employee/payslips") &&
        method === "GET"
      ) {
        if (!db) throw new Error("Database service unavailable");
        return await handleListEmployeePayslips(request, env, db, requestId, allowedOrigins);
      }

      const payslipDownloadMatch = path.match(/^\/api(?:\/v1)?\/employee\/payslips\/([^/]+)\/download$/);
      if (payslipDownloadMatch && method === "GET") {
        if (!db) throw new Error("Database service unavailable");
        const payslipId = payslipDownloadMatch[1]!;
        return await handleDownloadEmployeePayslip(request, env, db, requestId, payslipId, allowedOrigins);
      }

      const payslipDetailMatch = path.match(/^\/api(?:\/v1)?\/employee\/payslips\/([^/]+)$/);
      if (payslipDetailMatch && method === "GET") {
        if (!db) throw new Error("Database service unavailable");
        const payslipId = payslipDetailMatch[1]!;
        return await handleGetEmployeePayslipDetails(request, env, db, requestId, payslipId, allowedOrigins);
      }

      // Day 48: Institute Portal Authentication & Partner Dashboard Routes
      if (
        (path === "/api/v1/institute/dashboard" || path === "/api/institute/dashboard") &&
        method === "GET"
      ) {
        if (!db) throw new Error("Database service unavailable");
        return await handleGetInstituteDashboard(request, env, db, requestId, allowedOrigins);
      }

      if (
        (path === "/api/v1/institute/drives" || path === "/api/institute/drives") &&
        method === "GET"
      ) {
        if (!db) throw new Error("Database service unavailable");
        return await handleListInstituteDrives(request, env, db, requestId, allowedOrigins);
      }

      if (
        (path === "/api/v1/institute/drives" || path === "/api/institute/drives") &&
        method === "POST"
      ) {
        if (!db) throw new Error("Database service unavailable");
        return await handleCreateCampusDrive(request, env, db, requestId, allowedOrigins);
      }

      if (
        (path === "/api/v1/institute/template/students" || path === "/api/institute/template/students") &&
        method === "GET"
      ) {
        if (!db) throw new Error("Database service unavailable");
        return await handleDownloadStudentRosterTemplate(request, env, db, requestId, allowedOrigins);
      }

      const driveUploadMatch = path.match(/^\/api(?:\/v1)?\/institute\/drives\/([a-zA-Z0-9_-]+)\/upload-roster$/);
      if (driveUploadMatch && method === "POST") {
        if (!db) throw new Error("Database service unavailable");
        const driveId = driveUploadMatch[1]!;
        return await handleUploadStudentRoster(request, env, db, requestId, driveId, allowedOrigins);
      }

      const driveRegMatch = path.match(/^\/api(?:\/v1)?\/institute\/drives\/([a-zA-Z0-9_-]+)\/register$/);
      if (driveRegMatch && method === "POST") {
        if (!db) throw new Error("Database service unavailable");
        const driveId = driveRegMatch[1]!;
        return await handleRegisterCandidateForDrive(request, env, db, requestId, driveId, allowedOrigins);
      }

      const driveDetailMatch = path.match(/^\/api(?:\/v1)?\/institute\/drives\/([a-zA-Z0-9_-]+)$/);
      if (driveDetailMatch) {
        if (!db) throw new Error("Database service unavailable");
        const driveId = driveDetailMatch[1]!;
        if (method === "GET") {
          return await handleGetCampusDriveDetails(request, env, db, requestId, driveId, allowedOrigins);
        }
        if (method === "PATCH") {
          return await handleUpdateCampusDrive(request, env, db, requestId, driveId, allowedOrigins);
        }
      }

      const regStatusMatch = path.match(/^\/api(?:\/v1)?\/institute\/registrations\/([a-zA-Z0-9_-]+)$/);
      if (regStatusMatch && method === "PATCH") {
        if (!db) throw new Error("Database service unavailable");
        const registrationId = regStatusMatch[1]!;
        return await handleUpdateRegistrationStatus(request, env, db, requestId, registrationId, allowedOrigins);
      }

      if (
        (path === "/api/v1/ops/institutes" || path === "/api/ops/institutes") &&
        method === "GET"
      ) {
        if (!db) throw new Error("Database service unavailable");
        return await handleListOpsInstitutes(request, env, db, requestId, allowedOrigins);
      }

      if (
        (path === "/api/v1/ops/institutes" || path === "/api/ops/institutes") &&
        method === "POST"
      ) {
        if (!db) throw new Error("Database service unavailable");
        return await handleCreateOpsInstitute(request, env, db, requestId, allowedOrigins);
      }

      // Day 52: Bulk Data Import / Export Utilities Routes
      if (
        (path === "/api/v1/ops/export/employees" || path === "/api/ops/export/employees") &&
        method === "GET"
      ) {
        if (!db) throw new Error("Database service unavailable");
        return await handleExportEmployees(request, env, db, requestId, allowedOrigins);
      }

      if (
        (path === "/api/v1/ops/export/attendance" ||
          path === "/api/ops/export/attendance" ||
          path === "/api/v1/client/export/attendance" ||
          path === "/api/client/export/attendance") &&
        method === "GET"
      ) {
        if (!db) throw new Error("Database service unavailable");
        return await handleExportAttendance(request, env, db, requestId, allowedOrigins);
      }

      if (
        (path === "/api/v1/ops/export/payroll" || path === "/api/ops/export/payroll") &&
        method === "GET"
      ) {
        if (!db) throw new Error("Database service unavailable");
        return await handleExportPayrollRegister(request, env, db, requestId, allowedOrigins);
      }

      // Day 53: Notification Engine (SMS, WhatsApp, Email Alerts)
      if (
        (path === "/api/v1/notifications/send" || path === "/api/notifications/send") &&
        method === "POST"
      ) {
        if (!db) throw new Error("Database service unavailable");
        return await handleSendNotification(request, env, db, requestId, allowedOrigins);
      }

      if (
        (path === "/api/v1/notifications/logs" || path === "/api/notifications/logs") &&
        method === "GET"
      ) {
        if (!db) throw new Error("Database service unavailable");
        return await handleListNotificationLogs(request, env, db, requestId, allowedOrigins);
      }

      // 8. API Root Info
      if (
        (path === "/" || path === "/api" || path === "/api/v1") &&
        method === "GET"
      ) {
        return jsonSuccess(
          {
            name: "VD Workforce Backend API",
            environment: config.environment,
            version: config.apiVersion,
            status: "active",
            documentation: "/docs",
          },
          requestId,
          200,
          { "Cache-Control": "public, max-age=300" },
          origin,
          allowedOrigins,
        );
      }

      // 7. Route Not Found
      throw new NotFoundError(`Cannot ${method} ${path}`);
    } catch (error: unknown) {
      return handleError(error, requestId, origin, allowedOrigins);
    }
  },
};
