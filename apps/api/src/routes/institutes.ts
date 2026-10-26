import { D1Client } from "@vd/database";
import { Permissions, SystemRole } from "@vd/shared";
import { Env } from "../types";
import { jsonSuccess, jsonError } from "../utils/response";
import { getAuthContext, requirePermission, requireAnyPermission } from "../middleware/rbac";
import { InstituteService } from "../services/institute.service";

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
 * GET /api/v1/institute/dashboard
 * Partner Institute Portal Dashboard endpoint (derived strictly from authContext.instituteId).
 */
export async function handleGetInstituteDashboard(
  request: Request,
  _env: Env,
  db: D1Client,
  requestId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const authContext = await getAuthContext(request, db, requestId);
  requireAnyPermission(authContext, [
    Permissions.INSTITUTE_READ,
    Permissions.INSTITUTES_READ,
  ]);

  let targetInstituteId = authContext.instituteId;
  if (authContext.role === SystemRole.OPS) {
    const url = new URL(request.url);
    const queryId = url.searchParams.get("instituteId");
    if (queryId) targetInstituteId = queryId;
  }

  if (!targetInstituteId) {
    return sendError(
      "FORBIDDEN",
      "Authenticated user is not linked to a partner institute",
      requestId,
      403,
      origin,
      allowedOrigins,
    );
  }

  try {
    const data = await InstituteService.getInstituteDashboard(db, targetInstituteId);
    return jsonSuccess(data, requestId, 200, undefined, origin, allowedOrigins);
  } catch (err: any) {
    const status = err.message.includes("not found") ? 404 : 400;
    return sendError("INSTITUTE_DASHBOARD_FAILED", err.message, requestId, status, origin, allowedOrigins);
  }
}

/**
 * GET /api/v1/institute/drives
 * Lists placement drives for the authenticated partner institute.
 */
export async function handleListInstituteDrives(
  request: Request,
  _env: Env,
  db: D1Client,
  requestId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const authContext = await getAuthContext(request, db, requestId);
  requireAnyPermission(authContext, [
    Permissions.CAMPUS_DRIVES_MANAGE,
    Permissions.INSTITUTE_READ,
    Permissions.INSTITUTES_READ,
  ]);

  let targetInstituteId = authContext.instituteId;
  if (authContext.role === SystemRole.OPS) {
    const url = new URL(request.url);
    const queryId = url.searchParams.get("instituteId");
    if (queryId) targetInstituteId = queryId;
  }

  if (!targetInstituteId) {
    return sendError(
      "FORBIDDEN",
      "Authenticated user is not linked to a partner institute",
      requestId,
      403,
      origin,
      allowedOrigins,
    );
  }

  try {
    const data = await InstituteService.getInstituteDashboard(db, targetInstituteId);
    return jsonSuccess(data.drives, requestId, 200, undefined, origin, allowedOrigins);
  } catch (err: any) {
    return sendError("INSTITUTE_DRIVES_FAILED", err.message, requestId, 400, origin, allowedOrigins);
  }
}

/**
 * GET /api/v1/ops/institutes
 * Lists all registered partner institutes for Operations staff.
 */
export async function handleListOpsInstitutes(
  request: Request,
  _env: Env,
  db: D1Client,
  requestId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const authContext = await getAuthContext(request, db, requestId);
  requirePermission(authContext, Permissions.INSTITUTES_READ);

  const url = new URL(request.url);
  const query = {
    search: url.searchParams.get("search") || undefined,
    status: url.searchParams.get("status") || undefined,
  };

  try {
    const list = await InstituteService.listInstitutes(db, query);
    return jsonSuccess(list, requestId, 200, undefined, origin, allowedOrigins);
  } catch (err: any) {
    return sendError("OPS_INSTITUTES_LIST_FAILED", err.message, requestId, 400, origin, allowedOrigins);
  }
}

/**
 * POST /api/v1/ops/institutes
 * Registers a new partner institute (Operations Staff).
 */
export async function handleCreateOpsInstitute(
  request: Request,
  _env: Env,
  db: D1Client,
  requestId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const authContext = await getAuthContext(request, db, requestId);
  requirePermission(authContext, Permissions.INSTITUTES_MANAGE);

  const rawBody = await request.json().catch(() => ({}));
  const meta = {
    requestId,
    ipAddress: request.headers.get("CF-Connecting-IP") || undefined,
    userAgent: request.headers.get("User-Agent") || undefined,
  };

  try {
    const result = await InstituteService.createInstitute(db, rawBody as any, authContext, meta);
    return jsonSuccess(result, requestId, 201, undefined, origin, allowedOrigins);
  } catch (err: any) {
    return sendError("OPS_INSTITUTE_CREATE_FAILED", err.message, requestId, 400, origin, allowedOrigins);
  }
}
