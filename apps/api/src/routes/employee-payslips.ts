import { eq, desc } from "drizzle-orm";
import {
  D1Client,
  payslips,
  payrollRuns,
  payrollPeriods,
} from "@vd/database";
import { Permissions, SystemRole } from "@vd/shared";
import { Env, ForbiddenError } from "../types";
import { jsonSuccess, jsonError } from "../utils/response";
import { getAuthContext, requireAnyPermission } from "../middleware/rbac";
import { PayslipService } from "../services/payslip.service";

const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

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
 * GET /api/v1/employee/payslips
 * Lists monthly payslips for the authenticated field worker.
 */
export async function handleListEmployeePayslips(
  request: Request,
  _env: Env,
  db: D1Client,
  requestId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const authContext = await getAuthContext(request, db, requestId);
  requireAnyPermission(authContext, [
    Permissions.SELF_PAYSLIP_READ,
    Permissions.PAYROLL_READ,
  ]);

  let targetEmployeeId = authContext.employeeId;
  if (authContext.role === SystemRole.OPS) {
    const url = new URL(request.url);
    const queryEmpId = url.searchParams.get("employeeId");
    if (queryEmpId) targetEmployeeId = queryEmpId;
  }

  if (!targetEmployeeId) {
    return sendError(
      "FORBIDDEN",
      "Session is not linked to an employee profile",
      requestId,
      403,
      origin,
      allowedOrigins,
    );
  }

  try {
    const rows = await db
      .select({
        id: payslips.id,
        payrollRunId: payslips.payrollRunId,
        payableDays: payslips.payableDays,
        otHours: payslips.otHours,
        grossEarningsPaise: payslips.grossEarningsPaise,
        totalDeductionsPaise: payslips.totalDeductionsPaise,
        netPayablePaise: payslips.netPayablePaise,
        paymentStatus: payslips.paymentStatus,
        createdAt: payslips.createdAt,
        periodMonth: payrollPeriods.periodMonth,
        periodYear: payrollPeriods.periodYear,
        startDate: payrollPeriods.startDate,
        endDate: payrollPeriods.endDate,
        runStatus: payrollRuns.status,
      })
      .from(payslips)
      .innerJoin(payrollRuns, eq(payslips.payrollRunId, payrollRuns.id))
      .innerJoin(payrollPeriods, eq(payrollRuns.payrollPeriodId, payrollPeriods.id))
      .where(eq(payslips.employeeId, targetEmployeeId))
      .orderBy(desc(payrollPeriods.periodYear), desc(payrollPeriods.periodMonth));

    const items = rows.map((r) => ({
      id: r.id,
      payrollRunId: r.payrollRunId,
      periodMonth: r.periodMonth,
      periodYear: r.periodYear,
      periodName: `${MONTH_NAMES[r.periodMonth - 1] ?? `Month ${r.periodMonth}`} ${r.periodYear}`,
      startDate: r.startDate,
      endDate: r.endDate,
      payableDays: r.payableDays,
      otHours: r.otHours ?? 0,
      grossEarningsPaise: r.grossEarningsPaise,
      totalDeductionsPaise: r.totalDeductionsPaise,
      netPayablePaise: r.netPayablePaise,
      paymentStatus: r.paymentStatus,
      runStatus: r.runStatus,
      createdAt: r.createdAt,
    }));

    return jsonSuccess(items, requestId, 200, undefined, origin, allowedOrigins);
  } catch (err: any) {
    return sendError("PAYSLIP_LIST_FAILED", err.message, requestId, 400, origin, allowedOrigins);
  }
}

/**
 * GET /api/v1/employee/payslips/:id
 * Retrieves itemized earnings, deductions, and net pay breakdown for an individual payslip.
 */
export async function handleGetEmployeePayslipDetails(
  request: Request,
  _env: Env,
  db: D1Client,
  requestId: string,
  payslipId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const authContext = await getAuthContext(request, db, requestId);
  requireAnyPermission(authContext, [
    Permissions.SELF_PAYSLIP_READ,
    Permissions.PAYROLL_READ,
  ]);

  try {
    const data = await PayslipService.getPayslipData(db, payslipId);

    // Cross-employee boundary enforcement
    if (authContext.role === SystemRole.EMPLOYEE && data.employeeId !== authContext.employeeId) {
      throw new ForbiddenError("Cannot access another employee's payslip record");
    }

    return jsonSuccess(data, requestId, 200, undefined, origin, allowedOrigins);
  } catch (err: any) {
    const status =
      err instanceof ForbiddenError || err.message.includes("Cannot access")
        ? 403
        : err.message.includes("not found")
          ? 404
          : 400;
    return sendError("PAYSLIP_DETAIL_FAILED", err.message, requestId, status, origin, allowedOrigins);
  }
}

/**
 * GET /api/v1/employee/payslips/:id/download
 * Generates print-ready HTML/PDF format payslip for download or in-app preview.
 */
export async function handleDownloadEmployeePayslip(
  request: Request,
  _env: Env,
  db: D1Client,
  requestId: string,
  payslipId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const authContext = await getAuthContext(request, db, requestId);
  requireAnyPermission(authContext, [
    Permissions.SELF_PAYSLIP_READ,
    Permissions.PAYROLL_READ,
  ]);

  try {
    const data = await PayslipService.getPayslipData(db, payslipId);

    // Cross-employee boundary enforcement
    if (authContext.role === SystemRole.EMPLOYEE && data.employeeId !== authContext.employeeId) {
      throw new ForbiddenError("Cannot access another employee's payslip record");
    }

    const htmlContent = PayslipService.renderPayslipHtml(data);
    const filename = `Payslip_${data.employeeCode}_${data.periodYear}_${data.periodMonth}.html`;

    const headers = new Headers();
    headers.set("Content-Type", "text/html; charset=utf-8");
    headers.set("Content-Disposition", `inline; filename="${filename}"`);
    headers.set("X-Request-Id", requestId);
    if (origin && (allowedOrigins.includes("*") || allowedOrigins.includes(origin))) {
      headers.set("Access-Control-Allow-Origin", origin);
    } else {
      headers.set("Access-Control-Allow-Origin", "*");
    }

    return new Response(htmlContent, {
      status: 200,
      headers,
    });
  } catch (err: any) {
    const status =
      err instanceof ForbiddenError || err.message.includes("Cannot access")
        ? 403
        : err.message.includes("not found")
          ? 404
          : 400;
    return sendError("PAYSLIP_DOWNLOAD_FAILED", err.message, requestId, status, origin, allowedOrigins);
  }
}
