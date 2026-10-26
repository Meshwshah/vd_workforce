import { describe, it, expect, beforeEach } from "vitest";
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import { D1Database } from "@vd/database";
import worker, { Env } from "../apps/api/src/index";
import { hashPin } from "../apps/api/src/utils/crypto";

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

describe("Day 54: Role-Based Access Security Audit & Penetration Testing", () => {
  let syncDb: DatabaseSync;
  let d1: D1Database;
  let testEnv: Env;

  const TOKEN_OPS = "ops-penetration-token-uuid";
  const TOKEN_CLIENT_A = "client-a-penetration-token-uuid";
  const TOKEN_CLIENT_B = "client-b-penetration-token-uuid";
  const TOKEN_WORKER_1 = "worker-1-penetration-token-uuid";
  const TOKEN_WORKER_2 = "worker-2-penetration-token-uuid";
  const TOKEN_INSTITUTE_A = "inst-a-penetration-token-uuid";
  const TOKEN_INSTITUTE_B = "inst-b-penetration-token-uuid";

  const CLIENT_A_ID = "c0000000-0000-0000-0000-000000000001";
  const CLIENT_B_ID = "c0000000-0000-0000-0000-000000000002";

  const INST_A_ID = "i0000000-0000-0000-0000-000000000001";
  const INST_B_ID = "i0000000-0000-0000-0000-000000000002";

  const EMP_1_ID = "e0000000-0000-0000-0000-000000000001";
  const EMP_2_ID = "e0000000-0000-0000-0000-000000000002";

  const USR_WORKER_1 = "usr-worker-1";
  const USR_WORKER_2 = "usr-worker-2";

  const DRIVE_INST_B_ID = "drive-inst-b-001";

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
    syncDb.prepare("INSERT INTO roles (id, name, description) VALUES (?, ?, ?)").run("role_ops", "OPS", "Operations Super Admin");
    syncDb.prepare("INSERT INTO roles (id, name, description) VALUES (?, ?, ?)").run("role_client", "CLIENT", "Client User");
    syncDb.prepare("INSERT INTO roles (id, name, description) VALUES (?, ?, ?)").run("role_emp", "EMPLOYEE", "Field Worker");
    syncDb.prepare("INSERT INTO roles (id, name, description) VALUES (?, ?, ?)").run("role_inst", "INSTITUTE", "Partner Institute Coordinator");

    // 2. Seed Client Companies & Institutes
    syncDb.prepare("INSERT INTO client_companies (id, company_name, contract_reference, status) VALUES (?, ?, ?, ?)").run(CLIENT_A_ID, "Company Alpha", "CNT-A", "ACTIVE");
    syncDb.prepare("INSERT INTO client_companies (id, company_name, contract_reference, status) VALUES (?, ?, ?, ?)").run(CLIENT_B_ID, "Company Beta", "CNT-B", "ACTIVE");

    syncDb.prepare("INSERT INTO institutes (id, institute_name, institute_code, city, status) VALUES (?, ?, ?, ?, ?)").run(INST_A_ID, "Institute Alpha", "INST-A", "Pune", "ACTIVE");
    syncDb.prepare("INSERT INTO institutes (id, institute_name, institute_code, city, status) VALUES (?, ?, ?, ?, ?)").run(INST_B_ID, "Institute Beta", "INST-B", "Mumbai", "ACTIVE");

    // 3. Seed Employees with sensitive PII
    syncDb.prepare(`
      INSERT INTO employees (
        id, employee_code, full_name, phone, trade, qualification, experience_years,
        aadhaar_reference, pan_reference, bank_account_number, bank_ifsc_code, employment_status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      EMP_1_ID, "VDWF-2026-0001", "Rohan Sharma", "9811111111", "Electrician", "Diploma EE", 3,
      "123456789012", "ABCDE1234F", "123456789012", "HDFC0001234", "ACTIVE",
    );

    syncDb.prepare(`
      INSERT INTO employees (
        id, employee_code, full_name, phone, trade, qualification, experience_years,
        aadhaar_reference, pan_reference, bank_account_number, bank_ifsc_code, employment_status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      EMP_2_ID, "VDWF-2026-0002", "Vikram Rathore", "9822222222", "Fitter", "ITI Fitter", 5,
      "987654321098", "XYZPK9876Q", "987654321098", "SBIN0005678", "ACTIVE",
    );

    // 4. Seed Users across all 4 roles
    syncDb.prepare("INSERT INTO users (id, role_id, email, phone, status) VALUES (?, ?, ?, ?, ?)").run("usr-ops", "role_ops", "ops@vdworkforce.com", "9800000001", "ACTIVE");
    syncDb.prepare("INSERT INTO users (id, role_id, client_company_id, email, phone, status) VALUES (?, ?, ?, ?, ?, ?)").run("usr-client-a", "role_client", CLIENT_A_ID, "manager@company-a.com", "9800000002", "ACTIVE");
    syncDb.prepare("INSERT INTO users (id, role_id, client_company_id, email, phone, status) VALUES (?, ?, ?, ?, ?, ?)").run("usr-client-b", "role_client", CLIENT_B_ID, "manager@company-b.com", "9800000003", "ACTIVE");
    syncDb.prepare("INSERT INTO users (id, role_id, institute_id, email, phone, status) VALUES (?, ?, ?, ?, ?, ?)").run("usr-inst-a", "role_inst", INST_A_ID, "coord@inst-a.edu", "9800000004", "ACTIVE");
    syncDb.prepare("INSERT INTO users (id, role_id, institute_id, email, phone, status) VALUES (?, ?, ?, ?, ?, ?)").run("usr-inst-b", "role_inst", INST_B_ID, "coord@inst-b.edu", "9800000005", "ACTIVE");
    syncDb.prepare("INSERT INTO users (id, role_id, employee_id, email, phone, status) VALUES (?, ?, ?, ?, ?, ?)").run(USR_WORKER_1, "role_emp", EMP_1_ID, "worker1@example.com", "9811111111", "ACTIVE");
    syncDb.prepare("INSERT INTO users (id, role_id, employee_id, email, phone, status) VALUES (?, ?, ?, ?, ?, ?)").run(USR_WORKER_2, "role_emp", EMP_2_ID, "worker2@example.com", "9822222222", "ACTIVE");

    // 5. Seed Sessions
    const cryptoMod = await import("../apps/api/src/utils/crypto");
    const hashOps = await cryptoMod.hashToken(TOKEN_OPS);
    const hashClientA = await cryptoMod.hashToken(TOKEN_CLIENT_A);
    const hashClientB = await cryptoMod.hashToken(TOKEN_CLIENT_B);
    const hashInstA = await cryptoMod.hashToken(TOKEN_INSTITUTE_A);
    const hashInstB = await cryptoMod.hashToken(TOKEN_INSTITUTE_B);
    const hashWorker1 = await cryptoMod.hashToken(TOKEN_WORKER_1);
    const hashWorker2 = await cryptoMod.hashToken(TOKEN_WORKER_2);

    const expiresAt = new Date(Date.now() + 86400000).toISOString();
    syncDb.prepare("INSERT INTO user_sessions (id, user_id, token_hash, expires_at) VALUES (?, ?, ?, ?)").run("s-ops", "usr-ops", hashOps, expiresAt);
    syncDb.prepare("INSERT INTO user_sessions (id, user_id, token_hash, expires_at) VALUES (?, ?, ?, ?)").run("s-ca", "usr-client-a", hashClientA, expiresAt);
    syncDb.prepare("INSERT INTO user_sessions (id, user_id, token_hash, expires_at) VALUES (?, ?, ?, ?)").run("s-cb", "usr-client-b", hashClientB, expiresAt);
    syncDb.prepare("INSERT INTO user_sessions (id, user_id, token_hash, expires_at) VALUES (?, ?, ?, ?)").run("s-ia", "usr-inst-a", hashInstA, expiresAt);
    syncDb.prepare("INSERT INTO user_sessions (id, user_id, token_hash, expires_at) VALUES (?, ?, ?, ?)").run("s-ib", "usr-inst-b", hashInstB, expiresAt);
    syncDb.prepare("INSERT INTO user_sessions (id, user_id, token_hash, expires_at) VALUES (?, ?, ?, ?)").run("s-w1", USR_WORKER_1, hashWorker1, expiresAt);
    syncDb.prepare("INSERT INTO user_sessions (id, user_id, token_hash, expires_at) VALUES (?, ?, ?, ?)").run("s-w2", USR_WORKER_2, hashWorker2, expiresAt);

    // 6. Seed Campus Drive for Institute B
    syncDb.prepare(`
      INSERT INTO campus_drives (id, institute_id, title, drive_date, location, status)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(DRIVE_INST_B_ID, INST_B_ID, "Institute B CNC Drive", "2026-11-20", "Campus Hall", "SCHEDULED");
  });

  describe("Privilege Escalation & Authorization Hardening", () => {
    it("strictly prevents Client, Worker, and Institute users from accessing OPS endpoints", async () => {
      // 1. Client user tries to update statutory payroll configuration
      const clientReq = new Request("http://localhost/api/v1/ops/payroll/config", {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${TOKEN_CLIENT_A}` },
        body: JSON.stringify({ epfEmployeePercent: 12 }),
      });
      const clientRes = await worker.fetch(clientReq, testEnv);
      expect(clientRes.status).toBe(403);

      // 2. Worker user tries to create an institute
      const workerReq = new Request("http://localhost/api/v1/ops/institutes", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${TOKEN_WORKER_1}` },
        body: JSON.stringify({ instituteName: "Rogue Academy", instituteCode: "ROGUE-01", city: "Delhi" }),
      });
      const workerRes = await worker.fetch(workerReq, testEnv);
      expect(workerRes.status).toBe(403);

      // 3. Institute coordinator tries to dispatch broadcast notifications
      const instReq = new Request("http://localhost/api/v1/notifications/send", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${TOKEN_INSTITUTE_A}` },
        body: JSON.stringify({ recipient: "+919999999999", channel: "SMS", templateId: "OTP_LOGIN", payload: { otp: "123456" } }),
      });
      const instRes = await worker.fetch(instReq, testEnv);
      expect(instRes.status).toBe(403);
    });
  });

  describe("Cross-Tenant IDOR Protection", () => {
    it("blocks Institute A user from registering candidates or uploading rosters to Institute B drive", async () => {
      const csvPayload = "fullName,phone,qualification,trade\nIllegal Student,9899999999,Diploma,Fitter\n";
      const req = new Request(`http://localhost/api/v1/institute/drives/${DRIVE_INST_B_ID}/upload-roster`, {
        method: "POST",
        headers: {
          "Content-Type": "text/csv",
          Authorization: `Bearer ${TOKEN_INSTITUTE_A}`,
        },
        body: csvPayload,
      });

      const res = await worker.fetch(req, testEnv);
      expect(res.status).toBe(403);
      const json = await res.json() as any;
      expect(json.error.message).toContain("another institute's placement drive");
    });

    it("prevents Worker A from accessing Worker B's profile", async () => {
      const req = new Request("http://localhost/api/v1/employee/profile", {
        method: "GET",
        headers: { Authorization: `Bearer ${TOKEN_WORKER_1}` },
      });

      const res = await worker.fetch(req, testEnv);
      expect(res.status).toBe(200);
      const json = await res.json() as any;

      // Authenticated Worker 1 should receive their own profile, not Worker 2's
      expect(json.data.id).toBe(EMP_1_ID);
      expect(json.data.fullName).toBe("Rohan Sharma");
      expect(json.data.id).not.toBe(EMP_2_ID);
    });
  });

  describe("PII Masking & Leakage Audit", () => {
    it("masks raw Aadhaar, PAN, and Bank Account numbers in employee dossier and profile endpoints", async () => {
      // 1. Employee Master dossier endpoint (OPS)
      const opsReq = new Request(`http://localhost/api/v1/employees/${EMP_1_ID}`, {
        method: "GET",
        headers: { Authorization: `Bearer ${TOKEN_OPS}` },
      });
      const opsRes = await worker.fetch(opsReq, testEnv);
      expect(opsRes.status).toBe(200);
      const dossier = (await opsRes.json() as any).data;

      // Verify NO raw plaintext leaks
      expect(dossier.aadhaarReference).not.toBe("123456789012");
      expect(dossier.panReference).not.toBe("ABCDE1234F");
      expect(dossier.bankAccountNumber).not.toBe("123456789012");

      // Verify proper masking
      expect(dossier.aadhaarReference).toBe("XXXX-XXXX-9012");
      expect(dossier.panReference).toBe("XXXXX1234F");
      expect(dossier.bankAccountNumber).toBe("XXXXXXXX9012");

      // 2. Employee Mobile profile endpoint
      const empReq = new Request("http://localhost/api/v1/employee/profile", {
        method: "GET",
        headers: { Authorization: `Bearer ${TOKEN_WORKER_1}` },
      });
      const empRes = await worker.fetch(empReq, testEnv);
      expect(empRes.status).toBe(200);
      const profile = (await empRes.json() as any).data;

      expect(profile.aadhaarReference).toBe("XXXX-XXXX-9012");
      expect(profile.panReference).toBe("XXXXX1234F");
      expect(profile.bankAccountNumber).toBe("XXXXXXXX9012");
    });
  });

  describe("Authentication Bypass & Token Tampering Defense", () => {
    it("rejects forged, tampered, or expired Bearer tokens with 401 Unauthorized", async () => {
      // 1. Completely forged token
      const forgedReq = new Request("http://localhost/api/v1/ops/institutes", {
        method: "GET",
        headers: { Authorization: "Bearer forged-fake-token-1234" },
      });
      const forgedRes = await worker.fetch(forgedReq, testEnv);
      expect(forgedRes.status).toBe(401);

      // 2. Expired session token
      const expiredSessionToken = "expired-token-uuid";
      const cryptoMod = await import("../apps/api/src/utils/crypto");
      const expiredHash = await cryptoMod.hashToken(expiredSessionToken);
      const pastDate = new Date(Date.now() - 3600000).toISOString();
      syncDb.prepare("INSERT INTO user_sessions (id, user_id, token_hash, expires_at) VALUES (?, ?, ?, ?)").run("s-exp", "usr-ops", expiredHash, pastDate);

      const expiredReq = new Request("http://localhost/api/v1/ops/institutes", {
        method: "GET",
        headers: { Authorization: `Bearer ${expiredSessionToken}` },
      });
      const expiredRes = await worker.fetch(expiredReq, testEnv);
      expect(expiredRes.status).toBe(401);
    });

    it("enforces mobile PIN brute-force lockout after 5 consecutive failed attempts", async () => {
      const pinSalt = "test-salt-1234";
      const correctPinHash = await hashPin("1234", pinSalt);

      syncDb.prepare(`
        INSERT INTO employee_pin_credentials (id, user_id, employee_id, pin_hash, pin_salt, failed_attempts)
        VALUES (?, ?, ?, ?, ?, ?)
      `).run("pin-cred-1", USR_WORKER_1, EMP_1_ID, correctPinHash, pinSalt, 0);

      // Simulate 4 wrong attempts (401) and 5th attempt triggering lockout (429)
      for (let attempt = 1; attempt <= 4; attempt++) {
        const req = new Request("http://localhost/api/v1/auth/employee/verify-pin", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ phone: "9811111111", pin: "9999" }),
        });
        const res = await worker.fetch(req, testEnv);
        expect(res.status).toBe(401);
      }

      // 5th attempt triggers lockout (429)
      const req5 = new Request("http://localhost/api/v1/auth/employee/verify-pin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: "9811111111", pin: "9999" }),
      });
      const res5 = await worker.fetch(req5, testEnv);
      expect(res5.status).toBe(429);

      // Check credential table: failed_attempts should be 5 and locked_until should be populated
      const cred = syncDb.prepare("SELECT failed_attempts, locked_until FROM employee_pin_credentials WHERE id = ?").get("pin-cred-1") as any;
      expect(cred.failed_attempts).toBe(5);
      expect(cred.locked_until).toBeDefined();
      expect(new Date(cred.locked_until).getTime()).toBeGreaterThan(Date.now());

      // Attempt 6 (even with correct PIN) must be locked out (429)
      const lockedReq = new Request("http://localhost/api/v1/auth/employee/verify-pin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: "9811111111", pin: "1234" }),
      });
      const lockedRes = await worker.fetch(lockedReq, testEnv);
      expect(lockedRes.status).toBe(429);
      const lockedJson = await lockedRes.json() as any;
      expect(lockedJson.error.message).toContain("locked");
    });
  });

  describe("SQL Injection & Query Parameter Fuzzing Defense", () => {
    it("safely sanitizes SQL injection payloads in query parameters", async () => {
      const injectionPayloads = [
        "' OR '1'='1",
        "'; DROP TABLE users; --",
        "' UNION SELECT * FROM users --",
        "1' ORDER BY 1--",
      ];

      for (const payload of injectionPayloads) {
        const encoded = encodeURIComponent(payload);
        const req = new Request(`http://localhost/api/v1/employees?search=${encoded}`, {
          method: "GET",
          headers: { Authorization: `Bearer ${TOKEN_OPS}` },
        });

        const res = await worker.fetch(req, testEnv);
        expect(res.status).toBe(200);
        const json = await res.json() as any;
        expect(json.success).toBe(true);
        // Table users must remain completely intact
        const userCount = syncDb.prepare("SELECT count(*) as c FROM users").get() as any;
        expect(userCount.c).toBeGreaterThan(0);
      }
    });
  });
});
