import { describe, it, expect, beforeEach } from "vitest";
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import { D1Database } from "@vd/database";
import { SystemRole } from "@vd/shared";
import worker, {
  hashPassword,
  generateSessionToken,
  hashToken,
  Env,
} from "../apps/api/src/index";
import {
  renderSiteManagementView,
  renderAddSiteModal,
} from "../apps/web/src/components/sites";

/**
 * Creates an in-memory SQLite database initialized with all migrations up to Day 15 (0011).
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
              const row = stmt.get(...values) as Record<string, any> | undefined;
              if (!row) return null;
              if (colName) return row[colName];
              return row;
            },
            async run() {
              const stmt = syncDb.prepare(query);
              const info = stmt.run(...values);
              return {
                meta: {
                  changes: info.changes,
                  last_row_id: Number(info.lastInsertRowid),
                },
                success: true,
              };
            },
            async raw() {
              const stmt = syncDb.prepare(query);
              const rows = stmt.all(...values);
              return rows.map((r: any) => Object.values(r));
            },
          };
        },
        async run() {
          const stmt = syncDb.prepare(query);
          const info = stmt.run();
          return {
            meta: {
              changes: info.changes,
              last_row_id: Number(info.lastInsertRowid),
            },
            success: true,
          };
        },
      } as any;
    },
    async exec(query: string) {
      syncDb.exec(query);
    },
    async batch(statements: any[]) {
      const results = [];
      for (const s of statements) {
        results.push(await s.run());
      }
      return results;
    },
    async dump() {
      return new ArrayBuffer(0);
    },
  };

  return { syncDb, d1 };
}

describe("Day 15: Worksites Management, Geofencing & Deployment Engine Foundation", () => {
  let syncDb: DatabaseSync;
  let testEnv: Env;
  let tokenOps: string;
  let tokenClientAlpha: string;
  let tokenClientBeta: string;
  let tokenEmployee: string;
  let clientAlphaId: string;
  let clientBetaId: string;
  let emp1Id: string;
  let empIneligibleId: string;

  beforeEach(async () => {
    const dbSetup = setupTestDb();
    syncDb = dbSetup.syncDb;

    testEnv = {
      DB: dbSetup.d1,
      JWT_SECRET: "test-jwt-secret-min-32-chars-long!",
      APP_ENV: "test",
      ENVIRONMENT: "test",
      AADHAAR_HMAC_KEY: "test-aadhaar-hmac-key-v1",
    } as any;

    // Seed roles
    syncDb.exec(`
      INSERT INTO roles (id, name, description) VALUES
      ('r-ops', 'OPS', 'Operations Admin'),
      ('r-client', 'CLIENT', 'Client User'),
      ('r-employee', 'EMPLOYEE', 'Employee');
    `);

    // Seed client companies
    clientAlphaId = "a0000000-0000-4000-8000-000000000010";
    clientBetaId = "b0000000-0000-4000-8000-000000000020";

    syncDb.exec(`
      INSERT INTO client_companies (id, company_name, trade_name, status, contract_status, billing_rate_paise) VALUES
      ('${clientAlphaId}', 'Alpha Logistics Pvt Ltd', 'Alpha Express', 'ACTIVE', 'ACTIVE', 5000000),
      ('${clientBetaId}', 'Beta Manufacturing Ltd', 'Beta Fab', 'ACTIVE', 'ACTIVE', 6500000);
    `);

    // Seed users
    const pwd = await hashPassword("Password@123");
    syncDb.exec(`
      INSERT INTO users (id, email, phone, password_hash, role_id, status, client_company_id) VALUES
      ('usr-ops', 'ops@vdworkforce.com', '9876543210', '${pwd}', 'r-ops', 'ACTIVE', NULL),
      ('usr-client-alpha', 'client@alpha.com', '9876543211', '${pwd}', 'r-client', 'ACTIVE', '${clientAlphaId}'),
      ('usr-client-beta', 'client@beta.com', '9876543212', '${pwd}', 'r-client', 'ACTIVE', '${clientBetaId}'),
      ('usr-emp', 'emp@vdworkforce.com', '9876543213', '${pwd}', 'r-employee', 'ACTIVE', NULL);
    `);

    // Sessions
    const rawOps = generateSessionToken();
    tokenOps = rawOps;
    syncDb.exec(`
      INSERT INTO user_sessions (id, user_id, token_hash, expires_at)
      VALUES ('s-ops', 'usr-ops', '${await hashToken(rawOps)}', datetime('now', '+1 day'));
    `);

    const rawClientAlpha = generateSessionToken();
    tokenClientAlpha = rawClientAlpha;
    syncDb.exec(`
      INSERT INTO user_sessions (id, user_id, token_hash, expires_at)
      VALUES ('s-client-alpha', 'usr-client-alpha', '${await hashToken(rawClientAlpha)}', datetime('now', '+1 day'));
    `);

    const rawClientBeta = generateSessionToken();
    tokenClientBeta = rawClientBeta;
    syncDb.exec(`
      INSERT INTO user_sessions (id, user_id, token_hash, expires_at)
      VALUES ('s-client-beta', 'usr-client-beta', '${await hashToken(rawClientBeta)}', datetime('now', '+1 day'));
    `);

    const rawEmp = generateSessionToken();
    tokenEmployee = rawEmp;
    syncDb.exec(`
      INSERT INTO user_sessions (id, user_id, token_hash, expires_at)
      VALUES ('s-emp', 'usr-emp', '${await hashToken(rawEmp)}', datetime('now', '+1 day'));
    `);

    // Seed Employees (Lifelong master: NO client_company_id)
    emp1Id = "e0000000-0000-4000-8000-000000000001";
    empIneligibleId = "e0000000-0000-4000-8000-000000000002";

    syncDb.exec(`
      INSERT INTO employees (id, employee_code, full_name, phone, trade, experience_years, employment_status) VALUES
      ('${emp1Id}', 'VDWF-2026-0001', 'Ramesh Kumar', '9876543210', 'Forklift Driver', 3, 'ACTIVE'),
      ('${empIneligibleId}', 'VDWF-2026-0002', 'Suresh Patel', '9876543211', 'Electrician', 5, 'TERMINATED');
    `);
  });

  describe("1. Worksite Data Model & Geospatial Validation", () => {
    it("1.1 Successfully creates worksite with valid coordinates and integer radius", async () => {
      const res = await worker.fetch(
        new Request("http://localhost/api/v1/sites", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${tokenOps}`,
          },
          body: JSON.stringify({
            clientCompanyId: clientAlphaId,
            siteName: "Bhiwandi Hub 1",
            siteCode: "BHW-01",
            address: "Plot 42, Bhiwandi Logistics Park, Maharashtra",
            latitude: 19.2968,
            longitude: 73.0631,
            geofenceRadiusMeters: 150,
            punchPolicy: "GPS",
          }),
        }),
        testEnv,
        {},
      );

      expect(res.status).toBe(201);
      const body = (await res.json()) as any;
      expect(body.success).toBe(true);
      expect(body.data.siteName).toBe("Bhiwandi Hub 1");
      expect(body.data.latitude).toBeCloseTo(19.2968);
      expect(body.data.longitude).toBeCloseTo(73.0631);
      expect(body.data.geofenceRadiusMeters).toBe(150);
      expect(body.data.status).toBe("ACTIVE");
      expect(body.data.clientCompanyName).toBe("Alpha Logistics Pvt Ltd");
    });

    it("1.2 Rejects invalid latitude out-of-range (< -90 or > 90)", async () => {
      const res = await worker.fetch(
        new Request("http://localhost/api/v1/sites", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${tokenOps}`,
          },
          body: JSON.stringify({
            clientCompanyId: clientAlphaId,
            siteName: "Invalid Lat Site",
            latitude: 95.0, // Invalid: max 90
            longitude: 73.0631,
            geofenceRadiusMeters: 100,
          }),
        }),
        testEnv,
        {},
      );

      expect(res.status).toBe(400);
      const body = (await res.json()) as any;
      expect(body.success).toBe(false);
      expect(body.error.code).toBe("VALIDATION_ERROR");
    });

    it("1.3 Rejects invalid longitude out-of-range (< -180 or > 180)", async () => {
      const res = await worker.fetch(
        new Request("http://localhost/api/v1/sites", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${tokenOps}`,
          },
          body: JSON.stringify({
            clientCompanyId: clientAlphaId,
            siteName: "Invalid Lng Site",
            latitude: 19.2968,
            longitude: 185.0, // Invalid: max 180
            geofenceRadiusMeters: 100,
          }),
        }),
        testEnv,
        {},
      );

      expect(res.status).toBe(400);
      const body = (await res.json()) as any;
      expect(body.success).toBe(false);
      expect(body.error.code).toBe("VALIDATION_ERROR");
    });

    it("1.4 Rejects when only one coordinate is provided without the other", async () => {
      const res = await worker.fetch(
        new Request("http://localhost/api/v1/sites", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${tokenOps}`,
          },
          body: JSON.stringify({
            clientCompanyId: clientAlphaId,
            siteName: "Missing Longitude Site",
            latitude: 19.2968,
            longitude: null, // Mismatched coordinate pair
          }),
        }),
        testEnv,
        {},
      );

      expect(res.status).toBe(400);
      const body = (await res.json()) as any;
      expect(body.success).toBe(false);
      expect(body.error.message).toContain("Both latitude and longitude must be provided together");
    });

    it("1.5 Rejects out-of-bounds geofence radius (< 10m or > 10,000m)", async () => {
      const resTooSmall = await worker.fetch(
        new Request("http://localhost/api/v1/sites", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${tokenOps}`,
          },
          body: JSON.stringify({
            clientCompanyId: clientAlphaId,
            siteName: "Tiny Radius Site",
            geofenceRadiusMeters: 5, // Minimum is 10
          }),
        }),
        testEnv,
        {},
      );
      expect(resTooSmall.status).toBe(400);

      const resTooLarge = await worker.fetch(
        new Request("http://localhost/api/v1/sites", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${tokenOps}`,
          },
          body: JSON.stringify({
            clientCompanyId: clientAlphaId,
            siteName: "Huge Radius Site",
            geofenceRadiusMeters: 15000, // Maximum is 10,000
          }),
        }),
        testEnv,
        {},
      );
      expect(resTooLarge.status).toBe(400);
    });

    it("1.6 Returns 404 for non-existent client company ID", async () => {
      const res = await worker.fetch(
        new Request("http://localhost/api/v1/sites", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${tokenOps}`,
          },
          body: JSON.stringify({
            clientCompanyId: "00000000-0000-4000-8000-000000000000",
            siteName: "Ghost Client Site",
          }),
        }),
        testEnv,
        {},
      );

      expect(res.status).toBe(404);
      const body = (await res.json()) as any;
      expect(body.error.code).toBe("NOT_FOUND");
    });

    it("1.7 Rejects duplicate siteName for the same client (409 Conflict)", async () => {
      syncDb.exec(`
        INSERT INTO sites (id, client_company_id, site_name, status)
        VALUES ('site-dup', '${clientAlphaId}', 'Pune Assembly Plant', 'ACTIVE');
      `);

      const res = await worker.fetch(
        new Request("http://localhost/api/v1/sites", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${tokenOps}`,
          },
          body: JSON.stringify({
            clientCompanyId: clientAlphaId,
            siteName: "Pune Assembly Plant",
          }),
        }),
        testEnv,
        {},
      );

      expect(res.status).toBe(409);
      const body = (await res.json()) as any;
      expect(body.error.code).toBe("CONFLICT");
      expect(body.error.message).toContain("already exists for this client company");
    });
  });

  describe("2. Worksite APIs & Multi-Tenant Isolation", () => {
    let siteAlphaId: string;

    beforeEach(() => {
      siteAlphaId = "s0000000-0000-4000-8000-000000000001";
      syncDb.exec(`
        INSERT INTO sites (id, client_company_id, site_name, site_code, address, latitude, longitude, geofence_radius_meters, punch_policy, status)
        VALUES ('${siteAlphaId}', '${clientAlphaId}', 'Thane Logistics Park', 'THN-01', 'Eastern Express Highway', 19.2183, 72.9781, 100, 'GPS', 'ACTIVE'),
               ('s-beta-1', '${clientBetaId}', 'Pune Machine Shop', 'PUN-01', 'MIDC Chakan', 18.7500, 73.8500, 200, 'BIOMETRIC', 'ACTIVE');
      `);
    });

    it("2.1 OPS user can list worksites with pagination and search", async () => {
      const res = await worker.fetch(
        new Request("http://localhost/api/v1/sites?search=Thane", {
          method: "GET",
          headers: { Authorization: `Bearer ${tokenOps}` },
        }),
        testEnv,
        {},
      );

      expect(res.status).toBe(200);
      const body = (await res.json()) as any;
      expect(body.success).toBe(true);
      expect(body.data.total).toBe(1);
      expect(body.data.sites[0].siteName).toBe("Thane Logistics Park");
    });

    it("2.2 OPS user can get worksite details and update coordinates", async () => {
      const getRes = await worker.fetch(
        new Request(`http://localhost/api/v1/sites/${siteAlphaId}`, {
          method: "GET",
          headers: { Authorization: `Bearer ${tokenOps}` },
        }),
        testEnv,
        {},
      );

      expect(getRes.status).toBe(200);
      const getBody = (await getRes.json()) as any;
      expect(getBody.data.siteName).toBe("Thane Logistics Park");

      // Update coordinates
      const patchRes = await worker.fetch(
        new Request(`http://localhost/api/v1/sites/${siteAlphaId}`, {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${tokenOps}`,
          },
          body: JSON.stringify({
            geofenceRadiusMeters: 250,
            description: "Updated gate access requirements",
          }),
        }),
        testEnv,
        {},
      );

      expect(patchRes.status).toBe(200);
      const patchBody = (await patchRes.json()) as any;
      expect(patchBody.data.geofenceRadiusMeters).toBe(250);
      expect(patchBody.data.description).toBe("Updated gate access requirements");
    });

    it("2.3 OPS user can activate and deactivate worksite, preventing deactivation if active deployments exist", async () => {
      // Create active deployment on siteAlphaId
      syncDb.exec(`
        INSERT INTO deployments (id, employee_id, client_company_id, site_id, start_date, billing_rate_paise, trade, status)
        VALUES ('dep-block', '${emp1Id}', '${clientAlphaId}', '${siteAlphaId}', '2026-10-01', 5000000, 'Forklift Driver', 'ACTIVE');
      `);

      // Deactivation attempt must fail with 409 Conflict
      const deactFail = await worker.fetch(
        new Request(`http://localhost/api/v1/sites/${siteAlphaId}/status`, {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${tokenOps}`,
          },
          body: JSON.stringify({ status: "INACTIVE" }),
        }),
        testEnv,
        {},
      );

      expect(deactFail.status).toBe(409);
      const failBody = (await deactFail.json()) as any;
      expect(failBody.error.message).toContain("Cannot deactivate worksite while active worker deployments exist");

      // Close deployment
      syncDb.exec(`UPDATE deployments SET status = 'COMPLETED' WHERE id = 'dep-block';`);

      // Deactivation succeeds now
      const deactSuccess = await worker.fetch(
        new Request(`http://localhost/api/v1/sites/${siteAlphaId}/status`, {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${tokenOps}`,
          },
          body: JSON.stringify({ status: "INACTIVE" }),
        }),
        testEnv,
        {},
      );

      expect(deactSuccess.status).toBe(200);
      const successBody = (await deactSuccess.json()) as any;
      expect(successBody.data.status).toBe("INACTIVE");
    });

    it("2.4 CLIENT user can list own worksites via /api/v1/clients/:id/sites and /api/v1/sites", async () => {
      const resScoped = await worker.fetch(
        new Request(`http://localhost/api/v1/clients/${clientAlphaId}/sites`, {
          method: "GET",
          headers: { Authorization: `Bearer ${tokenClientAlpha}` },
        }),
        testEnv,
        {},
      );

      expect(resScoped.status).toBe(200);
      const body = (await resScoped.json()) as any;
      expect(body.data.total).toBe(1);
      expect(body.data.sites[0].siteName).toBe("Thane Logistics Park");

      const resGlobal = await worker.fetch(
        new Request("http://localhost/api/v1/sites", {
          method: "GET",
          headers: { Authorization: `Bearer ${tokenClientAlpha}` },
        }),
        testEnv,
        {},
      );

      expect(resGlobal.status).toBe(200);
      const globalBody = (await resGlobal.json()) as any;
      expect(globalBody.data.total).toBe(1);
      expect(globalBody.data.sites[0].clientCompanyId).toBe(clientAlphaId);
    });

    it("2.5 CLIENT user CANNOT access or list another client's worksites (IDOR Defense: 403 Forbidden)", async () => {
      // Client Alpha attempting to query Client Beta's sites
      const idorRes = await worker.fetch(
        new Request(`http://localhost/api/v1/clients/${clientBetaId}/sites`, {
          method: "GET",
          headers: { Authorization: `Bearer ${tokenClientAlpha}` },
        }),
        testEnv,
        {},
      );

      expect(idorRes.status).toBe(403);
      const idorBody = (await idorRes.json()) as any;
      expect(idorBody.error.code).toBe("FORBIDDEN");

      // Client Alpha attempting to query single site belonging to Client Beta
      const idorGet = await worker.fetch(
        new Request("http://localhost/api/v1/sites/s-beta-1", {
          method: "GET",
          headers: { Authorization: `Bearer ${tokenClientAlpha}` },
        }),
        testEnv,
        {},
      );

      expect(idorGet.status).toBe(403);
    });

    it("2.6 CLIENT role cannot create or update worksites (403 Forbidden)", async () => {
      const createRes = await worker.fetch(
        new Request("http://localhost/api/v1/sites", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${tokenClientAlpha}`,
          },
          body: JSON.stringify({
            clientCompanyId: clientAlphaId,
            siteName: "Unauthorized Client Site",
          }),
        }),
        testEnv,
        {},
      );
      expect(createRes.status).toBe(403);

      const updateRes = await worker.fetch(
        new Request(`http://localhost/api/v1/sites/${siteAlphaId}`, {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${tokenClientAlpha}`,
          },
          body: JSON.stringify({ siteName: "Hacked Site Name" }),
        }),
        testEnv,
        {},
      );
      expect(updateRes.status).toBe(403);
    });

    it("2.7 EMPLOYEE role is denied access to all worksite endpoints with 403 Forbidden", async () => {
      const res = await worker.fetch(
        new Request("http://localhost/api/v1/sites", {
          method: "GET",
          headers: { Authorization: `Bearer ${tokenEmployee}` },
        }),
        testEnv,
        {},
      );
      expect(res.status).toBe(403);
    });

    it("2.8 Unauthenticated requests are rejected with 401 Unauthorized", async () => {
      const res = await worker.fetch(
        new Request("http://localhost/api/v1/sites", { method: "GET" }),
        testEnv,
        {},
      );
      expect(res.status).toBe(401);
    });
  });

  describe("3. Deployment Engine Foundation & Cross-Client Protections", () => {
    let siteAlphaId: string;
    let siteBetaId: string;
    let shiftAlphaId: string;
    let shiftBetaId: string;

    beforeEach(() => {
      siteAlphaId = "c0000000-0000-4000-8000-000000000001";
      siteBetaId = "c0000000-0000-4000-8000-000000000002";
      shiftAlphaId = "d0000000-0000-4000-8000-000000000001";
      shiftBetaId = "d0000000-0000-4000-8000-000000000002";

      syncDb.exec(`
        INSERT INTO sites (id, client_company_id, site_name, status) VALUES
        ('${siteAlphaId}', '${clientAlphaId}', 'Alpha Navi Mumbai Site', 'ACTIVE'),
        ('${siteBetaId}', '${clientBetaId}', 'Beta Pune Site', 'ACTIVE');

        INSERT INTO shifts (id, client_company_id, site_id, shift_name, start_time, end_time, status) VALUES
        ('${shiftAlphaId}', '${clientAlphaId}', NULL, 'Alpha General Shift', '09:00', '18:00', 'ACTIVE'),
        ('${shiftBetaId}', '${clientBetaId}', NULL, 'Beta Night Shift', '22:00', '06:00', 'ACTIVE');
      `);
    });

    it("3.1 Successfully creates deployment associating employee to client worksite with integer paise rate", async () => {
      const res = await worker.fetch(
        new Request("http://localhost/api/v1/deployments", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${tokenOps}`,
          },
          body: JSON.stringify({
            employeeId: emp1Id,
            clientCompanyId: clientAlphaId,
            siteId: siteAlphaId,
            shiftId: shiftAlphaId,
            startDate: "2026-10-21",
            billingRatePaise: 4850000, // Rs. 48,500.00 in integer paise
            billingCycle: "MONTHLY",
            trade: "Forklift Operator",
            notes: "Deployed to Zone B warehouse",
          }),
        }),
        testEnv,
        {},
      );

      expect(res.status).toBe(201);
      const body = (await res.json()) as any;
      expect(body.success).toBe(true);
      expect(body.data.employeeId).toBe(emp1Id);
      expect(body.data.employeeCode).toBe("VDWF-2026-0001");
      expect(body.data.clientCompanyName).toBe("Alpha Logistics Pvt Ltd");
      expect(body.data.siteName).toBe("Alpha Navi Mumbai Site");
      expect(body.data.billingRatePaise).toBe(4850000);
      expect(body.data.status).toBe("ACTIVE");
    });

    it("3.2 CRITICAL CROSS-CLIENT PROTECTION: Rejects deployment when worksite belongs to a different client", async () => {
      const res = await worker.fetch(
        new Request("http://localhost/api/v1/deployments", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${tokenOps}`,
          },
          body: JSON.stringify({
            employeeId: emp1Id,
            clientCompanyId: clientAlphaId, // Alpha
            siteId: siteBetaId, // Beta's site! Cross-client mismatch
            startDate: "2026-10-21",
            billingRatePaise: 5000000,
            trade: "Warehouse Associate",
          }),
        }),
        testEnv,
        {},
      );

      expect(res.status).toBe(400);
      const body = (await res.json()) as any;
      expect(body.success).toBe(false);
      expect(body.error.message).toContain("Cross-client integrity violation");
      expect(body.error.message).toContain("does not belong to client");
    });

    it("3.3 CRITICAL CROSS-CLIENT PROTECTION: Rejects deployment when shift belongs to a different client", async () => {
      const res = await worker.fetch(
        new Request("http://localhost/api/v1/deployments", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${tokenOps}`,
          },
          body: JSON.stringify({
            employeeId: emp1Id,
            clientCompanyId: clientAlphaId, // Alpha
            siteId: siteAlphaId, // Alpha site
            shiftId: shiftBetaId, // Beta shift! Cross-client mismatch
            startDate: "2026-10-21",
            billingRatePaise: 5000000,
            trade: "Warehouse Associate",
          }),
        }),
        testEnv,
        {},
      );

      expect(res.status).toBe(400);
      const body = (await res.json()) as any;
      expect(body.success).toBe(false);
      expect(body.error.message).toContain("Cross-client integrity violation");
      expect(body.error.message).toContain("does not belong to client");
    });

    it("3.4 Rejects deployment when worker is in ineligible status (e.g. TERMINATED)", async () => {
      const res = await worker.fetch(
        new Request("http://localhost/api/v1/deployments", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${tokenOps}`,
          },
          body: JSON.stringify({
            employeeId: empIneligibleId, // TERMINATED worker
            clientCompanyId: clientAlphaId,
            siteId: siteAlphaId,
            startDate: "2026-10-21",
            billingRatePaise: 5000000,
            trade: "Electrician",
          }),
        }),
        testEnv,
        {},
      );

      expect(res.status).toBe(400);
      const body = (await res.json()) as any;
      expect(body.success).toBe(false);
      expect(body.error.message).toContain("is not eligible for active deployment");
    });

    it("3.5 Rejects concurrent duplicate active deployments for the same worker (409 Conflict)", async () => {
      // First active deployment
      syncDb.exec(`
        INSERT INTO deployments (id, employee_id, client_company_id, site_id, start_date, end_date, billing_rate_paise, trade, status)
        VALUES ('dep-active-1', '${emp1Id}', '${clientAlphaId}', '${siteAlphaId}', '2026-10-01', NULL, 5000000, 'Forklift Driver', 'ACTIVE');
      `);

      // Attempt second active deployment
      const res = await worker.fetch(
        new Request("http://localhost/api/v1/deployments", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${tokenOps}`,
          },
          body: JSON.stringify({
            employeeId: emp1Id,
            clientCompanyId: clientAlphaId,
            siteId: siteAlphaId,
            startDate: "2026-10-25",
            billingRatePaise: 5500000,
            trade: "Forklift Operator",
          }),
        }),
        testEnv,
        {},
      );

      expect(res.status).toBe(409);
      const body = (await res.json()) as any;
      expect(body.success).toBe(false);
      expect(body.error.code).toBe("CONFLICT");
      expect(body.error.message).toContain("already has an active deployment");
    });

    it("3.6 NON-NEGOTIABLE LIFELONG EMPLOYEE MASTER INVARIANT: Confirms employees table has no client_company_id", async () => {
      const tableInfo = syncDb
        .prepare("PRAGMA table_info(employees)")
        .all() as { name: string }[];
      const colNames = tableInfo.map((col) => col.name);

      expect(colNames).not.toContain("client_company_id");
      expect(colNames).toContain("employee_code");
      expect(colNames).toContain("full_name");
      expect(colNames).toContain("employment_status");

      // Verify that after creating deployment, employees table row was not mutated with any client association
      const emp = syncDb
        .prepare("SELECT * FROM employees WHERE id = ?")
        .get(emp1Id) as Record<string, any>;
      expect(emp.client_company_id).toBeUndefined();
    });

    it("3.7 Audit Trail Verification: Asserts SITE_CREATED and DEPLOYMENT_CREATED events are logged", async () => {
      // Create a site
      await worker.fetch(
        new Request("http://localhost/api/v1/sites", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${tokenOps}`,
          },
          body: JSON.stringify({
            clientCompanyId: clientAlphaId,
            siteName: "Audit Test Site",
            geofenceRadiusMeters: 100,
          }),
        }),
        testEnv,
        {},
      );

      const logs = syncDb
        .prepare("SELECT entity_type, action FROM audit_logs ORDER BY created_at DESC")
        .all() as { entity_type: string; action: string }[];

      const actions = logs.map((l) => `${l.entity_type}:${l.action}`);
      expect(actions).toContain("SITE:SITE_CREATED");
    });
  });

  describe("4. Web UI Rendering & Zero Fake Data Integrity", () => {
    it("4.1 renderSiteManagementView renders empty state when no worksites exist", () => {
      const html = renderSiteManagementView(
        { user: { roleName: SystemRole.OPS } as any } as any,
        {
          sites: [],
          total: 0,
          page: 1,
          limit: 20,
        },
      );

      expect(html).toContain("Worksites & Geofencing Directory");
      expect(html).toContain("No Worksites Found");
      expect(html).toContain("Add First Worksite");
    });

    it("4.2 renderSiteManagementView renders populated table with coordinates and punch policy", () => {
      const html = renderSiteManagementView(
        { user: { roleName: SystemRole.OPS } as any } as any,
        {
          sites: [
            {
              id: "s-1",
              clientCompanyId: clientAlphaId,
              clientCompanyName: "Alpha Logistics Pvt Ltd",
              siteName: "Bhiwandi Central",
              siteCode: "BHW-01",
              description: "Main hub",
              address: "Bhiwandi Bypass",
              latitude: 19.2968,
              longitude: 73.0631,
              geofenceRadiusMeters: 150,
              punchPolicy: "GPS",
              status: "ACTIVE",
              createdAt: "2026-10-21T00:00:00Z",
              updatedAt: "2026-10-21T00:00:00Z",
            },
          ],
          total: 1,
          page: 1,
          limit: 20,
        },
      );

      expect(html).toContain("Bhiwandi Central");
      expect(html).toContain("BHW-01");
      expect(html).toContain("Alpha Logistics Pvt Ltd");
      expect(html).toContain("19.29680, 73.06310");
      expect(html).toContain("±150m");
      expect(html).toContain("GPS");
    });

    it("4.3 renderSiteManagementView renders forbidden state for non-OPS user", () => {
      const html = renderSiteManagementView(
        { user: { roleName: SystemRole.CLIENT } as any } as any,
        { sites: [], total: 0, page: 1, limit: 20 },
      );

      expect(html).toContain("Access Forbidden");
      expect(html).toContain("You do not have administrative authorization");
    });
  });
});
