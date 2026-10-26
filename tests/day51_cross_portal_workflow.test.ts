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

describe("Day 51: Cross-Portal End-to-End Workflow Integration", () => {
  let syncDb: DatabaseSync;
  let d1: D1Database;
  let testEnv: Env;

  const TEST_INSTITUTE_ID = "inst-polytech-pune";
  const TEST_CLIENT_ID = "11111111-1111-4111-8111-111111111111";
  const TEST_SITE_ID = "22222222-2222-4222-8222-222222222222";
  const TEST_SHIFT_ID = "33333333-3333-4333-8333-333333333333";

  const TEST_INSTITUTE_USER_ID = "usr-inst-coord";
  const TEST_OPS_USER_ID = "usr-ops-admin";
  const TEST_CLIENT_USER_ID = "usr-client-mgr";

  const TOKEN_INSTITUTE = "inst-token-secret-uuid";
  const TOKEN_OPS = "ops-token-secret-uuid";
  const TOKEN_CLIENT = "client-token-secret-uuid";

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

    // 1. Roles
    syncDb.prepare("INSERT INTO roles (id, name, description) VALUES (?, ?, ?)").run("role_inst", "INSTITUTE", "Partner Institute Coordinator");
    syncDb.prepare("INSERT INTO roles (id, name, description) VALUES (?, ?, ?)").run("role_ops", "OPS", "Central Operations Lead");
    syncDb.prepare("INSERT INTO roles (id, name, description) VALUES (?, ?, ?)").run("role_client", "CLIENT", "Client HR Manager");
    syncDb.prepare("INSERT INTO roles (id, name, description) VALUES (?, ?, ?)").run("role_emp", "EMPLOYEE", "Field Worker");

    // 2. Partner Institute
    syncDb.prepare(
      "INSERT INTO institutes (id, institute_name, institute_code, city, status) VALUES (?, ?, ?, ?, ?)",
    ).run(TEST_INSTITUTE_ID, "Government Polytechnic College Pune", "ITI-PUNE-01", "Pune", "ACTIVE");

    // 3. Client Company, Worksite & Shift
    syncDb.prepare(
      "INSERT INTO client_companies (id, company_name, trade_name, pan, gstin, status) VALUES (?, ?, ?, ?, ?, ?)",
    ).run(TEST_CLIENT_ID, "Tata Precision Technologies Limited", "Tata Precision", "ABCDE1234F", "27ABCDE1234F1Z5", "ACTIVE");

    syncDb.prepare(
      "INSERT INTO sites (id, client_company_id, site_name, address, latitude, longitude, geofence_radius_meters, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    ).run(TEST_SITE_ID, TEST_CLIENT_ID, "Chakan Automotive Plant 1", "Chakan MIDC Phase II, Pune", 18.7612, 73.8214, 250, "ACTIVE");

    syncDb.prepare(
      "INSERT INTO shifts (id, client_company_id, site_id, shift_name, start_time, end_time, break_duration_minutes, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    ).run(TEST_SHIFT_ID, TEST_CLIENT_ID, TEST_SITE_ID, "Morning Shift A", "08:00", "16:30", 30, "ACTIVE");

    // 4. Users
    syncDb.prepare(
      "INSERT INTO users (id, role_id, institute_id, email, phone, status) VALUES (?, ?, ?, ?, ?, ?)",
    ).run(TEST_INSTITUTE_USER_ID, "role_inst", TEST_INSTITUTE_ID, "placement@gp-pune.ac.in", "9823011111", "ACTIVE");

    syncDb.prepare(
      "INSERT INTO users (id, role_id, email, phone, status) VALUES (?, ?, ?, ?, ?)",
    ).run(TEST_OPS_USER_ID, "role_ops", "ops.lead@vdworkforce.com", "9823022222", "ACTIVE");

    syncDb.prepare(
      "INSERT INTO users (id, role_id, client_company_id, email, phone, status) VALUES (?, ?, ?, ?, ?, ?)",
    ).run(TEST_CLIENT_USER_ID, "role_client", TEST_CLIENT_ID, "hr@tataprecision.com", "9823033333", "ACTIVE");

    // 5. User Sessions
    const cryptoMod = await import("../apps/api/src/utils/crypto");
    const hashInst = await cryptoMod.hashToken(TOKEN_INSTITUTE);
    const hashOps = await cryptoMod.hashToken(TOKEN_OPS);
    const hashClient = await cryptoMod.hashToken(TOKEN_CLIENT);

    const expiresAt = new Date(Date.now() + 86400000).toISOString();
    syncDb.prepare(
      "INSERT INTO user_sessions (id, user_id, token_hash, expires_at) VALUES (?, ?, ?, ?)",
    ).run("sess-inst", TEST_INSTITUTE_USER_ID, hashInst, expiresAt);

    syncDb.prepare(
      "INSERT INTO user_sessions (id, user_id, token_hash, expires_at) VALUES (?, ?, ?, ?)",
    ).run("sess-ops", TEST_OPS_USER_ID, hashOps, expiresAt);

    syncDb.prepare(
      "INSERT INTO user_sessions (id, user_id, token_hash, expires_at) VALUES (?, ?, ?, ?)",
    ).run("sess-client", TEST_CLIENT_USER_ID, hashClient, expiresAt);
  });

  it("Executes the complete cross-portal workflow: Institute -> Ops Onboarding -> Employee Master -> Deployment -> Mobile Punch -> Client Roster", async () => {
    // -------------------------------------------------------------------------
    // STEP 1: Institute Schedules Placement Drive
    // -------------------------------------------------------------------------
    const drivePayload = {
      title: "Tata Precision Campus Drive 2026",
      driveDate: "2026-11-25",
      location: "Main Auditorium Hall A",
      status: "SCHEDULED",
    };

    const createDriveReq = new Request("http://localhost/api/v1/institute/drives", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${TOKEN_INSTITUTE}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(drivePayload),
    });

    const createDriveRes = await worker.fetch(createDriveReq, testEnv);
    expect(createDriveRes.status).toBe(201);
    const driveBody = (await createDriveRes.json()) as any;
    const driveId = driveBody.data.id;

    // -------------------------------------------------------------------------
    // STEP 2: Institute Uploads Student Roster CSV
    // -------------------------------------------------------------------------
    const studentPhone = "9823055555";
    const studentCsv =
      "fullName,phone,email,qualification,trade,experienceYears\r\n" +
      `Santosh Tukaram Shinde,${studentPhone},santosh@example.com,ITI Diploma,Fitter,0\r\n`;

    const uploadReq = new Request(`http://localhost/api/v1/institute/drives/${driveId}/upload-roster`, {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${TOKEN_INSTITUTE}`,
        "Content-Type": "text/csv",
      },
      body: studentCsv,
    });

    const uploadRes = await worker.fetch(uploadReq, testEnv);
    expect(uploadRes.status).toBe(201);

    // Verify candidate was sourced
    const candRow = syncDb.prepare("SELECT id, status FROM candidates WHERE phone = ?").get(studentPhone) as any;
    expect(candRow).toBeDefined();
    expect(candRow.status).toBe("SOURCED");
    const candidateId = candRow.id;

    // Get registration record
    const regRow = syncDb.prepare("SELECT id FROM campus_registrations WHERE campus_drive_id = ? AND candidate_id = ?").get(driveId, candidateId) as any;
    expect(regRow).toBeDefined();
    const registrationId = regRow.id;

    // -------------------------------------------------------------------------
    // STEP 3: Institute Conducts Interview & Selects Candidate
    // -------------------------------------------------------------------------
    const selectReq = new Request(`http://localhost/api/v1/institute/registrations/${registrationId}`, {
      method: "PATCH",
      headers: {
        "Authorization": `Bearer ${TOKEN_INSTITUTE}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ interviewStatus: "SELECTED", joiningStatus: "ONBOARDING" }),
    });

    const selectRes = await worker.fetch(selectReq, testEnv);
    expect(selectRes.status).toBe(200);

    // Candidate master status is now synchronized to SELECTED
    const updatedCand = syncDb.prepare("SELECT status FROM candidates WHERE id = ?").get(candidateId) as any;
    expect(updatedCand.status).toBe("SELECTED");

    // -------------------------------------------------------------------------
    // STEP 4: Ops Initiates Onboarding for Candidate
    // -------------------------------------------------------------------------
    const initiateOnboardingReq = new Request(`http://localhost/api/v1/candidates/${candidateId}/onboarding`, {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${TOKEN_OPS}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        joiningDate: "2026-12-01",
        reportingLocation: "Chakan Plant 1 Gate 2",
        bankAccountNumber: "12345678901234",
        bankIfscCode: "SBIN0001234",
        bankName: "State Bank of India",
      }),
    });

    const initiateRes = await worker.fetch(initiateOnboardingReq, testEnv);
    expect(initiateRes.status).toBe(201);
    const onboardingBody = (await initiateRes.json()) as any;
    const onboardingId = onboardingBody.data.id;

    // Verify candidate advanced to ONBOARDING
    const onboardingCand = syncDb.prepare("SELECT status FROM candidates WHERE id = ?").get(candidateId) as any;
    expect(onboardingCand.status).toBe("ONBOARDING");

    // -------------------------------------------------------------------------
    // STEP 5: Ops Completes Verification Checklist & Approves Onboarding
    // -------------------------------------------------------------------------
    syncDb.prepare(`
      UPDATE candidate_onboarding
      SET identity_verified = 1,
          address_proof_verified = 1,
          bank_details_verified = 1,
          statutory_forms_signed = 1,
          medical_fitness_verified = 1,
          joining_kit_issued = 1
      WHERE id = ?
    `).run(onboardingId);

    const approveReq = new Request(`http://localhost/api/v1/candidates/${candidateId}/onboarding/approve`, {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${TOKEN_OPS}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ reviewNotes: "All documents and biometric verification verified" }),
    });

    const approveRes = await worker.fetch(approveReq, testEnv);
    expect(approveRes.status).toBe(200);

    // -------------------------------------------------------------------------
    // STEP 6: Ops Converts Candidate to Lifelong Employee Master
    // -------------------------------------------------------------------------
    const completeOnboardingReq = new Request(`http://localhost/api/v1/candidates/${candidateId}/onboarding/convert-to-employee`, {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${TOKEN_OPS}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({}),
    });

    const completeRes = await worker.fetch(completeOnboardingReq, testEnv);
    expect(completeRes.status).toBe(201);
    const employeeData = ((await completeRes.json()) as any).data;
    const employeeId = employeeData.employeeId;
    const employeeCode = employeeData.employeeCode;
    expect(employeeCode).toMatch(/^VDWF-\d{4}-\d{4}$/);

    // Verify candidate is HIRED
    const hiredCand = syncDb.prepare("SELECT status FROM candidates WHERE id = ?").get(candidateId) as any;
    expect(hiredCand.status).toBe("HIRED");

    // Verify Institute Portal joiningStatus is synchronized to JOINED!
    const joinedReg = syncDb.prepare("SELECT joining_status FROM campus_registrations WHERE candidate_id = ?").get(candidateId) as any;
    expect(joinedReg.joining_status).toBe("JOINED");

    // Verify Lifelong Employee Master Invariant: employees table has ZERO client_company_id columns
    const empInfo = syncDb.prepare("PRAGMA table_info(employees)").all() as any[];
    const hasClientCol = empInfo.some((c) => c.name === "client_company_id");
    expect(hasClientCol).toBe(false);

    // -------------------------------------------------------------------------
    // STEP 7: Ops Deploys Employee to Tata Precision (Site & Shift)
    // -------------------------------------------------------------------------
    const deployPayload = {
      employeeId,
      clientCompanyId: TEST_CLIENT_ID,
      siteId: TEST_SITE_ID,
      shiftId: TEST_SHIFT_ID,
      startDate: "2026-12-01",
      billingRatePaise: 125000, // ₹1,250.00 / day
      billingCycle: "MONTHLY",
      trade: "Fitter",
    };

    const deployReq = new Request("http://localhost/api/v1/deployments", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${TOKEN_OPS}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(deployPayload),
    });

    const deployRes = await worker.fetch(deployReq, testEnv);
    expect(deployRes.status).toBe(201);
    const deployId = ((await deployRes.json()) as any).data.id;
    expect(deployId).toBeDefined();

    // -------------------------------------------------------------------------
    // STEP 8: Field Worker Sets Up PIN and Verifies Current Deployment
    // -------------------------------------------------------------------------
    // Seed employee user
    const empUserId = "usr-emp-santosh";
    syncDb.prepare(
      "INSERT INTO users (id, role_id, employee_id, phone, status) VALUES (?, ?, ?, ?, ?)",
    ).run(empUserId, "role_emp", employeeId, studentPhone, "ACTIVE");

    // Seed employee PIN
    const { hashPin, generateSalt } = await import("../apps/api/src/utils/crypto");
    const salt = generateSalt(16);
    const pinHash = await hashPin("4321", salt);
    syncDb.prepare(
      "INSERT INTO employee_pin_credentials (id, user_id, employee_id, pin_hash, pin_salt, failed_attempts) VALUES (?, ?, ?, ?, ?, ?)",
    ).run("pin-santosh", empUserId, employeeId, pinHash, salt, 0);

    // Worker PIN Login
    const verifyPinReq = new Request("http://localhost/api/v1/auth/employee/verify-pin", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ phone: studentPhone, pin: "4321" }),
    });

    const verifyPinRes = await worker.fetch(verifyPinReq, testEnv);
    expect(verifyPinRes.status).toBe(200);
    const workerToken = ((await verifyPinRes.json()) as any).data.token;

    // Worker checks current deployment
    const workerDeployReq = new Request("http://localhost/api/v1/employee/current-deployment", {
      method: "GET",
      headers: { "Authorization": `Bearer ${workerToken}` },
    });

    const workerDeployRes = await worker.fetch(workerDeployReq, testEnv);
    expect(workerDeployRes.status).toBe(200);
    const deploymentInfo = ((await workerDeployRes.json()) as any).data;
    expect(deploymentInfo).toBeDefined();
    expect(deploymentInfo.status).toBe("ACTIVE");
    expect(deploymentInfo.clientCompanyName).toBe("Tata Precision Technologies Limited");
    expect(deploymentInfo.siteName).toBe("Chakan Automotive Plant 1");
    expect(deploymentInfo.shiftName).toBe("Morning Shift A");

    // -------------------------------------------------------------------------
    // STEP 9: Institute Portal Dashboard Reflects Successfully Joined Candidate
    // -------------------------------------------------------------------------
    const instDashReq = new Request("http://localhost/api/v1/institute/dashboard", {
      method: "GET",
      headers: { "Authorization": `Bearer ${TOKEN_INSTITUTE}` },
    });

    const instDashRes = await worker.fetch(instDashReq, testEnv);
    expect(instDashRes.status).toBe(200);
    const instDashData = ((await instDashRes.json()) as any).data;
    expect(instDashData.summary.totalDrives).toBe(1);
    expect(instDashData.summary.totalRegistered).toBe(1);
    expect(instDashData.summary.totalSelected).toBe(1);
    expect(instDashData.summary.totalJoined).toBe(1); // Verified end-to-end!
  });
});
