import { D1Client } from "@vd/database";
import { Permissions, SystemRole } from "@vd/shared";
import { Env } from "../types";
import { jsonSuccess, jsonError } from "../utils/response";
import { getAuthContext, requirePermission, requireAnyPermission } from "../middleware/rbac";
import { InstituteService } from "../services/institute.service";

function sendError(
  code: string,
  message: string,
  requestId: string,
  status = 400,
  origin: string | null = null,
  allowedOrigins: string[] = ["*"],
): Response {
  return jsonError(
    code,
    message,
    requestId,
    status,
    undefined,
    undefined,
    origin,
    allowedOrigins,
  );
}

/**
 * GET /api/v1/institute/dashboard
 * Partner Institute Portal Dashboard endpoint (derived strictly from authContext.instituteId).
 */
export async function handleGetInstituteDashboard(
  request: Request,
  _env: Env,
  db: D1Client,
  requestId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const authContext = await getAuthContext(request, db, requestId);
  requireAnyPermission(authContext, [
    Permissions.INSTITUTE_READ,
    Permissions.INSTITUTES_READ,
  ]);

  let targetInstituteId = authContext.instituteId;
  if (authContext.role === SystemRole.OPS) {
    const url = new URL(request.url);
    const queryId = url.searchParams.get("instituteId");
    if (queryId) targetInstituteId = queryId;
  }

  if (!targetInstituteId) {
    return sendError(
      "FORBIDDEN",
      "Authenticated user is not linked to a partner institute",
      requestId,
      403,
      origin,
      allowedOrigins,
    );
  }

  try {
    const data = await InstituteService.getInstituteDashboard(db, targetInstituteId);
    return jsonSuccess(data, requestId, 200, undefined, origin, allowedOrigins);
  } catch (err: any) {
    const status = err.message.includes("not found") ? 404 : 400;
    return sendError("INSTITUTE_DASHBOARD_FAILED", err.message, requestId, status, origin, allowedOrigins);
  }
}

/**
 * GET /api/v1/institute/drives
 * Lists placement drives for the authenticated partner institute.
 */
export async function handleListInstituteDrives(
  request: Request,
  _env: Env,
  db: D1Client,
  requestId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const authContext = await getAuthContext(request, db, requestId);
  requireAnyPermission(authContext, [
    Permissions.CAMPUS_DRIVES_MANAGE,
    Permissions.INSTITUTE_READ,
    Permissions.INSTITUTES_READ,
  ]);

  let targetInstituteId = authContext.instituteId;
  if (authContext.role === SystemRole.OPS) {
    const url = new URL(request.url);
    const queryId = url.searchParams.get("instituteId");
    if (queryId) targetInstituteId = queryId;
  }

  if (!targetInstituteId) {
    return sendError(
      "FORBIDDEN",
      "Authenticated user is not linked to a partner institute",
      requestId,
      403,
      origin,
      allowedOrigins,
    );
  }

  try {
    const data = await InstituteService.getInstituteDashboard(db, targetInstituteId);
    return jsonSuccess(data.drives, requestId, 200, undefined, origin, allowedOrigins);
  } catch (err: any) {
    return sendError("INSTITUTE_DRIVES_FAILED", err.message, requestId, 400, origin, allowedOrigins);
  }
}

/**
 * Day 49: POST /api/v1/institute/drives
 * Schedules a new campus placement drive.
 */
export async function handleCreateCampusDrive(
  request: Request,
  _env: Env,
  db: D1Client,
  requestId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const authContext = await getAuthContext(request, db, requestId);
  requireAnyPermission(authContext, [
    Permissions.CAMPUS_DRIVES_MANAGE,
    Permissions.INSTITUTES_MANAGE,
  ]);

  const rawBody = await request.json().catch(() => ({}));
  let targetInstituteId = authContext.instituteId;
  if (authContext.role === SystemRole.OPS) {
    const bodyInstId = (rawBody as any)?.instituteId;
    if (bodyInstId) targetInstituteId = bodyInstId;
  }

  if (!targetInstituteId) {
    return sendError(
      "FORBIDDEN",
      "Target partner institute ID is required to schedule a placement drive",
      requestId,
      403,
      origin,
      allowedOrigins,
    );
  }

  const meta = {
    requestId,
    ipAddress: request.headers.get("CF-Connecting-IP") || undefined,
    userAgent: request.headers.get("User-Agent") || undefined,
  };

  try {
    const result = await InstituteService.createCampusDrive(
      db,
      targetInstituteId,
      rawBody,
      authContext,
      meta,
    );
    return jsonSuccess(result, requestId, 201, undefined, origin, allowedOrigins);
  } catch (err: any) {
    const status = err.statusCode || (err.message.includes("not found") ? 404 : 400);
    return sendError("CAMPUS_DRIVE_CREATE_FAILED", err.message, requestId, status, origin, allowedOrigins);
  }
}

/**
 * Day 49: GET /api/v1/institute/drives/:id
 * Retrieves campus placement drive details with candidate roster and summary metrics.
 */
