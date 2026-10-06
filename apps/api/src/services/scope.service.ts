import { eq, and } from "drizzle-orm";
import {
  D1Client,
  deployments,
  attendanceRecords,
  invoices,
  complianceRecords,
  sites,
  shifts,
  leaveRequests,
  overtimeRequests,
  payslips,
  campusDrives,
} from "@vd/database";
import { AuthContext, SystemRole } from "@vd/shared";
import { ForbiddenError } from "../types";

export type ScopedResourceType =
  | "EMPLOYEE"
  | "DEPLOYMENT"
  | "ATTENDANCE"
  | "INVOICE"
  | "COMPLIANCE"
  | "SITE"
  | "SHIFT"
  | "LEAVE"
  | "OVERTIME"
  | "PAYSLIP"
  | "CAMPUS_DRIVE";

export class ScopeService {
  /**
   * Resolves the effective client company ID for the request.
   * Enforces server-side tenant isolation:
   * - CLIENT users MUST be bound to their own clientCompanyId.
   * - Parameter tampering (e.g. ?clientCompanyId=other) throws HTTP 403.
   * - OPS users may specify a target client or operate globally.
   */
  static resolveClientScope(
    authContext: AuthContext,
    requestedClientId?: string | null,
  ): string {
    if (authContext.role === SystemRole.CLIENT) {
      if (!authContext.clientCompanyId) {
        throw new ForbiddenError(
          "Access denied: Client user is not associated with any client company",
        );
      }

      if (
        requestedClientId &&
        requestedClientId.trim().toLowerCase() !==
          authContext.clientCompanyId.toLowerCase()
      ) {
        throw new ForbiddenError(
          "Tenant boundary violation: Cannot access another client company's resources",
        );
      }

      return authContext.clientCompanyId;
    }

    if (authContext.role === SystemRole.OPS) {
      return requestedClientId || "GLOBAL";
    }

    throw new ForbiddenError(
      `Access denied: Role '${authContext.role}' cannot access client-scoped operational data`,
    );
  }

  /**
   * Resolves the effective institute ID for the request.
   */
  static resolveInstituteScope(
    authContext: AuthContext,
    requestedInstituteId?: string | null,
  ): string {
    if (authContext.role === SystemRole.INSTITUTE) {
      if (!authContext.instituteId) {
        throw new ForbiddenError(
          "Access denied: Institute user is not associated with any institute",
        );
      }

      if (
        requestedInstituteId &&
        requestedInstituteId.trim().toLowerCase() !==
          authContext.instituteId.toLowerCase()
      ) {
        throw new ForbiddenError(
          "Tenant boundary violation: Cannot access another institute's data",
        );
      }

      return authContext.instituteId;
    }

    if (authContext.role === SystemRole.OPS) {
      return requestedInstituteId || "GLOBAL";
    }

    throw new ForbiddenError(
      `Access denied: Role '${authContext.role}' cannot access institute-scoped data`,
    );
  }

  /**
   * Enforces employee self-service scope.
   */
  static verifyEmployeeSelfAccess(
    authContext: AuthContext,
    targetEmployeeId: string,
  ): void {
    if (authContext.role === SystemRole.EMPLOYEE) {
      if (!authContext.employeeId) {
        throw new ForbiddenError(
          "Access denied: User is not linked to any Employee Master record",
        );
      }

      if (targetEmployeeId !== authContext.employeeId) {
        throw new ForbiddenError(
          "Access denied: Workers may only access their own profile and records",
        );
      }
      return;
    }

    if (authContext.role === SystemRole.OPS) {
      return; // OPS has global oversight
    }
  }

  /**
   * Verifies if a worker belongs to a client's scope via deployments.
   * Crucial rule: Employees do NOT have client_company_id in master.
   * Ownership is temporal and determined strictly via the deployments table.
   */
  static async verifyClientEmployeeAccess(
    db: D1Client,
    clientCompanyId: string,
    employeeId: string,
  ): Promise<boolean> {
    const [record] = await db
      .select({ id: deployments.id })
      .from(deployments)
      .where(
        and(
          eq(deployments.clientCompanyId, clientCompanyId),
          eq(deployments.employeeId, employeeId),
        ),
      )
      .limit(1);

    return Boolean(record);
  }

