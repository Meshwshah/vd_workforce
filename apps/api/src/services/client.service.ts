import { eq, and, or, like, desc, sql, ne } from "drizzle-orm";
import {
  D1Client,
  clientCompanies,
  users,
  roles,
  userSessions,
  passwordResetTokens,
  sites,
  deployments,
  attendanceRecords,
  overtimeRequests,
} from "@vd/database";
import {
  AuthContext,
  ClientCompanyRecord,
  ClientListResult,
  ClientCompanyCreateSchema,
  ClientCompanyUpdateSchema,
  ClientListQuerySchema,
  ClientUserCreateSchema,
  ClientUserStatusUpdateSchema,
  PasswordResetCompleteSchema,
  ClientPortalUserRecord,
  ClientDashboardResponse,
  ClientDashboardMetrics,
  PasswordResetInitiationResponse,
  SystemRole,
} from "@vd/shared";
import {
  NotFoundError,
  ConflictError,
  ForbiddenError,
  UnauthorizedError,
  Env,
} from "../types";
import { hashPassword, generateSessionToken, hashToken } from "../utils/crypto";
import { AuditService } from "./audit.service";
import {
  MockResetDeliveryProvider,
  ProductionEmailProvider,
} from "./reset-provider.service";

export interface RequestMetadata {
  requestId: string;
  ipAddress?: string;
  userAgent?: string;
}

export class ClientService {
  /**
   * List client companies with search, status filtering, and pagination.
   * Confined to OPS administration.
   */
  static async listClients(
    db: D1Client,
    rawQuery: unknown,
    _authContext: AuthContext,
  ): Promise<ClientListResult> {
    const query = ClientListQuerySchema.parse(rawQuery);
    const { search, status, contractStatus, page, limit } = query;
    const offset = (page - 1) * limit;

    const conditions = [];

    if (status) {
      conditions.push(eq(clientCompanies.status, status));
    }

    if (contractStatus) {
      conditions.push(eq(clientCompanies.contractStatus, contractStatus));
    }

    if (search && search.trim().length > 0) {
      const term = `%${search.trim()}%`;
      conditions.push(
        or(
          like(clientCompanies.companyName, term),
          like(clientCompanies.tradeName, term),
          like(clientCompanies.primaryContactName, term),
          like(clientCompanies.primaryContactEmail, term),
          like(clientCompanies.primaryContactPhone, term),
          like(clientCompanies.gstin, term),
          like(clientCompanies.pan, term),
          like(clientCompanies.contractReference, term),
        ),
      );
    }

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

    // Get total count
    const countResult = await db
      .select({ count: sql<number>`count(*)` })
      .from(clientCompanies)
      .where(whereClause);
    const total = Number(countResult[0]?.count ?? 0);

    // Fetch page records
    const records = await db
      .select()
      .from(clientCompanies)
      .where(whereClause)
      .orderBy(desc(clientCompanies.createdAt))
      .limit(limit)
      .offset(offset);

    const clients: ClientCompanyRecord[] = records.map((c) => ({
      id: c.id,
      companyName: c.companyName,
      tradeName: c.tradeName,
      pan: c.pan,
      gstin: c.gstin,
      primaryContactName: c.primaryContactName,
      primaryContactEmail: c.primaryContactEmail,
      primaryContactPhone: c.primaryContactPhone,
      billingAddress: c.billingAddress,
      status: c.status as any,
      contractStartDate: c.contractStartDate,
      contractEndDate: c.contractEndDate,
      contractReference: c.contractReference,
      contractStatus: c.contractStatus as any,
      contractTerms: c.contractTerms,
      billingRatePaise: c.billingRatePaise,
      billingUnit: c.billingUnit as any,
      paymentTermsDays: c.paymentTermsDays,
      createdAt: c.createdAt,
      updatedAt: c.updatedAt,
    }));

    const totalPages = Math.ceil(total / limit) || 1;

    return {
      clients,
      total,
      page,
      limit,
      totalPages,
    };
  }

