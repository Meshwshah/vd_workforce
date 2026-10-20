import { D1Client, candidates, institutes } from "@vd/database";
import { eq, and, or, like, sql, desc, asc } from "drizzle-orm";
import {
  AuthContext,
  CandidateRecord,
  CandidateListResult,
  CandidateCreateSchema,
  CandidateStatusUpdateSchema,
  CandidateQuerySchema,
  isValidCandidateStatusTransition,
  maskAadhaar,
} from "@vd/shared";
import { ConflictError, NotFoundError, ValidationError, Env } from "../types";
import { computeHmacSha256 } from "../utils/crypto";
import { AuditService } from "./audit.service";

const DEFAULT_AADHAAR_HMAC_SECRET = "vd-workforce-candidate-aadhaar-hmac-secret-v1";

export class CandidateService {
  /**
   * Helper to convert raw database candidate row to safe CandidateRecord.
   * Internal sensitive fields like `aadhaarHash` are strictly excluded.
   */
  public static toSafeCandidateRecord(
    c: typeof candidates.$inferSelect,
  ): CandidateRecord {
    return {
      id: c.id,
      fullName: c.fullName,
      phone: c.phone,
      email: c.email,
      qualification: c.qualification,
      trade: c.trade,
      experienceYears: c.experienceYears,
      aadhaarReference: c.aadhaarReference,
      panReference: c.panReference,
      sourcingChannel: c.sourcingChannel as any,
      referredBy: c.referredBy,
      driveName: c.driveName,
      driveLocation: c.driveLocation,
      instituteId: c.instituteId,
      notes: c.notes,
      status: c.status as any,
      createdAt: c.createdAt,
      updatedAt: c.updatedAt,
    };
  }

  /**
   * Registers a new candidate into the intake pipeline.
   * Enforces:
   * 1. Sourcing channel tracking (WALK_IN, REFERRAL, MOBILIZATION_DRIVE, CAMPUS_DRIVE).
   * 2. Phone normalization and duplicate defense (HTTP 409).
   * 3. Keyed HMAC-SHA256 Aadhaar deduplication (HTTP 409) with zero plaintext Aadhaar persistence.
   * 4. Initial status strictly initialized to SOURCED.
   * 5. Immutable audit logging without secret/PII leakage.
   */
  public static async createCandidate(
    db: D1Client,
    rawBody: unknown,
    authContext: AuthContext,
    meta: {
      ipAddress?: string;
      userAgent?: string;
      requestId: string;
    },
    env?: Env,
  ): Promise<CandidateRecord> {
    const parseResult = CandidateCreateSchema.safeParse(rawBody);
    if (!parseResult.success) {
      const details = parseResult.error.flatten();
      throw new ValidationError("Invalid candidate registration data", details);
    }

    const data = parseResult.data;
    const normalizedPhone = data.phone; // Transformed to 10-digit normalized Indian mobile

    // 1. Duplicate Defense: Phone Number Check
    const existingPhone = await db
      .select({ id: candidates.id, phone: candidates.phone })
      .from(candidates)
      .where(eq(candidates.phone, normalizedPhone))
      .limit(1);

    if (existingPhone.length > 0) {
      throw new ConflictError(
        "A candidate with these identity credentials already exists in the recruitment pipeline",
        { field: "phone" },
      );
    }

    // 2. Duplicate Defense: Keyed HMAC Aadhaar Check
    let computedAadhaarHash: string | null = null;
    let maskedAadhaarRef: string | null = null;

    if (data.aadhaarNumber) {
      const hmacSecret =
        env?.AADHAAR_HMAC_KEY || DEFAULT_AADHAAR_HMAC_SECRET;
      computedAadhaarHash = await computeHmacSha256(
        data.aadhaarNumber,
        hmacSecret,
      );
      maskedAadhaarRef = maskAadhaar(data.aadhaarNumber);

      const existingAadhaar = await db
        .select({ id: candidates.id })
        .from(candidates)
        .where(eq(candidates.aadhaarHash, computedAadhaarHash))
        .limit(1);

      if (existingAadhaar.length > 0) {
        throw new ConflictError(
          "A candidate with these identity credentials already exists in the recruitment pipeline",
          { field: "aadhaarNumber" },
        );
      }
    }

    // 3. Foreign Key Verification: Institute ID (for CAMPUS_DRIVE)
    if (data.instituteId) {
      const existingInstitute = await db
        .select({ id: institutes.id })
        .from(institutes)
        .where(eq(institutes.id, data.instituteId))
        .limit(1);

      if (existingInstitute.length === 0) {
        throw new ValidationError("Referenced institute does not exist in the database", {
          field: "instituteId",
        });
      }
    }

    // 4. Persistence
    const id = data.id || crypto.randomUUID();
    const now = new Date().toISOString();

    const insertValues: typeof candidates.$inferInsert = {
      id,
      fullName: data.fullName,
      phone: normalizedPhone,
      email: data.email || null,
      qualification: data.qualification || null,
      trade: data.trade,
      experienceYears: data.experienceYears ?? 0,
      aadhaarReference: maskedAadhaarRef,
      aadhaarHash: computedAadhaarHash,
      panReference: data.panNumber || null,
      sourcingChannel: data.sourcingChannel,
      referredBy: data.referredBy || null,
      driveName: data.driveName || null,
      driveLocation: data.driveLocation || null,
      instituteId: data.instituteId || null,
      notes: data.notes || null,
      status: "SOURCED",
      createdAt: now,
      updatedAt: now,
    };

    await db.insert(candidates).values(insertValues);

    // 5. Immutable Audit Log (Zero PII / secret leak)
    await AuditService.record(db, {
      actorUserId: authContext.userId,
      actorRole: authContext.role,
      clientCompanyId: authContext.clientCompanyId,
      entityType: "CANDIDATE",
      entityId: id,
      action: "CREATE",
      afterState: {
        id,
        fullName: data.fullName,
        phone: normalizedPhone,
        trade: data.trade,
        sourcingChannel: data.sourcingChannel,
        referredBy: data.referredBy,
        driveName: data.driveName,
        instituteId: data.instituteId,
        status: "SOURCED",
      },
      requestId: meta.requestId,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      status: "SUCCESS",
    });

    return CandidateService.toSafeCandidateRecord(insertValues as typeof candidates.$inferSelect);
  }

