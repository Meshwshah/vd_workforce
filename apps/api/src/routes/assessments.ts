import { D1Client } from "@vd/database";
import { Permissions } from "@vd/shared";
import { Env } from "../types";
import { jsonSuccess } from "../utils/response";
import { getAuthContext, requirePermission } from "../middleware/rbac";
import { AssessmentService } from "../services/assessment.service";

/**
 * GET /api/v1/candidates/:id/assessments
 * Retrieves trade competency assessments for an authorized candidate.
 * Restricted strictly to OPS administrators with RECRUITMENT_READ permission.
 */
export async function handleListCandidateAssessments(
  request: Request,
  _env: Env,
  db: D1Client,
  candidateId: string,
  requestId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const authContext = await getAuthContext(request, db, requestId);
  requirePermission(authContext, Permissions.RECRUITMENT_READ);

  const assessments = await AssessmentService.listAssessmentsByCandidate(
    db,
    candidateId,
    authContext,
  );
  return jsonSuccess(assessments, requestId, 200, undefined, origin, allowedOrigins);
}

/**
 * POST /api/v1/candidates/:id/assessments
 * Records a validated trade competency assessment for a candidate.
 * Total score is calculated and verified server-side.
 * Restricted strictly to OPS administrators with RECRUITMENT_MANAGE permission.
 */
export async function handleCreateCandidateAssessment(
  request: Request,
  _env: Env,
  db: D1Client,
  candidateId: string,
  requestId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const authContext = await getAuthContext(request, db, requestId);
  requirePermission(authContext, Permissions.RECRUITMENT_MANAGE);

  const rawBody = await request.json();
  const ipAddress =
    request.headers.get("CF-Connecting-IP") ||
    request.headers.get("x-forwarded-for") ||
    undefined;
  const userAgent = request.headers.get("user-agent") || undefined;

  const assessment = await AssessmentService.createAssessment(
    db,
    candidateId,
    rawBody,
    authContext,
    {
      ipAddress,
      userAgent,
      requestId,
    },
  );

  return jsonSuccess(assessment, requestId, 201, undefined, origin, allowedOrigins);
}

/**
 * GET /api/v1/candidates/:id/interviews
 * Retrieves interview rounds and feedback history for a candidate.
 * Restricted strictly to OPS administrators with RECRUITMENT_READ permission.
 */
export async function handleListCandidateInterviews(
  request: Request,
  _env: Env,
  db: D1Client,
  candidateId: string,
  requestId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const authContext = await getAuthContext(request, db, requestId);
  requirePermission(authContext, Permissions.RECRUITMENT_READ);

  const interviews = await AssessmentService.listInterviewsByCandidate(
    db,
    candidateId,
    authContext,
  );
  return jsonSuccess(interviews, requestId, 200, undefined, origin, allowedOrigins);
}

/**
 * POST /api/v1/candidates/:id/interviews
 * Schedules an interview round and assigns an interviewer.
 * Restricted strictly to OPS administrators with RECRUITMENT_MANAGE permission.
 */
export async function handleScheduleCandidateInterview(
  request: Request,
  _env: Env,
  db: D1Client,
  candidateId: string,
  requestId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const authContext = await getAuthContext(request, db, requestId);
  requirePermission(authContext, Permissions.RECRUITMENT_MANAGE);

  const rawBody = await request.json();
  const ipAddress =
    request.headers.get("CF-Connecting-IP") ||
    request.headers.get("x-forwarded-for") ||
    undefined;
  const userAgent = request.headers.get("user-agent") || undefined;

  const interview = await AssessmentService.scheduleInterview(
    db,
    candidateId,
    rawBody,
    authContext,
    {
      ipAddress,
      userAgent,
      requestId,
    },
  );

  return jsonSuccess(interview, requestId, 201, undefined, origin, allowedOrigins);
}

/**
 * PATCH /api/v1/candidates/:id/interviews/:interviewId
 * Updates interview status, outcome, feedback, and rating.
 * Restricted strictly to OPS administrators with RECRUITMENT_MANAGE permission.
 */
export async function handleUpdateCandidateInterview(
  request: Request,
  _env: Env,
  db: D1Client,
  candidateId: string,
  interviewId: string,
  requestId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const authContext = await getAuthContext(request, db, requestId);
  requirePermission(authContext, Permissions.RECRUITMENT_MANAGE);

  const rawBody = await request.json();
  const ipAddress =
    request.headers.get("CF-Connecting-IP") ||
    request.headers.get("x-forwarded-for") ||
    undefined;
  const userAgent = request.headers.get("user-agent") || undefined;

  const updatedInterview = await AssessmentService.updateInterview(
    db,
    candidateId,
    interviewId,
    rawBody,
    authContext,
    {
      ipAddress,
      userAgent,
      requestId,
    },
  );

  return jsonSuccess(updatedInterview, requestId, 200, undefined, origin, allowedOrigins);
}

/**
 * GET /api/v1/recruitment/overview
 * Returns high-level recruitment pipeline summary, recent assessments, and upcoming interviews.
 * Restricted strictly to OPS administrators with RECRUITMENT_READ permission.
 */
export async function handleGetRecruitmentOverview(
  request: Request,
  _env: Env,
  db: D1Client,
  requestId: string,
  allowedOrigins: string[] = ["*"],
): Promise<Response> {
  const origin = request.headers.get("Origin");
  const authContext = await getAuthContext(request, db, requestId);
  requirePermission(authContext, Permissions.RECRUITMENT_READ);

  const overview = await AssessmentService.getRecruitmentOverview(db, authContext);
  return jsonSuccess(overview, requestId, 200, undefined, origin, allowedOrigins);
}
