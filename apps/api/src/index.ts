import { D1Database } from "@vd/database";

export interface Env {
  ENVIRONMENT: string;
  API_VERSION: string;
  DB: D1Database;
  DOCUMENTS: any; // Cloudflare R2Bucket binding
}

export default {
  async fetch(request: Request, env: Env, _ctx: any): Promise<Response> {
    const url = new URL(request.url);

    // Standard JSON response helper
    const json = (data: unknown, status = 200) => {
      return new Response(JSON.stringify(data), {
        status,
        headers: {
          "Content-Type": "application/json",
          "X-Content-Type-Options": "nosniff",
          "X-Frame-Options": "DENY",
        },
      });
    };

    // Healthcheck endpoint
    if (url.pathname === "/health" || url.pathname === "/api/v1/health") {
      try {
        let dbStatus = "untested";
        if (env.DB) {
          // Fast zero-impact health query
          const result = await env.DB.prepare("SELECT 1 as healthy").first();
          dbStatus = result && (result as any).healthy === 1 ? "connected" : "unexpected_result";
        }

        return json({
          status: "healthy",
          timestamp: new Date().toISOString(),
          environment: env.ENVIRONMENT || "development",
          version: env.API_VERSION || "v1",
          services: {
            worker: "online",
            d1_database: dbStatus,
          },
        });
      } catch (_err: unknown) {
        return json(
          {
            status: "degraded",
            timestamp: new Date().toISOString(),
            environment: env.ENVIRONMENT || "development",
            error: "Database connectivity check failed",
          },
          503
        );
      }
    }

    // Default route
    if (url.pathname === "/" || url.pathname === "/api") {
      return json({
        message: "VD Workforce API (Cloudflare Workers Native)",
        environment: env.ENVIRONMENT || "development",
        docs: "/docs",
      });
    }

    return json({ error: "Not Found", path: url.pathname }, 404);
  },
};
