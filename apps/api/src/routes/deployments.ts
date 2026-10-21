import { D1Client } from "@vd/database";
import { Permissions, SystemRole } from "@vd/shared";
import { Env } from "../types";
import { jsonSuccess } from "../utils/response";
import { getAuthContext, requirePermission } from "../middleware/rbac";
import { DeploymentService } from "../services/deployment.service";

/**
 * GET /api/v1/deployments
 * Lists worker deployments with filtering by client, worksite, shift, and status.
 * Accessible to OPS (all) and CLIENT (own workers only).
 */
export async function handleListDeployments(
  request: Request,
  _env: Env,
  db: D1Client,
  requestId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const authContext = await getAuthContext(request, db, requestId);

  if (authContext.role === SystemRole.OPS) {
    requirePermission(authContext, Permissions.DEPLOYMENTS_READ);
  } else if (authContext.role === SystemRole.CLIENT) {
    requirePermission(authContext, Permissions.OWN_WORKERS_READ);
  } else {
    requirePermission(authContext, Permissions.DEPLOYMENTS_READ);
  }

  const url = new URL(request.url);
  const rawQuery = {
    clientCompanyId: url.searchParams.get("clientCompanyId") || undefined,
    siteId: url.searchParams.get("siteId") || undefined,
    shiftId: url.searchParams.get("shiftId") || undefined,
    employeeId: url.searchParams.get("employeeId") || undefined,
    status: url.searchParams.get("status") || undefined,
    search: url.searchParams.get("search") || undefined,
    sortBy: url.searchParams.get("sortBy") || undefined,
    sortOrder: url.searchParams.get("sortOrder") || undefined,
    page: url.searchParams.get("page") || undefined,
    limit: url.searchParams.get("limit") || undefined,
  };

  const result = await DeploymentService.listDeployments(db, rawQuery, authContext);
  return jsonSuccess(result, requestId, 200, undefined, origin, allowedOrigins);
}

/**
 * POST /api/v1/deployments
 * Creates a new worker deployment.
 * Confined strictly to OPS with DEPLOYMENTS_MANAGE permission.
 */
export async function handleCreateDeployment(
  request: Request,
  _env: Env,
  db: D1Client,
  requestId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const authContext = await getAuthContext(request, db, requestId);
  requirePermission(authContext, Permissions.DEPLOYMENTS_MANAGE);

  const rawBody = await request.json();
  const ipAddress =
    request.headers.get("CF-Connecting-IP") ||
    request.headers.get("x-forwarded-for") ||
    undefined;
  const userAgent = request.headers.get("user-agent") || undefined;

  const deployment = await DeploymentService.createDeployment(
    db,
    rawBody,
    authContext,
    {
      requestId,
      ipAddress,
      userAgent,
    },
  );

  return jsonSuccess(deployment, requestId, 201, undefined, origin, allowedOrigins);
}

/**
 * GET /api/v1/deployments/:id
 * Fetches details of a specific deployment.
 * Accessible to OPS and authorized CLIENT user (own bound company only).
 */
export async function handleGetDeployment(
  request: Request,
  _env: Env,
  db: D1Client,
  deploymentId: string,
  requestId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const authContext = await getAuthContext(request, db, requestId);

  if (authContext.role === SystemRole.OPS) {
    requirePermission(authContext, Permissions.DEPLOYMENTS_READ);
  } else if (authContext.role === SystemRole.CLIENT) {
    requirePermission(authContext, Permissions.OWN_WORKERS_READ);
  } else {
    requirePermission(authContext, Permissions.DEPLOYMENTS_READ);
  }

  const deployment = await DeploymentService.getDeploymentById(
    db,
    deploymentId,
    authContext,
  );

  return jsonSuccess(deployment, requestId, 200, undefined, origin, allowedOrigins);
}

/**
 * PATCH /api/v1/deployments/:id
 * Modifies assignment parameters of an active deployment.
 * Confined strictly to OPS with DEPLOYMENTS_MANAGE permission.
 */
export async function handleUpdateDeployment(
  request: Request,
  _env: Env,
  db: D1Client,
  deploymentId: string,
  requestId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const authContext = await getAuthContext(request, db, requestId);
  requirePermission(authContext, Permissions.DEPLOYMENTS_MANAGE);

  const rawBody = await request.json();
  const ipAddress =
    request.headers.get("CF-Connecting-IP") ||
    request.headers.get("x-forwarded-for") ||
    undefined;
  const userAgent = request.headers.get("user-agent") || undefined;

  const updatedDeployment = await DeploymentService.updateDeployment(
    db,
    deploymentId,
    rawBody,
    authContext,
    {
      requestId,
      ipAddress,
      userAgent,
    },
  );

  return jsonSuccess(updatedDeployment, requestId, 200, undefined, origin, allowedOrigins);
}

/**
 * POST /api/v1/deployments/:id/end
 * Explicitly ends an active deployment, recording completion date and reason.
 * Confined strictly to OPS with DEPLOYMENTS_MANAGE permission.
 */
export async function handleEndDeployment(
  request: Request,
  _env: Env,
  db: D1Client,
  deploymentId: string,
  requestId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const authContext = await getAuthContext(request, db, requestId);
  requirePermission(authContext, Permissions.DEPLOYMENTS_MANAGE);

  const rawBody = await request.json();
  const ipAddress =
    request.headers.get("CF-Connecting-IP") ||
    request.headers.get("x-forwarded-for") ||
    undefined;
  const userAgent = request.headers.get("user-agent") || undefined;

  const endedDeployment = await DeploymentService.endDeployment(
    db,
    deploymentId,
    rawBody,
    authContext,
    {
      requestId,
      ipAddress,
      userAgent,
    },
  );

  return jsonSuccess(endedDeployment, requestId, 200, undefined, origin, allowedOrigins);
}

/**
 * POST /api/v1/deployments/:id/transfer
 * Transfers an active deployment to a new worksite, shift, or client company.
 * Confined strictly to OPS with DEPLOYMENTS_MANAGE permission.
 */
export async function handleTransferDeployment(
  request: Request,
  _env: Env,
  db: D1Client,
  deploymentId: string,
  requestId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const authContext = await getAuthContext(request, db, requestId);
  requirePermission(authContext, Permissions.DEPLOYMENTS_MANAGE);

  const rawBody = await request.json();
  const ipAddress =
    request.headers.get("CF-Connecting-IP") ||
    request.headers.get("x-forwarded-for") ||
    undefined;
  const userAgent = request.headers.get("user-agent") || undefined;

  const result = await DeploymentService.transferDeployment(
    db,
    deploymentId,
    rawBody,
    authContext,
    {
      requestId,
      ipAddress,
      userAgent,
    },
  );

  return jsonSuccess(result, requestId, 200, undefined, origin, allowedOrigins);
}

/**
 * GET /api/v1/employees/:id/deployments
 * Retrieves the full multi-client deployment timeline for an employee.
 * Confined strictly to OPS with EMPLOYEES_READ / DEPLOYMENTS_READ permission.
 */
export async function handleGetEmployeeDeploymentHistory(
  request: Request,
  _env: Env,
  db: D1Client,
  employeeId: string,
  requestId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const authContext = await getAuthContext(request, db, requestId);
  requirePermission(authContext, Permissions.EMPLOYEES_READ);

  const history = await DeploymentService.getEmployeeDeploymentHistory(
    db,
    employeeId,
    authContext,
  );

  return jsonSuccess(history, requestId, 200, undefined, origin, allowedOrigins);
}
