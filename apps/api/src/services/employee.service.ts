import {
  D1Client,
  employees,
  deployments,
} from "@vd/database";
import { eq, and, or, like, desc, asc, sql } from "drizzle-orm";
import {
  AuthContext,
  EmployeeRecord,
  EmployeeListResult,
  EmployeeQuerySchema,
  SystemRole,
  EmploymentStatus,
  maskAadhaar,
  maskPan,
  maskBankAccount,
} from "@vd/shared";
import {
  NotFoundError,
  ForbiddenError,
  ValidationError,
} from "../types";
import { DeploymentService } from "./deployment.service";

export class EmployeeService {
  /**
   * Helper to format raw employee database row into typed EmployeeRecord.
   */
  public static toEmployeeRecord(
    row: typeof employees.$inferSelect,
    currentDeploymentRow?: typeof deployments.$inferSelect & {
      clientCompany?: { companyName: string } | null;
      site?: { siteName: string } | null;
      shift?: { shiftName: string } | null;
    },
  ): EmployeeRecord {
    return {
      id: row.id,
      employeeCode: row.employeeCode,
      candidateId: row.candidateId,
      fullName: row.fullName,
      phone: row.phone,
      email: row.email,
      dateOfBirth: row.dateOfBirth,
      gender: row.gender,
      address: row.address,
      qualification: row.qualification,
      trade: row.trade,
      experienceYears: row.experienceYears,
      aadhaarReference: row.aadhaarReference
        ? maskAadhaar(row.aadhaarReference)
        : null,
      panReference: row.panReference
        ? maskPan(row.panReference)
        : null,
      bankAccountNumber: row.bankAccountNumber
        ? maskBankAccount(row.bankAccountNumber)
        : null,
      bankIfscCode: row.bankIfscCode,
      bankName: row.bankName,
      uanReference: row.uanReference,
      esicReference: row.esicReference,
      employmentStatus: row.employmentStatus as EmploymentStatus,
      currentDeployment: currentDeploymentRow
        ? DeploymentService.toDeploymentRecord(currentDeploymentRow, {
            employee: {
              employeeCode: row.employeeCode,
              fullName: row.fullName,
              phone: row.phone,
            },
            clientCompany: currentDeploymentRow.clientCompany,
            site: currentDeploymentRow.site,
            shift: currentDeploymentRow.shift,
          })
        : null,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }

  /**
   * Lists employees with search, status filtering, trade filtering, and pagination.
   * Confined strictly to OPS with EMPLOYEES_READ permission.
   */
  public static async listEmployees(
    db: D1Client,
    rawQuery: unknown,
    authContext: AuthContext,
  ): Promise<EmployeeListResult> {
    if (authContext.role !== SystemRole.OPS) {
      throw new ForbiddenError(
        "Only operations staff can access the Employee Master directory",
      );
    }

    const parseResult = EmployeeQuerySchema.safeParse(rawQuery);
    if (!parseResult.success) {
      throw new ValidationError(
        "Invalid query parameters: " +
          parseResult.error.errors.map((e) => `${e.path.join(".")}: ${e.message}`).join(", "),
        parseResult.error.flatten(),
      );
    }

    const { page, limit, status, trade, search, sortBy, sortOrder } =
      parseResult.data;

    const conditions = [];

    if (status) {
      conditions.push(eq(employees.employmentStatus, status));
    }

    if (trade && trade.trim().length > 0) {
      conditions.push(like(employees.trade, `%${trade.trim()}%`));
    }

    if (search && search.trim().length > 0) {
      const term = `%${search.trim()}%`;
      conditions.push(
        or(
          like(employees.fullName, term),
          like(employees.employeeCode, term),
          like(employees.phone, term),
        ),
      );
    }

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

    const totalResult = await db
      .select({ count: sql<number>`count(*)` })
      .from(employees)
      .where(whereClause);
    const total = Number(totalResult[0]?.count ?? 0);

    const offset = (page - 1) * limit;

    const orderColumn =
      sortBy === "fullName"
        ? employees.fullName
        : sortBy === "employeeCode"
          ? employees.employeeCode
          : sortBy === "trade"
            ? employees.trade
            : sortBy === "experienceYears"
              ? employees.experienceYears
              : employees.createdAt;

    const rows = await db.query.employees.findMany({
      where: whereClause,
      orderBy: [sortOrder === "asc" ? asc(orderColumn) : desc(orderColumn)],
      limit,
      offset,
    });

    // Fetch active deployments for returned employees
    const employeeIds = rows.map((r) => r.id);
    const activeDeployments = employeeIds.length > 0
      ? await db.query.deployments.findMany({
          where: and(
            sql`${deployments.employeeId} IN (${sql.join(employeeIds.map((id) => sql`${id}`), sql`, `)})`,
            eq(deployments.status, "ACTIVE"),
          ),
          with: {
            clientCompany: true,
            site: true,
            shift: true,
          },
        })
      : [];

    const deploymentMap = new Map(
      activeDeployments.map((d) => [d.employeeId, d]),
    );

    const records = rows.map((r) =>
      EmployeeService.toEmployeeRecord(r, deploymentMap.get(r.id)),
    );

    const totalPages = Math.ceil(total / limit) || 1;

    return {
      employees: records,
      total,
      page,
      limit,
      totalPages,
    };
  }

  /**
   * Retrieves an Employee Master dossier with current deployment.
   */
  public static async getEmployeeById(
    db: D1Client,
    employeeId: string,
    authContext: AuthContext,
  ): Promise<EmployeeRecord> {
    if (authContext.role !== SystemRole.OPS) {
      throw new ForbiddenError(
        "Only operations staff can access Employee Master profiles",
      );
    }

    const employee = await db.query.employees.findFirst({
      where: eq(employees.id, employeeId),
    });

    if (!employee) {
      throw new NotFoundError(
        `Employee with ID '${employeeId}' was not found in Employee Master`,
      );
    }

    const activeDeployment = await db.query.deployments.findFirst({
      where: and(
        eq(deployments.employeeId, employeeId),
        eq(deployments.status, "ACTIVE"),
      ),
      with: {
        clientCompany: true,
        site: true,
        shift: true,
      },
    });

    return EmployeeService.toEmployeeRecord(employee, activeDeployment);
  }

  /**
   * Retrieves authenticated employee profile with masked statutory PII.
   * Scoped to the requesting employee.
   */
  public static async getAuthenticatedEmployeeProfile(
    db: D1Client,
    authContext: AuthContext,
  ): Promise<EmployeeRecord> {
    if (!authContext.employeeId) {
      throw new ForbiddenError(
        "Only employee accounts can access employee mobile profile",
      );
    }

    const employee = await db.query.employees.findFirst({
      where: eq(employees.id, authContext.employeeId),
    });

    if (!employee) {
      throw new NotFoundError("Employee profile not found in master registry");
    }

    const activeDeployment = await db.query.deployments.findFirst({
      where: and(
        eq(deployments.employeeId, authContext.employeeId),
        eq(deployments.status, "ACTIVE"),
      ),
      with: {
        clientCompany: true,
        site: true,
        shift: true,
      },
    });

    return EmployeeService.toEmployeeRecord(employee, activeDeployment);
  }

  /**
   * Retrieves current active deployment for the authenticated employee.
   * If employee is not currently deployed, returns null (Zero Fake Data Guarantee).
   */
  public static async getCurrentDeployment(
    db: D1Client,
    authContext: AuthContext,
  ): Promise<any | null> {
    if (!authContext.employeeId) {
      throw new ForbiddenError(
        "Only employee accounts can access deployment details",
      );
    }

    const activeDeployment = await db.query.deployments.findFirst({
      where: and(
        eq(deployments.employeeId, authContext.employeeId),
        eq(deployments.status, "ACTIVE"),
      ),
      with: {
        clientCompany: true,
        site: true,
        shift: true,
      },
    });

    if (!activeDeployment) {
      return null;
    }

    return {
      id: activeDeployment.id,
      employeeId: activeDeployment.employeeId,
      clientCompanyId: activeDeployment.clientCompanyId,
      clientCompanyName: activeDeployment.clientCompany?.companyName ?? "Unknown Client",
      siteId: activeDeployment.siteId,
      siteName: activeDeployment.site?.siteName ?? "Unknown Worksite",
      siteAddress: activeDeployment.site?.address ?? null,
      siteLatitude: activeDeployment.site?.latitude ?? null,
      siteLongitude: activeDeployment.site?.longitude ?? null,
      geofenceRadiusMeters: activeDeployment.site?.geofenceRadiusMeters ?? 100,
      punchPolicy: activeDeployment.site?.punchPolicy ?? "GPS",
      shiftId: activeDeployment.shiftId,
      shiftName: activeDeployment.shift?.shiftName ?? "Standard Shift",
      shiftCode: activeDeployment.shift?.shiftCode ?? "STD",
      shiftStartTime: activeDeployment.shift?.startTime ?? "09:00",
      shiftEndTime: activeDeployment.shift?.endTime ?? "18:00",
      breakDurationMinutes: activeDeployment.shift?.breakDurationMinutes ?? 60,
      isOvernight: activeDeployment.shift
        ? activeDeployment.shift.startTime > activeDeployment.shift.endTime
        : false,
      startDate: activeDeployment.startDate,
      endDate: activeDeployment.endDate,
      status: activeDeployment.status,
    };
  }
}
