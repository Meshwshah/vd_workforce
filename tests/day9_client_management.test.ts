import { describe, it, expect, beforeEach } from "vitest";
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import { D1Database } from "@vd/database";
import {
  SystemRole,
  ClientCompanyCreateSchema,
  ClientCompanyUpdateSchema,
  ClientListQuerySchema,
} from "@vd/shared";
import worker, {
  hashPassword,
  generateSessionToken,
  hashToken,
  Env,
} from "../apps/api/src/index";
import {
  renderClientManagementView,
  renderAddClientModal,
  renderEditClientFormContent,
  renderClientDetailsViewContent,
} from "../apps/web/src/components/clients";
import { formatPaiseToRupees } from "../apps/web/src/components/sensitive";
import { WebAppContext } from "../apps/web/src/types";

/**
 * Creates an in-memory SQLite database initialized with all migrations up to Day 9 (0006).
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

describe("Day 9: Client Management & Billing Configuration", () => {
  let syncDb: DatabaseSync;
  let d1: D1Database;
  let testEnv: Env;

  const ROLE_OPS = "role-ops";
  const ROLE_CLIENT = "role-client";
  const ROLE_INSTITUTE = "role-institute";
  const ROLE_EMPLOYEE = "role-employee";

  const CLIENT_A_ID = "client-alpha-001";
  const CLIENT_B_ID = "client-beta-002";

  let tokenOps: string;
  let tokenClientA: string;
  let tokenClientB: string;
  let tokenInstitute: string;
  let tokenEmployee: string;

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

    // 1. Roles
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

    // 2. Initial Client Companies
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

    // 3. Institutes & Employees for non-OPS roles
    syncDb
      .prepare("INSERT INTO institutes (id, institute_name, status) VALUES (?, ?, ?)")
      .run("inst-001", "Govt ITI College", "ACTIVE");

    syncDb
      .prepare(
        "INSERT INTO employees (id, employee_code, full_name, phone, trade, date_of_birth, employment_status) VALUES (?, ?, ?, ?, ?, ?, ?)",
      )
      .run("emp-001", "EMP-001", "Worker Ram", "9876543230", "Fitter", "1998-01-01", "ACTIVE");

    // 4. Users and Sessions
    const defaultPasswordHash = await hashPassword("SecurePass@2026!");
    const expiresAt = new Date(Date.now() + 24 * 3600 * 1000).toISOString();

    async function createUser(
      userId: string,
      roleId: string,
      email: string,
      opts: { clientCompanyId?: string; instituteId?: string; employeeId?: string },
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

    tokenOps = await createUser("u-ops", ROLE_OPS, "ops@vdworkforce.com", {});
    tokenClientA = await createUser("u-client-a", ROLE_CLIENT, "alpha@client.com", {
      clientCompanyId: CLIENT_A_ID,
    });
    tokenClientB = await createUser("u-client-b", ROLE_CLIENT, "beta@client.com", {
      clientCompanyId: CLIENT_B_ID,
    });
    tokenInstitute = await createUser("u-inst", ROLE_INSTITUTE, "inst@college.edu", {
      instituteId: "inst-001",
    });
    tokenEmployee = await createUser("u-emp", ROLE_EMPLOYEE, "emp@worker.com", {
      employeeId: "emp-001",
    });
  });

  // ============================================================================
  // 1. DATABASE SCHEMA & INTEGER PAISE STORAGE
  // ============================================================================
  describe("1. Database Schema & Integer Paise Storage", () => {
    it("1.1 Table client_companies has all Day 9 contract and billing rate columns", () => {
      const tableInfo = syncDb.prepare("PRAGMA table_info(client_companies)").all() as any[];
      const colNames = tableInfo.map((c) => c.name);

      expect(colNames).toContain("contract_start_date");
      expect(colNames).toContain("contract_end_date");
      expect(colNames).toContain("contract_reference");
      expect(colNames).toContain("contract_status");
      expect(colNames).toContain("contract_terms");
      expect(colNames).toContain("billing_rate_paise");
      expect(colNames).toContain("billing_unit");
      expect(colNames).toContain("payment_terms_days");
    });

    it("1.2 Stores billing rates strictly as integer paise with no floating point errors", () => {
      const row = syncDb
        .prepare("SELECT billing_rate_paise FROM client_companies WHERE id = ?")
        .get(CLIENT_A_ID) as any;

      expect(row.billing_rate_paise).toBe(2500000); // ₹25,000.00
      expect(Number.isInteger(row.billing_rate_paise)).toBe(true);
    });

    it("1.3 Formats integer paise to Indian Rupee representation correctly", () => {
      expect(formatPaiseToRupees(2500000)).toBe("₹25,000.00");
      expect(formatPaiseToRupees(0)).toBe("₹0.00");
      expect(formatPaiseToRupees(150)).toBe("₹1.50");
      expect(formatPaiseToRupees(123456789)).toBe("₹12,34,567.89");
    });
  });

  // ============================================================================
  // 2. SHARED VALIDATION SCHEMAS
  // ============================================================================
  describe("2. Shared Validation Schemas", () => {
    it("2.1 Validates valid client creation payload", () => {
      const validPayload = {
        companyName: "Gamma Precision Gears Ltd",
        tradeName: "Gamma Gears",
        billingAddress: "Plot 88, Peenya Industrial Area, Bengaluru",
        gstin: "29AAACG9999G1Z1",
        pan: "AAACG9999G",
        primaryContactName: "Ramesh Sharma",
        primaryContactPhone: "9876543240",
        primaryContactEmail: "contact@gammagears.com",
        contractStartDate: "2026-01-01",
        contractEndDate: "2026-12-31",
        contractReference: "GPG-2026-01",
        contractStatus: "ACTIVE" as const,
        contractTerms: "Standard precision manufacturing terms",
        billingRatePaise: 3000000,
        billingUnit: "MONTHLY" as const,
        paymentTermsDays: 30,
        status: "ACTIVE" as const,
      };

      const result = ClientCompanyCreateSchema.safeParse(validPayload);
      expect(result.success).toBe(true);
    });

    it("2.2 Rejects client creation when contractEndDate is earlier than contractStartDate", () => {
      const invalidDates = {
        companyName: "Invalid Dates Corp",
        contractStartDate: "2026-06-01",
        contractEndDate: "2026-01-01", // earlier than start date
        billingRatePaise: 2000000,
      };

      const result = ClientCompanyCreateSchema.safeParse(invalidDates);
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.issues[0].message).toContain("Contract end date cannot precede contract start date");
      }
    });

    it("2.3 Rejects negative billing rate paise", () => {
      const negativeRate = {
        companyName: "Negative Corp",
        billingRatePaise: -500,
      };

      const result = ClientCompanyCreateSchema.safeParse(negativeRate);
      expect(result.success).toBe(false);
    });

    it("2.4 Rejects non-integer/fractional billing rate paise", () => {
      const floatRate = {
        companyName: "Float Rate Corp",
        billingRatePaise: 25000.5,
      };

      const result = ClientCompanyCreateSchema.safeParse(floatRate);
      expect(result.success).toBe(false);
    });

    it("2.5 Rejects invalid Indian mobile phone format", () => {
      const badPhone = {
        companyName: "Bad Phone Corp",
        primaryContactPhone: "1234567890", // does not start with 6-9
      };

      const result = ClientCompanyCreateSchema.safeParse(badPhone);
      expect(result.success).toBe(false);
    });

    it("2.6 Rejects invalid PAN and GSTIN formats", () => {
      const badPan = {
        companyName: "Bad PAN Corp",
        pan: "INVALIDPAN1",
      };
      expect(ClientCompanyCreateSchema.safeParse(badPan).success).toBe(false);

      const badGst = {
        companyName: "Bad GST Corp",
        gstin: "12345",
      };
      expect(ClientCompanyCreateSchema.safeParse(badGst).success).toBe(false);
    });

    it("2.7 Validates query parameters schema with pagination and status filters", () => {
      const validQuery = {
        page: "2",
        limit: "15",
        search: "Alpha",
        status: "ACTIVE",
        contractStatus: "ACTIVE",
      };

      const parsed = ClientListQuerySchema.safeParse(validQuery);
      expect(parsed.success).toBe(true);
      if (parsed.success) {
        expect(parsed.data.page).toBe(2);
        expect(parsed.data.limit).toBe(15);
        expect(parsed.data.search).toBe("Alpha");
      }
    });
  });

  // ============================================================================
  // 3. BACKEND API: OPS CLIENT MANAGEMENT
  // ============================================================================
  describe("3. Backend API: OPS Client Management", () => {
    it("3.1 OPS can list clients with pagination and total count", async () => {
      const req = new Request("http://localhost/api/v1/clients?page=1&limit=10", {
        headers: { Authorization: `Bearer ${tokenOps}` },
      });

      const res = await worker.fetch(req, testEnv);
      expect(res.status).toBe(200);

      const body = await res.json();
      expect(body.success).toBe(true);
      expect(body.data.clients).toHaveLength(2);
      expect(body.data.total).toBe(2);
      expect(body.data.page).toBe(1);
    });

    it("3.2 OPS can search clients by company name, trade name, GSTIN, or contact", async () => {
      const req = new Request("http://localhost/api/v1/clients?search=Alpha", {
        headers: { Authorization: `Bearer ${tokenOps}` },
      });

      const res = await worker.fetch(req, testEnv);
      expect(res.status).toBe(200);

      const body = await res.json();
      expect(body.data.clients).toHaveLength(1);
      expect(body.data.clients[0].companyName).toBe("Alpha Heavy Industries Ltd");
    });

    it("3.3 OPS can filter clients by account status and contract status", async () => {
      const req = new Request("http://localhost/api/v1/clients?contractStatus=ACTIVE", {
        headers: { Authorization: `Bearer ${tokenOps}` },
      });

      const res = await worker.fetch(req, testEnv);
      expect(res.status).toBe(200);

      const body = await res.json();
      expect(body.data.clients).toHaveLength(2);
    });

    it("3.4 OPS can create a new client company with contract terms and integer billing rate", async () => {
      const createPayload = {
        companyName: "Delta Precision Engineering Ltd",
        tradeName: "Delta Precision",
        billingAddress: "Plot 55, Sanand GIDC, Ahmedabad",
        gstin: "24AAACD1111D1Z4",
        pan: "AAACD1111D",
        primaryContactName: "Manish Shah",
        primaryContactPhone: "9876543255",
        primaryContactEmail: "manish@deltaprecision.com",
        contractStartDate: "2026-03-01",
        contractEndDate: "2027-02-28",
        contractReference: "DELTA-SLA-2026",
        contractStatus: "ACTIVE",
        contractTerms: "Precision CNC operators on 3 shifts",
        billingRatePaise: 3500000,
        billingUnit: "MONTHLY",
        paymentTermsDays: 30,
        status: "ACTIVE",
      };

      const req = new Request("http://localhost/api/v1/clients", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${tokenOps}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(createPayload),
      });

      const res = await worker.fetch(req, testEnv);
      expect(res.status).toBe(201);

      const body = await res.json();
      expect(body.success).toBe(true);
      expect(body.data.companyName).toBe("Delta Precision Engineering Ltd");
      expect(body.data.billingRatePaise).toBe(3500000);
      expect(body.data.contractReference).toBe("DELTA-SLA-2026");

      // Verify stored in DB
      const dbRow = syncDb
        .prepare("SELECT * FROM client_companies WHERE id = ?")
        .get(body.data.id) as any;
      expect(dbRow).toBeDefined();
      expect(dbRow.billing_rate_paise).toBe(3500000);
    });

    it("3.5 OPS can retrieve a specific client by ID", async () => {
      const req = new Request(`http://localhost/api/v1/clients/${CLIENT_A_ID}`, {
        headers: { Authorization: `Bearer ${tokenOps}` },
      });

      const res = await worker.fetch(req, testEnv);
      expect(res.status).toBe(200);

      const body = await res.json();
      expect(body.success).toBe(true);
      expect(body.data.id).toBe(CLIENT_A_ID);
      expect(body.data.companyName).toBe("Alpha Heavy Industries Ltd");
      expect(body.data.billingRatePaise).toBe(2500000);
    });

    it("3.6 Returns 404 Not Found for non-existent client ID", async () => {
      const req = new Request("http://localhost/api/v1/clients/non-existent-client-id", {
        headers: { Authorization: `Bearer ${tokenOps}` },
      });

      const res = await worker.fetch(req, testEnv);
      expect(res.status).toBe(404);
      const body = await res.json();
      expect(body.error.code).toBe("NOT_FOUND");
    });

    it("3.7 OPS can update an existing client's details, contract terms, and billing rate", async () => {
      const updatePayload = {
        tradeName: "Alpha Heavy & Defense",
        billingRatePaise: 2900000, // increased rate
        paymentTermsDays: 60,
        contractTerms: "Updated with 60-day replacement SLA guarantee",
      };

      const req = new Request(`http://localhost/api/v1/clients/${CLIENT_A_ID}`, {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${tokenOps}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(updatePayload),
      });

      const res = await worker.fetch(req, testEnv);
      expect(res.status).toBe(200);

      const body = await res.json();
      expect(body.success).toBe(true);
      expect(body.data.tradeName).toBe("Alpha Heavy & Defense");
      expect(body.data.billingRatePaise).toBe(2900000);
      expect(body.data.paymentTermsDays).toBe(60);
      expect(body.data.contractTerms).toContain("60-day replacement SLA");
    });
  });

  // ============================================================================
  // 4. DUPLICATE DETECTION & CONFLICT HANDLING
  // ============================================================================
  describe("4. Duplicate Detection & Conflict Handling", () => {
    it("4.1 Rejects creation with duplicate PAN number (HTTP 409 Conflict)", async () => {
      const duplicatePanPayload = {
        companyName: "Duplicate PAN Industries",
        pan: "AAACA1234A", // Matches Alpha Heavy
        billingRatePaise: 2000000,
      };

      const req = new Request("http://localhost/api/v1/clients", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${tokenOps}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(duplicatePanPayload),
      });

      const res = await worker.fetch(req, testEnv);
      expect(res.status).toBe(409);
      const body = await res.json();
      expect(body.error.code).toBe("CONFLICT");
      expect(body.error.message).toContain("already exists in the system");
    });

    it("4.2 Rejects creation with duplicate GSTIN (HTTP 409 Conflict)", async () => {
      const duplicateGstPayload = {
        companyName: "Duplicate GST Corp",
        gstin: "27AAACA1234A1Z5", // Matches Alpha Heavy
        billingRatePaise: 2000000,
      };

      const req = new Request("http://localhost/api/v1/clients", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${tokenOps}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(duplicateGstPayload),
      });

      const res = await worker.fetch(req, testEnv);
      expect(res.status).toBe(409);
      const body = await res.json();
      expect(body.error.code).toBe("CONFLICT");
      expect(body.error.message).toContain("already exists in the system");
    });

    it("4.3 Rejects creation when exact normalized company name and contact phone match", async () => {
      const duplicateContactPayload = {
        companyName: "alpha heavy industries ltd", // lowercase normalized
        primaryContactPhone: "9876543210", // Matches Alpha Heavy
        billingRatePaise: 2000000,
      };

      const req = new Request("http://localhost/api/v1/clients", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${tokenOps}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(duplicateContactPayload),
      });

      const res = await worker.fetch(req, testEnv);
      expect(res.status).toBe(409);
      const body = await res.json();
      expect(body.error.message).toContain("identical contact coordinates already exists");
    });
  });

  // ============================================================================
  // 5. RBAC & MULTI-TENANT ISOLATION BOUNDARIES
  // ============================================================================
  describe("5. RBAC & Multi-Tenant Isolation Boundaries", () => {
    it("5.1 CLIENT role cannot enumerate all clients (HTTP 403 Forbidden)", async () => {
      const req = new Request("http://localhost/api/v1/clients", {
        headers: { Authorization: `Bearer ${tokenClientA}` },
      });

      const res = await worker.fetch(req, testEnv);
      expect(res.status).toBe(403);
      const body = await res.json();
      expect(body.error.code).toBe("FORBIDDEN");
    });

    it("5.2 CLIENT role cannot create a client company (HTTP 403 Forbidden)", async () => {
      const req = new Request("http://localhost/api/v1/clients", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${tokenClientA}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ companyName: "Unauthorized Client" }),
      });

      const res = await worker.fetch(req, testEnv);
      expect(res.status).toBe(403);
    });

    it("5.3 CLIENT role can retrieve their OWN client company record", async () => {
      const req = new Request(`http://localhost/api/v1/clients/${CLIENT_A_ID}`, {
        headers: { Authorization: `Bearer ${tokenClientA}` },
      });

      const res = await worker.fetch(req, testEnv);
      expect(res.status).toBe(200);

      const body = await res.json();
      expect(body.data.id).toBe(CLIENT_A_ID);
    });

    it("5.4 CLIENT role CANNOT retrieve another client company record (IDOR Defense: HTTP 403)", async () => {
      // Client A attempts to access Client B's record
      const req = new Request(`http://localhost/api/v1/clients/${CLIENT_B_ID}`, {
        headers: { Authorization: `Bearer ${tokenClientA}` },
      });

      const res = await worker.fetch(req, testEnv);
      expect(res.status).toBe(403);
      const body = await res.json();
      expect(body.error.code).toBe("FORBIDDEN");
      expect(body.error.message).toContain("Cannot access another client company");
    });

    it("5.5 CLIENT role cannot update any client company (HTTP 403 Forbidden)", async () => {
      const req = new Request(`http://localhost/api/v1/clients/${CLIENT_A_ID}`, {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${tokenClientA}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ tradeName: "Tampered Trade Name" }),
      });

      const res = await worker.fetch(req, testEnv);
      expect(res.status).toBe(403);
    });

    it("5.6 INSTITUTE role is denied access to all client endpoints (HTTP 403)", async () => {
      const listReq = new Request("http://localhost/api/v1/clients", {
        headers: { Authorization: `Bearer ${tokenInstitute}` },
      });
      expect((await worker.fetch(listReq, testEnv)).status).toBe(403);

      const getReq = new Request(`http://localhost/api/v1/clients/${CLIENT_A_ID}`, {
        headers: { Authorization: `Bearer ${tokenInstitute}` },
      });
      expect((await worker.fetch(getReq, testEnv)).status).toBe(403);
    });

    it("5.7 EMPLOYEE role is denied access to all client endpoints (HTTP 403)", async () => {
      const listReq = new Request("http://localhost/api/v1/clients", {
        headers: { Authorization: `Bearer ${tokenEmployee}` },
      });
      expect((await worker.fetch(listReq, testEnv)).status).toBe(403);

      const getReq = new Request(`http://localhost/api/v1/clients/${CLIENT_A_ID}`, {
        headers: { Authorization: `Bearer ${tokenEmployee}` },
      });
      expect((await worker.fetch(getReq, testEnv)).status).toBe(403);
    });

    it("5.8 Unauthenticated request is rejected (HTTP 401 Unauthorized)", async () => {
      const req = new Request("http://localhost/api/v1/clients");
      const res = await worker.fetch(req, testEnv);
      expect(res.status).toBe(401);
    });
  });

  // ============================================================================
  // 6. IMMUTABLE AUDIT TRAILS
  // ============================================================================
  describe("6. Immutable Audit Trails", () => {
    it("6.1 Creating a client logs CLIENT_CREATED event with full metadata", async () => {
      const payload = {
        companyName: "Audit Test Industries",
        billingRatePaise: 1500000,
        contractReference: "AUDIT-2026-01",
      };

      const req = new Request("http://localhost/api/v1/clients", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${tokenOps}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      });

      const res = await worker.fetch(req, testEnv);
      expect(res.status).toBe(201);
      const createdId = (await res.json()).data.id;

      // Verify audit log
      const auditLog = syncDb
        .prepare(
          "SELECT * FROM audit_logs WHERE entity_type = 'CLIENT' AND action = 'CLIENT_CREATED' AND entity_id = ?",
        )
        .get(createdId) as any;

      expect(auditLog).toBeDefined();
      expect(auditLog.actor_user_id).toBe("u-ops");
      expect(auditLog.action).toBe("CLIENT_CREATED");
    });

    it("6.2 Updating billing rate logs specialized CLIENT_BILLING_RATE_UPDATED event", async () => {
      const req = new Request(`http://localhost/api/v1/clients/${CLIENT_A_ID}`, {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${tokenOps}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ billingRatePaise: 3100000 }),
      });

      const res = await worker.fetch(req, testEnv);
      expect(res.status).toBe(200);

      const rateAudit = syncDb
        .prepare(
          "SELECT * FROM audit_logs WHERE entity_type = 'CLIENT' AND action = 'CLIENT_BILLING_RATE_UPDATED' AND entity_id = ?",
        )
        .get(CLIENT_A_ID) as any;

      expect(rateAudit).toBeDefined();
      expect(rateAudit.action).toBe("CLIENT_BILLING_RATE_UPDATED");
      const before = JSON.parse(rateAudit.before_state_json);
      const after = JSON.parse(rateAudit.after_state_json);
      expect(before.oldRatePaise).toBe(2500000);
      expect(after.newRatePaise).toBe(3100000);
    });

    it("6.3 Updating contract terms logs specialized CLIENT_CONTRACT_UPDATED event", async () => {
      const req = new Request(`http://localhost/api/v1/clients/${CLIENT_A_ID}`, {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${tokenOps}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          contractStartDate: "2026-02-01",
          contractEndDate: "2027-01-31",
          contractReference: "RENEWED-CNT-ALPHA-2027",
        }),
      });

      const res = await worker.fetch(req, testEnv);
      expect(res.status).toBe(200);

      const contractAudit = syncDb
        .prepare(
          "SELECT * FROM audit_logs WHERE entity_type = 'CLIENT' AND action = 'CLIENT_CONTRACT_UPDATED' AND entity_id = ?",
        )
        .get(CLIENT_A_ID) as any;

      expect(contractAudit).toBeDefined();
      expect(contractAudit.action).toBe("CLIENT_CONTRACT_UPDATED");
      const details = JSON.parse(contractAudit.after_state_json);
      expect(details.newReference).toBe("RENEWED-CNT-ALPHA-2027");
    });

    it("6.4 Updating client status logs specialized CLIENT_STATUS_CHANGED event", async () => {
      const req = new Request(`http://localhost/api/v1/clients/${CLIENT_A_ID}`, {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${tokenOps}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ status: "SUSPENDED" }),
      });

      const res = await worker.fetch(req, testEnv);
      expect(res.status).toBe(200);

      const statusAudit = syncDb
        .prepare(
          "SELECT * FROM audit_logs WHERE entity_type = 'CLIENT' AND action = 'CLIENT_STATUS_CHANGED' AND entity_id = ?",
        )
        .get(CLIENT_A_ID) as any;

      expect(statusAudit).toBeDefined();
      const before = JSON.parse(statusAudit.before_state_json);
      const after = JSON.parse(statusAudit.after_state_json);
      expect(before.oldStatus).toBe("ACTIVE");
      expect(after.newStatus).toBe("SUSPENDED");
    });

    it("6.5 Audit logs never leak authorization headers or user passwords", async () => {
      const allAuditLogs = syncDb.prepare("SELECT after_state_json, before_state_json FROM audit_logs").all() as any[];
      for (const log of allAuditLogs) {
        const after = log.after_state_json || "";
        const before = log.before_state_json || "";
        expect(after).not.toContain("password");
        expect(after).not.toContain("token");
        expect(after).not.toContain("Authorization");
        expect(before).not.toContain("password");
        expect(before).not.toContain("token");
        expect(before).not.toContain("Authorization");
      }
    });
  });

  // ============================================================================
  // 7. FRONTEND & UI ZERO FAKE DATA PRESENTATION
  // ============================================================================
  describe("7. Frontend UI Presentation & Zero Fake Data Guarantee", () => {
    const mockContext: WebAppContext = {
      user: {
        id: "u-ops",
        roleId: "role-ops",
        roleName: SystemRole.OPS,
        clientCompanyId: null,
        instituteId: null,
        employeeId: null,
        email: "ops@vdworkforce.com",
        phone: "9876543210",
        status: "ACTIVE",
        lastLoginAt: new Date().toISOString(),
        createdAt: "2026-01-01T00:00:00Z",
      },
      role: SystemRole.OPS,
      token: "mock-token",
      isAuthenticated: true,
      isLoading: false,
      error: null,
      activePath: "/ops/clients",
    };

    const mockClients = [
      {
        id: "client-01",
        companyName: "Tata Precision Ltd",
        tradeName: "Tata Precision",
        billingAddress: "Sanand GIDC, Ahmedabad",
        gstin: "24AAACT1234A1Z5",
        pan: "AAACT1234A",
        primaryContactName: "Rajesh Malhotra",
        primaryContactPhone: "9876543211",
        primaryContactEmail: "hr@tataprecision.com",
        contractStartDate: "2026-01-01",
        contractEndDate: "2026-12-31",
        contractReference: "TATA-2026-01",
        contractStatus: "ACTIVE" as const,
        contractTerms: "CNC operators",
        billingRatePaise: 2850000,
        billingUnit: "MONTHLY" as const,
        paymentTermsDays: 30,
        status: "ACTIVE",
        createdAt: "2026-01-01T00:00:00Z",
        updatedAt: "2026-10-01T00:00:00Z",
      },
    ];

    it("7.1 renderClientManagementView renders header, KPIs, search, and data table", () => {
      const html = renderClientManagementView(mockContext, {
        clients: mockClients,
        total: 1,
        page: 1,
        limit: 10,
      });

      expect(html).toContain("Client Management");
      expect(html).toContain("+ Add Client");
      expect(html).toContain("Total Client Companies");
      expect(html).toContain("Active Contracts");
      expect(html).toContain("Tata Precision Ltd");
      expect(html).toContain("₹28,500.00");
      expect(html).toContain("MONTHLY");
      expect(html).toContain("TATA-2026-01");
    });

    it("7.2 renderClientManagementView renders empty state when no clients exist", () => {
      const html = renderClientManagementView(mockContext, {
        clients: [],
        total: 0,
        page: 1,
        limit: 10,
        search: "NonExistentCompany",
      });

      expect(html).toContain("No Client Companies Found");
      expect(html).toContain("NonExistentCompany");
    });

    it("7.3 renderAddClientModal renders all inputs including rupee billing conversion hint", () => {
      const html = renderAddClientModal();

      expect(html).toContain("Add New Client Enterprise");
      expect(html).toContain("Company Legal Name");
      expect(html).toContain("GSTIN");
      expect(html).toContain("Corporate PAN");
      expect(html).toContain("Contract Identifier / Code");
      expect(html).toContain("Standard Billing Rate (in ₹ Rupees)");
      expect(html).toContain("Saved internally as integer paise");
    });

    it("7.4 renderEditClientFormContent renders warning alert and populated client data", () => {
      const html = renderEditClientFormContent(mockClients[0]);

      expect(html).toContain("Downstream Workforce & Billing Impact");
      expect(html).toContain("Modifying contract dates or billing rate cards");
      expect(html).toContain("Tata Precision Ltd");
      expect(html).toContain("value=\"28500\""); // ₹28,500 from 2850000 paise
      expect(html).toContain("Save Changes");
    });

    it("7.5 renderClientDetailsViewContent exhibits Zero Fake Data Guarantee for downstream modules", () => {
      const html = renderClientDetailsViewContent(mockClients[0]);

      expect(html).toContain("Tata Precision Ltd");
      expect(html).toContain("Corporate & Tax Identifiers");
      expect(html).toContain("24AAACT1234A1Z5");
      expect(html).toContain("AAACT1234A");
      expect(html).toContain("Downstream Operational Modules");
      expect(html).toContain("No active sites registered yet (Phase 4 / Day 15)");
      expect(html).toContain("No active deployments yet (Phase 4 / Day 15)");
      expect(html).toContain("No billing invoices generated yet (Phase 5 / Day 35)");
    });
  });
});
