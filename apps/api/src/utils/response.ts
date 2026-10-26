import { ApiResponse, ApiErrorResponse } from "../types";

/**
 * Generate a unique UUID v4 request identifier.
 */
export function generateRequestId(): string {
  return crypto.randomUUID();
}

/**
 * Build security and CORS headers.
 */
export function buildHeaders(
  requestId: string,
  extraHeaders?: HeadersInit,
  origin?: string | null,
  allowedOrigins: string[] = ["*"],
): Headers {
  const headers = new Headers(extraHeaders);

  // Security headers
  headers.set("Content-Type", "application/json");
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("X-Frame-Options", "DENY");
  headers.set("X-Request-Id", requestId);
  headers.set(
    "Strict-Transport-Security",
    "max-age=31536000; includeSubDomains",
  );
  headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  headers.set(
    "Content-Security-Policy",
    "default-src 'none'; frame-ancestors 'none';",
  );

  // Day 55: Edge Caching Policy
  // Confidential workforce/tenant API payloads fail-safe to private no-store
  if (!headers.has("Cache-Control")) {
    headers.set("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
  }

  // CORS headers
  if (allowedOrigins.includes("*")) {
    headers.set("Access-Control-Allow-Origin", "*");
  } else if (origin && allowedOrigins.includes(origin)) {
    headers.set("Access-Control-Allow-Origin", origin);
    headers.set("Vary", "Origin");
  }

  headers.set(
    "Access-Control-Allow-Methods",
    "GET, POST, PUT, PATCH, DELETE, OPTIONS",
  );
  headers.set(
    "Access-Control-Allow-Headers",
    "Content-Type, Authorization, X-Request-Id",
  );

  return headers;
}

/**
 * Standard Success Response Envelope
 */
export function jsonSuccess<T>(
  data: T,
  requestId: string,
  status = 200,
  extraHeaders?: HeadersInit,
  origin?: string | null,
  allowedOrigins: string[] = ["*"],
): Response {
  const body: ApiResponse<T> = {
    success: true,
    data,
    meta: {
      requestId,
      timestamp: new Date().toISOString(),
    },
  };

  const headers = buildHeaders(requestId, extraHeaders, origin, allowedOrigins);
  return new Response(JSON.stringify(body), { status, headers });
}

/**
 * Standard Error Response Envelope
 */
export function jsonError(
  code: string,
  message: string,
  requestId: string,
  status = 500,
  details?: unknown,
  extraHeaders?: HeadersInit,
  origin?: string | null,
  allowedOrigins: string[] = ["*"],
): Response {
  const body: ApiErrorResponse = {
    success: false,
    error: {
      code,
      message,
      requestId,
      ...(details !== undefined ? { details } : {}),
    },
  };

  const headers = buildHeaders(requestId, extraHeaders, origin, allowedOrigins);
  return new Response(JSON.stringify(body), { status, headers });
}

/**
 * Handle CORS Preflight (OPTIONS)
 */
export function handleCorsPreflight(
  request: Request,
  requestId: string,
  allowedOrigins: string[] = ["*"],
): Response {
  const origin = request.headers.get("Origin");
  const headers = buildHeaders(requestId, undefined, origin, allowedOrigins);
  headers.set("Access-Control-Max-Age", "86400");
  return new Response(null, { status: 204, headers });
}