export async function handleGetCampusDriveDetails(
  request: Request,
  _env: Env,
  db: D1Client,
  requestId: string,
  driveId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const authContext = await getAuthContext(request, db, requestId);
  requireAnyPermission(authContext, [
    Permissions.CAMPUS_DRIVES_MANAGE,
    Permissions.INSTITUTE_READ,
    Permissions.INSTITUTES_READ,
  ]);

  try {
    const details = await InstituteService.getCampusDrive(db, driveId, authContext);
    return jsonSuccess(details, requestId, 200, undefined, origin, allowedOrigins);
  } catch (err: any) {
    const status = err.statusCode || (err.message.includes("not found") ? 404 : 403);
    return sendError("CAMPUS_DRIVE_GET_FAILED", err.message, requestId, status, origin, allowedOrigins);
  }
}

/**
 * Day 49: PATCH /api/v1/institute/drives/:id
 * Updates campus placement drive schedule or status.
 */
export async function handleUpdateCampusDrive(
  request: Request,
  _env: Env,
  db: D1Client,
  requestId: string,
  driveId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const authContext = await getAuthContext(request, db, requestId);
  requireAnyPermission(authContext, [
    Permissions.CAMPUS_DRIVES_MANAGE,
    Permissions.INSTITUTES_MANAGE,
  ]);

  const rawBody = await request.json().catch(() => ({}));
  const meta = {
    requestId,
    ipAddress: request.headers.get("CF-Connecting-IP") || undefined,
    userAgent: request.headers.get("User-Agent") || undefined,
  };

  try {
    const result = await InstituteService.updateCampusDrive(
      db,
      driveId,
      rawBody,
      authContext,
      meta,
    );
    return jsonSuccess(result, requestId, 200, undefined, origin, allowedOrigins);
  } catch (err: any) {
    const status = err.statusCode || (err.message.includes("not found") ? 404 : 400);
    return sendError("CAMPUS_DRIVE_UPDATE_FAILED", err.message, requestId, status, origin, allowedOrigins);
  }
}

/**
 * Day 49: POST /api/v1/institute/drives/:id/register
 * Registers a candidate for a placement drive.
 */
export async function handleRegisterCandidateForDrive(
  request: Request,
  _env: Env,
  db: D1Client,
  requestId: string,
  driveId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const authContext = await getAuthContext(request, db, requestId);
  requireAnyPermission(authContext, [
    Permissions.STUDENTS_MANAGE,
    Permissions.CAMPUS_DRIVES_MANAGE,
    Permissions.RECRUITMENT_MANAGE,
  ]);

  const rawBody = await request.json().catch(() => ({}));
  const candidateId = (rawBody as any)?.candidateId;
  if (!candidateId) {
    return sendError("VALIDATION_ERROR", "Field 'candidateId' is required", requestId, 422, origin, allowedOrigins);
  }

  const meta = {
    requestId,
    ipAddress: request.headers.get("CF-Connecting-IP") || undefined,
    userAgent: request.headers.get("User-Agent") || undefined,
  };

  try {
    const result = await InstituteService.registerCandidateForDrive(
      db,
      driveId,
      candidateId,
      authContext,
      meta,
    );
    return jsonSuccess(result, requestId, 201, undefined, origin, allowedOrigins);
  } catch (err: any) {
    const status = err.statusCode || (err.message.includes("not found") ? 404 : 400);
    return sendError("CAMPUS_CANDIDATE_REGISTRATION_FAILED", err.message, requestId, status, origin, allowedOrigins);
  }
}

/**
 * Day 49: PATCH /api/v1/institute/registrations/:id
 * Updates candidate interview feedback or joining status.
 */
export async function handleUpdateRegistrationStatus(
  request: Request,
  _env: Env,
  db: D1Client,
  requestId: string,
  registrationId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const authContext = await getAuthContext(request, db, requestId);
  requireAnyPermission(authContext, [
    Permissions.INTERVIEWS_MANAGE,
    Permissions.SELECTIONS_MANAGE,
    Permissions.RECRUITMENT_MANAGE,
  ]);

  const rawBody = await request.json().catch(() => ({}));
  const meta = {
    requestId,
    ipAddress: request.headers.get("CF-Connecting-IP") || undefined,
    userAgent: request.headers.get("User-Agent") || undefined,
  };

  try {
    const result = await InstituteService.updateRegistrationStatus(
      db,
      registrationId,
      rawBody,
      authContext,
      meta,
    );
    return jsonSuccess(result, requestId, 200, undefined, origin, allowedOrigins);
  } catch (err: any) {
    const status = err.statusCode || (err.message.includes("not found") ? 404 : 400);
    return sendError("CAMPUS_REGISTRATION_UPDATE_FAILED", err.message, requestId, status, origin, allowedOrigins);
  }
}

/**
 * GET /api/v1/ops/institutes
 * Lists all registered partner institutes for Operations staff.
 */
