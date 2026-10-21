import {
  D1Client,
  deployments,
  employees,
  clientCompanies,
  sites,
  shifts,
} from "@vd/database";
import { eq, and, or, like, desc, asc, sql } from "drizzle-orm";
import {
  AuthContext,
  DeploymentRecord,
  DeploymentListResult,
  DeploymentCreateSchema,
  DeploymentUpdateSchema,
  DeploymentEndSchema,
  DeploymentTransferSchema,
  DeploymentQuerySchema,
  EmployeeDeploymentTimelineItem,
  EmployeeHistoryResponse,
  SystemRole,
  DeploymentStatus,
  BillingUnit,
} from "@vd/shared";
import {
  NotFoundError,
  ForbiddenError,
  ValidationError,
  ConflictError,
} from "../types";
import { AuditService } from "./audit.service";

export class DeploymentService {
  /**
   * Helper to format a raw database row into a typed DeploymentRecord.
   */
  public static toDeploymentRecord(
    row: typeof deployments.$inferSelect,
    relations?: {
      employee?: { employeeCode: string; fullName: string; phone: string } | null;
      clientCompany?: { companyName: string } | null;
      site?: { siteName: string } | null;
      shift?: { shiftName: string } | null;
    },
  ): DeploymentRecord {
    return {
      id: row.id,
      employeeId: row.employeeId,
      employeeCode: relations?.employee?.employeeCode,
      employeeName: relations?.employee?.fullName,
      employeePhone: relations?.employee?.phone,
      clientCompanyId: row.clientCompanyId,
      clientCompanyName: relations?.clientCompany?.companyName,
      siteId: row.siteId,
      siteName: relations?.site?.siteName,
      shiftId: row.shiftId,
      shiftName: relations?.shift?.shiftName,
      startDate: row.startDate,
      endDate: row.endDate,
      billingRatePaise: row.billingRatePaise,
      billingCycle: row.billingCycle as BillingUnit,
      trade: row.trade,
      status: row.status as DeploymentStatus,
      notes: row.notes,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }

  /**
   * Creates a new worker deployment with critical cross-client protections.
   * Confined strictly to OPS with DEPLOYMENTS_MANAGE permission.
   */
  public static async createDeployment(
    db: D1Client,
    rawBody: unknown,
    authContext: AuthContext,
    meta: {
      requestId: string;
      ipAddress?: string;
      userAgent?: string;
    },
  ): Promise<DeploymentRecord> {
    if (authContext.role !== SystemRole.OPS) {
      throw new ForbiddenError(
        "Only operations staff can create workforce deployments",
      );
    }

    const parseResult = DeploymentCreateSchema.safeParse(rawBody);
    if (!parseResult.success) {
      throw new ValidationError(
        "Invalid deployment parameters: " +
          parseResult.error.errors.map((e) => `${e.path.join(".")}: ${e.message}`).join(", "),
        parseResult.error.flatten(),
      );
    }

    const data = parseResult.data;

    // 1. Employee verification & eligibility
    const employee = await db.query.employees.findFirst({
      where: eq(employees.id, data.employeeId),
    });

    if (!employee) {
      throw new NotFoundError(
        `Employee with ID '${data.employeeId}' was not found in Employee Master`,
      );
    }

    const eligibleStatuses = ["ACTIVE", "PROBATION"];
    if (!eligibleStatuses.includes(employee.employmentStatus)) {
      throw new ValidationError(
        `Employee '${employee.fullName}' (${employee.employeeCode}) is in status '${employee.employmentStatus}' and is not eligible for active deployment`,
      );
    }

    // 2. Client verification
    const client = await db.query.clientCompanies.findFirst({
      where: eq(clientCompanies.id, data.clientCompanyId),
    });

    if (!client) {
      throw new NotFoundError(
        `Client company with ID '${data.clientCompanyId}' was not found`,
      );
    }

    if (client.status !== "ACTIVE") {
      throw new ValidationError(
        `Client company '${client.companyName}' is not active (status: ${client.status})`,
      );
    }

    // 3. Worksite verification & cross-client integrity
    const site = await db.query.sites.findFirst({
      where: eq(sites.id, data.siteId),
    });

    if (!site) {
      throw new NotFoundError(`Worksite with ID '${data.siteId}' was not found`);
    }

    if (site.clientCompanyId.toLowerCase() !== data.clientCompanyId.toLowerCase()) {
      throw new ValidationError(
        `Cross-client integrity violation: Worksite '${site.siteName}' does not belong to client '${client.companyName}'`,
      );
    }

    if (site.status !== "ACTIVE") {
      throw new ValidationError(
        `Worksite '${site.siteName}' is inactive and cannot accept deployments`,
      );
    }

    // 4. Shift verification (if provided) & site applicability
    let shiftName: string | null = null;
    if (data.shiftId) {
      const shift = await db.query.shifts.findFirst({
        where: eq(shifts.id, data.shiftId),
      });

      if (!shift) {
        throw new NotFoundError(
          `Shift with ID '${data.shiftId}' was not found`,
        );
      }

      if (shift.clientCompanyId.toLowerCase() !== data.clientCompanyId.toLowerCase()) {
        throw new ValidationError(
          `Cross-client integrity violation: Shift '${shift.shiftName}' does not belong to client '${client.companyName}'`,
        );
      }

      if (shift.siteId && shift.siteId.toLowerCase() !== data.siteId.toLowerCase()) {
        throw new ValidationError(
          `Shift applicability violation: Shift '${shift.shiftName}' is configured specifically for worksite ID '${shift.siteId}', not '${data.siteId}'`,
        );
      }

      if (shift.status !== "ACTIVE") {
        throw new ValidationError(
          `Shift '${shift.shiftName}' is inactive and cannot be assigned`,
        );
      }

      shiftName = shift.shiftName;
    }

    // 5. Concurrency & Overlap Protection
    // An employee cannot have multiple overlapping active deployments
    const activeDeployments = await db.query.deployments.findMany({
      where: and(
        eq(deployments.employeeId, data.employeeId),
        eq(deployments.status, "ACTIVE"),
      ),
    });

    for (const active of activeDeployments) {
      const hasConflict =
        !active.endDate ||
        !data.endDate ||
        (data.startDate <= active.endDate && data.endDate >= active.startDate);

      if (hasConflict) {
        throw new ConflictError(
          `Deployment conflict: Employee '${employee.fullName}' (${employee.employeeCode}) already has an active deployment (ID: ${active.id}) starting ${active.startDate} at site ID ${active.siteId}`,
        );
      }
    }

    const deploymentId = data.id || crypto.randomUUID();
    const nowIso = new Date().toISOString();

    const [inserted] = await db
      .insert(deployments)
      .values({
        id: deploymentId,
        employeeId: data.employeeId,
        clientCompanyId: data.clientCompanyId,
        siteId: data.siteId,
        shiftId: data.shiftId || null,
        startDate: data.startDate,
        endDate: data.endDate || null,
        billingRatePaise: data.billingRatePaise,
        billingCycle: data.billingCycle,
        trade: data.trade,
        notes: data.notes || null,
        status: data.status,
        createdAt: nowIso,
        updatedAt: nowIso,
      })
      .returning();

    await AuditService.record(db, {
      actorUserId: authContext.userId,
      actorRole: authContext.role,
      clientCompanyId: data.clientCompanyId,
      entityType: "DEPLOYMENT",
      entityId: deploymentId,
      action: "DEPLOYMENT_CREATED",
      status: "SUCCESS",
      afterState: {
        deploymentId,
        employeeId: data.employeeId,
        clientCompanyId: data.clientCompanyId,
        siteId: data.siteId,
        shiftId: data.shiftId,
        startDate: data.startDate,
        endDate: data.endDate,
        billingRatePaise: data.billingRatePaise,
        billingCycle: data.billingCycle,
        trade: data.trade,
        status: data.status,
      },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      requestId: meta.requestId,
    });

    return DeploymentService.toDeploymentRecord(inserted!, {
      employee: {
        employeeCode: employee.employeeCode,
        fullName: employee.fullName,
        phone: employee.phone,
      },
      clientCompany: { companyName: client.companyName },
      site: { siteName: site.siteName },
      shift: shiftName ? { shiftName } : null,
    });
  }

  /**
   * Retrieves a single deployment by ID with tenant boundary validation.
   */
  public static async getDeploymentById(
    db: D1Client,
    deploymentId: string,
    authContext: AuthContext,
  ): Promise<DeploymentRecord> {
    const deployment = await db.query.deployments.findFirst({
      where: eq(deployments.id, deploymentId),
      with: {
        employee: true,
        clientCompany: true,
        site: true,
        shift: true,
      },
    });

    if (!deployment) {
      throw new NotFoundError(
        `Deployment with ID '${deploymentId}' was not found`,
      );
    }

    // Tenant Isolation Guard
    if (authContext.role === SystemRole.CLIENT) {
      if (
        !authContext.clientCompanyId ||
        authContext.clientCompanyId.toLowerCase() !== deployment.clientCompanyId.toLowerCase()
      ) {
        throw new ForbiddenError(
          "Tenant boundary violation: Cannot access deployments belonging to another client company",
        );
      }
    } else if (authContext.role !== SystemRole.OPS) {
      throw new ForbiddenError(
        `Access denied: Role '${authContext.role}' is not authorized to access deployments`,
      );
    }

    return DeploymentService.toDeploymentRecord(deployment, {
      employee: deployment.employee
        ? {
            employeeCode: deployment.employee.employeeCode,
            fullName: deployment.employee.fullName,
            phone: deployment.employee.phone,
          }
        : null,
      clientCompany: deployment.clientCompany
        ? { companyName: deployment.clientCompany.companyName }
        : null,
      site: deployment.site ? { siteName: deployment.site.siteName } : null,
      shift: deployment.shift ? { shiftName: deployment.shift.shiftName } : null,
    });
  }

  /**
   * Lists deployments with multi-field search, status filtering, and client isolation.
   */
  public static async listDeployments(
    db: D1Client,
    rawQuery: unknown,
    authContext: AuthContext,
  ): Promise<DeploymentListResult> {
    const parseResult = DeploymentQuerySchema.safeParse(rawQuery);
    if (!parseResult.success) {
      throw new ValidationError(
        "Invalid query parameters: " +
          parseResult.error.errors.map((e) => `${e.path.join(".")}: ${e.message}`).join(", "),
        parseResult.error.flatten(),
      );
    }

    const {
      page,
      limit,
      clientCompanyId: requestedClientId,
      siteId,
      shiftId,
      employeeId,
      status,
      search,
      sortBy,
      sortOrder,
    } = parseResult.data;

    let targetClientId: string | undefined = requestedClientId;

    if (authContext.role === SystemRole.CLIENT) {
      if (!authContext.clientCompanyId) {
        throw new ForbiddenError(
          "Client user session is not bound to a valid client company",
        );
      }
      if (
        requestedClientId &&
        requestedClientId.toLowerCase() !== authContext.clientCompanyId.toLowerCase()
      ) {
        throw new ForbiddenError(
          "Tenant boundary violation: Cannot list deployments for another client company",
        );
      }
      targetClientId = authContext.clientCompanyId;
    } else if (authContext.role !== SystemRole.OPS) {
      throw new ForbiddenError(
        `Access denied: Role '${authContext.role}' is not authorized to list deployments`,
      );
    }

    const conditions = [];

    if (targetClientId) {
      conditions.push(eq(deployments.clientCompanyId, targetClientId));
    }

    if (siteId) {
      conditions.push(eq(deployments.siteId, siteId));
    }

    if (shiftId) {
      conditions.push(eq(deployments.shiftId, shiftId));
    }

    if (employeeId) {
      conditions.push(eq(deployments.employeeId, employeeId));
    }

    if (status) {
      conditions.push(eq(deployments.status, status));
    }

    if (search && search.trim().length > 0) {
      const term = `%${search.trim()}%`;
      conditions.push(
        or(like(deployments.trade, term), like(deployments.notes, term)),
      );
    }

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

    const totalResult = await db
      .select({ count: sql<number>`count(*)` })
      .from(deployments)
      .where(whereClause);
    const total = Number(totalResult[0]?.count ?? 0);

    const offset = (page - 1) * limit;

    const orderColumn =
      sortBy === "startDate"
        ? deployments.startDate
        : sortBy === "trade"
          ? deployments.trade
          : sortBy === "billingRatePaise"
            ? deployments.billingRatePaise
            : deployments.createdAt;

    const rows = await db.query.deployments.findMany({
      where: whereClause,
      with: {
        employee: true,
        clientCompany: true,
        site: true,
        shift: true,
      },
      orderBy: [sortOrder === "asc" ? asc(orderColumn) : desc(orderColumn)],
      limit,
      offset,
    });

    const records = rows.map((r) =>
      DeploymentService.toDeploymentRecord(r, {
        employee: r.employee
          ? {
              employeeCode: r.employee.employeeCode,
              fullName: r.employee.fullName,
              phone: r.employee.phone,
            }
          : null,
        clientCompany: r.clientCompany
          ? { companyName: r.clientCompany.companyName }
          : null,
        site: r.site ? { siteName: r.site.siteName } : null,
        shift: r.shift ? { shiftName: r.shift.shiftName } : null,
      }),
    );

    const totalPages = Math.ceil(total / limit) || 1;

    return {
      deployments: records,
      total,
      page,
      limit,
      totalPages,
    };
  }

  /**
   * Updates an existing active deployment's permitted operational details.
   */
  public static async updateDeployment(
    db: D1Client,
    deploymentId: string,
    rawBody: unknown,
    authContext: AuthContext,
    meta: {
      requestId: string;
      ipAddress?: string;
      userAgent?: string;
    },
  ): Promise<DeploymentRecord> {
    if (authContext.role !== SystemRole.OPS) {
      throw new ForbiddenError(
        "Only operations staff can modify worker deployments",
      );
    }

    const deployment = await db.query.deployments.findFirst({
      where: eq(deployments.id, deploymentId),
      with: {
        employee: true,
        clientCompany: true,
        site: true,
        shift: true,
      },
    });

    if (!deployment) {
      throw new NotFoundError(
        `Deployment with ID '${deploymentId}' was not found`,
      );
    }

    if (deployment.status !== "ACTIVE") {
      throw new ValidationError(
        `Cannot edit deployment in terminal status '${deployment.status}'. Only ACTIVE deployments can be modified.`,
      );
    }

    const parseResult = DeploymentUpdateSchema.safeParse(rawBody);
    if (!parseResult.success) {
      throw new ValidationError(
        "Invalid update parameters: " +
          parseResult.error.errors.map((e) => `${e.path.join(".")}: ${e.message}`).join(", "),
        parseResult.error.flatten(),
      );
    }

    const data = parseResult.data;

    let targetShiftName = deployment.shift?.shiftName ?? null;
    // If shiftId is updated, verify it belongs to the same client company and worksite
    if (data.shiftId !== undefined && data.shiftId !== null) {
      const shift = await db.query.shifts.findFirst({
        where: eq(shifts.id, data.shiftId),
      });

      if (!shift) {
        throw new NotFoundError(`Shift with ID '${data.shiftId}' was not found`);
      }

      if (shift.clientCompanyId.toLowerCase() !== deployment.clientCompanyId.toLowerCase()) {
        throw new ValidationError(
          `Cross-client integrity violation: Shift '${shift.shiftName}' belongs to a different client company`,
        );
      }

      if (shift.siteId && shift.siteId.toLowerCase() !== deployment.siteId.toLowerCase()) {
        throw new ValidationError(
          `Shift applicability violation: Shift '${shift.shiftName}' is configured specifically for worksite ID '${shift.siteId}'`,
        );
      }

      if (shift.status !== "ACTIVE") {
        throw new ValidationError(
          `Shift '${shift.shiftName}' is inactive and cannot be assigned`,
        );
      }
      targetShiftName = shift.shiftName;
    } else if (data.shiftId === null) {
      targetShiftName = null;
    }

    if (data.endDate && data.endDate < deployment.startDate) {
      throw new ValidationError(
        `End date (${data.endDate}) cannot be earlier than deployment start date (${deployment.startDate})`,
      );
    }

    const updatePayload: Partial<typeof deployments.$inferInsert> = {
      updatedAt: new Date().toISOString(),
    };

    if (data.shiftId !== undefined) updatePayload.shiftId = data.shiftId;
    if (data.billingRatePaise !== undefined)
      updatePayload.billingRatePaise = data.billingRatePaise;
    if (data.billingCycle !== undefined)
      updatePayload.billingCycle = data.billingCycle;
    if (data.trade !== undefined) updatePayload.trade = data.trade;
    if (data.endDate !== undefined) updatePayload.endDate = data.endDate;
    if (data.notes !== undefined) updatePayload.notes = data.notes;
    if (data.status !== undefined) updatePayload.status = data.status;

    const [updated] = await db
      .update(deployments)
      .set(updatePayload)
      .where(eq(deployments.id, deploymentId))
      .returning();

    await AuditService.record(db, {
      actorUserId: authContext.userId,
      actorRole: authContext.role,
      clientCompanyId: deployment.clientCompanyId,
      entityType: "DEPLOYMENT",
      entityId: deploymentId,
      action: "DEPLOYMENT_UPDATED",
      status: "SUCCESS",
      beforeState: {
        shiftId: deployment.shiftId,
        billingRatePaise: deployment.billingRatePaise,
        trade: deployment.trade,
        endDate: deployment.endDate,
      },
      afterState: updatePayload,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      requestId: meta.requestId,
    });

    return DeploymentService.toDeploymentRecord(updated!, {
      employee: deployment.employee
        ? {
            employeeCode: deployment.employee.employeeCode,
            fullName: deployment.employee.fullName,
            phone: deployment.employee.phone,
          }
        : null,
      clientCompany: deployment.clientCompany
        ? { companyName: deployment.clientCompany.companyName }
        : null,
      site: deployment.site ? { siteName: deployment.site.siteName } : null,
      shift: targetShiftName ? { shiftName: targetShiftName } : null,
    });
  }

  /**
   * Explicitly ends an active deployment, preserving assignment history.
   */
  public static async endDeployment(
    db: D1Client,
    deploymentId: string,
    rawBody: unknown,
    authContext: AuthContext,
    meta: {
      requestId: string;
      ipAddress?: string;
      userAgent?: string;
    },
  ): Promise<DeploymentRecord> {
    if (authContext.role !== SystemRole.OPS) {
      throw new ForbiddenError(
        "Only operations staff can end worker deployments",
      );
    }

    const deployment = await db.query.deployments.findFirst({
      where: eq(deployments.id, deploymentId),
      with: {
        employee: true,
        clientCompany: true,
        site: true,
        shift: true,
      },
    });

    if (!deployment) {
      throw new NotFoundError(
        `Deployment with ID '${deploymentId}' was not found`,
      );
    }

    if (deployment.status !== "ACTIVE") {
      throw new ValidationError(
        `Deployment is already in status '${deployment.status}'. Only ACTIVE deployments can be ended.`,
      );
    }

    const parseResult = DeploymentEndSchema.safeParse(rawBody);
    if (!parseResult.success) {
      throw new ValidationError(
        "Invalid completion parameters: " +
          parseResult.error.errors.map((e) => `${e.path.join(".")}: ${e.message}`).join(", "),
        parseResult.error.flatten(),
      );
    }

    const { endDate, reason, status } = parseResult.data;

    if (endDate < deployment.startDate) {
      throw new ValidationError(
        `End date (${endDate}) cannot be earlier than deployment start date (${deployment.startDate})`,
      );
    }

    const appendedNotes = reason
      ? (deployment.notes ? `${deployment.notes}\n` : "") + `Ended on ${endDate}: ${reason}`
      : deployment.notes;

    const [updated] = await db
      .update(deployments)
      .set({
        status,
        endDate,
        notes: appendedNotes,
        updatedAt: new Date().toISOString(),
      })
      .where(eq(deployments.id, deploymentId))
      .returning();

    await AuditService.record(db, {
      actorUserId: authContext.userId,
      actorRole: authContext.role,
      clientCompanyId: deployment.clientCompanyId,
      entityType: "DEPLOYMENT",
      entityId: deploymentId,
      action: "DEPLOYMENT_ENDED",
      status: "SUCCESS",
      beforeState: { status: deployment.status, endDate: deployment.endDate },
      afterState: { status, endDate, reason },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      requestId: meta.requestId,
    });

    return DeploymentService.toDeploymentRecord(updated!, {
      employee: deployment.employee
        ? {
            employeeCode: deployment.employee.employeeCode,
            fullName: deployment.employee.fullName,
            phone: deployment.employee.phone,
          }
        : null,
      clientCompany: deployment.clientCompany
        ? { companyName: deployment.clientCompany.companyName }
        : null,
      site: deployment.site ? { siteName: deployment.site.siteName } : null,
      shift: deployment.shift ? { shiftName: deployment.shift.shiftName } : null,
    });
  }

  /**
   * Transfers an active worker deployment to a new site, shift, or client company.
   * Closes existing deployment as TRANSFERRED and creates a new ACTIVE deployment record.
   * Completely preserves historical records without rewriting the Employee Master.
   */
  public static async transferDeployment(
    db: D1Client,
    deploymentId: string,
    rawBody: unknown,
    authContext: AuthContext,
    meta: {
      requestId: string;
      ipAddress?: string;
      userAgent?: string;
    },
  ): Promise<{ previousDeployment: DeploymentRecord; newDeployment: DeploymentRecord }> {
    if (authContext.role !== SystemRole.OPS) {
      throw new ForbiddenError(
        "Only operations staff can transfer worker deployments",
      );
    }

    const currentDeployment = await db.query.deployments.findFirst({
      where: eq(deployments.id, deploymentId),
      with: {
        employee: true,
        clientCompany: true,
        site: true,
        shift: true,
      },
    });

    if (!currentDeployment) {
      throw new NotFoundError(
        `Deployment with ID '${deploymentId}' was not found`,
      );
    }

    if (currentDeployment.status !== "ACTIVE") {
      throw new ValidationError(
        `Only ACTIVE deployments can be transferred. Current status is '${currentDeployment.status}'.`,
      );
    }

    const parseResult = DeploymentTransferSchema.safeParse(rawBody);
    if (!parseResult.success) {
      throw new ValidationError(
        "Invalid transfer parameters: " +
          parseResult.error.errors.map((e) => `${e.path.join(".")}: ${e.message}`).join(", "),
        parseResult.error.flatten(),
      );
    }

    const data = parseResult.data;

    if (data.effectiveDate < currentDeployment.startDate) {
      throw new ValidationError(
        `Effective transfer date (${data.effectiveDate}) cannot be earlier than original deployment start date (${currentDeployment.startDate})`,
      );
    }

    const targetClientId =
      data.targetClientCompanyId || currentDeployment.clientCompanyId;

    // Verify target client
    const targetClient = await db.query.clientCompanies.findFirst({
      where: eq(clientCompanies.id, targetClientId),
    });

    if (!targetClient) {
      throw new NotFoundError(
        `Target client company with ID '${targetClientId}' was not found`,
      );
    }

    if (targetClient.status !== "ACTIVE") {
      throw new ValidationError(
        `Target client company '${targetClient.companyName}' is inactive`,
      );
    }

    // Verify target worksite
    const targetSite = await db.query.sites.findFirst({
      where: eq(sites.id, data.targetSiteId),
    });

    if (!targetSite) {
      throw new NotFoundError(
        `Target worksite with ID '${data.targetSiteId}' was not found`,
      );
    }

    if (targetSite.clientCompanyId.toLowerCase() !== targetClientId.toLowerCase()) {
      throw new ValidationError(
        `Target worksite '${targetSite.siteName}' does not belong to target client '${targetClient.companyName}'`,
      );
    }

    if (targetSite.status !== "ACTIVE") {
      throw new ValidationError(
        `Target worksite '${targetSite.siteName}' is inactive`,
      );
    }

    // Verify target shift (if provided)
    let targetShiftName: string | null = null;
    if (data.targetShiftId) {
      const targetShift = await db.query.shifts.findFirst({
        where: eq(shifts.id, data.targetShiftId),
      });

      if (!targetShift) {
        throw new NotFoundError(
          `Target shift with ID '${data.targetShiftId}' was not found`,
        );
      }

      if (targetShift.clientCompanyId.toLowerCase() !== targetClientId.toLowerCase()) {
        throw new ValidationError(
          `Target shift '${targetShift.shiftName}' does not belong to target client company`,
        );
      }

      if (targetShift.siteId && targetShift.siteId.toLowerCase() !== data.targetSiteId.toLowerCase()) {
        throw new ValidationError(
          `Target shift '${targetShift.shiftName}' is specific to worksite ID '${targetShift.siteId}'`,
        );
      }

      if (targetShift.status !== "ACTIVE") {
        throw new ValidationError(
          `Target shift '${targetShift.shiftName}' is inactive`,
        );
      }
      targetShiftName = targetShift.shiftName;
    }

    const nowIso = new Date().toISOString();
    const newDeploymentId = crypto.randomUUID();

    // 1. Mark current deployment as TRANSFERRED
    const transferNote = `Transferred on ${data.effectiveDate} to site '${targetSite.siteName}' (Client: ${targetClient.companyName})${data.notes ? ` - ${data.notes}` : ""}`;
    const appendedPreviousNotes = currentDeployment.notes
      ? `${currentDeployment.notes}\n${transferNote}`
      : transferNote;

    const [closedDeployment] = await db
      .update(deployments)
      .set({
        status: "TRANSFERRED",
        endDate: data.effectiveDate,
        notes: appendedPreviousNotes,
        updatedAt: nowIso,
      })
      .where(eq(deployments.id, deploymentId))
      .returning();

    // 2. Create the new ACTIVE deployment record
    const [createdDeployment] = await db
      .insert(deployments)
      .values({
        id: newDeploymentId,
        employeeId: currentDeployment.employeeId,
        clientCompanyId: targetClientId,
        siteId: data.targetSiteId,
        shiftId: data.targetShiftId || null,
        startDate: data.effectiveDate,
        endDate: null,
        billingRatePaise:
          data.billingRatePaise ?? currentDeployment.billingRatePaise,
        billingCycle: data.billingCycle ?? currentDeployment.billingCycle,
        trade: data.trade ?? currentDeployment.trade,
        status: "ACTIVE",
        notes: `Transferred from previous deployment ${deploymentId}`,
        createdAt: nowIso,
        updatedAt: nowIso,
      })
      .returning();

    await AuditService.record(db, {
      actorUserId: authContext.userId,
      actorRole: authContext.role,
      clientCompanyId: targetClientId,
      entityType: "DEPLOYMENT",
      entityId: deploymentId,
      action: "DEPLOYMENT_TRANSFERRED",
      status: "SUCCESS",
      beforeState: {
        deploymentId,
        clientCompanyId: currentDeployment.clientCompanyId,
        siteId: currentDeployment.siteId,
      },
      afterState: {
        newDeploymentId,
        targetClientId,
        targetSiteId: data.targetSiteId,
        targetShiftId: data.targetShiftId,
        effectiveDate: data.effectiveDate,
      },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      requestId: meta.requestId,
    });

    return {
      previousDeployment: DeploymentService.toDeploymentRecord(
        closedDeployment!,
        {
          employee: currentDeployment.employee
            ? {
                employeeCode: currentDeployment.employee.employeeCode,
                fullName: currentDeployment.employee.fullName,
                phone: currentDeployment.employee.phone,
              }
            : null,
          clientCompany: currentDeployment.clientCompany
            ? { companyName: currentDeployment.clientCompany.companyName }
            : null,
          site: currentDeployment.site
            ? { siteName: currentDeployment.site.siteName }
            : null,
          shift: currentDeployment.shift
            ? { shiftName: currentDeployment.shift.shiftName }
            : null,
        },
      ),
      newDeployment: DeploymentService.toDeploymentRecord(createdDeployment!, {
        employee: currentDeployment.employee
          ? {
              employeeCode: currentDeployment.employee.employeeCode,
              fullName: currentDeployment.employee.fullName,
              phone: currentDeployment.employee.phone,
            }
          : null,
        clientCompany: { companyName: targetClient.companyName },
        site: { siteName: targetSite.siteName },
        shift: targetShiftName ? { shiftName: targetShiftName } : null,
      }),
    };
  }

  /**
   * Retrieves complete chronological deployment history for an employee across all clients.
   * Fulfills Day 15/16 Subtask: complete employment history across all clients on one timeline.
   */
  public static async getEmployeeDeploymentHistory(
    db: D1Client,
    employeeId: string,
    authContext: AuthContext,
  ): Promise<EmployeeHistoryResponse> {
    if (authContext.role !== SystemRole.OPS) {
      throw new ForbiddenError(
        "Only operations staff can access multi-client employment history timelines",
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

    const historyRows = await db.query.deployments.findMany({
      where: eq(deployments.employeeId, employeeId),
      with: {
        clientCompany: true,
        site: true,
        shift: true,
      },
      orderBy: [asc(deployments.startDate), asc(deployments.createdAt)],
    });

    const timelineItems: EmployeeDeploymentTimelineItem[] = historyRows.map(
      (d) => ({
        deploymentId: d.id,
        clientCompanyId: d.clientCompanyId,
        clientCompanyName: d.clientCompany?.companyName || "Unknown Client",
        siteId: d.siteId,
        siteName: d.site?.siteName || "Unknown Worksite",
        shiftId: d.shiftId,
        shiftName: d.shift?.shiftName || null,
        trade: d.trade,
        startDate: d.startDate,
        endDate: d.endDate,
        status: d.status as DeploymentStatus,
        billingRatePaise: d.billingRatePaise,
        billingCycle: d.billingCycle,
        notes: d.notes,
      }),
    );

    const activeDeployment = historyRows.find((d) => d.status === "ACTIVE");

    return {
      employee: {
        id: employee.id,
        employeeCode: employee.employeeCode,
        candidateId: employee.candidateId,
        fullName: employee.fullName,
        phone: employee.phone,
        email: employee.email,
        dateOfBirth: employee.dateOfBirth,
        gender: employee.gender,
        address: employee.address,
        qualification: employee.qualification,
        trade: employee.trade,
        experienceYears: employee.experienceYears,
        aadhaarReference: employee.aadhaarReference,
        panReference: employee.panReference,
        bankAccountNumber: employee.bankAccountNumber,
        bankIfscCode: employee.bankIfscCode,
        bankName: employee.bankName,
        uanReference: employee.uanReference,
        esicReference: employee.esicReference,
        employmentStatus: employee.employmentStatus as any,
        currentDeployment: activeDeployment
          ? DeploymentService.toDeploymentRecord(activeDeployment, {
              employee: {
                employeeCode: employee.employeeCode,
                fullName: employee.fullName,
                phone: employee.phone,
              },
              clientCompany: activeDeployment.clientCompany
                ? { companyName: activeDeployment.clientCompany.companyName }
                : null,
              site: activeDeployment.site
                ? { siteName: activeDeployment.site.siteName }
                : null,
              shift: activeDeployment.shift
                ? { shiftName: activeDeployment.shift.shiftName }
                : null,
            })
          : null,
        createdAt: employee.createdAt,
        updatedAt: employee.updatedAt,
      },
      deployments: timelineItems,
    };
  }
}
