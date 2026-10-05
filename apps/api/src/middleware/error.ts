import { ZodError } from "zod";
import { AppError } from "../types";
import { jsonError } from "../utils/response";

/**
 * Central Error Handler for Cloudflare Workers API.
 * Intercepts all rejected promises/thrown errors and converts them to standard API error envelopes.
 */
export function handleError(
  error: unknown,
  requestId: string,
  origin?: string | null,
  allowedOrigins: string[] = ["*"],
): Response {
  // 1. Zod Validation Errors
  if (error instanceof ZodError) {
    const formattedDetails = error.errors.map((err) => ({
      path: err.path.join("."),
      message: err.message,
      code: err.code,
    }));

    return jsonError(
      "VALIDATION_ERROR",
      "Request validation failed",
      requestId,
      400,
      formattedDetails,
      undefined,
      origin,
      allowedOrigins,
    );
  }

  // 2. Malformed JSON Body Errors
  if (error instanceof SyntaxError && error.message.includes("JSON")) {
    return jsonError(
      "MALFORMED_JSON",
      "Invalid JSON payload in request body",
      requestId,
      400,
      undefined,
      undefined,
      origin,
      allowedOrigins,
    );
  }

  // 3. Known App Errors
  if (error instanceof AppError) {
    return jsonError(
      error.code,
      error.message,
      requestId,
      error.statusCode,
      error.details,
      undefined,
      origin,
      allowedOrigins,
    );
  }

  // 4. Unknown / Internal Errors - Never leak internal details or stack traces
  console.error(`[UnhandledError] Request ID: ${requestId}`, error);

  return jsonError(
    "INTERNAL_SERVER_ERROR",
    "An unexpected error occurred. Please contact system support.",
    requestId,
    500,
    undefined,
    undefined,
    origin,
    allowedOrigins,
  );
}
