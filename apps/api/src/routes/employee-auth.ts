import { D1Client } from "@vd/database";
import {
  EmployeeOtpRequestSchema,
  EmployeeOtpVerifySchema,
  getPermissionsForRole,
  SafeUser,
} from "@vd/shared";
import { Env } from "../types";
import { jsonSuccess } from "../utils/response";
import { OtpService } from "../services/otp.service";
import { OtpDeliveryProvider } from "../services/otp-provider.service";
import { AuthService } from "../services/auth.service";
import { extractToken } from "../middleware/auth";

/**
 * Handle Employee OTP Request
 * POST /api/v1/auth/employee/request-otp
 */
export async function handleEmployeeRequestOtp(
  request: Request,
  env: Env,
  db: D1Client,
  requestId: string,
  allowedOrigins: string[] = ["*"],
  customProvider?: OtpDeliveryProvider,
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const rawBody = await request.json();
  const parsed = EmployeeOtpRequestSchema.parse(rawBody);

  const ipAddress =
    request.headers.get("CF-Connecting-IP") ||
    request.headers.get("x-forwarded-for") ||
    undefined;
  const userAgent = request.headers.get("user-agent") || undefined;

  const result = await OtpService.requestOtp(
    db,
    env,
    parsed.phone,
    requestId,
    ipAddress,
    userAgent,
    customProvider,
  );

  return jsonSuccess(result, requestId, 200, undefined, origin, allowedOrigins);
}

/**
 * Handle Employee OTP Verification
 * POST /api/v1/auth/employee/verify-otp
 */
export async function handleEmployeeVerifyOtp(
  request: Request,
  env: Env,
  db: D1Client,
  requestId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const rawBody = await request.json();
  const parsed = EmployeeOtpVerifySchema.parse(rawBody);

  const ipAddress =
    request.headers.get("CF-Connecting-IP") ||
    request.headers.get("x-forwarded-for") ||
    undefined;
  const userAgent = request.headers.get("user-agent") || undefined;

  const result = await OtpService.verifyOtp(
    db,
    env,
    parsed.phone,
    parsed.otp,
    requestId,
    ipAddress,
    userAgent,
  );

  // Attach role permissions to safe user
  const permissions = getPermissionsForRole(result.user.roleName || "EMPLOYEE");
  const userWithPermissions: SafeUser = {
    ...result.user,
    permissions,
  };

  return jsonSuccess(
    {
      token: result.token,
      expiresAt: result.expiresAt,
      user: userWithPermissions,
    },
    requestId,
    200,
    undefined,
    origin,
    allowedOrigins,
  );
}

/**
 * Handle Employee Mobile Logout
 * POST /api/v1/auth/employee/logout
 */
export async function handleEmployeeLogout(
  request: Request,
  _env: Env,
  db: D1Client,
  requestId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const token = extractToken(request);

  if (token) {
    await AuthService.logout(db, token);
  }

  return jsonSuccess(
    { message: "Employee session successfully logged out." },
    requestId,
    200,
    undefined,
    origin,
    allowedOrigins,
  );
}
