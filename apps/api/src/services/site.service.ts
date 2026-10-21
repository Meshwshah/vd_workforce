import {
  D1Client,
  sites,
  clientCompanies,
  deployments,
} from "@vd/database";
import { eq, and, or, like, desc, sql } from "drizzle-orm";
import {
  AuthContext,
  SiteRecord,
  SiteListResult,
  SiteCreateSchema,
  SiteUpdateSchema,
  SiteStatusUpdateSchema,
  SiteQuerySchema,
  SystemRole,
  SiteStatus,
  PunchPolicy,
} from "@vd/shared";
import {
  NotFoundError,
  ForbiddenError,
  ValidationError,
  ConflictError,
} from "../types";
import { AuditService } from "./audit.service";

export class SiteService {
  /**
   * Helper to format a raw database row into a typed SiteRecord.
   */
  public static toSiteRecord(
    row: typeof sites.$inferSelect,
    clientCompanyName?: string,
  ): SiteRecord {
    return {
      id: row.id,
      clientCompanyId: row.clientCompanyId,
      clientCompanyName,
      siteName: row.siteName,
      siteCode: row.siteCode,
      description: row.description,
      address: row.address,
      latitude: row.latitude,
      longitude: row.longitude,
      geofenceRadiusMeters: row.geofenceRadiusMeters ?? 100,
      punchPolicy: row.punchPolicy as PunchPolicy,
      status: row.status as SiteStatus,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }

  /**
   * Creates a new client worksite.
   * Confined to OPS role with CLIENTS_MANAGE or DEPLOYMENTS_MANAGE permission.
   */
  public static async createSite(
    db: D1Client,
    rawBody: unknown,
    authContext: AuthContext,
    meta: {
      requestId: string;
      ipAddress?: string;
      userAgent?: string;
    },
  ): Promise<SiteRecord> {
    if (authContext.role !== SystemRole.OPS) {
      throw new ForbiddenError(
        "Only operations staff can create client worksites",
      );
    }

    const parseResult = SiteCreateSchema.safeParse(rawBody);
    if (!parseResult.success) {
      throw new ValidationError(
        "Invalid worksite parameters: " +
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

    // Check duplicate site name for the same client company
    const existingName = await db.query.sites.findFirst({
      where: and(
        eq(sites.clientCompanyId, data.clientCompanyId),
        eq(sites.siteName, data.siteName),
      ),
    });

    if (existingName) {
      throw new ConflictError(
        `A worksite with the name '${data.siteName}' already exists for this client company`,
      );
    }

    // If siteCode is supplied, verify uniqueness for this client
    if (data.siteCode) {
      const existingCode = await db.query.sites.findFirst({
        where: and(
          eq(sites.clientCompanyId, data.clientCompanyId),
          eq(sites.siteCode, data.siteCode),
        ),
      });

      if (existingCode) {
        throw new ConflictError(
          `A worksite with the code '${data.siteCode}' already exists for this client company`,
        );
      }
    }

    const siteId = data.id || crypto.randomUUID();
    const nowIso = new Date().toISOString();

    const [inserted] = await db
      .insert(sites)
      .values({
        id: siteId,
        clientCompanyId: data.clientCompanyId,
        siteName: data.siteName,
        siteCode: data.siteCode || null,
        description: data.description || null,
        address: data.address || null,
        latitude: data.latitude ?? null,
        longitude: data.longitude ?? null,
        geofenceRadiusMeters: data.geofenceRadiusMeters,
        punchPolicy: data.punchPolicy,
        status: data.status,
        createdAt: nowIso,
        updatedAt: nowIso,
      })
      .returning();

    await AuditService.record(db, {
      actorUserId: authContext.userId,
      actorRole: authContext.role,
      clientCompanyId: data.clientCompanyId,
      entityType: "SITE",
      entityId: siteId,
      action: "SITE_CREATED",
      status: "SUCCESS",
      afterState: {
        siteId,
        clientCompanyId: data.clientCompanyId,
        siteName: data.siteName,
        siteCode: data.siteCode,
        latitude: data.latitude,
        longitude: data.longitude,
        geofenceRadiusMeters: data.geofenceRadiusMeters,
        punchPolicy: data.punchPolicy,
        status: data.status,
      },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      requestId: meta.requestId,
    });

    return SiteService.toSiteRecord(inserted!, client.companyName);
  }

  /**
   * Retrieves a single worksite by ID with strict tenant boundary enforcement.
   */
  public static async getSiteById(
    db: D1Client,
    siteId: string,
    authContext: AuthContext,
  ): Promise<SiteRecord> {
    const site = await db.query.sites.findFirst({
      where: eq(sites.id, siteId),
      with: {
        clientCompany: true,
      },
    });

    if (!site) {
      throw new NotFoundError(`Worksite with ID '${siteId}' was not found`);
    }

    // Tenant Isolation Guard: CLIENT role can strictly only access its own worksites
    if (authContext.role === SystemRole.CLIENT) {
      if (
        !authContext.clientCompanyId ||
        authContext.clientCompanyId.toLowerCase() !== site.clientCompanyId.toLowerCase()
      ) {
        throw new ForbiddenError(
          "Tenant boundary violation: Cannot access worksites belonging to another client company",
        );
      }
    } else if (authContext.role !== SystemRole.OPS) {
      throw new ForbiddenError(
        `Access denied: Role '${authContext.role}' is not authorized to access worksites`,
      );
    }

    return SiteService.toSiteRecord(site, site.clientCompany?.companyName);
  }

  /**
   * Lists worksites with pagination, search, and client isolation.
   */
  public static async listSites(
    db: D1Client,
    rawQuery: unknown,
    authContext: AuthContext,
  ): Promise<SiteListResult> {
    const parseResult = SiteQuerySchema.safeParse(rawQuery);
    if (!parseResult.success) {
      throw new ValidationError(
        "Invalid query parameters: " +
          parseResult.error.errors.map((e) => `${e.path.join(".")}: ${e.message}`).join(", "),
        parseResult.error.flatten(),
      );
    }

    const { page, limit, clientCompanyId: requestedClientId, status, search } =
      parseResult.data;

    let targetClientId: string | undefined = requestedClientId;

    // Enforce Tenant Boundary for CLIENT role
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
          "Tenant boundary violation: Cannot list worksites for another client company",
        );
      }
      targetClientId = authContext.clientCompanyId;
    } else if (authContext.role !== SystemRole.OPS) {
      throw new ForbiddenError(
        `Access denied: Role '${authContext.role}' is not authorized to list worksites`,
      );
    }

    // Build filter expressions
    const conditions = [];

    if (targetClientId) {
      conditions.push(eq(sites.clientCompanyId, targetClientId));
    }

    if (status) {
      conditions.push(eq(sites.status, status));
    }

    if (search && search.trim().length > 0) {
      const term = `%${search.trim()}%`;
      conditions.push(
        or(
          like(sites.siteName, term),
          like(sites.siteCode, term),
          like(sites.address, term),
        ),
      );
    }

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

    // Total count
    const totalResult = await db
      .select({ count: sql<number>`count(*)` })
      .from(sites)
      .where(whereClause);
    const total = Number(totalResult[0]?.count ?? 0);

    const offset = (page - 1) * limit;

    const rows = await db.query.sites.findMany({
      where: whereClause,
      with: {
        clientCompany: true,
      },
      orderBy: [desc(sites.createdAt)],
      limit,
      offset,
    });

    const siteRecords = rows.map((r) =>
      SiteService.toSiteRecord(r, r.clientCompany?.companyName),
    );

    const totalPages = Math.ceil(total / limit) || 1;

    return {
      sites: siteRecords,
      total,
      page,
      limit,
      totalPages,
    };
  }

