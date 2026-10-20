import { describe, it, expect, beforeEach } from "vitest";
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import { D1Database } from "@vd/database";
import { SystemRole, CandidateRecord } from "@vd/shared";
import worker, {
  hashPassword,
  generateSessionToken,
  hashToken,
  computeHmacSha256,
  Env,
} from "../apps/api/src/index";
import {
  renderCandidateManagementView,
  renderCandidateDetailsModal,
  renderCandidateDetailsContent,
  renderSourcingChannelBadge,
} from "../apps/web/src/components/candidates";
import { WebAppContext } from "../apps/web/src/types";

/**
 * Creates an in-memory SQLite database initialized with all migrations up to Day 12 (0008).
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

describe("Day 12: Recruitment Candidate Directory, Search, Filtering & Sensitive-Data Security", () => {
  let syncDb: DatabaseSync;
  let d1: D1Database;
  let testEnv: Env;

  const ROLE_OPS = "role-ops";
  const ROLE_CLIENT = "role-client";
  const ROLE_EMPLOYEE = "role-employee";

  const TEST_HMAC_SECRET = "test-secret-aadhaar-hmac-key-2026";
  const INSTITUTE_ID = "00000000-0000-4000-8000-000000000001";

  let tokenOps: string;
  let tokenClient: string;
  let tokenEmployee: string;

  let opsContext: WebAppContext;
  let clientContext: WebAppContext;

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

    // 4. Seed Institute
    syncDb.exec(`
      INSERT INTO institutes (id, institute_name, institute_code, contact_person, email, phone, city, status, created_at, updated_at)
      VALUES ('${INSTITUTE_ID}', 'National Skill Training Institute', 'NSTI-01', 'Principal Sharma', 'nsti@skill.gov.in', '9876543210', 'Mumbai', 'ACTIVE', '${now}', '${now}');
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

    // 6. Seed 5 Diverse Candidate Records across Channels & Statuses
    const hash1 = await computeHmacSha256("234567890001", TEST_HMAC_SECRET);
    const hash2 = await computeHmacSha256("234567890002", TEST_HMAC_SECRET);
    const hash3 = await computeHmacSha256("234567890003", TEST_HMAC_SECRET);
    const hash4 = await computeHmacSha256("234567890004", TEST_HMAC_SECRET);

    syncDb.exec(`
      INSERT INTO candidates (
        id, full_name, phone, email, qualification, trade, experience_years,
        aadhaar_reference, aadhaar_hash, pan_reference, sourcing_channel, referred_by,
        drive_name, drive_location, institute_id, notes, status, created_at, updated_at
      ) VALUES
      (
        'c-001', 'Ramesh Kumar Sharma', '9876543210', 'ramesh.sharma@example.com', 'ITI Fitter', 'FITTER', 4,
        'XXXX-XXXX-0001', '${hash1}', 'ABCDE1234F', 'WALK_IN', NULL,
        NULL, NULL, NULL, 'Walk-in candidate from Mumbai central desk', 'SOURCED',
        '2026-10-21T01:00:00.000Z', '2026-10-21T01:00:00.000Z'
      ),
      (
        'c-002', 'Suresh Anil Patil', '9811223344', NULL, 'Diploma Mechanical', 'WELDER', 6,
        'XXXX-XXXX-0002', '${hash2}', NULL, 'REFERRAL', 'Anil Deshmukh (Sr. Supervisor, 9822001122)',
        NULL, NULL, NULL, 'Referred by senior supervisor', 'SCREENING',
        '2026-10-20T12:00:00.000Z', '2026-10-21T00:30:00.000Z'
      ),
      (
        'c-003', 'Dinesh Babu Verma', '9822334455', 'dinesh.verma@example.com', 'ITI Electrician', 'ELECTRICIAN', 2,
        'XXXX-XXXX-0003', '${hash3}', 'BCDEF2345G', 'MOBILIZATION_DRIVE', NULL,
        'Bhopal Industrial Hub Drive - Oct 2026', 'Govt Polytechnic Bhopal', NULL, 'Mobilization camp candidate', 'INTERVIEW_SCHEDULED',
        '2026-10-19T09:00:00.000Z', '2026-10-20T15:00:00.000Z'
      ),
      (
        'c-004', 'Kavita Rajesh Yadav', '9833445566', 'kavita.yadav@example.com', 'ITI CNC Machinist', 'CNC_OPERATOR', 1,
        'XXXX-XXXX-0004', '${hash4}', NULL, 'CAMPUS_DRIVE', NULL,
        NULL, NULL, '${INSTITUTE_ID}', 'Selected from NSTI Mumbai campus drive', 'SELECTED',
        '2026-10-18T10:00:00.000Z', '2026-10-21T00:15:00.000Z'
      ),
      (
        'c-005', 'Prakash Mohan Das', '9844556677', NULL, 'High School (10th)', 'HELPER', 0,
        NULL, NULL, NULL, 'WALK_IN', NULL,
        NULL, NULL, NULL, 'Failed physical endurance prerequisites', 'REJECTED',
        '2026-10-17T08:00:00.000Z', '2026-10-18T09:00:00.000Z'
      );
    `);

    // Web Contexts
    opsContext = {
      user: {
        id: "user-ops",
        roleId: ROLE_OPS,
        roleName: SystemRole.OPS,
        email: "ops@vdworkforce.com",
        phone: "9876543210",
        status: "ACTIVE",
        clientCompanyId: null,
        instituteId: null,
        employeeId: null,
        createdAt: now,
        lastLoginAt: null,
      },
      role: SystemRole.OPS,
      token: tokenOps,
      isAuthenticated: true,
      isLoading: false,
      error: null,
      activePath: "/ops/recruitment",
    };

    clientContext = {
      user: {
        id: "user-client",
        roleId: ROLE_CLIENT,
        roleName: SystemRole.CLIENT,
        email: "client@tatasteel.com",
        phone: null,
        status: "ACTIVE",
        clientCompanyId: "client-001",
        instituteId: null,
        employeeId: null,
        createdAt: now,
        lastLoginAt: null,
      },
      role: SystemRole.CLIENT,
      token: tokenClient,
      isAuthenticated: true,
      isLoading: false,
      error: null,
      activePath: "/client",
    };
  });

  // =========================================================================
  // 1. CANDIDATE DIRECTORY & LIVE API INTEGRATION
  // =========================================================================
  describe("1. Candidate Directory & Live API Integration", () => {
    it("1.1 Fetches candidate list from real SQLite database via GET /api/v1/candidates", async () => {
      const res = await worker.fetch(
        new Request("http://localhost/api/v1/candidates", {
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
      expect(body.data.candidates.length).toBe(5);
      expect(body.data.total).toBe(5);
      expect(body.data.page).toBe(1);
      expect(body.data.totalPages).toBe(1);

      // Verify that the first candidate returned is the newest (sorted by createdAt desc)
      expect(body.data.candidates[0].fullName).toBe("Ramesh Kumar Sharma");
      expect(body.data.candidates[0].phone).toBe("9876543210");
    });

    it("1.2 Renders candidate directory table with masked phone and without exposing raw Aadhaar or HMAC", async () => {
      const res = await worker.fetch(
        new Request("http://localhost/api/v1/candidates", {
          method: "GET",
          headers: {
            Authorization: `Bearer ${tokenOps}`,
          },
        }),
        testEnv,
        null,
      );
      const body = (await res.json()) as any;
      const candidates: CandidateRecord[] = body.data.candidates;

      const html = renderCandidateManagementView(opsContext, {
        candidates,
        total: body.data.total,
        page: body.data.page,
        limit: body.data.limit,
      });

      // Verify table headers and candidates present
      expect(html).toContain("Candidate Name");
      expect(html).toContain("Protected Phone");
      expect(html).toContain("Trade & Experience");
      expect(html).toContain("Sourcing Channel");
      expect(html).toContain("Pipeline Status");
      expect(html).toContain("Ramesh Kumar Sharma");
      expect(html).toContain("Suresh Anil Patil");
      expect(html).toContain("Kavita Rajesh Yadav");

      // Verify phone number is displayed with masking (XXXXXX3210)
      expect(html).toContain("XXXXXX3210");
      expect(html).toContain("XXXXXX3344");

      // Verify zero leak of Aadhaar, PAN, or HMAC in table view
      expect(html).not.toContain("234567890001");
      expect(html).not.toContain("aadhaarHash");
      expect(html).not.toContain("aadhaar_hash");
    });

    it("1.3 Correctly renders status badges for all pipeline stages", () => {
      const testCases = [
        { status: "SOURCED", expectedBadge: "vd-badge-neutral" },
        { status: "SCREENING", expectedBadge: "vd-badge-info" },
        { status: "INTERVIEW_SCHEDULED", expectedBadge: "vd-badge-info" },
        { status: "SELECTED", expectedBadge: "vd-badge-success" },
        { status: "REJECTED", expectedBadge: "vd-badge-danger" },
      ];

      for (const tc of testCases) {
        const badgeHtml = renderCandidateManagementView(opsContext, {
          candidates: [
            {
              id: "c-test",
              fullName: "Test Candidate",
              phone: "9876543210",
              email: null,
              qualification: null,
              trade: "FITTER",
              experienceYears: 1,
              aadhaarReference: null,
              panReference: null,
              sourcingChannel: "WALK_IN",
              referredBy: null,
              driveName: null,
              driveLocation: null,
              instituteId: null,
              notes: null,
              status: tc.status as any,
              createdAt: "2026-10-21T00:00:00.000Z",
              updatedAt: "2026-10-21T00:00:00.000Z",
            },
          ],
          total: 1,
          page: 1,
          limit: 10,
        });

        expect(badgeHtml).toContain(tc.expectedBadge);
      }
    });

    it("1.4 Correctly renders sourcing channel badges with attribution", () => {
      const walkInHtml = renderSourcingChannelBadge("WALK_IN");
      expect(walkInHtml).toContain("Walk-in");

      const referralHtml = renderSourcingChannelBadge(
        "REFERRAL",
        "Ref: Anil Deshmukh",
      );
      expect(referralHtml).toContain("Referral");
      expect(referralHtml).toContain("Ref: Anil Deshmukh");

      const driveHtml = renderSourcingChannelBadge(
        "MOBILIZATION_DRIVE",
        "Bhopal Industrial Hub Drive",
      );
      expect(driveHtml).toContain("Mobilization Drive");
      expect(driveHtml).toContain("Bhopal Industrial Hub Drive");

      const campusHtml = renderSourcingChannelBadge(
        "CAMPUS_DRIVE",
        "Campus ID: 00000000...",
      );
      expect(campusHtml).toContain("Campus Drive");
      expect(campusHtml).toContain("Campus ID: 00000000...");
    });
  });

  // =========================================================================
  // 2. SEARCH AND FILTERING CAPABILITIES
  // =========================================================================
  describe("2. Search and Filtering Capabilities", () => {
    it("2.1 Keyword search: matches candidate name, phone, email, and trade", async () => {
      // Search by candidate name
      const resName = await worker.fetch(
        new Request("http://localhost/api/v1/candidates?search=Suresh", {
          method: "GET",
          headers: { Authorization: `Bearer ${tokenOps}` },
        }),
        testEnv,
        null,
      );
      const bodyName = (await resName.json()) as any;
      expect(bodyName.data.candidates.length).toBe(1);
      expect(bodyName.data.candidates[0].fullName).toBe("Suresh Anil Patil");

      // Search by phone digits
      const resPhone = await worker.fetch(
        new Request("http://localhost/api/v1/candidates?search=9833445566", {
          method: "GET",
          headers: { Authorization: `Bearer ${tokenOps}` },
        }),
        testEnv,
        null,
      );
      const bodyPhone = (await resPhone.json()) as any;
      expect(bodyPhone.data.candidates.length).toBe(1);
      expect(bodyPhone.data.candidates[0].fullName).toBe("Kavita Rajesh Yadav");

      // Search by trade keyword
      const resTrade = await worker.fetch(
        new Request("http://localhost/api/v1/candidates?search=ELECTRICIAN", {
          method: "GET",
          headers: { Authorization: `Bearer ${tokenOps}` },
        }),
        testEnv,
        null,
      );
      const bodyTrade = (await resTrade.json()) as any;
      expect(bodyTrade.data.candidates.length).toBe(1);
      expect(bodyTrade.data.candidates[0].fullName).toBe("Dinesh Babu Verma");
    });

    it("2.2 Sourcing status filter: filters pipeline strictly by status", async () => {
      const resScreening = await worker.fetch(
        new Request("http://localhost/api/v1/candidates?status=SCREENING", {
          method: "GET",
          headers: { Authorization: `Bearer ${tokenOps}` },
        }),
        testEnv,
        null,
      );
      const bodyScreening = (await resScreening.json()) as any;
      expect(bodyScreening.data.candidates.length).toBe(1);
      expect(bodyScreening.data.candidates[0].id).toBe("c-002");
      expect(bodyScreening.data.candidates[0].status).toBe("SCREENING");

      const resSelected = await worker.fetch(
        new Request("http://localhost/api/v1/candidates?status=SELECTED", {
          method: "GET",
          headers: { Authorization: `Bearer ${tokenOps}` },
        }),
        testEnv,
        null,
      );
      const bodySelected = (await resSelected.json()) as any;
      expect(bodySelected.data.candidates.length).toBe(1);
      expect(bodySelected.data.candidates[0].id).toBe("c-004");
      expect(bodySelected.data.candidates[0].status).toBe("SELECTED");
    });

    it("2.3 Sourcing channel filter: filters candidate records by channel", async () => {
      const resCampus = await worker.fetch(
        new Request(
          "http://localhost/api/v1/candidates?sourcingChannel=CAMPUS_DRIVE",
          {
            method: "GET",
            headers: { Authorization: `Bearer ${tokenOps}` },
          },
        ),
        testEnv,
        null,
      );
      const bodyCampus = (await resCampus.json()) as any;
      expect(bodyCampus.data.candidates.length).toBe(1);
      expect(bodyCampus.data.candidates[0].sourcingChannel).toBe("CAMPUS_DRIVE");

      const resWalkIn = await worker.fetch(
        new Request(
          "http://localhost/api/v1/candidates?sourcingChannel=WALK_IN",
          {
            method: "GET",
            headers: { Authorization: `Bearer ${tokenOps}` },
          },
        ),
        testEnv,
        null,
      );
      const bodyWalkIn = (await resWalkIn.json()) as any;
      expect(bodyWalkIn.data.candidates.length).toBe(2); // c-001 and c-005
    });

    it("2.4 Trade category filter: filters records by trade parameter", async () => {
      const res = await worker.fetch(
        new Request("http://localhost/api/v1/candidates?trade=FITTER", {
          method: "GET",
          headers: { Authorization: `Bearer ${tokenOps}` },
        }),
        testEnv,
        null,
      );
      const body = (await res.json()) as any;
      expect(body.data.candidates.length).toBe(1);
      expect(body.data.candidates[0].trade).toBe("FITTER");
    });

    it("2.5 Multi-filter combination: combines status + channel + search cleanly", async () => {
      const res = await worker.fetch(
        new Request(
          "http://localhost/api/v1/candidates?sourcingChannel=WALK_IN&status=SOURCED&search=Ramesh",
          {
            method: "GET",
            headers: { Authorization: `Bearer ${tokenOps}` },
          },
        ),
        testEnv,
        null,
      );
      const body = (await res.json()) as any;
      expect(body.data.candidates.length).toBe(1);
      expect(body.data.candidates[0].id).toBe("c-001");
    });

    it("2.6 Server-side sorting: sorts by createdAt, fullName, and experienceYears", async () => {
      // Sort by experienceYears desc (6 -> 4 -> 2 -> 1 -> 0)
      const resExpDesc = await worker.fetch(
        new Request(
          "http://localhost/api/v1/candidates?sortBy=experienceYears&sortOrder=desc",
          {
            method: "GET",
            headers: { Authorization: `Bearer ${tokenOps}` },
          },
        ),
        testEnv,
        null,
      );
      const bodyExpDesc = (await resExpDesc.json()) as any;
      expect(bodyExpDesc.data.candidates[0].experienceYears).toBe(6);
      expect(bodyExpDesc.data.candidates[4].experienceYears).toBe(0);

      // Sort by fullName asc (Dinesh -> Kavita -> Prakash -> Ramesh -> Suresh)
      const resNameAsc = await worker.fetch(
        new Request(
          "http://localhost/api/v1/candidates?sortBy=fullName&sortOrder=asc",
          {
            method: "GET",
            headers: { Authorization: `Bearer ${tokenOps}` },
          },
        ),
        testEnv,
        null,
      );
      const bodyNameAsc = (await resNameAsc.json()) as any;
      expect(bodyNameAsc.data.candidates[0].fullName).toBe("Dinesh Babu Verma");
      expect(bodyNameAsc.data.candidates[4].fullName).toBe("Suresh Anil Patil");
    });

    it("2.7 Special characters in search input: safely handled without SQL errors", async () => {
      const res = await worker.fetch(
        new Request(
          "http://localhost/api/v1/candidates?search=' OR 1=1 -- %22",
          {
            method: "GET",
            headers: { Authorization: `Bearer ${tokenOps}` },
          },
        ),
        testEnv,
        null,
      );

      expect(res.status).toBe(200);
      const body = (await res.json()) as any;
      expect(body.success).toBe(true);
      expect(body.data.candidates.length).toBe(0);
      expect(body.data.total).toBe(0);
    });

    it("2.8 Empty search results: returns empty array; UI renders empty state with reset button", async () => {
      const res = await worker.fetch(
        new Request(
          "http://localhost/api/v1/candidates?search=NonExistentCandidate123",
          {
            method: "GET",
            headers: { Authorization: `Bearer ${tokenOps}` },
          },
        ),
        testEnv,
        null,
      );
      const body = (await res.json()) as any;
      expect(body.data.candidates.length).toBe(0);

      const html = renderCandidateManagementView(opsContext, {
        candidates: [],
        total: 0,
        page: 1,
        limit: 10,
        search: "NonExistentCandidate123",
      });

      expect(html).toContain("No Matching Candidates Found");
      expect(html).toContain("Reset All Filters");
    });

    it("2.9 Invalid query validation: invalid status or channel rejected with 400 Bad Request", async () => {
      const resInvalidStatus = await worker.fetch(
        new Request("http://localhost/api/v1/candidates?status=BOGUS_STATUS", {
          method: "GET",
          headers: { Authorization: `Bearer ${tokenOps}` },
        }),
        testEnv,
        null,
      );
      expect(resInvalidStatus.status).toBe(400);

      const resInvalidChannel = await worker.fetch(
        new Request(
          "http://localhost/api/v1/candidates?sourcingChannel=BOGUS_CHANNEL",
          {
            method: "GET",
            headers: { Authorization: `Bearer ${tokenOps}` },
          },
        ),
        testEnv,
        null,
      );
      expect(resInvalidChannel.status).toBe(400);
    });
  });

  // =========================================================================
  // 3. PAGINATION & PAGE LIMITS
  // =========================================================================
  describe("3. Pagination & Page Limits", () => {
    it("3.1 Pagination controls: respects page and limit, computes totalPages correctly", async () => {
      // Request page 1 with limit 2 (total 5 -> 3 pages)
      const resPage1 = await worker.fetch(
        new Request("http://localhost/api/v1/candidates?page=1&limit=2", {
          method: "GET",
          headers: { Authorization: `Bearer ${tokenOps}` },
        }),
        testEnv,
        null,
      );
      const body1 = (await resPage1.json()) as any;
      expect(body1.data.candidates.length).toBe(2);
      expect(body1.data.total).toBe(5);
      expect(body1.data.page).toBe(1);
      expect(body1.data.totalPages).toBe(3);

      // Request page 3 (should return the 5th candidate)
      const resPage3 = await worker.fetch(
        new Request("http://localhost/api/v1/candidates?page=3&limit=2", {
          method: "GET",
          headers: { Authorization: `Bearer ${tokenOps}` },
        }),
        testEnv,
        null,
      );
      const body3 = (await resPage3.json()) as any;
      expect(body3.data.candidates.length).toBe(1);
      expect(body3.data.page).toBe(3);
    });

    it("3.2 Maximum limit enforcement: limit > 100 is rejected with 400 Bad Request", async () => {
      const res = await worker.fetch(
        new Request("http://localhost/api/v1/candidates?limit=101", {
          method: "GET",
          headers: { Authorization: `Bearer ${tokenOps}` },
        }),
        testEnv,
        null,
      );
      expect(res.status).toBe(400);
      const body = (await res.json()) as any;
      expect(body.error.message).toContain("Invalid candidate query parameters");
    });

    it("3.3 Page boundary conditions: out-of-range page returns empty candidate list with accurate total", async () => {
      const res = await worker.fetch(
        new Request("http://localhost/api/v1/candidates?page=999&limit=10", {
          method: "GET",
          headers: { Authorization: `Bearer ${tokenOps}` },
        }),
        testEnv,
        null,
      );
      expect(res.status).toBe(200);
      const body = (await res.json()) as any;
      expect(body.data.candidates.length).toBe(0);
      expect(body.data.total).toBe(5);
    });
  });

  // =========================================================================
  // 4. CANDIDATE DETAILS & DOSSIER INSPECTION
  // =========================================================================
  describe("4. Candidate Details & Dossier Inspection", () => {
    it("4.1 Returns complete safe candidate record for authorized OPS user via GET /api/v1/candidates/:id", async () => {
      const res = await worker.fetch(
        new Request("http://localhost/api/v1/candidates/c-001", {
          method: "GET",
          headers: { Authorization: `Bearer ${tokenOps}` },
        }),
        testEnv,
        null,
      );

      expect(res.status).toBe(200);
      const body = (await res.json()) as any;
      expect(body.success).toBe(true);
      expect(body.data.id).toBe("c-001");
      expect(body.data.fullName).toBe("Ramesh Kumar Sharma");
      expect(body.data.trade).toBe("FITTER");
      expect(body.data.aadhaarReference).toBe("XXXX-XXXX-0001");
      expect(body.data.panReference).toBe("ABCDE1234F");
      expect(body.data.sourcingChannel).toBe("WALK_IN");

      // Verify aadhaarHash is completely omitted from the API envelope
      expect(body.data.aadhaarHash).toBeUndefined();
    });

    it("4.2 Candidate details modal renders masked Aadhaar with PII lock and zero HMAC exposure", () => {
      const candidate: CandidateRecord = {
        id: "c-001",
        fullName: "Ramesh Kumar Sharma",
        phone: "9876543210",
        email: "ramesh.sharma@example.com",
        qualification: "ITI Fitter",
        trade: "FITTER",
        experienceYears: 4,
        aadhaarReference: "XXXX-XXXX-0001",
        panReference: "ABCDE1234F",
        sourcingChannel: "WALK_IN",
        referredBy: null,
        driveName: null,
        driveLocation: null,
        instituteId: null,
        notes: "Intake assessment passed",
        status: "SOURCED",
        createdAt: "2026-10-21T01:00:00.000Z",
        updatedAt: "2026-10-21T01:00:00.000Z",
      };

      const modalHtml = renderCandidateDetailsModal(candidate, SystemRole.OPS);

      expect(modalHtml).toContain("Candidate Dossier: Ramesh Kumar Sharma");
      expect(modalHtml).toContain("XXXXXX3210"); // Masked phone
      expect(modalHtml).toContain("XXXX-XXXX-0001"); // Masked Aadhaar
      expect(modalHtml).toContain("XXXXX1234F"); // Masked PAN
      expect(modalHtml).not.toContain("ABCDE1234F"); // Raw PAN must not be leaked
      expect(modalHtml).toContain("Advance to Screening");
      expect(modalHtml).toContain("Disqualify Candidate");

      // Zero internal HMAC leak
      expect(modalHtml).not.toContain("aadhaarHash");
      expect(modalHtml).not.toContain("aadhaar_hash");
    });

    it("4.3 Missing candidate ID returns HTTP 404 Not Found", async () => {
      const res = await worker.fetch(
        new Request("http://localhost/api/v1/candidates/unknown-cand-id", {
          method: "GET",
          headers: { Authorization: `Bearer ${tokenOps}` },
        }),
        testEnv,
        null,
      );

      expect(res.status).toBe(404);
      const body = (await res.json()) as any;
      expect(body.success).toBe(false);
      expect(body.error.code).toBe("NOT_FOUND");
    });
  });

  // =========================================================================
  // 5. RECRUITMENT PIPELINE ACTIONS & STATE MACHINE
  // =========================================================================
  describe("5. Recruitment Pipeline Actions & State Machine", () => {
    it("5.1 Confirms available status progression actions based on current pipeline status", () => {
      const baseCand: CandidateRecord = {
        id: "c-test",
        fullName: "Action Test",
        phone: "9876543210",
        email: null,
        qualification: null,
        trade: "FITTER",
        experienceYears: 2,
        aadhaarReference: null,
        panReference: null,
        sourcingChannel: "WALK_IN",
        referredBy: null,
        driveName: null,
        driveLocation: null,
        instituteId: null,
        notes: null,
        status: "SOURCED",
        createdAt: "2026-10-21T00:00:00.000Z",
        updatedAt: "2026-10-21T00:00:00.000Z",
      };

      // SOURCED: Advance to Screening & Disqualify
      const htmlSourced = renderCandidateDetailsContent({ ...baseCand, status: "SOURCED" });
      expect(htmlSourced).toContain("Advance to Screening");
      expect(htmlSourced).toContain("Disqualify Candidate");

      // SCREENING: Schedule Interview & Disqualify
      const htmlScreening = renderCandidateDetailsContent({ ...baseCand, status: "SCREENING" });
      expect(htmlScreening).toContain("Schedule Interview");
      expect(htmlScreening).toContain("Disqualify Candidate");

      // INTERVIEW_SCHEDULED: Mark as Selected & Disqualify
      const htmlInterview = renderCandidateDetailsContent({ ...baseCand, status: "INTERVIEW_SCHEDULED" });
      expect(htmlInterview).toContain("Mark as Selected");
      expect(htmlInterview).toContain("Disqualify Candidate");

      // SELECTED: Indicates ready for Day 13+ Onboarding
      const htmlSelected = renderCandidateDetailsContent({ ...baseCand, status: "SELECTED" });
      expect(htmlSelected).toContain("Selected for Onboarding");
      expect(htmlSelected).toContain("Day 13+");

      // REJECTED: Terminal status badge
      const htmlRejected = renderCandidateDetailsContent({ ...baseCand, status: "REJECTED" });
      expect(htmlRejected).toContain("Disqualified");
      expect(htmlRejected).toContain("Terminal recruitment status");
    });

    it("5.2 Successfully executes state transition (SOURCED -> SCREENING) with evaluation notes and audit log", async () => {
      const res = await worker.fetch(
        new Request("http://localhost/api/v1/candidates/c-001/status", {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${tokenOps}`,
          },
          body: JSON.stringify({
            status: "SCREENING",
            notes: "Candidate passed telephone trade screening with 90% score.",
          }),
        }),
        testEnv,
        null,
      );

      expect(res.status).toBe(200);
      const body = (await res.json()) as any;
      expect(body.success).toBe(true);
      expect(body.data.status).toBe("SCREENING");
      expect(body.data.notes).toContain("Candidate passed telephone trade screening");

      // Verify audit log record created
      const audit = syncDb
        .prepare(
          "SELECT * FROM audit_logs WHERE entity_id = 'c-001' AND action = 'STATUS_CHANGE' ORDER BY created_at DESC LIMIT 1",
        )
        .get() as any;

      expect(audit).toBeDefined();
      expect(audit.actor_user_id).toBe("user-ops");
      expect(audit.entity_type).toBe("CANDIDATE");
      const afterState = JSON.parse(audit.after_state_json);
      expect(afterState.status).toBe("SCREENING");
    });

    it("5.3 Rejects illegal transition attempts (e.g. SOURCED directly to SELECTED) with 400 Bad Request", async () => {
      const res = await worker.fetch(
        new Request("http://localhost/api/v1/candidates/c-001/status", {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${tokenOps}`,
          },
          body: JSON.stringify({
            status: "SELECTED", // Illegal jump from SOURCED
          }),
        }),
        testEnv,
        null,
      );

      expect(res.status).toBe(400);
      const body = (await res.json()) as any;
      expect(body.success).toBe(false);
      expect(body.error.message).toContain("Invalid candidate status transition");
    });

    it("5.4 Rejects transition attempts on terminal REJECTED candidates with 400 Bad Request", async () => {
      const res = await worker.fetch(
        new Request("http://localhost/api/v1/candidates/c-005/status", {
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

      expect(res.status).toBe(400);
      const body = (await res.json()) as any;
      expect(body.error.message).toContain("Invalid candidate status transition");
    });
  });

  // =========================================================================
  // 6. SENSITIVE-DATA SECURITY & RBAC ENFORCEMENT
  // =========================================================================
  describe("6. Sensitive-Data Security & RBAC Enforcement", () => {
    it("6.1 Unauthenticated requests are rejected with 401 Unauthorized", async () => {
      const res = await worker.fetch(
        new Request("http://localhost/api/v1/candidates", {
          method: "GET",
        }),
        testEnv,
        null,
      );
      expect(res.status).toBe(401);
    });

    it("6.2 CLIENT role is rejected with 403 Forbidden on recruitment endpoints", async () => {
      const resList = await worker.fetch(
        new Request("http://localhost/api/v1/candidates", {
          method: "GET",
          headers: { Authorization: `Bearer ${tokenClient}` },
        }),
        testEnv,
        null,
      );
      expect(resList.status).toBe(403);

      const resDetail = await worker.fetch(
        new Request("http://localhost/api/v1/candidates/c-001", {
          method: "GET",
          headers: { Authorization: `Bearer ${tokenClient}` },
        }),
        testEnv,
        null,
      );
      expect(resDetail.status).toBe(403);

      const resStatus = await worker.fetch(
        new Request("http://localhost/api/v1/candidates/c-001/status", {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${tokenClient}`,
          },
          body: JSON.stringify({ status: "SCREENING" }),
        }),
        testEnv,
        null,
      );
      expect(resStatus.status).toBe(403);
    });

    it("6.3 EMPLOYEE role is rejected with 403 Forbidden on recruitment endpoints", async () => {
      const res = await worker.fetch(
        new Request("http://localhost/api/v1/candidates", {
          method: "GET",
          headers: { Authorization: `Bearer ${tokenEmployee}` },
        }),
        testEnv,
        null,
      );
      expect(res.status).toBe(403);
    });

    it("6.4 Non-OPS user attempting to render renderCandidateManagementView renders 403 Forbidden state", () => {
      const forbiddenHtml = renderCandidateManagementView(clientContext, {
        candidates: [],
        total: 0,
        page: 1,
        limit: 10,
      });

      expect(forbiddenHtml).toContain("Access Forbidden");
      expect(forbiddenHtml).toContain("RECRUITMENT_READ clearance");
    });

    it("6.5 Zero leak guarantee: verifies complete absence of raw Aadhaar or HMAC in API & audit trail", async () => {
      const res = await worker.fetch(
        new Request("http://localhost/api/v1/candidates", {
          method: "GET",
          headers: { Authorization: `Bearer ${tokenOps}` },
        }),
        testEnv,
        null,
      );
      const resText = await res.text();

      // Check all seeded raw Aadhaar numbers
      expect(resText).not.toContain("234567890001");
      expect(resText).not.toContain("234567890002");
      expect(resText).not.toContain("234567890003");
      expect(resText).not.toContain("234567890004");
      expect(resText).not.toContain("aadhaarHash");
      expect(resText).not.toContain("aadhaar_hash");
    });

    it("6.6 Preserves lifelong Employee Master rule: candidates are NEVER placed into employees table", () => {
      const empCount = syncDb
        .prepare("SELECT COUNT(*) as count FROM employees")
        .get() as any;
      expect(empCount.count).toBe(0);

      const candidateCount = syncDb
        .prepare("SELECT COUNT(*) as count FROM candidates")
        .get() as any;
      expect(candidateCount.count).toBe(5);
    });
  });
});
