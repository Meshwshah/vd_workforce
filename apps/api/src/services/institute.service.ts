import { eq, and, desc, like, or } from "drizzle-orm";
import {
  D1Client,
  institutes,
  campusDrives,
  campusRegistrations,
} from "@vd/database";
import { NotFoundError, ValidationError } from "../types";
import { AuditService } from "./audit.service";
import { AuthContext } from "@vd/shared";

export interface InstituteRecord {
  id: string;
  instituteName: string;
  instituteCode: string | null;
  contactPerson: string | null;
  email: string | null;
  phone: string | null;
  city: string | null;
  status: string;
  createdAt: string;
  updatedAt: string;
}

export interface InstituteDashboardSummary {
  totalDrives: number;
  totalRegistered: number;
  totalSelected: number;
  totalJoined: number;
}

export interface CampusDriveItem {
  id: string;
  instituteId: string;
  title: string;
  driveDate: string;
  location: string | null;
  status: string;
  registeredCount: number;
  createdAt: string;
}

export interface InstituteDashboardData {
  institute: InstituteRecord;
  summary: InstituteDashboardSummary;
  drives: CampusDriveItem[];
}

export class InstituteService {
  /**
   * Retrieves partner dashboard metrics and drive roster for authenticated partner institute.
   */
  public static async getInstituteDashboard(
    db: D1Client,
    instituteId: string,
  ): Promise<InstituteDashboardData> {
    const [inst] = await db
      .select()
      .from(institutes)
      .where(eq(institutes.id, instituteId))
      .limit(1);

    if (!inst) {
      throw new NotFoundError(`Partner institute with ID ${instituteId} not found`);
    }

    // 1. Fetch all drives for this institute
    const drivesList = await db
      .select()
      .from(campusDrives)
      .where(eq(campusDrives.instituteId, instituteId))
      .orderBy(desc(campusDrives.driveDate));

    // 2. Fetch all registrations for these drives
    let allRegistrations: (typeof campusRegistrations.$inferSelect)[] = [];
    if (drivesList.length > 0) {
      allRegistrations = await db
        .select({
          id: campusRegistrations.id,
          campusDriveId: campusRegistrations.campusDriveId,
          candidateId: campusRegistrations.candidateId,
          interviewStatus: campusRegistrations.interviewStatus,
          joiningStatus: campusRegistrations.joiningStatus,
          createdAt: campusRegistrations.createdAt,
          updatedAt: campusRegistrations.updatedAt,
        })
        .from(campusRegistrations)
        .innerJoin(
          campusDrives,
          eq(campusRegistrations.campusDriveId, campusDrives.id),
        )
        .where(eq(campusDrives.instituteId, instituteId));
    }

    // Build drive registration count map
    const regCountMap = new Map<string, number>();
    for (const r of allRegistrations) {
      regCountMap.set(
        r.campusDriveId,
        (regCountMap.get(r.campusDriveId) || 0) + 1,
      );
    }

    const totalDrives = drivesList.length;
    const totalRegistered = allRegistrations.length;
    const totalSelected = allRegistrations.filter(
      (r) => r.interviewStatus === "SELECTED",
    ).length;
    const totalJoined = allRegistrations.filter(
      (r) => r.joiningStatus === "JOINED",
    ).length;

    const drivesWithCount: CampusDriveItem[] = drivesList.map((d) => ({
      id: d.id,
      instituteId: d.instituteId,
      title: d.title,
      driveDate: d.driveDate,
      location: d.location,
      status: d.status,
      registeredCount: regCountMap.get(d.id) || 0,
      createdAt: d.createdAt,
    }));

    return {
      institute: {
        id: inst.id,
        instituteName: inst.instituteName,
        instituteCode: inst.instituteCode,
        contactPerson: inst.contactPerson,
        email: inst.email,
        phone: inst.phone,
        city: inst.city,
        status: inst.status,
        createdAt: inst.createdAt,
        updatedAt: inst.updatedAt,
      },
      summary: {
        totalDrives,
        totalRegistered,
        totalSelected,
        totalJoined,
      },
      drives: drivesWithCount,
    };
  }

  /**
   * Lists partner institutes for Operations directory.
   */
  public static async listInstitutes(
    db: D1Client,
    query?: { search?: string; status?: string },
  ): Promise<InstituteRecord[]> {
    const conditions: any[] = [];

    if (query?.status && query.status !== "ALL") {
      conditions.push(eq(institutes.status, query.status));
    }

    if (query?.search && query.search.trim().length > 0) {
      const term = `%${query.search.trim()}%`;
      conditions.push(
        or(
          like(institutes.instituteName, term),
          like(institutes.instituteCode, term),
          like(institutes.city, term),
        ),
      );
    }

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

    const rows = await db
      .select()
      .from(institutes)
      .where(whereClause)
      .orderBy(desc(institutes.createdAt));

    return rows.map((r) => ({
      id: r.id,
      instituteName: r.instituteName,
      instituteCode: r.instituteCode,
      contactPerson: r.contactPerson,
      email: r.email,
      phone: r.phone,
      city: r.city,
      status: r.status,
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
    }));
  }

  /**
   * Registers a new partner institute (Ops Staff).
   */
  public static async createInstitute(
    db: D1Client,
    input: {
      instituteName: string;
      instituteCode?: string;
      contactPerson?: string;
      email?: string;
      phone?: string;
      city?: string;
    },
    authContext: AuthContext,
    meta: { requestId: string; ipAddress?: string; userAgent?: string },
  ): Promise<InstituteRecord> {
    const name = input.instituteName?.trim();
    if (!name || name.length < 2) {
      throw new ValidationError("Institute name must be at least 2 characters long");
    }

    const code = input.instituteCode?.trim().toUpperCase();
    if (code) {
      const existing = await db
        .select()
        .from(institutes)
        .where(eq(institutes.instituteCode, code))
        .limit(1);

      if (existing.length > 0) {
        throw new ValidationError(`Institute code '${code}' is already registered`);
      }
    }

    const id = crypto.randomUUID();
    const nowIso = new Date().toISOString();

    await db.insert(institutes).values({
      id,
      instituteName: name,
      instituteCode: code || null,
      contactPerson: input.contactPerson?.trim() || null,
      email: input.email?.trim() || null,
      phone: input.phone?.trim() || null,
      city: input.city?.trim() || null,
      status: "ACTIVE",
      createdAt: nowIso,
      updatedAt: nowIso,
    });

    await AuditService.record(db, {
      actorUserId: authContext.userId,
      actorRole: authContext.role,
      action: "INSTITUTE_CREATED",
      entityType: "INSTITUTE",
      entityId: id,
      reason: `Partner institute '${name}' registered by user ${authContext.userId}`,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      afterState: { id, instituteName: name, instituteCode: code },
    });

    return {
      id,
      instituteName: name,
      instituteCode: code || null,
      contactPerson: input.contactPerson?.trim() || null,
      email: input.email?.trim() || null,
      phone: input.phone?.trim() || null,
      city: input.city?.trim() || null,
      status: "ACTIVE",
      createdAt: nowIso,
      updatedAt: nowIso,
    };
  }
}
