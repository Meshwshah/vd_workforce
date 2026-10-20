import { D1Client } from "@vd/database";
import { Permissions } from "@vd/shared";
import { Env } from "../types";
import { jsonSuccess } from "../utils/response";
import { getAuthContext, requirePermission } from "../middleware/rbac";
import { ClientService } from "../services/client.service";

/**
 * GET /api/v1/clients
 * Lists client companies with search, status filtering, and pagination.
 * Confined strictly to OPS administrators with CLIENTS_READ permission.
 */
export async function handleListClients(
  request: Request,
  _env: Env,
  db: D1Client,
  requestId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const authContext = await getAuthContext(request, db, requestId);
  requirePermission(authContext, Permissions.CLIENTS_READ);

  const url = new URL(request.url);
  const rawQuery = {
    search: url.searchParams.get("search") || undefined,
    status: url.searchParams.get("status") || undefined,
    contractStatus: url.searchParams.get("contractStatus") || undefined,
    page: url.searchParams.get("page") || undefined,
    limit: url.searchParams.get("limit") || undefined,
  };

  const result = await ClientService.listClients(db, rawQuery, authContext);
  return jsonSuccess(result, requestId, 200, undefined, origin, allowedOrigins);
}

/**
 * POST /api/v1/clients
 * Creates a new client company with contract terms and integer paise billing rate.
 * Confined strictly to OPS administrators with CLIENTS_MANAGE permission.
 */
export async function handleCreateClient(
  request: Request,
  _env: Env,
  db: D1Client,
  requestId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const authContext = await getAuthContext(request, db, requestId);
  requirePermission(authContext, Permissions.CLIENTS_MANAGE);

  const rawBody = await request.json();
  const ipAddress =
    request.headers.get("CF-Connecting-IP") ||
    request.headers.get("x-forwarded-for") ||
    undefined;
  const userAgent = request.headers.get("user-agent") || undefined;

  const client = await ClientService.createClient(db, rawBody, authContext, {
    requestId,
    ipAddress,
    userAgent,
  });

  return jsonSuccess(client, requestId, 201, undefined, origin, allowedOrigins);
}

/**
 * GET /api/v1/clients/:id
 * Fetches a single client company's details, contract terms, and billing rate.
 * Accessible to OPS administrators (all clients) and CLIENT users (own bound company only).
 */
export async function handleGetClient(
  request: Request,
  _env: Env,
  db: D1Client,
  clientId: string,
  requestId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const authContext = await getAuthContext(request, db, requestId);

  const client = await ClientService.getClientById(db, clientId, authContext);
  return jsonSuccess(client, requestId, 200, undefined, origin, allowedOrigins);
}

/**
 * PATCH /api/v1/clients/:id
 * Updates an existing client company's details, contract terms, status, or billing rates.
 * Confined strictly to OPS administrators with CLIENTS_MANAGE permission.
 */
export async function handleUpdateClient(
  request: Request,
  _env: Env,
  db: D1Client,
  clientId: string,
  requestId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const authContext = await getAuthContext(request, db, requestId);
  requirePermission(authContext, Permissions.CLIENTS_MANAGE);

  const rawBody = await request.json();
  const ipAddress =
    request.headers.get("CF-Connecting-IP") ||
    request.headers.get("x-forwarded-for") ||
    undefined;
  const userAgent = request.headers.get("user-agent") || undefined;

  const updatedClient = await ClientService.updateClient(
    db,
    clientId,
    rawBody,
    authContext,
    {
      requestId,
      ipAddress,
      userAgent,
    },
  );

  return jsonSuccess(updatedClient, requestId, 200, undefined, origin, allowedOrigins);
}

/**
 * POST /api/v1/clients/:id/users
 * Provisions a new portal login account for a client company.
 * Confined strictly to OPS administrators with CLIENTS_MANAGE permission.
 */
export async function handleCreateClientUser(
  request: Request,
  _env: Env,
  db: D1Client,
  clientId: string,
  requestId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const authContext = await getAuthContext(request, db, requestId);
  requirePermission(authContext, Permissions.CLIENTS_MANAGE);

  const rawBody = await request.json();
  const ipAddress =
    request.headers.get("CF-Connecting-IP") ||
    request.headers.get("x-forwarded-for") ||
    undefined;
  const userAgent = request.headers.get("user-agent") || undefined;

  const newUser = await ClientService.createClientUser(
    db,
    clientId,
    rawBody,
    authContext,
    {
      requestId,
      ipAddress,
      userAgent,
    },
  );

  return jsonSuccess(newUser, requestId, 201, undefined, origin, allowedOrigins);
}

