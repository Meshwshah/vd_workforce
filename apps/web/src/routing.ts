import { SafeUser, SystemRole, SystemRoleType } from "@vd/shared";
import { RouteGuardResult } from "./types";

/**
 * Resolve the authoritative root portal path for an authenticated user role.
 */
export function resolveRoleHomePath(role: SystemRoleType | string | null): string {
  switch (role) {
    case SystemRole.OPS:
      return "/ops";
    case SystemRole.CLIENT:
      return "/client";
    case SystemRole.INSTITUTE:
      return "/institute";
    case SystemRole.EMPLOYEE:
      return "/employee-notice";
    default:
      return "/login";
  }
}

/**
 * Normalize and strip query parameters/trailing slashes for path matching.
 */
export function normalizePath(path: string): string {
  const withoutQuery = path.split("?")[0] || "/";
  if (withoutQuery.length > 1 && withoutQuery.endsWith("/")) {
    return withoutQuery.slice(0, -1);
  }
  return withoutQuery || "/";
}

/**
 * Client Portal Tenant Safety Assertion
 * Section 11: The Client Portal must NEVER determine tenant identity from URL parameters,
 * query parameters, localStorage, frontend state, hidden form fields, or client-supplied company IDs.
 */
export function getAuthoritativeClientTenantId(
  user: SafeUser | null,
): string | null {
  if (!user || user.roleName !== SystemRole.CLIENT) {
    return null;
  }
  // Strictly derived from verified server session
  return user.clientCompanyId || null;
}

/**
 * Route Guard & Role-Based Access Control
 * Enforces UX navigation guards while backend maintains authoritative server-side authorization.
 */
export function checkRouteAccess(
  path: string,
  user: SafeUser | null,
): RouteGuardResult {
  const cleanPath = normalizePath(path);

  // 1. Unauthenticated Requests
  if (!user) {
    if (cleanPath === "/login" || cleanPath === "/unauthorized") {
      return { allowed: true };
    }
    return {
      allowed: false,
      redirectTo: "/login",
      reason: "Authentication required to access protected portals",
    };
  }

  // 2. Field Workers (EMPLOYEE Role)
  // Section 10: The Employee role belongs exclusively to the Flutter mobile application.
  // Never expose Ops, Client, or Institute web dashboards to field employees.
  if (user.roleName === SystemRole.EMPLOYEE) {
    if (cleanPath === "/employee-notice") {
      return { allowed: true, isEmployeeMobileOnly: true };
    }
    return {
      allowed: false,
      redirectTo: "/employee-notice",
      reason:
        "The employee self-service experience is provided exclusively via the Employee Mobile Application.",
      isEmployeeMobileOnly: true,
    };
  }

  // 3. Authenticated Web Users visiting Root or Login
  if (cleanPath === "/" || cleanPath === "/login") {
    const home = resolveRoleHomePath(user.roleName as SystemRoleType);
    return {
      allowed: false,
      redirectTo: home,
      reason: "Redirecting authenticated user to designated portal",
    };
  }

  // 4. Role-Specific Portal Route Protection
  const role = user.roleName;

  if (cleanPath.startsWith("/ops")) {
    if (role === SystemRole.OPS) {
      return { allowed: true };
    }
    return {
      allowed: false,
      redirectTo: resolveRoleHomePath(role as SystemRoleType),
      reason: "Access forbidden: Internal Ops privileges required",
    };
  }

  if (cleanPath.startsWith("/client")) {
    if (role === SystemRole.CLIENT) {
      // Assert client tenant identity exists
      if (!user.clientCompanyId) {
        return {
          allowed: false,
          redirectTo: "/unauthorized",
          reason: "Client user account is missing corporate tenant linkage",
        };
      }
      return { allowed: true };
    }
    return {
      allowed: false,
      redirectTo: resolveRoleHomePath(role as SystemRoleType),
      reason: "Access forbidden: Client portal access requires CLIENT role",
    };
  }

  if (cleanPath.startsWith("/institute")) {
    if (role === SystemRole.INSTITUTE) {
      if (!user.instituteId) {
        return {
          allowed: false,
          redirectTo: "/unauthorized",
          reason: "Institute user account is missing partner institute linkage",
        };
      }
      return { allowed: true };
    }
    return {
      allowed: false,
      redirectTo: resolveRoleHomePath(role as SystemRoleType),
      reason: "Access forbidden: Institute portal access requires INSTITUTE role",
    };
  }

  // 5. System State Pages
  if (
    cleanPath === "/unauthorized" ||
    cleanPath === "/forbidden" ||
    cleanPath === "/not-found"
  ) {
    return { allowed: true };
  }

  // 6. Unknown Path -> 404
  return {
    allowed: false,
    redirectTo: "/not-found",
    reason: "Requested path does not exist",
  };
}