  /**
   * Get single client company by ID with strict tenant boundary enforcement.
   */
  static async getClientById(
    db: D1Client,
    id: string,
    authContext: AuthContext,
  ): Promise<ClientCompanyRecord> {
    // Tenant Isolation Guard: CLIENT role can strictly only access its own company
    if (authContext.role === SystemRole.CLIENT) {
      if (!authContext.clientCompanyId || authContext.clientCompanyId.toLowerCase() !== id.toLowerCase()) {
        throw new ForbiddenError(
          "Tenant boundary violation: Cannot access another client company's resources",
        );
      }
    } else if (authContext.role !== SystemRole.OPS) {
      // Non-OPS and Non-CLIENT roles are completely blocked
      throw new ForbiddenError(
        `Access denied: Role '${authContext.role}' is not authorized to access client management`,
      );
    }

    const rows = await db
      .select()
      .from(clientCompanies)
      .where(eq(clientCompanies.id, id))
      .limit(1);

    const client = rows[0];
    if (!client) {
      throw new NotFoundError(`Client company with ID '${id}' not found`);
    }

    return {
      id: client.id,
      companyName: client.companyName,
      tradeName: client.tradeName,
      pan: client.pan,
      gstin: client.gstin,
      primaryContactName: client.primaryContactName,
      primaryContactEmail: client.primaryContactEmail,
      primaryContactPhone: client.primaryContactPhone,
      billingAddress: client.billingAddress,
      status: client.status as any,
      contractStartDate: client.contractStartDate,
      contractEndDate: client.contractEndDate,
      contractReference: client.contractReference,
      contractStatus: client.contractStatus as any,
      contractTerms: client.contractTerms,
      billingRatePaise: client.billingRatePaise,
      billingUnit: client.billingUnit as any,
      paymentTermsDays: client.paymentTermsDays,
      createdAt: client.createdAt,
      updatedAt: client.updatedAt,
    };
  }