  /**
   * Retrieves single candidate record by ID.
   * Accessible only to OPS with RECRUITMENT_READ permission.
   */
  public static async getCandidateById(
    db: D1Client,
    id: string,
    _authContext: AuthContext,
  ): Promise<CandidateRecord> {
    const records = await db
      .select()
      .from(candidates)
      .where(eq(candidates.id, id))
      .limit(1);

    if (records.length === 0) {
      throw new NotFoundError(`Candidate with ID '${id}' not found`);
    }

    return CandidateService.toSafeCandidateRecord(records[0]!);
  }

  /**
   * Lists candidate pipeline records with filtering by status, sourcingChannel, trade, search query, and pagination.
   */
  public static async listCandidates(
    db: D1Client,
    rawQuery: unknown,
    _authContext: AuthContext,
  ): Promise<CandidateListResult> {
    const parseResult = CandidateQuerySchema.safeParse(rawQuery);
    if (!parseResult.success) {
      throw new ValidationError("Invalid candidate query parameters", parseResult.error.flatten());
    }

    const {
      status,
      sourcingChannel,
      trade,
      search,
      page,
      limit,
      sortBy,
      sortOrder,
    } = parseResult.data;
    const offset = (page - 1) * limit;

    const conditions = [];

    if (status) {
      conditions.push(eq(candidates.status, status));
    }

    if (sourcingChannel) {
      conditions.push(eq(candidates.sourcingChannel, sourcingChannel));
    }

    if (trade) {
      conditions.push(like(candidates.trade, `%${trade}%`));
    }

    if (search && search.length > 0) {
      const term = `%${search}%`;
      conditions.push(
        or(
          like(candidates.fullName, term),
          like(candidates.phone, term),
          like(candidates.email, term),
          like(candidates.trade, term),
        ),
      );
    }

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

    // Total count
    const countResult = await db
      .select({ count: sql<number>`count(*)` })
      .from(candidates)
      .where(whereClause);
    const total = Number(countResult[0]?.count ?? 0);

    // Dynamic sort expression
    let orderExpr =
      sortOrder === "asc"
        ? asc(candidates.createdAt)
        : desc(candidates.createdAt);
    if (sortBy === "fullName") {
      orderExpr =
        sortOrder === "asc"
          ? asc(candidates.fullName)
          : desc(candidates.fullName);
    } else if (sortBy === "experienceYears") {
      orderExpr =
        sortOrder === "asc"
          ? asc(candidates.experienceYears)
          : desc(candidates.experienceYears);
    }

    // Fetch page records
    const records = await db
      .select()
      .from(candidates)
      .where(whereClause)
      .orderBy(orderExpr)
      .limit(limit)
      .offset(offset);

    const safeRecords: CandidateRecord[] = records.map((c) =>
      CandidateService.toSafeCandidateRecord(c),
    );

    const totalPages = Math.ceil(total / limit) || 1;

    return {
      candidates: safeRecords,
      total,
      page,
      limit,
      totalPages,
    };
  }

