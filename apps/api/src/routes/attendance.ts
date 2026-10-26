/**
 * VD Workforce - Attendance & Biometric Integration Route Handlers
 * Days 19–25 Implementation:
 * - POST /api/v1/attendance/punch
 * - PATCH /api/v1/clients/:id/punch-policy
 * - POST /api/v1/sites/:id/qr-nonce
 * - POST /api/v1/biometric/devices
 * - POST /api/v1/biometric/devices/:id/enroll
 * - POST /api/v1/biometric/ingest
 * - GET /api/v1/attendance
 * - GET /api/v1/attendance/summary
 * - POST /api/v1/attendance/auto-mark-absences
 * - POST /api/v1/attendance/:id/correct
 * - POST /api/v1/attendance/:id/calculate-overtime
 */

import { D1Client } from "@vd/database";
import { Permissions, SystemRole } from "@vd/shared";
import {
  PunchSubmissionSchema,
  ClientPunchPolicyUpdateSchema,
  AttendanceQuerySchema,
  AttendanceCorrectionSchema,
  BiometricDeviceRegisterSchema,
  BiometricPunchIngestSchema,
  SiteQrGenerateSchema,
  OfflinePunchSyncSchema,
} from "@vd/shared";
import { Env } from "../types";
import { jsonSuccess, jsonError } from "../utils/response";
import {
  getAuthContext,
  requireRole,
  requirePermission,
  requireAnyPermission,
} from "../middleware/rbac";
import { AttendanceService } from "../services/attendance.service";

function createAttendanceService(db: D1Client): AttendanceService {
  return new AttendanceService(db);
}

function sendError(
  code: string,
  message: string,
  requestId: string,
  status: number = 400,
  origin?: string | null,
  allowedOrigins: string[] = ["*"],
): Response {
  return jsonError(code, message, requestId, status, undefined, undefined, origin, allowedOrigins);
}

/**
 * POST /api/v1/attendance/punch
 * Ingests an employee attendance punch with GPS, QR, Face, or Biometric verification.
 */
export async function handlePunchAttendance(
  request: Request,
  _env: Env,
  db: D1Client,
  requestId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const authContext = await getAuthContext(request, db, requestId);
  requireAnyPermission(authContext, [
    Permissions.SELF_ATTENDANCE_PUNCH,
    Permissions.ATTENDANCE_MANAGE,
  ]);

  const rawBody = await request.json().catch(() => ({}));
  const parseResult = PunchSubmissionSchema.safeParse(rawBody);
  if (!parseResult.success) {
    return sendError(
      "VALIDATION_ERROR",
      parseResult.error.errors[0]?.message || "Validation failed",
      requestId,
      422,
      origin,
      allowedOrigins,
    );
  }

  const clientIp = request.headers.get("CF-Connecting-IP") || undefined;
  const service = createAttendanceService(db);

  try {
    const result = await service.submitPunch(authContext, parseResult.data, clientIp);
    return jsonSuccess(result, requestId, 201, undefined, origin, allowedOrigins);
  } catch (err: any) {
    const status = err.message.includes("outside") ? 422 : (err.message.includes("Duplicate") ? 409 : 400);
    return sendError("PUNCH_FAILED", err.message, requestId, status, origin, allowedOrigins);
  }
}

/**
 * PATCH /api/v1/clients/:id/punch-policy
 * Updates the permitted punch verification policy for a corporate client.
 */
export async function handleUpdateClientPunchPolicy(
  request: Request,
  _env: Env,
  db: D1Client,
  requestId: string,
  clientCompanyId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const authContext = await getAuthContext(request, db, requestId);
  requirePermission(authContext, Permissions.ATTENDANCE_MANAGE);

  const rawBody = await request.json().catch(() => ({}));
  const parseResult = ClientPunchPolicyUpdateSchema.safeParse(rawBody);
  if (!parseResult.success) {
    return sendError(
      "VALIDATION_ERROR",
      parseResult.error.errors[0]?.message || "Validation failed",
      requestId,
      422,
      origin,
      allowedOrigins,
    );
  }

  const clientIp = request.headers.get("CF-Connecting-IP") || undefined;
  const service = createAttendanceService(db);

  try {
    const result = await service.updateClientPunchPolicy(
      authContext,
      clientCompanyId,
      parseResult.data.punchPolicy,
      clientIp,
    );
    return jsonSuccess(result, requestId, 200, undefined, origin, allowedOrigins);
  } catch (err: any) {
    return sendError("POLICY_UPDATE_FAILED", err.message, requestId, 400, origin, allowedOrigins);
  }
}

