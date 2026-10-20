import { describe, it, expect, beforeEach } from "vitest";
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import { D1Database } from "@vd/database";
import { SystemRole } from "@vd/shared";
import worker, {
  hashPassword,
  generateSessionToken,
  hashToken,
  computeHmacSha256,
  Env,
} from "../apps/api/src/index";
import {
  renderScreeningAssessmentModal,
  renderInterviewSchedulingModal,
  renderInterviewFeedbackModal,
  renderCandidateAssessmentsList,
  renderCandidateInterviewsList,
} from "../apps/web/src/components/screening";

/**
 * Creates an in-memory SQLite database initialized with all migrations up to Day 13 (0009).
 */
function setupTestDb(): { syncDb: DatabaseSync; d1: D1Database } {
  const syncDb = new DatabaseSync(":memory:");
  syncDb.exec("PRAGMA foreign_keys = ON;");

  const migrationsDir = path.resolve(
    __dirname,
    "../packages/database/drizzle/migrations",
  );
  const migrationFiles = fs
    .readdirSync(migrationsDir)
    .filter((file) => file.endsWith(".sql"))
    .sort();

  for (const file of migrationFiles) {
    const sqlContent = fs.readFileSync(path.join(migrationsDir, file), "utf-8");
    const statements = sqlContent
      .split("--> statement-breakpoint")
      .map((s) => s.trim())
      .filter((s) => s.length > 0);

    for (const stmt of statements) {
      syncDb.exec(stmt);
    }
  }

  const d1: D1Database = {
    prepare(query: string) {
      return {
        bind(...values: any[]) {
          return {
            async all() {
              const stmt = syncDb.prepare(query);
              const results = stmt.all(...values);
              return { results, success: true };
            },
            async first(colName?: string) {
              const stmt = syncDb.prepare(query);
              const row = stmt.get(...values) as Record<string, any> | undefined;
              if (!row) return null;
              if (colName) return row[colName];
              return row;
            },
            async run() {
              const stmt = syncDb.prepare(query);
              const info = stmt.run(...values);
              return {
                meta: {
                  changes: info.changes,
                  last_row_id: Number(info.lastInsertRowid),
                },
                success: true,
              };
            },
            async raw() {
              const stmt = syncDb.prepare(query);
              const rows = stmt.all(...values);
              return rows.map((r: any) => Object.values(r));
            },
          };
        },
        async run() {
          const stmt = syncDb.prepare(query);
          const info = stmt.run();
          return {
            meta: {
              changes: info.changes,
              last_row_id: Number(info.lastInsertRowid),
            },
            success: true,
          };
        },
      } as any;
    },
    async exec(query: string) {
      syncDb.exec(query);
    },
    async batch(statements: any[]) {
      const results = [];
      for (const s of statements) {
        results.push(await s.run());
      }
      return results;
    },
    async dump() {
      return new ArrayBuffer(0);
    },
  };

  return { syncDb, d1 };
}

