import { D1Client } from "@vd/database";
import { Permissions } from "@vd/shared";
import { Env, ForbiddenError, ValidationError, NotFoundError } from "../types";
import { jsonSuccess, jsonError } from "../utils/response";
import { getAuthContext, requireAnyPermission } from "../middleware/rbac";
import { StatutoryService } from "../services/statutory.service";

function sendError(
  code: string,
  message: string,
  requestId: string,
  status = 400,
  origin: string | null = null,
  allowedOrigins: string[] = ["*"],
  details?: unknown,
): Response {
  return jsonError(
    code,
    message,
    requestId,
    status,
    details as any,
    undefined,
    origin,
    allowedOrigins,
  );
}

/**
 * POST /api/v1/ops/payroll/statutory/calculate
 * Executes statutory PF and ESIC calculations for a given period and employee list.
 */
export async function handleCalculateStatutory(
  request: Request,
  _env: Env,
  db: D1Client,
  requestId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const authContext = await getAuthContext(request, db, requestId);
  requireAnyPermission(authContext, [
    Permissions.PAYROLL_MANAGE,
    Permissions.COMPLIANCE_MANAGE,
  ]);

  try {
    const rawBody = await request.json().catch(() => ({}));
    const result = await StatutoryService.calculatePeriodStatutory(
      db,
      rawBody,
      authContext,
      {
        requestId,
        ipAddress: request.headers.get("cf-connecting-ip") || undefined,
        userAgent: request.headers.get("user-agent") || undefined,
      },
    );

    return jsonSuccess(result, requestId, 200, undefined, origin, allowedOrigins);
  } catch (err: any) {
    if (err instanceof ValidationError) {
      return sendError("VALIDATION_ERROR", err.message, requestId, 422, origin, allowedOrigins, err.details);
    }
    if (err instanceof NotFoundError) {
      return sendError("NOT_FOUND", err.message, requestId, 404, origin, allowedOrigins);
    }
    if (err instanceof ForbiddenError) {
      return sendError("FORBIDDEN", err.message, requestId, 403, origin, allowedOrigins);
    }
    console.error(`[StatutoryRoute] calculate error [${requestId}]:`, err);
    return sendError("STATUTORY_CALCULATE_FAILED", err.message || "Failed to calculate statutory deductions", requestId, 500, origin, allowedOrigins);
  }
}

/**
 * GET /api/v1/ops/payroll/statutory/breakdown
 * Retrieves calculated statutory breakdown list and summary for a period with tenant isolation.
 */
export async function handleListStatutoryBreakdown(
  request: Request,
  _env: Env,
  db: D1Client,
  requestId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const authContext = await getAuthContext(request, db, requestId);
  requireAnyPermission(authContext, [
    Permissions.PAYROLL_READ,
    Permissions.COMPLIANCE_READ,
    Permissions.OWN_COMPLIANCE_READ,
  ]);

  try {
    const url = new URL(request.url);
    const rawQuery = {
      periodMonth: url.searchParams.get("periodMonth"),
      periodYear: url.searchParams.get("periodYear"),
      employeeId: url.searchParams.get("employeeId") || undefined,
      clientCompanyId: url.searchParams.get("clientCompanyId") || undefined,
      page: url.searchParams.get("page") || undefined,
      limit: url.searchParams.get("limit") || undefined,
    };

    const result = await StatutoryService.listStatutoryCalculations(db, rawQuery, authContext);
    return jsonSuccess(result, requestId, 200, undefined, origin, allowedOrigins);
  } catch (err: any) {
    if (err instanceof ValidationError) {
      return sendError("VALIDATION_ERROR", err.message, requestId, 422, origin, allowedOrigins, err.details);
    }
    if (err instanceof ForbiddenError) {
      return sendError("FORBIDDEN", err.message, requestId, 403, origin, allowedOrigins);
    }
    console.error(`[StatutoryRoute] breakdown error [${requestId}]:`, err);
    return sendError("STATUTORY_BREAKDOWN_FAILED", err.message || "Failed to retrieve statutory calculations", requestId, 500, origin, allowedOrigins);
  }
}

/**
 * GET /api/v1/ops/payroll/statutory/summary
 * Retrieves aggregated statutory summary for a period.
 */
export async function handleGetStatutorySummary(
  request: Request,
  _env: Env,
  db: D1Client,
  requestId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const authContext = await getAuthContext(request, db, requestId);
  requireAnyPermission(authContext, [
    Permissions.PAYROLL_READ,
    Permissions.COMPLIANCE_READ,
    Permissions.OWN_COMPLIANCE_READ,
  ]);

  try {
    const url = new URL(request.url);
    const rawQuery = {
      periodMonth: url.searchParams.get("periodMonth"),
      periodYear: url.searchParams.get("periodYear"),
      clientCompanyId: url.searchParams.get("clientCompanyId") || undefined,
    };

    const result = await StatutoryService.listStatutoryCalculations(db, rawQuery, authContext);
    return jsonSuccess(result.summary, requestId, 200, undefined, origin, allowedOrigins);
  } catch (err: any) {
    if (err instanceof ValidationError) {
      return sendError("VALIDATION_ERROR", err.message, requestId, 422, origin, allowedOrigins, err.details);
    }
    if (err instanceof ForbiddenError) {
      return sendError("FORBIDDEN", err.message, requestId, 403, origin, allowedOrigins);
    }
    console.error(`[StatutoryRoute] summary error [${requestId}]:`, err);
    return sendError("STATUTORY_SUMMARY_FAILED", err.message || "Failed to retrieve statutory summary", requestId, 500, origin, allowedOrigins);
  }
}