/**
 * POST /api/v1/sites/:id/qr-nonce
 * Generates a signed, dynamic QR nonce token for a worksite.
 */
export async function handleGenerateSiteQrNonce(
  request: Request,
  _env: Env,
  db: D1Client,
  requestId: string,
  siteId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const authContext = await getAuthContext(request, db, requestId);
  requirePermission(authContext, Permissions.ATTENDANCE_MANAGE);

  const rawBody = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const parseResult = SiteQrGenerateSchema.safeParse({ siteId, ...rawBody });
  const validityMinutes = parseResult.success ? parseResult.data.validityMinutes : 60;

  const service = createAttendanceService(db);
  try {
    const result = await service.generateSiteQrNonce(authContext, siteId, validityMinutes);
    return jsonSuccess(result, requestId, 201, undefined, origin, allowedOrigins);
  } catch (err: any) {
    return sendError("QR_GENERATE_FAILED", err.message, requestId, 400, origin, allowedOrigins);
  }
}

/**
 * POST /api/v1/biometric/devices
 * Registers a hardware biometric scanner terminal.
 */
export async function handleRegisterBiometricDevice(
  request: Request,
  _env: Env,
  db: D1Client,
  requestId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const authContext = await getAuthContext(request, db, requestId);
  requirePermission(authContext, Permissions.ATTENDANCE_MANAGE);

  const rawBody = await request.json().catch(() => ({}));
  const parseResult = BiometricDeviceRegisterSchema.safeParse(rawBody);
  if (!parseResult.success) {
    return sendError(
      "VALIDATION_ERROR",
      parseResult.error.errors[0]?.message || "Validation failed",
      requestId,
      422,
      origin,
      allowedOrigins,
    );
  }

  const clientIp = request.headers.get("CF-Connecting-IP") || undefined;
  const service = createAttendanceService(db);

  try {
    const result = await service.registerBiometricDevice(authContext, parseResult.data, clientIp);
    return jsonSuccess(result, requestId, 201, undefined, origin, allowedOrigins);
  } catch (err: any) {
    return sendError("DEVICE_REGISTRATION_FAILED", err.message, requestId, 400, origin, allowedOrigins);
  }
}

/**
 * POST /api/v1/biometric/devices/:id/enroll
 * Enrolls an employee identity on a registered biometric device terminal.
 */
export async function handleEnrollWorkerOnDevice(
  request: Request,
  _env: Env,
  db: D1Client,
  requestId: string,
  deviceId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const authContext = await getAuthContext(request, db, requestId);
  requirePermission(authContext, Permissions.ATTENDANCE_MANAGE);

  const rawBody = (await request.json().catch(() => ({}))) as any;
  if (!rawBody.employeeId || !rawBody.biometricUserId) {
    return sendError("VALIDATION_ERROR", "employeeId and biometricUserId are required", requestId, 422, origin, allowedOrigins);
  }

  const service = createAttendanceService(db);
  try {
    const result = await service.enrollWorkerOnDevice(
      authContext,
      deviceId,
      rawBody.employeeId,
      rawBody.biometricUserId,
    );
    return jsonSuccess(result, requestId, 201, undefined, origin, allowedOrigins);
  } catch (err: any) {
    return sendError("ENROLLMENT_FAILED", err.message, requestId, 400, origin, allowedOrigins);
  }
}

/**
 * POST /api/v1/biometric/ingest
 * Ingests batch punches from an authenticated hardware biometric device.
 */
