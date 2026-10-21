import { D1Client } from "@vd/database";
import { Permissions } from "@vd/shared";
import { Env } from "../types";
import { jsonSuccess } from "../utils/response";
import {
  getAuthContext,
  requirePermission,
  requireAnyPermission,
} from "../middleware/rbac";
import { OvertimeService } from "../services/overtime.service";

/**
 * POST /api/v1/overtime/calculate
 * Triggers overtime calculation for an employee attendance entry.
 * Confined strictly to OPS with OVERTIME_MANAGE permission.
 */
export async function handleCalculateOvertime(
  request: Request,
  _env: Env,
  db: D1Client,
  requestId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const authContext = await getAuthContext(request, db, requestId);
  requirePermission(authContext, Permissions.OVERTIME_MANAGE);

  const rawBody = await request.json().catch(() => ({}));
  const meta = {
    requestId,
    ipAddress: request.headers.get("CF-Connecting-IP") || undefined,
    userAgent: request.headers.get("User-Agent") || undefined,
  };

  const result = await OvertimeService.calculateAndRecordOvertime(
    db,
    rawBody,
    authContext,
    meta,
  );

  return jsonSuccess(result, requestId, 200, undefined, origin, allowedOrigins);
}

/**
 * GET /api/v1/overtime
 * Lists overtime records with multi-tenant filtering, status checks, and pagination.
 * Accessible to OPS (all) and CLIENT (own company's records only).
 */
export async function handleListOvertime(
  request: Request,
  _env: Env,
  db: D1Client,
  requestId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const authContext = await getAuthContext(request, db, requestId);
  requireAnyPermission(authContext, [
    Permissions.OVERTIME_READ,
    Permissions.OWN_OVERTIME_READ,
  ]);

  const url = new URL(request.url);
  const rawQuery = {
    page: url.searchParams.get("page") || undefined,
    limit: url.searchParams.get("limit") || undefined,
    status: url.searchParams.get("status") || undefined,
    clientCompanyId: url.searchParams.get("clientCompanyId") || undefined,
    siteId: url.searchParams.get("siteId") || undefined,
    employeeId: url.searchParams.get("employeeId") || undefined,
    startDate: url.searchParams.get("startDate") || undefined,
    endDate: url.searchParams.get("endDate") || undefined,
    sortBy: url.searchParams.get("sortBy") || undefined,
    sortOrder: url.searchParams.get("sortOrder") || undefined,
  };

  const result = await OvertimeService.listOvertime(db, rawQuery, authContext);
  return jsonSuccess(result, requestId, 200, undefined, origin, allowedOrigins);
}

/**
 * GET /api/v1/overtime/summary
 * Retrieves consolidated overtime metrics (pending, approved, rejected, total hours, estimated pay).
 * Accessible to OPS (all) and CLIENT (own tenant only).
 */
export async function handleGetOvertimeSummary(
  request: Request,
  _env: Env,
  db: D1Client,
  requestId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const authContext = await getAuthContext(request, db, requestId);
  requireAnyPermission(authContext, [
    Permissions.OVERTIME_READ,
    Permissions.OWN_OVERTIME_READ,
  ]);

  const summary = await OvertimeService.getOvertimeSummary(db, authContext);
  return jsonSuccess(summary, requestId, 200, undefined, origin, allowedOrigins);
}

/**
 * GET /api/v1/overtime/:id
 * Retrieves full details for a single overtime request.
 * Enforces server-side multi-tenant IDOR protection.
 */
export async function handleGetOvertimeById(
  request: Request,
  _env: Env,
  db: D1Client,
  requestId: string,
  overtimeId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const authContext = await getAuthContext(request, db, requestId);
  requireAnyPermission(authContext, [
    Permissions.OVERTIME_READ,
    Permissions.OWN_OVERTIME_READ,
  ]);

  const record = await OvertimeService.getOvertimeById(
    db,
    overtimeId,
    authContext,
  );
  return jsonSuccess(record, requestId, 200, undefined, origin, allowedOrigins);
}

// ============================================================================
// DAY 18: APPROVAL WORKFLOW ROUTES
// ============================================================================

