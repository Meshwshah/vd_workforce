import { D1Client } from "@vd/database";
import { Permissions } from "@vd/shared";
import { Env, ForbiddenError, NotFoundError, ConflictError } from "../types";
import { jsonSuccess, jsonError } from "../utils/response";
import {
  getAuthContext,
  requirePermission,
  requireAnyPermission,
} from "../middleware/rbac";
import { SupervisorService } from "../services/supervisor.service";

function sendError(
  code: string,
  message: string,
  requestId: string,
  status = 400,
  origin: string | null = null,
  allowedOrigins: string[] = ["*"],
): Response {
  return jsonError(
    code,
    message,
    requestId,
    status,
    undefined,
    undefined,
    origin,
    allowedOrigins,
  );
}

/**
 * GET /api/v1/ops/supervisors/eligible
 * Lists active users eligible to be assigned as attendance supervisors.
 */
export async function handleGetEligibleSupervisors(
  request: Request,
  _env: Env,
  db: D1Client,
  requestId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const authContext = await getAuthContext(request, db, requestId);
  requireAnyPermission(authContext, [
    Permissions.SUPERVISOR_ASSIGNMENTS_READ,
    Permissions.SUPERVISOR_ASSIGNMENTS_MANAGE,
  ]);

  try {
    const result = await SupervisorService.getEligibleUsers(db, authContext);
    return jsonSuccess(result, requestId, 200, undefined, origin, allowedOrigins);
  } catch (err: any) {
    const status = err instanceof ForbiddenError ? 403 : 400;
    return sendError("SUPERVISOR_FETCH_FAILED", err.message, requestId, status, origin, allowedOrigins);
  }
}

/**
 * POST /api/v1/ops/supervisors/assign
 * Operations: Assigns an attendance supervisor to a client, site, and optional shift.
 */
export async function handleAssignSupervisor(
  request: Request,
  _env: Env,
  db: D1Client,
  requestId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const authContext = await getAuthContext(request, db, requestId);
  requirePermission(authContext, Permissions.SUPERVISOR_ASSIGNMENTS_MANAGE);

  const rawBody = await request.json().catch(() => ({}));
  const meta = {
    requestId,
    ipAddress: request.headers.get("CF-Connecting-IP") || undefined,
    userAgent: request.headers.get("User-Agent") || undefined,
  };

  try {
    const result = await SupervisorService.assignSupervisor(db, rawBody, authContext, meta);
    return jsonSuccess(result, requestId, 201, undefined, origin, allowedOrigins);
  } catch (err: any) {
    const status = err instanceof ConflictError ? 409 : (err instanceof ForbiddenError ? 403 : 400);
    return sendError("SUPERVISOR_ASSIGNMENT_FAILED", err.message, requestId, status, origin, allowedOrigins);
  }
}

/**
 * GET /api/v1/ops/supervisors/assignments
 * Operations: Lists supervisor assignments with filtering and pagination.
 */
export async function handleListSupervisorAssignments(
  request: Request,
  _env: Env,
  db: D1Client,
  requestId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const authContext = await getAuthContext(request, db, requestId);
  requireAnyPermission(authContext, [
    Permissions.SUPERVISOR_ASSIGNMENTS_READ,
    Permissions.SUPERVISOR_ASSIGNMENTS_MANAGE,
  ]);

  const url = new URL(request.url);
  const rawQuery = {
    clientCompanyId: url.searchParams.get("clientCompanyId") || undefined,
    siteId: url.searchParams.get("siteId") || undefined,
    supervisorUserId: url.searchParams.get("supervisorUserId") || undefined,
    status: url.searchParams.get("status") || undefined,
    page: url.searchParams.get("page") ? parseInt(url.searchParams.get("page")!, 10) : undefined,
    limit: url.searchParams.get("limit") ? parseInt(url.searchParams.get("limit")!, 10) : undefined,
  };

  try {
    const result = await SupervisorService.listAssignments(db, rawQuery, authContext);
    return jsonSuccess(result, requestId, 200, undefined, origin, allowedOrigins);
  } catch (err: any) {
    const status = err instanceof ForbiddenError ? 403 : 400;
    return sendError("SUPERVISOR_ASSIGNMENTS_FETCH_FAILED", err.message, requestId, status, origin, allowedOrigins);
  }
}

