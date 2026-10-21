import { eq, and, sql, desc, inArray } from "drizzle-orm";
import {
  D1Client,
  vacancyRequests,
  clientCompanies,
  sites,
  users,
  candidates,
} from "@vd/database";
import {
  AuthContext,
  SystemRole,
  VacancyStatus,
  VacancyUrgency,
  VacancyRequestRecord,
  VacancyListResult,
  VacancyRequestCreateSchema,
  VacancyQuerySchema,
  VacancyStatusUpdateSchema,
} from "@vd/shared";
import {
  ValidationError,
  ForbiddenError,
  NotFoundError,
} from "../types";
import { AuditService } from "./audit.service";

export class VacancyService {
  /**
   * Submits a new vacancy request from client portal or operations admin.
   */
  public static async createVacancyRequest(
    db: D1Client,
    rawInput: unknown,
    authContext: AuthContext,
    meta: { requestId: string; ipAddress?: string; userAgent?: string },
  ): Promise<VacancyRequestRecord> {
    const parseResult = VacancyRequestCreateSchema.safeParse(rawInput);
    if (!parseResult.success) {
      throw new ValidationError(
        "Invalid vacancy request parameters: " +
          parseResult.error.errors.map((e) => `${e.path.join(".")}: ${e.message}`).join(", "),
        parseResult.error.flatten(),
      );
    }
    const input = parseResult.data;

    let targetClientId = input.clientCompanyId;
    if (authContext.role === SystemRole.CLIENT) {
      if (!authContext.clientCompanyId) {
        throw new ForbiddenError("Client session is not bound to a corporate tenant");
      }
      targetClientId = authContext.clientCompanyId;
    }

    if (!targetClientId) {
      throw new ValidationError("clientCompanyId is required for vacancy requests");
    }

    // 1. Verify worksite belongs to clientCompany
    const siteRows = await db
      .select()
      .from(sites)
      .where(and(eq(sites.id, input.siteId), eq(sites.clientCompanyId, targetClientId)));

    if (siteRows.length === 0) {
      throw new ValidationError("Worksite does not exist or does not belong to the authorized client company");
    }
    const site = siteRows[0]!;

    // 2. Fetch client company name
    const clientRows = await db
      .select()
      .from(clientCompanies)
      .where(eq(clientCompanies.id, targetClientId));
    const client = clientRows[0];

    // 3. Insert vacancy request
    const vacancyId = crypto.randomUUID();
    const nowIso = new Date().toISOString();

    const payload = {
      id: vacancyId,
      clientCompanyId: targetClientId,
      siteId: input.siteId,
      trade: input.trade,
      requiredCount: input.requiredCount,
      fulfilledCount: 0,
      experienceYears: input.experienceYears ?? 0,
      requestedStartDate: input.requestedStartDate,
      urgency: input.urgency,
      status: "OPEN" as VacancyStatus,
      notes: input.notes ?? null,
      createdByUserId: authContext.userId,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    await db.insert(vacancyRequests).values(payload);

    // 4. Audit Log
    await AuditService.record(db, {
      actorUserId: authContext.userId,
      actorRole: authContext.role,
      clientCompanyId: targetClientId,
      action: "VACANCY_REQUESTED",
      entityType: "VACANCY_REQUEST",
      entityId: vacancyId,
      reason: `Requisition created for ${input.requiredCount} ${input.trade}(s) at ${site.siteName} starting ${input.requestedStartDate}`,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      afterState: payload,
    });

    return {
      ...payload,
      clientCompanyName: client?.companyName,
      siteName: site.siteName,
    };
  }

  /**
   * Lists vacancy requests with multi-tenant isolation and candidate match metrics.
   */
  public static async listVacancyRequests(
    db: D1Client,
    rawQuery: unknown,
    authContext: AuthContext,
  ): Promise<VacancyListResult> {
    const parseResult = VacancyQuerySchema.safeParse(rawQuery);
    if (!parseResult.success) {
      throw new ValidationError(
        "Invalid vacancy query parameters: " +
          parseResult.error.errors.map((e) => `${e.path.join(".")}: ${e.message}`).join(", "),
        parseResult.error.flatten(),
      );
    }
    const q = parseResult.data;

    let targetClientId = q.clientCompanyId;
    if (authContext.role === SystemRole.CLIENT) {
      if (!authContext.clientCompanyId) {
        throw new ForbiddenError("Client session is not bound to a corporate tenant");
      }
      targetClientId = authContext.clientCompanyId;
    }

    const conditions: any[] = [];
    if (targetClientId) {
      conditions.push(eq(vacancyRequests.clientCompanyId, targetClientId));
    }
    if (q.siteId) {
      conditions.push(eq(vacancyRequests.siteId, q.siteId));
    }
    if (q.status && q.status !== "ALL") {
      conditions.push(eq(vacancyRequests.status, q.status));
    }
    if (q.trade) {
      conditions.push(eq(vacancyRequests.trade, q.trade));
    }

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

    // Total count
    const countRes = await db
      .select({ count: sql<number>`count(*)` })
      .from(vacancyRequests)
      .where(whereClause);
    const total = Number(countRes[0]?.count || 0);

    const offset = (q.page - 1) * q.limit;
    const rows = await db
      .select({
        req: vacancyRequests,
        clientName: clientCompanies.companyName,
        siteName: sites.siteName,
        creatorEmail: users.email,
      })
      .from(vacancyRequests)
      .leftJoin(clientCompanies, eq(vacancyRequests.clientCompanyId, clientCompanies.id))
      .leftJoin(sites, eq(vacancyRequests.siteId, sites.id))
      .leftJoin(users, eq(vacancyRequests.createdByUserId, users.id))
      .where(whereClause)
      .orderBy(desc(vacancyRequests.createdAt))
      .limit(q.limit)
      .offset(offset);

    // Fetch matching candidate counts by trade (linking Vacancy Inbox with Recruitment)
    const distinctTrades = [...new Set(rows.map((r) => r.req.trade))];
    const tradeCandidateCounts = new Map<string, number>();

    if (distinctTrades.length > 0) {
      const candCounts = await db
        .select({
          trade: candidates.trade,
          count: sql<number>`count(*)`,
        })
        .from(candidates)
        .where(
          and(
            inArray(candidates.trade, distinctTrades),
            inArray(candidates.status, [
              "SOURCED",
              "SCREENING",
              "INTERVIEW_SCHEDULED",
              "SELECTED",
              "ONBOARDING",
            ]),
          ),
        )
        .groupBy(candidates.trade);

      for (const c of candCounts) {
        tradeCandidateCounts.set(c.trade, Number(c.count));
      }
    }

    const resultItems: VacancyRequestRecord[] = rows.map((r) => ({
      ...r.req,
      urgency: r.req.urgency as VacancyUrgency,
      status: r.req.status as VacancyStatus,
      clientCompanyName: r.clientName || undefined,
      siteName: r.siteName || undefined,
      createdByName: r.creatorEmail || undefined,
      matchingCandidatesCount: tradeCandidateCounts.get(r.req.trade) || 0,
    }));

    return {
      vacancyRequests: resultItems,
      total,
      page: q.page,
      limit: q.limit,
      totalPages: Math.ceil(total / q.limit) || 1,
    };
  }

  /**
   * Retrieves single vacancy details with matching candidates list for Operations.
   */
  public static async getVacancyById(
    db: D1Client,
    id: string,
    authContext: AuthContext,
  ): Promise<{ vacancy: VacancyRequestRecord; matchingCandidates: any[] }> {
    const rows = await db
      .select({
        req: vacancyRequests,
        clientName: clientCompanies.companyName,
        siteName: sites.siteName,
        creatorEmail: users.email,
      })
      .from(vacancyRequests)
      .leftJoin(clientCompanies, eq(vacancyRequests.clientCompanyId, clientCompanies.id))
      .leftJoin(sites, eq(vacancyRequests.siteId, sites.id))
      .leftJoin(users, eq(vacancyRequests.createdByUserId, users.id))
      .where(eq(vacancyRequests.id, id));

    if (rows.length === 0) {
      throw new NotFoundError(`Vacancy request with ID ${id} not found`);
    }
    const r = rows[0]!;

    // Multi-tenant check for CLIENT
    if (authContext.role === SystemRole.CLIENT) {
      if (r.req.clientCompanyId !== authContext.clientCompanyId) {
        throw new ForbiddenError("Cannot access vacancy requests of another client company");
      }
    }

    // Matching candidates from recruitment pool
    const matching = await db
      .select()
      .from(candidates)
      .where(
        and(
          eq(candidates.trade, r.req.trade),
          inArray(candidates.status, [
            "SOURCED",
            "SCREENING",
            "INTERVIEW_SCHEDULED",
            "SELECTED",
            "ONBOARDING",
          ]),
        ),
      )
      .limit(10);

    return {
      vacancy: {
        ...r.req,
        urgency: r.req.urgency as VacancyUrgency,
        status: r.req.status as VacancyStatus,
        clientCompanyName: r.clientName || undefined,
        siteName: r.siteName || undefined,
        createdByName: r.creatorEmail || undefined,
        matchingCandidatesCount: matching.length,
      },
      matchingCandidates: matching,
    };
  }

  /**
   * Updates vacancy status and fulfilled worker count (Operations role).
   */
  public static async updateVacancyStatus(
    db: D1Client,
    id: string,
    rawInput: unknown,
    authContext: AuthContext,
    meta: { requestId: string; ipAddress?: string; userAgent?: string },
  ): Promise<VacancyRequestRecord> {
    if (authContext.role !== SystemRole.OPS) {
      throw new ForbiddenError("Only Operations staff can update vacancy request status");
    }

    const parseResult = VacancyStatusUpdateSchema.safeParse(rawInput);
    if (!parseResult.success) {
      throw new ValidationError(
        "Invalid vacancy status parameters: " +
          parseResult.error.errors.map((e) => `${e.path.join(".")}: ${e.message}`).join(", "),
        parseResult.error.flatten(),
      );
    }
    const input = parseResult.data;

    const existingRows = await db
      .select()
      .from(vacancyRequests)
      .where(eq(vacancyRequests.id, id));

    if (existingRows.length === 0) {
      throw new NotFoundError(`Vacancy request ${id} not found`);
    }
    const existing = existingRows[0]!;

    const nowIso = new Date().toISOString();
    const updatePayload: Partial<typeof vacancyRequests.$inferInsert> = {
      status: input.status,
      updatedAt: nowIso,
    };

    if (input.fulfilledCount !== undefined) {
      updatePayload.fulfilledCount = input.fulfilledCount;
    }
    if (input.notes) {
      updatePayload.notes = input.notes;
    }

    await db
      .update(vacancyRequests)
      .set(updatePayload)
      .where(eq(vacancyRequests.id, id));

    await AuditService.record(db, {
      actorUserId: authContext.userId,
      actorRole: authContext.role,
      clientCompanyId: existing.clientCompanyId,
      action: "VACANCY_STATUS_UPDATED",
      entityType: "VACANCY_REQUEST",
      entityId: id,
      reason: `Vacancy status updated to ${input.status} (fulfilled: ${input.fulfilledCount ?? existing.fulfilledCount}/${existing.requiredCount})`,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      beforeState: existing,
      afterState: { ...existing, ...updatePayload },
    });

    return {
      ...existing,
      ...updatePayload,
      urgency: existing.urgency as VacancyUrgency,
      status: (input.status || existing.status) as VacancyStatus,
    };
  }
}
