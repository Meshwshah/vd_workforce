import { D1Client } from "@vd/database";
import { Permissions, SystemRole } from "@vd/shared";
import { Env } from "../types";
import { jsonSuccess } from "../utils/response";
import { getAuthContext, requirePermission } from "../middleware/rbac";
import { ShiftService } from "../services/shift.service";

/**
 * GET /api/v1/shifts
 * Lists shifts with client/site filters, status filtering, and pagination.
 * Accessible to OPS (all) and CLIENT (own shifts only).
 */
export async function handleListShifts(
  request: Request,
  _env: Env,
  db: D1Client,
  requestId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const authContext = await getAuthContext(request, db, requestId);

  if (authContext.role === SystemRole.OPS) {
    requirePermission(authContext, Permissions.CLIENTS_READ);
  } else if (authContext.role === SystemRole.CLIENT) {
    requirePermission(authContext, Permissions.OWN_WORKERS_READ);
  } else {
    requirePermission(authContext, Permissions.CLIENTS_READ);
  }

  const url = new URL(request.url);
  const rawQuery = {
    clientCompanyId: url.searchParams.get("clientCompanyId") || undefined,
    siteId: url.searchParams.get("siteId") || undefined,
    status: url.searchParams.get("status") || undefined,
    search: url.searchParams.get("search") || undefined,
    page: url.searchParams.get("page") || undefined,
    limit: url.searchParams.get("limit") || undefined,
  };

  const result = await ShiftService.listShifts(db, rawQuery, authContext);
  return jsonSuccess(result, requestId, 200, undefined, origin, allowedOrigins);
}

/**
 * POST /api/v1/shifts
 * Creates a new work shift.
 * Confined strictly to OPS with CLIENTS_MANAGE permission.
 */
export async function handleCreateShift(
  request: Request,
  _env: Env,
  db: D1Client,
  requestId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const authContext = await getAuthContext(request, db, requestId);
  requirePermission(authContext, Permissions.CLIENTS_MANAGE);

  const rawBody = await request.json();
  const ipAddress =
    request.headers.get("CF-Connecting-IP") ||
    request.headers.get("x-forwarded-for") ||
    undefined;
  const userAgent = request.headers.get("user-agent") || undefined;

  const shift = await ShiftService.createShift(db, rawBody, authContext, {
    requestId,
    ipAddress,
    userAgent,
  });

  return jsonSuccess(shift, requestId, 201, undefined, origin, allowedOrigins);
}

/**
 * GET /api/v1/shifts/:id
 * Fetches shift details with timing and duration computation.
 * Accessible to OPS and authorized CLIENT users (own company only).
 */
export async function handleGetShift(
  request: Request,
  _env: Env,
  db: D1Client,
  shiftId: string,
  requestId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const authContext = await getAuthContext(request, db, requestId);

  if (authContext.role === SystemRole.OPS) {
    requirePermission(authContext, Permissions.CLIENTS_READ);
  } else if (authContext.role === SystemRole.CLIENT) {
    requirePermission(authContext, Permissions.OWN_WORKERS_READ);
  } else {
    requirePermission(authContext, Permissions.CLIENTS_READ);
  }

  const shift = await ShiftService.getShiftById(db, shiftId, authContext);
  return jsonSuccess(shift, requestId, 200, undefined, origin, allowedOrigins);
}

/**
 * PATCH /api/v1/shifts/:id
 * Updates shift details and schedule parameters.
 * Confined strictly to OPS with CLIENTS_MANAGE permission.
 */
export async function handleUpdateShift(
  request: Request,
  _env: Env,
  db: D1Client,
  shiftId: string,
  requestId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const authContext = await getAuthContext(request, db, requestId);
  requirePermission(authContext, Permissions.CLIENTS_MANAGE);

  const rawBody = await request.json();
  const ipAddress =
    request.headers.get("CF-Connecting-IP") ||
    request.headers.get("x-forwarded-for") ||
    undefined;
  const userAgent = request.headers.get("user-agent") || undefined;

  const updatedShift = await ShiftService.updateShift(
    db,
    shiftId,
    rawBody,
    authContext,
    {
      requestId,
      ipAddress,
      userAgent,
    },
  );

  return jsonSuccess(updatedShift, requestId, 200, undefined, origin, allowedOrigins);
}

/**
 * PATCH /api/v1/shifts/:id/status
 * Activates or deactivates a shift.
 * Confined strictly to OPS with CLIENTS_MANAGE permission.
 */
export async function handleUpdateShiftStatus(
  request: Request,
  _env: Env,
  db: D1Client,
  shiftId: string,
  requestId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const authContext = await getAuthContext(request, db, requestId);
  requirePermission(authContext, Permissions.CLIENTS_MANAGE);

  const rawBody = await request.json();
  const ipAddress =
    request.headers.get("CF-Connecting-IP") ||
    request.headers.get("x-forwarded-for") ||
    undefined;
  const userAgent = request.headers.get("user-agent") || undefined;

  const updatedShift = await ShiftService.updateShiftStatus(
    db,
    shiftId,
    rawBody,
    authContext,
    {
      requestId,
      ipAddress,
      userAgent,
    },
  );

  return jsonSuccess(updatedShift, requestId, 200, undefined, origin, allowedOrigins);
}

/**
 * GET /api/v1/clients/:id/shifts
 * Lists shifts for a specific client company.
 * Accessible to OPS and authorized CLIENT users (own company only).
 */
export async function handleListClientShifts(
  request: Request,
  _env: Env,
  db: D1Client,
  clientId: string,
  requestId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const authContext = await getAuthContext(request, db, requestId);

  if (authContext.role === SystemRole.OPS) {
    requirePermission(authContext, Permissions.CLIENTS_READ);
  } else if (authContext.role === SystemRole.CLIENT) {
    requirePermission(authContext, Permissions.OWN_WORKERS_READ);
  } else {
    requirePermission(authContext, Permissions.CLIENTS_READ);
  }

  const url = new URL(request.url);
  const rawQuery = {
    clientCompanyId: clientId,
    siteId: url.searchParams.get("siteId") || undefined,
    status: url.searchParams.get("status") || undefined,
    search: url.searchParams.get("search") || undefined,
    page: url.searchParams.get("page") || undefined,
    limit: url.searchParams.get("limit") || undefined,
  };

  const result = await ShiftService.listShifts(db, rawQuery, authContext);
  return jsonSuccess(result, requestId, 200, undefined, origin, allowedOrigins);
}
