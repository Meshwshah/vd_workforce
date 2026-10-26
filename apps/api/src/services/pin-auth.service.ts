import { eq } from "drizzle-orm";
import {
  D1Client,
  users,
  employeePinCredentials,
  userSessions,
} from "@vd/database";
import { normalizePhone, SafeUser } from "@vd/shared";
import {
  Env,
  UnauthorizedError,
  ValidationError,
  ForbiddenError,
  AccountLockedError,
} from "../types";
import { getConfig } from "../config";
import {
  generateSalt,
  hashPin,
  verifyPinHash,
  generateSessionToken,
  hashToken,
} from "../utils/crypto";
import { AuditService } from "./audit.service";

export interface PinAuthResult {
  token: string;
  expiresAt: string;
  user: SafeUser;
}

export interface PinStatusResult {
  hasPin: boolean;
  isLocked: boolean;
  lockedUntil: string | null;
}

export class PinAuthService {
  public static readonly MAX_PIN_ATTEMPTS = 5;
  public static readonly PIN_LOCKOUT_MINUTES = 15;

  private static readonly WEAK_PINS = new Set([
    "0000",
    "1111",
    "2222",
    "3333",
    "4444",
    "5555",
    "6666",
    "7777",
    "8888",
    "9999",
    "1234",
    "4321",
    "000000",
    "111111",
    "123456",
    "654321",
  ]);

  /**
   * Set up or change a 4-to-6 digit security PIN for an authenticated employee.
   */
  static async setupPin(
    db: D1Client,
    userId: string,
    pin: string,
    requestId: string,
    ipAddress?: string,
    userAgent?: string,
  ): Promise<{ success: boolean; message: string }> {
    if (!/^\d{4,6}$/.test(pin)) {
      throw new ValidationError("PIN must be a 4 to 6 digit numeric code", {
        field: "pin",
      });
    }

    if (this.WEAK_PINS.has(pin)) {
      throw new ValidationError(
        "PIN is too simple. Avoid repetitive or sequential sequences like 1234 or 1111.",
        { field: "pin" },
      );
    }

    const [user] = await db
      .select()
      .from(users)
      .where(eq(users.id, userId));

    if (!user) {
      throw new UnauthorizedError("User profile not found.");
    }

    if (user.status !== "ACTIVE") {
      throw new ForbiddenError("Account is not active.");
    }

    if (!user.employeeId) {
      throw new ForbiddenError(
        "Security PIN setup is restricted to Employee Master accounts.",
      );
    }

    const salt = generateSalt(16);
    const pinHash = await hashPin(pin, salt);
    const nowIso = new Date().toISOString();

    const [existing] = await db
      .select()
      .from(employeePinCredentials)
      .where(eq(employeePinCredentials.userId, userId));

    if (existing) {
      await db
        .update(employeePinCredentials)
        .set({
          pinHash,
          pinSalt: salt,
          failedAttempts: 0,
          lockedUntil: null,
          updatedAt: nowIso,
        })
        .where(eq(employeePinCredentials.id, existing.id));
    } else {
      await db.insert(employeePinCredentials).values({
        id: crypto.randomUUID(),
        userId,
        employeeId: user.employeeId,
        pinHash,
        pinSalt: salt,
        failedAttempts: 0,
        lockedUntil: null,
        createdAt: nowIso,
        updatedAt: nowIso,
      });
    }

    await AuditService.record(db, {
      actorUserId: userId,
      actorRole: "EMPLOYEE",
      entityType: "PIN",
      entityId: userId,
      action: "UPDATE",
      status: "SUCCESS",
      requestId,
      ipAddress,
      userAgent,
      afterState: { event: "PIN_CONFIGURED" },
    });

    return {
      success: true,
      message: "Security PIN has been established successfully.",
    };
  }

