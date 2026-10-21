import { D1Client } from "@vd/database";
import { Permissions } from "@vd/shared";
import { Env, ForbiddenError, NotFoundError } from "../types";
import { jsonSuccess, jsonError } from "../utils/response";
import {
  getAuthContext,
  requirePermission,
  requireAnyPermission,
} from "../middleware/rbac";
import { LeaveService } from "../services/leave.service";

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
 * POST /api/v1/leaves/apply
 * Submits a new leave request (Employee App or Ops on behalf of Employee).
 */
export async function handleApplyLeave(
  request: Request,
  _env: Env,
  db: D1Client,
  requestId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const authContext = await getAuthContext(request, db, requestId);
  requireAnyPermission(authContext, [
    Permissions.SELF_LEAVE_CREATE,
    Permissions.LEAVE_MANAGE,
  ]);

  const rawBody = await request.json().catch(() => ({}));
  const meta = {
    requestId,
    ipAddress: request.headers.get("CF-Connecting-IP") || undefined,
    userAgent: request.headers.get("User-Agent") || undefined,
  };

  try {
    const result = await LeaveService.applyLeave(db, rawBody, authContext, meta);
    return jsonSuccess(result, requestId, 201, undefined, origin, allowedOrigins);
  } catch (err: any) {
    const status = err.message.includes("Insufficient") || err.message.includes("overlaps") ? 422 : 400;
    return sendError("LEAVE_APPLY_FAILED", err.message, requestId, status, origin, allowedOrigins);
  }
}

/**
 * GET /api/v1/employee/leave-balances
 * Retrieves annual leave balances and availability for the authenticated employee.
 */
export async function handleGetEmployeeLeaveBalances(
  request: Request,
  _env: Env,
  db: D1Client,
  requestId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const authContext = await getAuthContext(request, db, requestId);
  requireAnyPermission(authContext, [
    Permissions.SELF_LEAVE_READ,
    Permissions.LEAVE_READ,
  ]);

  const targetEmpId = authContext.employeeId;
  if (!targetEmpId) {
    return sendError("FORBIDDEN", "Session is not linked to an employee", requestId, 403, origin, allowedOrigins);
  }

  const url = new URL(request.url);
  const yearParam = url.searchParams.get("year");
  const year = yearParam ? parseInt(yearParam, 10) : undefined;

  try {
    const balances = await LeaveService.getLeaveBalances(db, targetEmpId, year);
    return jsonSuccess(balances, requestId, 200, undefined, origin, allowedOrigins);
  } catch (err: any) {
    return sendError("LEAVE_BALANCES_FAILED", err.message, requestId, 400, origin, allowedOrigins);
  }
}

/**
 * GET /api/v1/employee/leaves
 * Lists leave requests for the authenticated employee.
 */
export async function handleListEmployeeLeaves(
  request: Request,
  _env: Env,
  db: D1Client,
  requestId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const authContext = await getAuthContext(request, db, requestId);
  requirePermission(authContext, Permissions.SELF_LEAVE_READ);

  const url = new URL(request.url);
  const rawQuery = {
    page: url.searchParams.get("page") || undefined,
    limit: url.searchParams.get("limit") || undefined,
    status: url.searchParams.get("status") || undefined,
    leaveType: url.searchParams.get("leaveType") || undefined,
    year: url.searchParams.get("year") || undefined,
    startDate: url.searchParams.get("startDate") || undefined,
    endDate: url.searchParams.get("endDate") || undefined,
  };

  try {
    const result = await LeaveService.listLeaveRequests(db, rawQuery, authContext);
    return jsonSuccess(result, requestId, 200, undefined, origin, allowedOrigins);
  } catch (err: any) {
    return sendError("LEAVE_LIST_FAILED", err.message, requestId, 400, origin, allowedOrigins);
  }
}

/**
 * POST /api/v1/employee/leaves/:id/cancel
 * Cancels a pending leave request.
 */
export async function handleCancelLeave(
  request: Request,
  _env: Env,
  db: D1Client,
  requestId: string,
  leaveId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const authContext = await getAuthContext(request, db, requestId);
  requireAnyPermission(authContext, [
    Permissions.SELF_LEAVE_CREATE,
    Permissions.LEAVE_MANAGE,
  ]);

  const meta = {
    requestId,
    ipAddress: request.headers.get("CF-Connecting-IP") || undefined,
    userAgent: request.headers.get("User-Agent") || undefined,
  };

  try {
    const result = await LeaveService.cancelLeave(db, leaveId, authContext, meta);
    return jsonSuccess(result, requestId, 200, undefined, origin, allowedOrigins);
  } catch (err: any) {
    const status =
      err instanceof ForbiddenError || err.message.includes("another employee")
        ? 403
        : err instanceof NotFoundError || err.message.includes("not found")
          ? 404
          : 400;
    return sendError("LEAVE_CANCEL_FAILED", err.message, requestId, status, origin, allowedOrigins);
  }
}

/**
 * GET /api/v1/ops/leaves
 * Lists all workforce leave requests with multi-tenant filtering (Day 29 Ops Queue).
 */
export async function handleListOpsLeaves(
  request: Request,
  _env: Env,
  db: D1Client,
  requestId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const authContext = await getAuthContext(request, db, requestId);
  requirePermission(authContext, Permissions.LEAVE_READ);

  const url = new URL(request.url);
  const rawQuery = {
    page: url.searchParams.get("page") || undefined,
    limit: url.searchParams.get("limit") || undefined,
    status: url.searchParams.get("status") || undefined,
    leaveType: url.searchParams.get("leaveType") || undefined,
    employeeId: url.searchParams.get("employeeId") || undefined,
    year: url.searchParams.get("year") || undefined,
    startDate: url.searchParams.get("startDate") || undefined,
    endDate: url.searchParams.get("endDate") || undefined,
  };

  try {
    const result = await LeaveService.listLeaveRequests(db, rawQuery, authContext);
    return jsonSuccess(result, requestId, 200, undefined, origin, allowedOrigins);
  } catch (err: any) {
    return sendError("OPS_LEAVE_LIST_FAILED", err.message, requestId, 400, origin, allowedOrigins);
  }
}

/**
 * POST /api/v1/ops/leaves/:id/decide
 * Approves or rejects a pending leave request (Day 29 Ops Queue).
 */
export async function handleDecideOpsLeave(
  request: Request,
  _env: Env,
  db: D1Client,
  requestId: string,
  leaveId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const authContext = await getAuthContext(request, db, requestId);
  requirePermission(authContext, Permissions.LEAVE_MANAGE);

  const rawBody = await request.json().catch(() => ({}));
  const meta = {
    requestId,
    ipAddress: request.headers.get("CF-Connecting-IP") || undefined,
    userAgent: request.headers.get("User-Agent") || undefined,
  };

  try {
    const result = await LeaveService.decideLeave(db, leaveId, rawBody, authContext, meta);
    return jsonSuccess(result, requestId, 200, undefined, origin, allowedOrigins);
  } catch (err: any) {
    const status = err.message.includes("not found") ? 404 : 400;
    return sendError("LEAVE_DECISION_FAILED", err.message, requestId, status, origin, allowedOrigins);
  }
}
