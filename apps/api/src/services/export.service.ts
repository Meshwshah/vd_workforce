import { eq, and, desc, gte, lte } from "drizzle-orm";
import {
  D1Client,
  employees,
  attendanceRecords,
  sites,
  shifts,
  payslips,
  payrollRuns,
  payrollPeriods,
} from "@vd/database";
import { AuthContext, SystemRole, maskBankAccount, maskPan } from "@vd/shared";
import { ForbiddenError, NotFoundError } from "../types";
import { AuditService } from "./audit.service";

/**
 * Sanitizes a single cell value for RFC 4180 CSV compliance and
 * protects against CSV Formula Injection / DDE attacks.
 */
export function sanitizeCsvCell(val: any): string {
  if (val === null || val === undefined) {
    return "";
  }
  let str = String(val);

  // CSV Formula Injection Prevention: If cell begins with =, +, -, @, \t, or \r, prefix with a single quote
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }

  // If cell contains commas, quotes, or newlines, escape quotes and wrap in quotes
  if (/[",\r\n]/.test(str)) {
    str = `"${str.replace(/"/g, '""')}"`;
  }

  return str;
}

/**
 * Formats a 2D table into standard RFC 4180 CSV string with CRLF row delimiters.
 */
export function toCsvString(headers: string[], rows: any[][]): string {
  const headerLine = headers.map(sanitizeCsvCell).join(",");
  const dataLines = rows.map((row) => row.map(sanitizeCsvCell).join(","));
  return [headerLine, ...dataLines].join("\r\n") + "\r\n";
}

