import { D1Client } from "@vd/database";
import { AuthContext } from "@vd/shared";
import { Env, ValidationError } from "../types";
import { jsonSuccess } from "../utils/response";
import { authenticateRequest } from "../middleware/auth";
import { DocumentService } from "../services/document.service";

/**
 * Handle document upload (multipart/form-data or JSON base64).
 */
export async function handleDocumentUpload(
  request: Request,
  env: Env,
  db: D1Client,
  requestId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const ipAddress =
    request.headers.get("CF-Connecting-IP") ||
    request.headers.get("X-Forwarded-For");
  const userAgent = request.headers.get("User-Agent");

  // 1. Authenticate user
  const { user, sessionId } = await authenticateRequest(request, db);

  const authContext: AuthContext = {
    userId: user.id,
    role: user.roleName || "EMPLOYEE",
    roleName: user.roleName,
    clientCompanyId: user.clientCompanyId,
    instituteId: user.instituteId,
    employeeId: user.employeeId,
    sessionId,
    requestId,
  };

  const contentType = request.headers.get("Content-Type") || "";

  let ownerType: string | null = null;
  let ownerId: string | null = null;
  let documentType: string | null = null;
  let filename: string | null = null;
  let mimeType: string | null = null;
  let fileBytes: Uint8Array | null = null;

  // 2. Parse Multipart or JSON body
  if (contentType.includes("multipart/form-data")) {
    const formData = await request.formData();
    ownerType = (formData.get("ownerType") as string) || null;
    ownerId = (formData.get("ownerId") as string) || null;
    documentType = (formData.get("documentType") as string) || null;

    const file = formData.get("file");
    if (!file || typeof file === "string") {
      throw new ValidationError("File is required in multipart upload");
    }

    const fileBlob = file as File;
    filename = fileBlob.name;
    mimeType = fileBlob.type;
    const arrayBuffer = await fileBlob.arrayBuffer();
    fileBytes = new Uint8Array(arrayBuffer);
  } else if (contentType.includes("application/json")) {
    const body = (await request.json()) as any;
    ownerType = body.ownerType || null;
    ownerId = body.ownerId || null;
    documentType = body.documentType || null;
    filename = body.filename || null;
    mimeType = body.mimeType || null;

    if (body.fileBase64 && typeof body.fileBase64 === "string") {
      // Decode base64 to Uint8Array
      const binaryString = atob(body.fileBase64);
      fileBytes = new Uint8Array(binaryString.length);
      for (let i = 0; i < binaryString.length; i++) {
        fileBytes[i] = binaryString.charCodeAt(i);
      }
    } else {
      throw new ValidationError("fileBase64 is required in JSON upload payload");
    }
  } else {
    throw new ValidationError(
      "Content-Type must be multipart/form-data or application/json",
    );
  }

  if (!ownerType || !ownerId || !documentType || !filename || !mimeType || !fileBytes) {
    throw new ValidationError(
      "Missing required fields: ownerType, ownerId, documentType, filename, mimeType, file",
    );
  }

  // 3. Upload to private R2 and database
  const metadata = await DocumentService.uploadDocument(
    db,
    env.DOCUMENTS,
    authContext,
    {
      ownerType,
      ownerId,
      documentType,
      filename,
      mimeType,
      fileBytes,
      ipAddress,
      userAgent,
    },
  );

  return jsonSuccess(
    metadata,
    requestId,
    201,
    undefined,
    origin,
    allowedOrigins,
  );
}

/**
 * Handle document download or streaming.
 */
export async function handleDocumentDownload(
  request: Request,
  env: Env,
  db: D1Client,
  documentId: string,
  requestId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const ipAddress =
    request.headers.get("CF-Connecting-IP") ||
    request.headers.get("X-Forwarded-For");
  const userAgent = request.headers.get("User-Agent");

  // 1. Authenticate user
  const { user, sessionId } = await authenticateRequest(request, db);

  const authContext: AuthContext = {
    userId: user.id,
    role: user.roleName || "EMPLOYEE",
    roleName: user.roleName,
    clientCompanyId: user.clientCompanyId,
    instituteId: user.instituteId,
    employeeId: user.employeeId,
    sessionId,
    requestId,
  };

  // 2. Authorize and fetch from private R2
  const { object, document: doc } =
    await DocumentService.getDocumentForDownload(
      db,
      env.DOCUMENTS,
      authContext,
      documentId,
      ipAddress,
      userAgent,
    );

  // 3. Return stream with enterprise security headers
  const headers = new Headers();
  headers.set("Content-Type", doc.mimeType);
  headers.set(
    "Content-Disposition",
    `inline; filename="${doc.originalFilename}"`,
  );
  headers.set("Content-Length", doc.fileSizeBytes.toString());
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("Content-Security-Policy", "default-src 'none'");
  headers.set("Cache-Control", "private, no-cache, no-store, must-revalidate");
  headers.set("X-Request-Id", requestId);

  const isAllowedOrigin =
    allowedOrigins.includes("*") || (origin && allowedOrigins.includes(origin));
  if (isAllowedOrigin) {
    headers.set("Access-Control-Allow-Origin", origin || "*");
    headers.set("Access-Control-Allow-Credentials", "true");
  }

  return new Response(object.body, {
    status: 200,
    headers,
  });
}

/**
 * Handle document metadata retrieval.
 */
export async function handleDocumentMetadata(
  request: Request,
  _env: Env,
  db: D1Client,
  documentId: string,
  requestId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const ipAddress =
    request.headers.get("CF-Connecting-IP") ||
    request.headers.get("X-Forwarded-For");
  const userAgent = request.headers.get("User-Agent");

  // 1. Authenticate user
  const { user, sessionId } = await authenticateRequest(request, db);

  const authContext: AuthContext = {
    userId: user.id,
    role: user.roleName || "EMPLOYEE",
    roleName: user.roleName,
    clientCompanyId: user.clientCompanyId,
    instituteId: user.instituteId,
    employeeId: user.employeeId,
    sessionId,
    requestId,
  };

  // 2. Authorize and fetch metadata
  const metadata = await DocumentService.getDocumentMetadata(
    db,
    authContext,
    documentId,
    ipAddress,
    userAgent,
  );

  return jsonSuccess(
    metadata,
    requestId,
    200,
    undefined,
    origin,
    allowedOrigins,
  );
}
