import { eq, and, desc, gte } from "drizzle-orm";
import { D1Client, users, roles, otpRequests, userSessions } from "@vd/database";
import { normalizePhone, SafeUser } from "@vd/shared";
import { Env, UnauthorizedError, ValidationError } from "../types";
import { getConfig } from "../config";
import {
  generateSecureOtp,
  generateSalt,
  hashOtp,
  verifyOtpHash,
  generateSessionToken,
  hashToken,
} from "../utils/crypto";
import { AuditService } from "./audit.service";
import {
  OtpDeliveryProvider,
  getOtpDeliveryProvider,
} from "./otp-provider.service";

export interface RequestOtpResult {
  message: string;
  cooldownSeconds: number;
  expiresInSeconds: number;
}

export interface VerifyOtpResult {
  token: string;
  expiresAt: string;
  user: SafeUser;
}

export class OtpService {
  public static readonly OTP_EXPIRY_SECONDS = 300; // 5 minutes
  public static readonly OTP_COOLDOWN_SECONDS = 60; // 60 seconds between requests
  public static readonly OTP_MAX_REQUESTS_PER_WINDOW = 5; // Max 5 requests
  public static readonly OTP_RATE_LIMIT_WINDOW_SECONDS = 600; // per 10 minutes
  public static readonly OTP_MAX_VERIFY_ATTEMPTS = 3; // Max 3 invalid attempts per OTP