export async function handleIngestBiometricPunches(
  request: Request,
  _env: Env,
  db: D1Client,
  requestId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const rawBody = await request.json().catch(() => ({}));
  const parseResult = BiometricPunchIngestSchema.safeParse(rawBody);
  if (!parseResult.success) {
    return sendError(
      "VALIDATION_ERROR",
      parseResult.error.errors[0]?.message || "Validation failed",
      requestId,
      422,
      origin,
      allowedOrigins,
    );
  }

  const clientIp = request.headers.get("CF-Connecting-IP") || undefined;
  const service = createAttendanceService(db);

  try {
    const result = await service.ingestBiometricPunches(parseResult.data, clientIp);
    return jsonSuccess(result, requestId, 200, undefined, origin, allowedOrigins);
  } catch (err: any) {
    const status = err.message.includes("authorized") ? 401 : 400;
    return sendError("INGESTION_FAILED", err.message, requestId, status, origin, allowedOrigins);
  }
}

/**
 * GET /api/v1/attendance
 * Lists attendance records with multi-tenant filtering and pagination.
 */
export async function handleListAttendance(
  request: Request,
  _env: Env,
  db: D1Client,
  requestId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const authContext = await getAuthContext(request, db, requestId);
  requireAnyPermission(authContext, [
    Permissions.ATTENDANCE_READ,
    Permissions.OWN_ATTENDANCE_READ,
    Permissions.SELF_ATTENDANCE_READ,
  ]);

  const url = new URL(request.url);
  const queryParams: Record<string, any> = {
    date: url.searchParams.get("attendanceDate") || url.searchParams.get("date") || undefined,
    startDate: url.searchParams.get("startDate") || undefined,
    endDate: url.searchParams.get("endDate") || undefined,
    clientCompanyId: url.searchParams.get("clientCompanyId") || undefined,
    siteId: url.searchParams.get("siteId") || undefined,
    employeeId: url.searchParams.get("employeeId") || undefined,
    status: url.searchParams.get("status") || undefined,
    isLate: url.searchParams.get("isLate") || undefined,
    page: url.searchParams.get("page") || 1,
    limit: url.searchParams.get("limit") || 20,
  };

  // If authenticated as EMPLOYEE, restrict strictly to own employee ID
  if (authContext.role === "EMPLOYEE" && authContext.employeeId) {
    queryParams.employeeId = authContext.employeeId;
  }

  const parseResult = AttendanceQuerySchema.safeParse(queryParams);
  if (!parseResult.success) {
    return sendError(
      "VALIDATION_ERROR",
      parseResult.error.errors[0]?.message || "Invalid query parameters",
      requestId,
      422,
      origin,
      allowedOrigins,
    );
  }

  const service = createAttendanceService(db);
  try {
    const result = await service.listAttendanceRecords(authContext, parseResult.data);
    return jsonSuccess(result, requestId, 200, undefined, origin, allowedOrigins);
  } catch (err: any) {
    return sendError("ATTENDANCE_QUERY_FAILED", err.message, requestId, 400, origin, allowedOrigins);
  }
}

/**
 * GET /api/v1/attendance/summary
 * Retrieves live attendance metrics (Present, Absent, Late, On-Leave).
 */
export async function handleGetAttendanceSummary(
  request: Request,
  _env: Env,
  db: D1Client,
  requestId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const authContext = await getAuthContext(request, db, requestId);
  requireAnyPermission(authContext, [
    Permissions.ATTENDANCE_READ,
    Permissions.OWN_ATTENDANCE_READ,
  ]);

  const url = new URL(request.url);
  const date = url.searchParams.get("date") || undefined;
  const service = createAttendanceService(db);

  try {
    const result = await service.getLiveAttendanceSummary(authContext, date);
    return jsonSuccess(result, requestId, 200, undefined, origin, allowedOrigins);
  } catch (err: any) {
    return sendError("SUMMARY_FAILED", err.message, requestId, 400, origin, allowedOrigins);
  }
}

/**
 * POST /api/v1/attendance/auto-mark-absences
 * Scans active deployments whose shift ended without attendance and marks absent.
 */
