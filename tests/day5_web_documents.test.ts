import { describe, it, expect, beforeEach } from "vitest";
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import { D1Database } from "@vd/database";
import {
  SystemRole,
  validateUploadFile,
  generateSafeR2Key,
  FILE_SIGNATURES,
  MAX_DOCUMENT_FILE_SIZE_BYTES,
  ALLOWED_DOCUMENT_EXTENSIONS,
} from "@vd/shared";
import {
  checkRouteAccess,
  resolveRoleHomePath,
  getAuthoritativeClientTenantId,
  getNavigationForRole,
  OPS_NAVIGATION,
  CLIENT_NAVIGATION,
  INSTITUTE_NAVIGATION,
  renderAppShell,
  renderLoadingState,
  renderUnauthorizedState,
  renderForbiddenState,
  renderNotFoundState,
  renderErrorState,
  renderEmployeeMobileNotice,
  WebAppContext,
} from "../apps/web/src/index";
import worker, {
  hashPassword,
  generateSessionToken,
  hashToken,
  Env,
  R2Bucket,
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

/**
 * In-memory Mock R2 Bucket for unit testing
 */
function createMockR2Bucket(): R2Bucket & {
  store: Map<string, { data: Uint8Array; httpMetadata?: any; customMetadata?: any }>;
} {
  const store = new Map<
    string,
    { data: Uint8Array; httpMetadata?: any; customMetadata?: any }
  >();

  return {
    store,
    async put(key, value, options) {
      let data: Uint8Array;
      if (value instanceof Uint8Array) {
        data = value;
      } else if (value instanceof ArrayBuffer) {
        data = new Uint8Array(value);
      } else if (typeof value === "string") {
        data = new TextEncoder().encode(value);
      } else {
        throw new Error("Unsupported value type for test R2 bucket");
      }

      store.set(key, {
        data,
        httpMetadata: options?.httpMetadata,
        customMetadata: options?.customMetadata,
      });

      return {
        key,
        version: "v1",
        size: data.byteLength,
        etag: "etag-" + key,
        httpEtag: "http-etag-" + key,
        uploaded: new Date(),
        httpMetadata: options?.httpMetadata,
        customMetadata: options?.customMetadata,
      };
    },
    async get(key) {
      const entry = store.get(key);
      if (!entry) return null;

      const stream = new ReadableStream({
        start(controller) {
          controller.enqueue(entry.data);
          controller.close();
        },
      });

      return {
        key,
        version: "v1",
        size: entry.data.byteLength,
        etag: "etag-" + key,
        httpEtag: "http-etag-" + key,
        uploaded: new Date(),
        httpMetadata: entry.httpMetadata,
        customMetadata: entry.customMetadata,
        body: stream,
        async arrayBuffer() {
          return entry.data.buffer as ArrayBuffer;
        },
        async text() {
          return new TextDecoder().decode(entry.data);
        },
        async json<T>() {
          return JSON.parse(new TextDecoder().decode(entry.data)) as T;
        },
        async blob() {
          return new Blob([entry.data]);
        },
      };
    },
    async delete(keys) {
      const arr = Array.isArray(keys) ? keys : [keys];
      for (const k of arr) store.delete(k);
    },
    async head(key) {
      const entry = store.get(key);
      if (!entry) return null;
      return {
        key,
        version: "v1",
        size: entry.data.byteLength,
        etag: "etag-" + key,
        httpEtag: "http-etag-" + key,
        uploaded: new Date(),
        httpMetadata: entry.httpMetadata,
        customMetadata: entry.customMetadata,
      };
    },
  };
}

describe("Day 5: Web Application Shell, Role Routing & Private Document Storage", () => {
  let syncDb: DatabaseSync;
  let d1: D1Database;
  let mockR2: ReturnType<typeof createMockR2Bucket>;
  let testEnv: Env;

  const ROLE_OPS = "role-ops";
  const ROLE_CLIENT = "role-client";
  const ROLE_INSTITUTE = "role-institute";
  const ROLE_EMPLOYEE = "role-employee";

  const CLIENT_A_ID = "00000000-0000-0000-0000-000000000001";
  const CLIENT_B_ID = "00000000-0000-0000-0000-000000000002";
  const INST_A_ID = "00000000-0000-0000-0000-000000000010";

  const USER_OPS_ID = "user-ops-01";
  const USER_CLIENT_A_ID = "user-client-a-01";
  const USER_CLIENT_B_ID = "user-client-b-01";
  const USER_INST_A_ID = "user-inst-a-01";
  const USER_EMP_1_ID = "user-emp-01";

  let tokenOps: string;
  let tokenClientA: string;
  let tokenClientB: string;
  let tokenInstA: string;
  let tokenEmp1: string;

  beforeEach(async () => {
    const setup = setupTestDb();
    syncDb = setup.syncDb;
    d1 = setup.d1;
    mockR2 = createMockR2Bucket();

    testEnv = {
      ENVIRONMENT: "test",
      API_VERSION: "v1",
      DB: d1,
      DOCUMENTS: mockR2,
      CORS_ALLOWED_ORIGINS: "*",
    };

    // 1. Seed Roles
    syncDb
      .prepare("INSERT INTO roles (id, name, description) VALUES (?, ?, ?)")
      .run(ROLE_OPS, "OPS", "Operations Administrator");
    syncDb
      .prepare("INSERT INTO roles (id, name, description) VALUES (?, ?, ?)")
      .run(ROLE_CLIENT, "CLIENT", "Client Representative");
    syncDb
      .prepare("INSERT INTO roles (id, name, description) VALUES (?, ?, ?)")
      .run(ROLE_INSTITUTE, "INSTITUTE", "Partner College Coordinator");
    syncDb
      .prepare("INSERT INTO roles (id, name, description) VALUES (?, ?, ?)")
      .run(ROLE_EMPLOYEE, "EMPLOYEE", "Worker Mobile App");

    // 2. Seed Client Companies
    syncDb
      .prepare(
        "INSERT INTO client_companies (id, company_name, pan, status) VALUES (?, ?, ?, ?)",
      )
      .run(CLIENT_A_ID, "Tata Motors Ltd", "TATA12345A", "ACTIVE");
    syncDb
      .prepare(
        "INSERT INTO client_companies (id, company_name, pan, status) VALUES (?, ?, ?, ?)",
      )
      .run(CLIENT_B_ID, "L&T Construction", "LTCO12345B", "ACTIVE");

    // 3. Seed Users
    const passwordHash = await hashPassword("TestSecure123!");

    syncDb
      .prepare(
        "INSERT INTO users (id, role_id, email, password_hash, status) VALUES (?, ?, ?, ?, ?)",
      )
      .run(
        USER_OPS_ID,
        ROLE_OPS,
        "admin@vdworkforce.com",
        passwordHash,
        "ACTIVE",
      );

    syncDb
      .prepare(
        "INSERT INTO users (id, role_id, email, password_hash, client_company_id, status) VALUES (?, ?, ?, ?, ?, ?)",
      )
      .run(
        USER_CLIENT_A_ID,
        ROLE_CLIENT,
        "clienta@tatamotors.com",
        passwordHash,
        CLIENT_A_ID,
        "ACTIVE",
      );

    syncDb
      .prepare(
        "INSERT INTO users (id, role_id, email, password_hash, client_company_id, status) VALUES (?, ?, ?, ?, ?, ?)",
      )
      .run(
        USER_CLIENT_B_ID,
        ROLE_CLIENT,
        "clientb@lnt.com",
        passwordHash,
        CLIENT_B_ID,
        "ACTIVE",
      );

    syncDb
      .prepare(
        "INSERT INTO users (id, role_id, email, password_hash, institute_id, status) VALUES (?, ?, ?, ?, ?, ?)",
      )
      .run(
        USER_INST_A_ID,
        ROLE_INSTITUTE,
        "coord@iti-pune.edu",
        passwordHash,
        INST_A_ID,
        "ACTIVE",
      );

    syncDb
      .prepare(
        "INSERT INTO users (id, role_id, phone, password_hash, status) VALUES (?, ?, ?, ?, ?)",
      )
      .run(
        USER_EMP_1_ID,
        ROLE_EMPLOYEE,
        "9876543210",
        passwordHash,
        "ACTIVE",
      );

    // 4. Create Active Sessions
    const makeSession = async (userId: string): Promise<string> => {
      const rawToken = generateSessionToken();
      const tokenH = await hashToken(rawToken);
      const expiresAt = new Date(Date.now() + 86400000).toISOString();
      syncDb
        .prepare(
          "INSERT INTO user_sessions (id, user_id, token_hash, expires_at) VALUES (?, ?, ?, ?)",
        )
        .run(crypto.randomUUID(), userId, tokenH, expiresAt);
      return rawToken;
    };

    tokenOps = await makeSession(USER_OPS_ID);
    tokenClientA = await makeSession(USER_CLIENT_A_ID);
    tokenClientB = await makeSession(USER_CLIENT_B_ID);
    tokenInstA = await makeSession(USER_INST_A_ID);
    tokenEmp1 = await makeSession(USER_EMP_1_ID);
  });

  // ============================================================================
  // SUITE 1: Web Application Shell & Role-Based Routing
  // ============================================================================
  describe("1. Web Application Shell & Role Routing", () => {
    it("1.1 Unauthenticated user cannot enter protected portals and is redirected to /login", () => {
      expect(checkRouteAccess("/ops", null)).toEqual({
        allowed: false,
        redirectTo: "/login",
        reason: "Authentication required to access protected portals",
      });
      expect(checkRouteAccess("/client", null)).toEqual({
        allowed: false,
        redirectTo: "/login",
        reason: "Authentication required to access protected portals",
      });
      expect(checkRouteAccess("/institute", null)).toEqual({
        allowed: false,
        redirectTo: "/login",
        reason: "Authentication required to access protected portals",
      });
      expect(checkRouteAccess("/login", null)).toEqual({ allowed: true });
    });

    it("1.2 OPS user routes to /ops shell and is blocked/redirected from client or institute shells", () => {
      const opsUser = {
        id: USER_OPS_ID,
        roleId: ROLE_OPS,
        roleName: "OPS",
        clientCompanyId: null,
        instituteId: null,
        employeeId: null,
        email: "admin@vdworkforce.com",
        phone: null,
        status: "ACTIVE" as const,
        lastLoginAt: null,
        createdAt: new Date().toISOString(),
      };

      expect(checkRouteAccess("/ops", opsUser)).toEqual({ allowed: true });
      expect(checkRouteAccess("/ops/clients", opsUser)).toEqual({
        allowed: true,
      });

      // Cross-portal access redirects to home
      const clientAccess = checkRouteAccess("/client", opsUser);
      expect(clientAccess.allowed).toBe(false);
      expect(clientAccess.redirectTo).toBe("/ops");

      // Root access redirects to designated portal
      expect(checkRouteAccess("/", opsUser).redirectTo).toBe("/ops");
    });

    it("1.3 CLIENT user routes to /client shell and cannot access /ops or /institute", () => {
      const clientUser = {
        id: USER_CLIENT_A_ID,
        roleId: ROLE_CLIENT,
        roleName: "CLIENT",
        clientCompanyId: CLIENT_A_ID,
        instituteId: null,
        employeeId: null,
        email: "client@tatamotors.com",
        phone: null,
        status: "ACTIVE" as const,
        lastLoginAt: null,
        createdAt: new Date().toISOString(),
      };

      expect(checkRouteAccess("/client", clientUser)).toEqual({ allowed: true });
      expect(checkRouteAccess("/client/invoices", clientUser)).toEqual({
        allowed: true,
      });

      const opsAccess = checkRouteAccess("/ops", clientUser);
      expect(opsAccess.allowed).toBe(false);
      expect(opsAccess.redirectTo).toBe("/client");

      expect(checkRouteAccess("/", clientUser).redirectTo).toBe("/client");
    });

    it("1.4 Client Portal strictly determines tenant identity from verified server session, never URL or state", () => {
      const clientUser = {
        id: USER_CLIENT_A_ID,
        roleId: ROLE_CLIENT,
        roleName: "CLIENT",
        clientCompanyId: CLIENT_A_ID,
        instituteId: null,
        employeeId: null,
        email: "client@tatamotors.com",
        phone: null,
        status: "ACTIVE" as const,
        lastLoginAt: null,
        createdAt: new Date().toISOString(),
      };

      const resolvedTenant = getAuthoritativeClientTenantId(clientUser);
      expect(resolvedTenant).toBe(CLIENT_A_ID);

      // Even if user object without company tries:
      const badClientUser = { ...clientUser, clientCompanyId: null };
      expect(getAuthoritativeClientTenantId(badClientUser)).toBeNull();
      const access = checkRouteAccess("/client", badClientUser);
      expect(access.allowed).toBe(false);
      expect(access.reason).toContain("missing corporate tenant linkage");
    });

    it("1.5 INSTITUTE user routes to /institute shell and cannot access other portals", () => {
      const instUser = {
        id: USER_INST_A_ID,
        roleId: ROLE_INSTITUTE,
        roleName: "INSTITUTE",
        clientCompanyId: null,
        instituteId: INST_A_ID,
        employeeId: null,
        email: "coord@iti.edu",
        phone: null,
        status: "ACTIVE" as const,
        lastLoginAt: null,
        createdAt: new Date().toISOString(),
      };

      expect(checkRouteAccess("/institute", instUser)).toEqual({
        allowed: true,
      });
      expect(checkRouteAccess("/ops", instUser).redirectTo).toBe("/institute");
      expect(checkRouteAccess("/client", instUser).redirectTo).toBe(
        "/institute",
      );
    });

    it("1.6 EMPLOYEE visiting web application is safely routed to controlled mobile notice", () => {
      const empUser = {
        id: USER_EMP_1_ID,
        roleId: ROLE_EMPLOYEE,
        roleName: "EMPLOYEE",
        clientCompanyId: null,
        instituteId: null,
        employeeId: "emp-001",
        email: null,
        phone: "9876543210",
        status: "ACTIVE" as const,
        lastLoginAt: null,
        createdAt: new Date().toISOString(),
      };

      const checkOps = checkRouteAccess("/ops", empUser);
      expect(checkOps.allowed).toBe(false);
      expect(checkOps.redirectTo).toBe("/employee-notice");
      expect(checkOps.isEmployeeMobileOnly).toBe(true);

      const checkNotice = checkRouteAccess("/employee-notice", empUser);
      expect(checkNotice.allowed).toBe(true);
      expect(checkNotice.isEmployeeMobileOnly).toBe(true);
    });

    it("1.7 Verifies role navigation matrices for OPS (>=15 items), CLIENT (8 items), INSTITUTE (6 items)", () => {
      expect(OPS_NAVIGATION.length).toBeGreaterThanOrEqual(15);
      expect(CLIENT_NAVIGATION.length).toBe(8);
      expect(INSTITUTE_NAVIGATION.length).toBe(6);

      expect(getNavigationForRole(SystemRole.OPS)).toEqual(OPS_NAVIGATION);
      expect(getNavigationForRole(SystemRole.CLIENT)).toEqual(CLIENT_NAVIGATION);
      expect(getNavigationForRole(SystemRole.INSTITUTE)).toEqual(
        INSTITUTE_NAVIGATION,
      );
      expect(getNavigationForRole(SystemRole.EMPLOYEE)).toEqual([]);
    });

    it("1.8 Renders corporate Web Shell and state views without errors or credential leakage", () => {
      const context: WebAppContext = {
        user: {
          id: USER_CLIENT_A_ID,
          roleId: ROLE_CLIENT,
          roleName: "CLIENT",
          clientCompanyId: CLIENT_A_ID,
          instituteId: null,
          employeeId: null,
          email: "rep@tatamotors.com",
          phone: null,
          status: "ACTIVE",
          lastLoginAt: null,
          createdAt: new Date().toISOString(),
        },
        role: "CLIENT",
        token: "session-secret",
        isAuthenticated: true,
        isLoading: false,
        error: null,
        activePath: "/client",
        clientTenantName: "Tata Motors Ltd",
      };

      const html = renderAppShell(
        context,
        "Client Overview",
        ["Home", "Client"],
        "<p>Roster Dashboard</p>",
      );
      expect(html).toContain("WORKFORCE");
      expect(html).toContain("vd-logo-mark");
      expect(html).toContain("Tata Motors Ltd");
      expect(html).toContain("Client Overview");
      expect(html).not.toContain("session-secret"); // Secrets must never leak into HTML

      // Test state views
      expect(renderLoadingState()).toContain("Authenticating and loading portal");
      expect(renderUnauthorizedState()).toContain("Authentication Required");
      expect(renderForbiddenState()).toContain("Access Forbidden");
      expect(renderNotFoundState("/unknown")).toContain("Resource Not Found");
      expect(renderErrorState("DB error", "req-123")).toContain("req-123");
      expect(renderEmployeeMobileNotice()).toContain("Mobile Application");
    });
  });

  // ============================================================================
  // SUITE 2: File Validation Rule Engine (@vd/shared)
  // ============================================================================
  describe("2. Centralized Document Upload Validation Rules", () => {
    it("2.1 Rejects empty file (0 bytes)", () => {
      const res = validateUploadFile({
        filename: "resume.pdf",
        fileSizeBytes: 0,
        mimeType: "application/pdf",
      });
      expect(res.valid).toBe(false);
      expect(res.error).toContain("empty");
    });

    it("2.2 Rejects oversized file (> 10MB)", () => {
      const res = validateUploadFile({
        filename: "massive.pdf",
        fileSizeBytes: MAX_DOCUMENT_FILE_SIZE_BYTES + 1,
        mimeType: "application/pdf",
      });
      expect(res.valid).toBe(false);
      expect(res.error).toContain("exceeds the maximum limit");
    });

    it("2.3 Rejects dangerous filenames and directory traversal attempts", () => {
      expect(
        validateUploadFile({
          filename: "../../etc/passwd.pdf",
          fileSizeBytes: 1024,
          mimeType: "application/pdf",
        }).valid,
      ).toBe(false);

      expect(
        validateUploadFile({
          filename: "payload.exe",
          fileSizeBytes: 1024,
          mimeType: "application/pdf",
        }).valid,
      ).toBe(false);

      expect(
        validateUploadFile({
          filename: "script.sh",
          fileSizeBytes: 1024,
          mimeType: "application/pdf",
        }).valid,
      ).toBe(false);

      expect(
        validateUploadFile({
          filename: "exploit.bat",
          fileSizeBytes: 1024,
          mimeType: "application/pdf",
        }).valid,
      ).toBe(false);
    });

    it("2.4 Rejects prohibited extensions and unsupported MIME types", () => {
      const res = validateUploadFile({
        filename: "doc.docx",
        fileSizeBytes: 1024,
        mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      });
      expect(res.valid).toBe(false);
      expect(res.error).toContain("File extension '.docx' is not permitted");
    });

    it("2.5 Validates file binary signatures (Magic Bytes)", () => {
      const fakePdfBytes = new Uint8Array([0x48, 0x65, 0x6c, 0x6c, 0x6f]); // "Hello" plain text
      const res = validateUploadFile({
        filename: "fake.pdf",
        fileSizeBytes: 5,
        mimeType: "application/pdf",
        fileBytes: fakePdfBytes,
      });
      expect(res.valid).toBe(false);
      expect(res.error).toContain("binary signature does not match");

      // Valid PDF magic bytes: %PDF-
      const validPdfBytes = new Uint8Array([
        0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34,
      ]);
      const validRes = validateUploadFile({
        filename: "legit.pdf",
        fileSizeBytes: 8,
        mimeType: "application/pdf",
        fileBytes: validPdfBytes,
      });
      expect(validRes.valid).toBe(true);
      expect(validRes.normalizedFilename).toBe("legit.pdf");
    });

    it("2.6 Server-controlled R2 key generator enforces deterministic safe structure", () => {
      const key = generateSafeR2Key(
        "CANDIDATE",
        "cand-uuid-123",
        ".pdf",
        "doc-uuid-456",
      );
      expect(key).toBe("documents/candidate/cand-uuid-123/doc-uuid-456.pdf");
      expect(key).not.toContain("..");
      expect(key.startsWith("documents/")).toBe(true);
    });
  });

  // ============================================================================
  // SUITE 3: Private Document Storage API & Upload Pipeline (Cloudflare R2 + D1)
  // ============================================================================
  describe("3. Document Upload API & Private R2 Storage", () => {
    const validPdfBytes = new Uint8Array([
      0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x35, 0x0a, 0x25,
    ]);

    it("3.1 Rejects unauthenticated upload request with 401 Unauthorized", async () => {
      const req = new Request("http://localhost/api/v1/documents/upload", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ownerType: "CLIENT",
          ownerId: CLIENT_A_ID,
          documentType: "CLIENT_CONTRACT",
          filename: "contract.pdf",
          mimeType: "application/pdf",
          fileBase64: btoa(String.fromCharCode(...validPdfBytes)),
        }),
      });

      const res = await worker.fetch(req, testEnv, {});
      expect(res.status).toBe(401);
      const body = (await res.json()) as any;
      expect(body.success).toBe(false);
      expect(body.error.code).toBe("UNAUTHORIZED");
    });

    it("3.2 Rejects upload attempt by EMPLOYEE role with 403 Forbidden", async () => {
      const req = new Request("http://localhost/api/v1/documents/upload", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${tokenEmp1}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          ownerType: "EMPLOYEE",
          ownerId: USER_EMP_1_ID,
          documentType: "AADHAAR",
          filename: "aadhaar.pdf",
          mimeType: "application/pdf",
          fileBase64: btoa(String.fromCharCode(...validPdfBytes)),
        }),
      });

      const res = await worker.fetch(req, testEnv, {});
      expect(res.status).toBe(403);
      const body = (await res.json()) as any;
      expect(body.error.message).toContain("Employee document operations are restricted to the mobile app");
    });

    it("3.3 Enforces client tenant boundary: Client A cannot upload document for Client B", async () => {
      const req = new Request("http://localhost/api/v1/documents/upload", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${tokenClientA}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          ownerType: "CLIENT",
          ownerId: CLIENT_B_ID, // Tampering: Client A attempting to upload for Client B
          documentType: "CLIENT_CONTRACT",
          filename: "contract.pdf",
          mimeType: "application/pdf",
          fileBase64: btoa(String.fromCharCode(...validPdfBytes)),
        }),
      });

      const res = await worker.fetch(req, testEnv, {});
      expect(res.status).toBe(403);
      const body = (await res.json()) as any;
      expect(body.error.message).toContain("Tenant boundary violation");
    });

    it("3.4 OPS user successfully uploads document to private R2 and writes database metadata", async () => {
      const req = new Request("http://localhost/api/v1/documents/upload", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${tokenOps}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          ownerType: "CLIENT",
          ownerId: CLIENT_A_ID,
          documentType: "CLIENT_CONTRACT",
          filename: "Master_Agreement_2026.pdf",
          mimeType: "application/pdf",
          fileBase64: btoa(String.fromCharCode(...validPdfBytes)),
        }),
      });

      const res = await worker.fetch(req, testEnv, {});
      expect(res.status).toBe(201);
      const body = (await res.json()) as any;
      expect(body.success).toBe(true);
      expect(body.data.id).toBeDefined();
      expect(body.data.uploadStatus).toBe("UPLOADED");
      expect(body.data.originalFilename).toBe("Master_Agreement_2026.pdf");
      expect(body.data.checksumSha256).toBeDefined();
      // Crucial: R2 storage key and credentials must NOT be in public response!
      expect(body.data.r2ObjectKey).toBeUndefined();

      // Verify object exists in mock R2
      const docRow = syncDb
        .prepare("SELECT * FROM documents WHERE id = ?")
        .get(body.data.id) as any;
      expect(docRow).toBeDefined();
      expect(mockR2.store.has(docRow.r2_object_key)).toBe(true);

      // Verify audit log
      const audit = syncDb
        .prepare(
          "SELECT * FROM audit_logs WHERE entity_id = ? AND action = 'DOCUMENT_UPLOAD'",
        )
        .get(body.data.id) as any;
      expect(audit).toBeDefined();
      expect(audit.actor_user_id).toBe(USER_OPS_ID);
      expect(audit.status).toBe("SUCCESS");
    });
  });

  // ============================================================================
  // SUITE 4: Multi-Tenant IDOR Defenses & Secure Document Download
  // ============================================================================
  describe("4. Multi-Tenant IDOR Defenses & Secure Document Download", () => {
    let docClientAId: string;
    let docClientBId: string;
    const sampleBytes = new Uint8Array([
      0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x35, 0x0a, 0x25,
    ]);

    beforeEach(async () => {
      // Create Document for Client A
      const reqA = new Request("http://localhost/api/v1/documents/upload", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${tokenClientA}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          ownerType: "CLIENT",
          ownerId: CLIENT_A_ID,
          documentType: "CLIENT_CONTRACT",
          filename: "Client_A_SLA.pdf",
          mimeType: "application/pdf",
          fileBase64: btoa(String.fromCharCode(...sampleBytes)),
        }),
      });
      const resA = await worker.fetch(reqA, testEnv, {});
      const bodyA = (await resA.json()) as any;
      docClientAId = bodyA.data.id;

      // Create Document for Client B
      const reqB = new Request("http://localhost/api/v1/documents/upload", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${tokenClientB}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          ownerType: "CLIENT",
          ownerId: CLIENT_B_ID,
          documentType: "CLIENT_CONTRACT",
          filename: "Client_B_Confidential.pdf",
          mimeType: "application/pdf",
          fileBase64: btoa(String.fromCharCode(...sampleBytes)),
        }),
      });
      const resB = await worker.fetch(reqB, testEnv, {});
      const bodyB = (await resB.json()) as any;
      docClientBId = bodyB.data.id;
    });

    it("4.1 IDOR DEFENSE: Client A cannot download or read Client B's document by modifying document ID", async () => {
      // Client A attempts to fetch Client B's document
      const req = new Request(
        `http://localhost/api/v1/documents/${docClientBId}`,
        {
          method: "GET",
          headers: { Authorization: `Bearer ${tokenClientA}` },
        },
      );

      const res = await worker.fetch(req, testEnv, {});
      expect(res.status).toBe(403);
      const body = (await res.json()) as any;
      expect(body.error.code).toBe("FORBIDDEN");
      expect(body.error.message).toContain("Access denied: You do not have permission");

      // Verify tamper-evident audit record was logged
      const audit = syncDb
        .prepare(
          "SELECT * FROM audit_logs WHERE entity_id = ? AND action = 'DOCUMENT_ACCESS_DENIED'",
        )
        .get(docClientBId) as any;
      expect(audit).toBeDefined();
      expect(audit.actor_user_id).toBe(USER_CLIENT_A_ID);
      expect(audit.status).toBe("DENIED");
    });

    it("4.2 Authorized Client A downloads own document with security headers", async () => {
      const req = new Request(
        `http://localhost/api/v1/documents/${docClientAId}`,
        {
          method: "GET",
          headers: { Authorization: `Bearer ${tokenClientA}` },
        },
      );

      const res = await worker.fetch(req, testEnv, {});
      expect(res.status).toBe(200);
      expect(res.headers.get("Content-Type")).toBe("application/pdf");
      expect(res.headers.get("X-Content-Type-Options")).toBe("nosniff");
      expect(res.headers.get("Content-Security-Policy")).toBe("default-src 'none'");
      expect(res.headers.get("Content-Disposition")).toContain("Client_A_SLA.pdf");

      const downloadedBytes = new Uint8Array(await res.arrayBuffer());
      expect(downloadedBytes.length).toBe(sampleBytes.length);

      // Verify audit record for download
      const audit = syncDb
        .prepare(
          "SELECT * FROM audit_logs WHERE entity_id = ? AND action = 'DOCUMENT_DOWNLOAD'",
        )
        .get(docClientAId) as any;
      expect(audit).toBeDefined();
      expect(audit.actor_user_id).toBe(USER_CLIENT_A_ID);
      expect(audit.status).toBe("SUCCESS");
    });

    it("4.3 OPS user possesses global access to view any client's document", async () => {
      const req = new Request(
        `http://localhost/api/v1/documents/${docClientBId}`,
        {
          method: "GET",
          headers: { Authorization: `Bearer ${tokenOps}` },
        },
      );

      const res = await worker.fetch(req, testEnv, {});
      expect(res.status).toBe(200);
      expect(res.headers.get("Content-Type")).toBe("application/pdf");
    });

    it("4.4 Metadata endpoint /metadata verifies tenancy and returns sanitized information", async () => {
      // Client B accessing own metadata -> 200 OK
      const reqB = new Request(
        `http://localhost/api/v1/documents/${docClientBId}/metadata`,
        {
          method: "GET",
          headers: { Authorization: `Bearer ${tokenClientB}` },
        },
      );
      const resB = await worker.fetch(reqB, testEnv, {});
      expect(resB.status).toBe(200);
      const bodyB = (await resB.json()) as any;
      expect(bodyB.data.originalFilename).toBe("Client_B_Confidential.pdf");

      // Client A attempting to access Client B's metadata -> 403 Forbidden
      const reqCross = new Request(
        `http://localhost/api/v1/documents/${docClientBId}/metadata`,
        {
          method: "GET",
          headers: { Authorization: `Bearer ${tokenClientA}` },
        },
      );
      const resCross = await worker.fetch(reqCross, testEnv, {});
      expect(resCross.status).toBe(403);
    });
  });
});
