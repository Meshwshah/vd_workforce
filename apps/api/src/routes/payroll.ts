import { D1Client } from "@vd/database";
import { Permissions } from "@vd/shared";
import { Env, ForbiddenError, NotFoundError } from "../types";
import { jsonSuccess, jsonError } from "../utils/response";
import {
  getAuthContext,
  requirePermission,
  requireAnyPermission,
} from "../middleware/rbac";
import { PayrollService } from "../services/payroll.service";
import { PayrollEngineService } from "../services/payroll-engine.service";
import { PayrollEarningsCalculateSchema } from "@vd/shared";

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
 * GET /api/v1/ops/payroll/config
 * Retrieves editable payroll configuration policy (statutory rates, pay cycle, ceilings).
 */
export async function handleGetPayrollConfig(
  request: Request,
  _env: Env,
  db: D1Client,
  requestId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const authContext = await getAuthContext(request, db, requestId);
  requirePermission(authContext, Permissions.PAYROLL_READ);

  try {
    const config = await PayrollService.getPayrollConfig(db);
    return jsonSuccess(config, requestId, 200, undefined, origin, allowedOrigins);
  } catch (err: any) {
    return sendError("PAYROLL_CONFIG_FETCH_FAILED", err.message, requestId, 500, origin, allowedOrigins);
  }
}

/**
 * PUT /api/v1/ops/payroll/config
 * Updates editable payroll configuration policy with audit logging.
 */
export async function handleUpdatePayrollConfig(
  request: Request,
  _env: Env,
  db: D1Client,
  requestId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const authContext = await getAuthContext(request, db, requestId);
  requirePermission(authContext, Permissions.PAYROLL_MANAGE);

  const rawBody = await request.json().catch(() => ({}));
  const meta = {
    requestId,
    ipAddress: request.headers.get("CF-Connecting-IP") || undefined,
    userAgent: request.headers.get("User-Agent") || undefined,
  };

  try {
    const updated = await PayrollService.updatePayrollConfig(db, rawBody, authContext, meta);
    return jsonSuccess(updated, requestId, 200, undefined, origin, allowedOrigins);
  } catch (err: any) {
    const status = err instanceof ForbiddenError ? 403 : 400;
    return sendError("PAYROLL_CONFIG_UPDATE_FAILED", err.message, requestId, status, origin, allowedOrigins);
  }
}

/**
 * GET /api/v1/employees/:id/salary-structure
 * Retrieves active and historical salary structures for an employee in Employee Master.
 */
export async function handleGetEmployeeSalaryStructure(
  request: Request,
  _env: Env,
  db: D1Client,
  requestId: string,
  employeeId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const authContext = await getAuthContext(request, db, requestId);

  // Self or authorized ops
  const isSelf = authContext.employeeId === employeeId;
  if (!isSelf) {
    requireAnyPermission(authContext, [
      Permissions.EMPLOYEES_READ,
      Permissions.PAYROLL_READ,
    ]);
  }

  try {
    const result = await PayrollService.getEmployeeSalaryStructure(db, employeeId, authContext);
    return jsonSuccess(result, requestId, 200, undefined, origin, allowedOrigins);
  } catch (err: any) {
    const status = err instanceof NotFoundError ? 404 : 400;
    return sendError("SALARY_STRUCTURE_FETCH_FAILED", err.message, requestId, status, origin, allowedOrigins);
  }
}

/**
 * POST /api/v1/employees/:id/salary-structure
 * Assigns a new salary structure in Employee Master (superseding old active structure).
 */
export async function handleAssignSalaryStructure(
  request: Request,
  _env: Env,
  db: D1Client,
  requestId: string,
  employeeId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const authContext = await getAuthContext(request, db, requestId);
  requireAnyPermission(authContext, [
    Permissions.EMPLOYEES_MANAGE,
    Permissions.PAYROLL_MANAGE,
  ]);

  const rawBody = await request.json().catch(() => ({}));
  const meta = {
    requestId,
    ipAddress: request.headers.get("CF-Connecting-IP") || undefined,
    userAgent: request.headers.get("User-Agent") || undefined,
  };

  try {
    const result = await PayrollService.assignSalaryStructure(db, employeeId, rawBody, authContext, meta);
    return jsonSuccess(result, requestId, 201, undefined, origin, allowedOrigins);
  } catch (err: any) {
    const status = err instanceof NotFoundError ? 404 : 400;
    return sendError("SALARY_STRUCTURE_ASSIGN_FAILED", err.message, requestId, status, origin, allowedOrigins);
  }
}

/**
 * POST /api/v1/ops/payroll/calculate-earnings
 * Computes payable days, gross salary, and approved overtime pay for an employee or all active employees.
 */
export async function handleCalculateEarnings(
  request: Request,
  _env: Env,
  db: D1Client,
  requestId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const authContext = await getAuthContext(request, db, requestId);
  requirePermission(authContext, Permissions.PAYROLL_READ);

  const rawBody = await request.json().catch(() => ({}));
  const parseResult = PayrollEarningsCalculateSchema.safeParse(rawBody);
  if (!parseResult.success) {
    return sendError(
      "VALIDATION_ERROR",
      parseResult.error.errors.map((e) => `${e.path.join(".")}: ${e.message}`).join(", "),
      requestId,
      400,
      origin,
      allowedOrigins,
    );
  }
  const { employeeId, periodMonth, periodYear } = parseResult.data;

  try {
    if (employeeId) {
      const calculation = await PayrollEngineService.calculateEmployeeEarnings(
        db,
        employeeId,
        periodMonth,
        periodYear,
      );
      return jsonSuccess(calculation, requestId, 200, undefined, origin, allowedOrigins);
    } else {
      const preview = await PayrollEngineService.previewPeriodEarnings(
        db,
        periodMonth,
        periodYear,
      );
      return jsonSuccess(preview, requestId, 200, undefined, origin, allowedOrigins);
    }
  } catch (err: any) {
    const status = err instanceof NotFoundError ? 404 : 400;
    return sendError("CALCULATE_EARNINGS_FAILED", err.message, requestId, status, origin, allowedOrigins);
  }
}
