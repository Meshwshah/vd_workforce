import { D1Client } from "@vd/database";
import {
  AuthContext,
  SystemRoleType,
  Permission,
  hasPermission,
  getPermissionsForRole,
} from "@vd/shared";
import { ForbiddenError, UnauthorizedError } from "../types";
import { authenticateRequest } from "./auth";

/**
 * Resolves verified AuthContext from the current HTTP request.
 * Throws UnauthorizedError if unauthenticated.
 */
export async function getAuthContext(
  request: Request,
  db: D1Client,
  requestId: string,
): Promise<AuthContext> {
  const { user, sessionId } = await authenticateRequest(request, db);

  if (!user || !user.roleName) {
    throw new UnauthorizedError(
      "Authenticated identity is missing valid role assignment",
    );
  }

  return {
    userId: user.id,
    role: user.roleName,
    roleName: user.roleName,
    clientCompanyId: user.clientCompanyId,
    instituteId: user.instituteId,
    employeeId: user.employeeId,
    sessionId,
    requestId,
  };
}

/**
 * Enforce that the authenticated user possesses one of the allowed system roles.
 * Fails closed with HTTP 403 Forbidden.
 */
export function requireRole(
  authContext: AuthContext,
  allowedRoles:
    SystemRoleType | readonly SystemRoleType[] | string | readonly string[],
): void {
  const rolesArray = Array.isArray(allowedRoles)
    ? allowedRoles
    : [allowedRoles];

  if (!rolesArray.includes(authContext.role)) {
    throw new ForbiddenError(
      `Access denied: Role '${authContext.role}' is not authorized to access this resource`,
    );
  }
}

/**
 * Enforce that the authenticated user's role possesses the required permission(s).
 * Fails closed with HTTP 403 Forbidden.
 */
export function requirePermission(
  authContext: AuthContext,
  requiredPermission: Permission | readonly Permission[],
): void {
  const permissionsArray = Array.isArray(requiredPermission)
    ? requiredPermission
    : [requiredPermission];

  for (const perm of permissionsArray) {
    if (!hasPermission(authContext.role as SystemRoleType, perm)) {
      throw new ForbiddenError(
        `Access denied: Role '${authContext.role}' lacks required permission '${perm}'`,
      );
    }
  }
}

/**
 * Helper to get all granted permissions for the active auth context.
 */
export function getContextPermissions(
  authContext: AuthContext,
): readonly Permission[] {
  return getPermissionsForRole(authContext.role as SystemRoleType);
}