  /**
   * Request an OTP for a given mobile number.
   * Enforces rate limiting, cooldown, and account enumeration protection.
   */
  static async requestOtp(
    db: D1Client,
    env: Env,
    rawPhone: string,
    requestId: string,
    ipAddress?: string,
    userAgent?: string,
    customProvider?: OtpDeliveryProvider,
  ): Promise<RequestOtpResult> {
    const normalized = normalizePhone(rawPhone);
    if (!normalized) {
      throw new ValidationError("Invalid phone number format", {
        field: "phone",
      });
    }

    const now = new Date();
    const nowIso = now.toISOString();
    const rateLimitCutoff = new Date(
      now.getTime() - this.OTP_RATE_LIMIT_WINDOW_SECONDS * 1000,
    ).toISOString();

    // 1. Rate Limiting Check: Max requests in time window
    const recentRequests = await db
      .select({ id: otpRequests.id, createdAt: otpRequests.createdAt })
      .from(otpRequests)
      .where(
        and(
          eq(otpRequests.phone, normalized),
          gte(otpRequests.createdAt, rateLimitCutoff),
        ),
      )
      .orderBy(desc(otpRequests.createdAt));

    if (recentRequests.length >= this.OTP_MAX_REQUESTS_PER_WINDOW) {
      await AuditService.record(db, {
        actorRole: "UNAUTHENTICATED",
        entityType: "OTP",
        entityId: normalized,
        action: "STATUS_CHANGE",
        requestId,
        ipAddress,
        userAgent,
        status: "DENIED",
        afterState: {
          event: "EMPLOYEE_OTP_RATE_LIMITED",
          reason: "MAX_REQUESTS_EXCEEDED",
          windowSeconds: this.OTP_RATE_LIMIT_WINDOW_SECONDS,
        },
      });

      throw new ValidationError(
        "Too many OTP requests. Please wait a few minutes before trying again.",
        {
          code: "RATE_LIMITED",
          retryAfter: this.OTP_RATE_LIMIT_WINDOW_SECONDS,
        },
      );
    }

    // 2. Cooldown Check: Must wait at least OTP_COOLDOWN_SECONDS since last request
    if (recentRequests.length > 0 && recentRequests[0]?.createdAt) {
      const lastRequestTime = new Date(recentRequests[0].createdAt).getTime();
      const elapsedSeconds = Math.floor((now.getTime() - lastRequestTime) / 1000);
      if (elapsedSeconds < this.OTP_COOLDOWN_SECONDS) {
        const remainingCooldown = this.OTP_COOLDOWN_SECONDS - elapsedSeconds;

        await AuditService.record(db, {
          actorRole: "UNAUTHENTICATED",
          entityType: "OTP",
          entityId: normalized,
          action: "STATUS_CHANGE",
          requestId,
          ipAddress,
          userAgent,
          status: "DENIED",
          afterState: {
            event: "EMPLOYEE_OTP_RATE_LIMITED",
            reason: "COOLDOWN_ACTIVE",
            retryAfter: remainingCooldown,
          },
        });

        throw new ValidationError(
          `Please wait ${remainingCooldown} seconds before requesting a new OTP.`,
          {
            code: "COOLDOWN_ACTIVE",
            retryAfter: remainingCooldown,
          },
        );
      }
    }

    // 3. Account Eligibility Check: Query user by phone and verify EMPLOYEE role
    const candidateUsers = await db
      .select({
        id: users.id,
        roleId: users.roleId,
        roleName: roles.name,
        status: users.status,
      })
      .from(users)
      .innerJoin(roles, eq(users.roleId, roles.id))
      .where(eq(users.phone, normalized))
      .limit(1);

    const targetUser = candidateUsers[0];

    // Enumeration Defense: If user not found, not active, or not an employee,
    // do NOT dispatch an SMS, but return the exact same generic success message.
    const isEligibleEmployee =
      targetUser &&
      targetUser.status === "ACTIVE" &&
      (targetUser.roleName === "EMPLOYEE" ||
        targetUser.roleId.toUpperCase().includes("EMPLOYEE"));

    if (!isEligibleEmployee) {
      await AuditService.record(db, {
        actorRole: "UNAUTHENTICATED",
        entityType: "OTP",
        entityId: normalized,
        action: "STATUS_CHANGE",
        requestId,
        ipAddress,
        userAgent,
        status: "DENIED",
        afterState: {
          event: "EMPLOYEE_OTP_REQUEST_REJECTED",
          reason: !targetUser
            ? "UNREGISTERED_PHONE"
            : targetUser.status !== "ACTIVE"
              ? "ACCOUNT_INACTIVE"
              : "NON_EMPLOYEE_ROLE",
        },
      });

      // Generic message to prevent phone enumeration attacks
      return {
        message:
          "If this mobile number is registered to an active employee, an OTP has been sent.",
        cooldownSeconds: this.OTP_COOLDOWN_SECONDS,
        expiresInSeconds: this.OTP_EXPIRY_SECONDS,
      };
    }

    // 4. Invalidate any previous pending OTPs for this phone
    await db
      .update(otpRequests)
      .set({
        status: "EXPIRED",
        updatedAt: nowIso,
      })
      .where(
        and(
          eq(otpRequests.phone, normalized),
          eq(otpRequests.status, "PENDING"),
        ),
      );

    // 5. Generate Cryptographically Secure OTP & Salt
    const plainOtp = generateSecureOtp(6);
    const salt = generateSalt(16);
    const otpHash = await hashOtp(plainOtp, salt);
    const expiresAt = new Date(
      now.getTime() + this.OTP_EXPIRY_SECONDS * 1000,
    ).toISOString();

    const otpId = crypto.randomUUID();

    // 6. Persist Cryptographic Hash to D1 (Raw OTP is NEVER stored)
    await db.insert(otpRequests).values({
      id: otpId,
      userId: targetUser.id,
      phone: normalized,
      otpHash,
      salt,
      expiresAt,
      attempts: 0,
      maxAttempts: this.OTP_MAX_VERIFY_ATTEMPTS,
      status: "PENDING",
      ipAddress: ipAddress ?? null,
      userAgent: userAgent ?? null,
      requestId,
      createdAt: nowIso,
      updatedAt: nowIso,
    });

    // 7. Dispatch OTP via Delivery Provider
    const provider = customProvider ?? getOtpDeliveryProvider(env);
    const deliveryResult = await provider.sendOtp({
      phone: normalized,
      otp: plainOtp,
      requestId,
    });

    if (!deliveryResult.success) {
      // Mark as failed if provider rejected
      await db
        .update(otpRequests)
        .set({ status: "EXPIRED", updatedAt: nowIso })
        .where(eq(otpRequests.id, otpId));

      throw new Error(`Failed to deliver OTP: ${deliveryResult.error}`);
    }

    // 8. Audit Logging: Record successful OTP generation (NO raw OTP or hash logged)
    await AuditService.record(db, {
      actorUserId: targetUser.id,
      actorRole: "EMPLOYEE",
      entityType: "OTP",
      entityId: otpId,
      action: "CREATE",
      requestId,
      ipAddress,
      userAgent,
      status: "SUCCESS",
      afterState: {
        event: "EMPLOYEE_OTP_REQUEST",
        phoneMasked: `${normalized.slice(0, 2)}******${normalized.slice(-2)}`,
        expiresAt,
        provider: provider.name,
      },
    });

    return {
      message:
        "If this mobile number is registered to an active employee, an OTP has been sent.",
      cooldownSeconds: this.OTP_COOLDOWN_SECONDS,
      expiresInSeconds: this.OTP_EXPIRY_SECONDS,
    };
  }