  /**
   * Create a new client company with contract terms and integer paise billing rate.
   * Confined to OPS administrators.
   */
  static async createClient(
    db: D1Client,
    rawInput: unknown,
    authContext: AuthContext,
    meta: RequestMetadata,
  ): Promise<ClientCompanyRecord> {
    const input = ClientCompanyCreateSchema.parse(rawInput);
    const nowIso = new Date().toISOString();
    const clientId = input.id || crypto.randomUUID();

    // 1. Duplicate Company Protection
    // A. Check unique PAN if supplied
    if (input.pan) {
      const existingPan = await db
        .select({ id: clientCompanies.id })
        .from(clientCompanies)
        .where(eq(clientCompanies.pan, input.pan))
        .limit(1);
      if (existingPan.length > 0) {
        throw new ConflictError(
          `A client company with PAN '${input.pan}' already exists in the system`,
        );
      }
    }

    // B. Check unique GSTIN if supplied
    if (input.gstin) {
      const existingGstin = await db
        .select({ id: clientCompanies.id })
        .from(clientCompanies)
        .where(eq(clientCompanies.gstin, input.gstin))
        .limit(1);
      if (existingGstin.length > 0) {
        throw new ConflictError(
          `A client company with GSTIN '${input.gstin}' already exists in the system`,
        );
      }
    }

    // C. Normalized company identity check: same trimmed lowercase name with matching email/phone
    const existingNameMatches = await db
      .select({
        id: clientCompanies.id,
        companyName: clientCompanies.companyName,
        phone: clientCompanies.primaryContactPhone,
        email: clientCompanies.primaryContactEmail,
      })
      .from(clientCompanies)
      .where(like(clientCompanies.companyName, input.companyName.trim()))
      .limit(5);

    for (const match of existingNameMatches) {
      const sameName = match.companyName.trim().toLowerCase() === input.companyName.trim().toLowerCase();
      const samePhone = input.primaryContactPhone && match.phone && match.phone === input.primaryContactPhone;
      const sameEmail = input.primaryContactEmail && match.email && match.email.toLowerCase() === input.primaryContactEmail.toLowerCase();

      if (sameName && (samePhone || sameEmail)) {
        throw new ConflictError(
          `A client company '${input.companyName}' with identical contact coordinates already exists`,
        );
      }
    }

    // 2. Insert Record
    const insertPayload = {
      id: clientId,
      companyName: input.companyName.trim(),
      tradeName: input.tradeName ? input.tradeName.trim() : null,
      pan: input.pan ? input.pan.trim().toUpperCase() : null,
      gstin: input.gstin ? input.gstin.trim().toUpperCase() : null,
      primaryContactName: input.primaryContactName ? input.primaryContactName.trim() : null,
      primaryContactEmail: input.primaryContactEmail ? input.primaryContactEmail.trim().toLowerCase() : null,
      primaryContactPhone: input.primaryContactPhone ? input.primaryContactPhone.trim() : null,
      billingAddress: input.billingAddress ? input.billingAddress.trim() : null,
      status: input.status,
      contractStartDate: input.contractStartDate || null,
      contractEndDate: input.contractEndDate || null,
      contractReference: input.contractReference ? input.contractReference.trim() : null,
      contractStatus: input.contractStatus,
      contractTerms: input.contractTerms ? input.contractTerms.trim() : null,
      billingRatePaise: input.billingRatePaise ?? 0,
      billingUnit: input.billingUnit,
      paymentTermsDays: input.paymentTermsDays ?? 30,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    await db.insert(clientCompanies).values(insertPayload);

    // 3. Audit Logging
    await AuditService.record(db, {
      actorUserId: authContext.userId,
      actorRole: authContext.role,
      clientCompanyId: clientId,
      entityType: "CLIENT",
      entityId: clientId,
      action: "CLIENT_CREATED",
      requestId: meta.requestId,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      status: "SUCCESS",
      afterState: {
        companyName: insertPayload.companyName,
        contractReference: insertPayload.contractReference,
        contractStatus: insertPayload.contractStatus,
        billingRatePaise: insertPayload.billingRatePaise,
        billingUnit: insertPayload.billingUnit,
        status: insertPayload.status,
      },
    });

    return insertPayload as ClientCompanyRecord;
  }

  /**
   * Update an existing client company with contract terms, status, and billing rates.
   * Confined to OPS administrators.
   */
  static async updateClient(
    db: D1Client,
    id: string,
    rawInput: unknown,
    authContext: AuthContext,
    meta: RequestMetadata,
  ): Promise<ClientCompanyRecord> {
    const input = ClientCompanyUpdateSchema.parse(rawInput);
    const nowIso = new Date().toISOString();

    // Fetch existing client
    const existingRows = await db
      .select()
      .from(clientCompanies)
      .where(eq(clientCompanies.id, id))
      .limit(1);

    const existing = existingRows[0];
    if (!existing) {
      throw new NotFoundError(`Client company with ID '${id}' not found`);
    }

    // Check PAN uniqueness if changed
    if (input.pan && input.pan.toUpperCase() !== existing.pan) {
      const duplicatePan = await db
        .select({ id: clientCompanies.id })
        .from(clientCompanies)
        .where(and(eq(clientCompanies.pan, input.pan.toUpperCase()), ne(clientCompanies.id, id)))
        .limit(1);
      if (duplicatePan.length > 0) {
        throw new ConflictError(
          `Another client company with PAN '${input.pan}' already exists in the system`,
        );
      }
    }

    // Check GSTIN uniqueness if changed
    if (input.gstin && input.gstin.toUpperCase() !== existing.gstin) {
      const duplicateGstin = await db
        .select({ id: clientCompanies.id })
        .from(clientCompanies)
        .where(and(eq(clientCompanies.gstin, input.gstin.toUpperCase()), ne(clientCompanies.id, id)))
        .limit(1);
      if (duplicateGstin.length > 0) {
        throw new ConflictError(
          `Another client company with GSTIN '${input.gstin}' already exists in the system`,
        );
      }
    }

    // Prepare updated fields
    const updatedValues: Record<string, any> = {
      updatedAt: nowIso,
    };

    if (input.companyName !== undefined) updatedValues.companyName = input.companyName.trim();
    if (input.tradeName !== undefined) updatedValues.tradeName = input.tradeName ? input.tradeName.trim() : null;
    if (input.pan !== undefined) updatedValues.pan = input.pan ? input.pan.trim().toUpperCase() : null;
    if (input.gstin !== undefined) updatedValues.gstin = input.gstin ? input.gstin.trim().toUpperCase() : null;
    if (input.primaryContactName !== undefined) updatedValues.primaryContactName = input.primaryContactName ? input.primaryContactName.trim() : null;
    if (input.primaryContactEmail !== undefined) updatedValues.primaryContactEmail = input.primaryContactEmail ? input.primaryContactEmail.trim().toLowerCase() : null;
    if (input.primaryContactPhone !== undefined) updatedValues.primaryContactPhone = input.primaryContactPhone ? input.primaryContactPhone.trim() : null;
    if (input.billingAddress !== undefined) updatedValues.billingAddress = input.billingAddress ? input.billingAddress.trim() : null;
    if (input.status !== undefined) updatedValues.status = input.status;
    if (input.contractStartDate !== undefined) updatedValues.contractStartDate = input.contractStartDate || null;
    if (input.contractEndDate !== undefined) updatedValues.contractEndDate = input.contractEndDate || null;
    if (input.contractReference !== undefined) updatedValues.contractReference = input.contractReference ? input.contractReference.trim() : null;
    if (input.contractStatus !== undefined) updatedValues.contractStatus = input.contractStatus;
    if (input.contractTerms !== undefined) updatedValues.contractTerms = input.contractTerms ? input.contractTerms.trim() : null;
    if (input.billingRatePaise !== undefined) updatedValues.billingRatePaise = input.billingRatePaise;
    if (input.billingUnit !== undefined) updatedValues.billingUnit = input.billingUnit;
    if (input.paymentTermsDays !== undefined) updatedValues.paymentTermsDays = input.paymentTermsDays;

    await db
      .update(clientCompanies)
      .set(updatedValues)
      .where(eq(clientCompanies.id, id));

    // Audit Logging: Detect specific events
    const auditEvents = [];

    if (input.status !== undefined && input.status !== existing.status) {
      auditEvents.push({
        action: "CLIENT_STATUS_CHANGED",
        before: { status: existing.status, oldStatus: existing.status },
        after: { status: input.status, newStatus: input.status },
      });
    }

    if (
      (input.contractStartDate !== undefined && input.contractStartDate !== existing.contractStartDate) ||
      (input.contractEndDate !== undefined && input.contractEndDate !== existing.contractEndDate) ||
      (input.contractReference !== undefined && input.contractReference !== existing.contractReference) ||
      (input.contractStatus !== undefined && input.contractStatus !== existing.contractStatus) ||
      (input.contractTerms !== undefined && input.contractTerms !== existing.contractTerms)
    ) {
      auditEvents.push({
        action: "CLIENT_CONTRACT_UPDATED",
        before: {
          contractReference: existing.contractReference,
          contractStatus: existing.contractStatus,
          contractStartDate: existing.contractStartDate,
          contractEndDate: existing.contractEndDate,
        },
        after: {
          contractReference: updatedValues.contractReference ?? existing.contractReference,
          newReference: updatedValues.contractReference ?? existing.contractReference,
          contractStatus: updatedValues.contractStatus ?? existing.contractStatus,
          contractStartDate: updatedValues.contractStartDate ?? existing.contractStartDate,
          contractEndDate: updatedValues.contractEndDate ?? existing.contractEndDate,
        },
      });
    }

    if (
      (input.billingRatePaise !== undefined && input.billingRatePaise !== existing.billingRatePaise) ||
      (input.billingUnit !== undefined && input.billingUnit !== existing.billingUnit) ||
      (input.paymentTermsDays !== undefined && input.paymentTermsDays !== existing.paymentTermsDays)
    ) {
      auditEvents.push({
        action: "CLIENT_BILLING_RATE_UPDATED",
        before: {
          billingRatePaise: existing.billingRatePaise,
          oldRatePaise: existing.billingRatePaise,
          billingUnit: existing.billingUnit,
          paymentTermsDays: existing.paymentTermsDays,
        },
        after: {
          billingRatePaise: updatedValues.billingRatePaise ?? existing.billingRatePaise,
          newRatePaise: updatedValues.billingRatePaise ?? existing.billingRatePaise,
          billingUnit: updatedValues.billingUnit ?? existing.billingUnit,
          paymentTermsDays: updatedValues.paymentTermsDays ?? existing.paymentTermsDays,
        },
      });
    }

    // If no granular event was captured, log general CLIENT_UPDATED
    if (auditEvents.length === 0) {
      auditEvents.push({
        action: "CLIENT_UPDATED",
        before: { companyName: existing.companyName },
        after: { companyName: updatedValues.companyName ?? existing.companyName },
      });
    }

    for (const ev of auditEvents) {
      await AuditService.record(db, {
        actorUserId: authContext.userId,
        actorRole: authContext.role,
        clientCompanyId: id,
        entityType: "CLIENT",
        entityId: id,
        action: ev.action,
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        status: "SUCCESS",
        beforeState: ev.before,
        afterState: ev.after,
      });
    }

    return {
      id: existing.id,
      companyName: updatedValues.companyName ?? existing.companyName,
      tradeName: updatedValues.tradeName !== undefined ? updatedValues.tradeName : existing.tradeName,
      pan: updatedValues.pan !== undefined ? updatedValues.pan : existing.pan,
      gstin: updatedValues.gstin !== undefined ? updatedValues.gstin : existing.gstin,
      primaryContactName: updatedValues.primaryContactName !== undefined ? updatedValues.primaryContactName : existing.primaryContactName,
      primaryContactEmail: updatedValues.primaryContactEmail !== undefined ? updatedValues.primaryContactEmail : existing.primaryContactEmail,
      primaryContactPhone: updatedValues.primaryContactPhone !== undefined ? updatedValues.primaryContactPhone : existing.primaryContactPhone,
      billingAddress: updatedValues.billingAddress !== undefined ? updatedValues.billingAddress : existing.billingAddress,
      status: (updatedValues.status ?? existing.status) as any,
      contractStartDate: updatedValues.contractStartDate !== undefined ? updatedValues.contractStartDate : existing.contractStartDate,
      contractEndDate: updatedValues.contractEndDate !== undefined ? updatedValues.contractEndDate : existing.contractEndDate,
      contractReference: updatedValues.contractReference !== undefined ? updatedValues.contractReference : existing.contractReference,
      contractStatus: (updatedValues.contractStatus ?? existing.contractStatus) as any,
      contractTerms: updatedValues.contractTerms !== undefined ? updatedValues.contractTerms : existing.contractTerms,
      billingRatePaise: updatedValues.billingRatePaise ?? existing.billingRatePaise,
      billingUnit: (updatedValues.billingUnit ?? existing.billingUnit) as any,
      paymentTermsDays: updatedValues.paymentTermsDays ?? existing.paymentTermsDays,
      createdAt: existing.createdAt,
      updatedAt: nowIso,
    };
  }

  /**
   * Day 10: Provision a portal login user for a specified client company.
   * Confined strictly to OPS managers with CLIENTS_MANAGE permission.
   */
  static async createClientUser(
    db: D1Client,
    clientId: string,
    rawBody: unknown,
    authContext: AuthContext,
    meta: RequestMetadata,
  ): Promise<ClientPortalUserRecord> {
    if (authContext.role !== SystemRole.OPS) {
      throw new ForbiddenError(
        "Access denied: Only OPS managers can provision client portal accounts",
      );
    }

    // 1. Verify client company exists
    const [client] = await db
      .select({ id: clientCompanies.id, companyName: clientCompanies.companyName })
      .from(clientCompanies)
      .where(eq(clientCompanies.id, clientId))
      .limit(1);

    if (!client) {
      throw new NotFoundError(`Client company with ID '${clientId}' not found`);
    }

    // 2. Validate input schema
    const validated = ClientUserCreateSchema.parse(rawBody);

    // 3. Check duplicate email in users
    const [existingUser] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, validated.email))
      .limit(1);

