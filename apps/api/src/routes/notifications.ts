import { D1Client } from "@vd/database";
import {
  SendNotificationRequestSchema,
  NotificationLogFilterSchema,
  SystemRole,
} from "@vd/shared";
import { Env, ForbiddenError } from "../types";
import { jsonSuccess } from "../utils/response";
import { getAuthContext } from "../middleware/rbac";
import { NotificationService } from "../services/notification.service";

/**
 * POST /api/v1/notifications/send
 * On-demand notification dispatch triggered by authorized Operations staff.
 */
export async function handleSendNotification(
  request: Request,
  _env: Env,
  db: D1Client,
  requestId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const authContext = await getAuthContext(request, db, requestId);

  if (authContext.role !== SystemRole.OPS) {
    throw new ForbiddenError("Only Operations staff can trigger on-demand notifications");
  }

  const rawBody = await request.json();
  const validated = SendNotificationRequestSchema.parse(rawBody);

  const meta = {
    requestId,
    ipAddress: request.headers.get("CF-Connecting-IP") || undefined,
    userAgent: request.headers.get("User-Agent") || undefined,
  };

  const result = await NotificationService.dispatchNotification(
    db,
    validated,
    authContext,
    meta,
  );

  return jsonSuccess(result, requestId, 201, undefined, origin, allowedOrigins);
}

/**
 * GET /api/v1/notifications/logs
 * Queries delivery logs with channel, status, and recipient filters.
 */
export async function handleListNotificationLogs(
  request: Request,
  _env: Env,
  db: D1Client,
  requestId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const authContext = await getAuthContext(request, db, requestId);

  const url = new URL(request.url);
  const filterParams: Record<string, any> = {};

  if (url.searchParams.has("channel")) filterParams.channel = url.searchParams.get("channel");
  if (url.searchParams.has("status")) filterParams.status = url.searchParams.get("status");
  if (url.searchParams.has("templateId")) filterParams.templateId = url.searchParams.get("templateId");
  if (url.searchParams.has("recipient")) filterParams.recipient = url.searchParams.get("recipient");
  if (url.searchParams.has("limit")) filterParams.limit = url.searchParams.get("limit");
  if (url.searchParams.has("offset")) filterParams.offset = url.searchParams.get("offset");

  const validated = NotificationLogFilterSchema.parse(filterParams);
  const result = await NotificationService.listNotificationLogs(db, validated, authContext);

  return jsonSuccess(result, requestId, 200, undefined, origin, allowedOrigins);
}
