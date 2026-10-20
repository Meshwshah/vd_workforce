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

/**
 * Creates an in-memory SQLite database initialized with all migrations up to Day 11 (0008).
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
              const row = stmt.get(...values) as any;
              if (!row) return null;
              if (colName) return row[colName];
              return row;
            },
            async run() {
              const stmt = syncDb.prepare(query);
              const info = stmt.run(...values);
              return { success: true, meta: { changes: info.changes } };
            },
            async raw() {
              const stmt = syncDb.prepare(query);
              const rows = stmt.all(...values) as any[];
              return rows.map((r) => Object.values(r));
            },
          };
        },
        async first(colName?: string) {
          const stmt = syncDb.prepare(query);
          const row = stmt.get() as any;
          if (!row) return null;
          if (colName) return row[colName];
          return row;
        },
        async all() {
          const stmt = syncDb.prepare(query);
          const results = stmt.all();
          return { results, success: true };
        },
        async run() {
          const stmt = syncDb.prepare(query);
          const info = stmt.run();
          return { success: true, meta: { changes: info.changes } };
        },
        async raw() {
          const stmt = syncDb.prepare(query);
          const rows = stmt.all() as any[];
          return rows.map((r) => Object.values(r));
        },
      };
    },
    async batch(statements: any[]) {
      const results = [];
      for (const s of statements) {
        results.push(await s.run());
      }
      return results;
    },
    async exec(sql: string) {
      syncDb.exec(sql);
      return { count: 1, duration: 0 };
    },
    async dump() {
      return new ArrayBuffer(0);
    },
  };

  return { syncDb, d1 };
}

describe("Day 11: Candidate Sourcing & Intake Pipeline APIs", () => {
  let syncDb: DatabaseSync;
  let d1: D1Database;
  let testEnv: Env;

  const ROLE_OPS = "role-ops";
  const ROLE_CLIENT = "role-client";
  const ROLE_EMPLOYEE = "role-employee";

  const TEST_HMAC_SECRET = "test-secret-aadhaar-hmac-key-2026";
  const INSTITUTE_A_ID = "00000000-0000-4000-8000-000000000001";

  let tokenOps: string;
  let tokenClient: string;
  let tokenEmployee: string;

  beforeEach(async () => {
    const setup = setupTestDb();
    syncDb = setup.syncDb;
    d1 = setup.d1;

    testEnv = {
      ENVIRONMENT: "test",
      API_VERSION: "v1",
      DB: d1,
      CORS_ALLOWED_ORIGINS: "*",
      AADHAAR_HMAC_KEY: TEST_HMAC_SECRET,
    };

    // 1. Seed Roles
    const now = new Date().toISOString();
    syncDb.exec(`
      INSERT INTO roles (id, name, description, created_at, updated_at) VALUES
      ('${ROLE_OPS}', '${SystemRole.OPS}', 'Ops Admin', '${now}', '${now}'),
      ('${ROLE_CLIENT}', '${SystemRole.CLIENT}', 'Client Admin', '${now}', '${now}'),
      ('${ROLE_EMPLOYEE}', '${SystemRole.EMPLOYEE}', 'Employee', '${now}', '${now}');
    `);

    // 2. Seed Client Company
    syncDb.exec(`
      INSERT INTO client_companies (id, company_name, status, created_at, updated_at)
      VALUES ('client-001', 'Tata Steel Ltd', 'ACTIVE', '${now}', '${now}');
    `);

    // 3. Seed Users
    const pwdHash = await hashPassword("SecurePass@123");
    syncDb.exec(`
      INSERT INTO users (id, email, password_hash, role_id, status, client_company_id, created_at, updated_at) VALUES
      ('user-ops', 'ops@vdworkforce.com', '${pwdHash}', '${ROLE_OPS}', 'ACTIVE', NULL, '${now}', '${now}'),
      ('user-client', 'client@tatasteel.com', '${pwdHash}', '${ROLE_CLIENT}', 'ACTIVE', 'client-001', '${now}', '${now}'),
      ('user-emp', 'emp@vdworkforce.com', '${pwdHash}', '${ROLE_EMPLOYEE}', 'ACTIVE', NULL, '${now}', '${now}');
    `);

    // 4. Seed Institute (for CAMPUS_DRIVE)
    syncDb.exec(`
      INSERT INTO institutes (id, institute_name, institute_code, contact_person, email, phone, city, status, created_at, updated_at)
      VALUES ('${INSTITUTE_A_ID}', 'National Skill Training Institute', 'NSTI-01', 'Principal Sharma', 'nsti@skill.gov.in', '9876543210', 'Mumbai', 'ACTIVE', '${now}', '${now}');
    `);

    // 5. Establish Sessions
    tokenOps = generateSessionToken();
    const tokenOpsHash = await hashToken(tokenOps);
    const expiresAt = new Date(Date.now() + 86400000).toISOString();
    syncDb.exec(`
      INSERT INTO user_sessions (id, user_id, token_hash, expires_at, created_at)
      VALUES ('session-ops', 'user-ops', '${tokenOpsHash}', '${expiresAt}', '${now}');
    `);

    tokenClient = generateSessionToken();
    const tokenClientHash = await hashToken(tokenClient);
    syncDb.exec(`
      INSERT INTO user_sessions (id, user_id, token_hash, expires_at, created_at)
      VALUES ('session-client', 'user-client', '${tokenClientHash}', '${expiresAt}', '${now}');
    `);

    tokenEmployee = generateSessionToken();
    const tokenEmpHash = await hashToken(tokenEmployee);
    syncDb.exec(`
      INSERT INTO user_sessions (id, user_id, token_hash, expires_at, created_at)
      VALUES ('session-emp', 'user-emp', '${tokenEmpHash}', '${expiresAt}', '${now}');
    `);
  });

  // =========================================================================
  // 1. SOURCING CHANNEL TRACKING & REGISTRATION (POST /api/v1/candidates)
  // =========================================================================
  describe("1. Sourcing Channel Tracking & Registration", () => {
    it("1.1 Successfully registers a WALK_IN candidate and defaults status to SOURCED", async () => {
      const payload = {
        fullName: "Ramesh Kumar",
        phone: "+91 9876543210",
        email: "ramesh.kumar@example.com",
        qualification: "ITI Fitter",
        trade: "FITTER",
        experienceYears: 3,
        sourcingChannel: "WALK_IN",
        notes: "Candidate arrived at primary office intake desk",
      };

      const res = await worker.fetch(
        new Request("http://localhost/api/v1/candidates", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${tokenOps}`,
          },
          body: JSON.stringify(payload),
        }),
        testEnv,
        null,
      );

      expect(res.status).toBe(201);
      const body = await res.json() as any;
      expect(body.success).toBe(true);
      expect(body.data.fullName).toBe("Ramesh Kumar");
      expect(body.data.phone).toBe("9876543210"); // Normalized
      expect(body.data.trade).toBe("FITTER");
      expect(body.data.sourcingChannel).toBe("WALK_IN");
      expect(body.data.status).toBe("SOURCED");
      expect(body.data.experienceYears).toBe(3);
      expect(body.data.aadhaarHash).toBeUndefined(); // Never returned
    });

    it("1.2 Successfully registers a REFERRAL candidate with referredBy attribution", async () => {
      const payload = {
        fullName: "Suresh Patil",
        phone: "9876543211",
        trade: "WELDER",
        experienceYears: 5,
        sourcingChannel: "REFERRAL",
        referredBy: "Anil Deshmukh (Sr. Supervisor, 9822001122)",
      };

      const res = await worker.fetch(
        new Request("http://localhost/api/v1/candidates", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${tokenOps}`,
          },
          body: JSON.stringify(payload),
        }),
        testEnv,
        null,
      );

      expect(res.status).toBe(201);
      const body = await res.json() as any;
      expect(body.data.sourcingChannel).toBe("REFERRAL");
      expect(body.data.referredBy).toBe("Anil Deshmukh (Sr. Supervisor, 9822001122)");
    });

    it("1.3 Rejects REFERRAL candidate if referredBy attribution is missing or empty", async () => {
      const payload = {
        fullName: "Suresh Patil",
        phone: "9876543211",
        trade: "WELDER",
        sourcingChannel: "REFERRAL",
        referredBy: "",
      };

      const res = await worker.fetch(
        new Request("http://localhost/api/v1/candidates", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${tokenOps}`,
          },
          body: JSON.stringify(payload),
        }),
        testEnv,
        null,
      );

      expect(res.status).toBe(400);
      const body = await res.json() as any;
      expect(body.success).toBe(false);
      expect(body.error.message).toContain("Invalid candidate registration data");
    });

    it("1.4 Successfully registers a MOBILIZATION_DRIVE candidate with drive details", async () => {
      const payload = {
        fullName: "Dinesh Verma",
        phone: "9876543212",
        trade: "ELECTRICIAN",
        experienceYears: 2,
        sourcingChannel: "MOBILIZATION_DRIVE",
        driveName: "Bhopal Industrial Hub Drive - Oct 2026",
        driveLocation: "Govt Polytechnic Bhopal",
      };

      const res = await worker.fetch(
        new Request("http://localhost/api/v1/candidates", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${tokenOps}`,
          },
          body: JSON.stringify(payload),
        }),
        testEnv,
        null,
      );

      expect(res.status).toBe(201);
      const body = await res.json() as any;
      expect(body.data.sourcingChannel).toBe("MOBILIZATION_DRIVE");
      expect(body.data.driveName).toBe("Bhopal Industrial Hub Drive - Oct 2026");
      expect(body.data.driveLocation).toBe("Govt Polytechnic Bhopal");
    });

    it("1.5 Rejects MOBILIZATION_DRIVE candidate if driveName is missing", async () => {
      const payload = {
        fullName: "Dinesh Verma",
        phone: "9876543212",
        trade: "ELECTRICIAN",
        sourcingChannel: "MOBILIZATION_DRIVE",
      };

      const res = await worker.fetch(
        new Request("http://localhost/api/v1/candidates", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${tokenOps}`,
          },
          body: JSON.stringify(payload),
        }),
        testEnv,
        null,
      );

      expect(res.status).toBe(400);
      const body = await res.json() as any;
      expect(body.success).toBe(false);
      expect(body.error.message).toContain("Invalid candidate registration data");
    });

    it("1.6 Successfully registers a CAMPUS_DRIVE candidate referencing an existing institute", async () => {
      const payload = {
        fullName: "Kavita Yadav",
        phone: "9876543213",
        trade: "CNC_OPERATOR",
        experienceYears: 0,
        sourcingChannel: "CAMPUS_DRIVE",
        instituteId: INSTITUTE_A_ID,
      };

      const res = await worker.fetch(
        new Request("http://localhost/api/v1/candidates", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${tokenOps}`,
          },
          body: JSON.stringify(payload),
        }),
        testEnv,
        null,
      );

      expect(res.status).toBe(201);
      const body = await res.json() as any;
      expect(body.data.sourcingChannel).toBe("CAMPUS_DRIVE");
      expect(body.data.instituteId).toBe(INSTITUTE_A_ID);
    });

    it("1.7 Rejects CAMPUS_DRIVE candidate if instituteId is missing or referenced institute does not exist", async () => {
      const payloadMissing = {
        fullName: "Kavita Yadav",
        phone: "9876543213",
        trade: "CNC_OPERATOR",
        sourcingChannel: "CAMPUS_DRIVE",
      };

      const res1 = await worker.fetch(
        new Request("http://localhost/api/v1/candidates", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${tokenOps}`,
          },
          body: JSON.stringify(payloadMissing),
        }),
        testEnv,
        null,
      );
      expect(res1.status).toBe(400);

      const payloadUnknown = {
        fullName: "Kavita Yadav",
        phone: "9876543213",
        trade: "CNC_OPERATOR",
        sourcingChannel: "CAMPUS_DRIVE",
        instituteId: "99999999-9999-4999-8999-999999999999",
      };

      const res2 = await worker.fetch(
        new Request("http://localhost/api/v1/candidates", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${tokenOps}`,
          },
          body: JSON.stringify(payloadUnknown),
        }),
        testEnv,
        null,
      );
      expect(res2.status).toBe(400);
      const body2 = await res2.json() as any;
      expect(body2.error.message).toContain("Referenced institute does not exist");
    });
  });

  // =========================================================================
  // 2. DUPLICATE DEFENSE (PHONE DEDUPLICATION & KEYED HMAC AADHAAR DEDUPLICATION)
  // =========================================================================
  describe("2. Duplicate Defense (Phone & Aadhaar HMAC Deduplication)", () => {
    it("2.1 Rejects registration with 409 Conflict when phone already exists (with format normalization)", async () => {
      // First candidate: registered with clean 10-digit phone
      const candidate1 = {
        fullName: "Ajay Sharma",
        phone: "9811223344",
        trade: "RIGGER",
        sourcingChannel: "WALK_IN",
      };

      const res1 = await worker.fetch(
        new Request("http://localhost/api/v1/candidates", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${tokenOps}`,
          },
          body: JSON.stringify(candidate1),
        }),
        testEnv,
        null,
      );
      expect(res1.status).toBe(201);

      // Second candidate: tries to register with formatted phone (+91 98112-23344)
      const candidate2 = {
        fullName: "Ajay Sharma (Duplicate)",
        phone: "+91 98112 23344",
        trade: "RIGGER",
        sourcingChannel: "WALK_IN",
      };

      const res2 = await worker.fetch(
        new Request("http://localhost/api/v1/candidates", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${tokenOps}`,
          },
          body: JSON.stringify(candidate2),
        }),
        testEnv,
        null,
      );

      expect(res2.status).toBe(409);
      const body2 = await res2.json() as any;
      expect(body2.success).toBe(false);
      expect(body2.error.code).toBe("CONFLICT");
      expect(body2.error.message).toContain("A candidate with these identity credentials already exists");
    });

    it("2.2 Rejects registration with 409 Conflict when Aadhaar HMAC hash already exists", async () => {
      const aadhaarNumber = "234567890123";

      // First candidate with this Aadhaar
      const candidate1 = {
        fullName: "Vijay Kumar",
        phone: "9822334455",
        trade: "TURNER",
        aadhaarNumber,
        sourcingChannel: "WALK_IN",
      };

      const res1 = await worker.fetch(
        new Request("http://localhost/api/v1/candidates", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${tokenOps}`,
          },
          body: JSON.stringify(candidate1),
        }),
        testEnv,
        null,
      );
      expect(res1.status).toBe(201);
      const body1 = await res1.json() as any;
      expect(body1.data.aadhaarReference).toBe("XXXX-XXXX-0123");

      // Second candidate with a different phone number but the EXACT same Aadhaar
      const candidate2 = {
        fullName: "Vijay K (Duplicate Identity)",
        phone: "9833445566", // Different phone
        trade: "TURNER",
        aadhaarNumber, // Same Aadhaar
        sourcingChannel: "WALK_IN",
      };

      const res2 = await worker.fetch(
        new Request("http://localhost/api/v1/candidates", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${tokenOps}`,
          },
          body: JSON.stringify(candidate2),
        }),
        testEnv,
        null,
      );

      expect(res2.status).toBe(409);
      const body2 = await res2.json() as any;
      expect(body2.success).toBe(false);
      expect(body2.error.code).toBe("CONFLICT");
      expect(body2.error.message).toContain("A candidate with these identity credentials already exists");
    });

    it("2.3 Verifies raw Aadhaar is NEVER persisted; verifies aadhaarHash matches keyed HMAC", async () => {
      const rawAadhaar = "567890123456";
      const candidate = {
        fullName: "Sunil Mehta",
        phone: "9844556677",
        trade: "FITTER",
        aadhaarNumber: rawAadhaar,
        sourcingChannel: "WALK_IN",
      };

      const res = await worker.fetch(
        new Request("http://localhost/api/v1/candidates", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${tokenOps}`,
          },
          body: JSON.stringify(candidate),
        }),
        testEnv,
        null,
      );
      expect(res.status).toBe(201);

      // Direct inspection of SQLite database storage
      const storedRow = syncDb
        .prepare("SELECT * FROM candidates WHERE phone = '9844556677'")
        .get() as any;

      expect(storedRow).toBeDefined();
      expect(storedRow.aadhaar_reference).toBe("XXXX-XXXX-3456"); // Masked
      expect(storedRow.aadhaar_hash).toBeDefined();
      expect(storedRow.aadhaar_hash).not.toBe(rawAadhaar); // NOT raw Aadhaar

      // Verify the stored hash matches keyed HMAC-SHA256 with TEST_HMAC_SECRET
      const expectedHash = await computeHmacSha256(rawAadhaar, TEST_HMAC_SECRET);
      expect(storedRow.aadhaar_hash).toBe(expectedHash);

      // Verify raw Aadhaar does not appear anywhere in database text columns
      const allText = JSON.stringify(storedRow);
      expect(allText).not.toContain(rawAadhaar);
    });

    it("2.4 Verifies API responses and audit logs never expose aadhaarHash or raw Aadhaar", async () => {
      const rawAadhaar = "901234567890";
      const candidate = {
        fullName: "Pradeep Joshi",
        phone: "9855667788",
        trade: "ELECTRICIAN",
        aadhaarNumber: rawAadhaar,
        sourcingChannel: "WALK_IN",
      };

      const res = await worker.fetch(
        new Request("http://localhost/api/v1/candidates", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${tokenOps}`,
          },
          body: JSON.stringify(candidate),
        }),
        testEnv,
        null,
      );
      expect(res.status).toBe(201);
      const resText = await res.text();
      expect(resText).not.toContain(rawAadhaar);
      expect(resText).not.toContain("aadhaarHash");
      expect(resText).not.toContain("aadhaar_hash");

      // Verify Audit Log table
      const auditRow = syncDb
        .prepare(
          "SELECT * FROM audit_logs WHERE entity_type = 'CANDIDATE' AND action = 'CREATE' ORDER BY created_at DESC LIMIT 1",
        )
        .get() as any;

      expect(auditRow).toBeDefined();
      expect(auditRow.after_state_json).not.toContain(rawAadhaar);
      expect(auditRow.after_state_json).not.toContain("aadhaarHash");
      expect(auditRow.after_state_json).not.toContain("aadhaar_hash");
    });
  });

  // =========================================================================
  // 3. PIPELINE STATUS TRANSITIONS (PATCH /api/v1/candidates/:id/status)
  // =========================================================================
  describe("3. Pipeline Status Progression & State Machine Enforcement", () => {
    it("3.1 Rejects creation payload if caller attempts to bypass pipeline with privileged initial status", async () => {
      const payload = {
        fullName: "Bypasser Candidate",
        phone: "9866778899",
        trade: "WELDER",
        sourcingChannel: "WALK_IN",
        status: "SELECTED", // Privileged jump
      };

      const res = await worker.fetch(
        new Request("http://localhost/api/v1/candidates", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${tokenOps}`,
          },
          body: JSON.stringify(payload),
        }),
        testEnv,
        null,
      );

      expect(res.status).toBe(400);
      const body = await res.json() as any;
      expect(JSON.stringify(body.error)).toContain("Initial candidate status must be SOURCED");
    });

    it("3.2 Progression progression: SOURCED -> SCREENING -> INTERVIEW_SCHEDULED -> SELECTED", async () => {
      // Step 1: Create candidate in SOURCED
      const createRes = await worker.fetch(
        new Request("http://localhost/api/v1/candidates", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${tokenOps}`,
          },
          body: JSON.stringify({
            fullName: "Manish Tiwari",
            phone: "9877889900",
            trade: "MASON",
            sourcingChannel: "WALK_IN",
          }),
        }),
        testEnv,
        null,
      );
      const createBody = await createRes.json() as any;
      const candidateId = createBody.data.id;
      expect(createBody.data.status).toBe("SOURCED");

      // Step 2: Transition SOURCED -> SCREENING
      const resScreening = await worker.fetch(
        new Request(`http://localhost/api/v1/candidates/${candidateId}/status`, {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${tokenOps}`,
          },
          body: JSON.stringify({
            status: "SCREENING",
            notes: "Initial phone screening completed; basic trade competency confirmed",
          }),
        }),
        testEnv,
        null,
      );
      expect(resScreening.status).toBe(200);
      const bodyScreening = await resScreening.json() as any;
      expect(bodyScreening.data.status).toBe("SCREENING");
      expect(bodyScreening.data.notes).toContain("Initial phone screening completed");

      // Step 3: Transition SCREENING -> INTERVIEW_SCHEDULED
      const resInterview = await worker.fetch(
        new Request(`http://localhost/api/v1/candidates/${candidateId}/status`, {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${tokenOps}`,
          },
          body: JSON.stringify({
            status: "INTERVIEW_SCHEDULED",
            notes: "Interview scheduled for Friday at Jamshedpur training yard",
          }),
        }),
        testEnv,
        null,
      );
      expect(resInterview.status).toBe(200);
      const bodyInterview = await resInterview.json() as any;
      expect(bodyInterview.data.status).toBe("INTERVIEW_SCHEDULED");

      // Step 4: Transition INTERVIEW_SCHEDULED -> SELECTED
      const resSelected = await worker.fetch(
        new Request(`http://localhost/api/v1/candidates/${candidateId}/status`, {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${tokenOps}`,
          },
          body: JSON.stringify({
            status: "SELECTED",
            notes: "Candidate cleared technical assessment with 88% score",
          }),
        }),
        testEnv,
        null,
      );
      expect(resSelected.status).toBe(200);
      const bodySelected = await resSelected.json() as any;
      expect(bodySelected.data.status).toBe("SELECTED");

      // Verify audit logs generated for each transition
      const auditRows = syncDb
        .prepare(
          "SELECT action, before_state_json, after_state_json FROM audit_logs WHERE entity_id = ? AND action = 'STATUS_CHANGE' ORDER BY created_at ASC",
        )
        .all(candidateId) as any[];

      expect(auditRows.length).toBe(3);
      expect(JSON.parse(auditRows[0].before_state_json).status).toBe("SOURCED");
      expect(JSON.parse(auditRows[0].after_state_json).status).toBe("SCREENING");
      expect(JSON.parse(auditRows[1].before_state_json).status).toBe("SCREENING");
      expect(JSON.parse(auditRows[1].after_state_json).status).toBe("INTERVIEW_SCHEDULED");
      expect(JSON.parse(auditRows[2].before_state_json).status).toBe("INTERVIEW_SCHEDULED");
      expect(JSON.parse(auditRows[2].after_state_json).status).toBe("SELECTED");
    });

    it("3.3 Disallows illegal state jumps (e.g. SOURCED directly to SELECTED or HIRED)", async () => {
      // Create candidate in SOURCED
      const createRes = await worker.fetch(
        new Request("http://localhost/api/v1/candidates", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${tokenOps}`,
          },
          body: JSON.stringify({
            fullName: "Illegal Jump Candidate",
            phone: "9888990011",
            trade: "CARPENTER",
            sourcingChannel: "WALK_IN",
          }),
        }),
        testEnv,
        null,
      );
      const candidateId = (await createRes.json() as any).data.id;

      // Attempt illegal jump: SOURCED -> SELECTED
      const resIllegal = await worker.fetch(
        new Request(`http://localhost/api/v1/candidates/${candidateId}/status`, {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${tokenOps}`,
          },
          body: JSON.stringify({
            status: "SELECTED",
          }),
        }),
        testEnv,
        null,
      );

      expect(resIllegal.status).toBe(400);
      const bodyIllegal = await resIllegal.json() as any;
      expect(bodyIllegal.success).toBe(false);
      expect(bodyIllegal.error.message).toContain("Invalid candidate status transition");

      // Attempt illegal jump: SOURCED -> HIRED
      const resHired = await worker.fetch(
        new Request(`http://localhost/api/v1/candidates/${candidateId}/status`, {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${tokenOps}`,
          },
          body: JSON.stringify({
            status: "HIRED",
          }),
        }),
        testEnv,
        null,
      );
      expect(resHired.status).toBe(400);
    });

    it("3.4 Allows rejection from any active pipeline stage (SOURCED, SCREENING, INTERVIEW_SCHEDULED)", async () => {
      // Candidate 1: Rejected at SOURCED
      const res1 = await worker.fetch(
        new Request("http://localhost/api/v1/candidates", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${tokenOps}`,
          },
          body: JSON.stringify({
            fullName: "Reject Sourced",
            phone: "9899001122",
            trade: "HELPER",
            sourcingChannel: "WALK_IN",
          }),
        }),
        testEnv,
        null,
      );
      const id1 = (await res1.json() as any).data.id;

      const reject1 = await worker.fetch(
        new Request(`http://localhost/api/v1/candidates/${id1}/status`, {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${tokenOps}`,
          },
          body: JSON.stringify({
            status: "REJECTED",
            notes: "Candidate does not meet basic trade prerequisites",
          }),
        }),
        testEnv,
        null,
      );
      expect(reject1.status).toBe(200);
      expect((await reject1.json() as any).data.status).toBe("REJECTED");

      // Candidate cannot transition after terminal REJECTED status
      const retryAfterReject = await worker.fetch(
        new Request(`http://localhost/api/v1/candidates/${id1}/status`, {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${tokenOps}`,
          },
          body: JSON.stringify({
            status: "SCREENING",
          }),
        }),
        testEnv,
        null,
      );
      expect(retryAfterReject.status).toBe(400);
    });
  });

  // =========================================================================
  // 4. CANDIDATE RETRIEVAL & LISTING (GET /api/v1/candidates & /:id)
  // =========================================================================
  describe("4. Candidate Retrieval & Pipeline Listing", () => {
    beforeEach(async () => {
      const now = new Date().toISOString();
      syncDb.exec(`
        INSERT INTO candidates (id, full_name, phone, trade, sourcing_channel, status, created_at, updated_at) VALUES
        ('c-01', 'Amit Saxena', '9911001101', 'ELECTRICIAN', 'WALK_IN', 'SOURCED', '${now}', '${now}'),
        ('c-02', 'Bikram Singhania', '9911001102', 'FITTER', 'REFERRAL', 'SCREENING', '${now}', '${now}'),
        ('c-03', 'Chandan Das', '9911001103', 'FITTER', 'CAMPUS_DRIVE', 'INTERVIEW_SCHEDULED', '${now}', '${now}'),
        ('c-04', 'Deepak Ghosh', '9911001104', 'WELDER', 'MOBILIZATION_DRIVE', 'SELECTED', '${now}', '${now}');
      `);
    });

    it("4.1 Retrieves candidate by ID with all safe metadata", async () => {
      const res = await worker.fetch(
        new Request("http://localhost/api/v1/candidates/c-02", {
          method: "GET",
          headers: {
            Authorization: `Bearer ${tokenOps}`,
          },
        }),
        testEnv,
        null,
      );

      expect(res.status).toBe(200);
      const body = await res.json() as any;
      expect(body.data.id).toBe("c-02");
      expect(body.data.fullName).toBe("Bikram Singhania");
      expect(body.data.sourcingChannel).toBe("REFERRAL");
      expect(body.data.status).toBe("SCREENING");
    });

    it("4.2 Returns 404 for non-existent candidate ID", async () => {
      const res = await worker.fetch(
        new Request("http://localhost/api/v1/candidates/non-existent-candidate-id", {
          method: "GET",
          headers: {
            Authorization: `Bearer ${tokenOps}`,
          },
        }),
        testEnv,
        null,
      );

      expect(res.status).toBe(404);
      const body = await res.json() as any;
      expect(body.success).toBe(false);
      expect(body.error.code).toBe("NOT_FOUND");
    });

    it("4.3 Filters candidate pipeline by status", async () => {
      const res = await worker.fetch(
        new Request("http://localhost/api/v1/candidates?status=SCREENING", {
          method: "GET",
          headers: {
            Authorization: `Bearer ${tokenOps}`,
          },
        }),
        testEnv,
        null,
      );

      expect(res.status).toBe(200);
      const body = await res.json() as any;
      expect(body.data.candidates.length).toBe(1);
      expect(body.data.candidates[0].id).toBe("c-02");
    });

    it("4.4 Filters candidate pipeline by sourcing channel", async () => {
      const res = await worker.fetch(
        new Request("http://localhost/api/v1/candidates?sourcingChannel=CAMPUS_DRIVE", {
          method: "GET",
          headers: {
            Authorization: `Bearer ${tokenOps}`,
          },
        }),
        testEnv,
        null,
      );

      expect(res.status).toBe(200);
      const body = await res.json() as any;
      expect(body.data.candidates.length).toBe(1);
      expect(body.data.candidates[0].id).toBe("c-03");
    });

    it("4.5 Searches candidate pipeline by name or phone keyword", async () => {
      const res = await worker.fetch(
        new Request("http://localhost/api/v1/candidates?search=Singhania", {
          method: "GET",
          headers: {
            Authorization: `Bearer ${tokenOps}`,
          },
        }),
        testEnv,
        null,
      );

      expect(res.status).toBe(200);
      const body = await res.json() as any;
      expect(body.data.candidates.length).toBe(1);
      expect(body.data.candidates[0].fullName).toBe("Bikram Singhania");
    });

    it("4.6 Handles pagination parameters correctly", async () => {
      const res = await worker.fetch(
        new Request("http://localhost/api/v1/candidates?page=1&limit=2", {
          method: "GET",
          headers: {
            Authorization: `Bearer ${tokenOps}`,
          },
        }),
        testEnv,
        null,
      );

      expect(res.status).toBe(200);
      const body = await res.json() as any;
      expect(body.data.candidates.length).toBe(2);
      expect(body.data.total).toBe(4);
      expect(body.data.page).toBe(1);
      expect(body.data.limit).toBe(2);
      expect(body.data.totalPages).toBe(2);
    });
  });

  // =========================================================================
  // 5. RBAC & TENANT ISOLATION DEFENSE
  // =========================================================================
  describe("5. RBAC & Tenant Isolation Defense", () => {
    it("5.1 Rejects unauthenticated request with 401 Unauthorized", async () => {
      const res = await worker.fetch(
        new Request("http://localhost/api/v1/candidates", {
          method: "GET",
        }),
        testEnv,
        null,
      );
      expect(res.status).toBe(401);
    });

    it("5.2 Rejects CLIENT role with 403 Forbidden on recruitment endpoints", async () => {
      const resList = await worker.fetch(
        new Request("http://localhost/api/v1/candidates", {
          method: "GET",
          headers: {
            Authorization: `Bearer ${tokenClient}`,
          },
        }),
        testEnv,
        null,
      );
      expect(resList.status).toBe(403);

      const resCreate = await worker.fetch(
        new Request("http://localhost/api/v1/candidates", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${tokenClient}`,
          },
          body: JSON.stringify({
            fullName: "Unauthorized By Client",
            phone: "9922334455",
            trade: "FITTER",
          }),
        }),
        testEnv,
        null,
      );
      expect(resCreate.status).toBe(403);
    });

    it("5.3 Rejects EMPLOYEE role with 403 Forbidden on recruitment endpoints", async () => {
      const res = await worker.fetch(
        new Request("http://localhost/api/v1/candidates", {
          method: "GET",
          headers: {
            Authorization: `Bearer ${tokenEmployee}`,
          },
        }),
        testEnv,
        null,
      );
      expect(res.status).toBe(403);
    });

    it("5.4 Preserves lifelong Employee Master rule: candidates are NEVER inserted into employees table", async () => {
      // Register candidate
      const res = await worker.fetch(
        new Request("http://localhost/api/v1/candidates", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${tokenOps}`,
          },
          body: JSON.stringify({
            fullName: "Strict Candidate Only",
            phone: "9933445566",
            trade: "WELDER",
            sourcingChannel: "WALK_IN",
          }),
        }),
        testEnv,
        null,
      );
      expect(res.status).toBe(201);

      // Verify employees table remains completely unpolluted
      const employeeCount = syncDb
        .prepare("SELECT COUNT(*) as count FROM employees WHERE phone = '9933445566'")
        .get() as any;
      expect(employeeCount.count).toBe(0);

      // Verify candidate row is exclusively in candidates table
      const candidateCount = syncDb
        .prepare("SELECT COUNT(*) as count FROM candidates WHERE phone = '9933445566'")
        .get() as any;
      expect(candidateCount.count).toBe(1);
    });
  });
});