    if (existingUser) {
      throw new ConflictError(`A user with email '${validated.email}' already exists`);
    }

    // 4. Fetch or ensure CLIENT role ID
    let [clientRole] = await db
      .select({ id: roles.id })
      .from(roles)
      .where(eq(roles.name, "CLIENT"))
      .limit(1);

    if (!clientRole) {
      const newRoleId = crypto.randomUUID();
      await db.insert(roles).values({
        id: newRoleId,
        name: "CLIENT",
        description: "Corporate Client User",
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });
      clientRole = { id: newRoleId };
    }

    // 5. Generate secure password if not provided
    const plainPassword =
      validated.temporaryPassword ||
      crypto.randomUUID().replace(/-/g, "").substring(0, 16) + "Aa1!";
    const passwordHash = await hashPassword(plainPassword);

    const userId = crypto.randomUUID();
    const nowIso = new Date().toISOString();

    await db.insert(users).values({
      id: userId,
      roleId: clientRole.id,
      clientCompanyId: clientId,
      email: validated.email,
      phone: validated.phone || null,
      passwordHash,
      status: "ACTIVE",
      createdAt: nowIso,
      updatedAt: nowIso,
    });

    // 6. Audit log (password and secrets strictly excluded)
    await AuditService.record(db, {
      actorUserId: authContext.userId,
      actorRole: authContext.role,
      clientCompanyId: clientId,
      entityType: "CLIENT_USER",
      entityId: userId,
      action: "CREATE",
      requestId: meta.requestId,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      status: "SUCCESS",
      afterState: {
        id: userId,
        email: validated.email,
        phone: validated.phone || null,
        status: "ACTIVE",
        clientCompanyId: clientId,
        role: "CLIENT",
      },
    });

