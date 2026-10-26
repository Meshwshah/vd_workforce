import { D1Client } from "@vd/database";
import { Env, ValidationError } from "../types";
import { getAuthContext } from "../middleware/rbac";
import { ExportService } from "../services/export.service";

/**
 * Creates standard CSV download response with RFC headers and CORS.
 */
function createCsvResponse(
  csvData: string,
  filename: string,
  requestId: string,
  origin: string | null = null,
  allowedOrigins: string[] = ["*"],
): Response {
  return new Response(csvData, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Access-Control-Allow-Origin": allowedOrigins.includes("*") ? "*" : (origin || "*"),
      "X-Request-Id": requestId,
    },
  });
}

/**
 * GET /api/v1/ops/export/employees
 * Exports full Employee Master roster to CSV with sensitive credentials masked.
 */
export async function handleExportEmployees(
  request: Request,
  _env: Env,
  db: D1Client,
  requestId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const authContext = await getAuthContext(request, db, requestId);
  const meta = {
    requestId,
    ipAddress: request.headers.get("CF-Connecting-IP") || undefined,
    userAgent: request.headers.get("User-Agent") || undefined,
  };

  const csv = await ExportService.exportEmployeesCsv(db, authContext, meta);
  return createCsvResponse(csv, "employee_master_export.csv", requestId, origin, allowedOrigins);
}

/**
 * GET /api/v1/ops/export/attendance
 * GET /api/v1/client/export/attendance
 * Exports attendance records to CSV with tenant isolation.
 */
export async function handleExportAttendance(
  request: Request,
  _env: Env,
  db: D1Client,
  requestId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const authContext = await getAuthContext(request, db, requestId);
  const meta = {
    requestId,
    ipAddress: request.headers.get("CF-Connecting-IP") || undefined,
    userAgent: request.headers.get("User-Agent") || undefined,
  };

  const url = new URL(request.url);
  const startDate = url.searchParams.get("startDate") || undefined;
  const endDate = url.searchParams.get("endDate") || undefined;
  const clientCompanyId = url.searchParams.get("clientCompanyId") || undefined;
  const siteId = url.searchParams.get("siteId") || undefined;

  const csv = await ExportService.exportAttendanceCsv(
    db,
    authContext,
    { startDate, endDate, clientCompanyId, siteId },
    meta,
  );
  return createCsvResponse(csv, "attendance_export.csv", requestId, origin, allowedOrigins);
}

/**
 * GET /api/v1/ops/export/payroll
 * Exports centralized payroll register to CSV.
 */
export async function handleExportPayrollRegister(
  request: Request,
  _env: Env,
  db: D1Client,
  requestId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const authContext = await getAuthContext(request, db, requestId);
  const meta = {
    requestId,
    ipAddress: request.headers.get("CF-Connecting-IP") || undefined,
    userAgent: request.headers.get("User-Agent") || undefined,
  };

  const url = new URL(request.url);
  const periodId = url.searchParams.get("periodId");
  if (!periodId) {
    throw new ValidationError("Missing required query parameter: periodId");
  }

  const csv = await ExportService.exportPayrollRegisterCsv(db, periodId, authContext, meta);
  return createCsvResponse(csv, `payroll_register_${periodId}.csv`, requestId, origin, allowedOrigins);
}