  /**
   * Centralized IDOR verification for domain resources.
   * Prevents horizontal privilege escalation where an authenticated user tampered
   * with resource IDs in URLs or bodies.
   */
  static async verifyResourceAccess(
    db: D1Client,
    authContext: AuthContext,
    resourceType: ScopedResourceType,
    resourceId: string,
  ): Promise<boolean> {
    // 1. OPS role has global oversight across all resources
    if (authContext.role === SystemRole.OPS) {
      return true;
    }

    // 2. CLIENT Tenant Isolation
    if (authContext.role === SystemRole.CLIENT) {
      if (!authContext.clientCompanyId) {
        return false;
      }
      const clientId = authContext.clientCompanyId;

      switch (resourceType) {
        case "EMPLOYEE":
          return await this.verifyClientEmployeeAccess(
            db,
            clientId,
            resourceId,
          );

        case "DEPLOYMENT": {
          const [d] = await db
            .select({ id: deployments.id })
            .from(deployments)
            .where(
              and(
                eq(deployments.id, resourceId),
                eq(deployments.clientCompanyId, clientId),
              ),
            )
            .limit(1);
          return Boolean(d);
        }

        case "ATTENDANCE": {
          const [a] = await db
            .select({ id: attendanceRecords.id })
            .from(attendanceRecords)
            .innerJoin(
              deployments,
              eq(attendanceRecords.deploymentId, deployments.id),
            )
            .where(
              and(
                eq(attendanceRecords.id, resourceId),
                eq(deployments.clientCompanyId, clientId),
              ),
            )
            .limit(1);
          return Boolean(a);
        }

        case "INVOICE": {
          const [inv] = await db
            .select({ id: invoices.id })
            .from(invoices)
            .where(
              and(
                eq(invoices.id, resourceId),
                eq(invoices.clientCompanyId, clientId),
              ),
            )
            .limit(1);
          return Boolean(inv);
        }

        case "COMPLIANCE": {
          const [c] = await db
            .select({ id: complianceRecords.id })
            .from(complianceRecords)
            .where(
              and(
                eq(complianceRecords.id, resourceId),
                eq(complianceRecords.clientCompanyId, clientId),
              ),
            )
            .limit(1);
          return Boolean(c);
        }

        case "SITE": {
          const [s] = await db
            .select({ id: sites.id })
            .from(sites)
            .where(
              and(
                eq(sites.id, resourceId),
                eq(sites.clientCompanyId, clientId),
              ),
            )
            .limit(1);
          return Boolean(s);
        }

        case "SHIFT": {
          const [sh] = await db
            .select({ id: shifts.id })
            .from(shifts)
            .where(
              and(
                eq(shifts.id, resourceId),
                eq(shifts.clientCompanyId, clientId),
              ),
            )
            .limit(1);
          return Boolean(sh);
        }

        default:
          return false;
      }
    }

    // 3. EMPLOYEE Self-Scope
    if (authContext.role === SystemRole.EMPLOYEE) {
      if (!authContext.employeeId) {
        return false;
      }
      const empId = authContext.employeeId;

      switch (resourceType) {
        case "EMPLOYEE":
          return resourceId === empId;

        case "DEPLOYMENT": {
          const [d] = await db
            .select({ id: deployments.id })
            .from(deployments)
            .where(
              and(
                eq(deployments.id, resourceId),
                eq(deployments.employeeId, empId),
              ),
            )
            .limit(1);
          return Boolean(d);
        }

        case "ATTENDANCE": {
          const [a] = await db
            .select({ id: attendanceRecords.id })
            .from(attendanceRecords)
            .where(
              and(
                eq(attendanceRecords.id, resourceId),
                eq(attendanceRecords.employeeId, empId),
              ),
            )
            .limit(1);
          return Boolean(a);
        }

        case "LEAVE": {
          const [l] = await db
            .select({ id: leaveRequests.id })
            .from(leaveRequests)
            .where(
              and(
                eq(leaveRequests.id, resourceId),
                eq(leaveRequests.employeeId, empId),
              ),
            )
            .limit(1);
          return Boolean(l);
        }

        case "OVERTIME": {
          const [ot] = await db
            .select({ id: overtimeRequests.id })
            .from(overtimeRequests)
            .where(
              and(
                eq(overtimeRequests.id, resourceId),
                eq(overtimeRequests.employeeId, empId),
              ),
            )
            .limit(1);
          return Boolean(ot);
        }

        case "PAYSLIP": {
          const [p] = await db
            .select({ id: payslips.id })
            .from(payslips)
            .where(
              and(eq(payslips.id, resourceId), eq(payslips.employeeId, empId)),
            )
            .limit(1);
          return Boolean(p);
        }

        default:
          return false;
      }
    }

    // 4. INSTITUTE Scope
    if (authContext.role === SystemRole.INSTITUTE) {
      if (!authContext.instituteId) {
        return false;
      }
      const instId = authContext.instituteId;

      switch (resourceType) {
        case "CAMPUS_DRIVE": {
          const [cd] = await db
            .select({ id: campusDrives.id })
            .from(campusDrives)
            .where(
              and(
                eq(campusDrives.id, resourceId),
                eq(campusDrives.instituteId, instId),
              ),
            )
            .limit(1);
          return Boolean(cd);
        }

        default:
          return false;
      }
    }

    return false;
  }
}
