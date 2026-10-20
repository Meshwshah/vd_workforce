import { D1Client } from "@vd/database";
import { Permissions } from "@vd/shared";
import { Env } from "../types";
import { jsonSuccess } from "../utils/response";
import { getAuthContext, requirePermission } from "../middleware/rbac";
import { CandidateService } from "../services/candidate.service";

/**
 * GET /api/v1/candidates
 * Lists candidate pipeline records with status, channel, trade filtering and search.
 * Restricted strictly to OPS administrators with RECRUITMENT_READ permission.
 */
export async function handleListCandidates(
  request: Request,
  _env: Env,
  db: D1Client,
  requestId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const authContext = await getAuthContext(request, db, requestId);
  requirePermission(authContext, Permissions.RECRUITMENT_READ);

  const url = new URL(request.url);
  const rawQuery = {
    status: url.searchParams.get("status") || undefined,
    sourcingChannel: url.searchParams.get("sourcingChannel") || undefined,
    trade: url.searchParams.get("trade") || undefined,
    search: url.searchParams.get("search") || undefined,
    page: url.searchParams.get("page") || undefined,
    limit: url.searchParams.get("limit") || undefined,
    sortBy: url.searchParams.get("sortBy") || undefined,
    sortOrder: url.searchParams.get("sortOrder") || undefined,
  };

  const result = await CandidateService.listCandidates(db, rawQuery, authContext);
  return jsonSuccess(result, requestId, 200, undefined, origin, allowedOrigins);
}

/**
 * GET /api/v1/candidates/:id
 * Fetches single candidate record details.
 * Restricted strictly to OPS administrators with RECRUITMENT_READ permission.
 */
export async function handleGetCandidate(
  request: Request,
  _env: Env,
  db: D1Client,
  id: string,
  requestId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const authContext = await getAuthContext(request, db, requestId);
  requirePermission(authContext, Permissions.RECRUITMENT_READ);

  const candidate = await CandidateService.getCandidateById(db, id, authContext);
  return jsonSuccess(candidate, requestId, 200, undefined, origin, allowedOrigins);
}

/**
 * POST /api/v1/candidates
 * Registers a new candidate into the recruitment intake pipeline.
 * Restricted strictly to OPS administrators with RECRUITMENT_MANAGE permission.
 */
export async function handleCreateCandidate(
  request: Request,
  env: Env,
  db: D1Client,
  requestId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const authContext = await getAuthContext(request, db, requestId);
  requirePermission(authContext, Permissions.RECRUITMENT_MANAGE);

  const rawBody = await request.json();
  const ipAddress =
    request.headers.get("CF-Connecting-IP") ||
    request.headers.get("x-forwarded-for") ||
    undefined;
  const userAgent = request.headers.get("user-agent") || undefined;

  const candidate = await CandidateService.createCandidate(
    db,
    rawBody,
    authContext,
    {
      ipAddress,
      userAgent,
      requestId,
    },
    env,
  );

  return jsonSuccess(candidate, requestId, 201, undefined, origin, allowedOrigins);
}

/**
 * PATCH /api/v1/candidates/:id/status
 * Transitions candidate status along the intake pipeline.
 * Restricted strictly to OPS administrators with RECRUITMENT_MANAGE permission.
 */
export async function handleUpdateCandidateStatus(
  request: Request,
  _env: Env,
  db: D1Client,
  id: string,
  requestId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const authContext = await getAuthContext(request, db, requestId);
  requirePermission(authContext, Permissions.RECRUITMENT_MANAGE);

  const rawBody = await request.json();
  const ipAddress =
    request.headers.get("CF-Connecting-IP") ||
    request.headers.get("x-forwarded-for") ||
    undefined;
  const userAgent = request.headers.get("user-agent") || undefined;

  const updatedCandidate = await CandidateService.updateCandidateStatus(
    db,
    id,
    rawBody,
    authContext,
    {
      ipAddress,
      userAgent,
      requestId,
    },
  );

  return jsonSuccess(updatedCandidate, requestId, 200, undefined, origin, allowedOrigins);
}