  /**
   * Verify mobile number and PIN to establish an authenticated employee session.
   */
  static async verifyPin(
    db: D1Client,
    env: Env,
    phone: string,
    pin: string,
    requestId: string,
    ipAddress?: string,
    userAgent?: string,
  ): Promise<PinAuthResult> {
    const normalized = normalizePhone(phone);
    if (!normalized) {
      throw new ValidationError("Invalid phone number format", {
        field: "phone",
      });
    }

    const now = new Date();
    const nowIso = now.toISOString();

    // 1. Look up user by phone
    const [user] = await db
      .select()
      .from(users)
      .where(eq(users.phone, normalized));

    // Anti-enumeration: Return generic error if user not found, not employee, or inactive
    if (!user || !user.employeeId || user.status !== "ACTIVE") {
      await AuditService.record(db, {
        actorRole: "UNAUTHENTICATED",
        entityType: "PIN",
        entityId: normalized,
        action: "STATUS_CHANGE",
        requestId,
        ipAddress,
        userAgent,
        status: "DENIED",
        reason: "USER_NOT_ELIGIBLE_OR_NOT_FOUND",
      });
      throw new UnauthorizedError("Invalid mobile number or PIN.");
    }

    // 2. Fetch PIN credentials
    const [cred] = await db
      .select()
      .from(employeePinCredentials)
      .where(eq(employeePinCredentials.userId, user.id));

    if (!cred) {
      throw new ValidationError(
        "No security PIN has been established for this mobile number. Please sign in with OTP to set up your PIN.",
        { code: "PIN_NOT_SET" },
      );
    }

    // 3. Check Lockout State
    if (cred.lockedUntil) {
      const lockedUntilDate = new Date(cred.lockedUntil);
      if (lockedUntilDate.getTime() > now.getTime()) {
        const remainingMinutes = Math.max(
          1,
          Math.ceil((lockedUntilDate.getTime() - now.getTime()) / (60 * 1000)),
        );
        throw new AccountLockedError(
          `PIN login is temporarily locked due to multiple failed attempts. Please try again in ${remainingMinutes} minute${remainingMinutes > 1 ? "s" : ""}, or sign in using OTP.`,
        );
      }
    }

    // 4. Verify PIN Hash in Constant Time
    const isValid = await verifyPinHash(pin, cred.pinSalt, cred.pinHash);

    if (!isValid) {
      const newAttempts = cred.failedAttempts + 1;
      let lockedUntil: string | null = null;

      if (newAttempts >= this.MAX_PIN_ATTEMPTS) {
        lockedUntil = new Date(
          now.getTime() + this.PIN_LOCKOUT_MINUTES * 60 * 1000,
        ).toISOString();
      }

      await db
        .update(employeePinCredentials)
        .set({
          failedAttempts: newAttempts,
          lockedUntil,
          updatedAt: nowIso,
        })
        .where(eq(employeePinCredentials.id, cred.id));

      await AuditService.record(db, {
        actorUserId: user.id,
        actorRole: "EMPLOYEE",
        entityType: "PIN",
        entityId: user.id,
        action: "STATUS_CHANGE",
        requestId,
        ipAddress,
        userAgent,
        status: "FAILURE",
        reason: lockedUntil ? "PIN_LOCKED_MAX_ATTEMPTS" : "INVALID_PIN",
        afterState: {
          failedAttempts: newAttempts,
          lockedUntil,
        },
      });

      if (lockedUntil) {
        throw new AccountLockedError(
          `Too many failed PIN attempts. PIN login is locked for ${this.PIN_LOCKOUT_MINUTES} minutes. You may sign in using OTP.`,
        );
      } else {
        const remaining = this.MAX_PIN_ATTEMPTS - newAttempts;
        throw new UnauthorizedError(
          `Incorrect PIN. ${remaining} attempt${remaining > 1 ? "s" : ""} remaining.`,
        );
      }
    }

    // 5. Successful PIN verification: reset failed attempts & lockout
    await db
      .update(employeePinCredentials)
      .set({
        failedAttempts: 0,
        lockedUntil: null,
        updatedAt: nowIso,
      })
      .where(eq(employeePinCredentials.id, cred.id));

    // 6. Establish Authenticated Session Token
    const sessionToken = generateSessionToken();
    const tokenHash = await hashToken(sessionToken);
    const config = getConfig(env);
    const expiresAt = new Date(
      now.getTime() + config.sessionTtlHours * 3600 * 1000,
    ).toISOString();

    await db.insert(userSessions).values({
      id: crypto.randomUUID(),
      userId: user.id,
      tokenHash,
      ipAddress: ipAddress ?? null,
      userAgent: userAgent ?? null,
      expiresAt,
      createdAt: nowIso,
      lastActiveAt: nowIso,
    });

    await db
      .update(users)
      .set({
        lastLoginAt: nowIso,
        updatedAt: nowIso,
      })
      .where(eq(users.id, user.id));

    await AuditService.record(db, {
      actorUserId: user.id,
      actorRole: "EMPLOYEE",
      entityType: "AUTH",
      entityId: user.id,
      action: "LOGIN",
      requestId,
      ipAddress,
      userAgent,
      status: "SUCCESS",
      afterState: { method: "PIN" },
    });

    const safeUser: SafeUser = {
      id: user.id,
      roleId: user.roleId,
      roleName: "EMPLOYEE",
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

  /**
   * Check whether a user has configured a security PIN and whether it is locked.
   */
  static async getPinStatus(
    db: D1Client,
    userId: string,
  ): Promise<PinStatusResult> {
    const [cred] = await db
      .select()
      .from(employeePinCredentials)
      .where(eq(employeePinCredentials.userId, userId));

    if (!cred) {
      return {
        hasPin: false,
        isLocked: false,
        lockedUntil: null,
      };
    }

    const isLocked = Boolean(
      cred.lockedUntil && new Date(cred.lockedUntil).getTime() > Date.now(),
    );

    return {
      hasPin: true,
      isLocked,
      lockedUntil: isLocked ? cred.lockedUntil : null,
    };
  }
}