/**
 * POST /api/v1/ops/supervisors/assignments/:id/revoke
 * Operations: Revokes an active supervisor assignment.
 */
export async function handleRevokeSupervisorAssignment(
  request: Request,
  _env: Env,
  db: D1Client,
  requestId: string,
  assignmentId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const authContext = await getAuthContext(request, db, requestId);
  requirePermission(authContext, Permissions.SUPERVISOR_ASSIGNMENTS_MANAGE);

  const rawBody = await request.json().catch(() => ({}));
  const meta = {
    requestId,
    ipAddress: request.headers.get("CF-Connecting-IP") || undefined,
    userAgent: request.headers.get("User-Agent") || undefined,
  };

  try {
    const result = await SupervisorService.revokeAssignment(db, assignmentId, rawBody, authContext, meta);
    return jsonSuccess(result, requestId, 200, undefined, origin, allowedOrigins);
  } catch (err: any) {
    const status = err instanceof NotFoundError ? 404 : (err instanceof ForbiddenError ? 403 : 400);
    return sendError("SUPERVISOR_REVOCATION_FAILED", err.message, requestId, status, origin, allowedOrigins);
  }
}

/**
 * GET /api/v1/supervisor/roster
 * Supervisor: Returns the list of deployed workers for attendance recording.
 */
export async function handleGetSupervisorRoster(
  request: Request,
  _env: Env,
  db: D1Client,
  requestId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const authContext = await getAuthContext(request, db, requestId);
  requireAnyPermission(authContext, [
    Permissions.SUPERVISOR_ROSTER_READ,
    Permissions.SUPERVISOR_ATTENDANCE_RECORD,
    Permissions.ATTENDANCE_MANAGE,
  ]);

  const url = new URL(request.url);
  const rawQuery = {
    siteId: url.searchParams.get("siteId") || undefined,
    shiftId: url.searchParams.get("shiftId") || undefined,
    attendanceDate: url.searchParams.get("attendanceDate") || url.searchParams.get("date") || undefined,
  };

  try {
    const result = await SupervisorService.getRoster(db, authContext, rawQuery);
    return jsonSuccess(result, requestId, 200, undefined, origin, allowedOrigins);
  } catch (err: any) {
    const status = err instanceof ForbiddenError ? 403 : (err instanceof NotFoundError ? 404 : 400);
    return sendError("ROSTER_FETCH_FAILED", err.message, requestId, status, origin, allowedOrigins);
  }
}

/**
 * POST /api/v1/supervisor/attendance/submit
 * Supervisor: Submits worker attendance records with server-authoritative calculations,
 * break deductions, overnight shift handling, and automatic overtime queue creation.
 */
export async function handleSubmitSupervisorAttendance(
  request: Request,
  _env: Env,
  db: D1Client,
  requestId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const authContext = await getAuthContext(request, db, requestId);
  requireAnyPermission(authContext, [
    Permissions.SUPERVISOR_ATTENDANCE_RECORD,
    Permissions.ATTENDANCE_MANAGE,
  ]);

  const rawBody = await request.json().catch(() => ({}));
  const meta = {
    requestId,
    ipAddress: request.headers.get("CF-Connecting-IP") || undefined,
    userAgent: request.headers.get("User-Agent") || undefined,
  };

  try {
    const result = await SupervisorService.submitAttendance(db, authContext, rawBody, meta);
    return jsonSuccess(result, requestId, 200, undefined, origin, allowedOrigins);
  } catch (err: any) {
    const status = err instanceof ForbiddenError ? 403 : (err instanceof NotFoundError ? 404 : 400);
    return sendError("SUPERVISOR_ATTENDANCE_SUBMISSION_FAILED", err.message, requestId, status, origin, allowedOrigins);
  }
}