/**
 * GET /api/v1/clients/:id/users
 * Lists portal login accounts for a specific client company.
 * Accessible to OPS administrators (CLIENTS_READ) and CLIENT users for their own company.
 */
export async function handleListClientUsers(
  request: Request,
  _env: Env,
  db: D1Client,
  clientId: string,
  requestId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const authContext = await getAuthContext(request, db, requestId);

  // If OPS role, verify permission
  if (authContext.role === "OPS") {
    requirePermission(authContext, Permissions.CLIENTS_READ);
  }

  const users = await ClientService.listClientUsers(db, clientId, authContext);
  return jsonSuccess(users, requestId, 200, undefined, origin, allowedOrigins);
}

/**
 * PATCH /api/v1/clients/:id/users/:userId/status
 * Enables, disables, or suspends a client portal user.
 * Confined strictly to OPS administrators with CLIENTS_MANAGE permission.
 */
export async function handleUpdateClientUserStatus(
  request: Request,
  _env: Env,
  db: D1Client,
  clientId: string,
  userId: string,
  requestId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const authContext = await getAuthContext(request, db, requestId);
  requirePermission(authContext, Permissions.CLIENTS_MANAGE);

  const rawBody = await request.json();
  const ipAddress =
    request.headers.get("CF-Connecting-IP") ||
    request.headers.get("x-forwarded-for") ||
    undefined;
  const userAgent = request.headers.get("user-agent") || undefined;

  const updatedUser = await ClientService.updateClientUserStatus(
    db,
    clientId,
    userId,
    rawBody,
    authContext,
    {
      requestId,
      ipAddress,
      userAgent,
    },
  );

  return jsonSuccess(updatedUser, requestId, 200, undefined, origin, allowedOrigins);
}

/**
 * POST /api/v1/clients/:id/users/:userId/reset-password
 * Initiates a secure, single-use password reset for a client user and revokes active sessions.
 * Confined strictly to OPS administrators with CLIENTS_MANAGE permission.
 */
export async function handleInitiatePasswordReset(
  request: Request,
  env: Env,
  db: D1Client,
  clientId: string,
  userId: string,
  requestId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const authContext = await getAuthContext(request, db, requestId);
  requirePermission(authContext, Permissions.CLIENTS_MANAGE);

  const ipAddress =
    request.headers.get("CF-Connecting-IP") ||
    request.headers.get("x-forwarded-for") ||
    undefined;
  const userAgent = request.headers.get("user-agent") || undefined;

  const result = await ClientService.initiatePasswordReset(
    db,
    clientId,
    userId,
    authContext,
    {
      requestId,
      ipAddress,
      userAgent,
    },
    env,
  );

  return jsonSuccess(result, requestId, 200, undefined, origin, allowedOrigins);
}

/**
 * POST /api/v1/auth/reset-password
 * Redeems a single-use cryptographically secure reset token to set a new password.
 */
export async function handleCompletePasswordReset(
  request: Request,
  _env: Env,
  db: D1Client,
  requestId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const rawBody = await request.json();
  const ipAddress =
    request.headers.get("CF-Connecting-IP") ||
    request.headers.get("x-forwarded-for") ||
    undefined;
  const userAgent = request.headers.get("user-agent") || undefined;

  const result = await ClientService.completePasswordReset(db, rawBody, {
    requestId,
    ipAddress,
    userAgent,
  });

  return jsonSuccess(result, requestId, 200, undefined, origin, allowedOrigins);
}

/**
 * GET /api/v1/client/dashboard
 * Retrieves the corporate client portal dashboard profile and real-data metrics.
 * Strictly scoped to the authenticated user's server-verified clientCompanyId.
 */
export async function handleGetClientDashboard(
  request: Request,
  _env: Env,
  db: D1Client,
  requestId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const authContext = await getAuthContext(request, db, requestId);

  const dashboard = await ClientService.getClientDashboard(db, authContext);
  return jsonSuccess(dashboard, requestId, 200, undefined, origin, allowedOrigins);
}

