import { Env } from "../types";

export interface AppConfig {
  environment: string;
  apiVersion: string;
  sessionTtlHours: number;
  maxLoginAttempts: number;
  lockoutMinutes: number;
  corsAllowedOrigins: string[];
}

export function getConfig(env: Env): AppConfig {
  const sessionTtlHours = env.SESSION_TTL_HOURS
    ? parseInt(env.SESSION_TTL_HOURS, 10)
    : 24;
  const maxLoginAttempts = env.MAX_LOGIN_ATTEMPTS
    ? parseInt(env.MAX_LOGIN_ATTEMPTS, 10)
    : 5;
  const lockoutMinutes = env.LOCKOUT_MINUTES
    ? parseInt(env.LOCKOUT_MINUTES, 10)
    : 15;

  const rawCors = env.CORS_ALLOWED_ORIGINS || "*";
  const corsAllowedOrigins = rawCors
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  return {
    environment: env.ENVIRONMENT || "development",
    apiVersion: env.API_VERSION || "v1",
    sessionTtlHours: isNaN(sessionTtlHours) ? 24 : sessionTtlHours,
    maxLoginAttempts: isNaN(maxLoginAttempts) ? 5 : maxLoginAttempts,
    lockoutMinutes: isNaN(lockoutMinutes) ? 15 : lockoutMinutes,
    corsAllowedOrigins,
  };
}
