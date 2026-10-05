import { D1Client } from "@vd/database";
import { SafeUser } from "@vd/shared";
import { UnauthorizedError } from "../types";
import { AuthService } from "../services/auth.service";

/**
 * Extract bearer token from Authorization header or cookie.
 */
export function extractToken(request: Request): string | null {
  const authHeader = request.headers.get("Authorization");
  if (authHeader) {
    const parts = authHeader.split(" ");
    if (
      parts.length === 2 &&
      parts[0]?.toLowerCase() === "bearer" &&
      parts[1]
    ) {
      return parts[1].trim();
    }
  }

  // Fallback to cookie check: session=<token>
  const cookieHeader = request.headers.get("Cookie");
  if (cookieHeader) {
    const cookies = cookieHeader.split(";").map((c) => c.trim());
    for (const cookie of cookies) {
      if (cookie.startsWith("session=")) {
        return cookie.substring("session=".length).trim();
      }
    }
  }

  return null;
}

/**
 * Authenticate request using session token. Throws UnauthorizedError if unauthenticated.
 */
export async function authenticateRequest(
  request: Request,
  db: D1Client,
): Promise<{ user: SafeUser; sessionId: string }> {
  const token = extractToken(request);
  if (!token) {
    throw new UnauthorizedError("Authentication token is missing or malformed");
  }

  return await AuthService.validateSession(db, token);
}

/**
 * Optionally authenticate request if token is provided.
 */
export async function optionalAuthenticateRequest(
  request: Request,
  db: D1Client,
): Promise<{ user: SafeUser; sessionId: string } | null> {
  const token = extractToken(request);
  if (!token) {
    return null;
  }

  try {
    return await AuthService.validateSession(db, token);
  } catch (_err) {
    return null;
  }
}