    return {
      id: userId,
      email: validated.email,
      phone: validated.phone || null,
      status: "ACTIVE",
      roleName: "CLIENT",
      clientCompanyId: clientId,
      lastLoginAt: null,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
  }

  /**
   * Day 10: List portal users for a specific client company.
   * Scoped to OPS administration or the client company's own authenticated users.
   */
  static async listClientUsers(
    db: D1Client,
    clientId: string,
    authContext: AuthContext,
  ): Promise<ClientPortalUserRecord[]> {
    if (authContext.role === SystemRole.CLIENT) {
      if (
        !authContext.clientCompanyId ||
        authContext.clientCompanyId.toLowerCase() !== clientId.toLowerCase()
      ) {
        throw new ForbiddenError(
          "Tenant boundary violation: Cannot access another client company's portal users",
        );
      }
    } else if (authContext.role !== SystemRole.OPS) {
      throw new ForbiddenError(
        `Access denied: Role '${authContext.role}' cannot list client portal users`,
      );
    }

    const [client] = await db
      .select({ id: clientCompanies.id })
      .from(clientCompanies)
      .where(eq(clientCompanies.id, clientId))
      .limit(1);

    if (!client) {
      throw new NotFoundError(`Client company with ID '${clientId}' not found`);
    }

    const rows = await db
      .select({
        id: users.id,
        email: users.email,
        phone: users.phone,
        status: users.status,
        roleName: roles.name,
        clientCompanyId: users.clientCompanyId,
        lastLoginAt: users.lastLoginAt,
        createdAt: users.createdAt,
        updatedAt: users.updatedAt,
      })
      .from(users)
      .leftJoin(roles, eq(users.roleId, roles.id))
      .where(eq(users.clientCompanyId, clientId))
      .orderBy(desc(users.createdAt));

    return rows.map((r) => ({
      id: r.id,
      email: r.email || "",
      phone: r.phone,
      status: r.status as any,
      roleName: r.roleName || "CLIENT",
      clientCompanyId: r.clientCompanyId || clientId,
      lastLoginAt: r.lastLoginAt,
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
    }));
  }