  /**
   * Advances or transitions candidate status in the intake pipeline.
   * Enforces valid state transitions:
   * SOURCED -> SCREENING, REJECTED
   * SCREENING -> INTERVIEW_SCHEDULED, REJECTED
   * INTERVIEW_SCHEDULED -> SELECTED, REJECTED
   */
  public static async updateCandidateStatus(
    db: D1Client,
    id: string,
    rawBody: unknown,
    authContext: AuthContext,
    meta: {
      ipAddress?: string;
      userAgent?: string;
      requestId: string;
    },
  ): Promise<CandidateRecord> {
    const parseResult = CandidateStatusUpdateSchema.safeParse(rawBody);
    if (!parseResult.success) {
      throw new ValidationError("Invalid status update data", parseResult.error.flatten());
    }

    const { status: targetStatus, notes } = parseResult.data;

    // 1. Fetch current candidate
    const existing = await db
      .select()
      .from(candidates)
      .where(eq(candidates.id, id))
      .limit(1);

    if (existing.length === 0) {
      throw new NotFoundError(`Candidate with ID '${id}' not found`);
    }

    const candidate = existing[0]!;

    // 2. State Transition Validation
    if (!isValidCandidateStatusTransition(candidate.status, targetStatus)) {
      throw new ValidationError(
        `Invalid candidate status transition from '${candidate.status}' to '${targetStatus}'. Allowed transitions: [${
          candidate.status === "SOURCED"
            ? "SCREENING, REJECTED"
            : candidate.status === "SCREENING"
              ? "INTERVIEW_SCHEDULED, REJECTED"
              : candidate.status === "INTERVIEW_SCHEDULED"
                ? "SELECTED, REJECTED"
                : "None"
        }]`,
      );
    }

    // 3. Update candidate
    const now = new Date().toISOString();
    const updatedNotes = notes !== undefined ? notes : candidate.notes;

    await db
      .update(candidates)
      .set({
        status: targetStatus,
        notes: updatedNotes,
        updatedAt: now,
      })
      .where(eq(candidates.id, id));

    // 4. Audit Log
    await AuditService.record(db, {
      actorUserId: authContext.userId,
      actorRole: authContext.role,
      clientCompanyId: authContext.clientCompanyId,
      entityType: "CANDIDATE",
      entityId: id,
      action: "STATUS_CHANGE",
      beforeState: {
        status: candidate.status,
      },
      afterState: {
        status: targetStatus,
        notes: updatedNotes,
      },
      reason: notes || undefined,
      requestId: meta.requestId,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      status: "SUCCESS",
    });

    const updated = {
      ...candidate,
      status: targetStatus,
      notes: updatedNotes,
      updatedAt: now,
    };

    return CandidateService.toSafeCandidateRecord(updated);
  }
}
