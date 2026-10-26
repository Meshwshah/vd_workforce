import { eq, and, desc, like, or, inArray } from "drizzle-orm";
import {
  D1Client,
  institutes,
  campusDrives,
  campusRegistrations,
  candidates,
} from "@vd/database";
import {
  NotFoundError,
  ValidationError,
  ForbiddenError,
} from "../types";
import { AuditService } from "./audit.service";
import {
  AuthContext,
  SystemRole,
  CampusDriveCreateSchema,
  CampusDriveUpdateSchema,
  CampusRegistrationUpdateSchema,
  StudentBulkImportRowSchema,
  StudentBulkImportRow,
  StudentBulkImportPreview,
  StudentBulkImportCommitResult,
} from "@vd/shared";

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

export interface DriveCandidateItem {
  registrationId: string;
  candidateId: string;
  fullName: string;
  phone: string;
  email: string | null;
  qualification: string | null;
  trade: string;
  experienceYears: number;
  interviewStatus: string;
  joiningStatus: string;
  registeredAt: string;
}

export interface CampusDriveDetails {
  drive: CampusDriveItem & {
    instituteName: string;
    instituteCode: string | null;
  };
  summary: {
    totalRegistered: number;
    interviewed: number;
    selected: number;
    rejected: number;
    joined: number;
  };
  candidates: DriveCandidateItem[];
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

    // Compute metrics
    const totalDrives = drivesList.length;
    const totalRegistered = allRegistrations.length;
    const totalSelected = allRegistrations.filter(
      (r) => r.interviewStatus === "SELECTED",
    ).length;
    const totalJoined = allRegistrations.filter(
      (r) => r.joiningStatus === "JOINED",
    ).length;