export async function handleListOpsInstitutes(
  request: Request,
  _env: Env,
  db: D1Client,
  requestId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const authContext = await getAuthContext(request, db, requestId);
  requirePermission(authContext, Permissions.INSTITUTES_READ);

  const url = new URL(request.url);
  const query = {
    search: url.searchParams.get("search") || undefined,
    status: url.searchParams.get("status") || undefined,
  };

  try {
    const list = await InstituteService.listInstitutes(db, query);
    return jsonSuccess(list.institutes, requestId, 200, undefined, origin, allowedOrigins);
  } catch (err: any) {
    return sendError("OPS_INSTITUTES_LIST_FAILED", err.message, requestId, 400, origin, allowedOrigins);
  }
}

/**
 * POST /api/v1/ops/institutes
 * Registers a new partner institute (Operations Staff).
 */
export async function handleCreateOpsInstitute(
  request: Request,
  _env: Env,
  db: D1Client,
  requestId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const authContext = await getAuthContext(request, db, requestId);
  requirePermission(authContext, Permissions.INSTITUTES_MANAGE);

  const rawBody = await request.json().catch(() => ({}));
  const meta = {
    requestId,
    ipAddress: request.headers.get("CF-Connecting-IP") || undefined,
    userAgent: request.headers.get("User-Agent") || undefined,
  };

  try {
    const result = await InstituteService.createInstitute(db, rawBody as any, authContext, meta);
    return jsonSuccess(result, requestId, 201, undefined, origin, allowedOrigins);
  } catch (err: any) {
    return sendError("OPS_INSTITUTE_CREATE_FAILED", err.message, requestId, 400, origin, allowedOrigins);
  }
}

/**
 * Day 50: GET /api/v1/institute/template/students
 * Returns downloadable CSV template for bulk student roster upload.
 */
export async function handleDownloadStudentRosterTemplate(
  request: Request,
  _env: Env,
  _db: D1Client,
  requestId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const csvContent =
    "fullName,phone,email,qualification,trade,experienceYears\r\n" +
    "Ramesh Kumar,9876543210,ramesh@example.com,ITI Diploma,Fitter,0\r\n" +
    "Suresh Sharma,9876543211,suresh@example.com,Polytechnic Diploma,Electrician,1\r\n";

  return new Response(csvContent, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="student_roster_template.csv"',
      "Cache-Control": "public, max-age=3600, stale-while-revalidate=86400",
      "Access-Control-Allow-Origin": allowedOrigins.includes("*") ? "*" : (origin || "*"),
      "X-Request-Id": requestId,
    },
  });
}

/**
 * Day 50: POST /api/v1/institute/drives/:id/upload-roster
 * Validates and commits bulk student roster from CSV.
 * Supports ?dryRun=true query parameter to preview valid/invalid/duplicate rows before commit.
 */
export async function handleUploadStudentRoster(
  request: Request,
  _env: Env,
  db: D1Client,
  requestId: string,
  driveId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const authContext = await getAuthContext(request, db, requestId);
  requireAnyPermission(authContext, [
    Permissions.STUDENTS_MANAGE,
    Permissions.CAMPUS_DRIVES_MANAGE,
    Permissions.RECRUITMENT_MANAGE,
  ]);

  const url = new URL(request.url);
  const isDryRun = url.searchParams.get("dryRun") === "true";

  let csvContent = "";
  const contentType = request.headers.get("Content-Type") || "";

  if (contentType.includes("text/csv") || contentType.includes("text/plain")) {
    csvContent = await request.text();
  } else {
    const rawJson = await request.json().catch(() => ({}));
    csvContent = (rawJson as any)?.csvContent || "";
  }

  if (!csvContent || csvContent.trim().length === 0) {
    return sendError("VALIDATION_ERROR", "CSV file content is required", requestId, 422, origin, allowedOrigins);
  }

  const meta = {
    requestId,
    ipAddress: request.headers.get("CF-Connecting-IP") || undefined,
    userAgent: request.headers.get("User-Agent") || undefined,
  };

  try {
    const preview = await InstituteService.parseAndValidateStudentCsv(
      db,
      driveId,
      csvContent,
      authContext,
    );

    if (isDryRun) {
      return jsonSuccess(preview, requestId, 200, undefined, origin, allowedOrigins);
    }

    if (preview.validRows.length === 0) {
      return sendError(
        "ROSTER_VALIDATION_FAILED",
        `No valid student records found to import. ${preview.invalidCount} invalid rows, ${preview.duplicateCount} duplicate rows.`,
        requestId,
        422,
        origin,
        allowedOrigins,
      );
    }

    const commitResult = await InstituteService.commitStudentRoster(
      db,
      driveId,
      preview.validRows,
      authContext,
      meta,
    );

    return jsonSuccess(
      {
        preview,
        result: commitResult,
      },
      requestId,
      201,
      undefined,
      origin,
      allowedOrigins,
    );
  } catch (err: any) {
    const status = err.statusCode || (err.message.includes("not found") ? 404 : 400);
    return sendError("ROSTER_UPLOAD_FAILED", err.message, requestId, status, origin, allowedOrigins);
  }
}
