import { eq, and } from "drizzle-orm";
import {
  D1Client,
  users,
  roles,
  userSessions,
  loginAttempts,
} from "@vd/database";
import {
  SafeUser,
  AuthSessionResponse,
  LoginRequest,
  UserStatus,
} from "@vd/shared";
import {
  UnauthorizedError,
  ForbiddenError,
  AccountLockedError,
  NotFoundError,
} from "../types";
import {
  verifyPassword,
  generateSessionToken,
  hashToken,
} from "../utils/crypto";
import { AppConfig } from "../config";

export class AuthService {
  /**
   * Authenticate staff user credentials, manage rate-limiting/brute-force lockouts,
   * create a secure session, and return session token + safe user details.
   */
  static async login(
    db: D1Client,
    credentials: LoginRequest,
    meta: { ipAddress?: string | null; userAgent?: string | null },
    config: AppConfig,
  ): Promise<AuthSessionResponse> {
    const normalizedIdentifier = credentials.email.trim().toLowerCase();

    // 1. Check Brute-Force Lockout
    const [existingAttempt] = await db
      .select()
      .from(loginAttempts)
      .where(eq(loginAttempts.identifier, normalizedIdentifier))
      .limit(1);

    if (existingAttempt?.lockedUntil) {
      const lockExpiryTime = new Date(existingAttempt.lockedUntil).getTime();
      const currentTime = Date.now();

      if (lockExpiryTime > currentTime) {
        throw new AccountLockedError();
      }
    }

    // 2. Query User with Role
    const [userRecord] = await db
      .select({
        id: users.id,
        roleId: users.roleId,
        roleName: roles.name,
        clientCompanyId: users.clientCompanyId,
        instituteId: users.instituteId,
        employeeId: users.employeeId,
        email: users.email,
        phone: users.phone,
        passwordHash: users.passwordHash,
        status: users.status,
        lastLoginAt: users.lastLoginAt,
        createdAt: users.createdAt,
      })
      .from(users)
      .leftJoin(roles, eq(users.roleId, roles.id))
      .where(eq(users.email, normalizedIdentifier))
      .limit(1);

    // 3. User Not Found -> Record failed attempt & reject with generic error
    if (!userRecord || !userRecord.passwordHash) {
      await this.recordFailedAttempt(
        db,
        normalizedIdentifier,
        meta.ipAddress,
        existingAttempt,
        config,
      );
      throw new UnauthorizedError("Invalid email or password");
    }

    // 4. Verify PBKDF2 Password Hash
    const isPasswordValid = await verifyPassword(
      credentials.password,
      userRecord.passwordHash,
    );
    if (!isPasswordValid) {
      await this.recordFailedAttempt(
        db,
        normalizedIdentifier,
        meta.ipAddress,
        existingAttempt,
        config,
      );
      throw new UnauthorizedError("Invalid email or password");
    }

    // 5. Check User Account Status
    if (userRecord.status !== "ACTIVE") {
      throw new ForbiddenError(
        `Account is ${userRecord.status.toLowerCase()}. Access denied.`,
      );
    }

    // 6. Reset Login Attempts on Successful Login
    if (existingAttempt) {
      await db
        .update(loginAttempts)
        .set({
          failedAttempts: 0,
          lockedUntil: null,
          updatedAt: new Date().toISOString(),
        })
        .where(eq(loginAttempts.identifier, normalizedIdentifier));
    }

    // 7. Issue Cryptographically Secure Session Token
    const rawToken = generateSessionToken();
    const tokenHash = await hashToken(rawToken);
    const expiresAt = new Date(
      Date.now() + config.sessionTtlHours * 3600 * 1000,
    ).toISOString();
    const nowIso = new Date().toISOString();

    await db.insert(userSessions).values({
      id: crypto.randomUUID(),
      userId: userRecord.id,
      tokenHash,
      ipAddress: meta.ipAddress || null,
      userAgent: meta.userAgent || null,
      expiresAt,
      createdAt: nowIso,
      lastActiveAt: nowIso,
    });

    // 8. Update Last Login Timestamp
    await db
      .update(users)
      .set({
        lastLoginAt: nowIso,
        updatedAt: nowIso,
      })
      .where(eq(users.id, userRecord.id));

    const safeUser: SafeUser = {
      id: userRecord.id,
      roleId: userRecord.roleId,
      roleName: userRecord.roleName || undefined,
      clientCompanyId: userRecord.clientCompanyId,
      instituteId: userRecord.instituteId,
      employeeId: userRecord.employeeId,
      email: userRecord.email,
      phone: userRecord.phone,
      status: userRecord.status as UserStatus,
      lastLoginAt: nowIso,
      createdAt: userRecord.createdAt,
    };

    return {
      token: rawToken,
      expiresAt,
      user: safeUser,
    };
  }

