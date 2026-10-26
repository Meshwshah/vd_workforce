import {
  D1Client,
  candidates,
  candidateOnboarding,
  employees,
  campusRegistrations,
} from "@vd/database";
import { eq, desc } from "drizzle-orm";
import {
  AuthContext,
  CandidateOnboardingRecord,
  CandidateOnboardingStartSchema,
  OnboardingChecklistUpdateSchema,
  OnboardingApproveSchema,
  EmployeeMasterCreationResult,
  OnboardingOverview,
  maskBankAccount,
} from "@vd/shared";
import { ConflictError, NotFoundError, ValidationError } from "../types";
import { AuditService } from "./audit.service";

export class OnboardingService {
  /**
   * Helper to convert raw onboarding database row to safe CandidateOnboardingRecord.
   * Bank account is masked for security defense.
   */
  public static toSafeOnboardingRecord(
    row: typeof candidateOnboarding.$inferSelect,
    candidateDetails?: {
      fullName: string;
      phone: string;
      trade: string;
    },
  ): CandidateOnboardingRecord {
    return {
      id: row.id,
      candidateId: row.candidateId,
      candidateName: candidateDetails?.fullName,
      candidatePhone: candidateDetails?.phone,
      candidateTrade: candidateDetails?.trade,
      status: row.status as any,
      initiatedByUserId: row.initiatedByUserId,
      reviewedByUserId: row.reviewedByUserId,
      reviewNotes: row.reviewNotes,
      joiningDate: row.joiningDate,
      reportingLocation: row.reportingLocation,
      emergencyContactName: row.emergencyContactName,
      emergencyContactPhone: row.emergencyContactPhone,
      emergencyContactRelation: row.emergencyContactRelation,
      bankAccountNumber: row.bankAccountNumber
        ? maskBankAccount(row.bankAccountNumber)
        : null,
      bankIfscCode: row.bankIfscCode,
      bankName: row.bankName,
      uanNumber: row.uanNumber,
      esicNumber: row.esicNumber,
      checklist: {
        identityVerified: Boolean(row.identityVerified),
        addressProofVerified: Boolean(row.addressProofVerified),
        bankDetailsVerified: Boolean(row.bankDetailsVerified),
        statutoryFormsSigned: Boolean(row.statutoryFormsSigned),
        medicalFitnessVerified: Boolean(row.medicalFitnessVerified),
        joiningKitIssued: Boolean(row.joiningKitIssued),
      },
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }

  /**
   * Starts the formal onboarding workflow for a SELECTED candidate.
   * Advances candidate status to ONBOARDING.
   */
  public static async startOnboarding(
    db: D1Client,
    candidateId: string,
    rawBody: unknown,
    authContext: AuthContext,
    meta: {
      ipAddress?: string;
      userAgent?: string;
      requestId: string;
    },
  ): Promise<CandidateOnboardingRecord> {
    // 1. Verify candidate exists
    const candidateRows = await db
      .select()
      .from(candidates)
      .where(eq(candidates.id, candidateId))
      .limit(1);

    if (candidateRows.length === 0) {
      throw new NotFoundError(`Candidate with ID '${candidateId}' not found`);
    }

    const candidate = candidateRows[0]!;

    // 2. Duplicate Prevention: Check if onboarding already exists
    const existingOnboarding = await db
      .select({ id: candidateOnboarding.id })
      .from(candidateOnboarding)
      .where(eq(candidateOnboarding.candidateId, candidateId))
      .limit(1);

    if (existingOnboarding.length > 0) {
      throw new ConflictError(
        `Onboarding record already exists for candidate '${candidateId}'`,
      );
    }

    // 3. Eligibility Guard: Only SELECTED candidates may enter onboarding
    if (candidate.status !== "SELECTED") {
      throw new ValidationError(
        `Candidate is not eligible for onboarding. Current status is '${candidate.status}', but must be 'SELECTED'.`,
      );
    }

    // 4. Validate payload
    const parseResult = CandidateOnboardingStartSchema.safeParse(rawBody);
    if (!parseResult.success) {
      throw new ValidationError(
        "Invalid onboarding initiation data",
        parseResult.error.flatten(),
      );
    }

    const data = parseResult.data;
    const onboardingId = crypto.randomUUID();
    const now = new Date().toISOString();

    // 5. Insert onboarding row
    await db.insert(candidateOnboarding).values({
      id: onboardingId,
      candidateId,
      status: "INITIATED",
      initiatedByUserId: authContext.userId,
      joiningDate: data.joiningDate,
      reportingLocation: data.reportingLocation,
      emergencyContactName: data.emergencyContactName || null,
      emergencyContactPhone: data.emergencyContactPhone || null,
      emergencyContactRelation: data.emergencyContactRelation || null,
      bankAccountNumber: data.bankAccountNumber || null,
      bankIfscCode: data.bankIfscCode || null,
      bankName: data.bankName || null,
      uanNumber: data.uanNumber || null,
      esicNumber: data.esicNumber || null,
      identityVerified: 0,
      addressProofVerified: 0,
      bankDetailsVerified: 0,
      statutoryFormsSigned: 0,
      medicalFitnessVerified: 0,
      joiningKitIssued: 0,
      createdAt: now,
      updatedAt: now,
    });

    // 6. Advance candidate status to ONBOARDING
    await db
      .update(candidates)
      .set({
        status: "ONBOARDING",
        updatedAt: now,
      })
      .where(eq(candidates.id, candidateId));

    // 7. Audit log
    await AuditService.record(db, {
      actorUserId: authContext.userId,
      actorRole: authContext.role,
      clientCompanyId: authContext.clientCompanyId,
      action: "ONBOARDING_INITIATED",
      entityType: "CANDIDATE_ONBOARDING",
      entityId: onboardingId,
      afterState: {
        candidateId,
        status: "INITIATED",
        joiningDate: data.joiningDate,
        reportingLocation: data.reportingLocation,
      },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      requestId: meta.requestId,
      status: "SUCCESS",
    });

    return {
      id: onboardingId,
      candidateId,
      candidateName: candidate.fullName,
      candidatePhone: candidate.phone,
      candidateTrade: candidate.trade,
      status: "INITIATED",
      initiatedByUserId: authContext.userId,
      reviewedByUserId: null,
      reviewNotes: null,
      joiningDate: data.joiningDate,
      reportingLocation: data.reportingLocation,
      emergencyContactName: data.emergencyContactName || null,
      emergencyContactPhone: data.emergencyContactPhone || null,
      emergencyContactRelation: data.emergencyContactRelation || null,
      bankAccountNumber: data.bankAccountNumber
        ? maskBankAccount(data.bankAccountNumber)
        : null,
      bankIfscCode: data.bankIfscCode || null,
      bankName: data.bankName || null,
      uanNumber: data.uanNumber || null,
      esicNumber: data.esicNumber || null,
      checklist: {
        identityVerified: false,
        addressProofVerified: false,
        bankDetailsVerified: false,
        statutoryFormsSigned: false,
        medicalFitnessVerified: false,
        joiningKitIssued: false,
      },
      createdAt: now,
      updatedAt: now,
    };
  }

  /**
   * Retrieves onboarding record and verification checklist for a candidate.
   */
  public static async getOnboardingByCandidate(
    db: D1Client,
    candidateId: string,
    _authContext: AuthContext,
  ): Promise<CandidateOnboardingRecord> {
    const candidateRows = await db
      .select({
        fullName: candidates.fullName,
        phone: candidates.phone,
        trade: candidates.trade,
      })
      .from(candidates)
      .where(eq(candidates.id, candidateId))
      .limit(1);

    if (candidateRows.length === 0) {
      throw new NotFoundError(`Candidate with ID '${candidateId}' not found`);
    }

    const onboardingRows = await db
      .select()
      .from(candidateOnboarding)
      .where(eq(candidateOnboarding.candidateId, candidateId))
      .limit(1);

    if (onboardingRows.length === 0) {
      throw new NotFoundError(
        `Onboarding record not found for candidate '${candidateId}'`,
      );
    }

    return this.toSafeOnboardingRecord(onboardingRows[0]!, candidateRows[0]!);
  }

  /**
   * Updates verification checklist items for a candidate in onboarding.
   */
  public static async updateChecklist(
    db: D1Client,
    candidateId: string,
    rawBody: unknown,
    authContext: AuthContext,
    meta: {
      ipAddress?: string;
      userAgent?: string;
      requestId: string;
    },
  ): Promise<CandidateOnboardingRecord> {
    const onboardingRows = await db
      .select()
      .from(candidateOnboarding)
      .where(eq(candidateOnboarding.candidateId, candidateId))
      .limit(1);

    if (onboardingRows.length === 0) {
      throw new NotFoundError(
        `Onboarding record not found for candidate '${candidateId}'`,
      );
    }

    const current = onboardingRows[0]!;

    if (current.status === "COMPLETED") {
      throw new ValidationError(
        "Cannot modify checklist on an already completed/hired onboarding record",
      );
    }

    const parseResult = OnboardingChecklistUpdateSchema.safeParse(rawBody);
    if (!parseResult.success) {
      throw new ValidationError(
        "Invalid checklist update data",
        parseResult.error.flatten(),
      );
    }

    const updates = parseResult.data;
    const now = new Date().toISOString();

    const identityVerified =
      updates.identityVerified !== undefined
        ? updates.identityVerified
          ? 1
          : 0
        : current.identityVerified;
    const addressProofVerified =
      updates.addressProofVerified !== undefined
        ? updates.addressProofVerified
          ? 1
          : 0
        : current.addressProofVerified;
    const bankDetailsVerified =
      updates.bankDetailsVerified !== undefined
        ? updates.bankDetailsVerified
          ? 1
          : 0
        : current.bankDetailsVerified;
    const statutoryFormsSigned =
      updates.statutoryFormsSigned !== undefined
        ? updates.statutoryFormsSigned
          ? 1
          : 0
        : current.statutoryFormsSigned;
    const medicalFitnessVerified =
      updates.medicalFitnessVerified !== undefined
        ? updates.medicalFitnessVerified
          ? 1
          : 0
        : current.medicalFitnessVerified;
    const joiningKitIssued =
      updates.joiningKitIssued !== undefined
        ? updates.joiningKitIssued
          ? 1
          : 0
        : current.joiningKitIssued;

    // Transition from INITIATED to IN_PROGRESS if verification begins
    const nextStatus =
      current.status === "INITIATED" ? "IN_PROGRESS" : current.status;

    await db
      .update(candidateOnboarding)
      .set({
        identityVerified,
        addressProofVerified,
        bankDetailsVerified,
        statutoryFormsSigned,
        medicalFitnessVerified,
        joiningKitIssued,
        status: nextStatus,
        updatedAt: now,
      })
      .where(eq(candidateOnboarding.id, current.id));

    // Audit log
    await AuditService.record(db, {
      actorUserId: authContext.userId,
      actorRole: authContext.role,
      clientCompanyId: authContext.clientCompanyId,
      action: "ONBOARDING_CHECKLIST_UPDATED",
      entityType: "CANDIDATE_ONBOARDING",
      entityId: current.id,
      afterState: {
        candidateId,
        identityVerified: Boolean(identityVerified),
        addressProofVerified: Boolean(addressProofVerified),
        bankDetailsVerified: Boolean(bankDetailsVerified),
        statutoryFormsSigned: Boolean(statutoryFormsSigned),
        medicalFitnessVerified: Boolean(medicalFitnessVerified),
        joiningKitIssued: Boolean(joiningKitIssued),
      },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      requestId: meta.requestId,
      status: "SUCCESS",
    });

    const updatedRow = {
      ...current,
      identityVerified,
      addressProofVerified,
      bankDetailsVerified,
      statutoryFormsSigned,
      medicalFitnessVerified,
      joiningKitIssued,
      status: nextStatus,
      updatedAt: now,
    };

    return this.toSafeOnboardingRecord(updatedRow);
  }

  /**
   * Approves onboarding after verifying that all statutory checklist items are complete.
   */
  public static async approveOnboarding(
    db: D1Client,
    candidateId: string,
    rawBody: unknown,
    authContext: AuthContext,
    meta: {
      ipAddress?: string;
      userAgent?: string;
      requestId: string;
    },
  ): Promise<CandidateOnboardingRecord> {
    const onboardingRows = await db
      .select()
      .from(candidateOnboarding)
      .where(eq(candidateOnboarding.candidateId, candidateId))
      .limit(1);

    if (onboardingRows.length === 0) {
      throw new NotFoundError(
        `Onboarding record not found for candidate '${candidateId}'`,
      );
    }

    const current = onboardingRows[0]!;

    if (current.status === "COMPLETED") {
      throw new ValidationError(
        "Onboarding has already been approved and finalized as an Employee Master",
      );
    }

    // Strict validation: ALL 6 checklist items must be verified before approval
    const checklistComplete =
      current.identityVerified === 1 &&
      current.addressProofVerified === 1 &&
      current.bankDetailsVerified === 1 &&
      current.statutoryFormsSigned === 1 &&
      current.medicalFitnessVerified === 1 &&
      current.joiningKitIssued === 1;

    if (!checklistComplete) {
      throw new ValidationError(
        "Cannot approve onboarding: All 6 checklist items (Identity, Address, Bank Details, Statutory Forms, Medical Fitness, Joining Kit) must be verified first.",
      );
    }

    const parseResult = OnboardingApproveSchema.safeParse(rawBody);
    const reviewNotes = parseResult.success
      ? parseResult.data.reviewNotes || null
      : null;

    const now = new Date().toISOString();

    await db
      .update(candidateOnboarding)
      .set({
        status: "APPROVED",
        reviewedByUserId: authContext.userId,
        reviewNotes,
        updatedAt: now,
      })
      .where(eq(candidateOnboarding.id, current.id));

    // Audit log
    await AuditService.record(db, {
      actorUserId: authContext.userId,
      actorRole: authContext.role,
      clientCompanyId: authContext.clientCompanyId,
      action: "ONBOARDING_APPROVED",
      entityType: "CANDIDATE_ONBOARDING",
      entityId: current.id,
      afterState: {
        candidateId,
        status: "APPROVED",
        reviewedByUserId: authContext.userId,
        reviewNotes,
      },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      requestId: meta.requestId,
      status: "SUCCESS",
    });

    const updatedRow = {
      ...current,
      status: "APPROVED",
      reviewedByUserId: authContext.userId,
      reviewNotes,
      updatedAt: now,
    };

    return this.toSafeOnboardingRecord(updatedRow);
  }

  /**
   * Finalizes approved onboarding by creating the lifelong Employee Master record in `employees`.
   *
   * NON-NEGOTIABLE ARCHITECTURAL INVARIANTS:
   * 1. The `employees` table NEVER contains `client_company_id`.
   * 2. Client deployments belong strictly in `deployments` (Phase 4 / Day 15+).
   * 3. Candidate must be in approved onboarding.
   * 4. Duplicate conversions are rejected with HTTP 409 Conflict.
   */
  public static async convertToEmployeeMaster(
    db: D1Client,
    candidateId: string,
    authContext: AuthContext,
    meta: {
      ipAddress?: string;
      userAgent?: string;
      requestId: string;
    },
  ): Promise<EmployeeMasterCreationResult> {
    // 1. Fetch candidate
    const candidateRows = await db
      .select()
      .from(candidates)
      .where(eq(candidates.id, candidateId))
      .limit(1);

    if (candidateRows.length === 0) {
      throw new NotFoundError(`Candidate with ID '${candidateId}' not found`);
    }

    const candidate = candidateRows[0]!;

    // 2. Fetch onboarding record
    const onboardingRows = await db
      .select()
      .from(candidateOnboarding)
      .where(eq(candidateOnboarding.candidateId, candidateId))
      .limit(1);

    if (onboardingRows.length === 0) {
      throw new NotFoundError(
        `Onboarding record not found for candidate '${candidateId}'. Candidate must undergo onboarding before becoming an employee.`,
      );
    }

    const onboarding = onboardingRows[0]!;

    // 3. Status Guard: Must be APPROVED
    if (onboarding.status !== "APPROVED") {
      throw new ValidationError(
        `Cannot create Employee Master: Onboarding status is '${onboarding.status}', but must be 'APPROVED'.`,
      );
    }

    // 4. Duplicate Check: Ensure candidate does not already have an Employee Master record
    const existingEmployeeRows = await db
      .select({
        id: employees.id,
        employeeCode: employees.employeeCode,
      })
      .from(employees)
      .where(eq(employees.candidateId, candidateId))
      .limit(1);

    if (existingEmployeeRows.length > 0) {
      throw new ConflictError(
        `Candidate '${candidateId}' has already been converted to Employee Master '${existingEmployeeRows[0]!.employeeCode}'. Duplicate employee creation prevented.`,
      );
    }

    // 5. Generate unique sequential employee code: VDWF-{YEAR}-{SEQUENCE}
    const currentYear = new Date().getFullYear();
    const allEmployeesCount = await db
      .select({ id: employees.id })
      .from(employees);
    const nextSeq = String(allEmployeesCount.length + 1).padStart(4, "0");
    const employeeCode = `VDWF-${currentYear}-${nextSeq}`;

    const employeeId = crypto.randomUUID();
    const now = new Date().toISOString();

    // 6. Insert lifelong Employee Master record
    // NOTICE: Zero client_company_id - strictly preserved lifelong invariant!
    await db.insert(employees).values({
      id: employeeId,
      employeeCode,
      candidateId,
      fullName: candidate.fullName,
      phone: candidate.phone,
      email: candidate.email || null,
      qualification: candidate.qualification || null,
      trade: candidate.trade,
      experienceYears: candidate.experienceYears,
      aadhaarReference: candidate.aadhaarReference || null,
      panReference: candidate.panReference || null,
      bankAccountNumber: onboarding.bankAccountNumber || null,
      bankIfscCode: onboarding.bankIfscCode || null,
      bankName: onboarding.bankName || null,
      uanReference: onboarding.uanNumber || null,
      esicReference: onboarding.esicNumber || null,
      employmentStatus: "ACTIVE",
      createdAt: now,
      updatedAt: now,
    });

    // 7. Update onboarding record to COMPLETED
    await db
      .update(candidateOnboarding)
      .set({
        status: "COMPLETED",
        updatedAt: now,
      })
      .where(eq(candidateOnboarding.id, onboarding.id));

    // 8. Update candidate status to HIRED
    await db
      .update(candidates)
      .set({
        status: "HIRED",
        updatedAt: now,
      })
      .where(eq(candidates.id, candidateId));

    // 8.1 Cross-portal sync: If candidate was from campus drive, advance joiningStatus to JOINED
    await db
      .update(campusRegistrations)
      .set({
        joiningStatus: "JOINED",
        updatedAt: now,
      })
      .where(eq(campusRegistrations.candidateId, candidateId));

    // 9. Audit log
    await AuditService.record(db, {
      actorUserId: authContext.userId,
      actorRole: authContext.role,
      clientCompanyId: authContext.clientCompanyId,
      action: "EMPLOYEE_CREATED",
      entityType: "EMPLOYEE",
      entityId: employeeId,
      afterState: {
        employeeId,
        employeeCode,
        candidateId,
        fullName: candidate.fullName,
        trade: candidate.trade,
        employmentStatus: "ACTIVE",
      },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      requestId: meta.requestId,
      status: "SUCCESS",
    });

    return {
      employeeId,
      employeeCode,
      candidateId,
      fullName: candidate.fullName,
      phone: candidate.phone,
      trade: candidate.trade,
      employmentStatus: "ACTIVE",
      createdAt: now,
    };
  }

  /**
   * Retrieves high-level onboarding pipeline metrics and recent records.
   */
  public static async getOnboardingOverview(
    db: D1Client,
    _authContext: AuthContext,
  ): Promise<OnboardingOverview> {
    const allRecords = await db
      .select({
        onboarding: candidateOnboarding,
        candidateName: candidates.fullName,
        candidatePhone: candidates.phone,
        candidateTrade: candidates.trade,
      })
      .from(candidateOnboarding)
      .leftJoin(candidates, eq(candidateOnboarding.candidateId, candidates.id))
      .orderBy(desc(candidateOnboarding.createdAt));

    const counts = {
      totalOnboarding: allRecords.length,
      initiatedCount: 0,
      inProgressCount: 0,
      approvedCount: 0,
      completedCount: 0,
      rejectedCount: 0,
    };

    for (const r of allRecords) {
      switch (r.onboarding.status) {
        case "INITIATED":
          counts.initiatedCount++;
          break;
        case "IN_PROGRESS":
          counts.inProgressCount++;
          break;
        case "APPROVED":
          counts.approvedCount++;
          break;
        case "COMPLETED":
          counts.completedCount++;
          break;
        case "REJECTED":
          counts.rejectedCount++;
          break;
      }
    }

    const recentOnboarding = allRecords.slice(0, 10).map((r) =>
      this.toSafeOnboardingRecord(r.onboarding, {
        fullName: r.candidateName || "Unknown",
        phone: r.candidatePhone || "",
        trade: r.candidateTrade || "",
      }),
    );

    return {
      ...counts,
      recentOnboarding,
    };
  }
}
