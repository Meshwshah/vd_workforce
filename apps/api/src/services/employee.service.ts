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
      aadhaarReference: row.aadhaarReference,
      panReference: row.panReference,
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
}