  /**
   * Record a failed login attempt and apply lock if threshold exceeded.
   */
  private static async recordFailedAttempt(
    db: D1Client,
    identifier: string,
    ipAddress?: string | null,
    existingAttempt?: typeof loginAttempts.$inferSelect,
    config?: AppConfig,
  ): Promise<void> {
    const maxAttempts = config?.maxLoginAttempts ?? 5;
    const lockoutMinutes = config?.lockoutMinutes ?? 15;
    const nowIso = new Date().toISOString();

    if (existingAttempt) {
      const newAttempts = existingAttempt.failedAttempts + 1;
      let lockedUntil: string | null = null;

      if (newAttempts >= maxAttempts) {
        lockedUntil = new Date(
          Date.now() + lockoutMinutes * 60 * 1000,
        ).toISOString();
      }

      await db
        .update(loginAttempts)
        .set({
          failedAttempts: newAttempts,
          lockedUntil,
          lastAttemptAt: nowIso,
          ipAddress: ipAddress || existingAttempt.ipAddress,
          updatedAt: nowIso,
        })
        .where(eq(loginAttempts.identifier, identifier));
    } else {
      await db.insert(loginAttempts).values({
        id: crypto.randomUUID(),
        identifier,
        ipAddress: ipAddress || null,
        failedAttempts: 1,
        lockedUntil: null,
        lastAttemptAt: nowIso,
        createdAt: nowIso,
        updatedAt: nowIso,
      });
    }
  }

  /**
   * Validate a session token, returning authenticated safe user and session ID.
   */
  static async validateSession(
    db: D1Client,
    token: string,
  ): Promise<{ user: SafeUser; sessionId: string }> {
    const tokenHash = await hashToken(token);

    // 1. Look up session by token hash
    const [session] = await db
      .select()
      .from(userSessions)
      .where(eq(userSessions.tokenHash, tokenHash))
      .limit(1);

    if (!session) {
      throw new UnauthorizedError("Invalid or expired session token");
    }

    if (session.revokedAt) {
      throw new UnauthorizedError("Session has been revoked");
    }

    const expiresTime = new Date(session.expiresAt).getTime();
    if (expiresTime <= Date.now()) {
      throw new UnauthorizedError("Session has expired");
    }

    // 2. Fetch authenticated user profile
    const [userRecord] = await db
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
        lastLoginAt: users.lastLoginAt,
        createdAt: users.createdAt,
      })
      .from(users)
      .leftJoin(roles, eq(users.roleId, roles.id))
      .where(eq(users.id, session.userId))
      .limit(1);

    if (!userRecord) {
      throw new UnauthorizedError("User associated with session not found");
    }

    if (userRecord.status !== "ACTIVE") {
      throw new ForbiddenError("User account is not active");
    }

    // Update lastActiveAt timestamp
    const nowIso = new Date().toISOString();
    await db
      .update(userSessions)
      .set({ lastActiveAt: nowIso })
      .where(eq(userSessions.id, session.id));

    const safeUser: SafeUser = {
      id: userRecord.id,
      roleId: userRecord.roleId,
      roleName: userRecord.roleName || undefined,
      clientCompanyId: userRecord.clientCompanyId,
      instituteId: userRecord.instituteId,
      employeeId: userRecord.employeeId,
      email: userRecord.email,
      phone: userRecord.phone,
      status: userRecord.status as UserStatus,
      lastLoginAt: userRecord.lastLoginAt,
      createdAt: userRecord.createdAt,
    };

    return {
      user: safeUser,
      sessionId: session.id,
    };
  }

  /**
   * Revoke a user session upon logout.
   */
  static async logout(db: D1Client, token: string): Promise<boolean> {
    const tokenHash = await hashToken(token);
    const nowIso = new Date().toISOString();

    await db
      .update(userSessions)
      .set({ revokedAt: nowIso })
      .where(and(eq(userSessions.tokenHash, tokenHash)));

    return true;
  }

  /**
   * Retrieve current user profile by user ID.
   */
  static async getCurrentUser(db: D1Client, userId: string): Promise<SafeUser> {
    const [record] = await db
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
        lastLoginAt: users.lastLoginAt,
        createdAt: users.createdAt,
      })
      .from(users)
      .leftJoin(roles, eq(users.roleId, roles.id))
      .where(eq(users.id, userId))
      .limit(1);

    if (!record) {
      throw new NotFoundError("User not found");
    }

    return {
      id: record.id,
      roleId: record.roleId,
      roleName: record.roleName || undefined,
      clientCompanyId: record.clientCompanyId,
      instituteId: record.instituteId,
      employeeId: record.employeeId,
      email: record.email,
      phone: record.phone,
      status: record.status as UserStatus,
      lastLoginAt: record.lastLoginAt,
      createdAt: record.createdAt,
    };
  }
}
