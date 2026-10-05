import { describe, it, expect, beforeEach } from "vitest";
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import { createD1Client, D1Database } from "@vd/database";
import worker, {
  hashPassword,
  verifyPassword,
  generateSessionToken,
  hashToken,
  timingSafeEqual,
  Env,
} from "../apps/api/src/index";

/**
 * Creates an in-memory SQLite database initialized with all migrations up to Day 3.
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

describe("Day 3: Web Crypto & Security Primitives", () => {
  it("1. Successfully hashes password using PBKDF2-HMAC-SHA512 format", async () => {
    const rawPassword = "SecurePassword@2026!";
    const hash = await hashPassword(rawPassword);

    expect(hash).toMatch(
      /^pbkdf2_sha512\$100000\$[0-9a-f]{32}\$[0-9a-f]{128}$/,
    );
  });

  it("2. Verifies matching password and rejects incorrect password", async () => {
    const rawPassword = "CorrectHorseBatteryStaple!";
    const wrongPassword = "WrongPassword@2026";
    const hash = await hashPassword(rawPassword);

    const isMatch = await verifyPassword(rawPassword, hash);
    const isWrongMatch = await verifyPassword(wrongPassword, hash);

    expect(isMatch).toBe(true);
    expect(isWrongMatch).toBe(false);
  });

  it("3. Generates unique salts so two hashes of the same password differ", async () => {
    const password = "SamePassword123";
    const hash1 = await hashPassword(password);
    const hash2 = await hashPassword(password);

    expect(hash1).not.toBe(hash2);
    expect(await verifyPassword(password, hash1)).toBe(true);
    expect(await verifyPassword(password, hash2)).toBe(true);
  });

  it("4. Generates high-entropy session tokens and computes deterministic SHA-256 hashes", async () => {
    const token1 = generateSessionToken();
    const token2 = generateSessionToken();

    expect(token1).toHaveLength(64); // 32 bytes hex
    expect(token2).toHaveLength(64);
    expect(token1).not.toBe(token2);

    const hash1 = await hashToken(token1);
    const hash1Again = await hashToken(token1);
    expect(hash1).toHaveLength(64);
    expect(hash1).toBe(hash1Again);
  });

  it("5. Constant-time string equality check correctly evaluates equality without short-circuiting", () => {
    expect(timingSafeEqual("abc123xyz", "abc123xyz")).toBe(true);
    expect(timingSafeEqual("abc123xyz", "abc123xyw")).toBe(false);
    expect(timingSafeEqual("abc", "abcdef")).toBe(false);
  });
});

describe("Day 3: Auth Database Schema & Constraints", () => {
  let syncDb: DatabaseSync;

  beforeEach(() => {
    const setup = setupTestDb();
    syncDb = setup.syncDb;
  });

  it("6. Creates user_sessions and login_attempts tables with correct columns and indices", () => {
    const tables = syncDb
      .prepare(
        "SELECT name FROM sqlite_master WHERE type='table' AND name IN ('user_sessions', 'login_attempts')",
      )
      .all() as { name: string }[];

    const tableNames = tables.map((t) => t.name);
    expect(tableNames).toContain("user_sessions");
    expect(tableNames).toContain("login_attempts");

    const indices = syncDb
      .prepare(
        "SELECT name FROM sqlite_master WHERE type='index' AND tbl_name IN ('user_sessions', 'login_attempts')",
      )
      .all() as { name: string }[];
    const indexNames = indices.map((i) => i.name);

    expect(indexNames).toContain("idx_sessions_user_id");
    expect(indexNames).toContain("idx_sessions_token_hash");
    expect(indexNames).toContain("idx_login_attempts_identifier");
  });

  it("7. Enforces foreign key constraint on user_sessions.user_id referencing users.id", () => {
    expect(() => {
      syncDb
        .prepare(
          "INSERT INTO user_sessions (id, user_id, token_hash, expires_at) VALUES ('s-1', 'nonexistent-user', 'hash123', '2026-10-06T00:00:00Z')",
        )
        .run();
    }).toThrow();
  });
});

describe("Day 3: Cloudflare Worker API & Staff Authentication Suite", () => {
  let syncDb: DatabaseSync;
  let d1: D1Database;
  let testEnv: Env;

  const TEST_OPS_ROLE_ID = "role-ops-001";
  const TEST_USER_ID = "user-staff-001";
  const TEST_USER_EMAIL = "ops.admin@vdworkforce.com";
  const TEST_USER_PASSWORD = "AdminStaffPassword@2026!";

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

    // Seed test role
    syncDb
      .prepare("INSERT INTO roles (id, name, description) VALUES (?, ?, ?)")
      .run(TEST_OPS_ROLE_ID, "OPS_ADMIN", "Operations Administrator");

    // Seed test staff user with PBKDF2 password
    const hashedPassword = await hashPassword(TEST_USER_PASSWORD);
    syncDb
      .prepare(
        "INSERT INTO users (id, role_id, email, phone, password_hash, status) VALUES (?, ?, ?, ?, ?, ?)",
      )
      .run(
        TEST_USER_ID,
        TEST_OPS_ROLE_ID,
        TEST_USER_EMAIL,
        "9876543210",
        hashedPassword,
        "ACTIVE",
      );
  });

  it("8. Health check GET /api/v1/health returns 200 with service status", async () => {
    const request = new Request("http://localhost/api/v1/health", {
      method: "GET",
    });
    const response = await worker.fetch(request, testEnv, {});

    expect(response.status).toBe(200);
    const body = (await response.json()) as any;
    expect(body.success).toBe(true);
    expect(body.data.status).toBe("healthy");
    expect(body.data.services.worker).toBe("online");
    expect(body.data.services.database).toBe("connected");
    expect(response.headers.get("X-Request-Id")).toBeTruthy();
  });

  it("9. CORS preflight OPTIONS request returns 204 with required headers", async () => {
    const request = new Request("http://localhost/api/v1/auth/login", {
      method: "OPTIONS",
      headers: { Origin: "http://localhost:3000" },
    });
    const response = await worker.fetch(request, testEnv, {});

    expect(response.status).toBe(204);
    expect(response.headers.get("Access-Control-Allow-Origin")).toBe("*");
    expect(response.headers.get("Access-Control-Allow-Methods")).toContain(
      "POST",
    );
  });

  it("10. Staff Login POST /api/v1/auth/login succeeds with valid credentials", async () => {
    const request = new Request("http://localhost/api/v1/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: TEST_USER_EMAIL,
        password: TEST_USER_PASSWORD,
      }),
    });

    const response = await worker.fetch(request, testEnv, {});
    expect(response.status).toBe(200);

    const body = (await response.json()) as any;
    expect(body.success).toBe(true);
    expect(body.data.token).toHaveLength(64);
    expect(body.data.user.id).toBe(TEST_USER_ID);
    expect(body.data.user.email).toBe(TEST_USER_EMAIL);
    expect(body.data.user.roleName).toBe("OPS_ADMIN");
    expect(body.data.user.passwordHash).toBeUndefined(); // NEVER returned

    // Verify Set-Cookie header contains HttpOnly session
    const setCookie = response.headers.get("Set-Cookie");
    expect(setCookie).toContain(`session=${body.data.token}`);
    expect(setCookie).toContain("HttpOnly");

    // Verify session in database is stored as SHA-256 hash
    const expectedTokenHash = await hashToken(body.data.token);
    const sessionInDb = syncDb
      .prepare("SELECT * FROM user_sessions WHERE token_hash = ?")
      .get(expectedTokenHash) as any;

    expect(sessionInDb).toBeTruthy();
    expect(sessionInDb.user_id).toBe(TEST_USER_ID);
    expect(sessionInDb.token_hash).toBe(expectedTokenHash);
  });

  it("11. Staff Login fails with incorrect password and records failed attempt", async () => {
    const request = new Request("http://localhost/api/v1/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: TEST_USER_EMAIL,
        password: "IncorrectPassword123!",
      }),
    });

    const response = await worker.fetch(request, testEnv, {});
    expect(response.status).toBe(401);

    const body = (await response.json()) as any;
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("UNAUTHORIZED");
    expect(body.error.message).toBe("Invalid email or password");

    // Verify failed attempt recorded in login_attempts
    const attempt = syncDb
      .prepare("SELECT * FROM login_attempts WHERE identifier = ?")
      .get(TEST_USER_EMAIL.toLowerCase()) as any;

    expect(attempt).toBeTruthy();
    expect(attempt.failed_attempts).toBe(1);
    expect(attempt.locked_until).toBeNull();
  });

  it("12. Staff Login fails with non-existent user with generic error preventing enumeration", async () => {
    const request = new Request("http://localhost/api/v1/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: "nonexistent.user@vdworkforce.com",
        password: "AnyPassword123!",
      }),
    });

    const response = await worker.fetch(request, testEnv, {});
    expect(response.status).toBe(401);

    const body = (await response.json()) as any;
    expect(body.success).toBe(false);
    expect(body.error.message).toBe("Invalid email or password");
  });

  it("13. Rejects login if user status is INACTIVE or SUSPENDED", async () => {
    syncDb
      .prepare("UPDATE users SET status = 'SUSPENDED' WHERE id = ?")
      .run(TEST_USER_ID);

    const request = new Request("http://localhost/api/v1/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: TEST_USER_EMAIL,
        password: TEST_USER_PASSWORD,
      }),
    });

    const response = await worker.fetch(request, testEnv, {});
    expect(response.status).toBe(403);

    const body = (await response.json()) as any;
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("FORBIDDEN");
    expect(body.error.message).toContain("suspended");
  });

  it("14. Engages account lockout after 5 consecutive failed login attempts", async () => {
    // Attempt 1 to 5 with bad passwords
    for (let i = 1; i <= 5; i++) {
      const req = new Request("http://localhost/api/v1/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: TEST_USER_EMAIL,
          password: `BadPasswordAttempt_${i}!`,
        }),
      });
      const res = await worker.fetch(req, testEnv, {});
      expect(res.status).toBe(401);
    }

    // 6th Attempt: Should be locked out (HTTP 429) even with CORRECT password
    const lockedReq = new Request("http://localhost/api/v1/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: TEST_USER_EMAIL,
        password: TEST_USER_PASSWORD,
      }),
    });

    const lockedRes = await worker.fetch(lockedReq, testEnv, {});
    expect(lockedRes.status).toBe(429);

    const lockedBody = (await lockedRes.json()) as any;
    expect(lockedBody.success).toBe(false);
    expect(lockedBody.error.code).toBe("ACCOUNT_LOCKED");
    expect(lockedBody.error.message).toContain("temporarily locked");
  });

  it("15. GET /api/v1/auth/me returns authenticated staff profile with Bearer token", async () => {
    // Login first
    const loginReq = new Request("http://localhost/api/v1/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: TEST_USER_EMAIL,
        password: TEST_USER_PASSWORD,
      }),
    });
    const loginRes = await worker.fetch(loginReq, testEnv, {});
    const loginBody = (await loginRes.json()) as any;
    const token = loginBody.data.token;

    // Call /me with Bearer token
    const meReq = new Request("http://localhost/api/v1/auth/me", {
      method: "GET",
      headers: { Authorization: `Bearer ${token}` },
    });
    const meRes = await worker.fetch(meReq, testEnv, {});
    expect(meRes.status).toBe(200);

    const meBody = (await meRes.json()) as any;
    expect(meBody.success).toBe(true);
    expect(meBody.data.id).toBe(TEST_USER_ID);
    expect(meBody.data.email).toBe(TEST_USER_EMAIL);
    expect(meBody.data.status).toBe("ACTIVE");
    expect(meBody.data.passwordHash).toBeUndefined();
  });

  it("16. Rejects GET /api/v1/auth/me when unauthenticated or token is missing", async () => {
    const meReq = new Request("http://localhost/api/v1/auth/me", {
      method: "GET",
    });
    const meRes = await worker.fetch(meReq, testEnv, {});

    expect(meRes.status).toBe(401);
    const body = (await meRes.json()) as any;
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("UNAUTHORIZED");
  });

  it("17. POST /api/v1/auth/logout revokes session and clears cookie", async () => {
    // Login
    const loginReq = new Request("http://localhost/api/v1/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: TEST_USER_EMAIL,
        password: TEST_USER_PASSWORD,
      }),
    });
    const loginRes = await worker.fetch(loginReq, testEnv, {});
    const loginBody = (await loginRes.json()) as any;
    const token = loginBody.data.token;

    // Logout
    const logoutReq = new Request("http://localhost/api/v1/auth/logout", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
    });
    const logoutRes = await worker.fetch(logoutReq, testEnv, {});
    expect(logoutRes.status).toBe(200);

    const logoutBody = (await logoutRes.json()) as any;
    expect(logoutBody.success).toBe(true);
    expect(logoutRes.headers.get("Set-Cookie")).toContain("Max-Age=0");

    // Verify session revoked in database
    const tokenHash = await hashToken(token);
    const sessionInDb = syncDb
      .prepare("SELECT * FROM user_sessions WHERE token_hash = ?")
      .get(tokenHash) as any;
    expect(sessionInDb.revoked_at).not.toBeNull();

    // Verify subsequent /me call fails with 401
    const meReq = new Request("http://localhost/api/v1/auth/me", {
      method: "GET",
      headers: { Authorization: `Bearer ${token}` },
    });
    const meRes = await worker.fetch(meReq, testEnv, {});
    expect(meRes.status).toBe(401);
  });

  it("18. Handles malformed JSON and validation failures gracefully", async () => {
    // Malformed JSON
    const malformedReq = new Request("http://localhost/api/v1/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{ broken json...",
    });
    const malformedRes = await worker.fetch(malformedReq, testEnv, {});
    expect(malformedRes.status).toBe(400);
    const malformedBody = (await malformedRes.json()) as any;
    expect(malformedBody.error.code).toBe("MALFORMED_JSON");

    // Validation failure (invalid email & short password)
    const invalidReq = new Request("http://localhost/api/v1/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "not-an-email", password: "short" }),
    });
    const invalidRes = await worker.fetch(invalidReq, testEnv, {});
    expect(invalidRes.status).toBe(400);
    const invalidBody = (await invalidRes.json()) as any;
    expect(invalidBody.error.code).toBe("VALIDATION_ERROR");
    expect(invalidBody.error.details.length).toBeGreaterThanOrEqual(1);
  });

  it("19. Returns standard 404 envelope for unregistered route", async () => {
    const unknownReq = new Request("http://localhost/api/v1/unknown-endpoint", {
      method: "GET",
    });
    const unknownRes = await worker.fetch(unknownReq, testEnv, {});
    expect(unknownRes.status).toBe(404);

    const body = (await unknownRes.json()) as any;
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("NOT_FOUND");
    expect(body.error.requestId).toBeTruthy();
  });
});
