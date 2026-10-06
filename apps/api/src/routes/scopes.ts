import { desc } from "drizzle-orm";
import { D1Client, auditLogs } from "@vd/database";
import { Permissions, SystemRole } from "@vd/shared";
import { Env, ValidationError } from "../types";
import { jsonSuccess } from "../utils/response";
import {
  getAuthContext,
  requirePermission,
  requireRole,
} from "../middleware/rbac";
import {
  enforceClientScope,
  enforceResourceAccess,
  enforceEmployeeAccess,
} from "../middleware/tenant";
import { AuditService } from "../services/audit.service";
import { ScopedResourceType } from "../services/scope.service";

/**
 * Endpoint to verify access and validate tenant isolation / IDOR boundaries.
 * GET /api/v1/scopes/access-check
 * Query parameters:
 * - resourceType: EMPLOYEE | DEPLOYMENT | ATTENDANCE | INVOICE | COMPLIANCE | SITE | SHIFT | LEAVE | OVERTIME | PAYSLIP | CAMPUS_DRIVE
 * - resourceId: UUID of the resource
 * - clientCompanyId: (Optional) targeted client company ID to test tenant parameter tampering
 */
export async function handleAccessCheck(
  request: Request,
  _env: Env,
  db: D1Client,
  requestId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const authContext = await getAuthContext(request, db, requestId);

  const url = new URL(request.url);
  const resourceType = url.searchParams.get(
    "resourceType",
  ) as ScopedResourceType | null;
  const resourceId = url.searchParams.get("resourceId");
  const requestedClientId = url.searchParams.get("clientCompanyId");

  if (!resourceType || !resourceId) {
    throw new ValidationError(
      "Both 'resourceType' and 'resourceId' query parameters are required",
    );
  }

  // 1. If a clientCompanyId is passed, verify against authorized tenant scope
  if (requestedClientId) {
    enforceClientScope(authContext, requestedClientId);
  }

  // 2. Resource-level access verification (IDOR protection)
  if (resourceType === "EMPLOYEE") {
    await enforceEmployeeAccess(db, authContext, resourceId);
  } else {
    await enforceResourceAccess(db, authContext, resourceType, resourceId);
  }

  // 3. Log access verification event
  await AuditService.recordFromContext(db, authContext, {
    entityType: resourceType,
    entityId: resourceId,
    action: "READ",
    reason: "Access check verification",
    status: "SUCCESS",
    ipAddress:
      request.headers.get("CF-Connecting-IP") ||
      request.headers.get("x-forwarded-for"),
    userAgent: request.headers.get("user-agent"),
  });

  return jsonSuccess(
    {
      authorized: true,
      authContext: {
        userId: authContext.userId,
        role: authContext.role,
        clientCompanyId: authContext.clientCompanyId,
        employeeId: authContext.employeeId,
        instituteId: authContext.instituteId,
      },
      resource: {
        type: resourceType,
        id: resourceId,
      },
    },
    requestId,
    200,
    undefined,
    origin,
    allowedOrigins,
  );
}

/**
 * Protected Audit Logs query endpoint.
 * GET /api/v1/audit/logs
 * Strictly restricted to OPS role with 'audit.read' permission.
 */
export async function handleGetAuditLogs(
  request: Request,
  _env: Env,
  db: D1Client,
  requestId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const authContext = await getAuthContext(request, db, requestId);

  // Strictly enforce OPS role and audit.read permission
  requireRole(authContext, SystemRole.OPS);
  requirePermission(authContext, Permissions.AUDIT_READ);

  const url = new URL(request.url);
  const limitParam = url.searchParams.get("limit");
  const limit = limitParam ? Math.min(parseInt(limitParam, 10), 100) : 50;

  const logs = await db
    .select()
    .from(auditLogs)
    .orderBy(desc(auditLogs.createdAt))
    .limit(isNaN(limit) ? 50 : limit);

  return jsonSuccess(logs, requestId, 200, undefined, origin, allowedOrigins);
}