export async function handleAutoMarkAbsences(
  request: Request,
  _env: Env,
  db: D1Client,
  requestId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const authContext = await getAuthContext(request, db, requestId);
  requirePermission(authContext, Permissions.ATTENDANCE_MANAGE);

  const url = new URL(request.url);
  const rawBody = ((await request.json().catch(() => ({}))) as any);
  const date = rawBody?.date || url.searchParams.get("date") || undefined;
  const service = createAttendanceService(db);

  try {
    const result = await service.autoMarkAbsences(authContext, date);
    return jsonSuccess(result, requestId, 200, undefined, origin, allowedOrigins);
  } catch (err: any) {
    return sendError("AUTO_ABSENCE_FAILED", err.message, requestId, 400, origin, allowedOrigins);
  }
}

/**
 * POST /api/v1/attendance/:id/correct
 * Performs an audited attendance correction by Ops with mandatory explanation.
 */
export async function handleCorrectAttendance(
  request: Request,
  _env: Env,
  db: D1Client,
  requestId: string,
  recordId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const authContext = await getAuthContext(request, db, requestId);
  requirePermission(authContext, Permissions.ATTENDANCE_MANAGE);

  const rawBody = await request.json().catch(() => ({}));
  const parseResult = AttendanceCorrectionSchema.safeParse(rawBody);
  if (!parseResult.success) {
    return sendError(
      "VALIDATION_ERROR",
      parseResult.error.errors[0]?.message || "Validation failed",
      requestId,
      422,
      origin,
      allowedOrigins,
    );
  }

  const clientIp = request.headers.get("CF-Connecting-IP") || undefined;
  const service = createAttendanceService(db);

  try {
    const result = await service.correctAttendanceRecord(authContext, recordId, parseResult.data, clientIp);
    return jsonSuccess(result, requestId, 200, undefined, origin, allowedOrigins);
  } catch (err: any) {
    return sendError("CORRECTION_FAILED", err.message, requestId, 400, origin, allowedOrigins);
  }
}

/**
 * POST /api/v1/attendance/:id/calculate-overtime
 * Calculates overtime from punch work minutes and creates/updates overtime request.
 */
export async function handleCalculateAttendanceOvertime(
  request: Request,
  _env: Env,
  db: D1Client,
  requestId: string,
  recordId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const authContext = await getAuthContext(request, db, requestId);
  requirePermission(authContext, Permissions.OVERTIME_MANAGE);

  const service = createAttendanceService(db);
  try {
    const result = await service.calculateOvertimeFromPunches(recordId, authContext);
    return jsonSuccess(result, requestId, 200, undefined, origin, allowedOrigins);
  } catch (err: any) {
    return sendError("OT_CALCULATION_FAILED", err.message, requestId, 400, origin, allowedOrigins);
  }
}

/**
 * GET /api/v1/client/attendance
 * Retrieves live attendance records strictly for the authenticated client's deployed workers.
 */
export async function handleGetClientAttendance(
  request: Request,
  _env: Env,
  db: D1Client,
  requestId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const authContext = await getAuthContext(request, db, requestId);
  requirePermission(authContext, Permissions.OWN_ATTENDANCE_READ);

  if (!authContext.clientCompanyId) {
    return sendError(
      "FORBIDDEN",
      "Access denied: Account is not bound to a corporate client company",
      requestId,
      403,
      origin,
      allowedOrigins,
    );
  }

  const url = new URL(request.url);
  const queryParams: any = {
    clientCompanyId: authContext.clientCompanyId, // Strict server-side tenant scoping
    siteId: url.searchParams.get("siteId") || undefined,
    shiftId: url.searchParams.get("shiftId") || undefined,
    status: url.searchParams.get("status") || undefined,
    isLate: url.searchParams.get("isLate") || undefined,
    startDate:
      url.searchParams.get("attendanceDate") ||
      url.searchParams.get("startDate") ||
      url.searchParams.get("date") ||
      undefined,
    endDate:
      url.searchParams.get("attendanceDate") ||
      url.searchParams.get("endDate") ||
      url.searchParams.get("date") ||
      undefined,
    page: url.searchParams.get("page") || 1,
    limit: url.searchParams.get("limit") || 20,
  };

  const parseResult = AttendanceQuerySchema.safeParse(queryParams);
  if (!parseResult.success) {
    return sendError(
      "VALIDATION_ERROR",
      parseResult.error.errors[0]?.message || "Invalid query parameters",
      requestId,
      422,
      origin,
      allowedOrigins,
    );
  }

  const service = createAttendanceService(db);
  try {
    const result = await service.listAttendanceRecords(authContext, parseResult.data);
    return jsonSuccess(result, requestId, 200, undefined, origin, allowedOrigins);
  } catch (err: any) {
    return sendError("CLIENT_ATTENDANCE_QUERY_FAILED", err.message, requestId, 400, origin, allowedOrigins);
  }
}