  /**
   * Day 10: Update a client portal user's status (ACTIVE, INACTIVE, SUSPENDED).
   * Confined strictly to OPS managers. Revokes active sessions on deactivation.
   */
  static async updateClientUserStatus(
    db: D1Client,
    clientId: string,
    userId: string,
    rawBody: unknown,
    authContext: AuthContext,
    meta: RequestMetadata,
  ): Promise<ClientPortalUserRecord> {
    if (authContext.role !== SystemRole.OPS) {
      throw new ForbiddenError(
        "Access denied: Only OPS managers can update client user status",
      );
    }

    const validated = ClientUserStatusUpdateSchema.parse(rawBody);

    const [existing] = await db
      .select({
        id: users.id,
        email: users.email,
        phone: users.phone,
        status: users.status,
        roleName: roles.name,
        clientCompanyId: users.clientCompanyId,
        lastLoginAt: users.lastLoginAt,
        createdAt: users.createdAt,
        updatedAt: users.updatedAt,
      })
      .from(users)
      .leftJoin(roles, eq(users.roleId, roles.id))
      .where(and(eq(users.id, userId), eq(users.clientCompanyId, clientId)))
      .limit(1);

    if (!existing) {
      throw new NotFoundError(
        `Client portal user with ID '${userId}' not found for client '${clientId}'`,
      );
    }

    const nowIso = new Date().toISOString();

    await db
      .update(users)
      .set({
        status: validated.status,
        updatedAt: nowIso,
      })
      .where(eq(users.id, userId));

    // If disabling/suspending user, immediately revoke all active sessions
    if (validated.status !== "ACTIVE") {
      await db
        .update(userSessions)
        .set({ revokedAt: nowIso })
        .where(eq(userSessions.userId, userId));
    }

    // Audit log
    await AuditService.record(db, {
      actorUserId: authContext.userId,
      actorRole: authContext.role,
      clientCompanyId: clientId,
      entityType: "CLIENT_USER",
      entityId: userId,
      action: "STATUS_CHANGE",
      requestId: meta.requestId,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      status: "SUCCESS",
      beforeState: { status: existing.status },
      afterState: { status: validated.status },
    });

    return {
      id: existing.id,
      email: existing.email || "",
      phone: existing.phone,
      status: validated.status as any,
      roleName: existing.roleName || "CLIENT",
      clientCompanyId: existing.clientCompanyId || clientId,
      lastLoginAt: existing.lastLoginAt,
      createdAt: existing.createdAt,
      updatedAt: nowIso,
    };
  }

  /**
   * Day 10: Initiate a single-use cryptographically secure password reset.
   * Confined strictly to OPS managers. Revokes active sessions immediately.
   */
  static async initiatePasswordReset(
    db: D1Client,
    clientId: string,
    userId: string,
    authContext: AuthContext,
    meta: RequestMetadata,
    env?: Env,
  ): Promise<PasswordResetInitiationResponse> {
    if (authContext.role !== SystemRole.OPS) {
      throw new ForbiddenError(
        "Access denied: Only OPS managers can initiate client user password resets",
      );
    }

    const [existing] = await db
      .select({
        id: users.id,
        email: users.email,
        status: users.status,
      })
      .from(users)
      .where(and(eq(users.id, userId), eq(users.clientCompanyId, clientId)))
      .limit(1);

    if (!existing) {
      throw new NotFoundError(
        `Client portal user with ID '${userId}' not found for client '${clientId}'`,
      );
    }

    // 1. Generate 32 bytes cryptographically secure random token (base64url)
    const rawToken = generateSessionToken();
    const tokenHash = await hashToken(rawToken);
    const tokenId = crypto.randomUUID();
    const nowIso = new Date().toISOString();
    const expiresAt = new Date(Date.now() + 3600 * 1000).toISOString(); // 1 hour TTL

    await db.insert(passwordResetTokens).values({
      id: tokenId,
      userId,
      tokenHash,
      expiresAt,
      ipAddress: meta.ipAddress || null,
      userAgent: meta.userAgent || null,
      requestId: meta.requestId,
      createdAt: nowIso,
      updatedAt: nowIso,
    });

    // 2. Immediately revoke all existing active sessions for this user
    await db
      .update(userSessions)
      .set({ revokedAt: nowIso })
      .where(eq(userSessions.userId, userId));

    // 3. Dispatch token via configured delivery provider
    const isProd =
      env && (env.APP_ENV === "production" || env.ENVIRONMENT === "production");
    let deliveryStatus: "DELIVERED" | "PENDING_INTEGRATION" = "PENDING_INTEGRATION";

    if (isProd) {
      const emailProvider = new ProductionEmailProvider(env!);
      const result = await emailProvider.sendResetToken({
        userId,
        email: existing.email || "",
        token: rawToken,
        requestId: meta.requestId,
      });
      deliveryStatus = result.deliveryStatus;
    } else {
      const mockProvider = new MockResetDeliveryProvider(env);
      await mockProvider.sendResetToken({
        userId,
        email: existing.email || "",
        token: rawToken,
        requestId: meta.requestId,
      });
      deliveryStatus = "DELIVERED";
    }

    // 4. Audit log (Never log raw token or token hash!)
    await AuditService.record(db, {
      actorUserId: authContext.userId,
      actorRole: authContext.role,
      clientCompanyId: clientId,
      entityType: "CLIENT_USER_PASSWORD_RESET",
      entityId: userId,
      action: "CORRECTION",
      requestId: meta.requestId,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      status: "SUCCESS",
      afterState: {
        resetTokenId: tokenId,
        expiresAt,
        sessionsRevoked: true,
        deliveryStatus,
      },
    });

    return {
      message: "Password reset initiated successfully. Active sessions revoked.",
      resetTokenId: tokenId,
      deliveryStatus,
      deliveryChannel: "EMAIL",
    };
  }

