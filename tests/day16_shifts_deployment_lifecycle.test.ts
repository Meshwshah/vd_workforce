import { describe, it, expect, beforeEach } from "vitest";
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import { D1Database } from "@vd/database";
import { SystemRole, calculateShiftWorkingDurationMinutes } from "@vd/shared";
import worker, {
  hashPassword,
  generateSessionToken,
  hashToken,
  Env,
} from "../apps/api/src/index";
import {
  renderShiftManagementView,
  renderCreateShiftModal,
} from "../apps/web/src/components/shifts";
import {
  renderDeploymentManagementView,
  renderAssignDeploymentModal,
} from "../apps/web/src/components/deployments";
import {
  renderEmployeeMasterView,
  renderEmployeeDossierModal,
} from "../apps/web/src/components/employees";

/**
 * Creates an in-memory SQLite database initialized with all migrations up to Day 16 (0011).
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

describe("Day 16: Work Shifts Master, Deployment Lifecycle & Employee Master Dossier", () => {
  let syncDb: DatabaseSync;
  let testEnv: Env;
  let tokenOps: string;
  let tokenClientAlpha: string;
  let tokenClientBeta: string;
  let clientAlphaId: string;
  let clientBetaId: string;
  let siteAlpha1Id: string;
  let siteAlpha2Id: string;
  let siteBeta1Id: string;
  let emp1Id: string;
  let emp2Id: string;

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

    // Seed sites
    siteAlpha1Id = "c0000000-0000-4000-8000-000000000001";
    siteAlpha2Id = "c0000000-0000-4000-8000-000000000002";
    siteBeta1Id = "c0000000-0000-4000-8000-000000000003";

    syncDb.exec(`
      INSERT INTO sites (id, client_company_id, site_name, site_code, address, latitude, longitude, geofence_radius_meters, punch_policy, status) VALUES
      ('${siteAlpha1Id}', '${clientAlphaId}', 'Alpha Hub Bhiwandi', 'ALP-BH-01', 'Warehouse 4, Bhiwandi', 19.2965, 73.0631, 150, 'GPS', 'ACTIVE'),
      ('${siteAlpha2Id}', '${clientAlphaId}', 'Alpha Hub Taloja', 'ALP-TL-02', 'MIDC Taloja', 19.0625, 73.1166, 200, 'GPS', 'ACTIVE'),
      ('${siteBeta1Id}', '${clientBetaId}', 'Beta Plant Chakan', 'BET-CH-01', 'Phase 2 Chakan MIDC, Pune', 18.7606, 73.8567, 100, 'GPS', 'ACTIVE');
    `);

    // Seed users
    const pwd = await hashPassword("Password@123");
    syncDb.exec(`
      INSERT INTO users (id, email, phone, password_hash, role_id, status, client_company_id) VALUES
      ('usr-ops', 'ops@vdworkforce.com', '9876543210', '${pwd}', 'r-ops', 'ACTIVE', NULL),
      ('usr-client-alpha', 'client@alpha.com', '9876543211', '${pwd}', 'r-client', 'ACTIVE', '${clientAlphaId}'),
      ('usr-client-beta', 'client@beta.com', '9876543212', '${pwd}', 'r-client', 'ACTIVE', '${clientBetaId}');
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

    // Seed Employees (Lifelong master: NO client_company_id)
    emp1Id = "e0000000-0000-4000-8000-000000000001";
    emp2Id = "e0000000-0000-4000-8000-000000000002";

    syncDb.exec(`
      INSERT INTO employees (
        id, employee_code, full_name, phone, email, date_of_birth, gender,
        qualification, trade, experience_years, aadhaar_reference, pan_reference,
        bank_account_number, bank_ifsc_code, bank_name, uan_reference, esic_reference,
        employment_status
      ) VALUES
      ('${emp1Id}', 'VDWF-2026-0001', 'Ramesh Kumar', '9876543210', 'ramesh@example.com', '1995-05-15', 'MALE',
       'Diploma Mechanical', 'Forklift Driver', 3, '123456789012', 'ABCDE1234F',
       '1234567890', 'SBIN0001234', 'State Bank of India', '100123456789', '31001234560001',
       'ACTIVE'),
      ('${emp2Id}', 'VDWF-2026-0002', 'Suresh Patel', '9876543211', 'suresh@example.com', '1992-08-20', 'MALE',
       'ITI Electrician', 'Electrician', 5, '987654321098', 'XYZPK9876L',
       '9876543210', 'HDFC0004321', 'HDFC Bank', '100987654321', '31009876540001',
       'ACTIVE');
    `);
  });

  // =========================================================================
  // SUITE 1: Work Shifts Master Engine & Multi-Tenant Scoping
  // =========================================================================
  describe("1. Work Shifts Master Engine & Multi-Tenant Scoping", () => {
    it("1.1 Ops can create a client-wide standard daytime shift with working duration computation", async () => {
      const shiftPayload = {
        clientCompanyId: clientAlphaId,
        siteId: null,
        shiftName: "General Day Shift",
        shiftCode: "GEN-D",
        startTime: "09:00",
        endTime: "18:00",
        graceTimeMinutes: 15,
        breakDurationMinutes: 60,
        status: "ACTIVE",
      };

      const req = new Request("http://localhost/api/v1/shifts", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${tokenOps}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(shiftPayload),
      });

      const res = await worker.fetch(req, testEnv);
      expect(res.status).toBe(201);
      const body = (await res.json()) as any;
      expect(body.success).toBe(true);
      expect(body.data.shiftName).toBe("General Day Shift");
      expect(body.data.isOvernight).toBe(false);
      expect(body.data.workingDurationMinutes).toBe(480); // 9h gross (540m) - 60m break = 480m (8h net)
    });

    it("1.2 Ops can create a site-specific overnight shift crossing midnight", async () => {
      const shiftPayload = {
        clientCompanyId: clientAlphaId,
        siteId: siteAlpha1Id,
        shiftName: "Bhiwandi Night Logistics Shift",
        shiftCode: "BHW-NIGHT",
        startTime: "22:00",
        endTime: "06:00",
        graceTimeMinutes: 10,
        breakDurationMinutes: 30,
        status: "ACTIVE",
      };

      const req = new Request("http://localhost/api/v1/shifts", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${tokenOps}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(shiftPayload),
      });

      const res = await worker.fetch(req, testEnv);
      expect(res.status).toBe(201);
      const body = (await res.json()) as any;
      expect(body.success).toBe(true);
      expect(body.data.isOvernight).toBe(true);
      expect(body.data.workingDurationMinutes).toBe(450); // 8h gross (480m) - 30m break = 450m (7.5h net)
      expect(body.data.siteId).toBe(siteAlpha1Id);
    });

    it("1.3 calculateShiftWorkingDurationMinutes utility handles daytime, overnight, and break durations correctly", () => {
      // Daytime standard: 09:00 to 18:00 (9 hours = 540 min), 60 min break = 480 min net
      const dayCalc = calculateShiftWorkingDurationMinutes("09:00", "18:00", 60);
      expect(dayCalc.isOvernight).toBe(false);
      expect(dayCalc.grossDurationMinutes).toBe(540);
      expect(dayCalc.workingDurationMinutes).toBe(480);

      // Overnight standard: 22:00 to 06:00 (8 hours = 480 min), 30 min break = 450 min net
      const nightCalc = calculateShiftWorkingDurationMinutes("22:00", "06:00", 30);
      expect(nightCalc.isOvernight).toBe(true);
      expect(nightCalc.grossDurationMinutes).toBe(480);
      expect(nightCalc.workingDurationMinutes).toBe(450);

      // Midnight to morning: 00:00 to 08:00 (8 hours = 480 min), 45 min break = 435 min net
      const midCalc = calculateShiftWorkingDurationMinutes("00:00", "08:00", 45);
      expect(midCalc.isOvernight).toBe(false);
      expect(midCalc.grossDurationMinutes).toBe(480);
      expect(midCalc.workingDurationMinutes).toBe(435);
    });

    it("1.4 Rejects shift when break duration exceeds gross shift duration", async () => {
      const shiftPayload = {
        clientCompanyId: clientAlphaId,
        shiftName: "Invalid Long Break Shift",
        startTime: "10:00",
        endTime: "14:00", // 4 hours = 240m
        breakDurationMinutes: 240, // break equals total duration
      };

      const req = new Request("http://localhost/api/v1/shifts", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${tokenOps}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(shiftPayload),
      });

      const res = await worker.fetch(req, testEnv);
      expect(res.status).toBe(400);
      const body = (await res.json()) as any;
      expect(body.success).toBe(false);
      expect(body.error.code).toBe("VALIDATION_ERROR");
    });

    it("1.5 Rejects shift when site does not belong to specified client company", async () => {
      const shiftPayload = {
        clientCompanyId: clientAlphaId,
        siteId: siteBeta1Id, // Belongs to clientBetaId!
        shiftName: "Cross Client Shift",
        startTime: "09:00",
        endTime: "18:00",
      };

      const req = new Request("http://localhost/api/v1/shifts", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${tokenOps}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(shiftPayload),
      });

      const res = await worker.fetch(req, testEnv);
      expect(res.status).toBe(400);
      const body = (await res.json()) as any;
      expect(body.success).toBe(false);
      expect(body.error.message).toContain("Cross-client mismatch");
    });

    it("1.6 Client user can list only their client company's shifts", async () => {
      // Seed shift for Alpha
      const shiftAlphaId = "d0000000-0000-4000-8000-000000000001";
      const shiftBetaId = "d0000000-0000-4000-8000-000000000002";

      syncDb.exec(`
        INSERT INTO shifts (id, client_company_id, shift_name, shift_code, start_time, end_time, break_duration_minutes, status) VALUES
        ('${shiftAlphaId}', '${clientAlphaId}', 'Alpha Day Shift', 'A-DAY', '08:00', '17:00', 60, 'ACTIVE'),
        ('${shiftBetaId}', '${clientBetaId}', 'Beta Night Shift', 'B-NIGHT', '20:00', '04:00', 30, 'ACTIVE');
      `);

      const req = new Request("http://localhost/api/v1/shifts", {
        headers: { Authorization: `Bearer ${tokenClientAlpha}` },
      });

      const res = await worker.fetch(req, testEnv);
      expect(res.status).toBe(200);
      const body = (await res.json()) as any;
      expect(body.success).toBe(true);
      expect(body.data.shifts.length).toBe(1);
      expect(body.data.shifts[0].id).toBe(shiftAlphaId);
    });

    it("1.7 Client user cannot view another client's shifts by ID (403 Forbidden)", async () => {
      const shiftBetaId = "d0000000-0000-4000-8000-000000000002";
      syncDb.exec(`
        INSERT INTO shifts (id, client_company_id, shift_name, start_time, end_time, status) VALUES
        ('${shiftBetaId}', '${clientBetaId}', 'Beta Plant Shift', '07:00', '15:30', 'ACTIVE');
      `);

      const req = new Request(`http://localhost/api/v1/shifts/${shiftBetaId}`, {
        headers: { Authorization: `Bearer ${tokenClientAlpha}` },
      });

      const res = await worker.fetch(req, testEnv);
      expect(res.status).toBe(403);
      const body = (await res.json()) as any;
      expect(body.success).toBe(false);
    });

    it("1.8 Sub-resource /api/v1/clients/:id/shifts enforces tenant security", async () => {
      const req = new Request(`http://localhost/api/v1/clients/${clientBetaId}/shifts`, {
        headers: { Authorization: `Bearer ${tokenClientAlpha}` },
      });

      const res = await worker.fetch(req, testEnv);
      expect(res.status).toBe(403);
    });

    it("1.9 Ops can update shift parameters and toggle status to INACTIVE with audit logging", async () => {
      const shiftId = "d0000000-0000-4000-8000-000000000005";
      syncDb.exec(`
        INSERT INTO shifts (id, client_company_id, shift_name, start_time, end_time, status) VALUES
        ('${shiftId}', '${clientAlphaId}', 'Original Shift', '09:00', '18:00', 'ACTIVE');
      `);

      const updateReq = new Request(`http://localhost/api/v1/shifts/${shiftId}`, {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${tokenOps}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          shiftName: "Updated Shift Name",
          graceTimeMinutes: 20,
        }),
      });

      const updateRes = await worker.fetch(updateReq, testEnv);
      expect(updateRes.status).toBe(200);
      const updateBody = (await updateRes.json()) as any;
      expect(updateBody.data.shiftName).toBe("Updated Shift Name");
      expect(updateBody.data.graceTimeMinutes).toBe(20);

      // Toggle status to INACTIVE
      const statusReq = new Request(`http://localhost/api/v1/shifts/${shiftId}/status`, {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${tokenOps}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ status: "INACTIVE" }),
      });

      const statusRes = await worker.fetch(statusReq, testEnv);
      expect(statusRes.status).toBe(200);
      const statusBody = (await statusRes.json()) as any;
      expect(statusBody.data.status).toBe("INACTIVE");

      // Verify audit logs exist
      const auditRows = syncDb
        .prepare("SELECT * FROM audit_logs WHERE entity_id = ?")
        .all(shiftId) as any[];
      expect(auditRows.length).toBeGreaterThanOrEqual(2);
    });
  });

  // =========================================================================
  // SUITE 2: Deployment Lifecycle Operations (Update, End, Transfer)
  // =========================================================================
  describe("2. Deployment Lifecycle Operations (Update, End, Transfer)", () => {
    let activeDepId: string;

    beforeEach(() => {
      activeDepId = "f0000000-0000-4000-8000-000000000001";
      syncDb.exec(`
        INSERT INTO deployments (
          id, employee_id, client_company_id, site_id, start_date,
          billing_rate_paise, billing_cycle, trade, status
        ) VALUES (
          '${activeDepId}', '${emp1Id}', '${clientAlphaId}', '${siteAlpha1Id}',
          '2026-03-01', 5000000, 'MONTHLY', 'Forklift Driver', 'ACTIVE'
        );
      `);
    });

    it("2.1 Ops can update permitted fields on an active deployment", async () => {
      const updatePayload = {
        trade: "Senior Forklift Operator",
        notes: "Assigned to High-Bay Rack Sector 4",
      };

      const req = new Request(`http://localhost/api/v1/deployments/${activeDepId}`, {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${tokenOps}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(updatePayload),
      });

      const res = await worker.fetch(req, testEnv);
      expect(res.status).toBe(200);
      const body = (await res.json()) as any;
      expect(body.success).toBe(true);
      expect(body.data.trade).toBe("Senior Forklift Operator");
      expect(body.data.notes).toBe("Assigned to High-Bay Rack Sector 4");
    });

    it("2.2 Rejects modifying a terminal deployment (COMPLETED / TERMINATED)", async () => {
      // Mark deployment as COMPLETED
      syncDb.exec(`
        UPDATE deployments SET status = 'COMPLETED', end_date = '2026-03-15'
        WHERE id = '${activeDepId}';
      `);

      const req = new Request(`http://localhost/api/v1/deployments/${activeDepId}`, {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${tokenOps}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ notes: "Attempt to update completed deployment" }),
      });

      const res = await worker.fetch(req, testEnv);
      expect(res.status).toBe(400);
      const body = (await res.json()) as any;
      expect(body.success).toBe(false);
      expect(body.error.message).toContain("terminal status 'COMPLETED'");
    });

    it("2.3 Ops can end an active deployment with completion date and reason", async () => {
      const endPayload = {
        endDate: "2026-03-20",
        reason: "Contract term fulfilled successfully",
        status: "COMPLETED",
      };

      const req = new Request(`http://localhost/api/v1/deployments/${activeDepId}/end`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${tokenOps}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(endPayload),
      });

      const res = await worker.fetch(req, testEnv);
      expect(res.status).toBe(200);
      const body = (await res.json()) as any;
      expect(body.success).toBe(true);
      expect(body.data.status).toBe("COMPLETED");
      expect(body.data.endDate).toBe("2026-03-20");

      // Verify audit log
      const auditLog = syncDb
        .prepare("SELECT * FROM audit_logs WHERE entity_id = ? AND action = 'DEPLOYMENT_ENDED'")
        .get(activeDepId) as any;
      expect(auditLog).toBeDefined();
    });

    it("2.4 Ops can transfer deployment to a new site/client, preserving history", async () => {
      // Transfer emp1 from Alpha Logistics (siteAlpha1Id) to Beta Manufacturing (siteBeta1Id)
      const transferPayload = {
        targetClientCompanyId: clientBetaId,
        targetSiteId: siteBeta1Id,
        effectiveDate: "2026-03-25",
        billingRatePaise: 6500000,
        billingCycle: "MONTHLY",
        trade: "Heavy Machinery Operator",
        notes: "Transferred from Alpha Bhiwandi to Beta Chakan",
      };

      const req = new Request(`http://localhost/api/v1/deployments/${activeDepId}/transfer`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${tokenOps}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(transferPayload),
      });

      const res = await worker.fetch(req, testEnv);
      expect(res.status).toBe(200);
      const body = (await res.json()) as any;
      expect(body.success).toBe(true);

      // Verify previous deployment is TRANSFERRED with endDate
      expect(body.data.previousDeployment.status).toBe("TRANSFERRED");
      expect(body.data.previousDeployment.endDate).toBe("2026-03-25");

      // Verify new deployment is ACTIVE with startDate
      expect(body.data.newDeployment.status).toBe("ACTIVE");
      expect(body.data.newDeployment.startDate).toBe("2026-03-25");
      expect(body.data.newDeployment.clientCompanyId).toBe(clientBetaId);
      expect(body.data.newDeployment.siteId).toBe(siteBeta1Id);
      expect(body.data.newDeployment.billingRatePaise).toBe(6500000);

      // Verify DB records
      const oldInDb = syncDb
        .prepare("SELECT status, end_date FROM deployments WHERE id = ?")
        .get(activeDepId) as any;
      expect(oldInDb.status).toBe("TRANSFERRED");
      expect(oldInDb.end_date).toBe("2026-03-25");

      const newInDb = syncDb
        .prepare("SELECT status, start_date, client_company_id FROM deployments WHERE id = ?")
        .get(body.data.newDeployment.id) as any;
      expect(newInDb.status).toBe("ACTIVE");
      expect(newInDb.client_company_id).toBe(clientBetaId);
    });

    it("2.5 Rejects transfer when target site does not belong to target client company", async () => {
      const transferPayload = {
        targetClientCompanyId: clientBetaId,
        targetSiteId: siteAlpha1Id, // Mismatch: belongs to Alpha, not Beta!
        effectiveDate: "2026-03-25",
      };

      const req = new Request(`http://localhost/api/v1/deployments/${activeDepId}/transfer`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${tokenOps}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(transferPayload),
      });

      const res = await worker.fetch(req, testEnv);
      expect(res.status).toBe(400);
      const body = (await res.json()) as any;
      expect(body.success).toBe(false);
      expect(body.error.message).toContain("Target worksite");
    });

    it("2.6 Rejects transfer when current deployment is not ACTIVE", async () => {
      // Mark current deployment as COMPLETED
      syncDb.exec(`
        UPDATE deployments SET status = 'COMPLETED', end_date = '2026-03-10'
        WHERE id = '${activeDepId}';
      `);

      const transferPayload = {
        targetClientCompanyId: clientAlphaId,
        targetSiteId: siteAlpha2Id,
        effectiveDate: "2026-03-15",
      };

      const req = new Request(`http://localhost/api/v1/deployments/${activeDepId}/transfer`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${tokenOps}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(transferPayload),
      });

      const res = await worker.fetch(req, testEnv);
      expect(res.status).toBe(400);
      const body = (await res.json()) as any;
      expect(body.success).toBe(false);
      expect(body.error.message).toContain("Only ACTIVE deployments can be transferred");
    });

    it("2.7 Ops can query deployments with filters and pagination", async () => {
      const req = new Request(
        `http://localhost/api/v1/deployments?clientCompanyId=${clientAlphaId}&status=ACTIVE`,
        {
          headers: { Authorization: `Bearer ${tokenOps}` },
        },
      );

      const res = await worker.fetch(req, testEnv);
      expect(res.status).toBe(200);
      const body = (await res.json()) as any;
      expect(body.success).toBe(true);
      expect(body.data.deployments.length).toBe(1);
      expect(body.data.deployments[0].clientCompanyId).toBe(clientAlphaId);
    });
  });

  // =========================================================================
  // SUITE 3: Lifelong Employee Master Invariant & Dossier
  // =========================================================================
  describe("3. Lifelong Employee Master Invariant & Dossier", () => {
    it("3.1 Invariant: PRAGMA table_info confirms employees table contains NO client_company_id", () => {
      const columns = syncDb
        .prepare("PRAGMA table_info(employees)")
        .all() as { name: string; type: string }[];

      const columnNames = columns.map((c) => c.name);
      expect(columnNames).not.toContain("client_company_id");
      expect(columnNames).not.toContain("client_id");
      expect(columnNames).not.toContain("site_id");
      expect(columnNames).not.toContain("shift_id");
      expect(columnNames).toContain("employee_code");
      expect(columnNames).toContain("full_name");
      expect(columnNames).toContain("trade");
    });

    it("3.2 Ops can list employees in Employee Master directory with trade and status filters", async () => {
      const req = new Request("http://localhost/api/v1/employees?trade=Forklift&status=ACTIVE", {
        headers: { Authorization: `Bearer ${tokenOps}` },
      });

      const res = await worker.fetch(req, testEnv);
      expect(res.status).toBe(200);
      const body = (await res.json()) as any;
      expect(body.success).toBe(true);
      expect(body.data.employees.length).toBe(1);
      expect(body.data.employees[0].trade).toBe("Forklift Driver");
      expect(body.data.employees[0].fullName).toBe("Ramesh Kumar");
    });

    it("3.3 Multi-client deployment timeline history shows full career progression across clients", async () => {
      // Create a 2-stage career history for emp1:
      // Stage 1: Alpha Logistics (TRANSFERRED)
      // Stage 2: Beta Manufacturing (ACTIVE)
      const dep1Id = "f0000000-0000-4000-8000-000000000010";
      const dep2Id = "f0000000-0000-4000-8000-000000000020";

      syncDb.exec(`
        INSERT INTO deployments (
          id, employee_id, client_company_id, site_id, start_date, end_date,
          billing_rate_paise, billing_cycle, trade, status, notes
        ) VALUES
        ('${dep1Id}', '${emp1Id}', '${clientAlphaId}', '${siteAlpha1Id}', '2025-10-01', '2026-01-31',
         4500000, 'MONTHLY', 'Junior Forklift', 'TRANSFERRED', 'Promoted and moved to Plant'),
        ('${dep2Id}', '${emp1Id}', '${clientBetaId}', '${siteBeta1Id}', '2026-02-01', NULL,
         6000000, 'MONTHLY', 'Lead Forklift Driver', 'ACTIVE', 'Current deployment at Beta Fab');
      `);

      const req = new Request(`http://localhost/api/v1/employees/${emp1Id}/deployments`, {
        headers: { Authorization: `Bearer ${tokenOps}` },
      });

      const res = await worker.fetch(req, testEnv);
      expect(res.status).toBe(200);
      const body = (await res.json()) as any;
      expect(body.success).toBe(true);
      expect(body.data.employee.id).toBe(emp1Id);
      expect(body.data.deployments.length).toBe(2);

      // Chronological ascending order
      expect(body.data.deployments[0].clientCompanyName).toBe("Alpha Logistics Pvt Ltd");
      expect(body.data.deployments[0].status).toBe("TRANSFERRED");
      expect(body.data.deployments[1].clientCompanyName).toBe("Beta Manufacturing Ltd");
      expect(body.data.deployments[1].status).toBe("ACTIVE");
    });

    it("3.4 Employee dossier retrieves profile and masks sensitive PII (Bank account)", async () => {
      const req = new Request(`http://localhost/api/v1/employees/${emp1Id}`, {
        headers: { Authorization: `Bearer ${tokenOps}` },
      });

      const res = await worker.fetch(req, testEnv);
      expect(res.status).toBe(200);
      const body = (await res.json()) as any;
      expect(body.success).toBe(true);
      const emp = body.data;

      expect(emp.fullName).toBe("Ramesh Kumar");
      expect(emp.employeeCode).toBe("VDWF-2026-0001");

      // Verify bank account is masked: raw is 1234567890 -> ends with 7890
      expect(emp.bankAccountNumber).toContain("7890");
      expect(emp.bankAccountNumber).toContain("XXXXXX");
      expect(emp.bankAccountNumber).not.toBe("1234567890");
    });

    it("3.5 Returns 404 for non-existent employee", async () => {
      const ghostId = "e0000000-0000-4000-8000-000000000999";
      const req = new Request(`http://localhost/api/v1/employees/${ghostId}`, {
        headers: { Authorization: `Bearer ${tokenOps}` },
      });

      const res = await worker.fetch(req, testEnv);
      expect(res.status).toBe(404);
      const body = (await res.json()) as any;
      expect(body.success).toBe(false);
    });
  });

  // =========================================================================
  // SUITE 4: Day 16 Web UI Views & Modals
  // =========================================================================
  describe("4. Day 16 Web UI Views & Modals", () => {
    it("4.1 renderShiftManagementView renders KPI summary, filters, and shifts directory", () => {
      const html = renderShiftManagementView(
        { user: { roleName: SystemRole.OPS } as any } as any,
        {
          shifts: [
            {
              id: "sh-1",
              clientCompanyId: clientAlphaId,
              clientCompanyName: "Alpha Logistics Pvt Ltd",
              siteId: siteAlpha1Id,
              siteName: "Bhiwandi Central",
              shiftName: "Morning Logistics Shift",
              shiftCode: "MOR-01",
              startTime: "06:00",
              endTime: "14:30",
              isOvernight: false,
              grossDurationMinutes: 510,
              breakDurationMinutes: 30,
              workingDurationMinutes: 480,
              graceTimeMinutes: 15,
              status: "ACTIVE",
              createdAt: "2026-03-01T10:00:00Z",
              updatedAt: "2026-03-01T10:00:00Z",
            },
            {
              id: "sh-2",
              clientCompanyId: clientBetaId,
              clientCompanyName: "Beta Manufacturing Ltd",
              siteId: null,
              siteName: null,
              shiftName: "Plant Overnight Shift",
              shiftCode: "PLT-NIGHT",
              startTime: "22:00",
              endTime: "06:00",
              isOvernight: true,
              grossDurationMinutes: 480,
              breakDurationMinutes: 30,
              workingDurationMinutes: 450,
              graceTimeMinutes: 10,
              status: "ACTIVE",
              createdAt: "2026-03-01T10:00:00Z",
              updatedAt: "2026-03-01T10:00:00Z",
            },
          ],
          total: 2,
          page: 1,
          limit: 20,
        },
      );

      expect(html).toContain("Work Shifts Master");
      expect(html).toContain("Morning Logistics Shift");
      expect(html).toContain("Plant Overnight Shift");
      expect(html).toContain("🌙 Overnight");
      expect(html).toContain("Configured Shifts");
      expect(html).toContain("Overnight Shifts");
    });

    it("4.2 renderCreateShiftModal renders start/end time, overnight calculation hints, and dropdowns", () => {
      const html = renderCreateShiftModal([
        { id: clientAlphaId, name: "Alpha Logistics Pvt Ltd" },
      ]);

      expect(html).toContain("Create New Work Shift");
      expect(html).toContain("vd-shift-start-time");
      expect(html).toContain("vd-shift-end-time");
      expect(html).toContain("vd-shift-break-duration");
      expect(html).toContain("Alpha Logistics Pvt Ltd");
      expect(html).toContain("Client-Wide");
    });

    it("4.3 renderDeploymentManagementView renders lifecycle badges, action triggers, and filters", () => {
      const html = renderDeploymentManagementView(
        { user: { roleName: SystemRole.OPS } as any } as any,
        {
          deployments: [
            {
              id: "d-1",
              employeeId: emp1Id,
              employeeCode: "VDWF-2026-0001",
              employeeName: "Ramesh Kumar",
              employeePhone: "9876543210",
              clientCompanyId: clientAlphaId,
              clientCompanyName: "Alpha Logistics Pvt Ltd",
              siteId: siteAlpha1Id,
              siteName: "Bhiwandi Central",
              shiftId: null,
              shiftName: null,
              startDate: "2026-03-01",
              endDate: null,
              billingRatePaise: 5000000,
              billingCycle: "MONTHLY",
              trade: "Forklift Driver",
              status: "ACTIVE",
              notes: "Main warehouse duty",
              createdAt: "2026-03-01T00:00:00Z",
              updatedAt: "2026-03-01T00:00:00Z",
            },
            {
              id: "d-2",
              employeeId: emp2Id,
              employeeCode: "VDWF-2026-0002",
              employeeName: "Suresh Patel",
              employeePhone: "9876543211",
              clientCompanyId: clientBetaId,
              clientCompanyName: "Beta Manufacturing Ltd",
              siteId: siteBeta1Id,
              siteName: "Chakan Plant",
              shiftId: null,
              shiftName: null,
              startDate: "2026-01-01",
              endDate: "2026-02-28",
              billingRatePaise: 6500000,
              billingCycle: "MONTHLY",
              trade: "Electrician",
              status: "TRANSFERRED",
              notes: "Transferred to Alpha",
              createdAt: "2026-01-01T00:00:00Z",
              updatedAt: "2026-02-28T00:00:00Z",
            },
          ],
          total: 2,
          page: 1,
          limit: 20,
        },
      );

      expect(html).toContain("Workforce Deployments Engine");
      expect(html).toContain("Ramesh Kumar");
      expect(html).toContain("Suresh Patel");
      expect(html).toContain("Active Workers");
      expect(html).toContain("Assign Worker Deployment");
      expect(html).toContain("🛑 End");
      expect(html).toContain("🔄 Transfer");
    });

    it("4.4 renderAssignDeploymentModal renders client, site, employee, and billing rate inputs", () => {
      const html = renderAssignDeploymentModal(
        [{ id: emp1Id, employeeCode: "VDWF-2026-0001", name: "Ramesh Kumar", trade: "Forklift Driver" }],
        [{ id: clientAlphaId, name: "Alpha Logistics Pvt Ltd" }],
      );

      expect(html).toContain("Assign Worker Deployment");
      expect(html).toContain("VDWF-2026-0001 - Ramesh Kumar (Forklift Driver)");
      expect(html).toContain("Alpha Logistics Pvt Ltd");
      expect(html).toContain("Billable Rate (in Rupees)");
      expect(html).toContain("Billing Cycle");
    });

    it("4.5 renderEmployeeMasterView renders employee master directory with trade and dossier actions", () => {
      const html = renderEmployeeMasterView(
        { user: { roleName: SystemRole.OPS } as any } as any,
        {
          employees: [
            {
              id: emp1Id,
              employeeCode: "VDWF-2026-0001",
              candidateId: null,
              fullName: "Ramesh Kumar",
              phone: "9876543210",
              email: "ramesh@example.com",
              dateOfBirth: "1995-05-15",
              gender: "MALE",
              address: "Thane West",
              qualification: "Diploma Mechanical",
              trade: "Forklift Driver",
              experienceYears: 3,
              aadhaarReference: "123456789012",
              panReference: "ABCDE1234F",
              bankAccountNumber: "******7890",
              bankIfscCode: "SBIN0001234",
              bankName: "State Bank of India",
              uanReference: "100123456789",
              esicReference: "31001234560001",
              employmentStatus: "ACTIVE",
              currentDeployment: null,
              createdAt: "2026-03-01T00:00:00Z",
              updatedAt: "2026-03-01T00:00:00Z",
            },
          ],
          total: 1,
          page: 1,
          limit: 20,
        },
      );

      expect(html).toContain("Employee Master Directory");
      expect(html).toContain("Ramesh Kumar");
      expect(html).toContain("VDWF-2026-0001");
      expect(html).toContain("Forklift Driver");
      expect(html).toContain("Dossier");
      expect(html).toContain("Timeline");
    });

    it("4.6 renderEmployeeDossierModal renders masked PII and multi-client employment history timeline", () => {
      const html = renderEmployeeDossierModal(
        {
          id: emp1Id,
          employeeCode: "VDWF-2026-0001",
          candidateId: null,
          fullName: "Ramesh Kumar",
          phone: "9876543210",
          email: "ramesh@example.com",
          dateOfBirth: "1995-05-15",
          gender: "MALE",
          address: "Thane West",
          qualification: "Diploma Mechanical",
          trade: "Forklift Driver",
          experienceYears: 3,
          aadhaarReference: "123456789012",
          panReference: "ABCDE1234F",
          bankAccountNumber: "******7890",
          bankIfscCode: "SBIN0001234",
          bankName: "State Bank of India",
          uanReference: "100123456789",
          esicReference: "31001234560001",
          employmentStatus: "ACTIVE",
          currentDeployment: null,
          createdAt: "2026-03-01T00:00:00Z",
          updatedAt: "2026-03-01T00:00:00Z",
        },
        [
          {
            id: "d-1",
            employeeId: emp1Id,
            clientCompanyId: clientAlphaId,
            clientCompanyName: "Alpha Logistics Pvt Ltd",
            siteId: siteAlpha1Id,
            siteName: "Bhiwandi Central",
            shiftId: null,
            shiftName: "Day Shift",
            startDate: "2025-06-01",
            endDate: "2025-12-31",
            billingRatePaise: 4500000,
            billingCycle: "MONTHLY",
            trade: "Forklift Operator",
            status: "COMPLETED",
            notes: "Contract successfully completed",
            createdAt: "2025-06-01T00:00:00Z",
            updatedAt: "2025-12-31T00:00:00Z",
          },
          {
            id: "d-2",
            employeeId: emp1Id,
            clientCompanyId: clientBetaId,
            clientCompanyName: "Beta Manufacturing Ltd",
            siteId: siteBeta1Id,
            siteName: "Chakan Plant",
            shiftId: null,
            shiftName: "Night Shift",
            startDate: "2026-01-01",
            endDate: null,
            billingRatePaise: 5500000,
            billingCycle: "MONTHLY",
            trade: "Senior Forklift Operator",
            status: "ACTIVE",
            notes: "Current client assignment",
            createdAt: "2026-01-01T00:00:00Z",
            updatedAt: "2026-01-01T00:00:00Z",
          },
        ],
      );

      expect(html).toContain("Employee Master Profile & History");
      expect(html).toContain("Ramesh Kumar");
      expect(html).toContain("VDWF-2026-0001");
      // Masked Aadhaar: XXXX-XXXX-9012
      expect(html).toContain("XXXX-XXXX-9012");
      // Masked PAN: XXXXX1234F
      expect(html).toContain("XXXXX1234F");
      // Masked Bank: XXXXXX7890
      expect(html).toContain("XXXXXX7890");
      // Multi-client timeline
      expect(html).toContain("Alpha Logistics Pvt Ltd");
      expect(html).toContain("Beta Manufacturing Ltd");
      expect(html).toContain("Chakan Plant");
      expect(html).toContain("Bhiwandi Central");
    });
  });

  // =========================================================================
  // SUITE 5: Security, RBAC & Audit Verification
  // =========================================================================
  describe("5. Security, RBAC & Audit Verification", () => {
    it("5.1 Unauthenticated requests to shifts, deployments, and employees return 401", async () => {
      const shiftRes = await worker.fetch(new Request("http://localhost/api/v1/shifts"), testEnv);
      expect(shiftRes.status).toBe(401);

      const depRes = await worker.fetch(new Request("http://localhost/api/v1/deployments"), testEnv);
      expect(depRes.status).toBe(401);

      const empRes = await worker.fetch(new Request("http://localhost/api/v1/employees"), testEnv);
      expect(empRes.status).toBe(401);
    });

    it("5.2 Client user cannot create shifts for another client company (403 Forbidden)", async () => {
      const req = new Request("http://localhost/api/v1/shifts", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${tokenClientAlpha}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          clientCompanyId: clientBetaId, // Alpha user trying to create shift for Beta!
          shiftName: "Unauthorized Shift",
          startTime: "09:00",
          endTime: "18:00",
        }),
      });

      const res = await worker.fetch(req, testEnv);
      expect(res.status).toBe(403);
    });

    it("5.3 Client user cannot transfer deployment (403 Forbidden - strictly OPS permission)", async () => {
      const depId = "f0000000-0000-4000-8000-000000000099";
      syncDb.exec(`
        INSERT INTO deployments (
          id, employee_id, client_company_id, site_id, start_date,
          billing_rate_paise, billing_cycle, trade, status
        ) VALUES (
          '${depId}', '${emp1Id}', '${clientAlphaId}', '${siteAlpha1Id}',
          '2026-03-01', 5000000, 'MONTHLY', 'Forklift Driver', 'ACTIVE'
        );
      `);

      const req = new Request(`http://localhost/api/v1/deployments/${depId}/transfer`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${tokenClientAlpha}`, // Client user
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          targetClientCompanyId: clientAlphaId,
          targetSiteId: siteAlpha2Id,
          effectiveDate: "2026-03-20",
        }),
      });

      const res = await worker.fetch(req, testEnv);
      expect(res.status).toBe(403);
    });

    it("5.4 Audit logs are written for shift and deployment operations", async () => {
      // Create shift as OPS
      const shiftRes = await worker.fetch(
        new Request("http://localhost/api/v1/shifts", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${tokenOps}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            clientCompanyId: clientAlphaId,
            shiftName: "Audited Morning Shift",
            startTime: "07:00",
            endTime: "15:30",
          }),
        }),
        testEnv,
      );
      expect(shiftRes.status).toBe(201);
      const shiftBody = (await shiftRes.json()) as any;

      const shiftAudit = syncDb
        .prepare("SELECT * FROM audit_logs WHERE entity_id = ? AND action = 'SHIFT_CREATED'")
        .get(shiftBody.data.id) as any;
      expect(shiftAudit).toBeDefined();
      expect(shiftAudit.actor_user_id).toBe("usr-ops");
    });
  });
});
