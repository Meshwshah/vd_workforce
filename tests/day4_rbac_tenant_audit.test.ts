import { describe, it, expect, beforeEach } from "vitest";
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import { D1Database } from "@vd/database";
import {
  SystemRole,
  Permissions,
  RolePermissions,
  hasPermission,
  getPermissionsForRole,
} from "@vd/shared";
import worker, {
  hashPassword,
  generateSessionToken,
  hashToken,
  Env,
  AuditService,
  sanitizeForAudit,
} from "../apps/api/src/index";

/**
 * Creates an in-memory SQLite database initialized with all migrations up to Day 4.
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

describe("Day 4: Role-Permission Matrix & Mapping", () => {
  it("1. Verifies authoritative RolePermissions mapping contains all 4 system roles", () => {
    expect(RolePermissions[SystemRole.OPS]).toBeDefined();
    expect(RolePermissions[SystemRole.CLIENT]).toBeDefined();
    expect(RolePermissions[SystemRole.INSTITUTE]).toBeDefined();
    expect(RolePermissions[SystemRole.EMPLOYEE]).toBeDefined();

    expect(RolePermissions[SystemRole.OPS].length).toBeGreaterThanOrEqual(25);
    expect(RolePermissions[SystemRole.CLIENT].length).toBeGreaterThanOrEqual(8);
    expect(RolePermissions[SystemRole.INSTITUTE].length).toBe(6);
    expect(RolePermissions[SystemRole.EMPLOYEE].length).toBeGreaterThanOrEqual(10);
  });

  it("2. Validates role permission checks using hasPermission() and getPermissionsForRole()", () => {
    // OPS
    expect(hasPermission(SystemRole.OPS, Permissions.USERS_MANAGE)).toBe(true);
    expect(hasPermission(SystemRole.OPS, Permissions.PAYROLL_MANAGE)).toBe(
      true,
    );
    expect(hasPermission(SystemRole.OPS, Permissions.AUDIT_READ)).toBe(true);

    // CLIENT
    expect(hasPermission(SystemRole.CLIENT, Permissions.OWN_WORKERS_READ)).toBe(
      true,
    );
    expect(
      hasPermission(SystemRole.CLIENT, Permissions.OWN_ATTENDANCE_READ),
    ).toBe(true);
    expect(hasPermission(SystemRole.CLIENT, Permissions.USERS_MANAGE)).toBe(
      false,
    );
    expect(hasPermission(SystemRole.CLIENT, Permissions.PAYROLL_MANAGE)).toBe(
      false,
    );
    expect(hasPermission(SystemRole.CLIENT, Permissions.AUDIT_READ)).toBe(
      false,
    );

    // INSTITUTE
    expect(
      hasPermission(SystemRole.INSTITUTE, Permissions.CAMPUS_DRIVES_MANAGE),
    ).toBe(true);
    expect(
      hasPermission(SystemRole.INSTITUTE, Permissions.OWN_WORKERS_READ),
    ).toBe(false);
    expect(hasPermission(SystemRole.INSTITUTE, Permissions.USERS_MANAGE)).toBe(
      false,
    );

    // EMPLOYEE
    expect(
      hasPermission(SystemRole.EMPLOYEE, Permissions.SELF_PROFILE_READ),
    ).toBe(true);
    expect(
      hasPermission(SystemRole.EMPLOYEE, Permissions.SELF_ATTENDANCE_PUNCH),
    ).toBe(true);
    expect(
      hasPermission(SystemRole.EMPLOYEE, Permissions.OWN_WORKERS_READ),
    ).toBe(false);
    expect(hasPermission(SystemRole.EMPLOYEE, Permissions.PAYROLL_MANAGE)).toBe(
      false,
    );
  });
});

describe("Day 4: Authorization, Multi-Tenant Client Isolation & IDOR Suite", () => {
  let syncDb: DatabaseSync;
  let d1: D1Database;
  let testEnv: Env;

  // Role IDs
  const ROLE_OPS = "role-ops";
  const ROLE_CLIENT = "role-client";
  const ROLE_INSTITUTE = "role-institute";
  const ROLE_EMPLOYEE = "role-employee";

  // Client Company IDs
  const CLIENT_A_ID = "comp-client-a";
  const CLIENT_B_ID = "comp-client-b";

  // Institute IDs
  const INST_A_ID = "inst-001";
  const INST_B_ID = "inst-002";

  // Employee IDs
  const EMP_1_ID = "emp-001";
  const EMP_2_ID = "emp-002";
  const EMP_3_ID = "emp-003";

  // User Accounts
  const USER_OPS_ID = "u-ops";
  const USER_CLIENT_A_ID = "u-client-a";
  const USER_CLIENT_B_ID = "u-client-b";
  const USER_INST_A_ID = "u-inst-a";
  const USER_EMP_1_ID = "u-emp-1";

  // Session Tokens
  let tokenOps: string;
  let tokenClientA: string;
  let tokenClientB: string;
  let tokenInstA: string;
  let tokenEmp1: string;

  beforeEach(async () => {
    const setup = setupTestDb();
    syncDb = setup.syncDb;
    d1 = setup.d1;

    testEnv = {
      ENVIRONMENT: "test",
      API_VERSION: "v1",
      DB: d1,
      CORS_ALLOWED_ORIGINS: "*",
    };

    // 1. Seed Roles
    syncDb
      .prepare("INSERT INTO roles (id, name, description) VALUES (?, ?, ?)")
      .run(ROLE_OPS, "OPS", "Operations Administrator");
    syncDb
      .prepare("INSERT INTO roles (id, name, description) VALUES (?, ?, ?)")
      .run(ROLE_CLIENT, "CLIENT", "Client Portal User");
    syncDb
      .prepare("INSERT INTO roles (id, name, description) VALUES (?, ?, ?)")
      .run(ROLE_INSTITUTE, "INSTITUTE", "College Partner");
    syncDb
      .prepare("INSERT INTO roles (id, name, description) VALUES (?, ?, ?)")
      .run(ROLE_EMPLOYEE, "EMPLOYEE", "Worker Mobile App");

    // 2. Seed Client Companies
    syncDb
      .prepare(
        "INSERT INTO client_companies (id, company_name, status) VALUES (?, ?, ?)",
      )
      .run(CLIENT_A_ID, "Client Alpha Industries", "ACTIVE");
    syncDb
      .prepare(
        "INSERT INTO client_companies (id, company_name, status) VALUES (?, ?, ?)",
      )
      .run(CLIENT_B_ID, "Client Beta Logistics", "ACTIVE");

    // 3. Seed Institutes
    syncDb
      .prepare(
        "INSERT INTO institutes (id, institute_name, status) VALUES (?, ?, ?)",
      )
      .run(INST_A_ID, "Apex ITI Institute", "ACTIVE");
    syncDb
      .prepare(
        "INSERT INTO institutes (id, institute_name, status) VALUES (?, ?, ?)",
      )
      .run(INST_B_ID, "National Skills College", "ACTIVE");

    // 4. Seed Employee Masters (Day 1 Model: lifelong master record WITHOUT client_company_id)
    syncDb
      .prepare(
        "INSERT INTO employees (id, employee_code, full_name, phone, trade, date_of_birth, employment_status) VALUES (?, ?, ?, ?, ?, ?, ?)",
      )
      .run(
        EMP_1_ID,
        "EMP-001",
        "Ramesh Kumar",
        "9876543211",
        "Electrician",
        "1995-05-10",
        "ACTIVE",
      );
    syncDb
      .prepare(
        "INSERT INTO employees (id, employee_code, full_name, phone, trade, date_of_birth, employment_status) VALUES (?, ?, ?, ?, ?, ?, ?)",
      )
      .run(
        EMP_2_ID,
        "EMP-002",
        "Suresh Patel",
        "9876543212",
        "Welder",
        "1998-08-15",
        "ACTIVE",
      );
    syncDb
      .prepare(
        "INSERT INTO employees (id, employee_code, full_name, phone, trade, date_of_birth, employment_status) VALUES (?, ?, ?, ?, ?, ?, ?)",
      )
      .run(
        EMP_3_ID,
        "EMP-003",
        "Mahesh Singh",
        "9876543213",
        "Fitter",
        "1992-12-20",
        "ACTIVE",
      );

    // 5. Seed Sites & Shifts
    syncDb
      .prepare(
        "INSERT INTO sites (id, client_company_id, site_name, address) VALUES (?, ?, ?, ?)",
      )
      .run("site-a", CLIENT_A_ID, "Alpha Plant Pune", "Pune MIDC");
    syncDb
      .prepare(
        "INSERT INTO sites (id, client_company_id, site_name, address) VALUES (?, ?, ?, ?)",
      )
      .run("site-b", CLIENT_B_ID, "Beta Warehouse Mumbai", "Bhiwandi Hub");

    syncDb
      .prepare(
        "INSERT INTO shifts (id, client_company_id, site_id, shift_name, start_time, end_time) VALUES (?, ?, ?, ?, ?, ?)",
      )
      .run("shift-a", CLIENT_A_ID, "site-a", "General Shift", "09:00", "18:00");
    syncDb
      .prepare(
        "INSERT INTO shifts (id, client_company_id, site_id, shift_name, start_time, end_time) VALUES (?, ?, ?, ?, ?, ?)",
      )
      .run("shift-b", CLIENT_B_ID, "site-b", "Night Shift", "21:00", "06:00");

    // 6. Seed Deployments (Day 2 Relational Model)
    // Emp 1 -> Client A
    syncDb
      .prepare(
        "INSERT INTO deployments (id, employee_id, client_company_id, site_id, shift_id, start_date, billing_rate_paise, trade, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
      )
      .run(
        "dep-1",
        EMP_1_ID,
        CLIENT_A_ID,
        "site-a",
        "shift-a",
        "2026-01-01",
        3000000,
        "Electrician",
        "ACTIVE",
      );

    // Emp 2 -> Client B
    syncDb
      .prepare(
        "INSERT INTO deployments (id, employee_id, client_company_id, site_id, shift_id, start_date, billing_rate_paise, trade, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
      )
      .run(
        "dep-2",
        EMP_2_ID,
        CLIENT_B_ID,
        "site-b",
        "shift-b",
        "2026-02-01",
        3200000,
        "Welder",
        "ACTIVE",
      );

    // Emp 3: Historical deployment to Client A (COMPLETED), Active deployment to Client B
    syncDb
      .prepare(
        "INSERT INTO deployments (id, employee_id, client_company_id, site_id, shift_id, start_date, end_date, billing_rate_paise, trade, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      )
      .run(
        "dep-3a",
        EMP_3_ID,
        CLIENT_A_ID,
        "site-a",
        "shift-a",
        "2026-01-01",
        "2026-05-31",
        2800000,
        "Fitter",
        "COMPLETED",
      );
    syncDb
      .prepare(
        "INSERT INTO deployments (id, employee_id, client_company_id, site_id, shift_id, start_date, billing_rate_paise, trade, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
      )
      .run(
        "dep-3b",
        EMP_3_ID,
        CLIENT_B_ID,
        "site-b",
        "shift-b",
        "2026-06-01",
        3500000,
        "Fitter",
        "ACTIVE",
      );

    // 7. Seed Domain Resources (Attendance, Invoices, Compliance, Campus Drives)
    syncDb
      .prepare(
        "INSERT INTO attendance_records (id, employee_id, deployment_id, site_id, attendance_date, status) VALUES (?, ?, ?, ?, ?, ?)",
      )
      .run("att-a", EMP_1_ID, "dep-1", "site-a", "2026-10-01", "PRESENT");
    syncDb
      .prepare(
        "INSERT INTO attendance_records (id, employee_id, deployment_id, site_id, attendance_date, status) VALUES (?, ?, ?, ?, ?, ?)",
      )
      .run("att-b", EMP_2_ID, "dep-2", "site-b", "2026-10-01", "PRESENT");

    syncDb
      .prepare(
        "INSERT INTO invoices (id, client_company_id, invoice_number, period_start_date, period_end_date, subtotal_paise, tax_amount_paise, total_amount_paise) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
      )
      .run(
        "inv-a",
        CLIENT_A_ID,
        "INV-2026-001",
        "2026-09-01",
        "2026-09-30",
        50000000,
        9000000,
        59000000,
      );
    syncDb
      .prepare(
        "INSERT INTO invoices (id, client_company_id, invoice_number, period_start_date, period_end_date, subtotal_paise, tax_amount_paise, total_amount_paise) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
      )
      .run(
        "inv-b",
        CLIENT_B_ID,
        "INV-2026-002",
        "2026-09-01",
        "2026-09-30",
        70000000,
        12600000,
        82600000,
      );

    syncDb
      .prepare(
        "INSERT INTO compliance_records (id, client_company_id, compliance_type, period_month, period_year, status) VALUES (?, ?, ?, ?, ?, ?)",
      )
      .run("comp-rec-a", CLIENT_A_ID, "PF_CHALLAN", 9, 2026, "COMPLIED");
    syncDb
      .prepare(
        "INSERT INTO compliance_records (id, client_company_id, compliance_type, period_month, period_year, status) VALUES (?, ?, ?, ?, ?, ?)",
      )
      .run("comp-rec-b", CLIENT_B_ID, "PF_CHALLAN", 9, 2026, "COMPLIED");

    syncDb
      .prepare(
        "INSERT INTO campus_drives (id, institute_id, title, drive_date) VALUES (?, ?, ?, ?)",
      )
      .run("drive-a", INST_A_ID, "Annual Placement Apex", "2026-11-15");
    syncDb
      .prepare(
        "INSERT INTO campus_drives (id, institute_id, title, drive_date) VALUES (?, ?, ?, ?)",
      )
      .run("drive-b", INST_B_ID, "Skills Campus Meet", "2026-11-20");

    // 8. Seed Users & Sessions
    const defaultPasswordHash = await hashPassword("ValidPassword@2026!");
    const expiresAt = new Date(Date.now() + 24 * 3600 * 1000).toISOString();

    // Helper to create user + session
    async function createUserAndSession(
      userId: string,
      roleId: string,
      email: string,
      opts: {
        clientCompanyId?: string;
        instituteId?: string;
        employeeId?: string;
      },
    ): Promise<string> {
      syncDb
        .prepare(
          "INSERT INTO users (id, role_id, email, password_hash, client_company_id, institute_id, employee_id, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
        )
        .run(
          userId,
          roleId,
          email,
          defaultPasswordHash,
          opts.clientCompanyId || null,
          opts.instituteId || null,
          opts.employeeId || null,
          "ACTIVE",
        );

      const rawToken = generateSessionToken();
      const tokenHash = await hashToken(rawToken);

      syncDb
        .prepare(
          "INSERT INTO user_sessions (id, user_id, token_hash, expires_at) VALUES (?, ?, ?, ?)",
        )
        .run(`sess-${userId}`, userId, tokenHash, expiresAt);

      return rawToken;
    }

    tokenOps = await createUserAndSession(
      USER_OPS_ID,
      ROLE_OPS,
      "ops@vdworkforce.com",
      {},
    );
    tokenClientA = await createUserAndSession(
      USER_CLIENT_A_ID,
      ROLE_CLIENT,
      "admin@client-alpha.com",
      { clientCompanyId: CLIENT_A_ID },
    );
    tokenClientB = await createUserAndSession(
      USER_CLIENT_B_ID,
      ROLE_CLIENT,
      "admin@client-beta.com",
      { clientCompanyId: CLIENT_B_ID },
    );
    tokenInstA = await createUserAndSession(
      USER_INST_A_ID,
      ROLE_INSTITUTE,
      "placement@apex-iti.com",
      { instituteId: INST_A_ID },
    );
    tokenEmp1 = await createUserAndSession(
      USER_EMP_1_ID,
      ROLE_EMPLOYEE,
      "ramesh.worker@vdworkforce.com",
      { employeeId: EMP_1_ID },
    );
  });

  // --- Test Suite 1: Authentication Boundary ---
  it("3. Unauthenticated request without token is rejected with 401 Unauthorized", async () => {
    const req = new Request(
      "http://localhost/api/v1/scopes/access-check?resourceType=EMPLOYEE&resourceId=" +
        EMP_1_ID,
    );
    const res = await worker.fetch(req, testEnv, {});
    expect(res.status).toBe(401);

    const body = (await res.json()) as any;
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("UNAUTHORIZED");
  });

  it("4. Request with invalid or malformed bearer token is rejected with 401 Unauthorized", async () => {
    const req = new Request(
      "http://localhost/api/v1/scopes/access-check?resourceType=EMPLOYEE&resourceId=" +
        EMP_1_ID,
      {
        headers: { Authorization: "Bearer invalid_tampered_token_123" },
      },
    );
    const res = await worker.fetch(req, testEnv, {});
    expect(res.status).toBe(401);
  });

  it("5. GET /api/v1/auth/me returns authenticated identity with granted role permissions", async () => {
    const req = new Request("http://localhost/api/v1/auth/me", {
      headers: { Authorization: `Bearer ${tokenClientA}` },
    });
    const res = await worker.fetch(req, testEnv, {});
    expect(res.status).toBe(200);

    const body = (await res.json()) as any;
    expect(body.success).toBe(true);
    expect(body.data.id).toBe(USER_CLIENT_A_ID);
    expect(body.data.roleName).toBe("CLIENT");
    expect(body.data.clientCompanyId).toBe(CLIENT_A_ID);
    expect(body.data.permissions).toContain(Permissions.OWN_WORKERS_READ);
    expect(body.data.permissions).not.toContain(Permissions.USERS_MANAGE);
  });

  // --- Test Suite 2: RBAC & Permission Enforcement ---
  it("6. OPS user is granted access to protected audit logs (/api/v1/audit/logs)", async () => {
    const req = new Request("http://localhost/api/v1/audit/logs", {
      headers: { Authorization: `Bearer ${tokenOps}` },
    });
    const res = await worker.fetch(req, testEnv, {});
    expect(res.status).toBe(200);

    const body = (await res.json()) as any;
    expect(body.success).toBe(true);
    expect(Array.isArray(body.data)).toBe(true);
  });

  it("7. CLIENT user is strictly denied access to OPS-only audit logs (403 Forbidden)", async () => {
    const req = new Request("http://localhost/api/v1/audit/logs", {
      headers: { Authorization: `Bearer ${tokenClientA}` },
    });
    const res = await worker.fetch(req, testEnv, {});
    expect(res.status).toBe(403);

    const body = (await res.json()) as any;
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("FORBIDDEN");
    expect(body.error.message).toContain(
      "Access denied: Role 'CLIENT' is not authorized",
    );
  });

  it("8. EMPLOYEE user is strictly denied access to OPS-only audit logs (403 Forbidden)", async () => {
    const req = new Request("http://localhost/api/v1/audit/logs", {
      headers: { Authorization: `Bearer ${tokenEmp1}` },
    });
    const res = await worker.fetch(req, testEnv, {});
    expect(res.status).toBe(403);
  });

  // --- Test Suite 3: Client Multi-Tenant Isolation & IDOR Protection ---
  it("9. Client A user can successfully access Employee 1 deployed to Client A", async () => {
    const req = new Request(
      `http://localhost/api/v1/scopes/access-check?resourceType=EMPLOYEE&resourceId=${EMP_1_ID}`,
      { headers: { Authorization: `Bearer ${tokenClientA}` } },
    );
    const res = await worker.fetch(req, testEnv, {});
    expect(res.status).toBe(200);

    const body = (await res.json()) as any;
    expect(body.success).toBe(true);
    expect(body.data.authorized).toBe(true);
  });

  it("10. IDOR Defense: Client A user CANNOT access Employee 2 deployed to Client B (403 Forbidden)", async () => {
    const req = new Request(
      `http://localhost/api/v1/scopes/access-check?resourceType=EMPLOYEE&resourceId=${EMP_2_ID}`,
      { headers: { Authorization: `Bearer ${tokenClientA}` } },
    );
    const res = await worker.fetch(req, testEnv, {});
    expect(res.status).toBe(403);

    const body = (await res.json()) as any;
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("FORBIDDEN");
    expect(body.error.message).toContain(
      "Employee is not deployed to your client company",
    );
  });

  it("11. Client B user can access Employee 2 (Client B) but CANNOT access Employee 1 (Client A)", async () => {
    // Client B -> Emp 2 (Allowed)
    const reqAllowed = new Request(
      `http://localhost/api/v1/scopes/access-check?resourceType=EMPLOYEE&resourceId=${EMP_2_ID}`,
      { headers: { Authorization: `Bearer ${tokenClientB}` } },
    );
    const resAllowed = await worker.fetch(reqAllowed, testEnv, {});
    expect(resAllowed.status).toBe(200);

    // Client B -> Emp 1 (Denied)
    const reqDenied = new Request(
      `http://localhost/api/v1/scopes/access-check?resourceType=EMPLOYEE&resourceId=${EMP_1_ID}`,
      { headers: { Authorization: `Bearer ${tokenClientB}` } },
    );
    const resDenied = await worker.fetch(reqDenied, testEnv, {});
    expect(resDenied.status).toBe(403);
  });

  it("12. IDOR on Deployments: Client A user is denied access to Client B's deployment (dep-2)", async () => {
    const req = new Request(
      `http://localhost/api/v1/scopes/access-check?resourceType=DEPLOYMENT&resourceId=dep-2`,
      { headers: { Authorization: `Bearer ${tokenClientA}` } },
    );
    const res = await worker.fetch(req, testEnv, {});
    expect(res.status).toBe(403);
  });

  it("13. IDOR on Invoices: Client A user is denied access to Client B's invoice (inv-b)", async () => {
    const req = new Request(
      `http://localhost/api/v1/scopes/access-check?resourceType=INVOICE&resourceId=inv-b`,
      { headers: { Authorization: `Bearer ${tokenClientA}` } },
    );
    const res = await worker.fetch(req, testEnv, {});
    expect(res.status).toBe(403);
  });

  it("14. IDOR on Compliance: Client A user is denied access to Client B's compliance record (comp-rec-b)", async () => {
    const req = new Request(
      `http://localhost/api/v1/scopes/access-check?resourceType=COMPLIANCE&resourceId=comp-rec-b`,
      { headers: { Authorization: `Bearer ${tokenClientA}` } },
    );
    const res = await worker.fetch(req, testEnv, {});
    expect(res.status).toBe(403);
  });

  it("15. IDOR on Attendance: Client A user is denied access to Client B's attendance record (att-b)", async () => {
    const req = new Request(
      `http://localhost/api/v1/scopes/access-check?resourceType=ATTENDANCE&resourceId=att-b`,
      { headers: { Authorization: `Bearer ${tokenClientA}` } },
    );
    const res = await worker.fetch(req, testEnv, {});
    expect(res.status).toBe(403);
  });

  // --- Test Suite 4: Tenant Parameter Tampering ---
  it("16. Client A user attempting query parameter tampering (?clientCompanyId=comp-client-b) is rejected with 403", async () => {
    const req = new Request(
      `http://localhost/api/v1/scopes/access-check?resourceType=EMPLOYEE&resourceId=${EMP_1_ID}&clientCompanyId=${CLIENT_B_ID}`,
      { headers: { Authorization: `Bearer ${tokenClientA}` } },
    );
    const res = await worker.fetch(req, testEnv, {});
    expect(res.status).toBe(403);

    const body = (await res.json()) as any;
    expect(body.error.message).toContain("Tenant boundary violation");
  });

  it("17. OPS user can specify any target clientCompanyId parameter without boundary violation", async () => {
    const req = new Request(
      `http://localhost/api/v1/scopes/access-check?resourceType=EMPLOYEE&resourceId=${EMP_1_ID}&clientCompanyId=${CLIENT_A_ID}`,
      { headers: { Authorization: `Bearer ${tokenOps}` } },
    );
    const res = await worker.fetch(req, testEnv, {});
    expect(res.status).toBe(200);
  });

  // --- Test Suite 5: Day 1 Decoupling & Historical Deployments ---
  it("18. Preserves Day 1 Decoupling: Client A can access Employee 3 based on historical deployment, but CANNOT access Employee 3's Client B deployment data", async () => {
    // Client A can access Emp 3 (has historical dep-3a with Client A)
    const reqEmp3 = new Request(
      `http://localhost/api/v1/scopes/access-check?resourceType=EMPLOYEE&resourceId=${EMP_3_ID}`,
      { headers: { Authorization: `Bearer ${tokenClientA}` } },
    );
    const resEmp3 = await worker.fetch(reqEmp3, testEnv, {});
    expect(resEmp3.status).toBe(200);

    // BUT Client A CANNOT access dep-3b (which is Client B's contract)
    const reqDep3b = new Request(
      `http://localhost/api/v1/scopes/access-check?resourceType=DEPLOYMENT&resourceId=dep-3b`,
      { headers: { Authorization: `Bearer ${tokenClientA}` } },
    );
    const resDep3b = await worker.fetch(reqDep3b, testEnv, {});
    expect(resDep3b.status).toBe(403);
  });

  // --- Test Suite 6: Employee Self-Scope ---
  it("19. Employee 1 user can access their own profile (emp-001) but is denied accessing Employee 2 (emp-002)", async () => {
    // Self-access (Allowed)
    const reqSelf = new Request(
      `http://localhost/api/v1/scopes/access-check?resourceType=EMPLOYEE&resourceId=${EMP_1_ID}`,
      { headers: { Authorization: `Bearer ${tokenEmp1}` } },
    );
    const resSelf = await worker.fetch(reqSelf, testEnv, {});
    expect(resSelf.status).toBe(200);

    // Cross-employee access (Denied)
    const reqOther = new Request(
      `http://localhost/api/v1/scopes/access-check?resourceType=EMPLOYEE&resourceId=${EMP_2_ID}`,
      { headers: { Authorization: `Bearer ${tokenEmp1}` } },
    );
    const resOther = await worker.fetch(reqOther, testEnv, {});
    expect(resOther.status).toBe(403);
    const body = (await resOther.json()) as any;
    expect(body.error.message).toContain(
      "Workers may only access their own profile and records",
    );
  });

  // --- Test Suite 7: Institute Isolation ---
  it("20. Institute A user can access drive-a but is denied accessing drive-b of Institute B", async () => {
    // Own drive (Allowed)
    const reqOwn = new Request(
      `http://localhost/api/v1/scopes/access-check?resourceType=CAMPUS_DRIVE&resourceId=drive-a`,
      { headers: { Authorization: `Bearer ${tokenInstA}` } },
    );
    const resOwn = await worker.fetch(reqOwn, testEnv, {});
    expect(resOwn.status).toBe(200);

    // Other institute drive (Denied)
    const reqOther = new Request(
      `http://localhost/api/v1/scopes/access-check?resourceType=CAMPUS_DRIVE&resourceId=drive-b`,
      { headers: { Authorization: `Bearer ${tokenInstA}` } },
    );
    const resOther = await worker.fetch(reqOther, testEnv, {});
    expect(resOther.status).toBe(403);
  });

  // --- Test Suite 8: Fail-Closed Guarantees ---
  it("21. Fails closed when user role is unknown or user lacks required scope binding", async () => {
    // Seed user with CLIENT role but NULL client_company_id
    syncDb
      .prepare(
        "INSERT INTO users (id, role_id, email, status) VALUES (?, ?, ?, ?)",
      )
      .run("u-unbound-client", ROLE_CLIENT, "unbound@client.com", "ACTIVE");
    const rawToken = generateSessionToken();
    const tokenHash = await hashToken(rawToken);
    syncDb
      .prepare(
        "INSERT INTO user_sessions (id, user_id, token_hash, expires_at) VALUES (?, ?, ?, ?)",
      )
      .run(
        "sess-unbound",
        "u-unbound-client",
        tokenHash,
        new Date(Date.now() + 3600000).toISOString(),
      );

    const req = new Request(
      `http://localhost/api/v1/scopes/access-check?resourceType=EMPLOYEE&resourceId=${EMP_1_ID}`,
      { headers: { Authorization: `Bearer ${rawToken}` } },
    );
    const res = await worker.fetch(req, testEnv, {});
    expect(res.status).toBe(403);
    const body = (await res.json()) as any;
    expect(body.error.message).toContain(
      "User is not associated with any client company",
    );
  });

  // --- Test Suite 9: Audit Trail Generation & Sanitization ---
  it("22. Verifies audit log is created on access verification with actor, action, and request ID", async () => {
    const testRequestId = "test-req-correlation-1234";
    const req = new Request(
      `http://localhost/api/v1/scopes/access-check?resourceType=EMPLOYEE&resourceId=${EMP_1_ID}`,
      {
        headers: {
          Authorization: `Bearer ${tokenClientA}`,
          "X-Request-Id": testRequestId,
        },
      },
    );
    const res = await worker.fetch(req, testEnv, {});
    expect(res.status).toBe(200);

    // Query audit_logs for the correlated request ID
    const auditRecord = syncDb
      .prepare("SELECT * FROM audit_logs WHERE request_id = ?")
      .get(testRequestId) as any;

    expect(auditRecord).toBeTruthy();
    expect(auditRecord.actor_user_id).toBe(USER_CLIENT_A_ID);
    expect(auditRecord.actor_role).toBe("CLIENT");
    expect(auditRecord.client_company_id).toBe(CLIENT_A_ID);
    expect(auditRecord.entity_type).toBe("EMPLOYEE");
    expect(auditRecord.entity_id).toBe(EMP_1_ID);
    expect(auditRecord.action).toBe("READ");
    expect(auditRecord.status).toBe("SUCCESS");
  });

  it("23. Verifies AuditService sanitization: redacts passwords/tokens and masks statutory PII", () => {
    const rawData = {
      username: "admin_user",
      password: "SuperSecretPassword123!",
      passwordHash: "pbkdf2_sha512$100000$abcd$ef01",
      token: "secret_session_token_xyz",
      aadhaarNumber: "987654321098",
      panNumber: "ABCDE1234F",
      bankAccountNumber: "12345678901234",
      metadata: {
        rawToken: "another_token",
        pan: "ZXCVB9876Q",
      },
    };

    const sanitized = sanitizeForAudit(rawData) as any;

    // Redacted credentials
    expect(sanitized.password).toBe("[REDACTED]");
    expect(sanitized.passwordHash).toBe("[REDACTED]");
    expect(sanitized.token).toBe("[REDACTED]");
    expect(sanitized.metadata.rawToken).toBe("[REDACTED]");

    // Masked PII
    expect(sanitized.aadhaarNumber).toBe("XXXX-XXXX-1098");
    expect(sanitized.panNumber).toBe("XXXXX1234F");
    expect(sanitized.bankAccountNumber).toBe("XXXXXXXXXX1234");
    expect(sanitized.metadata.pan).toBe("XXXXX9876Q");
  });
});