/**
 * GET /api/v1/employee/attendance/today
 * Day 43: Returns today's attendance state, active deployment worksite coordinates,
 * geofence radius, and current punch state (isPunchedIn) for the authenticated employee.
 */
export async function handleGetEmployeeTodayAttendance(
  request: Request,
  _env: Env,
  db: D1Client,
  requestId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const authContext = await getAuthContext(request, db, requestId);
  requireRole(authContext, [SystemRole.EMPLOYEE]);

  const url = new URL(request.url);
  const clientDate = url.searchParams.get("date") || undefined;

  const service = createAttendanceService(db);
  try {
    const data = await service.getTodayAttendance(authContext, clientDate);
    return jsonSuccess(data, requestId, 200, undefined, origin, allowedOrigins);
  } catch (err: any) {
    return sendError("ATTENDANCE_FETCH_FAILED", err.message, requestId, 400, origin, allowedOrigins);
  }
}

/**
 * POST /api/v1/attendance/sync-offline
 * Day 44: Batch synchronizes offline-queued attendance punches.
 */
export async function handleSyncOfflinePunches(
  request: Request,
  _env: Env,
  db: D1Client,
  requestId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const authContext = await getAuthContext(request, db, requestId);
  requireAnyPermission(authContext, [
    Permissions.SELF_ATTENDANCE_PUNCH,
    Permissions.ATTENDANCE_MANAGE,
  ]);

  const rawBody = await request.json().catch(() => ({}));
  const parseResult = OfflinePunchSyncSchema.safeParse(rawBody);
  if (!parseResult.success) {
    return sendError(
      "VALIDATION_ERROR",
      parseResult.error.errors[0]?.message || "Invalid offline punch sync payload",
      requestId,
      422,
      origin,
      allowedOrigins,
    );
  }

  const clientIp = request.headers.get("CF-Connecting-IP") || undefined;
  const service = createAttendanceService(db);

  try {
    const result = await service.syncOfflinePunches(authContext, parseResult.data.punches, clientIp);
    return jsonSuccess(result, requestId, 200, undefined, origin, allowedOrigins);
  } catch (err: any) {
    return sendError("SYNC_FAILED", err.message, requestId, 400, origin, allowedOrigins);
  }
}

/**
 * GET /api/v1/employee/attendance/calendar
 * Day 45: Returns monthly attendance calendar, day-by-day records, punches, and summary metrics.
 */
export async function handleGetEmployeeAttendanceCalendar(
  request: Request,
  _env: Env,
  db: D1Client,
  requestId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const authContext = await getAuthContext(request, db, requestId);
  requireRole(authContext, [SystemRole.EMPLOYEE]);

  const url = new URL(request.url);
  const month = url.searchParams.get("month") || undefined;

  const service = createAttendanceService(db);
  try {
    const data = await service.getEmployeeAttendanceCalendar(authContext, month);
    return jsonSuccess(data, requestId, 200, undefined, origin, allowedOrigins);
  } catch (err: any) {
    return sendError("CALENDAR_FETCH_FAILED", err.message, requestId, 400, origin, allowedOrigins);
  }
}