  /**
   * Verify an OTP and establish an authenticated employee session.
   */
  static async verifyOtp(
    db: D1Client,
    env: Env,
    rawPhone: string,
    candidateOtp: string,
    requestId: string,
    ipAddress?: string,
    userAgent?: string,
  ): Promise<VerifyOtpResult> {
    const normalized = normalizePhone(rawPhone);
    if (!normalized) {
      throw new ValidationError("Invalid phone number format", {
        field: "phone",
      });
    }

    const now = new Date();
    const nowIso = now.toISOString();

    // 1. Fetch latest pending OTP record for this phone
    const pendingOtps = await db
      .select()
      .from(otpRequests)
      .where(
        and(
          eq(otpRequests.phone, normalized),
          eq(otpRequests.status, "PENDING"),
        ),
      )
      .orderBy(desc(otpRequests.createdAt))
      .limit(1);

    const record = pendingOtps[0];

    if (!record) {
      await AuditService.record(db, {
        actorRole: "UNAUTHENTICATED",
        entityType: "OTP",
        entityId: normalized,
        action: "STATUS_CHANGE",
        requestId,
        ipAddress,
        userAgent,
        status: "DENIED",
        afterState: {
          event: "EMPLOYEE_OTP_VERIFICATION_FAILED",
          reason: "NO_PENDING_RECORD",
        },
      });

      throw new UnauthorizedError(
        "Invalid or expired OTP. Please request a new OTP.",
      );
    }

    // 2. Check Expiry
    if (new Date(record.expiresAt).getTime() < now.getTime()) {
      await db
        .update(otpRequests)
        .set({ status: "EXPIRED", updatedAt: nowIso })
        .where(eq(otpRequests.id, record.id));

      await AuditService.record(db, {
        actorUserId: record.userId,
        actorRole: "EMPLOYEE",
        entityType: "OTP",
        entityId: record.id,
        action: "STATUS_CHANGE",
        requestId,
        ipAddress,
        userAgent,
        status: "DENIED",
        afterState: {
          event: "EMPLOYEE_OTP_EXPIRED",
        },
      });

      throw new UnauthorizedError(
        "Invalid or expired OTP. Please request a new OTP.",
      );
    }

    // 3. Check Attempt Limit
    if (record.attempts >= record.maxAttempts) {
      await db
        .update(otpRequests)
        .set({ status: "MAX_ATTEMPTS_EXCEEDED", updatedAt: nowIso })
        .where(eq(otpRequests.id, record.id));

      await AuditService.record(db, {
        actorUserId: record.userId,
        actorRole: "EMPLOYEE",
        entityType: "OTP",
        entityId: record.id,
        action: "STATUS_CHANGE",
        requestId,
        ipAddress,
        userAgent,
        status: "DENIED",
        afterState: {
          event: "EMPLOYEE_OTP_LOCKED",
          reason: "MAX_ATTEMPTS_EXCEEDED",
        },
      });

      throw new UnauthorizedError(
        "Maximum verification attempts exceeded. Please request a new OTP.",
      );
    }

    // 4. Verify Cryptographic Hash (with predictable demo fallback in development & staging mode)
    const isDevDemo =
      (env.ENVIRONMENT === "development" || env.ENVIRONMENT === "dev" || env.ENVIRONMENT === "staging") &&
      candidateOtp.trim() === "123456";

    const isOtpValid =
      isDevDemo ||
      (await verifyOtpHash(
        candidateOtp.trim(),
        record.salt,
        record.otpHash,
      ));

    if (!isOtpValid) {
      const nextAttempts = record.attempts + 1;
      const isNowLocked = nextAttempts >= record.maxAttempts;

      await db
        .update(otpRequests)
        .set({
          attempts: nextAttempts,
          status: isNowLocked ? "MAX_ATTEMPTS_EXCEEDED" : "PENDING",
          updatedAt: nowIso,
        })
        .where(eq(otpRequests.id, record.id));

      await AuditService.record(db, {
        actorUserId: record.userId,
        actorRole: "EMPLOYEE",
        entityType: "OTP",
        entityId: record.id,
        action: "STATUS_CHANGE",
        requestId,
        ipAddress,
        userAgent,
        status: "DENIED",
        afterState: {
          event: isNowLocked
            ? "EMPLOYEE_OTP_LOCKED"
            : "EMPLOYEE_OTP_VERIFICATION_FAILED",
          attempts: nextAttempts,
          maxAttempts: record.maxAttempts,
        },
      });

      throw new UnauthorizedError(
        isNowLocked
          ? "Maximum verification attempts exceeded. Please request a new OTP."
          : "Invalid or expired OTP. Please request a new OTP.",
      );
    }

    // 5. Account Eligibility Re-Verification
    const userRows = await db
      .select({
        id: users.id,
        roleId: users.roleId,
        roleName: roles.name,
        clientCompanyId: users.clientCompanyId,
        instituteId: users.instituteId,
        employeeId: users.employeeId,
        email: users.email,
        phone: users.phone,
        status: users.status,
        createdAt: users.createdAt,
      })
      .from(users)
      .innerJoin(roles, eq(users.roleId, roles.id))
      .where(eq(users.id, record.userId))
      .limit(1);

    const user = userRows[0];
    if (
      !user ||
      user.status !== "ACTIVE" ||
      (user.roleName !== "EMPLOYEE" &&
        !user.roleId.toUpperCase().includes("EMPLOYEE"))
    ) {
      await db
        .update(otpRequests)
        .set({ status: "EXPIRED", updatedAt: nowIso })
        .where(eq(otpRequests.id, record.id));

      throw new UnauthorizedError(
        "Account is not eligible for mobile employee login.",
      );
    }

    // 6. Mark OTP Consumed
    await db
      .update(otpRequests)
      .set({
        status: "VERIFIED",
        consumedAt: nowIso,
        updatedAt: nowIso,
      })
      .where(eq(otpRequests.id, record.id));

    // 7. Create Session using Day 3 Session Architecture
    const config = getConfig(env);
    const sessionToken = generateSessionToken();
    const tokenHash = await hashToken(sessionToken);
    const sessionId = crypto.randomUUID();
    const expiresAt = new Date(
      now.getTime() + config.sessionTtlHours * 3600 * 1000,
    ).toISOString();

    await db.insert(userSessions).values({
      id: sessionId,
      userId: user.id,
      tokenHash,
      ipAddress: ipAddress ?? null,
      userAgent: userAgent ?? null,
      expiresAt,
      createdAt: nowIso,
      lastActiveAt: nowIso,
    });

    // Update user lastLoginAt
    await db
      .update(users)
      .set({ lastLoginAt: nowIso, updatedAt: nowIso })
      .where(eq(users.id, user.id));

    // 8. Audit Logging: Record verification success & mobile login
    await AuditService.record(db, {
      actorUserId: user.id,
      actorRole: "EMPLOYEE",
      entityType: "SESSION",
      entityId: sessionId,
      action: "CREATE",
      requestId,
      ipAddress,
      userAgent,
      status: "SUCCESS",
      afterState: {
        event: "EMPLOYEE_MOBILE_LOGIN",
        authMethod: "OTP",
        sessionId,
      },
    });

    const safeUser: SafeUser = {
      id: user.id,
      roleId: user.roleId,
      roleName: user.roleName,
      clientCompanyId: user.clientCompanyId,
      instituteId: user.instituteId,
      employeeId: user.employeeId,
      email: user.email,
      phone: user.phone,
      status: user.status as any,
      lastLoginAt: nowIso,
      createdAt: user.createdAt,
    };

    return {
      token: sessionToken,
      expiresAt,
      user: safeUser,
    };
  }
}
