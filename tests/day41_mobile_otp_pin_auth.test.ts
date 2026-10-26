import { describe, it, expect, beforeEach } from "vitest";
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import { D1Database } from "@vd/database";
import worker, { Env } from "../apps/api/src/index";
import {
  generateSessionToken,
  hashToken,
  hashPin,
  generateSalt,
} from "../apps/api/src/utils/crypto";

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
              return {
                success: true,
                meta: {
                  changes: info.changes,
                  last_row_id: Number(info.lastInsertRowid),
                },
              };
            },
            async raw() {
              const stmt = syncDb.prepare(query);
              (stmt as any).setReturnArrays(true);
              return stmt.all(...values);
            },
          };
        },
      };
    },
    async exec(query: string) {
      syncDb.exec(query);
      return { count: 1, duration: 0 };
    },
    async batch(statements: any[]) {
      const results = [];
      for (const statement of statements) {
        results.push(await statement.run());
      }
      return results;
    },
  };

  return { syncDb, d1 };
}

describe("Day 41: Mobile App Authentication (Mobile OTP & PIN)", () => {
  let syncDb: DatabaseSync;
  let d1: D1Database;
  let env: Env;

  const empUserId = "user-emp-41";
  const empId = "emp-41";
  const empPhone = "9876543210";
  const clientUserId = "user-client-41";

  let empToken: string;
  let clientToken: string;

  beforeEach(async () => {
    const dbSetup = setupTestDb();
    syncDb = dbSetup.syncDb;
    d1 = dbSetup.d1;

    env = {
      ENVIRONMENT: "test",
      API_VERSION: "v1",
      DB: d1,
      SESSION_TTL_HOURS: "24",
      MAX_LOGIN_ATTEMPTS: "5",
      LOCKOUT_MINUTES: "15",
      CORS_ALLOWED_ORIGINS: "*",
    };

    // 1. Seed Roles
    syncDb.exec(`
      INSERT INTO roles (id, name, description) VALUES
      ('role-emp-id', 'EMPLOYEE', 'Field deployed employee role'),
      ('role-client-id', 'CLIENT', 'Client corporate portal role'),
      ('role-ops-id', 'OPS', 'Operations team role');
    `);

    // 2. Seed Employee Master
    syncDb.exec(`
      INSERT INTO employees (
        id, employee_code, full_name, phone,
        date_of_birth, gender, trade, employment_status
      ) VALUES (
        '${empId}', 'VDWF-2026-0041', 'Ramesh Kumar', '${empPhone}',
        '1995-05-15', 'MALE', 'WELDER', 'ACTIVE'
      );
    `);

    // 3. Seed Users
    syncDb.exec(`
      INSERT INTO users (id, role_id, employee_id, phone, status) VALUES
      ('${empUserId}', 'role-emp-id', '${empId}', '${empPhone}', 'ACTIVE'),
      ('${clientUserId}', 'role-client-id', NULL, '9876500001', 'ACTIVE');
    `);

    // 4. Generate Valid Session Tokens
    empToken = generateSessionToken();
    const empTokenHash = await hashToken(empToken);
    const expiresAt = new Date(Date.now() + 86400000).toISOString();

    syncDb.exec(`
      INSERT INTO user_sessions (id, user_id, token_hash, expires_at)
      VALUES ('session-emp-41', '${empUserId}', '${empTokenHash}', '${expiresAt}');
    `);

    clientToken = generateSessionToken();
    const clientTokenHash = await hashToken(clientToken);
    syncDb.exec(`
      INSERT INTO user_sessions (id, user_id, token_hash, expires_at)
      VALUES ('session-client-41', '${clientUserId}', '${clientTokenHash}', '${expiresAt}');
    `);
  });

  describe("1. Security PIN Setup & Credential Storage", () => {
    it("1.1 Successfully sets up a 4-digit security PIN for authenticated employee", async () => {
      const req = new Request("http://localhost/api/v1/auth/employee/setup-pin", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${empToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          pin: "5829",
          confirmPin: "5829",
        }),
      });

      const res = await worker.fetch(req, env);
      expect(res.status).toBe(200);
      const body = (await res.json()) as any;
      expect(body.success).toBe(true);
      expect(body.data.message).toContain("successfully");

      // Verify DB storage: Salted hash stored, NEVER raw PIN
      const cred = syncDb
        .prepare("SELECT * FROM employee_pin_credentials WHERE user_id = ?")
        .get(empUserId) as any;
      expect(cred).toBeDefined();
      expect(cred.pin_hash).toBeDefined();
      expect(cred.pin_salt).toBeDefined();
      expect(cred.pin_hash).not.toContain("5829"); // Raw PIN is NEVER stored
      expect(cred.failed_attempts).toBe(0);
      expect(cred.locked_until).toBeNull();
    });

    it("1.2 Successfully sets up a 6-digit security PIN and updates existing PIN", async () => {
      // First setup
      const req1 = new Request("http://localhost/api/v1/auth/employee/setup-pin", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${empToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          pin: "749201",
          confirmPin: "749201",
        }),
      });
      const res1 = await worker.fetch(req1, env);
      expect(res1.status).toBe(200);

      // Change PIN
      const req2 = new Request("http://localhost/api/v1/auth/employee/setup-pin", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${empToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          pin: "839104",
          confirmPin: "839104",
        }),
      });
      const res2 = await worker.fetch(req2, env);
      expect(res2.status).toBe(200);

      const rows = syncDb
        .prepare("SELECT count(*) as cnt FROM employee_pin_credentials WHERE user_id = ?")
        .get(empUserId) as any;
      expect(rows.cnt).toBe(1); // Upsert: exactly 1 credential record per user
    });

    it("1.3 Rejects setup when PIN confirmation does not match", async () => {
      const req = new Request("http://localhost/api/v1/auth/employee/setup-pin", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${empToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          pin: "5829",
          confirmPin: "9999",
        }),
      });

      const res = await worker.fetch(req, env);
      expect(res.status).toBe(400);
      const body = (await res.json()) as any;
      expect(body.success).toBe(false);
      expect(JSON.stringify(body.error)).toContain("match");
    });

    it("1.4 Rejects weak / trivial PINs like 1234 or 0000", async () => {
      for (const weakPin of ["1234", "0000", "1111", "123456"]) {
        const req = new Request("http://localhost/api/v1/auth/employee/setup-pin", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${empToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            pin: weakPin,
            confirmPin: weakPin,
          }),
        });

        const res = await worker.fetch(req, env);
        expect(res.status).toBe(400);
        const body = (await res.json()) as any;
        expect(body.error.message).toContain("too simple");
      }
    });

    it("1.5 Rejects unauthenticated setup request with 401", async () => {
      const req = new Request("http://localhost/api/v1/auth/employee/setup-pin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pin: "5829", confirmPin: "5829" }),
      });

      const res = await worker.fetch(req, env);
      expect(res.status).toBe(401);
    });

    it("1.6 Rejects non-employee role from setting up employee PIN with 403", async () => {
      const req = new Request("http://localhost/api/v1/auth/employee/setup-pin", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${clientToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ pin: "5829", confirmPin: "5829" }),
      });

      const res = await worker.fetch(req, env);
      expect(res.status).toBe(403);
    });
  });

  describe("2. Security PIN Verification & Login Flow", () => {
    beforeEach(async () => {
      // Setup PIN "5829" for Ramesh Kumar
      const salt = generateSalt(16);
      const pinHash = await hashPin("5829", salt);
      syncDb.exec(`
        INSERT INTO employee_pin_credentials (
          id, user_id, employee_id, pin_hash, pin_salt, failed_attempts
        ) VALUES (
          'cred-41', '${empUserId}', '${empId}', '${pinHash}', '${salt}', 0
        );
      `);
    });

    it("2.1 Successfully logs in with phone and valid PIN, returning session token", async () => {
      const req = new Request("http://localhost/api/v1/auth/employee/verify-pin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          phone: empPhone,
          pin: "5829",
        }),
      });

      const res = await worker.fetch(req, env);
      expect(res.status).toBe(200);
      const body = (await res.json()) as any;
      expect(body.success).toBe(true);
      expect(body.data.token).toBeDefined();
      expect(body.data.user.id).toBe(empUserId);
      expect(body.data.user.roleName).toBe("EMPLOYEE");

      // Verify returned token works with /api/v1/auth/me
      const meReq = new Request("http://localhost/api/v1/auth/me", {
        headers: { Authorization: `Bearer ${body.data.token}` },
      });
      const meRes = await worker.fetch(meReq, env);
      expect(meRes.status).toBe(200);
      const meBody = (await meRes.json()) as any;
      expect(meBody.data.id).toBe(empUserId);
    });

    it("2.2 Anti-Enumeration Defense: Returns generic error for non-existent or inactive phone", async () => {
      const req = new Request("http://localhost/api/v1/auth/employee/verify-pin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          phone: "9999999999", // Unregistered phone
          pin: "5829",
        }),
      });

      const res = await worker.fetch(req, env);
      expect(res.status).toBe(401);
      const body = (await res.json()) as any;
      expect(body.error.message).toBe("Invalid mobile number or PIN.");
    });

    it("2.3 Returns clear PIN_NOT_SET validation when user has no PIN configured", async () => {
      // Create user without PIN
      syncDb.exec(`
        INSERT INTO employees (id, employee_code, full_name, phone, trade, employment_status)
        VALUES ('emp-nopin', 'VDWF-2026-0099', 'Suresh Patel', '9876543299', 'FITTER', 'ACTIVE');
        INSERT INTO users (id, role_id, employee_id, phone, status)
        VALUES ('user-nopin', 'role-emp-id', 'emp-nopin', '9876543299', 'ACTIVE');
      `);

      const req = new Request("http://localhost/api/v1/auth/employee/verify-pin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          phone: "9876543299",
          pin: "5829",
        }),
      });

      const res = await worker.fetch(req, env);
      expect(res.status).toBe(400);
      const body = (await res.json()) as any;
      expect(body.error.message).toContain("sign in with OTP");
    });

    it("2.4 Incorrect PIN tracks failed attempts and shows attempts remaining", async () => {
      const req = new Request("http://localhost/api/v1/auth/employee/verify-pin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          phone: empPhone,
          pin: "9999", // Incorrect PIN
        }),
      });

      const res = await worker.fetch(req, env);
      expect(res.status).toBe(401);
      const body = (await res.json()) as any;
      expect(body.error.message).toContain("4 attempts remaining");

      const cred = syncDb
        .prepare("SELECT failed_attempts FROM employee_pin_credentials WHERE user_id = ?")
        .get(empUserId) as any;
      expect(cred.failed_attempts).toBe(1);
    });

    it("2.5 Account Lockout: 5 failed attempts locks PIN login for 15 minutes (HTTP 429)", async () => {
      // Simulate 4 failed attempts
      for (let i = 1; i <= 4; i++) {
        const req = new Request("http://localhost/api/v1/auth/employee/verify-pin", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ phone: empPhone, pin: "9999" }),
        });
        const res = await worker.fetch(req, env);
        expect(res.status).toBe(401);
      }

      // 5th failed attempt triggers lockout
      const req5 = new Request("http://localhost/api/v1/auth/employee/verify-pin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: empPhone, pin: "9999" }),
      });
      const res5 = await worker.fetch(req5, env);
      expect(res5.status).toBe(429);
      const body5 = (await res5.json()) as any;
      expect(body5.error.message).toContain("locked for 15 minutes");

      // Verify DB lock state
      const cred = syncDb
        .prepare("SELECT failed_attempts, locked_until FROM employee_pin_credentials WHERE user_id = ?")
        .get(empUserId) as any;
      expect(cred.failed_attempts).toBe(5);
      expect(cred.locked_until).toBeDefined();

      // Subsequent attempt even with CORRECT PIN is blocked while locked
      const reqCorrect = new Request("http://localhost/api/v1/auth/employee/verify-pin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: empPhone, pin: "5829" }),
      });
      const resBlocked = await worker.fetch(reqCorrect, env);
      expect(resBlocked.status).toBe(429);
      const bodyBlocked = (await resBlocked.json()) as any;
      expect(bodyBlocked.error.message).toContain("temporarily locked");
    });

    it("2.6 Successful PIN login resets failed attempts counter to 0", async () => {
      // 2 failed attempts
      for (let i = 0; i < 2; i++) {
        await worker.fetch(
          new Request("http://localhost/api/v1/auth/employee/verify-pin", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ phone: empPhone, pin: "9999" }),
          }),
          env,
        );
      }

      let cred = syncDb
        .prepare("SELECT failed_attempts FROM employee_pin_credentials WHERE user_id = ?")
        .get(empUserId) as any;
      expect(cred.failed_attempts).toBe(2);

      // Now enter correct PIN
      const successRes = await worker.fetch(
        new Request("http://localhost/api/v1/auth/employee/verify-pin", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ phone: empPhone, pin: "5829" }),
        }),
        env,
      );
      expect(successRes.status).toBe(200);

      // Verify counter reset
      cred = syncDb
        .prepare("SELECT failed_attempts FROM employee_pin_credentials WHERE user_id = ?")
        .get(empUserId) as any;
      expect(cred.failed_attempts).toBe(0);
    });
  });

  describe("3. PIN Status Query & Invariants", () => {
    it("3.1 Returns PIN status false when employee has not set up a PIN", async () => {
      const req = new Request("http://localhost/api/v1/auth/employee/pin-status", {
        headers: { Authorization: `Bearer ${empToken}` },
      });
      const res = await worker.fetch(req, env);
      expect(res.status).toBe(200);
      const body = (await res.json()) as any;
      expect(body.data.hasPin).toBe(false);
      expect(body.data.isLocked).toBe(false);
    });

    it("3.2 Returns PIN status true after PIN setup", async () => {
      // Setup PIN
      await worker.fetch(
        new Request("http://localhost/api/v1/auth/employee/setup-pin", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${empToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ pin: "8520", confirmPin: "8520" }),
        }),
        env,
      );

      const req = new Request("http://localhost/api/v1/auth/employee/pin-status", {
        headers: { Authorization: `Bearer ${empToken}` },
      });
      const res = await worker.fetch(req, env);
      expect(res.status).toBe(200);
      const body = (await res.json()) as any;
      expect(body.data.hasPin).toBe(true);
      expect(body.data.isLocked).toBe(false);
    });

    it("3.3 CRITICAL INVARIANT: employees table NEVER contains client_company_id", async () => {
      const columns = syncDb
        .prepare("PRAGMA table_info(employees)")
        .all() as { name: string }[];
      const columnNames = columns.map((c) => c.name);
      expect(columnNames).not.toContain("client_company_id");
    });
  });
});
