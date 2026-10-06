import { SafeUser, SystemRoleType } from "@vd/shared";

/**
 * Web Navigation Item Definition
 */
export interface NavItem {
  id: string;
  label: string;
  icon: string;
  path: string;
  badge?: string;
  isComingSoon?: boolean;
  scheduledPhase?: string;
}

/**
 * Web Application Context & State
 */
export interface WebAppContext {
  user: SafeUser | null;
  role: SystemRoleType | null;
  token: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  error: string | null;
  activePath: string;
  clientTenantName?: string;
}

/**
 * Route Guard Result
 */
export interface RouteGuardResult {
  allowed: boolean;
  redirectTo?: string;
  reason?: string;
  isEmployeeMobileOnly?: boolean;
}

/**
 * Portal Identity Metadata
 */
export interface PortalMeta {
  role: SystemRoleType;
  title: string;
  subtitle: string;
  basePath: string;
  themeColor: string;
}