  /**
   * Updates an existing worksite's details and geofence parameters.
   * Cannot change the owning clientCompanyId.
   */
  public static async updateSite(
    db: D1Client,
    siteId: string,
    rawBody: unknown,
    authContext: AuthContext,
    meta: {
      requestId: string;
      ipAddress?: string;
      userAgent?: string;
    },
  ): Promise<SiteRecord> {
    if (authContext.role !== SystemRole.OPS) {
      throw new ForbiddenError(
        "Only operations staff can modify client worksites",
      );
    }

    const site = await db.query.sites.findFirst({
      where: eq(sites.id, siteId),
      with: {
        clientCompany: true,
      },
    });

    if (!site) {
      throw new NotFoundError(`Worksite with ID '${siteId}' was not found`);
    }

    const parseResult = SiteUpdateSchema.safeParse(rawBody);
    if (!parseResult.success) {
      throw new ValidationError(
        "Invalid update parameters: " +
          parseResult.error.errors.map((e) => `${e.path.join(".")}: ${e.message}`).join(", "),
        parseResult.error.flatten(),
      );
    }

    const data = parseResult.data;

    // Check duplicate name within same client if name changed
    if (data.siteName && data.siteName !== site.siteName) {
      const existing = await db.query.sites.findFirst({
        where: and(
          eq(sites.clientCompanyId, site.clientCompanyId),
          eq(sites.siteName, data.siteName),
        ),
      });
      if (existing && existing.id !== siteId) {
        throw new ConflictError(
          `A worksite with the name '${data.siteName}' already exists for this client company`,
        );
      }
    }

    // Check duplicate code within same client if code changed
    if (data.siteCode && data.siteCode !== site.siteCode) {
      const existing = await db.query.sites.findFirst({
        where: and(
          eq(sites.clientCompanyId, site.clientCompanyId),
          eq(sites.siteCode, data.siteCode),
        ),
      });
      if (existing && existing.id !== siteId) {
        throw new ConflictError(
          `A worksite with the code '${data.siteCode}' already exists for this client company`,
        );
      }
    }

    const updatePayload: Partial<typeof sites.$inferInsert> = {
      updatedAt: new Date().toISOString(),
    };

    if (data.siteName !== undefined) updatePayload.siteName = data.siteName;
    if (data.siteCode !== undefined) updatePayload.siteCode = data.siteCode;
    if (data.description !== undefined) updatePayload.description = data.description;
    if (data.address !== undefined) updatePayload.address = data.address;
    if (data.latitude !== undefined) updatePayload.latitude = data.latitude;
    if (data.longitude !== undefined) updatePayload.longitude = data.longitude;
    if (data.geofenceRadiusMeters !== undefined)
      updatePayload.geofenceRadiusMeters = data.geofenceRadiusMeters;
    if (data.punchPolicy !== undefined) updatePayload.punchPolicy = data.punchPolicy;
    if (data.status !== undefined) updatePayload.status = data.status;

    const [updated] = await db
      .update(sites)
      .set(updatePayload)
      .where(eq(sites.id, siteId))
      .returning();

    await AuditService.record(db, {
      actorUserId: authContext.userId,
      actorRole: authContext.role,
      clientCompanyId: site.clientCompanyId,
      entityType: "SITE",
      entityId: siteId,
      action: "SITE_UPDATED",
      status: "SUCCESS",
      beforeState: {
        siteName: site.siteName,
        siteCode: site.siteCode,
        latitude: site.latitude,
        longitude: site.longitude,
        geofenceRadiusMeters: site.geofenceRadiusMeters,
        punchPolicy: site.punchPolicy,
        status: site.status,
      },
      afterState: updatePayload,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      requestId: meta.requestId,
    });

    return SiteService.toSiteRecord(updated!, site.clientCompany?.companyName);
  }

