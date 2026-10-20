import {
  D1Client,
  candidates,
  candidateAssessments,
  candidateInterviews,
  users,
} from "@vd/database";
import { eq, and, desc } from "drizzle-orm";
import {
  AuthContext,
  CandidateAssessmentRecord,
  CandidateInterviewRecord,
  CandidateAssessmentCreateSchema,
  CandidateInterviewCreateSchema,
  CandidateInterviewUpdateSchema,
  calculateAssessmentTotalScore,
  RecruitmentOverview,
} from "@vd/shared";
import { NotFoundError, ValidationError } from "../types";
import { AuditService } from "./audit.service";

export class AssessmentService {
  /**
   * Helper to map a database assessment row to a safe CandidateAssessmentRecord.
   */
  public static toSafeAssessmentRecord(
    row: typeof candidateAssessments.$inferSelect,
  ): CandidateAssessmentRecord {
    return {
      id: row.id,
      candidateId: row.candidateId,
      assessorUserId: row.assessorUserId,
      trade: row.trade,
      assessmentDate: row.assessmentDate,
      technicalKnowledgeScore: row.technicalKnowledgeScore,
      practicalSkillScore: row.practicalSkillScore,
      safetyAwarenessScore: row.safetyAwarenessScore,
      reliabilityAttitudeScore: row.reliabilityAttitudeScore,
      totalScore: row.totalScore,
      outcome: row.outcome as any,
      notes: row.notes,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }

  /**
   * Helper to map a database interview row to a safe CandidateInterviewRecord.
   */
  public static toSafeInterviewRecord(
    row: typeof candidateInterviews.$inferSelect,
    interviewerName?: string | null,
  ): CandidateInterviewRecord {
    return {
      id: row.id,
      candidateId: row.candidateId,
      assessmentId: row.assessmentId,
      interviewerUserId: row.interviewerUserId,
      interviewerName: interviewerName || null,
      interviewType: row.interviewType as any,
      scheduledAt: row.scheduledAt,
      status: row.status as any,
      outcome: row.outcome as any,
      feedback: row.feedback,
      rating: row.rating,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }

  /**
   * Creates a structured trade competency assessment for a candidate.
   * Total score is derived strictly on the server from validated criterion scores.
   * Preserves full history by creating a new assessment record.
   */
  public static async createAssessment(
    db: D1Client,
    candidateId: string,
    rawBody: unknown,
    authContext: AuthContext,
    meta: {
      ipAddress?: string;
      userAgent?: string;
      requestId: string;
    },
  ): Promise<CandidateAssessmentRecord> {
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

    // 2. Reject assessments on terminal candidates
    if (candidate.status === "REJECTED") {
      throw new ValidationError(
        "Cannot create screening assessments for a disqualified/rejected candidate",
      );
    }
    if (candidate.status === "HIRED") {
      throw new ValidationError(
        "Cannot create screening assessments for a candidate who is already hired",
      );
    }

    // 3. Validate score payload
    const parseResult = CandidateAssessmentCreateSchema.safeParse(rawBody);
    if (!parseResult.success) {
      throw new ValidationError(
        "Invalid candidate assessment data",
        parseResult.error.flatten(),
      );
    }

    const data = parseResult.data;

    // 4. Server-calculated total score
    const totalScore = calculateAssessmentTotalScore({
      technicalKnowledgeScore: data.technicalKnowledgeScore,
      practicalSkillScore: data.practicalSkillScore,
      safetyAwarenessScore: data.safetyAwarenessScore,
      reliabilityAttitudeScore: data.reliabilityAttitudeScore,
    });

    const assessmentId = crypto.randomUUID();
    const now = new Date().toISOString();

    // 5. Insert assessment record
    await db.insert(candidateAssessments).values({
      id: assessmentId,
      candidateId,
      assessorUserId: authContext.userId,
      trade: data.trade,
      assessmentDate: data.assessmentDate,
      technicalKnowledgeScore: data.technicalKnowledgeScore,
      practicalSkillScore: data.practicalSkillScore,
      safetyAwarenessScore: data.safetyAwarenessScore,
      reliabilityAttitudeScore: data.reliabilityAttitudeScore,
      totalScore,
      outcome: data.outcome,
      notes: data.notes || null,
      createdAt: now,
      updatedAt: now,
    });

    // 6. If candidate is in SOURCED, advance status to SCREENING
    if (candidate.status === "SOURCED") {
      await db
        .update(candidates)
        .set({
          status: "SCREENING",
          updatedAt: now,
        })
        .where(eq(candidates.id, candidateId));
    }

    // 7. Audit log
    await AuditService.record(db, {
      actorUserId: authContext.userId,
      actorRole: authContext.role,
      clientCompanyId: authContext.clientCompanyId,
      action: "ASSESSMENT_CREATED",
      entityType: "CANDIDATE_ASSESSMENT",
      entityId: assessmentId,
      afterState: {
        candidateId,
        trade: data.trade,
        totalScore,
        outcome: data.outcome,
      },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      requestId: meta.requestId,
      status: "SUCCESS",
    });

    return {
      id: assessmentId,
      candidateId,
      assessorUserId: authContext.userId,
      trade: data.trade,
      assessmentDate: data.assessmentDate,
      technicalKnowledgeScore: data.technicalKnowledgeScore,
      practicalSkillScore: data.practicalSkillScore,
      safetyAwarenessScore: data.safetyAwarenessScore,
      reliabilityAttitudeScore: data.reliabilityAttitudeScore,
      totalScore,
      outcome: data.outcome,
      notes: data.notes || null,
      createdAt: now,
      updatedAt: now,
    };
  }

  /**
   * Lists all assessment records for a candidate, ordered chronologically.
   */
  public static async listAssessmentsByCandidate(
    db: D1Client,
    candidateId: string,
    _authContext: AuthContext,
  ): Promise<CandidateAssessmentRecord[]> {
    const candidateRows = await db
      .select({ id: candidates.id })
      .from(candidates)
      .where(eq(candidates.id, candidateId))
      .limit(1);

    if (candidateRows.length === 0) {
      throw new NotFoundError(`Candidate with ID '${candidateId}' not found`);
    }

    const rows = await db
      .select()
      .from(candidateAssessments)
      .where(eq(candidateAssessments.candidateId, candidateId))
      .orderBy(desc(candidateAssessments.assessmentDate), desc(candidateAssessments.createdAt));

    return rows.map((r) => this.toSafeAssessmentRecord(r));
  }

  /**
   * Schedules an interview round for a candidate.
   * Enforces that candidate must be in an eligible state (SCREENING or INTERVIEW_SCHEDULED).
   */
  public static async scheduleInterview(
    db: D1Client,
    candidateId: string,
    rawBody: unknown,
    authContext: AuthContext,
    meta: {
      ipAddress?: string;
      userAgent?: string;
      requestId: string;
    },
  ): Promise<CandidateInterviewRecord> {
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

    // 2. State eligibility check
    if (candidate.status === "SOURCED") {
      throw new ValidationError(
        "Candidate must undergo preliminary screening before an interview can be scheduled",
      );
    }
    if (candidate.status === "REJECTED") {
      throw new ValidationError(
        "Cannot schedule an interview for a disqualified/rejected candidate",
      );
    }
    if (candidate.status === "HIRED") {
      throw new ValidationError(
        "Cannot schedule an interview for an already hired employee",
      );
    }

    // 3. Validate interview payload
    const parseResult = CandidateInterviewCreateSchema.safeParse(rawBody);
    if (!parseResult.success) {
      throw new ValidationError(
        "Invalid interview scheduling data",
        parseResult.error.flatten(),
      );
    }

    const data = parseResult.data;

    // 4. Validate interviewer if assigned
    let interviewerName: string | null = null;
    if (data.interviewerUserId) {
      const interviewerRows = await db
        .select({ id: users.id, email: users.email })
        .from(users)
        .where(eq(users.id, data.interviewerUserId))
        .limit(1);

      if (interviewerRows.length === 0) {
        throw new NotFoundError(
          `Interviewer user with ID '${data.interviewerUserId}' not found`,
        );
      }
      interviewerName = interviewerRows[0]!.email;
    }

    // 5. Validate assessment link if provided
    if (data.assessmentId) {
      const assessmentRows = await db
        .select({ id: candidateAssessments.id })
        .from(candidateAssessments)
        .where(
          and(
            eq(candidateAssessments.id, data.assessmentId),
            eq(candidateAssessments.candidateId, candidateId),
          ),
        )
        .limit(1);

      if (assessmentRows.length === 0) {
        throw new NotFoundError(
          `Assessment with ID '${data.assessmentId}' does not belong to this candidate`,
        );
      }
    }

    const interviewId = crypto.randomUUID();
    const now = new Date().toISOString();

    // 6. Insert interview record
    await db.insert(candidateInterviews).values({
      id: interviewId,
      candidateId,
      assessmentId: data.assessmentId || null,
      interviewerUserId: data.interviewerUserId || authContext.userId,
      interviewType: data.interviewType,
      scheduledAt: data.scheduledAt,
      status: "SCHEDULED",
      outcome: "PENDING",
      feedback: data.feedback || null,
      rating: data.rating || null,
      createdAt: now,
      updatedAt: now,
    });

    // 7. If candidate is in SCREENING, transition to INTERVIEW_SCHEDULED
    if (candidate.status === "SCREENING") {
      await db
        .update(candidates)
        .set({
          status: "INTERVIEW_SCHEDULED",
          updatedAt: now,
        })
        .where(eq(candidates.id, candidateId));
    }

    // 8. Audit log
    await AuditService.record(db, {
      actorUserId: authContext.userId,
      actorRole: authContext.role,
      clientCompanyId: authContext.clientCompanyId,
      action: "INTERVIEW_SCHEDULED",
      entityType: "CANDIDATE_INTERVIEW",
      entityId: interviewId,
      afterState: {
        candidateId,
        interviewType: data.interviewType,
        scheduledAt: data.scheduledAt,
        interviewerUserId: data.interviewerUserId || authContext.userId,
      },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      requestId: meta.requestId,
      status: "SUCCESS",
    });

    return {
      id: interviewId,
      candidateId,
      assessmentId: data.assessmentId || null,
      interviewerUserId: data.interviewerUserId || authContext.userId,
      interviewerName,
      interviewType: data.interviewType,
      scheduledAt: data.scheduledAt,
      status: "SCHEDULED",
      outcome: "PENDING",
      feedback: data.feedback || null,
      rating: data.rating || null,
      createdAt: now,
      updatedAt: now,
    };
  }

  /**
   * Lists all interview rounds for a candidate.
   */
  public static async listInterviewsByCandidate(
    db: D1Client,
    candidateId: string,
    _authContext: AuthContext,
  ): Promise<CandidateInterviewRecord[]> {
    const candidateRows = await db
      .select({ id: candidates.id })
      .from(candidates)
      .where(eq(candidates.id, candidateId))
      .limit(1);

    if (candidateRows.length === 0) {
      throw new NotFoundError(`Candidate with ID '${candidateId}' not found`);
    }

    const rows = await db
      .select({
        interview: candidateInterviews,
        interviewerEmail: users.email,
      })
      .from(candidateInterviews)
      .leftJoin(users, eq(candidateInterviews.interviewerUserId, users.id))
      .where(eq(candidateInterviews.candidateId, candidateId))
      .orderBy(desc(candidateInterviews.scheduledAt));

    return rows.map((r) =>
      this.toSafeInterviewRecord(r.interview, r.interviewerEmail),
    );
  }

  /**
   * Updates an existing interview (feedback, rating, status, outcome).
   * If outcome is SELECTED or REJECTED, updates the candidate's pipeline state accordingly.
   */
  public static async updateInterview(
    db: D1Client,
    candidateId: string,
    interviewId: string,
    rawBody: unknown,
    authContext: AuthContext,
    meta: {
      ipAddress?: string;
      userAgent?: string;
      requestId: string;
    },
  ): Promise<CandidateInterviewRecord> {
    // 1. Verify candidate & interview exist
    const rows = await db
      .select()
      .from(candidateInterviews)
      .where(
        and(
          eq(candidateInterviews.id, interviewId),
          eq(candidateInterviews.candidateId, candidateId),
        ),
      )
      .limit(1);

    if (rows.length === 0) {
      throw new NotFoundError(
        `Interview with ID '${interviewId}' not found for candidate '${candidateId}'`,
      );
    }

    const interview = rows[0]!;

    // 2. Validate update payload
    const parseResult = CandidateInterviewUpdateSchema.safeParse(rawBody);
    if (!parseResult.success) {
      throw new ValidationError(
        "Invalid interview update data",
        parseResult.error.flatten(),
      );
    }

    const data = parseResult.data;
    const now = new Date().toISOString();

    const updatedStatus = data.status || interview.status;
    const updatedOutcome = data.outcome || interview.outcome;
    const updatedFeedback =
      data.feedback !== undefined ? data.feedback : interview.feedback;
    const updatedRating =
      data.rating !== undefined ? data.rating : interview.rating;
    const updatedScheduledAt = data.scheduledAt || interview.scheduledAt;
    const updatedInterviewerUserId =
      data.interviewerUserId !== undefined
        ? data.interviewerUserId
        : interview.interviewerUserId;

    // 3. Update interview row
    await db
      .update(candidateInterviews)
      .set({
        status: updatedStatus,
        outcome: updatedOutcome,
        feedback: updatedFeedback,
        rating: updatedRating,
        scheduledAt: updatedScheduledAt,
        interviewerUserId: updatedInterviewerUserId,
        updatedAt: now,
      })
      .where(eq(candidateInterviews.id, interviewId));

    // 4. If interview outcome indicates progression, advance candidate state
    if (updatedOutcome === "SELECTED") {
      const candRows = await db
        .select({ status: candidates.status })
        .from(candidates)
        .where(eq(candidates.id, candidateId))
        .limit(1);

      if (candRows.length > 0 && candRows[0]!.status === "INTERVIEW_SCHEDULED") {
        await db
          .update(candidates)
          .set({
            status: "SELECTED",
            updatedAt: now,
          })
          .where(eq(candidates.id, candidateId));
      }
    } else if (updatedOutcome === "REJECTED") {
      await db
        .update(candidates)
        .set({
          status: "REJECTED",
          updatedAt: now,
        })
        .where(eq(candidates.id, candidateId));
    }

    // 5. Audit log
    await AuditService.record(db, {
      actorUserId: authContext.userId,
      actorRole: authContext.role,
      clientCompanyId: authContext.clientCompanyId,
      action: "INTERVIEW_UPDATED",
      entityType: "CANDIDATE_INTERVIEW",
      entityId: interviewId,
      afterState: {
        candidateId,
        status: updatedStatus,
        outcome: updatedOutcome,
        rating: updatedRating,
      },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      requestId: meta.requestId,
      status: "SUCCESS",
    });

    return {
      id: interviewId,
      candidateId,
      assessmentId: interview.assessmentId,
      interviewerUserId: updatedInterviewerUserId,
      interviewType: interview.interviewType as any,
      scheduledAt: updatedScheduledAt,
      status: updatedStatus as any,
      outcome: updatedOutcome as any,
      feedback: updatedFeedback,
      rating: updatedRating,
      createdAt: interview.createdAt,
      updatedAt: now,
    };
  }

  /**
   * Retrieves an overview of recruitment pipeline metrics, pending assessments, and upcoming interviews.
   */
  public static async getRecruitmentOverview(
    db: D1Client,
    _authContext: AuthContext,
  ): Promise<RecruitmentOverview> {
    const allCandidates = await db
      .select({ status: candidates.status })
      .from(candidates);

    const counts = {
      totalCandidates: allCandidates.length,
      sourcedCount: 0,
      screeningCount: 0,
      interviewScheduledCount: 0,
      selectedCount: 0,
      rejectedCount: 0,
      onboardingCount: 0,
      hiredCount: 0,
    };

    for (const c of allCandidates) {
      switch (c.status) {
        case "SOURCED":
          counts.sourcedCount++;
          break;
        case "SCREENING":
          counts.screeningCount++;
          break;
        case "INTERVIEW_SCHEDULED":
          counts.interviewScheduledCount++;
          break;
        case "SELECTED":
          counts.selectedCount++;
          break;
        case "REJECTED":
          counts.rejectedCount++;
          break;
        case "ONBOARDING":
          counts.onboardingCount++;
          break;
        case "HIRED":
          counts.hiredCount++;
          break;
      }
    }

    const recentAssessmentsRows = await db
      .select()
      .from(candidateAssessments)
      .orderBy(desc(candidateAssessments.createdAt))
      .limit(5);

    const upcomingInterviewsRows = await db
      .select({
        interview: candidateInterviews,
        interviewerEmail: users.email,
      })
      .from(candidateInterviews)
      .leftJoin(users, eq(candidateInterviews.interviewerUserId, users.id))
      .where(eq(candidateInterviews.status, "SCHEDULED"))
      .orderBy(candidateInterviews.scheduledAt)
      .limit(5);

    return {
      ...counts,
      recentAssessments: recentAssessmentsRows.map((r) =>
        this.toSafeAssessmentRecord(r),
      ),
      upcomingInterviews: upcomingInterviewsRows.map((r) =>
        this.toSafeInterviewRecord(r.interview, r.interviewerEmail),
      ),
    };
  }
}
