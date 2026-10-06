import { D1Client } from "@vd/database";
import { AuthContext } from "@vd/shared";
import { ForbiddenError } from "../types";
import { ScopeService, ScopedResourceType } from "../services/scope.service";

/**
 * Enforce client tenant scope. Resolves authorized clientCompanyId.
 * Fails closed on tenant boundary violation.
 */
export function enforceClientScope(
  authContext: AuthContext,
  requestedClientId?: string | null,
): string {
  return ScopeService.resolveClientScope(authContext, requestedClientId);
}

/**
 * Enforce institute tenant scope. Resolves authorized instituteId.
 * Fails closed on tenant boundary violation.
 */
export function enforceInstituteScope(
  authContext: AuthContext,
  requestedInstituteId?: string | null,
): string {
  return ScopeService.resolveInstituteScope(authContext, requestedInstituteId);
}

/**
 * Enforce employee access across all roles:
 * - EMPLOYEE: self-only
 * - CLIENT: only workers actively/historically deployed to their company
 * - OPS: global access
 */
export async function enforceEmployeeAccess(
  db: D1Client,
  authContext: AuthContext,
  targetEmployeeId: string,
): Promise<void> {
  if (authContext.role === "EMPLOYEE") {
    ScopeService.verifyEmployeeSelfAccess(authContext, targetEmployeeId);
    return;
  }

  if (authContext.role === "CLIENT") {
    if (!authContext.clientCompanyId) {
      throw new ForbiddenError(
        "Access denied: User is not associated with any client company",
      );
    }

    const hasAccess = await ScopeService.verifyClientEmployeeAccess(
      db,
      authContext.clientCompanyId,
      targetEmployeeId,
    );

    if (!hasAccess) {
      throw new ForbiddenError(
        "Access denied: Employee is not deployed to your client company",
      );
    }
    return;
  }

  if (authContext.role === "OPS") {
    return;
  }

  throw new ForbiddenError(
    `Access denied: Role '${authContext.role}' cannot access employee records`,
  );
}

/**
 * Enforce resource access across any domain entity (IDOR protection).
 */
export async function enforceResourceAccess(
  db: D1Client,
  authContext: AuthContext,
  resourceType: ScopedResourceType,
  resourceId: string,
): Promise<void> {
  const allowed = await ScopeService.verifyResourceAccess(
    db,
    authContext,
    resourceType,
    resourceId,
  );

  if (!allowed) {
    throw new ForbiddenError(
      `Access denied: You are not authorized to access ${resourceType.toLowerCase()} '${resourceId}'`,
    );
  }
}
