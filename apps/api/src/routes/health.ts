import { Env } from "../types";
import { jsonSuccess, jsonError } from "../utils/response";

export async function handleHealthCheck(
  request: Request,
  env: Env,
  requestId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");

  try {
    let dbStatus = "unconfigured";
    if (env.DB) {
      const result = await env.DB.prepare("SELECT 1 as healthy").first();
      dbStatus =
        result && (result as any).healthy === 1
          ? "connected"
          : "unexpected_result";
    }

    return jsonSuccess(
      {
        status: "healthy",
        environment: env.ENVIRONMENT || "development",
        version: env.API_VERSION || "v1",
        services: {
          worker: "online",
          database: dbStatus,
        },
      },
      requestId,
      200,
      { "Cache-Control": "public, max-age=15, stale-while-revalidate=30" },
      origin,
      allowedOrigins,
    );
  } catch (_err) {
    return jsonError(
      "SERVICE_DEGRADED",
      "Database health check failed",
      requestId,
      503,
      {
        status: "degraded",
        services: {
          worker: "online",
          database: "unavailable",
        },
      },
      undefined,
      origin,
      allowedOrigins,
    );
  }
}
