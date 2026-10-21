import { D1Client } from "@vd/database";
import { Permissions } from "@vd/shared";
import { Env, ForbiddenError, NotFoundError } from "../types";
import { jsonSuccess, jsonError } from "../utils/response";
import {
  getAuthContext,
  requirePermission,
  requireAnyPermission,
} from "../middleware/rbac";
import { VacancyService } from "../services/vacancy.service";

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
 * POST /api/v1/client/vacancies
 * Creates a new vacancy request from corporate client portal or ops.
 */
export async function handleCreateVacancy(
  request: Request,
  _env: Env,
  db: D1Client,
  requestId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const authContext = await getAuthContext(request, db, requestId);
  requireAnyPermission(authContext, [
    Permissions.OWN_VACANCIES_CREATE,
    Permissions.VACANCIES_MANAGE,
  ]);

  const rawBody = await request.json().catch(() => ({}));
  const meta = {
    requestId,
    ipAddress: request.headers.get("CF-Connecting-IP") || undefined,
    userAgent: request.headers.get("User-Agent") || undefined,
  };

  try {
    const result = await VacancyService.createVacancyRequest(db, rawBody, authContext, meta);
    return jsonSuccess(result, requestId, 201, undefined, origin, allowedOrigins);
  } catch (err: any) {
    const status = err instanceof ForbiddenError ? 403 : 400;
    return sendError("VACANCY_CREATE_FAILED", err.message, requestId, status, origin, allowedOrigins);
  }
}

/**
 * GET /api/v1/client/vacancies
 * Lists vacancy requests strictly scoped to the caller's corporate client tenant.
 */
export async function handleListClientVacancies(
  request: Request,
  _env: Env,
  db: D1Client,
  requestId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const authContext = await getAuthContext(request, db, requestId);
  requirePermission(authContext, Permissions.OWN_VACANCIES_READ);

  const url = new URL(request.url);
  const rawQuery = {
    page: url.searchParams.get("page") || undefined,
    limit: url.searchParams.get("limit") || undefined,
    status: url.searchParams.get("status") || undefined,
    siteId: url.searchParams.get("siteId") || undefined,
    trade: url.searchParams.get("trade") || undefined,
  };

  try {
    const result = await VacancyService.listVacancyRequests(db, rawQuery, authContext);
    return jsonSuccess(result, requestId, 200, undefined, origin, allowedOrigins);
  } catch (err: any) {
    return sendError("CLIENT_VACANCY_LIST_FAILED", err.message, requestId, 400, origin, allowedOrigins);
  }
}

/**
 * GET /api/v1/ops/vacancies
 * Lists all client vacancy requests for Operations Vacancy Inbox linked with Recruitment.
 */
export async function handleListOpsVacancies(
  request: Request,
  _env: Env,
  db: D1Client,
  requestId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const authContext = await getAuthContext(request, db, requestId);
  requirePermission(authContext, Permissions.VACANCIES_READ);

  const url = new URL(request.url);
  const rawQuery = {
    page: url.searchParams.get("page") || undefined,
    limit: url.searchParams.get("limit") || undefined,
    status: url.searchParams.get("status") || undefined,
    clientCompanyId: url.searchParams.get("clientCompanyId") || undefined,
    siteId: url.searchParams.get("siteId") || undefined,
    trade: url.searchParams.get("trade") || undefined,
  };

  try {
    const result = await VacancyService.listVacancyRequests(db, rawQuery, authContext);
    return jsonSuccess(result, requestId, 200, undefined, origin, allowedOrigins);
  } catch (err: any) {
    return sendError("OPS_VACANCY_LIST_FAILED", err.message, requestId, 400, origin, allowedOrigins);
  }
}

/**
 * GET /api/v1/ops/vacancies/:id
 * Retrieves vacancy details with matching recruitment candidate recommendations.
 */
export async function handleGetVacancyById(
  request: Request,
  _env: Env,
  db: D1Client,
  requestId: string,
  vacancyId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const authContext = await getAuthContext(request, db, requestId);
  requireAnyPermission(authContext, [
    Permissions.VACANCIES_READ,
    Permissions.OWN_VACANCIES_READ,
  ]);

  try {
    const result = await VacancyService.getVacancyById(db, vacancyId, authContext);
    return jsonSuccess(result, requestId, 200, undefined, origin, allowedOrigins);
  } catch (err: any) {
    const status = err instanceof NotFoundError ? 404 : (err instanceof ForbiddenError ? 403 : 400);
    return sendError("VACANCY_FETCH_FAILED", err.message, requestId, status, origin, allowedOrigins);
  }
}

/**
 * PATCH /api/v1/ops/vacancies/:id/status
 * Updates vacancy status and fulfillment progress.
 */
export async function handleUpdateVacancyStatus(
  request: Request,
  _env: Env,
  db: D1Client,
  requestId: string,
  vacancyId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const authContext = await getAuthContext(request, db, requestId);
  requirePermission(authContext, Permissions.VACANCIES_MANAGE);

  const rawBody = await request.json().catch(() => ({}));
  const meta = {
    requestId,
    ipAddress: request.headers.get("CF-Connecting-IP") || undefined,
    userAgent: request.headers.get("User-Agent") || undefined,
  };

  try {
    const result = await VacancyService.updateVacancyStatus(db, vacancyId, rawBody, authContext, meta);
    return jsonSuccess(result, requestId, 200, undefined, origin, allowedOrigins);
  } catch (err: any) {
    const status = err instanceof NotFoundError ? 404 : 400;
    return sendError("VACANCY_UPDATE_FAILED", err.message, requestId, status, origin, allowedOrigins);
  }
}
