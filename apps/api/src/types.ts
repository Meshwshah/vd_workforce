import { D1Database } from "@vd/database";
import { SafeUser } from "@vd/shared";

// Environment bindings for Cloudflare Workers
export interface Env {
  ENVIRONMENT: string;
  API_VERSION: string;
  DB: D1Database;
  DOCUMENTS?: any; // Cloudflare R2Bucket binding
  SESSION_TTL_HOURS?: string; // Default 24 hours
  MAX_LOGIN_ATTEMPTS?: string; // Default 5 attempts
  LOCKOUT_MINUTES?: string; // Default 15 minutes
  CORS_ALLOWED_ORIGINS?: string; // Default "*" in development
  APP_ENV?: string;
  SMS_GATEWAY_URL?: string;
  SMS_API_KEY?: string;
  AADHAAR_HMAC_KEY?: string;
}

// Request context for tracing and metadata
export interface RequestContext {
  requestId: string;
  startTime: number;
  user?: SafeUser;
  sessionId?: string;
}

// Structured Standard API Response Envelope
export interface ApiResponse<T = unknown> {
  success: true;
  data: T;
  meta?: {
    requestId: string;
    timestamp: string;
    [key: string]: unknown;
  };
}

// Structured Standard API Error Envelope
export interface ApiErrorResponse {
  success: false;
  error: {
    code: string;
    message: string;
    requestId: string;
    details?: unknown;
  };
}

// Base Application Error
export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly details?: unknown;

  constructor(
    message: string,
    statusCode = 500,
    code = "INTERNAL_SERVER_ERROR",
    details?: unknown,
  ) {
    super(message);
    this.name = this.constructor.name;
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export class ValidationError extends AppError {
  constructor(message = "Validation failed", details?: unknown) {
    super(message, 400, "VALIDATION_ERROR", details);
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = "Unauthorized authentication required") {
    super(message, 401, "UNAUTHORIZED");
  }
}

export class ForbiddenError extends AppError {
  constructor(message = "Access forbidden") {
    super(message, 403, "FORBIDDEN");
  }
}

export class NotFoundError extends AppError {
  constructor(message = "Requested resource not found") {
    super(message, 404, "NOT_FOUND");
  }
}

export class ConflictError extends AppError {
  constructor(message = "Resource conflict detected", details?: unknown) {
    super(message, 409, "CONFLICT", details);
  }
}

export class AccountLockedError extends AppError {
  constructor(
    message = "Account temporarily locked due to multiple failed login attempts. Please try again later.",
  ) {
    super(message, 429, "ACCOUNT_LOCKED");
  }
}
