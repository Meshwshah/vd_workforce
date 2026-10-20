import { D1Client } from "@vd/database";
import { Permissions } from "@vd/shared";
import { Env } from "../types";
import { jsonSuccess } from "../utils/response";
import { getAuthContext, requirePermission } from "../middleware/rbac";
import { OnboardingService } from "../services/onboarding.service";

/**
 * POST /api/v1/candidates/:id/onboarding
 * Initiates the onboarding workflow for a SELECTED candidate.
 * Restricted strictly to OPS administrators with ONBOARDING_MANAGE permission.
 */
export async function handleStartCandidateOnboarding(
  request: Request,
  _env: Env,
  db: D1Client,
  candidateId: string,
  requestId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const authContext = await getAuthContext(request, db, requestId);
  requirePermission(authContext, Permissions.ONBOARDING_MANAGE);

  const rawBody = await request.json();
  const ipAddress =
    request.headers.get("CF-Connecting-IP") ||
    request.headers.get("x-forwarded-for") ||
    undefined;
  const userAgent = request.headers.get("user-agent") || undefined;

  const record = await OnboardingService.startOnboarding(
    db,
    candidateId,
    rawBody,
    authContext,
    {
      ipAddress,
      userAgent,
      requestId,
    },
  );

  return jsonSuccess(record, requestId, 201, undefined, origin, allowedOrigins);
}

/**
 * GET /api/v1/candidates/:id/onboarding
 * Retrieves the candidate's onboarding progress and verification checklist.
 * Restricted strictly to OPS administrators with ONBOARDING_READ permission.
 */
export async function handleGetCandidateOnboarding(
  request: Request,
  _env: Env,
  db: D1Client,
  candidateId: string,
  requestId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const authContext = await getAuthContext(request, db, requestId);
  requirePermission(authContext, Permissions.ONBOARDING_READ);

  const record = await OnboardingService.getOnboardingByCandidate(
    db,
    candidateId,
    authContext,
  );

  return jsonSuccess(record, requestId, 200, undefined, origin, allowedOrigins);
}

/**
 * PATCH /api/v1/candidates/:id/onboarding/checklist
 * Updates statutory checklist verification flags.
 * Restricted strictly to OPS administrators with ONBOARDING_MANAGE permission.
 */
export async function handleUpdateOnboardingChecklist(
  request: Request,
  _env: Env,
  db: D1Client,
  candidateId: string,
  requestId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const authContext = await getAuthContext(request, db, requestId);
  requirePermission(authContext, Permissions.ONBOARDING_MANAGE);

  const rawBody = await request.json();
  const ipAddress =
    request.headers.get("CF-Connecting-IP") ||
    request.headers.get("x-forwarded-for") ||
    undefined;
  const userAgent = request.headers.get("user-agent") || undefined;

  const updatedRecord = await OnboardingService.updateChecklist(
    db,
    candidateId,
    rawBody,
    authContext,
    {
      ipAddress,
      userAgent,
      requestId,
    },
  );

  return jsonSuccess(updatedRecord, requestId, 200, undefined, origin, allowedOrigins);
}

/**
 * POST /api/v1/candidates/:id/onboarding/approve
 * Reviews and approves candidate onboarding once all checklist items are verified.
 * Restricted strictly to OPS administrators with ONBOARDING_MANAGE permission.
 */
export async function handleApproveOnboarding(
  request: Request,
  _env: Env,
  db: D1Client,
  candidateId: string,
  requestId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const authContext = await getAuthContext(request, db, requestId);
  requirePermission(authContext, Permissions.ONBOARDING_MANAGE);

  const rawBody = await request.json();
  const ipAddress =
    request.headers.get("CF-Connecting-IP") ||
    request.headers.get("x-forwarded-for") ||
    undefined;
  const userAgent = request.headers.get("user-agent") || undefined;

  const approvedRecord = await OnboardingService.approveOnboarding(
    db,
    candidateId,
    rawBody,
    authContext,
    {
      ipAddress,
      userAgent,
      requestId,
    },
  );

  return jsonSuccess(approvedRecord, requestId, 200, undefined, origin, allowedOrigins);
}

/**
 * POST /api/v1/candidates/:id/onboarding/convert-to-employee
 * Finalizes approved onboarding and creates the lifelong Employee Master record.
 * Restricted strictly to OPS administrators with EMPLOYEES_MANAGE permission.
 */
export async function handleConvertToEmployeeMaster(
  request: Request,
  _env: Env,
  db: D1Client,
  candidateId: string,
  requestId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const authContext = await getAuthContext(request, db, requestId);
  requirePermission(authContext, Permissions.EMPLOYEES_MANAGE);

  const ipAddress =
    request.headers.get("CF-Connecting-IP") ||
    request.headers.get("x-forwarded-for") ||
    undefined;
  const userAgent = request.headers.get("user-agent") || undefined;

  const employeeResult = await OnboardingService.convertToEmployeeMaster(
    db,
    candidateId,
    authContext,
    {
      ipAddress,
      userAgent,
      requestId,
    },
  );

  return jsonSuccess(employeeResult, requestId, 201, undefined, origin, allowedOrigins);
}

/**
 * GET /api/v1/onboarding/overview
 * Returns high-level onboarding pipeline metrics and active candidates.
 * Restricted strictly to OPS administrators with ONBOARDING_READ permission.
 */
export async function handleGetOnboardingOverview(
  request: Request,
  _env: Env,
  db: D1Client,
  requestId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const authContext = await getAuthContext(request, db, requestId);
  requirePermission(authContext, Permissions.ONBOARDING_READ);

  const overview = await OnboardingService.getOnboardingOverview(db, authContext);
  return jsonSuccess(overview, requestId, 200, undefined, origin, allowedOrigins);
}