  /**
   * Day 10: Complete password reset using single-use cryptographically secure token.
   */
  static async completePasswordReset(
    db: D1Client,
    rawBody: unknown,
    meta: RequestMetadata,
  ): Promise<{ success: boolean; message: string }> {
    const validated = PasswordResetCompleteSchema.parse(rawBody);
    const tokenHash = await hashToken(validated.token);

    const [tokenRecord] = await db
      .select()
      .from(passwordResetTokens)
      .where(eq(passwordResetTokens.tokenHash, tokenHash))
      .limit(1);

    if (!tokenRecord) {
      throw new UnauthorizedError("Invalid or expired password reset token");
    }

    if (tokenRecord.usedAt) {
      throw new UnauthorizedError("Password reset token has already been used");
    }

    if (new Date(tokenRecord.expiresAt).getTime() <= Date.now()) {
      throw new UnauthorizedError("Password reset token has expired");
    }

    const [userRecord] = await db
      .select({
        id: users.id,
        status: users.status,
        clientCompanyId: users.clientCompanyId,
      })
      .from(users)
      .where(eq(users.id, tokenRecord.userId))
      .limit(1);

    if (!userRecord) {
      throw new UnauthorizedError("Associated user account not found");
    }

    const newPasswordHash = await hashPassword(validated.newPassword);
    const nowIso = new Date().toISOString();

    // Update user password hash
    await db
      .update(users)
      .set({
        passwordHash: newPasswordHash,
        updatedAt: nowIso,
      })
      .where(eq(users.id, userRecord.id));

    // Mark token as used
    await db
      .update(passwordResetTokens)
      .set({
        usedAt: nowIso,
        updatedAt: nowIso,
      })
      .where(eq(passwordResetTokens.id, tokenRecord.id));

    // Revoke all existing sessions for this user
    await db
      .update(userSessions)
      .set({ revokedAt: nowIso })
      .where(eq(userSessions.userId, userRecord.id));

    // Audit log
    await AuditService.record(db, {
      actorUserId: userRecord.id,
      actorRole: "CLIENT",
      clientCompanyId: userRecord.clientCompanyId,
      entityType: "PASSWORD_RESET",
      entityId: userRecord.id,
      action: "UPDATE",
      requestId: meta.requestId,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      status: "SUCCESS",
      afterState: {
        passwordResetTokenId: tokenRecord.id,
        completedAt: nowIso,
      },
    });

    return {
      success: true,
      message:
        "Password has been successfully updated. You may now log in with your new credentials.",
    };
  }

