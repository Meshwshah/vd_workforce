import { D1Client } from "@vd/database";
import { Permissions, SystemRole } from "@vd/shared";
import { Env } from "../types";
import { jsonSuccess } from "../utils/response";
import { getAuthContext, requirePermission } from "../middleware/rbac";
import { SiteService } from "../services/site.service";

/**
 * GET /api/v1/sites
 * Lists worksites with search, status filtering, and pagination.
 * Accessible to OPS (all) and CLIENT (own worksites only).
 */
export async function handleListSites(
  request: Request,
  _env: Env,
  db: D1Client,
  requestId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const authContext = await getAuthContext(request, db, requestId);

  // Authorization check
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
    status: url.searchParams.get("status") || undefined,
    search: url.searchParams.get("search") || undefined,
    page: url.searchParams.get("page") || undefined,
    limit: url.searchParams.get("limit") || undefined,
  };

  const result = await SiteService.listSites(db, rawQuery, authContext);
  return jsonSuccess(result, requestId, 200, undefined, origin, allowedOrigins);
}

/**
 * POST /api/v1/sites
 * Creates a new worksite.
 * Confined strictly to OPS with CLIENTS_MANAGE permission.
 */
export async function handleCreateSite(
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

  const site = await SiteService.createSite(db, rawBody, authContext, {
    requestId,
    ipAddress,
    userAgent,
  });

  return jsonSuccess(site, requestId, 201, undefined, origin, allowedOrigins);
}

/**
 * GET /api/v1/sites/:id
 * Fetches worksite details with geofence settings.
 * Accessible to OPS and authorized CLIENT user (own company only).
 */
export async function handleGetSite(
  request: Request,
  _env: Env,
  db: D1Client,
  siteId: string,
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

  const site = await SiteService.getSiteById(db, siteId, authContext);
  return jsonSuccess(site, requestId, 200, undefined, origin, allowedOrigins);
}

/**
 * PATCH /api/v1/sites/:id
 * Updates worksite details and geofence parameters.
 * Confined strictly to OPS with CLIENTS_MANAGE permission.
 */
export async function handleUpdateSite(
  request: Request,
  _env: Env,
  db: D1Client,
  siteId: string,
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

  const updatedSite = await SiteService.updateSite(
    db,
    siteId,
    rawBody,
    authContext,
    {
      requestId,
      ipAddress,
      userAgent,
    },
  );

  return jsonSuccess(updatedSite, requestId, 200, undefined, origin, allowedOrigins);
}

/**
 * PATCH /api/v1/sites/:id/status
 * Activates or deactivates a worksite.
 * Confined strictly to OPS with CLIENTS_MANAGE permission.
 */
export async function handleUpdateSiteStatus(
  request: Request,
  _env: Env,
  db: D1Client,
  siteId: string,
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

  const updatedSite = await SiteService.updateSiteStatus(
    db,
    siteId,
    rawBody,
    authContext,
    {
      requestId,
      ipAddress,
      userAgent,
    },
  );

  return jsonSuccess(updatedSite, requestId, 200, undefined, origin, allowedOrigins);
}

/**
 * GET /api/v1/clients/:id/sites
 * Lists worksites for a specific client company.
 * Accessible to OPS and CLIENT users (strictly scoped to own client ID).
 */
export async function handleListClientSites(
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
    status: url.searchParams.get("status") || undefined,
    search: url.searchParams.get("search") || undefined,
    page: url.searchParams.get("page") || undefined,
    limit: url.searchParams.get("limit") || undefined,
  };

  const result = await SiteService.listSites(db, rawQuery, authContext);
  return jsonSuccess(result, requestId, 200, undefined, origin, allowedOrigins);
}