  /**
   * Updates operational status of a worksite ('ACTIVE' <-> 'INACTIVE').
   */
  public static async updateSiteStatus(
    db: D1Client,
    siteId: string,
    rawBody: unknown,
    authContext: AuthContext,
    meta: {
      requestId: string;
      ipAddress?: string;
      userAgent?: string;
    },
  ): Promise<SiteRecord> {
    if (authContext.role !== SystemRole.OPS) {
      throw new ForbiddenError(
        "Only operations staff can modify worksite operational status",
      );
    }

    const site = await db.query.sites.findFirst({
      where: eq(sites.id, siteId),
      with: {
        clientCompany: true,
      },
    });

    if (!site) {
      throw new NotFoundError(`Worksite with ID '${siteId}' was not found`);
    }

    const parseResult = SiteStatusUpdateSchema.safeParse(rawBody);
    if (!parseResult.success) {
      throw new ValidationError(
        "Invalid status: must be ACTIVE or INACTIVE",
        parseResult.error.flatten(),
      );
    }

    const { status } = parseResult.data;

    // If deactivating, verify there are no active deployments on this worksite
    if (status === "INACTIVE" && site.status === "ACTIVE") {
      const activeDeployment = await db.query.deployments.findFirst({
        where: and(
          eq(deployments.siteId, siteId),
          eq(deployments.status, "ACTIVE"),
        ),
      });

      if (activeDeployment) {
        throw new ConflictError(
          "Cannot deactivate worksite while active worker deployments exist on this site. Reassign or end deployments first.",
        );
      }
    }

    const [updated] = await db
      .update(sites)
      .set({
        status,
        updatedAt: new Date().toISOString(),
      })
      .where(eq(sites.id, siteId))
      .returning();

    await AuditService.record(db, {
      actorUserId: authContext.userId,
      actorRole: authContext.role,
      clientCompanyId: site.clientCompanyId,
      entityType: "SITE",
      entityId: siteId,
      action: "SITE_STATUS_CHANGED",
      status: "SUCCESS",
      beforeState: { status: site.status },
      afterState: { status },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      requestId: meta.requestId,
    });

    return SiteService.toSiteRecord(updated!, site.clientCompany?.companyName);
  }
}
