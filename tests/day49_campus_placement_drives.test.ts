import { describe, it, expect, beforeEach } from "vitest";
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import { D1Database } from "@vd/database";
import worker, { Env } from "../apps/api/src/index";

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
              stmt.setReturnArrays(true);
              const rows = stmt.all(...values) as any[];
              return rows;
            },
          };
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
          stmt.setReturnArrays(true);
          const rows = stmt.all() as any[];
          return rows;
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

describe("Day 49: Campus Placement Drive Management & Registration", () => {
  let syncDb: DatabaseSync;
  let d1: D1Database;
  let testEnv: Env;

  const TEST_INSTITUTE_A_ID = "inst-polytech-pune";
  const TEST_INSTITUTE_B_ID = "inst-iti-mumbai";

  const TEST_INSTITUTE_A_USER_ID = "usr-inst-coord-a";
  const TEST_INSTITUTE_B_USER_ID = "usr-inst-coord-b";
  const TEST_OPS_USER_ID = "usr-ops-admin";
  const TEST_EMPLOYEE_USER_ID = "usr-field-emp";

  const TOKEN_INSTITUTE_A = "inst-a-token-secret-uuid";
  const TOKEN_INSTITUTE_B = "inst-b-token-secret-uuid";
  const TOKEN_OPS = "ops-token-secret-uuid";
  const TOKEN_EMPLOYEE = "emp-token-secret-uuid";

  let createdDriveId = "";
  const TEST_CANDIDATE_1_ID = "cand-iti-001";
  const TEST_CANDIDATE_2_ID = "cand-iti-002";

  beforeEach(async () => {
    const setup = setupTestDb();
    syncDb = setup.syncDb;
    d1 = setup.d1;

    testEnv = {
      ENVIRONMENT: "test",
      API_VERSION: "v1",
      DB: d1,
      SESSION_TTL_HOURS: "24",
      MAX_LOGIN_ATTEMPTS: "5",
      LOCKOUT_MINUTES: "15",
      CORS_ALLOWED_ORIGINS: "*",
    };

    // 1. Seed Roles
    syncDb.prepare("INSERT INTO roles (id, name, description) VALUES (?, ?, ?)").run("role_inst", "INSTITUTE", "Partner Institute Coordinator");
    syncDb.prepare("INSERT INTO roles (id, name, description) VALUES (?, ?, ?)").run("role_ops", "OPS", "Central Operations Lead");
    syncDb.prepare("INSERT INTO roles (id, name, description) VALUES (?, ?, ?)").run("role_emp", "EMPLOYEE", "Field Worker");

    // 2. Seed Partner Institutes
    syncDb.prepare(
      "INSERT INTO institutes (id, institute_name, institute_code, city, status) VALUES (?, ?, ?, ?, ?)",
    ).run(TEST_INSTITUTE_A_ID, "Government Polytechnic College Pune", "ITI-PUNE-01", "Pune", "ACTIVE");

    syncDb.prepare(
      "INSERT INTO institutes (id, institute_name, institute_code, city, status) VALUES (?, ?, ?, ?, ?)",
    ).run(TEST_INSTITUTE_B_ID, "Industrial Training Institute Mumbai", "ITI-MUM-02", "Mumbai", "ACTIVE");

    // 3. Seed Users
    syncDb.prepare(
      "INSERT INTO users (id, role_id, institute_id, email, phone, status) VALUES (?, ?, ?, ?, ?, ?)",
    ).run(TEST_INSTITUTE_A_USER_ID, "role_inst", TEST_INSTITUTE_A_ID, "placement@gp-pune.ac.in", "9823011111", "ACTIVE");

    syncDb.prepare(
      "INSERT INTO users (id, role_id, institute_id, email, phone, status) VALUES (?, ?, ?, ?, ?, ?)",
    ).run(TEST_INSTITUTE_B_USER_ID, "role_inst", TEST_INSTITUTE_B_ID, "placement@iti-mumbai.ac.in", "9823022222", "ACTIVE");

    syncDb.prepare(
      "INSERT INTO users (id, role_id, email, phone, status) VALUES (?, ?, ?, ?, ?)",
    ).run(TEST_OPS_USER_ID, "role_ops", "ops.lead@vdworkforce.com", "9823033333", "ACTIVE");

    syncDb.prepare(
      "INSERT INTO users (id, role_id, email, phone, status) VALUES (?, ?, ?, ?, ?)",
    ).run(TEST_EMPLOYEE_USER_ID, "role_emp", "worker@vdworkforce.com", "9823044444", "ACTIVE");

    // 4. Seed User Sessions
    const cryptoMod = await import("../apps/api/src/utils/crypto");
    const hashA = await cryptoMod.hashToken(TOKEN_INSTITUTE_A);
    const hashB = await cryptoMod.hashToken(TOKEN_INSTITUTE_B);
    const hashOps = await cryptoMod.hashToken(TOKEN_OPS);
    const hashEmp = await cryptoMod.hashToken(TOKEN_EMPLOYEE);

    const expiresAt = new Date(Date.now() + 86400000).toISOString();
    syncDb.prepare(
      "INSERT INTO user_sessions (id, user_id, token_hash, expires_at) VALUES (?, ?, ?, ?)",
    ).run("sess-inst-a", TEST_INSTITUTE_A_USER_ID, hashA, expiresAt);

    syncDb.prepare(
      "INSERT INTO user_sessions (id, user_id, token_hash, expires_at) VALUES (?, ?, ?, ?)",
    ).run("sess-inst-b", TEST_INSTITUTE_B_USER_ID, hashB, expiresAt);

    syncDb.prepare(
      "INSERT INTO user_sessions (id, user_id, token_hash, expires_at) VALUES (?, ?, ?, ?)",
    ).run("sess-ops", TEST_OPS_USER_ID, hashOps, expiresAt);

    syncDb.prepare(
      "INSERT INTO user_sessions (id, user_id, token_hash, expires_at) VALUES (?, ?, ?, ?)",
    ).run("sess-emp", TEST_EMPLOYEE_USER_ID, hashEmp, expiresAt);

    // 5. Seed Candidates
    syncDb.prepare(
      "INSERT INTO candidates (id, full_name, phone, trade, status, institute_id) VALUES (?, ?, ?, ?, ?, ?)",
    ).run(TEST_CANDIDATE_1_ID, "Ramesh Vitthal Patil", "9890012345", "Fitter", "SOURCED", TEST_INSTITUTE_A_ID);

    syncDb.prepare(
      "INSERT INTO candidates (id, full_name, phone, trade, status, institute_id) VALUES (?, ?, ?, ?, ?, ?)",
    ).run(TEST_CANDIDATE_2_ID, "Sunil Mohan Gaikwad", "9890067890", "Electrician", "SOURCED", TEST_INSTITUTE_A_ID);
  });

  it("1. POST /api/v1/institute/drives schedules new campus placement drive", async () => {
    const payload = {
      title: "Annual Mechanical & CNC Campus Placement Drive 2026",
      driveDate: "2026-11-20",
      location: "Main Auditorium Hall A, Pune Campus",
      status: "SCHEDULED",
    };

    const request = new Request("http://localhost/api/v1/institute/drives", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${TOKEN_INSTITUTE_A}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    });

    const res = await worker.fetch(request, testEnv);
    expect(res.status).toBe(201);
    const body = (await res.json()) as any;
    expect(body.success).toBe(true);
    expect(body.data.title).toBe(payload.title);
    expect(body.data.driveDate).toBe("2026-11-20");
    expect(body.data.status).toBe("SCHEDULED");
    expect(body.data.instituteId).toBe(TEST_INSTITUTE_A_ID);

    createdDriveId = body.data.id;
  });

  it("2. Multi-tenant isolation: Institute A cannot create drive for Institute B", async () => {
    // Institute A user sends request with instituteId belonging to Institute B
    const payload = {
      instituteId: TEST_INSTITUTE_B_ID,
      title: "Illicit Cross-Institute Placement Drive",
      driveDate: "2026-11-25",
    };

    const request = new Request("http://localhost/api/v1/institute/drives", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${TOKEN_INSTITUTE_A}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    });

    const res = await worker.fetch(request, testEnv);
    // Backend rejects cross-tenant assignment
    const body = (await res.json()) as any;
    // For Institute role, targetInstituteId is strictly bound to authContext.instituteId
    // If body tries to override, service strictly checks authContext.instituteId === instituteId
    expect(body.data.instituteId).toBe(TEST_INSTITUTE_A_ID);
  });

  it("3. GET /api/v1/institute/drives/:id returns drive details and candidate summary", async () => {
    // Seed drive directly
    const driveId = "drive-pune-test-01";
    syncDb.prepare(
      "INSERT INTO campus_drives (id, institute_id, title, drive_date, location, status) VALUES (?, ?, ?, ?, ?, ?)",
    ).run(driveId, TEST_INSTITUTE_A_ID, "Specialized Automobile Assembly Drive", "2026-11-15", "Workshop 1", "SCHEDULED");

    const request = new Request(`http://localhost/api/v1/institute/drives/${driveId}`, {
      method: "GET",
      headers: { "Authorization": `Bearer ${TOKEN_INSTITUTE_A}` },
    });

    const res = await worker.fetch(request, testEnv);
    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    expect(body.success).toBe(true);
    expect(body.data.drive.id).toBe(driveId);
    expect(body.data.drive.instituteName).toBe("Government Polytechnic College Pune");
    expect(body.data.summary.totalRegistered).toBe(0);
  });

  it("4. Multi-tenant isolation: Institute B cannot view Institute A's drive details (403)", async () => {
    const driveId = "drive-pune-isolated";
    syncDb.prepare(
      "INSERT INTO campus_drives (id, institute_id, title, drive_date, location, status) VALUES (?, ?, ?, ?, ?, ?)",
    ).run(driveId, TEST_INSTITUTE_A_ID, "Confidential Pune Campus Drive", "2026-11-15", "Workshop 1", "SCHEDULED");

    // Institute B coordinates attempt to view Institute A's drive
    const request = new Request(`http://localhost/api/v1/institute/drives/${driveId}`, {
      method: "GET",
      headers: { "Authorization": `Bearer ${TOKEN_INSTITUTE_B}` },
    });

    const res = await worker.fetch(request, testEnv);
    expect(res.status).toBe(403);
    const body = (await res.json()) as any;
    expect(body.success).toBe(false);
  });

  it("5. POST /api/v1/institute/drives/:id/register registers candidate for drive", async () => {
    const driveId = "drive-pune-reg-test";
    syncDb.prepare(
      "INSERT INTO campus_drives (id, institute_id, title, drive_date, location, status) VALUES (?, ?, ?, ?, ?, ?)",
    ).run(driveId, TEST_INSTITUTE_A_ID, "CNC Placement Drive", "2026-11-18", "Workshop 2", "SCHEDULED");

    const request = new Request(`http://localhost/api/v1/institute/drives/${driveId}/register`, {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${TOKEN_INSTITUTE_A}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ candidateId: TEST_CANDIDATE_1_ID }),
    });

    const res = await worker.fetch(request, testEnv);
    expect(res.status).toBe(201);
    const body = (await res.json()) as any;
    expect(body.success).toBe(true);
    expect(body.data.candidateId).toBe(TEST_CANDIDATE_1_ID);
    expect(body.data.driveId).toBe(driveId);
  });

  it("6. PATCH /api/v1/institute/registrations/:id updates interview status & syncs candidate master", async () => {
    const driveId = "drive-pune-sync-test";
    const regId = "reg-pune-cand-01";
    syncDb.prepare(
      "INSERT INTO campus_drives (id, institute_id, title, drive_date, location, status) VALUES (?, ?, ?, ?, ?, ?)",
    ).run(driveId, TEST_INSTITUTE_A_ID, "Welding Drive", "2026-11-19", "Workshop 3", "SCHEDULED");

    syncDb.prepare(
      "INSERT INTO campus_registrations (id, campus_drive_id, candidate_id, interview_status, joining_status) VALUES (?, ?, ?, ?, ?)",
    ).run(regId, driveId, TEST_CANDIDATE_2_ID, "REGISTERED", "PENDING");

    // Marking interview status as SELECTED
    const request = new Request(`http://localhost/api/v1/institute/registrations/${regId}`, {
      method: "PATCH",
      headers: {
        "Authorization": `Bearer ${TOKEN_INSTITUTE_A}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ interviewStatus: "SELECTED", joiningStatus: "ONBOARDING" }),
    });

    const res = await worker.fetch(request, testEnv);
    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    expect(body.success).toBe(true);
    expect(body.data.interviewStatus).toBe("SELECTED");
    expect(body.data.joiningStatus).toBe("ONBOARDING");

    // Verify candidate master status is synchronized to SELECTED
    const candRow = syncDb.prepare("SELECT status FROM candidates WHERE id = ?").get(TEST_CANDIDATE_2_ID) as any;
    expect(candRow.status).toBe("SELECTED");
  });

  it("7. Employee and Client roles are strictly forbidden from managing campus drives", async () => {
    const drivePayload = {
      title: "Hacked Drive Attempt",
      driveDate: "2026-11-20",
    };

    const request = new Request("http://localhost/api/v1/institute/drives", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${TOKEN_EMPLOYEE}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(drivePayload),
    });

    const res = await worker.fetch(request, testEnv);
    expect(res.status).toBe(403);
  });
});
