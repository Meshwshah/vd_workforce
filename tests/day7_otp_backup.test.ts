import { describe, it, expect, beforeEach } from "vitest";
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import { createD1Client, D1Database } from "@vd/database";
import worker, {
  generateSecureOtp,
  generateSalt,
  hashOtp,
  verifyOtpHash,
  MockOtpDeliveryProvider,
  Env,
} from "../apps/api/src/index";
import { backupDatabase } from "../packages/database/scripts/backup";
import { restoreDatabase } from "../packages/database/scripts/restore";

/**
 * Creates an in-memory SQLite database initialized with all migrations up to Day 7.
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

  // D1 Database Mock Adapter wrapping Node.js SQLite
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

describe("Day 7: Employee OTP Authentication & Automated Test Harness", () => {
  let syncDb: DatabaseSync;
  let d1: D1Database;
  let env: Env;

  beforeEach(() => {
    MockOtpDeliveryProvider.clearForTesting();
    const testDb = setupTestDb();
    syncDb = testDb.syncDb;
    d1 = testDb.d1;

    env = {
      ENVIRONMENT: "test",
      API_VERSION: "v1",
      DB: d1,
    };

    // Seed test roles
    syncDb.exec(`
      INSERT INTO "roles" ("id", "name", "description", "created_at", "updated_at") VALUES
      ('role_emp_1', 'EMPLOYEE', 'Field worker employee role', '2026-10-06T00:00:00.000Z', '2026-10-06T00:00:00.000Z'),
      ('role_ops_1', 'OPS_ADMIN', 'Operations Admin role', '2026-10-06T00:00:00.000Z', '2026-10-06T00:00:00.000Z');
    `);

    // Seed test employee and test ops user
    syncDb.exec(`
      INSERT INTO "users" ("id", "email", "phone", "role_id", "status", "created_at", "updated_at") VALUES
      ('usr_emp_active', 'emp@vdworkforce.com', '9876543210', 'role_emp_1', 'ACTIVE', '2026-10-06T00:00:00.000Z', '2026-10-06T00:00:00.000Z'),
      ('usr_emp_inactive', 'inactive@vdworkforce.com', '9876543211', 'role_emp_1', 'INACTIVE', '2026-10-06T00:00:00.000Z', '2026-10-06T00:00:00.000Z'),
      ('usr_ops_user', 'ops@vdworkforce.com', '9876543212', 'role_ops_1', 'ACTIVE', '2026-10-06T00:00:00.000Z', '2026-10-06T00:00:00.000Z');
    `);
  });

  describe("1. Cryptographic Security Primitives", () => {
    it("1.1 Generates cryptographically secure 6-digit numeric OTPs (100000..999999)", () => {
      for (let i = 0; i < 50; i++) {
        const otp = generateSecureOtp(6);
        expect(otp).toMatch(/^[0-9]{6}$/);
        const num = parseInt(otp, 10);
        expect(num).toBeGreaterThanOrEqual(100000);
        expect(num).toBeLessThanOrEqual(999999);
      }
    });

    it("1.2 Correctly hashes OTP with salt and verifies in timing-safe manner", async () => {
      const otp = "849201";
      const salt = generateSalt(16);
      const hash = await hashOtp(otp, salt);

      expect(hash).toHaveLength(64); // SHA-256 hex string

      const isValid = await verifyOtpHash(otp, salt, hash);
      expect(isValid).toBe(true);

      const isInvalid = await verifyOtpHash("123456", salt, hash);
      expect(isInvalid).toBe(false);
    });
  });

  describe("2. OTP Request & Account Enumeration Defense", () => {
    it("2.1 Dispatches OTP to registered active employee and stores salted SHA-256 hash", async () => {
      const request = new Request("http://localhost/api/v1/auth/employee/request-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: "+91 98765-43210" }),
      });

      const response = await worker.fetch(request, env, {});
      expect(response.status).toBe(200);

      const body = (await response.json()) as any;
      expect(body.success).toBe(true);
      expect(body.data.cooldownSeconds).toBe(60);
      expect(body.data.expiresInSeconds).toBe(300);

      // Verify OTP delivery in mock test store
      const deliveredOtp = MockOtpDeliveryProvider.getLatestOtpForTesting("9876543210", env);
      expect(deliveredOtp).toBeTruthy();
      expect(deliveredOtp).toMatch(/^[0-9]{6}$/);

      // Verify raw OTP is NEVER stored in database
      const rows = syncDb.prepare("SELECT * FROM \"otp_requests\" WHERE phone = '9876543210';").all() as any[];
      expect(rows.length).toBe(1);
      const record = rows[0];
      expect(record.otp_hash).toHaveLength(64);
      expect(record.salt).toBeTruthy();
      expect(record.status).toBe("PENDING");
      // Ensure the raw OTP text is nowhere in the record
      expect(JSON.stringify(record)).not.toContain(deliveredOtp!);
    });

    it("2.2 Rejects malformed phone numbers with 400 Validation Error", async () => {
      const request = new Request("http://localhost/api/v1/auth/employee/request-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: "12345" }),
      });

      const response = await worker.fetch(request, env, {});
      expect(response.status).toBe(400);
      const body = (await response.json()) as any;
      expect(body.success).toBe(false);
      expect(body.error.code).toBe("VALIDATION_ERROR");
    });

    it("2.3 Returns identical generic response for unregistered phone number (Account Enumeration Defense)", async () => {
      const request = new Request("http://localhost/api/v1/auth/employee/request-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: "9999999999" }),
      });

      const response = await worker.fetch(request, env, {});
      expect(response.status).toBe(200);
      const body = (await response.json()) as any;
      expect(body.success).toBe(true);
      expect(body.data.message).toBe(
        "If this mobile number is registered to an active employee, an OTP has been sent.",
      );

      // No OTP should be dispatched
      const deliveredOtp = MockOtpDeliveryProvider.getLatestOtpForTesting("9999999999", env);
      expect(deliveredOtp).toBeNull();

      // No OTP record created
      const rows = syncDb.prepare("SELECT * FROM \"otp_requests\" WHERE phone = '9999999999';").all();
      expect(rows.length).toBe(0);

      // DENIED audit log recorded internally
      const audit = syncDb
        .prepare("SELECT * FROM \"audit_logs\" WHERE entity_id = '9999999999';")
        .all() as any[];
      expect(audit.length).toBe(1);
      expect(audit[0].status).toBe("DENIED");
      expect(audit[0].after_state_json).toContain("UNREGISTERED_PHONE");
    });

    it("2.4 Returns identical response and blocks OTP for inactive employee accounts", async () => {
      const request = new Request("http://localhost/api/v1/auth/employee/request-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: "9876543211" }), // Inactive employee
      });

      const response = await worker.fetch(request, env, {});
      expect(response.status).toBe(200);

      const deliveredOtp = MockOtpDeliveryProvider.getLatestOtpForTesting("9876543211", env);
      expect(deliveredOtp).toBeNull();

      const audit = syncDb
        .prepare("SELECT * FROM \"audit_logs\" WHERE entity_id = '9876543211';")
        .all() as any[];
      expect(audit.length).toBe(1);
      expect(audit[0].after_state_json).toContain("ACCOUNT_INACTIVE");
    });

    it("2.5 Returns identical response and blocks OTP for non-employee roles (OPS_ADMIN)", async () => {
      const request = new Request("http://localhost/api/v1/auth/employee/request-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: "9876543212" }), // Ops user
      });

      const response = await worker.fetch(request, env, {});
      expect(response.status).toBe(200);

      const deliveredOtp = MockOtpDeliveryProvider.getLatestOtpForTesting("9876543212", env);
      expect(deliveredOtp).toBeNull();

      const audit = syncDb
        .prepare("SELECT * FROM \"audit_logs\" WHERE entity_id = '9876543212';")
        .all() as any[];
      expect(audit.length).toBe(1);
      expect(audit[0].after_state_json).toContain("NON_EMPLOYEE_ROLE");
    });
  });

  describe("3. Rate Limiting & Cooldown Protection", () => {
    it("3.1 Enforces 60-second cooldown between consecutive OTP requests", async () => {
      // First request succeeds
      const req1 = new Request("http://localhost/api/v1/auth/employee/request-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: "9876543210" }),
      });
      const res1 = await worker.fetch(req1, env, {});
      expect(res1.status).toBe(200);

      // Immediate second request fails with cooldown error
      const req2 = new Request("http://localhost/api/v1/auth/employee/request-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: "9876543210" }),
      });
      const res2 = await worker.fetch(req2, env, {});
      expect(res2.status).toBe(400);

      const body2 = (await res2.json()) as any;
      expect(body2.error.code).toBe("VALIDATION_ERROR");
      expect(body2.error.message).toContain("seconds before requesting a new OTP");
    });

    it("3.2 Enforces 5 requests per 10-minute rate limit window", async () => {
      const pastTime = new Date(Date.now() - 300 * 1000).toISOString(); // 5m ago

      // Insert 5 past requests within the 10m window
      for (let i = 0; i < 5; i++) {
        syncDb.exec(`
          INSERT INTO "otp_requests" ("id", "user_id", "phone", "otp_hash", "salt", "expires_at", "attempts", "max_attempts", "status", "created_at", "updated_at")
          VALUES ('req_limit_${i}', 'usr_emp_active', '9876543210', 'hash', 'salt', '2099-01-01', 0, 3, 'EXPIRED', '${pastTime}', '${pastTime}');
        `);
      }

      // Next request exceeds window limit
      const req = new Request("http://localhost/api/v1/auth/employee/request-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: "9876543210" }),
      });
      const res = await worker.fetch(req, env, {});
      expect(res.status).toBe(400);

      const body = (await res.json()) as any;
      expect(body.error.message).toContain("Too many OTP requests");
    });
  });

  describe("4. Verification, Expiry & Max Attempts Lockout", () => {
    it("4.1 Rejects expired OTP with 401 Unauthorized", async () => {
      // Insert already expired OTP
      const expiredTime = new Date(Date.now() - 1000).toISOString();
      const salt = generateSalt(16);
      const hash = await hashOtp("123456", salt);

      syncDb.exec(`
        INSERT INTO "otp_requests" ("id", "user_id", "phone", "otp_hash", "salt", "expires_at", "attempts", "max_attempts", "status", "created_at", "updated_at")
        VALUES ('otp_expired_1', 'usr_emp_active', '9876543210', '${hash}', '${salt}', '${expiredTime}', 0, 3, 'PENDING', '2026-10-06T00:00:00.000Z', '2026-10-06T00:00:00.000Z');
      `);

      const req = new Request("http://localhost/api/v1/auth/employee/verify-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: "9876543210", otp: "123456" }),
      });
      const res = await worker.fetch(req, env, {});
      expect(res.status).toBe(401);

      const row = syncDb.prepare("SELECT status FROM \"otp_requests\" WHERE id = 'otp_expired_1';").get() as any;
      expect(row.status).toBe("EXPIRED");
    });

    it("4.2 Locks OTP after 3 consecutive invalid verification attempts", async () => {
      // Request an OTP
      const reqOtp = new Request("http://localhost/api/v1/auth/employee/request-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: "9876543210" }),
      });
      await worker.fetch(reqOtp, env, {});
      const actualOtp = MockOtpDeliveryProvider.getLatestOtpForTesting("9876543210", env)!;

      // Attempt 1: Wrong OTP
      const res1 = await worker.fetch(
        new Request("http://localhost/api/v1/auth/employee/verify-otp", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ phone: "9876543210", otp: "000001" }),
        }),
        env,
        {},
      );
      expect(res1.status).toBe(401);

      // Attempt 2: Wrong OTP
      const res2 = await worker.fetch(
        new Request("http://localhost/api/v1/auth/employee/verify-otp", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ phone: "9876543210", otp: "000002" }),
        }),
        env,
        {},
      );
      expect(res2.status).toBe(401);

      // Attempt 3: Wrong OTP (Triggers Lockout)
      const res3 = await worker.fetch(
        new Request("http://localhost/api/v1/auth/employee/verify-otp", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ phone: "9876543210", otp: "000003" }),
        }),
        env,
        {},
      );
      expect(res3.status).toBe(401);
      const body3 = (await res3.json()) as any;
      expect(body3.error.message).toContain("Maximum verification attempts exceeded");

      const row = syncDb.prepare("SELECT status, attempts FROM \"otp_requests\" WHERE phone = '9876543210';").get() as any;
      expect(row.status).toBe("MAX_ATTEMPTS_EXCEEDED");
      expect(row.attempts).toBe(3);

      // Attempt 4 with ACTUAL correct OTP is now rejected because record is locked
      const res4 = await worker.fetch(
        new Request("http://localhost/api/v1/auth/employee/verify-otp", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ phone: "9876543210", otp: actualOtp }),
        }),
        env,
        {},
      );
      expect(res4.status).toBe(401);
    });
  });

  describe("5. End-to-End Session Establishment & Single Session Architecture", () => {
    it("5.1 Successfully verifies OTP, creates session, queries /auth/me, and logs out", async () => {
      // 1. Request OTP
      const reqOtp = new Request("http://localhost/api/v1/auth/employee/request-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: "9876543210" }),
      });
      await worker.fetch(reqOtp, env, {});
      const actualOtp = MockOtpDeliveryProvider.getLatestOtpForTesting("9876543210", env)!;

      // 2. Verify OTP
      const reqVerify = new Request("http://localhost/api/v1/auth/employee/verify-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: "9876543210", otp: actualOtp }),
      });
      const resVerify = await worker.fetch(reqVerify, env, {});
      expect(resVerify.status).toBe(200);

      const verifyData = (await resVerify.json()) as any;
      expect(verifyData.success).toBe(true);
      const sessionToken = verifyData.data.token;
      expect(sessionToken).toHaveLength(64);
      expect(verifyData.data.user.roleName).toBe("EMPLOYEE");
      expect(verifyData.data.user.permissions).toBeInstanceOf(Array);

      // 3. Verify OTP record marked VERIFIED with consumed_at
      const otpRow = syncDb.prepare("SELECT status, consumed_at FROM \"otp_requests\" WHERE phone = '9876543210';").get() as any;
      expect(otpRow.status).toBe("VERIFIED");
      expect(otpRow.consumed_at).toBeTruthy();

      // 4. Test Single Session Model Integration: Use session token against /api/v1/auth/me
      const reqMe = new Request("http://localhost/api/v1/auth/me", {
        method: "GET",
        headers: { Authorization: `Bearer ${sessionToken}` },
      });
      const resMe = await worker.fetch(reqMe, env, {});
      expect(resMe.status).toBe(200);
      const meData = (await resMe.json()) as any;
      expect(meData.data.id).toBe("usr_emp_active");
      expect(meData.data.phone).toBe("9876543210");

      // 5. Logout via /api/v1/auth/employee/logout
      const reqLogout = new Request("http://localhost/api/v1/auth/employee/logout", {
        method: "POST",
        headers: { Authorization: `Bearer ${sessionToken}` },
      });
      const resLogout = await worker.fetch(reqLogout, env, {});
      expect(resLogout.status).toBe(200);

      // 6. Verify subsequent /api/v1/auth/me fails with 401
      const resMeAfter = await worker.fetch(reqMe, env, {});
      expect(resMeAfter.status).toBe(401);
    });

    it("5.2 Prevents OTP reuse after it has been consumed", async () => {
      const reqOtp = new Request("http://localhost/api/v1/auth/employee/request-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: "9876543210" }),
      });
      await worker.fetch(reqOtp, env, {});
      const actualOtp = MockOtpDeliveryProvider.getLatestOtpForTesting("9876543210", env)!;

      // Consume OTP
      const reqVerify1 = new Request("http://localhost/api/v1/auth/employee/verify-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: "9876543210", otp: actualOtp }),
      });
      const res1 = await worker.fetch(reqVerify1, env, {});
      expect(res1.status).toBe(200);

      // Re-verify identical OTP immediately fails
      const reqVerify2 = new Request("http://localhost/api/v1/auth/employee/verify-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: "9876543210", otp: actualOtp }),
      });
      const res2 = await worker.fetch(reqVerify2, env, {});
      expect(res2.status).toBe(401);
    });
  });

  describe("6. Production Safety & Provider Security", () => {
    it("6.1 Throws fatal security violation if MockOtpDeliveryProvider is used in production", () => {
      const prodEnv: Env = {
        ENVIRONMENT: "production",
        APP_ENV: "production",
        API_VERSION: "v1",
        DB: d1,
      };

      expect(() => new MockOtpDeliveryProvider(prodEnv)).toThrow(
        /FATAL SECURITY VIOLATION/,
      );

      expect(() =>
        MockOtpDeliveryProvider.getLatestOtpForTesting("9876543210", prodEnv),
      ).toThrow(/FATAL SECURITY VIOLATION/);
    });
  });

  describe("7. Database Backup, Restore & DR Drill", () => {
    it("7.1 Generates complete SQL backup with SHA-256 checksum and row serialization", async () => {
      const tempDir = path.resolve(process.cwd(), "backups/test_run");
      const backupResult = await backupDatabase(syncDb, {
        outputDir: tempDir,
        fileName: "test_backup.sql",
      });

      expect(backupResult.tables.length).toBeGreaterThanOrEqual(25);
      expect(backupResult.totalRows).toBeGreaterThan(0);
      expect(backupResult.sha256).toHaveLength(64);
      expect(fs.existsSync(backupResult.filePath)).toBe(true);

      const content = fs.readFileSync(backupResult.filePath, "utf-8");
      expect(content).toContain("-- CHECKSUM_SHA256:");
      expect(content).toContain("PRAGMA foreign_keys = OFF;");
      expect(content).toContain("usr_emp_active");

      // Cleanup test file
      fs.unlinkSync(backupResult.filePath);
      fs.rmdirSync(tempDir);
    });

    it("7.2 Restores backup into fresh database with 100% data integrity", async () => {
      const tempDir = path.resolve(process.cwd(), "backups/test_restore");
      const backupResult = await backupDatabase(syncDb, {
        outputDir: tempDir,
        fileName: "restore_validation.sql",
      });

      const freshDb = new DatabaseSync(":memory:");
      const restoreResult = await restoreDatabase(freshDb, backupResult.filePath, {
        skipChecksumVerification: false,
      });

      expect(restoreResult.checksumVerified).toBe(true);
      expect(restoreResult.restoredTables.length).toBe(backupResult.tables.length);
      expect(restoreResult.totalRowsRestored).toBe(backupResult.totalRows);

      // Verify records in restored database
      const user = freshDb
        .prepare("SELECT email FROM \"users\" WHERE phone = '9876543210';")
        .get() as any;
      expect(user.email).toBe("emp@vdworkforce.com");

      // Cleanup
      fs.unlinkSync(backupResult.filePath);
      fs.rmdirSync(tempDir);
    });

    it("7.3 Rejects restore in production without explicit confirmation flag", async () => {
      const tempDir = path.resolve(process.cwd(), "backups/test_guard");
      const backupResult = await backupDatabase(syncDb, {
        outputDir: tempDir,
        fileName: "guard_test.sql",
      });

      const oldEnv = process.env.NODE_ENV;
      process.env.NODE_ENV = "production";

      const targetDb = new DatabaseSync(":memory:");
      await expect(
        restoreDatabase(targetDb, backupResult.filePath, {
          confirmProductionRestore: false,
        }),
      ).rejects.toThrow(/FATAL SECURITY GUARD/);

      // Restore succeeds when confirmProductionRestore is true
      const successRestore = await restoreDatabase(targetDb, backupResult.filePath, {
        confirmProductionRestore: true,
      });
      expect(successRestore.totalRowsRestored).toBe(backupResult.totalRows);

      process.env.NODE_ENV = oldEnv;
      fs.unlinkSync(backupResult.filePath);
      fs.rmdirSync(tempDir);
    });
  });
});
