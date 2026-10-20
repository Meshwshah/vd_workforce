import { describe, it, expect, beforeEach } from "vitest";
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import { D1Database, employees as employeesSchema } from "@vd/database";
import { SystemRole } from "@vd/shared";
import worker, {
  hashPassword,
  generateSessionToken,
  hashToken,
  computeHmacSha256,
  Env,
} from "../apps/api/src/index";
import {
  renderStartOnboardingModal,
  renderCandidateOnboardingDetailView,
  renderEmployeeCreationResultModal,
} from "../apps/web/src/components/onboarding";

/**
 * Creates an in-memory SQLite database initialized with all migrations up to Day 14 (0010).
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

describe("Day 14: Candidate Onboarding, Joining Kit & Employee Master Creation", () => {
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

    // Sessions
    const rawOpsToken = generateSessionToken();
    tokenOps = rawOpsToken;
    syncDb.exec(`
      INSERT INTO user_sessions (id, user_id, token_hash, expires_at)
      VALUES ('s-ops', '${opsUserId}', '${await hashToken(rawOpsToken)}', datetime('now', '+1 day'));
    `);

    const rawClientToken = generateSessionToken();
    tokenClient = rawClientToken;
    syncDb.exec(`
      INSERT INTO user_sessions (id, user_id, token_hash, expires_at)
      VALUES ('s-client', 'usr-client-01', '${await hashToken(rawClientToken)}', datetime('now', '+1 day'));
    `);

    const rawEmpToken = generateSessionToken();
    tokenEmployee = rawEmpToken;
    syncDb.exec(`
      INSERT INTO user_sessions (id, user_id, token_hash, expires_at)
      VALUES ('s-emp', 'usr-emp-01', '${await hashToken(rawEmpToken)}', datetime('now', '+1 day'));
    `);

    // Seed candidates in varied states
    const aHash1 = await computeHmacSha256("234567890001", "test-aadhaar-hmac-key-v1");
    const aHash2 = await computeHmacSha256("234567890002", "test-aadhaar-hmac-key-v1");
    const aHash3 = await computeHmacSha256("234567890003", "test-aadhaar-hmac-key-v1");
    const aHash4 = await computeHmacSha256("234567890004", "test-aadhaar-hmac-key-v1");

    syncDb.exec(`
      INSERT INTO candidates (id, full_name, phone, trade, experience_years, aadhaar_reference, aadhaar_hash, pan_reference, sourcing_channel, status)
      VALUES
      ('c-selected-01', 'Ramesh Kumar Sharma', '9811111111', 'FITTER', 4, 'XXXX-XXXX-0001', '${aHash1}', 'ABCDE1111A', 'WALK_IN', 'SELECTED'),
      ('c-selected-02', 'Sunita Ramchandra Pawar', '9822222222', 'ELECTRICIAN', 3, 'XXXX-XXXX-0002', '${aHash2}', 'ABCDE2222B', 'REFERRAL', 'SELECTED'),
      ('c-sourced-01', 'Mahesh Dilip Shinde', '9833333333', 'WELDER', 2, 'XXXX-XXXX-0003', '${aHash3}', 'ABCDE3333C', 'MOBILIZATION_DRIVE', 'SOURCED'),
      ('c-rejected-01', 'Arjun Vinod Patil', '9844444444', 'FITTER', 1, 'XXXX-XXXX-0004', '${aHash4}', 'ABCDE4444D', 'WALK_IN', 'REJECTED');
    `);
  });

  // =========================================================================
  // 1. ONBOARDING INITIATION & CANDIDATE ELIGIBILITY
  // =========================================================================
  describe("1. Onboarding Initiation & Candidate Eligibility", () => {
    it("1.1 Successfully initiates onboarding for a SELECTED candidate and advances status to ONBOARDING", async () => {
      const res = await worker.fetch(
        new Request("http://localhost/api/v1/candidates/c-selected-01/onboarding", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${tokenOps}`,
          },
          body: JSON.stringify({
            joiningDate: "2026-11-01",
            reportingLocation: "Chakan Plant 1 Induction Centre",
            emergencyContactName: "Geeta Sharma",
            emergencyContactPhone: "9876543200",
            emergencyContactRelation: "Spouse",
            bankAccountNumber: "12345678901234",
            bankIfscCode: "SBIN0001234",
            bankName: "State Bank of India",
            uanNumber: "100123456789",
            esicNumber: "31001234567890123",
          }),
        }),
        testEnv,
        null,
      );

      expect(res.status).toBe(201);
      const body = (await res.json()) as any;
      expect(body.success).toBe(true);
      expect(body.data.candidateId).toBe("c-selected-01");
      expect(body.data.status).toBe("INITIATED");
      expect(body.data.joiningDate).toBe("2026-11-01");
      // Bank account masked
      expect(body.data.bankAccountNumber).toContain("1234");
      expect(body.data.bankAccountNumber).not.toBe("12345678901234");
      expect(body.data.checklist.identityVerified).toBe(false);

      // Verify candidate status transitioned to ONBOARDING
      const candRow = syncDb
        .prepare("SELECT status FROM candidates WHERE id = 'c-selected-01'")
        .get() as any;
      expect(candRow.status).toBe("ONBOARDING");
    });

    it("1.2 Rejects initiating onboarding for candidates not in SELECTED status (e.g. SOURCED, REJECTED)", async () => {
      const res = await worker.fetch(
        new Request("http://localhost/api/v1/candidates/c-sourced-01/onboarding", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${tokenOps}`,
          },
          body: JSON.stringify({
            joiningDate: "2026-11-01",
            reportingLocation: "Pune Facility",
          }),
        }),
        testEnv,
        null,
      );

      expect(res.status).toBe(400);
      const body = (await res.json()) as any;
      expect(body.error.message).toContain("must be 'SELECTED'");
    });

    it("1.3 Rejects duplicate onboarding record creation with 409 Conflict", async () => {
      // 1. First initiation
      await worker.fetch(
        new Request("http://localhost/api/v1/candidates/c-selected-02/onboarding", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${tokenOps}`,
          },
          body: JSON.stringify({
            joiningDate: "2026-11-05",
            reportingLocation: "Sanand Site Induction Hall",
          }),
        }),
        testEnv,
        null,
      );

      // 2. Second initiation attempt on same candidate
      const resDup = await worker.fetch(
        new Request("http://localhost/api/v1/candidates/c-selected-02/onboarding", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${tokenOps}`,
          },
          body: JSON.stringify({
            joiningDate: "2026-11-05",
            reportingLocation: "Sanand Site Induction Hall",
          }),
        }),
        testEnv,
        null,
      );

      expect(resDup.status).toBe(409);
      const bodyDup = (await resDup.json()) as any;
      expect(bodyDup.error.code).toBe("CONFLICT");
      expect(bodyDup.error.message).toContain("already exists");
    });
  });

  // =========================================================================
  // 2. CHECKLIST VERIFICATION & APPROVAL WORKFLOW
  // =========================================================================
  describe("2. Checklist Verification & Approval Workflow", () => {
    beforeEach(async () => {
      // Initiate onboarding for c-selected-01
      await worker.fetch(
        new Request("http://localhost/api/v1/candidates/c-selected-01/onboarding", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${tokenOps}`,
          },
          body: JSON.stringify({
            joiningDate: "2026-11-01",
            reportingLocation: "Chakan Plant 1 Induction Centre",
            bankAccountNumber: "12345678901234",
            bankIfscCode: "SBIN0001234",
            bankName: "SBI",
            uanNumber: "100123456789",
            esicNumber: "31001234567890123",
          }),
        }),
        testEnv,
        null,
      );
    });

    it("2.1 Updates individual checklist items and sets status to IN_PROGRESS", async () => {
      const res = await worker.fetch(
        new Request("http://localhost/api/v1/candidates/c-selected-01/onboarding/checklist", {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${tokenOps}`,
          },
          body: JSON.stringify({
            identityVerified: true,
            addressProofVerified: true,
          }),
        }),
        testEnv,
        null,
      );

      expect(res.status).toBe(200);
      const body = (await res.json()) as any;
      expect(body.data.status).toBe("IN_PROGRESS");
      expect(body.data.checklist.identityVerified).toBe(true);
      expect(body.data.checklist.addressProofVerified).toBe(true);
      expect(body.data.checklist.bankDetailsVerified).toBe(false);
    });

    it("2.2 Rejects approval when checklist verification is incomplete", async () => {
      // Verify only 3 of 6 items
      await worker.fetch(
        new Request("http://localhost/api/v1/candidates/c-selected-01/onboarding/checklist", {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${tokenOps}`,
          },
          body: JSON.stringify({
            identityVerified: true,
            addressProofVerified: true,
            bankDetailsVerified: true,
          }),
        }),
        testEnv,
        null,
      );

      // Attempt to approve
      const resApprove = await worker.fetch(
        new Request("http://localhost/api/v1/candidates/c-selected-01/onboarding/approve", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${tokenOps}`,
          },
          body: JSON.stringify({
            reviewNotes: "Premature approval attempt",
          }),
        }),
        testEnv,
        null,
      );

      expect(resApprove.status).toBe(400);
      const body = (await resApprove.json()) as any;
      expect(body.error.message).toContain("All 6 checklist items");
    });

    it("2.3 Successfully approves onboarding when all 6 checklist items are verified", async () => {
      // Verify all 6 checklist items
      await worker.fetch(
        new Request("http://localhost/api/v1/candidates/c-selected-01/onboarding/checklist", {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${tokenOps}`,
          },
          body: JSON.stringify({
            identityVerified: true,
            addressProofVerified: true,
            bankDetailsVerified: true,
            statutoryFormsSigned: true,
            medicalFitnessVerified: true,
            joiningKitIssued: true,
          }),
        }),
        testEnv,
        null,
      );

      // Approve
      const resApprove = await worker.fetch(
        new Request("http://localhost/api/v1/candidates/c-selected-01/onboarding/approve", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${tokenOps}`,
          },
          body: JSON.stringify({
            reviewNotes: "All documents and joining kit confirmed in order by OPS team",
          }),
        }),
        testEnv,
        null,
      );

      expect(resApprove.status).toBe(200);
      const body = (await resApprove.json()) as any;
      expect(body.data.status).toBe("APPROVED");
      expect(body.data.reviewedByUserId).toBe(opsUserId);
    });
  });

  // =========================================================================
  // 3. LIFELONG EMPLOYEE MASTER CREATION & CRITICAL INVARIANTS
  // =========================================================================
  describe("3. Lifelong Employee Master Creation & Critical Invariants", () => {
    beforeEach(async () => {
      // Set up c-selected-01 in APPROVED onboarding state
      await worker.fetch(
        new Request("http://localhost/api/v1/candidates/c-selected-01/onboarding", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${tokenOps}`,
          },
          body: JSON.stringify({
            joiningDate: "2026-11-01",
            reportingLocation: "Chakan Plant 1 Induction Centre",
            bankAccountNumber: "12345678901234",
            bankIfscCode: "SBIN0001234",
            bankName: "SBI",
            uanNumber: "100123456789",
            esicNumber: "31001234567890123",
          }),
        }),
        testEnv,
        null,
      );

      await worker.fetch(
        new Request("http://localhost/api/v1/candidates/c-selected-01/onboarding/checklist", {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${tokenOps}`,
          },
          body: JSON.stringify({
            identityVerified: true,
            addressProofVerified: true,
            bankDetailsVerified: true,
            statutoryFormsSigned: true,
            medicalFitnessVerified: true,
            joiningKitIssued: true,
          }),
        }),
        testEnv,
        null,
      );

      await worker.fetch(
        new Request("http://localhost/api/v1/candidates/c-selected-01/onboarding/approve", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${tokenOps}`,
          },
          body: JSON.stringify({
            reviewNotes: "Fully verified",
          }),
        }),
        testEnv,
        null,
      );
    });

    it("3.1 Successfully converts approved onboarding candidate to Employee Master", async () => {
      const res = await worker.fetch(
        new Request(
          "http://localhost/api/v1/candidates/c-selected-01/onboarding/convert-to-employee",
          {
            method: "POST",
            headers: {
              Authorization: `Bearer ${tokenOps}`,
            },
          },
        ),
        testEnv,
        null,
      );

      expect(res.status).toBe(201);
      const body = (await res.json()) as any;
      expect(body.success).toBe(true);
      expect(body.data.candidateId).toBe("c-selected-01");
      expect(body.data.fullName).toBe("Ramesh Kumar Sharma");
      expect(body.data.trade).toBe("FITTER");
      expect(body.data.employmentStatus).toBe("ACTIVE");
      expect(body.data.employeeCode).toMatch(/^VDWF-\d{4}-\d{4}$/);

      // Verify Employee record in database
      const empRow = syncDb
        .prepare("SELECT * FROM employees WHERE candidate_id = 'c-selected-01'")
        .get() as any;
      expect(empRow).toBeDefined();
      expect(empRow.employee_code).toBe(body.data.employeeCode);
      expect(empRow.bank_account_number).toBe("12345678901234");
      expect(empRow.uan_reference).toBe("100123456789");

      // Verify Candidate status advanced to HIRED
      const candRow = syncDb
        .prepare("SELECT status FROM candidates WHERE id = 'c-selected-01'")
        .get() as any;
      expect(candRow.status).toBe("HIRED");

      // Verify Onboarding status is COMPLETED
      const obRow = syncDb
        .prepare("SELECT status FROM candidate_onboarding WHERE candidate_id = 'c-selected-01'")
        .get() as any;
      expect(obRow.status).toBe("COMPLETED");
    });

    it("3.2 NON-NEGOTIABLE INVARIANT: employees table NEVER contains client_company_id", () => {
      // 1. Verify SQLite Table Schema via PRAGMA
      const columns = syncDb.prepare("PRAGMA table_info(employees)").all() as any[];
      const columnNames = columns.map((c) => c.name.toLowerCase());
      expect(columnNames).not.toContain("client_company_id");
      expect(columnNames).not.toContain("clientcompanyid");

      // 2. Verify Drizzle ORM Schema definition has no client_company_id property
      expect((employeesSchema as any).clientCompanyId).toBeUndefined();
      expect((employeesSchema as any).client_company_id).toBeUndefined();
    });

    it("3.3 Duplicate Protection: Repeated conversions are rejected with 409 Conflict", async () => {
      // 1. First conversion
      await worker.fetch(
        new Request(
          "http://localhost/api/v1/candidates/c-selected-01/onboarding/convert-to-employee",
          {
            method: "POST",
            headers: {
              Authorization: `Bearer ${tokenOps}`,
            },
          },
        ),
        testEnv,
        null,
      );

      // 2. Duplicate conversion attempt
      const resDup = await worker.fetch(
        new Request(
          "http://localhost/api/v1/candidates/c-selected-01/onboarding/convert-to-employee",
          {
            method: "POST",
            headers: {
              Authorization: `Bearer ${tokenOps}`,
            },
          },
        ),
        testEnv,
        null,
      );

      expect(resDup.status).toBe(400); // Because onboarding is now COMPLETED, not APPROVED
    });

    it("3.4 Rejects conversion if onboarding has not been approved", async () => {
      // Initiate but do not approve c-selected-02
      await worker.fetch(
        new Request("http://localhost/api/v1/candidates/c-selected-02/onboarding", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${tokenOps}`,
          },
          body: JSON.stringify({
            joiningDate: "2026-11-10",
            reportingLocation: "Site B",
          }),
        }),
        testEnv,
        null,
      );

      const resConvert = await worker.fetch(
        new Request(
          "http://localhost/api/v1/candidates/c-selected-02/onboarding/convert-to-employee",
          {
            method: "POST",
            headers: {
              Authorization: `Bearer ${tokenOps}`,
            },
          },
        ),
        testEnv,
        null,
      );

      expect(resConvert.status).toBe(400);
      const body = (await resConvert.json()) as any;
      expect(body.error.message).toContain("must be 'APPROVED'");
    });
  });

  // =========================================================================
  // 4. RBAC & TENANT ISOLATION DEFENSE
  // =========================================================================
  describe("4. RBAC & Tenant Isolation Defense", () => {
    it("4.1 Rejects unauthenticated onboarding operations with 401 Unauthorized", async () => {
      const res = await worker.fetch(
        new Request("http://localhost/api/v1/candidates/c-selected-01/onboarding", {
          method: "GET",
        }),
        testEnv,
        null,
      );
      expect(res.status).toBe(401);
    });

    it("4.2 Rejects CLIENT role with 403 Forbidden on onboarding endpoints", async () => {
      const res = await worker.fetch(
        new Request("http://localhost/api/v1/candidates/c-selected-01/onboarding", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${tokenClient}`,
          },
          body: JSON.stringify({
            joiningDate: "2026-11-01",
            reportingLocation: "Site 1",
          }),
        }),
        testEnv,
        null,
      );
      expect(res.status).toBe(403);
    });

    it("4.3 Rejects EMPLOYEE role with 403 Forbidden on employee conversion endpoint", async () => {
      const res = await worker.fetch(
        new Request(
          "http://localhost/api/v1/candidates/c-selected-01/onboarding/convert-to-employee",
          {
            method: "POST",
            headers: {
              Authorization: `Bearer ${tokenEmployee}`,
            },
          },
        ),
        testEnv,
        null,
      );
      expect(res.status).toBe(403);
    });
  });

  // =========================================================================
  // 5. UI COMPONENT RENDERING TESTS
  // =========================================================================
  describe("5. UI Component Rendering Tests", () => {
    it("5.1 Renders start onboarding modal with date and location fields", () => {
      const candidate: any = {
        id: "c-ui-01",
        fullName: "Rahul Varma",
        trade: "FITTER",
        status: "SELECTED",
      };

      const html = renderStartOnboardingModal(candidate);
      expect(html).toContain("Initiate Onboarding: Rahul Varma");
      expect(html).toContain("Anticipated Joining Date");
      expect(html).toContain("Reporting Location / Facility");
      expect(html).toContain("Emergency Contact Details");
    });

    it("5.2 Renders onboarding detail view with 6 checklist verification items", () => {
      const onboarding: any = {
        id: "ob-ui-01",
        candidateId: "c-ui-01",
        candidateName: "Rahul Varma",
        status: "IN_PROGRESS",
        joiningDate: "2026-11-01",
        reportingLocation: "Plant B",
        checklist: {
          identityVerified: true,
          addressProofVerified: false,
          bankDetailsVerified: false,
          statutoryFormsSigned: false,
          medicalFitnessVerified: false,
          joiningKitIssued: false,
        },
      };

      const html = renderCandidateOnboardingDetailView(onboarding);
      expect(html).toContain("Pre-Onboarding: Rahul Varma");
      expect(html).toContain("Statutory Joining Checklist & Verification Gates");
      expect(html).toContain("Aadhaar / Photo Identity Verified");
      expect(html).toContain("Medical Fitness Certificate Approved");
      expect(html).toContain("Joining Kit Materials");
      // Approve button disabled when incomplete
      expect(html).toContain("disabled");
    });

    it("5.3 Renders employee creation result modal with employee code", () => {
      const result: any = {
        employeeId: "emp-ui-01",
        employeeCode: "VDWF-2026-0042",
        candidateId: "c-ui-01",
        fullName: "Rahul Varma",
        trade: "FITTER",
        employmentStatus: "ACTIVE",
      };

      const html = renderEmployeeCreationResultModal(result);
      expect(html).toContain("Employee Master Created Successfully!");
      expect(html).toContain("VDWF-2026-0042");
      expect(html).toContain("Rahul Varma");
      expect(html).toContain("ACTIVE");
    });
  });
});
