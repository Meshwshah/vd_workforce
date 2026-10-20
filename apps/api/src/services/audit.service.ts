import { D1Client, auditLogs } from "@vd/database";
import { maskAadhaar, maskPan, maskBankAccount } from "@vd/shared";
import { AuthContext } from "@vd/shared";

export interface AuditEventPayload {
  actorUserId?: string | null;
  actorRole: string; // 'OPS', 'CLIENT', 'INSTITUTE', 'EMPLOYEE', 'SYSTEM'
  clientCompanyId?: string | null;
  entityType: string; // 'AUTH', 'USER', 'EMPLOYEE', 'DEPLOYMENT', 'ATTENDANCE', etc.
  entityId: string;
  action: string; // 'CREATE', 'UPDATE', 'DELETE', 'STATUS_CHANGE', 'CORRECTION', 'LOCK', 'LOGIN', 'LOGOUT', 'AUTH_DENIAL'
  beforeState?: unknown;
  afterState?: unknown;
  reason?: string | null;
  requestId?: string | null;
  status?: "SUCCESS" | "DENIED" | "FAILURE";
  ipAddress?: string | null;
  userAgent?: string | null;
}

/**
 * Keys that must be completely redacted from audit logs.
 */
const SENSITIVE_KEYS_TO_REDACT = new Set([
  "password",
  "passwordhash",
  "password_hash",
  "newpassword",
  "oldpassword",
  "token",
  "rawtoken",
  "tokenhash",
  "token_hash",
  "secret",
  "secretkey",
  "otp",
  "code",
  "cookie",
  "aadhaarhash",
  "aadhaar_hash",
]);

/**
 * Recursively sanitize an object or array for audit logging.
 * - Redacts passwords, secret tokens, and hashes.
 * - Masks Aadhaar, PAN, and Bank details using Day 1 masking utilities.
 */
export function sanitizeForAudit(obj: unknown): unknown {
  if (obj === null || obj === undefined) {
    return obj;
  }

  if (typeof obj !== "object") {
    return obj;
  }

  if (Array.isArray(obj)) {
    return obj.map((item) => sanitizeForAudit(item));
  }

  const record = obj as Record<string, unknown>;
  const sanitized: Record<string, unknown> = {};

  for (const [key, val] of Object.entries(record)) {
    const lowerKey = key.toLowerCase();

    // 1. Redact authentication secrets
    if (SENSITIVE_KEYS_TO_REDACT.has(lowerKey)) {
      sanitized[key] = "[REDACTED]";
      continue;
    }

    // 2. Mask statutory PII if present
    if (lowerKey.includes("aadhaar") && typeof val === "string") {
      sanitized[key] = maskAadhaar(val);
      continue;
    }

    if (lowerKey.includes("pan") && typeof val === "string") {
      sanitized[key] = maskPan(val);
      continue;
    }

    if (
      (lowerKey.includes("bankaccount") ||
        lowerKey.includes("accountnumber")) &&
      typeof val === "string"
    ) {
      sanitized[key] = maskBankAccount(val);
      continue;
    }

    // 3. Recurse if nested object
    if (typeof val === "object" && val !== null) {
      sanitized[key] = sanitizeForAudit(val);
    } else {
      sanitized[key] = val;
    }
  }

  return sanitized;
}

export class AuditService {
  /**
   * Record a structured audit trail event in the D1 database.
   */
  static async record(
    db: D1Client,
    payload: AuditEventPayload,
  ): Promise<string> {
    const auditId = crypto.randomUUID();
    const nowIso = new Date().toISOString();

    const beforeStateJson = payload.beforeState
      ? JSON.stringify(sanitizeForAudit(payload.beforeState))
      : null;

    const afterStateJson = payload.afterState
      ? JSON.stringify(sanitizeForAudit(payload.afterState))
      : null;

    await db.insert(auditLogs).values({
      id: auditId,
      actorUserId: payload.actorUserId || null,
      actorRole: payload.actorRole,
      clientCompanyId: payload.clientCompanyId || null,
      entityType: payload.entityType,
      entityId: payload.entityId,
      action: payload.action,
      beforeStateJson,
      afterStateJson,
      reason: payload.reason || null,
      requestId: payload.requestId || null,
      status: payload.status || "SUCCESS",
      ipAddress: payload.ipAddress || null,
      userAgent: payload.userAgent || null,
      createdAt: nowIso,
    });

    return auditId;
  }

  /**
   * Convenience helper to record an audit event from an authenticated request context.
   */
  static async recordFromContext(
    db: D1Client,
    authContext: AuthContext,
    meta: {
      entityType: string;
      entityId: string;
      action: string;
      beforeState?: unknown;
      afterState?: unknown;
      reason?: string | null;
      status?: "SUCCESS" | "DENIED" | "FAILURE";
      ipAddress?: string | null;
      userAgent?: string | null;
    },
  ): Promise<string> {
    return await this.record(db, {
      actorUserId: authContext.userId,
      actorRole: authContext.role,
      clientCompanyId: authContext.clientCompanyId,
      entityType: meta.entityType,
      entityId: meta.entityId,
      action: meta.action,
      beforeState: meta.beforeState,
      afterState: meta.afterState,
      reason: meta.reason,
      requestId: authContext.requestId,
      status: meta.status || "SUCCESS",
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });
  }

  /**
   * Record an authorization denial / security boundary violation.
   */
  static async recordDenial(
    db: D1Client,
    payload: {
      actorUserId?: string | null;
      actorRole: string;
      clientCompanyId?: string | null;
      entityType: string;
      entityId: string;
      reason: string;
      requestId?: string | null;
      ipAddress?: string | null;
      userAgent?: string | null;
      metadata?: unknown;
    },
  ): Promise<string> {
    return await this.record(db, {
      actorUserId: payload.actorUserId || null,
      actorRole: payload.actorRole,
      clientCompanyId: payload.clientCompanyId || null,
      entityType: payload.entityType,
      entityId: payload.entityId,
      action: "AUTH_DENIAL",
      reason: payload.reason,
      afterState: payload.metadata,
      requestId: payload.requestId,
      status: "DENIED",
      ipAddress: payload.ipAddress,
      userAgent: payload.userAgent,
    });
  }
}