  /**
   * Day 10: Retrieve Client Corporate Portal scoped dashboard and live metrics.
   * Strictly derived from the server-authoritative clientCompanyId in auth context.
   */
  static async getClientDashboard(
    db: D1Client,
    authContext: AuthContext,
  ): Promise<ClientDashboardResponse> {
    if (authContext.role === SystemRole.CLIENT) {
      if (!authContext.clientCompanyId) {
        throw new ForbiddenError(
          "Access denied: Account is not bound to a corporate client company",
        );
      }
    } else if (authContext.role !== SystemRole.OPS) {
      throw new ForbiddenError(
        `Access denied: Role '${authContext.role}' cannot access client corporate dashboard`,
      );
    }

    const targetClientId = authContext.clientCompanyId;
    if (!targetClientId) {
      throw new ForbiddenError("Missing client company identifier in authorized context");
    }

    // 1. Fetch client company profile
    const [client] = await db
      .select()
      .from(clientCompanies)
      .where(eq(clientCompanies.id, targetClientId))
      .limit(1);

    if (!client) {
      throw new NotFoundError(`Client company record '${targetClientId}' not found`);
    }

    // 2. Count active sites belonging strictly to this client
    const activeSites = await db
      .select({ id: sites.id })
      .from(sites)
      .where(and(eq(sites.clientCompanyId, client.id), eq(sites.status, "ACTIVE")));

    const activeSiteCount = activeSites.length;

    // 3. Count currently deployed workers belonging strictly to this client
    const activeDeployments = await db
      .select({ employeeId: deployments.employeeId })
      .from(deployments)
      .where(
        and(
          eq(deployments.clientCompanyId, client.id),
          eq(deployments.status, "ACTIVE"),
        ),
      );

    const uniqueEmployees = new Set(activeDeployments.map((d) => d.employeeId));
    const deployedWorkerCount = uniqueEmployees.size;

    // Day 26: Live attendance snapshot for today for this client
    const today = new Date().toISOString().split("T")[0]!;
    const todayAttendance = await db
      .select({
        status: attendanceRecords.status,
        isLate: attendanceRecords.isLate,
      })
      .from(attendanceRecords)
      .where(
        and(
          eq(attendanceRecords.clientCompanyId, client.id),
          eq(attendanceRecords.attendanceDate, today),
        ),
      );

    let todayPresentCount = 0;
    let todayAbsentCount = 0;
    let todayLateCount = 0;

    for (const att of todayAttendance) {
      if (att.status === "PRESENT") todayPresentCount++;
      if (att.status === "ABSENT") todayAbsentCount++;
      if (att.isLate) todayLateCount++;
    }

    // Overtime summary for this client
    const clientOt = await db
      .select({
        status: overtimeRequests.status,
        otMinutes: overtimeRequests.otMinutes,
        estimatedPayPaise: overtimeRequests.estimatedPayPaise,
      })
      .from(overtimeRequests)
      .where(eq(overtimeRequests.clientCompanyId, client.id));

    let pendingClaimsCount = 0;
    let pendingMinutes = 0;
    let approvedClaimsCount = 0;
    let approvedMinutes = 0;
    let approvedPayPaise = 0;

    for (const ot of clientOt) {
      if (ot.status === "PENDING") {
        pendingClaimsCount++;
        pendingMinutes += ot.otMinutes;
      } else if (ot.status === "APPROVED") {
        approvedClaimsCount++;
        approvedMinutes += ot.otMinutes;
        approvedPayPaise += ot.estimatedPayPaise;
      }
    }

    const overtimeSummary = {
      pendingClaimsCount,
      pendingHours: Math.round((pendingMinutes / 60) * 10) / 10,
      approvedClaimsCount,
      approvedHours: Math.round((approvedMinutes / 60) * 10) / 10,
      approvedPayPaise,
    };

    const companyRecord: ClientCompanyRecord = {
      id: client.id,
      companyName: client.companyName,
      tradeName: client.tradeName,
      pan: client.pan,
      gstin: client.gstin,
      primaryContactName: client.primaryContactName,
      primaryContactEmail: client.primaryContactEmail,
      primaryContactPhone: client.primaryContactPhone,
      billingAddress: client.billingAddress,
      status: client.status as any,
      contractStartDate: client.contractStartDate,
      contractEndDate: client.contractEndDate,
      contractReference: client.contractReference,
      contractStatus: client.contractStatus as any,
      contractTerms: client.contractTerms,
      billingRatePaise: client.billingRatePaise,
      billingUnit: client.billingUnit as any,
      paymentTermsDays: client.paymentTermsDays,
      createdAt: client.createdAt,
      updatedAt: client.updatedAt,
    };

    const metrics: ClientDashboardMetrics = {
      contractStatus: client.contractStatus as any,
      contractStartDate: client.contractStartDate,
      contractEndDate: client.contractEndDate,
      contractReference: client.contractReference,
      billingRatePaise: client.billingRatePaise,
      billingUnit: client.billingUnit as any,
      paymentTermsDays: client.paymentTermsDays,
      activeSiteCount,
      deployedWorkerCount,
      todayPresentCount,
      todayAbsentCount,
      todayLateCount,
      overtimeSummary,
    };

    return {
      company: companyRecord,
      metrics,
    };
  }
}