    const mappedDrives: CampusDriveItem[] = drivesList.map((d) => ({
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
      drives: mappedDrives,
    };
  }

  /**
   * Day 49: Creates a new campus placement drive for an authorized institute.
   */
  public static async createCampusDrive(
    db: D1Client,
    instituteId: string,
    rawInput: unknown,
    authContext: AuthContext,
    meta: { requestId: string; ipAddress?: string; userAgent?: string },
  ): Promise<CampusDriveItem> {
    // Multi-tenant check: Institute users can only create drives for their own institute
    if (authContext.role === SystemRole.INSTITUTE) {
      if (authContext.instituteId !== instituteId) {
        throw new ForbiddenError("Cannot create placement drive for another educational institute");
      }
    } else if (authContext.role !== SystemRole.OPS) {
      throw new ForbiddenError("Only Operations and Partner Institutes can create campus placement drives");
    }

    // Verify institute exists and is active
    const [inst] = await db
      .select()
      .from(institutes)
      .where(eq(institutes.id, instituteId))
      .limit(1);

    if (!inst) {
      throw new NotFoundError(`Partner institute with ID ${instituteId} not found`);
    }
    if (inst.status !== "ACTIVE") {
      throw new ValidationError("Cannot create placement drives for an inactive institute");
    }

    const parsed = CampusDriveCreateSchema.parse(rawInput);
    const driveId = crypto.randomUUID();
    const nowIso = new Date().toISOString();

    await db.insert(campusDrives).values({
      id: driveId,
      instituteId,
      title: parsed.title,
      driveDate: parsed.driveDate,
      location: parsed.location || null,
      status: parsed.status || "SCHEDULED",
      createdAt: nowIso,
      updatedAt: nowIso,
    });

    await AuditService.record(db, {
      actorUserId: authContext.userId,
      actorRole: authContext.role,
      action: "CAMPUS_DRIVE_CREATED",
      entityType: "CAMPUS_DRIVE",
      entityId: driveId,
      reason: `Campus placement drive '${parsed.title}' scheduled for ${parsed.driveDate} by ${authContext.userId}`,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      afterState: { id: driveId, instituteId, title: parsed.title, driveDate: parsed.driveDate },
    });

    return {
      id: driveId,
      instituteId,
      title: parsed.title,
      driveDate: parsed.driveDate,
      location: parsed.location || null,
      status: parsed.status || "SCHEDULED",
      registeredCount: 0,
      createdAt: nowIso,
    };
  }

  /**
   * Day 49: Retrieves campus drive details, candidate roster, and interview metrics.
   */
  public static async getCampusDrive(
    db: D1Client,
    driveId: string,
    authContext: AuthContext,
  ): Promise<CampusDriveDetails> {
    const [drive] = await db
      .select({
        id: campusDrives.id,
        instituteId: campusDrives.instituteId,
        title: campusDrives.title,
        driveDate: campusDrives.driveDate,
        location: campusDrives.location,
        status: campusDrives.status,
        createdAt: campusDrives.createdAt,
        instituteName: institutes.instituteName,
        instituteCode: institutes.instituteCode,
      })
      .from(campusDrives)
      .innerJoin(institutes, eq(campusDrives.instituteId, institutes.id))
      .where(eq(campusDrives.id, driveId))
      .limit(1);

    if (!drive) {
      throw new NotFoundError(`Campus placement drive with ID ${driveId} not found`);
    }

    // Tenant isolation check
    if (authContext.role === SystemRole.INSTITUTE) {
      if (authContext.instituteId !== drive.instituteId) {
        throw new ForbiddenError("Cannot view placement drive belonging to another educational institute");
      }
    } else if (authContext.role !== SystemRole.OPS) {
      throw new ForbiddenError("Insufficient permissions to inspect campus placement drives");
    }

    // Fetch registered candidates with details
    const regRows = await db
      .select({
        registrationId: campusRegistrations.id,
        candidateId: candidates.id,
        fullName: candidates.fullName,
        phone: candidates.phone,
        email: candidates.email,
        qualification: candidates.qualification,
        trade: candidates.trade,
        experienceYears: candidates.experienceYears,
        interviewStatus: campusRegistrations.interviewStatus,
        joiningStatus: campusRegistrations.joiningStatus,
        registeredAt: campusRegistrations.createdAt,
      })
      .from(campusRegistrations)
      .innerJoin(candidates, eq(campusRegistrations.candidateId, candidates.id))
      .where(eq(campusRegistrations.campusDriveId, driveId))
      .orderBy(desc(campusRegistrations.createdAt));

    const totalRegistered = regRows.length;
    const interviewed = regRows.filter((r) => r.interviewStatus !== "REGISTERED").length;
    const selected = regRows.filter((r) => r.interviewStatus === "SELECTED").length;
    const rejected = regRows.filter((r) => r.interviewStatus === "REJECTED").length;
    const joined = regRows.filter((r) => r.joiningStatus === "JOINED").length;

    return {
      drive: {
        id: drive.id,
        instituteId: drive.instituteId,
        title: drive.title,
        driveDate: drive.driveDate,
        location: drive.location,
        status: drive.status,
        registeredCount: totalRegistered,
        createdAt: drive.createdAt,
        instituteName: drive.instituteName,
        instituteCode: drive.instituteCode,
      },
      summary: {
        totalRegistered,
        interviewed,
        selected,
        rejected,
        joined,
      },
      candidates: regRows,
    };
  }

  /**
   * Day 49: Updates a campus drive's schedule, location, or status.
   */
  public static async updateCampusDrive(
    db: D1Client,
    driveId: string,
    rawInput: unknown,
    authContext: AuthContext,
    meta: { requestId: string; ipAddress?: string; userAgent?: string },
  ): Promise<CampusDriveItem> {
    const [drive] = await db
      .select()
      .from(campusDrives)
      .where(eq(campusDrives.id, driveId))
      .limit(1);

    if (!drive) {
      throw new NotFoundError(`Campus placement drive with ID ${driveId} not found`);
    }

    // Tenant isolation check
    if (authContext.role === SystemRole.INSTITUTE) {
      if (authContext.instituteId !== drive.instituteId) {
        throw new ForbiddenError("Cannot modify placement drive belonging to another educational institute");
      }
    } else if (authContext.role !== SystemRole.OPS) {
      throw new ForbiddenError("Insufficient permissions to update campus placement drives");
    }

    const parsed = CampusDriveUpdateSchema.parse(rawInput);
    const nowIso = new Date().toISOString();

    const updates: Partial<typeof campusDrives.$inferInsert> = {
      updatedAt: nowIso,
    };
    if (parsed.title !== undefined) updates.title = parsed.title;
    if (parsed.driveDate !== undefined) updates.driveDate = parsed.driveDate;
    if (parsed.location !== undefined) updates.location = parsed.location;
    if (parsed.status !== undefined) updates.status = parsed.status;

    await db
      .update(campusDrives)
      .set(updates)
      .where(eq(campusDrives.id, driveId));

    await AuditService.record(db, {
      actorUserId: authContext.userId,
      actorRole: authContext.role,
      action: "CAMPUS_DRIVE_UPDATED",
      entityType: "CAMPUS_DRIVE",
      entityId: driveId,
      reason: `Campus placement drive '${drive.title}' updated by ${authContext.userId}`,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      beforeState: { status: drive.status, driveDate: drive.driveDate },
      afterState: updates,
    });

    const [updated] = await db
      .select()
      .from(campusDrives)
      .where(eq(campusDrives.id, driveId));

    // Get candidate count
    const [regCount] = await db
      .select({ count: campusRegistrations.id })
      .from(campusRegistrations)
      .where(eq(campusRegistrations.campusDriveId, driveId));

    return {
      id: updated!.id,
      instituteId: updated!.instituteId,
      title: updated!.title,
      driveDate: updated!.driveDate,
      location: updated!.location,
      status: updated!.status,
      registeredCount: regCount ? 1 : 0,
      createdAt: updated!.createdAt,
    };
  }

  /**
   * Day 49: Registers a candidate for a campus placement drive.
   */
  public static async registerCandidateForDrive(
    db: D1Client,
    driveId: string,
    candidateId: string,
    authContext: AuthContext,
    meta: { requestId: string; ipAddress?: string; userAgent?: string },
  ): Promise<{ registrationId: string; driveId: string; candidateId: string }> {
    const [drive] = await db
      .select()
      .from(campusDrives)
      .where(eq(campusDrives.id, driveId))
      .limit(1);

    if (!drive) {
      throw new NotFoundError(`Campus placement drive with ID ${driveId} not found`);
    }

    if (authContext.role === SystemRole.INSTITUTE) {
      if (authContext.instituteId !== drive.instituteId) {
        throw new ForbiddenError("Cannot register candidate for another institute's placement drive");
      }
    } else if (authContext.role !== SystemRole.OPS) {
      throw new ForbiddenError("Insufficient permissions to register candidate for campus placement drive");
    }

    // Verify candidate exists
    const [cand] = await db
      .select()
      .from(candidates)
      .where(eq(candidates.id, candidateId))
      .limit(1);

    if (!cand) {
      throw new NotFoundError(`Candidate with ID ${candidateId} not found`);
    }

    // Check if already registered
    const [existing] = await db
      .select()
      .from(campusRegistrations)
      .where(
        and(
          eq(campusRegistrations.campusDriveId, driveId),
          eq(campusRegistrations.candidateId, candidateId),
        ),
      )
      .limit(1);

    if (existing) {
      return {
        registrationId: existing.id,
        driveId,
        candidateId,
      };
    }

    const regId = crypto.randomUUID();
    const nowIso = new Date().toISOString();

    await db.insert(campusRegistrations).values({
      id: regId,
      campusDriveId: driveId,
      candidateId,
      interviewStatus: "REGISTERED",
      joiningStatus: "PENDING",
      createdAt: nowIso,
      updatedAt: nowIso,
    });

    await AuditService.record(db, {
      actorUserId: authContext.userId,
      actorRole: authContext.role,
      action: "CAMPUS_CANDIDATE_REGISTERED",
      entityType: "CAMPUS_REGISTRATION",
      entityId: regId,
      reason: `Candidate ${candidateId} registered for drive ${driveId} by ${authContext.userId}`,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return {
      registrationId: regId,
      driveId,
      candidateId,
    };
  }

  /**
   * Day 49: Updates interview and joining status for a student in a drive.
   */
  public static async updateRegistrationStatus(
    db: D1Client,
    registrationId: string,
    rawInput: unknown,
    authContext: AuthContext,
    meta: { requestId: string; ipAddress?: string; userAgent?: string },
  ): Promise<{ registrationId: string; interviewStatus: string; joiningStatus: string }> {
    const [reg] = await db
      .select({
        id: campusRegistrations.id,
        campusDriveId: campusRegistrations.campusDriveId,
        candidateId: campusRegistrations.candidateId,
        interviewStatus: campusRegistrations.interviewStatus,
        joiningStatus: campusRegistrations.joiningStatus,
        instituteId: campusDrives.instituteId,
      })
      .from(campusRegistrations)
      .innerJoin(campusDrives, eq(campusRegistrations.campusDriveId, campusDrives.id))
      .where(eq(campusRegistrations.id, registrationId))
      .limit(1);

    if (!reg) {
      throw new NotFoundError(`Registration record with ID ${registrationId} not found`);
    }

    if (authContext.role === SystemRole.INSTITUTE) {
      if (authContext.instituteId !== reg.instituteId) {
        throw new ForbiddenError("Cannot modify registration belonging to another educational institute");
      }
    } else if (authContext.role !== SystemRole.OPS) {
      throw new ForbiddenError("Insufficient permissions to update candidate drive status");
    }

    const parsed = CampusRegistrationUpdateSchema.parse(rawInput);
    const nowIso = new Date().toISOString();

    const updates: Partial<typeof campusRegistrations.$inferInsert> = {
      updatedAt: nowIso,
    };
    if (parsed.interviewStatus) updates.interviewStatus = parsed.interviewStatus;
    if (parsed.joiningStatus) updates.joiningStatus = parsed.joiningStatus;

    await db
      .update(campusRegistrations)
      .set(updates)
      .where(eq(campusRegistrations.id, registrationId));

    // Cross-module synchronization: If student is marked SELECTED, advance candidate status to SELECTED
    if (parsed.interviewStatus === "SELECTED") {
      await db
        .update(candidates)
        .set({ status: "SELECTED", updatedAt: nowIso })
        .where(eq(candidates.id, reg.candidateId));
    } else if (parsed.interviewStatus === "REJECTED") {
      await db
        .update(candidates)
        .set({ status: "REJECTED", updatedAt: nowIso })
        .where(eq(candidates.id, reg.candidateId));
    }

    await AuditService.record(db, {
      actorUserId: authContext.userId,
      actorRole: authContext.role,
      action: "CAMPUS_REGISTRATION_UPDATED",
      entityType: "CAMPUS_REGISTRATION",
      entityId: registrationId,
      reason: `Drive candidate ${reg.candidateId} interview status: ${parsed.interviewStatus || reg.interviewStatus}, joining: ${parsed.joiningStatus || reg.joiningStatus}`,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return {
      registrationId,
      interviewStatus: parsed.interviewStatus || reg.interviewStatus,
      joiningStatus: parsed.joiningStatus || reg.joiningStatus,
    };
  }

  /**
   * Operations: Lists partner educational institutes with optional search.
   */
  public static async listInstitutes(
    db: D1Client,
    query: { search?: string; status?: string; page?: number; limit?: number },
  ): Promise<{ institutes: InstituteRecord[]; total: number }> {
    const page = Math.max(1, query.page || 1);
    const limit = Math.min(100, Math.max(1, query.limit || 20));
    const offset = (page - 1) * limit;

    let baseQuery = db.select().from(institutes);
    const conditions = [];

    if (query.status) {
      conditions.push(eq(institutes.status, query.status));
    }
    if (query.search) {
      const s = `%${query.search.trim()}%`;
      conditions.push(
        or(
          like(institutes.instituteName, s),
          like(institutes.instituteCode, s),
          like(institutes.city, s),
        ),
      );
    }

    const rows =
      conditions.length > 0
        ? await baseQuery
            .where(and(...conditions))
            .limit(limit)
            .offset(offset)
            .orderBy(desc(institutes.createdAt))
        : await baseQuery
            .limit(limit)
            .offset(offset)
            .orderBy(desc(institutes.createdAt));

    return {
      institutes: rows.map((r) => ({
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
      })),
      total: rows.length,
    };
  }

  /**
   * Operations: Registers a new partner educational institute.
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

  /**
   * Day 50: Parses and validates a CSV student roster for a campus placement drive.
   * Performs column validation, format checks, duplicate-in-file checks, and database existence checks.
   */
  public static async parseAndValidateStudentCsv(
    db: D1Client,
    driveId: string,
    csvContent: string,
    authContext: AuthContext,
  ): Promise<StudentBulkImportPreview> {
    const [drive] = await db
      .select()
      .from(campusDrives)
      .where(eq(campusDrives.id, driveId))
      .limit(1);

    if (!drive) {
      throw new NotFoundError(`Campus placement drive with ID ${driveId} not found`);
    }

    if (authContext.role === SystemRole.INSTITUTE) {
      if (authContext.instituteId !== drive.instituteId) {
        throw new ForbiddenError("Cannot upload student roster for another institute's placement drive");
      }
    } else if (authContext.role !== SystemRole.OPS) {
      throw new ForbiddenError("Insufficient permissions to upload student rosters");
    }

    const lines = csvContent
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.length > 0);

    if (lines.length < 2) {
      throw new ValidationError("CSV file must contain a header row and at least one student data row");
    }

    // Parse header row
    const parseCsvLine = (line: string): string[] => {
      const result: string[] = [];
      let current = "";
      let inQuotes = false;
      for (let i = 0; i < line.length; i++) {
        const char = line[i];
        if (char === '"' || char === "'") {
          inQuotes = !inQuotes;
        } else if (char === "," && !inQuotes) {
          result.push(current.trim().replace(/^["']|["']$/g, ""));
          current = "";
        } else {
          current += char;
        }
      }
      result.push(current.trim().replace(/^["']|["']$/g, ""));
      return result;
    };

    const header = parseCsvLine(lines[0]!).map((h) => h.toLowerCase().replace(/[\s_-]/g, ""));
    const colName = header.findIndex((h) => h.includes("name") || h.includes("fullname"));
    const colPhone = header.findIndex((h) => h.includes("phone") || h.includes("mobile"));
    const colEmail = header.findIndex((h) => h.includes("email"));
    const colQual = header.findIndex((h) => h.includes("qual"));
    const colTrade = header.findIndex((h) => h.includes("trade"));
    const colExp = header.findIndex((h) => h.includes("exp"));

    if (colName === -1 || colPhone === -1 || colTrade === -1) {
      throw new ValidationError(
        "CSV header must contain 'fullName', 'phone', and 'trade' columns. Found columns: " + header.join(", "),
      );
    }

    const validCandidateRows: Array<StudentBulkImportRow & { rowNumber: number }> = [];
    const invalidRows: Array<{ rowNumber: number; rawText: string; error: string }> = [];
    const duplicateRows: Array<{ rowNumber: number; phone: string; reason: string }> = [];
    const seenPhonesInFile = new Set<string>();

    for (let i = 1; i < lines.length; i++) {
      const lineText = lines[i]!;
      const cols = parseCsvLine(lineText);
      const rowNum = i + 1;

      const rawObj = {
        fullName: cols[colName] || "",
        phone: cols[colPhone] || "",
        email: colEmail !== -1 && cols[colEmail] ? cols[colEmail] : undefined,
        qualification: colQual !== -1 && cols[colQual] ? cols[colQual] : undefined,
        trade: cols[colTrade] || "",
        experienceYears: colExp !== -1 && cols[colExp] ? cols[colExp] : 0,
      };

      const parseResult = StudentBulkImportRowSchema.safeParse(rawObj);
      if (!parseResult.success) {
        const errorMsg = parseResult.error.errors.map((e) => e.message).join("; ");
        invalidRows.push({
          rowNumber: rowNum,
          rawText: lineText,
          error: errorMsg,
        });
        continue;
      }

      const validRow = parseResult.data;
      if (seenPhonesInFile.has(validRow.phone)) {
        duplicateRows.push({
          rowNumber: rowNum,
          phone: validRow.phone,
          reason: "Duplicate phone number within uploaded CSV file",
        });
        continue;
      }
      seenPhonesInFile.add(validRow.phone);
      validCandidateRows.push({ ...validRow, rowNumber: rowNum });
    }

    // Database existence and duplicate registration checks
    const finalValidRows: Array<StudentBulkImportRow & { rowNumber: number }> = [];
    if (validCandidateRows.length > 0) {
      const phones = validCandidateRows.map((r) => r.phone);
      // Query candidates by phone in database
      const existingCandidates = await db
        .select({
          id: candidates.id,
          phone: candidates.phone,
        })
        .from(candidates)
        .where(inArray(candidates.phone, phones));

      const existingCandMap = new Map<string, string>();
      for (const ec of existingCandidates) {
        existingCandMap.set(ec.phone, ec.id);
      }

      // Check existing drive registrations
      let existingDriveRegs = new Set<string>();
      if (existingCandidates.length > 0) {
        const candIds = existingCandidates.map((c) => c.id);
        const regRows = await db
          .select({
            candidateId: campusRegistrations.candidateId,
          })
          .from(campusRegistrations)
          .where(
            and(
              eq(campusRegistrations.campusDriveId, driveId),
              inArray(campusRegistrations.candidateId, candIds),
            ),
          );

        for (const r of regRows) {
          existingDriveRegs.add(r.candidateId);
        }
      }

      for (const row of validCandidateRows) {
        const candId = existingCandMap.get(row.phone);
        if (candId && existingDriveRegs.has(candId)) {
          duplicateRows.push({
            rowNumber: row.rowNumber,
            phone: row.phone,
            reason: "Candidate is already registered for this campus placement drive",
          });
        } else {
          finalValidRows.push(row);
        }
      }
    }

    return {
      totalRows: lines.length - 1,
      validCount: finalValidRows.length,
      invalidCount: invalidRows.length,
      duplicateCount: duplicateRows.length,
      validRows: finalValidRows,
      invalidRows,
      duplicateRows,
      canCommit: finalValidRows.length > 0,
    };
  }

  /**
   * Day 50: Commits validated student roster rows into candidates and campusRegistrations.
   */
  public static async commitStudentRoster(
    db: D1Client,
    driveId: string,
    rows: StudentBulkImportRow[],
    authContext: AuthContext,
    meta: { requestId: string; ipAddress?: string; userAgent?: string },
  ): Promise<StudentBulkImportCommitResult> {
    const [drive] = await db
      .select()
      .from(campusDrives)
      .where(eq(campusDrives.id, driveId))
      .limit(1);

    if (!drive) {
      throw new NotFoundError(`Campus placement drive with ID ${driveId} not found`);
    }

    if (authContext.role === SystemRole.INSTITUTE) {
      if (authContext.instituteId !== drive.instituteId) {
        throw new ForbiddenError("Cannot commit student roster for another institute's placement drive");
      }
    } else if (authContext.role !== SystemRole.OPS) {
      throw new ForbiddenError("Insufficient permissions to commit student rosters");
    }

    if (rows.length === 0) {
      throw new ValidationError("No valid student rows to commit");
    }

    const nowIso = new Date().toISOString();
    let importedCount = 0;
    let registeredCount = 0;
    let skippedCount = 0;

    for (const row of rows) {
      // 1. Check if candidate already exists in database
      const [existingCand] = await db
        .select()
        .from(candidates)
        .where(eq(candidates.phone, row.phone))
        .limit(1);

      let targetCandId = existingCand?.id;

      if (!targetCandId) {
        targetCandId = crypto.randomUUID();
        await db.insert(candidates).values({
          id: targetCandId,
          fullName: row.fullName,
          phone: row.phone,
          email: row.email || null,
          qualification: row.qualification || null,
          trade: row.trade,
          experienceYears: row.experienceYears || 0,
          sourcingChannel: "CAMPUS_DRIVE",
          instituteId: drive.instituteId,
          driveName: drive.title,
          status: "SOURCED",
          createdAt: nowIso,
          updatedAt: nowIso,
        });
        importedCount++;
      }

      // 2. Register for drive if not already registered
      const [existingReg] = await db
        .select()
        .from(campusRegistrations)
        .where(
          and(
            eq(campusRegistrations.campusDriveId, driveId),
            eq(campusRegistrations.candidateId, targetCandId),
          ),
        )
        .limit(1);

      if (!existingReg) {
        await db.insert(campusRegistrations).values({
          id: crypto.randomUUID(),
          campusDriveId: driveId,
          candidateId: targetCandId,
          interviewStatus: "REGISTERED",
          joiningStatus: "PENDING",
          createdAt: nowIso,
          updatedAt: nowIso,
        });
        registeredCount++;
      } else {
        skippedCount++;
      }
    }

    await AuditService.record(db, {
      actorUserId: authContext.userId,
      actorRole: authContext.role,
      action: "CAMPUS_ROSTER_IMPORTED",
      entityType: "CAMPUS_DRIVE",
      entityId: driveId,
      reason: `Bulk roster import: ${importedCount} candidates created, ${registeredCount} registered for drive, ${skippedCount} skipped`,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      afterState: { driveId, importedCount, registeredCount, skippedCount },
    });

    return {
      driveId,
      importedCount,
      registeredCount,
      skippedCount,
    };
  }
}
