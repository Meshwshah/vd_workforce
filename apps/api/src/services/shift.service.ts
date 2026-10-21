import {
  D1Client,
  shifts,
  sites,
  clientCompanies,
} from "@vd/database";
import { eq, and, or, like, desc, sql } from "drizzle-orm";
import {
  AuthContext,
  ShiftRecord,
  ShiftListResult,
  ShiftCreateSchema,
  ShiftUpdateSchema,
  ShiftStatusUpdateSchema,
  ShiftQuerySchema,
  SystemRole,
  ShiftStatus,
  calculateShiftWorkingDurationMinutes,
} from "@vd/shared";
import {
  NotFoundError,
  ForbiddenError,
  ValidationError,
  ConflictError,
} from "../types";
import { AuditService } from "./audit.service";

export class ShiftService {
  /**
   * Helper to format a raw database row into a typed ShiftRecord.
   */
  public static toShiftRecord(
    row: typeof shifts.$inferSelect,
    clientCompanyName?: string,
    siteName?: string | null,
  ): ShiftRecord {
    const { workingDurationMinutes, isOvernight } =
      calculateShiftWorkingDurationMinutes(
        row.startTime,
        row.endTime,
        row.breakDurationMinutes ?? 0,
      );

    return {
      id: row.id,
      clientCompanyId: row.clientCompanyId,
      clientCompanyName,
      siteId: row.siteId,
      siteName,
      shiftName: row.shiftName,
      shiftCode: row.shiftCode,
      startTime: row.startTime,
      endTime: row.endTime,
      graceTimeMinutes: row.graceTimeMinutes ?? 15,
      breakDurationMinutes: row.breakDurationMinutes ?? 60,
      workingDurationMinutes,
      isOvernight,
      status: row.status as ShiftStatus,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }

  /**
   * Creates a new work shift.
   * Can be client-wide (siteId is null) or site-specific.
   */
  public static async createShift(
    db: D1Client,
    rawBody: unknown,
    authContext: AuthContext,
    meta: {
      requestId: string;
      ipAddress?: string;
      userAgent?: string;
    },
  ): Promise<ShiftRecord> {
    if (authContext.role !== SystemRole.OPS) {
      throw new ForbiddenError(
        "Only operations staff can create work shifts",
      );
    }

    const parseResult = ShiftCreateSchema.safeParse(rawBody);
    if (!parseResult.success) {
      throw new ValidationError(
        "Invalid shift parameters: " +
          parseResult.error.errors.map((e) => `${e.path.join(".")}: ${e.message}`).join(", "),
        parseResult.error.flatten(),
      );
    }

    const data = parseResult.data;

    // Verify owning client company exists and is active
    const client = await db.query.clientCompanies.findFirst({
      where: eq(clientCompanies.id, data.clientCompanyId),
    });

    if (!client) {
      throw new NotFoundError(
        `Owning client company with ID '${data.clientCompanyId}' was not found`,
      );
    }

    let siteName: string | null = null;
    // If site-specific, verify site exists and belongs to that exact client
    if (data.siteId) {
      const site = await db.query.sites.findFirst({
        where: eq(sites.id, data.siteId),
      });

      if (!site) {
        throw new NotFoundError(
          `Target worksite with ID '${data.siteId}' was not found`,
        );
      }

      if (site.clientCompanyId.toLowerCase() !== data.clientCompanyId.toLowerCase()) {
        throw new ValidationError(
          `Cross-client mismatch: Worksite '${site.siteName}' belongs to a different client company`,
        );
      }
      siteName = site.siteName;
    }

    // Check duplicate shift name within the same client (and site if applicable)
    const existingName = await db.query.shifts.findFirst({
      where: and(
        eq(shifts.clientCompanyId, data.clientCompanyId),
        eq(shifts.shiftName, data.shiftName),
        data.siteId ? eq(shifts.siteId, data.siteId) : sql`${shifts.siteId} IS NULL`,
      ),
    });

    if (existingName) {
      throw new ConflictError(
        `A shift named '${data.shiftName}' already exists for this ${data.siteId ? "worksite" : "client company"}`,
      );
    }

    const shiftId = data.id || crypto.randomUUID();
    const nowIso = new Date().toISOString();

    const [inserted] = await db
      .insert(shifts)
      .values({
        id: shiftId,
        clientCompanyId: data.clientCompanyId,
        siteId: data.siteId || null,
        shiftName: data.shiftName,
        shiftCode: data.shiftCode || null,
        startTime: data.startTime,
        endTime: data.endTime,
        graceTimeMinutes: data.graceTimeMinutes,
        breakDurationMinutes: data.breakDurationMinutes,
        status: data.status,
        createdAt: nowIso,
        updatedAt: nowIso,
      })
      .returning();

    await AuditService.record(db, {
      actorUserId: authContext.userId,
      actorRole: authContext.role,
      clientCompanyId: data.clientCompanyId,
      entityType: "SHIFT",
      entityId: shiftId,
      action: "SHIFT_CREATED",
      status: "SUCCESS",
      afterState: {
        shiftId,
        clientCompanyId: data.clientCompanyId,
        siteId: data.siteId,
        shiftName: data.shiftName,
        startTime: data.startTime,
        endTime: data.endTime,
        breakDurationMinutes: data.breakDurationMinutes,
        status: data.status,
      },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      requestId: meta.requestId,
    });

    return ShiftService.toShiftRecord(inserted!, client.companyName, siteName);
  }

  /**
   * Retrieves a shift by ID with tenant boundary validation.
   */
  public static async getShiftById(
    db: D1Client,
    shiftId: string,
    authContext: AuthContext,
  ): Promise<ShiftRecord> {
    const shift = await db.query.shifts.findFirst({
      where: eq(shifts.id, shiftId),
      with: {
        clientCompany: true,
        site: true,
      },
    });

    if (!shift) {
      throw new NotFoundError(`Shift with ID '${shiftId}' was not found`);
    }

    // Tenant Isolation Guard
    if (authContext.role === SystemRole.CLIENT) {
      if (
        !authContext.clientCompanyId ||
        authContext.clientCompanyId.toLowerCase() !== shift.clientCompanyId.toLowerCase()
      ) {
        throw new ForbiddenError(
          "Tenant boundary violation: Cannot access shifts belonging to another client company",
        );
      }
    } else if (authContext.role !== SystemRole.OPS) {
      throw new ForbiddenError(
        `Access denied: Role '${authContext.role}' is not authorized to access shift details`,
      );
    }

    return ShiftService.toShiftRecord(
      shift,
      shift.clientCompany?.companyName,
      shift.site?.siteName,
    );
  }

  /**
   * Lists shifts with filters, pagination, and multi-tenant scoping.
   */
  public static async listShifts(
    db: D1Client,
    rawQuery: unknown,
    authContext: AuthContext,
  ): Promise<ShiftListResult> {
    const parseResult = ShiftQuerySchema.safeParse(rawQuery);
    if (!parseResult.success) {
      throw new ValidationError(
        "Invalid query parameters: " +
          parseResult.error.errors.map((e) => `${e.path.join(".")}: ${e.message}`).join(", "),
        parseResult.error.flatten(),
      );
    }

    const { page, limit, clientCompanyId: requestedClientId, siteId, status, search } =
      parseResult.data;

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
          "Tenant boundary violation: Cannot list shifts for another client company",
        );
      }
      targetClientId = authContext.clientCompanyId;
    } else if (authContext.role !== SystemRole.OPS) {
      throw new ForbiddenError(
        `Access denied: Role '${authContext.role}' is not authorized to list shifts`,
      );
    }

    const conditions = [];

    if (targetClientId) {
      conditions.push(eq(shifts.clientCompanyId, targetClientId));
    }

    if (siteId) {
      // Matches either site-specific shift or client-wide shifts
      conditions.push(or(eq(shifts.siteId, siteId), sql`${shifts.siteId} IS NULL`));
    }

    if (status) {
      conditions.push(eq(shifts.status, status));
    }

    if (search && search.trim().length > 0) {
      const term = `%${search.trim()}%`;
      conditions.push(
        or(like(shifts.shiftName, term), like(shifts.shiftCode, term)),
      );
    }

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

    const totalResult = await db
      .select({ count: sql<number>`count(*)` })
      .from(shifts)
      .where(whereClause);
    const total = Number(totalResult[0]?.count ?? 0);

    const offset = (page - 1) * limit;

    const rows = await db.query.shifts.findMany({
      where: whereClause,
      with: {
        clientCompany: true,
        site: true,
      },
      orderBy: [desc(shifts.createdAt)],
      limit,
      offset,
    });

    const shiftRecords = rows.map((r) =>
      ShiftService.toShiftRecord(
        r,
        r.clientCompany?.companyName,
        r.site?.siteName,
      ),
    );

    const totalPages = Math.ceil(total / limit) || 1;

    return {
      shifts: shiftRecords,
      total,
      page,
      limit,
      totalPages,
    };
  }

  /**
   * Updates an existing shift without modifying historical attendance or deployment records.
   */
  public static async updateShift(
    db: D1Client,
    shiftId: string,
    rawBody: unknown,
    authContext: AuthContext,
    meta: {
      requestId: string;
      ipAddress?: string;
      userAgent?: string;
    },
  ): Promise<ShiftRecord> {
    if (authContext.role !== SystemRole.OPS) {
      throw new ForbiddenError(
        "Only operations staff can modify work shifts",
      );
    }

    const shift = await db.query.shifts.findFirst({
      where: eq(shifts.id, shiftId),
      with: {
        clientCompany: true,
        site: true,
      },
    });

    if (!shift) {
      throw new NotFoundError(`Shift with ID '${shiftId}' was not found`);
    }

    const parseResult = ShiftUpdateSchema.safeParse(rawBody);
    if (!parseResult.success) {
      throw new ValidationError(
        "Invalid update parameters: " +
          parseResult.error.errors.map((e) => `${e.path.join(".")}: ${e.message}`).join(", "),
        parseResult.error.flatten(),
      );
    }

    const data = parseResult.data;

    let targetSiteName = shift.site?.siteName ?? null;
    // If siteId being updated, verify it belongs to shift's clientCompanyId
    if (data.siteId !== undefined && data.siteId !== null) {
      const site = await db.query.sites.findFirst({
        where: eq(sites.id, data.siteId),
      });

      if (!site) {
        throw new NotFoundError(`Worksite with ID '${data.siteId}' not found`);
      }

      if (site.clientCompanyId.toLowerCase() !== shift.clientCompanyId.toLowerCase()) {
        throw new ValidationError(
          `Cross-client mismatch: Worksite '${site.siteName}' belongs to a different client company`,
        );
      }
      targetSiteName = site.siteName;
    } else if (data.siteId === null) {
      targetSiteName = null;
    }

    const updatePayload: Partial<typeof shifts.$inferInsert> = {
      updatedAt: new Date().toISOString(),
    };

    if (data.shiftName !== undefined) updatePayload.shiftName = data.shiftName;
    if (data.shiftCode !== undefined) updatePayload.shiftCode = data.shiftCode;
    if (data.siteId !== undefined) updatePayload.siteId = data.siteId;
    if (data.startTime !== undefined) updatePayload.startTime = data.startTime;
    if (data.endTime !== undefined) updatePayload.endTime = data.endTime;
    if (data.graceTimeMinutes !== undefined)
      updatePayload.graceTimeMinutes = data.graceTimeMinutes;
    if (data.breakDurationMinutes !== undefined)
      updatePayload.breakDurationMinutes = data.breakDurationMinutes;
    if (data.status !== undefined) updatePayload.status = data.status;

    const [updated] = await db
      .update(shifts)
      .set(updatePayload)
      .where(eq(shifts.id, shiftId))
      .returning();

    await AuditService.record(db, {
      actorUserId: authContext.userId,
      actorRole: authContext.role,
      clientCompanyId: shift.clientCompanyId,
      entityType: "SHIFT",
      entityId: shiftId,
      action: "SHIFT_UPDATED",
      status: "SUCCESS",
      beforeState: {
        shiftName: shift.shiftName,
        startTime: shift.startTime,
        endTime: shift.endTime,
        status: shift.status,
      },
      afterState: updatePayload,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      requestId: meta.requestId,
    });

    return ShiftService.toShiftRecord(
      updated!,
      shift.clientCompany?.companyName,
      targetSiteName,
    );
  }

  /**
   * Updates status of a shift ('ACTIVE' <-> 'INACTIVE').
   */
  public static async updateShiftStatus(
    db: D1Client,
    shiftId: string,
    rawBody: unknown,
    authContext: AuthContext,
    meta: {
      requestId: string;
      ipAddress?: string;
      userAgent?: string;
    },
  ): Promise<ShiftRecord> {
    if (authContext.role !== SystemRole.OPS) {
      throw new ForbiddenError(
        "Only operations staff can modify shift status",
      );
    }

    const shift = await db.query.shifts.findFirst({
      where: eq(shifts.id, shiftId),
      with: {
        clientCompany: true,
        site: true,
      },
    });

    if (!shift) {
      throw new NotFoundError(`Shift with ID '${shiftId}' was not found`);
    }

    const parseResult = ShiftStatusUpdateSchema.safeParse(rawBody);
    if (!parseResult.success) {
      throw new ValidationError(
        "Invalid status: must be ACTIVE or INACTIVE",
        parseResult.error.flatten(),
      );
    }

    const { status } = parseResult.data;

    const [updated] = await db
      .update(shifts)
      .set({
        status,
        updatedAt: new Date().toISOString(),
      })
      .where(eq(shifts.id, shiftId))
      .returning();

    await AuditService.record(db, {
      actorUserId: authContext.userId,
      actorRole: authContext.role,
      clientCompanyId: shift.clientCompanyId,
      entityType: "SHIFT",
      entityId: shiftId,
      action: "SHIFT_STATUS_CHANGED",
      status: "SUCCESS",
      beforeState: { status: shift.status },
      afterState: { status },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      requestId: meta.requestId,
    });

    return ShiftService.toShiftRecord(
      updated!,
      shift.clientCompany?.companyName,
      shift.site?.siteName,
    );
  }
}
