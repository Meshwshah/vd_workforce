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

describe("Day 50: Bulk Student Spreadsheet Uploads & Candidate Registration", () => {
  let syncDb: DatabaseSync;
  let d1: D1Database;
  let testEnv: Env;

  const TEST_INSTITUTE_A_ID = "inst-polytech-pune";
  const TEST_INSTITUTE_B_ID = "inst-iti-mumbai";

  const TEST_INSTITUTE_A_USER_ID = "usr-inst-coord-a";
  const TEST_INSTITUTE_B_USER_ID = "usr-inst-coord-b";
  const TEST_EMPLOYEE_USER_ID = "usr-field-emp";

  const TOKEN_INSTITUTE_A = "inst-a-token-secret-uuid";
  const TOKEN_INSTITUTE_B = "inst-b-token-secret-uuid";
  const TOKEN_EMPLOYEE = "emp-token-secret-uuid";

  const TEST_DRIVE_A_ID = "drive-pune-automotive-01";
  const TEST_DRIVE_B_ID = "drive-mumbai-cnc-02";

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
    ).run(TEST_EMPLOYEE_USER_ID, "role_emp", "worker@vdworkforce.com", "9823044444", "ACTIVE");

    // 4. Seed User Sessions
    const cryptoMod = await import("../apps/api/src/utils/crypto");
    const hashA = await cryptoMod.hashToken(TOKEN_INSTITUTE_A);
    const hashB = await cryptoMod.hashToken(TOKEN_INSTITUTE_B);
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
    ).run("sess-emp", TEST_EMPLOYEE_USER_ID, hashEmp, expiresAt);

    // 5. Seed Drives
    syncDb.prepare(
      "INSERT INTO campus_drives (id, institute_id, title, drive_date, location, status) VALUES (?, ?, ?, ?, ?, ?)",
    ).run(TEST_DRIVE_A_ID, TEST_INSTITUTE_A_ID, "Annual Automotive Assembly Drive", "2026-11-20", "Workshop A", "SCHEDULED");

    syncDb.prepare(
      "INSERT INTO campus_drives (id, institute_id, title, drive_date, location, status) VALUES (?, ?, ?, ?, ?, ?)",
    ).run(TEST_DRIVE_B_ID, TEST_INSTITUTE_B_ID, "CNC Machining Campus Drive", "2026-11-22", "Workshop B", "SCHEDULED");
  });

  it("1. GET /api/v1/institute/template/students returns downloadable CSV template", async () => {
    const request = new Request("http://localhost/api/v1/institute/template/students", {
      method: "GET",
      headers: { "Authorization": `Bearer ${TOKEN_INSTITUTE_A}` },
    });

    const res = await worker.fetch(request, testEnv);
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toContain("text/csv");
    expect(res.headers.get("Content-Disposition")).toContain('attachment; filename="student_roster_template.csv"');

    const csvText = await res.text();
    expect(csvText).toContain("fullName,phone,email,qualification,trade,experienceYears");
  });

  it("2. POST /api/v1/institute/drives/:id/upload-roster?dryRun=true returns preview without committing rows", async () => {
    const validCsv =
      "fullName,phone,email,qualification,trade,experienceYears\r\n" +
      "Kishore Jadhav,9823099901,kishore@example.com,ITI Diploma,Fitter,0\r\n" +
      "Deepak Shinde,9823099902,deepak@example.com,Polytechnic,Turner,1\r\n";

    const request = new Request(`http://localhost/api/v1/institute/drives/${TEST_DRIVE_A_ID}/upload-roster?dryRun=true`, {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${TOKEN_INSTITUTE_A}`,
        "Content-Type": "text/csv",
      },
      body: validCsv,
    });

    const res = await worker.fetch(request, testEnv);
    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    expect(body.success).toBe(true);
    expect(body.data.totalRows).toBe(2);
    expect(body.data.validCount).toBe(2);
    expect(body.data.invalidCount).toBe(0);
    expect(body.data.duplicateCount).toBe(0);
    expect(body.data.canCommit).toBe(true);

    // Dry-run guarantee: ZERO rows inserted into candidates or campusRegistrations
    const candCount = syncDb.prepare("SELECT count(*) as count FROM candidates WHERE sourcing_channel = 'CAMPUS_DRIVE'").get() as any;
    expect(candCount.count).toBe(0);
  });

  it("3. POST /api/v1/institute/drives/:id/upload-roster commits valid rows into candidates & campus_registrations", async () => {
    const validCsv =
      "fullName,phone,email,qualification,trade,experienceYears\r\n" +
      "Kishore Jadhav,9823099901,kishore@example.com,ITI Diploma,Fitter,0\r\n" +
      "Deepak Shinde,9823099902,deepak@example.com,Polytechnic,Turner,1\r\n";

    const request = new Request(`http://localhost/api/v1/institute/drives/${TEST_DRIVE_A_ID}/upload-roster`, {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${TOKEN_INSTITUTE_A}`,
        "Content-Type": "text/csv",
      },
      body: validCsv,
    });

    const res = await worker.fetch(request, testEnv);
    expect(res.status).toBe(201);
    const body = (await res.json()) as any;
    expect(body.success).toBe(true);
    expect(body.data.result.importedCount).toBe(2);
    expect(body.data.result.registeredCount).toBe(2);

    // Verify candidates exist in database
    const candidatesList = syncDb.prepare(
      "SELECT id, full_name, phone, trade, sourcing_channel, institute_id FROM candidates WHERE phone IN ('9823099901', '9823099902')",
    ).all() as any[];

    expect(candidatesList.length).toBe(2);
    expect(candidatesList[0].sourcing_channel).toBe("CAMPUS_DRIVE");
    expect(candidatesList[0].institute_id).toBe(TEST_INSTITUTE_A_ID);

    // Verify registrations exist in drive
    const regList = syncDb.prepare(
      "SELECT id, campus_drive_id, candidate_id, interview_status, joining_status FROM campus_registrations WHERE campus_drive_id = ?",
    ).all(TEST_DRIVE_A_ID) as any[];

    expect(regList.length).toBe(2);
    expect(regList[0].interview_status).toBe("REGISTERED");
    expect(regList[0].joining_status).toBe("PENDING");
  });

  it("4. Detects invalid phone numbers and missing required fields in CSV rows", async () => {
    const invalidCsv =
      "fullName,phone,email,qualification,trade,experienceYears\r\n" +
      "Valid Student,9823099903,valid@example.com,Diploma,Fitter,0\r\n" +
      "Invalid Phone Student,12345,bad@example.com,Diploma,Electrician,0\r\n" +
      "Missing Trade Student,9823099904,notrade@example.com,Diploma,,0\r\n";

    const request = new Request(`http://localhost/api/v1/institute/drives/${TEST_DRIVE_A_ID}/upload-roster?dryRun=true`, {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${TOKEN_INSTITUTE_A}`,
        "Content-Type": "text/csv",
      },
      body: invalidCsv,
    });

    const res = await worker.fetch(request, testEnv);
    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    expect(body.data.totalRows).toBe(3);
    expect(body.data.validCount).toBe(1);
    expect(body.data.invalidCount).toBe(2);
    expect(body.data.invalidRows.length).toBe(2);
    expect(body.data.invalidRows[0].error).toContain("Invalid phone number format");
  });

  it("5. Detects duplicate phone numbers within the uploaded CSV file", async () => {
    const duplicateCsv =
      "fullName,phone,email,qualification,trade,experienceYears\r\n" +
      "Student Original,9823099905,orig@example.com,Diploma,Fitter,0\r\n" +
      "Student Duplicate,9823099905,dup@example.com,Diploma,Fitter,0\r\n";

    const request = new Request(`http://localhost/api/v1/institute/drives/${TEST_DRIVE_A_ID}/upload-roster?dryRun=true`, {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${TOKEN_INSTITUTE_A}`,
        "Content-Type": "text/csv",
      },
      body: duplicateCsv,
    });

    const res = await worker.fetch(request, testEnv);
    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    expect(body.data.validCount).toBe(1);
    expect(body.data.duplicateCount).toBe(1);
    expect(body.data.duplicateRows[0].reason).toContain("Duplicate phone number within uploaded CSV file");
  });

  it("6. Multi-tenant isolation: Institute B cannot upload roster to Institute A's drive", async () => {
    const validCsv =
      "fullName,phone,email,qualification,trade,experienceYears\r\n" +
      "Sneaky Student,9823099906,sneaky@example.com,Diploma,Fitter,0\r\n";

    // Institute B coordinator attempts to upload to Institute A's drive
    const request = new Request(`http://localhost/api/v1/institute/drives/${TEST_DRIVE_A_ID}/upload-roster`, {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${TOKEN_INSTITUTE_B}`,
        "Content-Type": "text/csv",
      },
      body: validCsv,
    });

    const res = await worker.fetch(request, testEnv);
    expect(res.status).toBe(403);
    const body = (await res.json()) as any;
    expect(body.success).toBe(false);
  });

  it("7. Employee role is strictly forbidden from uploading student rosters (403)", async () => {
    const csv = "fullName,phone,trade\r\nWorker,9823099907,Helper\r\n";
    const request = new Request(`http://localhost/api/v1/institute/drives/${TEST_DRIVE_A_ID}/upload-roster`, {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${TOKEN_EMPLOYEE}`,
        "Content-Type": "text/csv",
      },
      body: csv,
    });

    const res = await worker.fetch(request, testEnv);
    expect(res.status).toBe(403);
  });
});
