import { D1Client } from "@vd/database";
import { Permissions } from "@vd/shared";
import { Env } from "../types";
import { jsonSuccess } from "../utils/response";
import { getAuthContext, requirePermission } from "../middleware/rbac";
import { EmployeeService } from "../services/employee.service";

/**
 * GET /api/v1/employees
 * Lists employees in Employee Master with search and status filtering.
 * Confined strictly to OPS with EMPLOYEES_READ permission.
 */
export async function handleListEmployees(
  request: Request,
  _env: Env,
  db: D1Client,
  requestId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const authContext = await getAuthContext(request, db, requestId);
  requirePermission(authContext, Permissions.EMPLOYEES_READ);

  const url = new URL(request.url);
  const rawQuery = {
    status: url.searchParams.get("status") || undefined,
    trade: url.searchParams.get("trade") || undefined,
    search: url.searchParams.get("search") || undefined,
    sortBy: url.searchParams.get("sortBy") || undefined,
    sortOrder: url.searchParams.get("sortOrder") || undefined,
    page: url.searchParams.get("page") || undefined,
    limit: url.searchParams.get("limit") || undefined,
  };

  const result = await EmployeeService.listEmployees(db, rawQuery, authContext);
  return jsonSuccess(result, requestId, 200, undefined, origin, allowedOrigins);
}

/**
 * GET /api/v1/employees/:id
 * Fetches single employee dossier with current deployment.
 * Confined strictly to OPS with EMPLOYEES_READ permission.
 */
export async function handleGetEmployee(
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

  const employee = await EmployeeService.getEmployeeById(
    db,
    employeeId,
    authContext,
  );

  return jsonSuccess(employee, requestId, 200, undefined, origin, allowedOrigins);
}

/**
 * GET /api/v1/employee/profile
 * Retrieves authenticated employee profile with masked statutory PII.
 * Scoped to the requesting employee.
 */
export async function handleGetEmployeeProfile(
  request: Request,
  _env: Env,
  db: D1Client,
  requestId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const authContext = await getAuthContext(request, db, requestId);
  requirePermission(authContext, Permissions.SELF_PROFILE_READ);

  const profile = await EmployeeService.getAuthenticatedEmployeeProfile(
    db,
    authContext,
  );
  return jsonSuccess(profile, requestId, 200, undefined, origin, allowedOrigins);
}

/**
 * GET /api/v1/employee/current-deployment
 * Retrieves current active deployment for the authenticated employee.
 * If employee has no active deployment, returns null (Zero Fake Data).
 */
export async function handleGetEmployeeCurrentDeployment(
  request: Request,
  _env: Env,
  db: D1Client,
  requestId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const authContext = await getAuthContext(request, db, requestId);
  requirePermission(authContext, Permissions.SELF_PROFILE_READ);

  const deployment = await EmployeeService.getCurrentDeployment(
    db,
    authContext,
  );
  return jsonSuccess(deployment, requestId, 200, undefined, origin, allowedOrigins);
}
