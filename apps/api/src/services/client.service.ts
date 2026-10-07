import { eq, and, or, like, desc, sql, ne } from "drizzle-orm";
import { D1Client, clientCompanies } from "@vd/database";
import {
  AuthContext,
  ClientCompanyRecord,
  ClientListResult,
  ClientCompanyCreateSchema,
  ClientCompanyUpdateSchema,
  ClientListQuerySchema,
  SystemRole,
} from "@vd/shared";
import {
  NotFoundError,
  ConflictError,
  ForbiddenError,
} from "../types";
import { AuditService } from "./audit.service";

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
}