describe("Day 13: Candidate Screening, Trade-Specific Scoring and Interview Evaluation", () => {
  let syncDb: DatabaseSync;
  let testEnv: Env;
  let tokenOps: string;
  let tokenClient: string;
  let tokenEmployee: string;
  let opsUserId: string;

  beforeEach(async () => {
    const dbSetup = setupTestDb();
    syncDb = dbSetup.syncDb;

    testEnv = {
      DB: dbSetup.d1,
      JWT_SECRET: "test-jwt-secret-min-32-chars-long!",
      APP_ENV: "test",
      ENVIRONMENT: "test",
      AADHAAR_HMAC_KEY: "test-aadhaar-hmac-key-v1",
    } as any;

    // Seed roles
    syncDb.exec(`
      INSERT INTO roles (id, name, description) VALUES
      ('r-ops', 'OPS', 'Operations Admin'),
      ('r-client', 'CLIENT', 'Client User'),
      ('r-employee', 'EMPLOYEE', 'Employee');
    `);

    // Seed users
    const pwd = await hashPassword("Password@123");
    opsUserId = "usr-ops-01";
    syncDb.exec(`
      INSERT INTO users (id, email, phone, password_hash, role_id, status) VALUES
      ('${opsUserId}', 'ops@vdworkforce.com', '9876543210', '${pwd}', 'r-ops', 'ACTIVE'),
      ('usr-client-01', 'client@alpha.com', '9876543211', '${pwd}', 'r-client', 'ACTIVE'),
      ('usr-emp-01', 'emp@vdworkforce.com', '9876543212', '${pwd}', 'r-employee', 'ACTIVE');
    `);

    // Create sessions
    const rawOpsToken = generateSessionToken();
    const opsHash = await hashToken(rawOpsToken);
    tokenOps = rawOpsToken;
    syncDb.exec(`
      INSERT INTO user_sessions (id, user_id, token_hash, expires_at)
      VALUES ('s-ops', '${opsUserId}', '${opsHash}', datetime('now', '+1 day'));
    `);

    const rawClientToken = generateSessionToken();
    const clientHash = await hashToken(rawClientToken);
    tokenClient = rawClientToken;
    syncDb.exec(`
      INSERT INTO user_sessions (id, user_id, token_hash, expires_at)
      VALUES ('s-client', 'usr-client-01', '${clientHash}', datetime('now', '+1 day'));
    `);

    const rawEmpToken = generateSessionToken();
    const empHash = await hashToken(rawEmpToken);
    tokenEmployee = rawEmpToken;
    syncDb.exec(`
      INSERT INTO user_sessions (id, user_id, token_hash, expires_at)
      VALUES ('s-emp', 'usr-emp-01', '${empHash}', datetime('now', '+1 day'));
    `);

    // Seed candidates in various recruitment states
    const aHash1 = await computeHmacSha256("234567890001", "test-aadhaar-hmac-key-v1");
    const aHash2 = await computeHmacSha256("234567890002", "test-aadhaar-hmac-key-v1");
    const aHash3 = await computeHmacSha256("234567890003", "test-aadhaar-hmac-key-v1");
    const aHash4 = await computeHmacSha256("234567890004", "test-aadhaar-hmac-key-v1");

    syncDb.exec(`
      INSERT INTO candidates (id, full_name, phone, trade, experience_years, aadhaar_reference, aadhaar_hash, pan_reference, sourcing_channel, status)
      VALUES
      ('c-sourced-01', 'Mahesh Dilip Shinde', '9811111111', 'FITTER', 3, 'XXXX-XXXX-0001', '${aHash1}', 'ABCDE1111A', 'WALK_IN', 'SOURCED'),
      ('c-screen-01', 'Ganesh Ram Yadav', '9822222222', 'WELDER', 5, 'XXXX-XXXX-0002', '${aHash2}', 'ABCDE2222B', 'REFERRAL', 'SCREENING'),
      ('c-interview-01', 'Pooja Suresh Sharma', '9833333333', 'ELECTRICIAN', 2, 'XXXX-XXXX-0003', '${aHash3}', 'ABCDE3333C', 'MOBILIZATION_DRIVE', 'INTERVIEW_SCHEDULED'),
      ('c-rejected-01', 'Arjun Vinod Patil', '9844444444', 'FITTER', 1, 'XXXX-XXXX-0004', '${aHash4}', 'ABCDE4444D', 'WALK_IN', 'REJECTED');
    `);
  });

  // =========================================================================
  // 1. COMPETENCY SCORING & SCREENING ASSESSMENTS
  // =========================================================================
  describe("1. Competency Scoring & Screening Assessments", () => {
    it("1.1 Successfully creates assessment, calculates totalScore server-side, and advances SOURCED to SCREENING", async () => {
      const res = await worker.fetch(
        new Request("http://localhost/api/v1/candidates/c-sourced-01/assessments", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${tokenOps}`,
          },
          body: JSON.stringify({
            trade: "FITTER",
            assessmentDate: "2026-10-21",
            technicalKnowledgeScore: 22,
            practicalSkillScore: 20,
            safetyAwarenessScore: 24,
            reliabilityAttitudeScore: 19,
            outcome: "PASSED",
            notes: "Strong bench fitting skills and excellent safety mindset.",
          }),
        }),
        testEnv,
        null,
      );

      expect(res.status).toBe(201);
      const body = (await res.json()) as any;
      expect(body.success).toBe(true);
      expect(body.data.candidateId).toBe("c-sourced-01");
      expect(body.data.totalScore).toBe(85); // 22 + 20 + 24 + 19 = 85
      expect(body.data.outcome).toBe("PASSED");
      expect(body.data.assessorUserId).toBe(opsUserId);

      // Verify candidate status was promoted to SCREENING
      const candRow = syncDb
        .prepare("SELECT status FROM candidates WHERE id = 'c-sourced-01'")
        .get() as any;
      expect(candRow.status).toBe("SCREENING");
    });

    it("1.2 Validates individual criteria range (0 to 25) and rejects out-of-range scores", async () => {
      // Score > 25
      const resHigh = await worker.fetch(
        new Request("http://localhost/api/v1/candidates/c-sourced-01/assessments", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${tokenOps}`,
          },
          body: JSON.stringify({
            trade: "FITTER",
            assessmentDate: "2026-10-21",
            technicalKnowledgeScore: 30, // Invalid: exceeds 25
            practicalSkillScore: 20,
            safetyAwarenessScore: 20,
            reliabilityAttitudeScore: 20,
            outcome: "PASSED",
          }),
        }),
        testEnv,
        null,
      );
      expect(resHigh.status).toBe(400);

      // Score < 0
      const resNegative = await worker.fetch(
        new Request("http://localhost/api/v1/candidates/c-sourced-01/assessments", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${tokenOps}`,
          },
          body: JSON.stringify({
            trade: "FITTER",
            assessmentDate: "2026-10-21",
            technicalKnowledgeScore: -5, // Invalid: negative
            practicalSkillScore: 20,
            safetyAwarenessScore: 20,
            reliabilityAttitudeScore: 20,
            outcome: "PASSED",
          }),
        }),
        testEnv,
        null,
      );
      expect(resNegative.status).toBe(400);
    });

    it("1.3 Rejects assessment creation for disqualified/rejected candidates", async () => {
      const res = await worker.fetch(
        new Request("http://localhost/api/v1/candidates/c-rejected-01/assessments", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${tokenOps}`,
          },
          body: JSON.stringify({
            trade: "FITTER",
            assessmentDate: "2026-10-21",
            technicalKnowledgeScore: 20,
            practicalSkillScore: 20,
            safetyAwarenessScore: 20,
            reliabilityAttitudeScore: 20,
            outcome: "PASSED",
          }),
        }),
        testEnv,
        null,
      );

      expect(res.status).toBe(400);
      const body = (await res.json()) as any;
      expect(body.success).toBe(false);
      expect(body.error.message).toContain("disqualified/rejected");
    });

    it("1.4 Retrieves complete assessment history without overwriting previous rounds", async () => {
      // First round: NEEDS_REVIEW
      await worker.fetch(
        new Request("http://localhost/api/v1/candidates/c-screen-01/assessments", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${tokenOps}`,
          },
          body: JSON.stringify({
            trade: "WELDER",
            assessmentDate: "2026-10-18",
            technicalKnowledgeScore: 12,
            practicalSkillScore: 14,
            safetyAwarenessScore: 15,
            reliabilityAttitudeScore: 15,
            outcome: "NEEDS_REVIEW",
            notes: "First attempt - requires practical re-test",
          }),
        }),
        testEnv,
        null,
      );

      // Second round: PASSED
      await worker.fetch(
        new Request("http://localhost/api/v1/candidates/c-screen-01/assessments", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${tokenOps}`,
          },
          body: JSON.stringify({
            trade: "WELDER",
            assessmentDate: "2026-10-21",
            technicalKnowledgeScore: 22,
            practicalSkillScore: 24,
            safetyAwarenessScore: 23,
            reliabilityAttitudeScore: 21,
            outcome: "PASSED",
            notes: "Re-test cleared successfully",
          }),
        }),
        testEnv,
        null,
      );

      // Fetch assessments
      const res = await worker.fetch(
        new Request("http://localhost/api/v1/candidates/c-screen-01/assessments", {
          method: "GET",
          headers: {
            Authorization: `Bearer ${tokenOps}`,
          },
        }),
        testEnv,
        null,
      );

      expect(res.status).toBe(200);
      const body = (await res.json()) as any;
      expect(body.data.length).toBe(2);
      // Newest first
      expect(body.data[0].outcome).toBe("PASSED");
      expect(body.data[0].totalScore).toBe(90);
      expect(body.data[1].outcome).toBe("NEEDS_REVIEW");
      expect(body.data[1].totalScore).toBe(56);
    });
  });

  // =========================================================================
  // 2. INTERVIEW SCHEDULING & INTERVIEWER ASSIGNMENT
  // =========================================================================
  describe("2. Interview Scheduling & Interviewer Assignment", () => {
    it("2.1 Rejects interview scheduling when candidate has not completed preliminary screening (still in SOURCED)", async () => {
      const res = await worker.fetch(
        new Request("http://localhost/api/v1/candidates/c-sourced-01/interviews", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${tokenOps}`,
          },
          body: JSON.stringify({
            interviewType: "TECHNICAL",
            scheduledAt: new Date(Date.now() + 86400000).toISOString(),
            interviewerUserId: opsUserId,
          }),
        }),
        testEnv,
        null,
      );

      expect(res.status).toBe(400);
      const body = (await res.json()) as any;
      expect(body.error.message).toContain("preliminary screening");
    });

    it("2.2 Successfully schedules interview for candidate in SCREENING and advances status to INTERVIEW_SCHEDULED", async () => {
      const scheduledTime = new Date(Date.now() + 86400000).toISOString();
      const res = await worker.fetch(
        new Request("http://localhost/api/v1/candidates/c-screen-01/interviews", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${tokenOps}`,
          },
          body: JSON.stringify({
            interviewType: "TECHNICAL",
            scheduledAt: scheduledTime,
            interviewerUserId: opsUserId,
            feedback: "Focus on MIG welding certification test",
          }),
        }),
        testEnv,
        null,
      );

      expect(res.status).toBe(201);
      const body = (await res.json()) as any;
      expect(body.success).toBe(true);
      expect(body.data.candidateId).toBe("c-screen-01");
      expect(body.data.interviewType).toBe("TECHNICAL");
      expect(body.data.status).toBe("SCHEDULED");
      expect(body.data.outcome).toBe("PENDING");

      // Verify candidate status was updated to INTERVIEW_SCHEDULED
      const candRow = syncDb
        .prepare("SELECT status FROM candidates WHERE id = 'c-screen-01'")
        .get() as any;
      expect(candRow.status).toBe("INTERVIEW_SCHEDULED");
    });

    it("2.3 Rejects assigning non-existent interviewer user ID", async () => {
      const res = await worker.fetch(
        new Request("http://localhost/api/v1/candidates/c-interview-01/interviews", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${tokenOps}`,
          },
          body: JSON.stringify({
            interviewType: "HR",
            scheduledAt: new Date(Date.now() + 86400000).toISOString(),
            interviewerUserId: "usr-non-existent-999",
          }),
        }),
        testEnv,
        null,
      );

      expect(res.status).toBe(404);
      const body = (await res.json()) as any;
      expect(body.error.message).toContain("Interviewer user with ID");
    });
  });

  // =========================================================================
  // 3. INTERVIEW FEEDBACK & OUTCOME PROGRESSION
  // =========================================================================
  describe("3. Interview Feedback & Outcome Progression", () => {
    it("3.1 Submitting SELECTED outcome on interview advances candidate status to SELECTED", async () => {
      // 1. Schedule interview
      const schedRes = await worker.fetch(
        new Request("http://localhost/api/v1/candidates/c-interview-01/interviews", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${tokenOps}`,
          },
          body: JSON.stringify({
            interviewType: "FINAL",
            scheduledAt: new Date(Date.now() + 3600000).toISOString(),
            interviewerUserId: opsUserId,
          }),
        }),
        testEnv,
        null,
      );
      const schedBody = (await schedRes.json()) as any;
      const interviewId = schedBody.data.id;

      // 2. Record feedback and SELECTED outcome
      const fbRes = await worker.fetch(
        new Request(
          `http://localhost/api/v1/candidates/c-interview-01/interviews/${interviewId}`,
          {
            method: "PATCH",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${tokenOps}`,
            },
            body: JSON.stringify({
              status: "COMPLETED",
              outcome: "SELECTED",
              rating: 5,
              feedback: "Outstanding panel wiring skills and excellent communication.",
            }),
          },
        ),
        testEnv,
        null,
      );

      expect(fbRes.status).toBe(200);
      const fbBody = (await fbRes.json()) as any;
      expect(fbBody.data.status).toBe("COMPLETED");
      expect(fbBody.data.outcome).toBe("SELECTED");
      expect(fbBody.data.rating).toBe(5);

      // 3. Verify candidate status advanced to SELECTED
      const candRow = syncDb
        .prepare("SELECT status FROM candidates WHERE id = 'c-interview-01'")
        .get() as any;
      expect(candRow.status).toBe("SELECTED");
    });

    it("3.2 Submitting REJECTED outcome on interview sets candidate status to REJECTED", async () => {
      // 1. Schedule interview
      const schedRes = await worker.fetch(
        new Request("http://localhost/api/v1/candidates/c-interview-01/interviews", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${tokenOps}`,
          },
          body: JSON.stringify({
            interviewType: "TECHNICAL",
            scheduledAt: new Date(Date.now() + 3600000).toISOString(),
          }),
        }),
        testEnv,
        null,
      );
      const schedBody = (await schedRes.json()) as any;
      const interviewId = schedBody.data.id;

      // 2. Reject
      const fbRes = await worker.fetch(
        new Request(
          `http://localhost/api/v1/candidates/c-interview-01/interviews/${interviewId}`,
          {
            method: "PATCH",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${tokenOps}`,
            },
            body: JSON.stringify({
              status: "COMPLETED",
              outcome: "REJECTED",
              rating: 1,
              feedback: "Failed basic multimeter testing standards.",
            }),
          },
        ),
        testEnv,
        null,
      );

      expect(fbRes.status).toBe(200);
      const candRow = syncDb
        .prepare("SELECT status FROM candidates WHERE id = 'c-interview-01'")
        .get() as any;
      expect(candRow.status).toBe("REJECTED");
    });
  });

  // =========================================================================
  // 4. RECRUITMENT OVERVIEW & PIPELINE METRICS
  // =========================================================================
  describe("4. Recruitment Overview & Pipeline Metrics", () => {
    it("4.1 Returns accurate database-derived pipeline counts and recent history", async () => {
      const res = await worker.fetch(
        new Request("http://localhost/api/v1/recruitment/overview", {
          method: "GET",
          headers: {
            Authorization: `Bearer ${tokenOps}`,
          },
        }),
        testEnv,
        null,
      );

      expect(res.status).toBe(200);
      const body = (await res.json()) as any;
      expect(body.success).toBe(true);
      expect(body.data.totalCandidates).toBe(4);
      expect(body.data.sourcedCount).toBe(1);
      expect(body.data.screeningCount).toBe(1);
      expect(body.data.interviewScheduledCount).toBe(1);
      expect(body.data.rejectedCount).toBe(1);
      expect(Array.isArray(body.data.recentAssessments)).toBe(true);
      expect(Array.isArray(body.data.upcomingInterviews)).toBe(true);
    });
  });

  // =========================================================================
  // 5. RBAC & TENANT ISOLATION DEFENSE
  // =========================================================================
  describe("5. RBAC & Tenant Isolation Defense", () => {
    it("5.1 Rejects unauthenticated assessment requests with 401 Unauthorized", async () => {
      const res = await worker.fetch(
        new Request("http://localhost/api/v1/candidates/c-sourced-01/assessments", {
          method: "GET",
        }),
        testEnv,
        null,
      );
      expect(res.status).toBe(401);
    });

    it("5.2 Rejects CLIENT role with 403 Forbidden on recruitment endpoints", async () => {
      const res = await worker.fetch(
        new Request("http://localhost/api/v1/candidates/c-sourced-01/assessments", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${tokenClient}`,
          },
          body: JSON.stringify({
            trade: "FITTER",
            assessmentDate: "2026-10-21",
            technicalKnowledgeScore: 20,
            practicalSkillScore: 20,
            safetyAwarenessScore: 20,
            reliabilityAttitudeScore: 20,
            outcome: "PASSED",
          }),
        }),
        testEnv,
        null,
      );
      expect(res.status).toBe(403);
    });

    it("5.3 Rejects EMPLOYEE role with 403 Forbidden on recruitment endpoints", async () => {
      const res = await worker.fetch(
        new Request("http://localhost/api/v1/candidates/c-sourced-01/interviews", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${tokenEmployee}`,
          },
          body: JSON.stringify({
            interviewType: "HR",
            scheduledAt: new Date(Date.now() + 86400000).toISOString(),
          }),
        }),
        testEnv,
        null,
      );
      expect(res.status).toBe(403);
    });
  });

  // =========================================================================
  // 6. UI COMPONENT RENDERING & SENSITIVE DATA DEFENSE
  // =========================================================================
  describe("6. UI Component Rendering & Sensitive Data Defense", () => {
    it("6.1 Renders assessment form modal with 4 criteria and live total calculator", () => {
      const candidate: any = {
        id: "c-test-01",
        fullName: "Test Candidate",
        trade: "FITTER",
        status: "SCREENING",
      };

      const html = renderScreeningAssessmentModal(candidate);
      expect(html).toContain("Trade Assessment: Test Candidate");
      expect(html).toContain("Technical Knowledge");
      expect(html).toContain("Practical Skill");
      expect(html).toContain("Safety & PPE Awareness");
      expect(html).toContain("vd-live-total-c-test-01");
      expect(html).toContain("4 Criteria &times; 25 pts = 100 Total");
    });

    it("6.2 Renders interview scheduling modal with interview type and datetime options", () => {
      const candidate: any = {
        id: "c-test-01",
        fullName: "Test Candidate",
        trade: "WELDER",
        status: "SCREENING",
      };
      const interviewers = [
        { id: "usr-ops-01", email: "recruiter1@vdworkforce.com" },
      ];

      const html = renderInterviewSchedulingModal(candidate, interviewers);
      expect(html).toContain("Schedule Interview: Test Candidate");
      expect(html).toContain("Technical Round");
      expect(html).toContain("recruiter1@vdworkforce.com");
    });

    it("6.3 Renders feedback modal with rating stars and outcome dropdown", () => {
      const interview: any = {
        id: "iv-test-01",
        interviewType: "TECHNICAL",
        scheduledAt: "2026-10-22T10:00:00.000Z",
        status: "SCHEDULED",
        outcome: "PENDING",
        feedback: "Promising candidate",
        rating: 4,
      };

      const html = renderInterviewFeedbackModal("c-test-01", interview);
      expect(html).toContain("Record Interview Feedback");
      expect(html).toContain("TECHNICAL Interview");
      expect(html).toContain("SELECTED (Advance to Pre-Onboarding)");
      expect(html).toContain("4 - Strong Fit");
    });

    it("6.4 Renders assessment history list with score breakdown", () => {
      const assessments: any[] = [
        {
          id: "a-1",
          candidateId: "c-test-01",
          trade: "FITTER",
          assessmentDate: "2026-10-21",
          technicalKnowledgeScore: 23,
          practicalSkillScore: 22,
          safetyAwarenessScore: 24,
          reliabilityAttitudeScore: 21,
          totalScore: 90,
          outcome: "PASSED",
          notes: "Excellent performance",
        },
      ];

      const html = renderCandidateAssessmentsList(assessments);
      expect(html).toContain("90");
      expect(html).toContain("/ 100");
      expect(html).toContain("PASSED");
      expect(html).toContain("Tech:");
      expect(html).toContain("23/25");
    });

    it("6.5 Guarantees zero sensitive PII or HMAC leaks in assessment or interview responses", async () => {
      const res = await worker.fetch(
        new Request("http://localhost/api/v1/candidates/c-screen-01/assessments", {
          method: "GET",
          headers: {
            Authorization: `Bearer ${tokenOps}`,
          },
        }),
        testEnv,
        null,
      );
      const text = await res.text();
      expect(text).not.toContain("234567890002"); // Raw Aadhaar
      expect(text).not.toContain("aadhaarHash");
      expect(text).not.toContain("aadhaar_hash");
    });
  });
});
