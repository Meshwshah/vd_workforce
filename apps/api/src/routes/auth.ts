import { D1Client } from "@vd/database";
import {
  LoginRequestSchema,
  getPermissionsForRole,
  SafeUser,
} from "@vd/shared";
import { Env } from "../types";
import { getConfig } from "../config";
import { jsonSuccess } from "../utils/response";
import { AuthService } from "../services/auth.service";
import { AuditService } from "../services/audit.service";
import {
  authenticateRequest,
  optionalAuthenticateRequest,
  extractToken,
} from "../middleware/auth";

/**
 * Staff Login Route Handler
 * POST /api/v1/auth/login or POST /api/auth/login
 */
export async function handleLogin(
  request: Request,
  env: Env,
  db: D1Client,
  requestId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const config = getConfig(env);

  // Parse and validate request body
  const rawBody = await request.json();
  const credentials = LoginRequestSchema.parse(rawBody);

  const ipAddress =
    request.headers.get("CF-Connecting-IP") ||
    request.headers.get("x-forwarded-for") ||
    null;
  const userAgent = request.headers.get("user-agent") || null;

  try {
    const result = await AuthService.login(
      db,
      credentials,
      { ipAddress, userAgent },
      config,
    );

    // Attach role permissions to safe user
    const permissions = getPermissionsForRole(result.user.roleName || "");
    const userWithPermissions: SafeUser = {
      ...result.user,
      permissions,
    };

    // Record successful login in audit log
    await AuditService.record(db, {
      actorUserId: result.user.id,
      actorRole: result.user.roleName || "OPS",
      clientCompanyId: result.user.clientCompanyId,
      entityType: "AUTH",
      entityId: result.user.id,
      action: "LOGIN",
      status: "SUCCESS",
      requestId,
      ipAddress,
      userAgent,
    });

    // Calculate cookie max age
    const maxAgeSeconds = config.sessionTtlHours * 3600;
    const isProd =
      config.environment === "production" || config.environment === "staging";
    const secureFlag = isProd ? "; Secure" : "";
    const cookieHeader = `session=${result.token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSeconds}${secureFlag}`;

    return jsonSuccess(
      {
        ...result,
        user: userWithPermissions,
      },
      requestId,
      200,
      { "Set-Cookie": cookieHeader },
      origin,
      allowedOrigins,
    );
  } catch (error) {
    // Record failed login attempt in audit log
    await AuditService.record(db, {
      actorUserId: null,
      actorRole: "SYSTEM",
      entityType: "AUTH",
      entityId: credentials.email.toLowerCase(),
      action: "LOGIN",
      status: "FAILURE",
      reason: error instanceof Error ? error.message : "Authentication failed",
      requestId,
      ipAddress,
      userAgent,
    });
    throw error;
  }
}

/**
 * Staff Logout Route Handler
 * POST /api/v1/auth/logout or POST /api/auth/logout
 */
export async function handleLogout(
  request: Request,
  env: Env,
  db: D1Client,
  requestId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const config = getConfig(env);
  const token = extractToken(request);
  const ipAddress =
    request.headers.get("CF-Connecting-IP") ||
    request.headers.get("x-forwarded-for") ||
    null;
  const userAgent = request.headers.get("user-agent") || null;

  if (token) {
    const auth = await optionalAuthenticateRequest(request, db);
    await AuthService.logout(db, token);

    if (auth) {
      await AuditService.record(db, {
        actorUserId: auth.user.id,
        actorRole: auth.user.roleName || "OPS",
        clientCompanyId: auth.user.clientCompanyId,
        entityType: "AUTH",
        entityId: auth.user.id,
        action: "LOGOUT",
        status: "SUCCESS",
        requestId,
        ipAddress,
        userAgent,
      });
    }
  }

  const isProd =
    config.environment === "production" || config.environment === "staging";
  const secureFlag = isProd ? "; Secure" : "";
  const clearCookieHeader = `session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT${secureFlag}`;

  return jsonSuccess(
    { message: "Logged out successfully" },
    requestId,
    200,
    { "Set-Cookie": clearCookieHeader },
    origin,
    allowedOrigins,
  );
}

/**
 * Current Authenticated Staff Profile Route Handler
 * GET /api/v1/auth/me or GET /api/auth/me
 */
export async function handleMe(
  request: Request,
  _env: Env,
  db: D1Client,
  requestId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const auth = await authenticateRequest(request, db);

  const permissions = getPermissionsForRole(auth.user.roleName || "");
  const safeUser: SafeUser = {
    ...auth.user,
    permissions,
  };

  return jsonSuccess(
    safeUser,
    requestId,
    200,
    undefined,
    origin,
    allowedOrigins,
  );
}