export class ExportService {
  /**
   * Day 52: Exports Employee Master directory to CSV with masked sensitive credentials.
   */
  public static async exportEmployeesCsv(
    db: D1Client,
    authContext: AuthContext,
    meta: { requestId: string; ipAddress?: string; userAgent?: string },
  ): Promise<string> {
    if (authContext.role !== SystemRole.OPS) {
      throw new ForbiddenError("Only Operations staff can export the Employee Master roster");
    }

    const empList = await db
      .select({
        employeeCode: employees.employeeCode,
        fullName: employees.fullName,
        phone: employees.phone,
        trade: employees.trade,
        qualification: employees.qualification,
        experienceYears: employees.experienceYears,
        bankAccount: employees.bankAccountNumber,
        pan: employees.panReference,
        uan: employees.uanReference,
        esic: employees.esicReference,
        employmentStatus: employees.employmentStatus,
        createdAt: employees.createdAt,
      })
      .from(employees)
      .orderBy(desc(employees.createdAt));

    const headers = [
      "Employee Code",
      "Full Name",
      "Phone",
      "Trade",
      "Qualification",
      "Experience (Years)",
      "Bank Account (Masked)",
      "PAN (Masked)",
      "UAN",
      "ESIC Reference",
      "Employment Status",
      "Created Date",
    ];

    const rows = empList.map((e) => [
      e.employeeCode,
      e.fullName,
      e.phone,
      e.trade,
      e.qualification || "N/A",
      e.experienceYears,
      e.bankAccount ? maskBankAccount(e.bankAccount) : "N/A",
      e.pan ? maskPan(e.pan) : "N/A",
      e.uan || "N/A",
      e.esic || "N/A",
      e.employmentStatus,
      e.createdAt ? e.createdAt.split("T")[0] : "",
    ]);

    await AuditService.record(db, {
      actorUserId: authContext.userId,
      actorRole: authContext.role,
      action: "EMPLOYEES_EXPORTED_CSV",
      entityType: "EMPLOYEE",
      entityId: "ALL",
      reason: `Bulk employee export executed: ${empList.length} records exported`,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return toCsvString(headers, rows);
  }

  /**
   * Day 52: Exports Attendance records to CSV with tenant isolation for client users.
   */
  public static async exportAttendanceCsv(
    db: D1Client,
    authContext: AuthContext,
    query: {
      startDate?: string;
      endDate?: string;
      clientCompanyId?: string;
      siteId?: string;
    },
    meta: { requestId: string; ipAddress?: string; userAgent?: string },
  ): Promise<string> {
    // Tenant isolation: Client users are locked to their client company
    let targetClientId = query.clientCompanyId;
    if (authContext.role === SystemRole.CLIENT) {
      targetClientId = authContext.clientCompanyId || undefined;
      if (!targetClientId) {
        throw new ForbiddenError("Client tenant identity missing");
      }
    } else if (authContext.role !== SystemRole.OPS) {
      throw new ForbiddenError("Insufficient permissions to export attendance records");
    }

    const conditions = [];
    if (query.startDate) {
      conditions.push(gte(attendanceRecords.attendanceDate, query.startDate));
    }
    if (query.endDate) {
      conditions.push(lte(attendanceRecords.attendanceDate, query.endDate));
    }
    if (query.siteId) {
      conditions.push(eq(attendanceRecords.siteId, query.siteId));
    }
    if (targetClientId) {
      conditions.push(eq(attendanceRecords.clientCompanyId, targetClientId));
    }

    const recordsQuery = db
      .select({
        attendanceDate: attendanceRecords.attendanceDate,
        employeeCode: employees.employeeCode,
        fullName: employees.fullName,
        siteName: sites.siteName,
        shiftName: shifts.shiftName,
        status: attendanceRecords.status,
        punchInTime: attendanceRecords.firstInTime,
        punchOutTime: attendanceRecords.lastOutTime,
        workingMinutes: attendanceRecords.totalWorkMinutes,
        overtimeMinutes: attendanceRecords.overtimeMinutes,
      })
      .from(attendanceRecords)
      .innerJoin(employees, eq(attendanceRecords.employeeId, employees.id))
      .leftJoin(sites, eq(attendanceRecords.siteId, sites.id))
      .leftJoin(shifts, eq(attendanceRecords.shiftId, shifts.id));

    const records =
      conditions.length > 0
        ? await recordsQuery
            .where(and(...conditions))
            .orderBy(desc(attendanceRecords.attendanceDate))
        : await recordsQuery.orderBy(desc(attendanceRecords.attendanceDate));

    const headers = [
      "Attendance Date",
      "Employee Code",
      "Employee Name",
      "Worksite",
      "Shift",
      "Status",
      "Punch In",
      "Punch Out",
      "Working Minutes",
      "Overtime Minutes",
    ];

    const rows = records.map((r: any) => [
      r.attendanceDate,
      r.employeeCode,
      r.fullName,
      r.siteName || "Unassigned",
      r.shiftName || "Standard",
      r.status,
      r.punchInTime ? r.punchInTime.split("T")[1]?.slice(0, 5) || r.punchInTime : "—",
      r.punchOutTime ? r.punchOutTime.split("T")[1]?.slice(0, 5) || r.punchOutTime : "—",
      r.workingMinutes ?? 0,
      r.overtimeMinutes ?? 0,
    ]);

    await AuditService.record(db, {
      actorUserId: authContext.userId,
      actorRole: authContext.role,
      action: "ATTENDANCE_EXPORTED_CSV",
      entityType: "ATTENDANCE",
      entityId: "BATCH",
      reason: `Bulk attendance export: ${records.length} records exported`,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return toCsvString(headers, rows);
  }

  /**
   * Day 52: Exports finalized Payroll Register to CSV with integer paise converted to decimal rupees.
   */
  public static async exportPayrollRegisterCsv(
    db: D1Client,
    periodId: string,
    authContext: AuthContext,
    meta: { requestId: string; ipAddress?: string; userAgent?: string },
  ): Promise<string> {
    if (authContext.role !== SystemRole.OPS) {
      throw new ForbiddenError("Only Operations staff can export the central Payroll Register");
    }

    const [period] = await db
      .select()
      .from(payrollPeriods)
      .where(eq(payrollPeriods.id, periodId))
      .limit(1);

    if (!period) {
      throw new NotFoundError(`Payroll period with ID '${periodId}' not found`);
    }

    const payslipList = await db
      .select({
        id: payslips.id,
        employeeCode: employees.employeeCode,
        fullName: employees.fullName,
        payableDays: payslips.payableDays,
        grossEarningsPaise: payslips.grossEarningsPaise,
        basicEarnedPaise: payslips.basicEarnedPaise,
        pfEmployeePaise: payslips.pfEmployeePaise,
        esicEmployeePaise: payslips.esicEmployeePaise,
        ptPaise: payslips.ptPaise,
        totalDeductionsPaise: payslips.totalDeductionsPaise,
        netPayablePaise: payslips.netPayablePaise,
      })
      .from(payslips)
      .innerJoin(employees, eq(payslips.employeeId, employees.id))
      .innerJoin(payrollRuns, eq(payslips.payrollRunId, payrollRuns.id))
      .where(eq(payrollRuns.payrollPeriodId, periodId))
      .orderBy(employees.employeeCode);

    const headers = [
      "Period",
      "Employee Code",
      "Employee Name",
      "Payable Days",
      "Basic Pay (₹)",
      "Gross Earnings (₹)",
      "PF Employee (₹)",
      "ESIC Employee (₹)",
      "Professional Tax (₹)",
      "Total Deductions (₹)",
      "Net Take-Home Pay (₹)",
    ];

    const toRupees = (paise: number | null | undefined) => ((paise ?? 0) / 100).toFixed(2);

    const periodName = `${period.periodMonth}/${period.periodYear}`;
    const rows = payslipList.map((p) => [
      periodName,
      p.employeeCode,
      p.fullName,
      p.payableDays,
      toRupees(p.basicEarnedPaise),
      toRupees(p.grossEarningsPaise),
      toRupees(p.pfEmployeePaise),
      toRupees(p.esicEmployeePaise),
      toRupees(p.ptPaise),
      toRupees(p.totalDeductionsPaise),
      toRupees(p.netPayablePaise),
    ]);

    await AuditService.record(db, {
      actorUserId: authContext.userId,
      actorRole: authContext.role,
      action: "PAYROLL_REGISTER_EXPORTED_CSV",
      entityType: "PAYROLL_REGISTER",
      entityId: periodId,
      reason: `Payroll register exported for period ${periodName}: ${payslipList.length} records`,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return toCsvString(headers, rows);
  }
}
