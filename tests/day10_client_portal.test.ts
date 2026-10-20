import { describe, it, expect, beforeEach } from "vitest";
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import { D1Database } from "@vd/database";
import {
  SystemRole,
  ClientUserCreateSchema,
  ClientUserStatusUpdateSchema,
  PasswordResetCompleteSchema,
  ClientDashboardResponse,
} from "@vd/shared";
import worker, {
  hashPassword,
  generateSessionToken,
  hashToken,
  Env,
  MockResetDeliveryProvider,
} from "../apps/api/src/index";
import {
  renderClientPortalShell,
  renderClientDashboardView,
} from "../apps/web/src/components/client-portal";
import {
  renderClientPortalLoginsSection,
  renderProvisionClientUserModal,
} from "../apps/web/src/components/clients";
import { WebAppContext } from "../apps/web/src/types";

/**
 * Creates an in-memory SQLite database initialized with all migrations up to Day 10 (0007).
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

describe("Day 10: Client Portal Login Management & Client Portal Shell", () => {
  let syncDb: DatabaseSync;
  let d1: D1Database;
  let testEnv: Env;

  const ROLE_OPS = "role-ops";
  const ROLE_CLIENT = "role-client";
  const ROLE_EMPLOYEE = "role-employee";

  const CLIENT_A_ID = "client-alpha-001";
  const CLIENT_B_ID = "client-beta-002";

  let tokenOps: string;
  let tokenClientA: string;
  let tokenClientB: string;
  let tokenEmployee: string;

  beforeEach(async () => {
    MockResetDeliveryProvider.clearForTesting();
    const setup = setupTestDb();
    syncDb = setup.syncDb;
    d1 = setup.d1;

    testEnv = {
      ENVIRONMENT: "test",
      API_VERSION: "v1",
      DB: d1,
      CORS_ALLOWED_ORIGINS: "*",
    };

    // 1. Roles
    syncDb
      .prepare("INSERT INTO roles (id, name, description) VALUES (?, ?, ?)")
      .run(ROLE_OPS, "OPS", "Operations Administrator");
    syncDb
      .prepare("INSERT INTO roles (id, name, description) VALUES (?, ?, ?)")
      .run(ROLE_CLIENT, "CLIENT", "Client Portal User");
    syncDb
      .prepare("INSERT INTO roles (id, name, description) VALUES (?, ?, ?)")
      .run(ROLE_EMPLOYEE, "EMPLOYEE", "Worker Mobile App");

    // 2. Client Companies
    syncDb
      .prepare(
        `INSERT INTO client_companies (
          id, company_name, trade_name, billing_address, gstin, pan, 
          primary_contact_name, primary_contact_phone, primary_contact_email,
          contract_start_date, contract_end_date, contract_reference,
          contract_status, contract_terms, billing_rate_paise, billing_unit,
          payment_terms_days, status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        CLIENT_A_ID,
        "Alpha Heavy Industries Ltd",
        "Alpha Industries",
        "Plot 12, Industrial Area, Pune",
        "27AAACA1234A1Z5",
        "AAACA1234A",
        "Vikram Sarabhai",
        "9876543210",
        "contact@alpha-ind.com",
        "2026-01-01",
        "2026-12-31",
        "CNT-ALPHA-2026",
        "ACTIVE",
        "Annual staffing agreement for 100 CNC operators",
        2500000,
        "MONTHLY",
        30,
        "ACTIVE",
      );

    syncDb
      .prepare(
        `INSERT INTO client_companies (
          id, company_name, trade_name, billing_address, gstin, pan, 
          primary_contact_name, primary_contact_phone, primary_contact_email,
          contract_start_date, contract_end_date, contract_reference,
          contract_status, contract_terms, billing_rate_paise, billing_unit,
          payment_terms_days, status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        CLIENT_B_ID,
        "Beta Automotive Components",
        "Beta Auto",
        "Sector 5, Manesar, Gurgaon",
        "06AAACB5678B1Z2",
        "AAACB5678B",
        "Ananya Roy",
        "9876543220",
        "ananya@beta-auto.com",
        "2025-06-01",
        "2026-05-31",
        "CNT-BETA-2025",
        "ACTIVE",
        "Shift technicians and assembly workers",
        2800000,
        "MONTHLY",
        45,
        "ACTIVE",
      );

    // 3. Physical Sites for Client A
    syncDb
      .prepare(
        `INSERT INTO sites (id, client_company_id, site_name, site_code, address, status)
         VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run("site-a-01", CLIENT_A_ID, "Alpha Plant 1", "SIT-A1", "Bhosari MIDC", "ACTIVE");

    syncDb
      .prepare(
        `INSERT INTO sites (id, client_company_id, site_name, site_code, address, status)
         VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run("site-a-02", CLIENT_A_ID, "Alpha Plant 2", "SIT-A2", "Chakan Phase 2", "ACTIVE");

    // 4. Employees & Deployments for Client A
    syncDb
      .prepare(
        "INSERT INTO employees (id, employee_code, full_name, phone, trade, date_of_birth, employment_status) VALUES (?, ?, ?, ?, ?, ?, ?)",
      )
      .run("emp-001", "EMP-001", "Worker Ram", "9876543230", "Fitter", "1998-01-01", "ACTIVE");
    syncDb
      .prepare(
        "INSERT INTO employees (id, employee_code, full_name, phone, trade, date_of_birth, employment_status) VALUES (?, ?, ?, ?, ?, ?, ?)",
      )
      .run("emp-002", "EMP-002", "Worker Sham", "9876543231", "Welder", "1997-05-10", "ACTIVE");

    syncDb
      .prepare(
        `INSERT INTO deployments (id, employee_id, client_company_id, site_id, start_date, billing_rate_paise, trade, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run("dep-001", "emp-001", CLIENT_A_ID, "site-a-01", "2026-01-01", 2500000, "Fitter", "ACTIVE");

    syncDb
      .prepare(
        `INSERT INTO deployments (id, employee_id, client_company_id, site_id, start_date, billing_rate_paise, trade, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run("dep-002", "emp-002", CLIENT_A_ID, "site-a-02", "2026-02-01", 2500000, "Welder", "ACTIVE");

    // 5. Users and Sessions
    const defaultPasswordHash = await hashPassword("SecurePass@2026!");
    const expiresAt = new Date(Date.now() + 24 * 3600 * 1000).toISOString();

    async function createUser(
      userId: string,
      roleId: string,
      email: string,
      opts: { clientCompanyId?: string; employeeId?: string },
    ): Promise<string> {
      syncDb
        .prepare(
          "INSERT INTO users (id, role_id, email, password_hash, client_company_id, employee_id, status) VALUES (?, ?, ?, ?, ?, ?, ?)",
        )
        .run(
          userId,
          roleId,
          email,
          defaultPasswordHash,
          opts.clientCompanyId || null,
          opts.employeeId || null,
          "ACTIVE",
        );

      const rawToken = generateSessionToken();
      const tokenH = await hashToken(rawToken);

      syncDb
        .prepare(
          "INSERT INTO user_sessions (id, user_id, token_hash, expires_at) VALUES (?, ?, ?, ?)",
        )
        .run(`sess-${userId}`, userId, tokenH, expiresAt);

      return rawToken;
    }

    tokenOps = await createUser("user-ops-01", ROLE_OPS, "admin@vdworkforce.com", {});
    tokenClientA = await createUser("user-client-a", ROLE_CLIENT, "admin@alpha-ind.com", {
      clientCompanyId: CLIENT_A_ID,
    });
    tokenClientB = await createUser("user-client-b", ROLE_CLIENT, "admin@beta-auto.com", {
      clientCompanyId: CLIENT_B_ID,
    });
    tokenEmployee = await createUser("user-emp-01", ROLE_EMPLOYEE, "ram@worker.com", {
      employeeId: "emp-001",
    });
  });

  // ==============================================================================
  // 1. OPS CLIENT-USER PROVISIONING SUITE
  // ==============================================================================
  describe("1. Ops Client Portal User Provisioning (POST /api/v1/clients/:id/users)", () => {
    it("1.1 Successfully provisions a client portal user with CLIENT role, company binding, and hashed password", async () => {
      const payload = {
        email: "operations.lead@alpha-ind.com",
        phone: "9876543299",
        temporaryPassword: "AlphaTempPassword@123",
      };

      const res = await worker.fetch(
        new Request(`http://localhost/api/v1/clients/${CLIENT_A_ID}/users`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${tokenOps}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(payload),
        }),
        testEnv,
      );

      expect(res.status).toBe(201);
      const body = (await res.json()) as any;
      expect(body.success).toBe(true);
      expect(body.data.email).toBe("operations.lead@alpha-ind.com");
      expect(body.data.phone).toBe("9876543299");
      expect(body.data.status).toBe("ACTIVE");
      expect(body.data.roleName).toBe("CLIENT");
      expect(body.data.clientCompanyId).toBe(CLIENT_A_ID);
      // Strictly ensure password hash and sensitive fields are never returned
      expect(body.data.passwordHash).toBeUndefined();
      expect(body.data.password).toBeUndefined();

      // Verify database record
      const dbUser = syncDb
        .prepare("SELECT * FROM users WHERE email = ?")
        .get("operations.lead@alpha-ind.com") as any;
      expect(dbUser).toBeDefined();
      expect(dbUser.client_company_id).toBe(CLIENT_A_ID);
      expect(dbUser.password_hash).toBeDefined();
      expect(dbUser.password_hash).not.toBe("AlphaTempPassword@123"); // Must be PBKDF2 hashed
    });

    it("1.2 Auto-generates a secure password when temporaryPassword is omitted", async () => {
      const payload = {
        email: "supervisor.pune@alpha-ind.com",
      };

      const res = await worker.fetch(
        new Request(`http://localhost/api/v1/clients/${CLIENT_A_ID}/users`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${tokenOps}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(payload),
        }),
        testEnv,
      );

      expect(res.status).toBe(201);
      const body = (await res.json()) as any;
      expect(body.data.email).toBe("supervisor.pune@alpha-ind.com");

      const dbUser = syncDb
        .prepare("SELECT * FROM users WHERE email = ?")
        .get("supervisor.pune@alpha-ind.com") as any;
      expect(dbUser.password_hash).toBeDefined();
      expect(dbUser.password_hash.length).toBeGreaterThan(20);
    });

    it("1.3 Rejects provisioning when email format is invalid (400 Bad Request)", async () => {
      const payload = {
        email: "not-an-email-address",
      };

      const res = await worker.fetch(
        new Request(`http://localhost/api/v1/clients/${CLIENT_A_ID}/users`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${tokenOps}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(payload),
        }),
        testEnv,
      );

      expect(res.status).toBe(400);
      const body = (await res.json()) as any;
      expect(body.success).toBe(false);
      expect(body.error.code).toBe("VALIDATION_ERROR");
    });

    it("1.4 Rejects duplicate email provisioning with 409 Conflict", async () => {
      const payload = {
        email: "admin@alpha-ind.com", // Already created in beforeEach
      };

      const res = await worker.fetch(
        new Request(`http://localhost/api/v1/clients/${CLIENT_A_ID}/users`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${tokenOps}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(payload),
        }),
        testEnv,
      );

      expect(res.status).toBe(409);
      const body = (await res.json()) as any;
      expect(body.success).toBe(false);
      expect(body.error.code).toBe("CONFLICT");
      expect(body.error.message).toContain("already exists");
    });

    it("1.5 Rejects provisioning when target client company does not exist (404 Not Found)", async () => {
      const payload = {
        email: "user@nonexistent-client.com",
      };

      const res = await worker.fetch(
        new Request("http://localhost/api/v1/clients/non-existent-company-id/users", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${tokenOps}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(payload),
        }),
        testEnv,
      );

      expect(res.status).toBe(404);
    });

    it("1.6 Non-OPS roles and unauthenticated requests cannot provision client accounts (401/403)", async () => {
      const payload = { email: "unauthorized@test.com" };

      // Unauthenticated
      const resUnauth = await worker.fetch(
        new Request(`http://localhost/api/v1/clients/${CLIENT_A_ID}/users`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        }),
        testEnv,
      );
      expect(resUnauth.status).toBe(401);

      // Client User attempting to provision
      const resClient = await worker.fetch(
        new Request(`http://localhost/api/v1/clients/${CLIENT_A_ID}/users`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${tokenClientA}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(payload),
        }),
        testEnv,
      );
      expect(resClient.status).toBe(403);

      // Employee attempting to provision
      const resEmp = await worker.fetch(
        new Request(`http://localhost/api/v1/clients/${CLIENT_A_ID}/users`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${tokenEmployee}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(payload),
        }),
        testEnv,
      );
      expect(resEmp.status).toBe(403);
    });

    it("1.7 Emits immutable audit log record for CLIENT_USER creation with zero secret leakage", async () => {
      const payload = {
        email: "audited.client@alpha-ind.com",
        phone: "9876543201",
        temporaryPassword: "SuperSecretTemporaryPassword123!",
      };

      const res = await worker.fetch(
        new Request(`http://localhost/api/v1/clients/${CLIENT_A_ID}/users`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${tokenOps}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(payload),
        }),
        testEnv,
      );

      expect(res.status).toBe(201);

      const auditRow = syncDb
        .prepare(
          "SELECT * FROM audit_logs WHERE entity_type = 'CLIENT_USER' AND action = 'CREATE' ORDER BY created_at DESC LIMIT 1",
        )
        .get() as any;

      expect(auditRow).toBeDefined();
      expect(auditRow.client_company_id).toBe(CLIENT_A_ID);
      expect(auditRow.after_state_json).toBeDefined();
      // Ensure raw password NEVER appears anywhere in the audit log
      expect(auditRow.after_state_json).not.toContain("SuperSecretTemporaryPassword123!");
      expect(auditRow.after_state_json).not.toContain("passwordHash");
    });
  });

  // ==============================================================================
  // 2. CLIENT-USER LISTING & SENSITIVE FIELD REDACTION SUITE
  // ==============================================================================
  describe("2. Client User Listing & IDOR Protection (GET /api/v1/clients/:id/users)", () => {
    it("2.1 OPS administrator can list all portal users for any client company", async () => {
      const res = await worker.fetch(
        new Request(`http://localhost/api/v1/clients/${CLIENT_A_ID}/users`, {
          method: "GET",
          headers: { Authorization: `Bearer ${tokenOps}` },
        }),
        testEnv,
      );

      expect(res.status).toBe(200);
      const body = (await res.json()) as any;
      expect(body.success).toBe(true);
      expect(Array.isArray(body.data)).toBe(true);
      expect(body.data.length).toBeGreaterThanOrEqual(1);

      const userRecord = body.data[0];
      expect(userRecord.email).toBe("admin@alpha-ind.com");
      expect(userRecord.clientCompanyId).toBe(CLIENT_A_ID);
      expect(userRecord.passwordHash).toBeUndefined();
    });

    it("2.2 Client user can list portal users belonging to their own company", async () => {
      const res = await worker.fetch(
        new Request(`http://localhost/api/v1/clients/${CLIENT_A_ID}/users`, {
          method: "GET",
          headers: { Authorization: `Bearer ${tokenClientA}` },
        }),
        testEnv,
      );

      expect(res.status).toBe(200);
      const body = (await res.json()) as any;
      expect(body.success).toBe(true);
      expect(body.data[0].email).toBe("admin@alpha-ind.com");
    });

    it("2.3 Cross-Tenant IDOR: Client A cannot list Client B's portal users (403 Forbidden)", async () => {
      const res = await worker.fetch(
        new Request(`http://localhost/api/v1/clients/${CLIENT_B_ID}/users`, {
          method: "GET",
          headers: { Authorization: `Bearer ${tokenClientA}` }, // Client A calling Client B
        }),
        testEnv,
      );

      expect(res.status).toBe(403);
      const body = (await res.json()) as any;
      expect(body.error.message).toContain("Tenant boundary violation");
    });
  });

  // ==============================================================================
  // 3. STATUS TRANSITIONS & SESSION INVALIDATION SUITE
  // ==============================================================================
  describe("3. Status Transitions & Session Invalidation (PATCH /api/v1/clients/:id/users/:userId/status)", () => {
    it("3.1 Toggling status to INACTIVE immediately revokes all active sessions for that user", async () => {
      // Create user and get a valid session token
      const clientUserPasswordHash = await hashPassword("UserPass@2026!");
      const targetUserId = "user-to-disable";
      syncDb
        .prepare(
          "INSERT INTO users (id, role_id, email, password_hash, client_company_id, status) VALUES (?, ?, ?, ?, ?, ?)",
        )
        .run(targetUserId, ROLE_CLIENT, "target@alpha-ind.com", clientUserPasswordHash, CLIENT_A_ID, "ACTIVE");

      const activeToken = generateSessionToken();
      const activeTokenHash = await hashToken(activeToken);
      const expiresAt = new Date(Date.now() + 24 * 3600 * 1000).toISOString();
      syncDb
        .prepare(
          "INSERT INTO user_sessions (id, user_id, token_hash, expires_at) VALUES (?, ?, ?, ?)",
        )
        .run("sess-target-01", targetUserId, activeTokenHash, expiresAt);

      // Verify session is initially valid via /api/v1/auth/me
      const preCheck = await worker.fetch(
        new Request("http://localhost/api/v1/auth/me", {
          method: "GET",
          headers: { Authorization: `Bearer ${activeToken}` },
        }),
        testEnv,
      );
      expect(preCheck.status).toBe(200);

      // OPS disables the user
      const res = await worker.fetch(
        new Request(
          `http://localhost/api/v1/clients/${CLIENT_A_ID}/users/${targetUserId}/status`,
          {
            method: "PATCH",
            headers: {
              Authorization: `Bearer ${tokenOps}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({ status: "INACTIVE" }),
          },
        ),
        testEnv,
      );

      expect(res.status).toBe(200);
      const body = (await res.json()) as any;
      expect(body.data.status).toBe("INACTIVE");

      // Verify database revokedAt was populated
      const sessionRow = syncDb
        .prepare("SELECT revoked_at FROM user_sessions WHERE user_id = ?")
        .get(targetUserId) as any;
      expect(sessionRow.revoked_at).toBeDefined();
      expect(sessionRow.revoked_at).not.toBeNull();

      // Using previously issued session token MUST fail with 401 Unauthorized
      const postCheck = await worker.fetch(
        new Request("http://localhost/api/v1/auth/me", {
          method: "GET",
          headers: { Authorization: `Bearer ${activeToken}` },
        }),
        testEnv,
      );
      expect(postCheck.status).toBe(401);

      // Attempting to log in as disabled user MUST fail with 403 Forbidden
      const loginAttempt = await worker.fetch(
        new Request("http://localhost/api/v1/auth/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            email: "target@alpha-ind.com",
            password: "UserPass@2026!",
          }),
        }),
        testEnv,
      );
      expect(loginAttempt.status).toBe(403);
    });

    it("3.2 Re-enabling account to ACTIVE allows successful login", async () => {
      // First, disable user-client-a
      await worker.fetch(
        new Request(
          `http://localhost/api/v1/clients/${CLIENT_A_ID}/users/user-client-a/status`,
          {
            method: "PATCH",
            headers: {
              Authorization: `Bearer ${tokenOps}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({ status: "INACTIVE" }),
          },
        ),
        testEnv,
      );

      // Verify login fails while INACTIVE
      const failedLogin = await worker.fetch(
        new Request("http://localhost/api/v1/auth/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            email: "admin@alpha-ind.com",
            password: "SecurePass@2026!",
          }),
        }),
        testEnv,
      );
      expect(failedLogin.status).toBe(403);

      // Re-enable target user to ACTIVE
      const res = await worker.fetch(
        new Request(
          `http://localhost/api/v1/clients/${CLIENT_A_ID}/users/user-client-a/status`,
          {
            method: "PATCH",
            headers: {
              Authorization: `Bearer ${tokenOps}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({ status: "ACTIVE" }),
          },
        ),
        testEnv,
      );
      expect(res.status).toBe(200);

      // Login now succeeds
      const loginAttempt = await worker.fetch(
        new Request("http://localhost/api/v1/auth/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            email: "admin@alpha-ind.com",
            password: "SecurePass@2026!",
          }),
        }),
        testEnv,
      );
      expect(loginAttempt.status).toBe(200);
    });

    it("3.3 Rejects status update with invalid enum value (400 Bad Request)", async () => {
      const res = await worker.fetch(
        new Request(
          `http://localhost/api/v1/clients/${CLIENT_A_ID}/users/user-client-a/status`,
          {
            method: "PATCH",
            headers: {
              Authorization: `Bearer ${tokenOps}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({ status: "INVALID_STATUS" }),
          },
        ),
        testEnv,
      );
      expect(res.status).toBe(400);
    });

    it("3.4 Cross-tenant status update mismatch returns 404 Not Found", async () => {
      // User belongs to Client A, but requested under Client B
      const res = await worker.fetch(
        new Request(
          `http://localhost/api/v1/clients/${CLIENT_B_ID}/users/user-client-a/status`,
          {
            method: "PATCH",
            headers: {
              Authorization: `Bearer ${tokenOps}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({ status: "SUSPENDED" }),
          },
        ),
        testEnv,
      );
      expect(res.status).toBe(404);
    });
  });

  // ==============================================================================
  // 4. CRYPTOGRAPHICALLY SECURE PASSWORD RESET FLOW SUITE
  // ==============================================================================
  describe("4. Password Reset Initiation & Redemption Flow", () => {
    it("4.1 Initiating reset generates single-use hashed token and revokes active sessions", async () => {
      // Verify user has active session
      const sessBefore = syncDb
        .prepare("SELECT * FROM user_sessions WHERE user_id = 'user-client-a'")
        .get() as any;
      expect(sessBefore.revoked_at).toBeNull();

      const res = await worker.fetch(
        new Request(
          `http://localhost/api/v1/clients/${CLIENT_A_ID}/users/user-client-a/reset-password`,
          {
            method: "POST",
            headers: { Authorization: `Bearer ${tokenOps}` },
          },
        ),
        testEnv,
      );

      expect(res.status).toBe(200);
      const body = (await res.json()) as any;
      expect(body.success).toBe(true);
      expect(body.data.resetTokenId).toBeDefined();
      // Ensure raw token secret is NEVER exposed in API response
      expect(body.data.token).toBeUndefined();
      expect(body.data.secret).toBeUndefined();

      // Verify sessions revoked
      const sessAfter = syncDb
        .prepare("SELECT * FROM user_sessions WHERE user_id = 'user-client-a'")
        .get() as any;
      expect(sessAfter.revoked_at).not.toBeNull();

      // Verify database stored token is hashed with SHA-256
      const tokenRecord = syncDb
        .prepare("SELECT * FROM password_reset_tokens WHERE user_id = 'user-client-a'")
        .get() as any;
      expect(tokenRecord).toBeDefined();
      expect(tokenRecord.token_hash).toBeDefined();
      expect(tokenRecord.token_hash.length).toBe(64); // 64 hex characters for SHA-256
      expect(tokenRecord.used_at).toBeNull();
    });

    it("4.2 Completing reset with valid token updates password and marks token used", async () => {
      // 1. Initiate password reset first
      const initRes = await worker.fetch(
        new Request(
          `http://localhost/api/v1/clients/${CLIENT_A_ID}/users/user-client-a/reset-password`,
          {
            method: "POST",
            headers: { Authorization: `Bearer ${tokenOps}` },
          },
        ),
        testEnv,
      );
      expect(initRes.status).toBe(200);

      // 2. Retrieve the token delivered via the test simulator provider
      const rawToken = MockResetDeliveryProvider.getLatestTokenForTesting(
        "user-client-a",
        testEnv,
      );
      expect(rawToken).toBeDefined();

      const newPass = "NewBrandPassword@2026!";
      const res = await worker.fetch(
        new Request("http://localhost/api/v1/auth/reset-password", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            token: rawToken,
            newPassword: newPass,
          }),
        }),
        testEnv,
      );

      expect(res.status).toBe(200);
      const body = (await res.json()) as any;
      expect(body.success).toBe(true);
      expect(body.data.message).toContain("successfully updated");

      // Verify token is now marked used in database
      const tokenRecord = syncDb
        .prepare("SELECT used_at FROM password_reset_tokens WHERE user_id = 'user-client-a'")
        .get() as any;
      expect(tokenRecord.used_at).not.toBeNull();

      // Verify user can now log in with the new password
      const loginRes = await worker.fetch(
        new Request("http://localhost/api/v1/auth/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            email: "admin@alpha-ind.com",
            password: newPass,
          }),
        }),
        testEnv,
      );
      expect(loginRes.status).toBe(200);
      const loginBody = (await loginRes.json()) as any;
      expect(loginBody.data.user.email).toBe("admin@alpha-ind.com");
    });

    it("4.3 Single-use enforcement: Attempting to reuse the same reset token fails with 401", async () => {
      // 1. Initiate reset
      await worker.fetch(
        new Request(
          `http://localhost/api/v1/clients/${CLIENT_A_ID}/users/user-client-a/reset-password`,
          {
            method: "POST",
            headers: { Authorization: `Bearer ${tokenOps}` },
          },
        ),
        testEnv,
      );

      const rawToken = MockResetDeliveryProvider.getLatestTokenForTesting(
        "user-client-a",
        testEnv,
      );
      expect(rawToken).toBeDefined();

      // 2. First completion succeeds
      const firstRes = await worker.fetch(
        new Request("http://localhost/api/v1/auth/reset-password", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            token: rawToken,
            newPassword: "FirstPasswordChange@2026",
          }),
        }),
        testEnv,
      );
      expect(firstRes.status).toBe(200);

      // 3. Second completion with the SAME token MUST fail with 401
      const res = await worker.fetch(
        new Request("http://localhost/api/v1/auth/reset-password", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            token: rawToken,
            newPassword: "AnotherPassword@999",
          }),
        }),
        testEnv,
      );

      expect(res.status).toBe(401);
      const body = (await res.json()) as any;
      expect(body.error.message).toContain("already been used");
    });

    it("4.4 Expired reset token is rejected with 401 Unauthorized", async () => {
      // Manually insert an expired token
      const expiredRawToken = "expired-token-secret-123456789";
      const expiredHash = await hashToken(expiredRawToken);
      const pastDate = new Date(Date.now() - 3600 * 1000).toISOString(); // 1 hour ago

      syncDb
        .prepare(
          "INSERT INTO password_reset_tokens (id, user_id, token_hash, expires_at) VALUES (?, ?, ?, ?)",
        )
        .run("token-expired-01", "user-client-b", expiredHash, pastDate);

      const res = await worker.fetch(
        new Request("http://localhost/api/v1/auth/reset-password", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            token: expiredRawToken,
            newPassword: "NewValidPassword@2026",
          }),
        }),
        testEnv,
      );

      expect(res.status).toBe(401);
      const body = (await res.json()) as any;
      expect(body.error.message).toContain("expired");
    });

    it("4.5 Invalid or unrecognized reset token is rejected with 401 Unauthorized", async () => {
      const res = await worker.fetch(
        new Request("http://localhost/api/v1/auth/reset-password", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            token: "completely-fabricated-token-1234567890",
            newPassword: "NewValidPassword@2026",
          }),
        }),
        testEnv,
      );

      expect(res.status).toBe(401);
    });
  });

  // ==============================================================================
  // 5. CLIENT PORTAL SHELL & SCOPED DASHBOARD SUITE
  // ==============================================================================
  describe("5. Client Portal Scoped Dashboard & Tenant Isolation (GET /api/v1/client/dashboard)", () => {
    it("5.1 Authenticated client user receives strictly their own company profile and live KPI metrics", async () => {
      const res = await worker.fetch(
        new Request("http://localhost/api/v1/client/dashboard", {
          method: "GET",
          headers: { Authorization: `Bearer ${tokenClientA}` },
        }),
        testEnv,
      );

      expect(res.status).toBe(200);
      const body = (await res.json()) as any;
      expect(body.success).toBe(true);

      const data = body.data;
      expect(data.company.id).toBe(CLIENT_A_ID);
      expect(data.company.companyName).toBe("Alpha Heavy Industries Ltd");
      expect(data.company.contractStatus).toBe("ACTIVE");
      expect(data.company.billingRatePaise).toBe(2500000);

      // Verify live database metrics
      expect(data.metrics.contractStatus).toBe("ACTIVE");
      expect(data.metrics.billingRatePaise).toBe(2500000);
      expect(data.metrics.billingUnit).toBe("MONTHLY");
      expect(data.metrics.paymentTermsDays).toBe(30);
      expect(data.metrics.activeSiteCount).toBe(2); // Site 1 & Site 2 created in setup
      expect(data.metrics.deployedWorkerCount).toBe(2); // Worker Ram & Worker Sham
    });

    it("5.2 Client B receives their own separate metrics with 0 sites and 0 deployments (Honest Zero Fake Data)", async () => {
      const res = await worker.fetch(
        new Request("http://localhost/api/v1/client/dashboard", {
          method: "GET",
          headers: { Authorization: `Bearer ${tokenClientB}` },
        }),
        testEnv,
      );

      expect(res.status).toBe(200);
      const body = (await res.json()) as any;
      expect(body.success).toBe(true);

      const data = body.data;
      expect(data.company.id).toBe(CLIENT_B_ID);
      expect(data.company.companyName).toBe("Beta Automotive Components");
      expect(data.metrics.activeSiteCount).toBe(0); // Beta has 0 sites
      expect(data.metrics.deployedWorkerCount).toBe(0); // Beta has 0 deployments
    });

    it("5.3 Cross-Tenant IDOR: Client A cannot query Client B's details via /api/v1/clients/:id (403 Forbidden)", async () => {
      const res = await worker.fetch(
        new Request(`http://localhost/api/v1/clients/${CLIENT_B_ID}`, {
          method: "GET",
          headers: { Authorization: `Bearer ${tokenClientA}` },
        }),
        testEnv,
      );

      expect(res.status).toBe(403);
      const body = (await res.json()) as any;
      expect(body.error.message).toContain("Tenant boundary violation");
    });

    it("5.4 Unauthenticated request to /api/v1/client/dashboard fails with 401 Unauthorized", async () => {
      const res = await worker.fetch(
        new Request("http://localhost/api/v1/client/dashboard", {
          method: "GET",
        }),
        testEnv,
      );
      expect(res.status).toBe(401);
    });

    it("5.5 User without client company linkage cannot access client dashboard (403 Forbidden)", async () => {
      // Employee account calling client dashboard
      const res = await worker.fetch(
        new Request("http://localhost/api/v1/client/dashboard", {
          method: "GET",
          headers: { Authorization: `Bearer ${tokenEmployee}` },
        }),
        testEnv,
      );
      expect(res.status).toBe(403);
    });
  });

  // ==============================================================================
  // 6. FRONTEND COMPONENTS & ZERO FAKE DATA SUITE
  // ==============================================================================
  describe("6. Frontend Components & Zero Fake Data Verification", () => {
    const mockContext: WebAppContext = {
      user: {
        id: "usr-client-01",
        email: "client.admin@alpha.com",
        phone: "9876543210",
        roleId: ROLE_CLIENT,
        roleName: SystemRole.CLIENT,
        clientCompanyId: CLIENT_A_ID,
        instituteId: null,
        employeeId: null,
        status: "ACTIVE",
        lastLoginAt: null,
        createdAt: "2026-01-01T00:00:00Z",
      },
      role: SystemRole.CLIENT,
      activePath: "/client",
      clientTenantName: "Alpha Heavy Industries Ltd",
    };

    it("6.1 renderClientDashboardView renders 4 real-data stat cards matching database metrics", () => {
      const dashboardData: ClientDashboardResponse = {
        company: {
          id: CLIENT_A_ID,
          companyName: "Alpha Heavy Industries Ltd",
          tradeName: "Alpha Industries",
          pan: "AAACA1234A",
          gstin: "27AAACA1234A1Z5",
          primaryContactName: "Vikram Sarabhai",
          primaryContactPhone: "9876543210",
          primaryContactEmail: "contact@alpha-ind.com",
          billingAddress: "Plot 12, Industrial Area, Pune",
          status: "ACTIVE",
          contractStartDate: "2026-01-01",
          contractEndDate: "2026-12-31",
          contractReference: "CNT-ALPHA-2026",
          contractStatus: "ACTIVE",
          contractTerms: "Standard staffing SLA terms",
          billingRatePaise: 2500000,
          billingUnit: "MONTHLY",
          paymentTermsDays: 30,
          createdAt: "2026-01-01T00:00:00Z",
          updatedAt: "2026-01-01T00:00:00Z",
        },
        metrics: {
          contractStatus: "ACTIVE",
          contractStartDate: "2026-01-01",
          contractEndDate: "2026-12-31",
          contractReference: "CNT-ALPHA-2026",
          billingRatePaise: 2500000,
          billingUnit: "MONTHLY",
          paymentTermsDays: 30,
          activeSiteCount: 2,
          deployedWorkerCount: 15,
        },
      };

      const html = renderClientDashboardView(mockContext, { data: dashboardData });

      expect(html).toContain("Alpha Heavy Industries Ltd");
      expect(html).toContain("Alpha Industries");
      expect(html).toContain("₹25,000.00 / MONTHLY");
      expect(html).toContain("30 Days Net");
      expect(html).toContain("Active Physical Sites");
      expect(html).toContain("Deployed Workforce");
      expect(html).toContain("CNT-ALPHA-2026");
    });

    it("6.2 renderClientDashboardView displays honest empty states when sites or deployments are 0", () => {
      const emptyDashboardData: ClientDashboardResponse = {
        company: {
          id: CLIENT_B_ID,
          companyName: "Beta Automotive Components",
          tradeName: null,
          pan: null,
          gstin: null,
          primaryContactName: null,
          primaryContactPhone: null,
          primaryContactEmail: null,
          billingAddress: null,
          status: "ACTIVE",
          contractStartDate: null,
          contractEndDate: null,
          contractReference: null,
          contractStatus: "ACTIVE",
          contractTerms: null,
          billingRatePaise: 0,
          billingUnit: "MONTHLY",
          paymentTermsDays: 30,
          createdAt: "2026-01-01T00:00:00Z",
          updatedAt: "2026-01-01T00:00:00Z",
        },
        metrics: {
          contractStatus: "ACTIVE",
          contractStartDate: null,
          contractEndDate: null,
          contractReference: null,
          billingRatePaise: 0,
          billingUnit: "MONTHLY",
          paymentTermsDays: 30,
          activeSiteCount: 0,
          deployedWorkerCount: 0,
        },
      };

      const html = renderClientDashboardView(mockContext, { data: emptyDashboardData });

      expect(html).toContain("No physical worksites registered for this client yet");
      expect(html).toContain("No field workers currently deployed under active assignments");
      // Zero fake arrays check
      expect(html).not.toContain("Anand Verma");
      expect(html).not.toContain("VDWF-0042");
    });

    it("6.3 renderClientPortalShell renders client branding, contract badge, and corporate navigation", () => {
      const html = renderClientPortalShell(
        mockContext,
        "Corporate Portal",
        ["Corporate", "Dashboard"],
        "<div id='test-content'>Content</div>",
        {
          id: CLIENT_A_ID,
          companyName: "Alpha Heavy Industries Ltd",
          tradeName: "Alpha Industries",
          status: "ACTIVE",
          contractStatus: "ACTIVE",
        } as any,
      );

      expect(html).toContain("Alpha Heavy Industries Ltd");
      expect(html).toContain("Alpha Industries");
      expect(html).toContain("CLIENT PORTAL");
      expect(html).toContain("Corporate Services");
      expect(html).toContain("Dashboard Overview");
      expect(html).toContain("Sites & Locations");
      expect(html).toContain("Deployed Workers");
      expect(html).toContain("Contracts & Billing");
      expect(html).toContain("Sign Out");
      expect(html).toContain(CLIENT_A_ID);
    });

    it("6.4 renderClientPortalLoginsSection renders user rows and sensitive action triggers", () => {
      const users = [
        {
          id: "usr-01",
          email: "lead@alpha.com",
          phone: "9876543210",
          status: "ACTIVE" as any,
          roleName: "CLIENT",
          clientCompanyId: CLIENT_A_ID,
          lastLoginAt: "2026-10-06T12:00:00Z",
          createdAt: "2026-01-01T00:00:00Z",
          updatedAt: "2026-01-01T00:00:00Z",
        },
      ];

      const html = renderClientPortalLoginsSection(
        { id: CLIENT_A_ID, companyName: "Alpha Heavy" } as any,
        users,
      );

      expect(html).toContain("lead@alpha.com");
      expect(html).toContain("+91 9876543210");
      expect(html).toContain("Disable");
      expect(html).toContain("Reset Password");
      expect(html).toContain("+ Provision Login");
    });

    it("6.5 renderProvisionClientUserModal renders accessible fields for account provisioning", () => {
      const html = renderProvisionClientUserModal(CLIENT_A_ID);

      expect(html).toContain("Provision Client Portal User");
      expect(html).toContain("Official Corporate Email");
      expect(html).toContain("Contact Mobile (+91)");
      expect(html).toContain("Initial / Temporary Password");
      expect(html).toContain("Provision Account");
    });
  });
});