/**
 * POST /api/v1/overtime/:id/approve
 * Approves a single overtime request.
 * Accessible to OPS (OVERTIME_MANAGE) and CLIENT (OWN_OVERTIME_APPROVE).
 */
export async function handleApproveOvertime(
  request: Request,
  _env: Env,
  db: D1Client,
  requestId: string,
  overtimeId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const authContext = await getAuthContext(request, db, requestId);
  requireAnyPermission(authContext, [
    Permissions.OVERTIME_MANAGE,
    Permissions.OWN_OVERTIME_APPROVE,
  ]);

  const rawBody = await request.json().catch(() => ({}));
  const meta = {
    requestId,
    ipAddress: request.headers.get("CF-Connecting-IP") || undefined,
    userAgent: request.headers.get("User-Agent") || undefined,
  };

  const record = await OvertimeService.approveOvertime(
    db,
    overtimeId,
    rawBody,
    authContext,
    meta,
  );

  return jsonSuccess(record, requestId, 200, undefined, origin, allowedOrigins);
}

/**
 * POST /api/v1/overtime/:id/reject
 * Rejects an overtime request with mandatory rejection reason.
 * Accessible to OPS (OVERTIME_MANAGE) and CLIENT (OWN_OVERTIME_APPROVE).
 */
export async function handleRejectOvertime(
  request: Request,
  _env: Env,
  db: D1Client,
  requestId: string,
  overtimeId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const authContext = await getAuthContext(request, db, requestId);
  requireAnyPermission(authContext, [
    Permissions.OVERTIME_MANAGE,
    Permissions.OWN_OVERTIME_APPROVE,
  ]);

  const rawBody = await request.json().catch(() => ({}));
  const meta = {
    requestId,
    ipAddress: request.headers.get("CF-Connecting-IP") || undefined,
    userAgent: request.headers.get("User-Agent") || undefined,
  };

  const record = await OvertimeService.rejectOvertime(
    db,
    overtimeId,
    rawBody,
    authContext,
    meta,
  );

  return jsonSuccess(record, requestId, 200, undefined, origin, allowedOrigins);
}

/**
 * POST /api/v1/overtime/batch-approve
 * Batch approves multiple pending overtime requests in one operation.
 * Accessible to OPS (OVERTIME_MANAGE) and CLIENT (OWN_OVERTIME_APPROVE).
 */
export async function handleBatchApproveOvertime(
  request: Request,
  _env: Env,
  db: D1Client,
  requestId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const authContext = await getAuthContext(request, db, requestId);
  requireAnyPermission(authContext, [
    Permissions.OVERTIME_MANAGE,
    Permissions.OWN_OVERTIME_APPROVE,
  ]);

  const rawBody = await request.json().catch(() => ({}));
  const meta = {
    requestId,
    ipAddress: request.headers.get("CF-Connecting-IP") || undefined,
    userAgent: request.headers.get("User-Agent") || undefined,
  };

  const result = await OvertimeService.batchApproveOvertime(
    db,
    rawBody,
    authContext,
    meta,
  );

  return jsonSuccess(result, requestId, 200, undefined, origin, allowedOrigins);
}

/**
 * GET /api/v1/client/overtime
 * Dedicated client portal endpoint for inspecting overtime claims for own company.
 */
export async function handleGetClientOvertime(
  request: Request,
  _env: Env,
  db: D1Client,
  requestId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const authContext = await getAuthContext(request, db, requestId);
  requirePermission(authContext, Permissions.OWN_OVERTIME_READ);

  const url = new URL(request.url);
  const rawQuery = {
    page: url.searchParams.get("page") || undefined,
    limit: url.searchParams.get("limit") || undefined,
    status: url.searchParams.get("status") || undefined,
    siteId: url.searchParams.get("siteId") || undefined,
    startDate: url.searchParams.get("startDate") || undefined,
    endDate: url.searchParams.get("endDate") || undefined,
    sortBy: url.searchParams.get("sortBy") || undefined,
    sortOrder: url.searchParams.get("sortOrder") || undefined,
  };

  const result = await OvertimeService.listOvertime(db, rawQuery, authContext);
  return jsonSuccess(result, requestId, 200, undefined, origin, allowedOrigins);
}
