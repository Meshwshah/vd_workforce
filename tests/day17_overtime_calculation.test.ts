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
import { OvertimeService, MIN_OVERTIME_THRESHOLD_MINUTES } from "../apps/api/src/services/overtime.service";
import {
  renderOvertimeManagementView,
  renderCalculateOvertimeModal,
} from "../apps/web/src/components/overtime";

/**
 * Creates an in-memory SQLite database initialized with all migrations up to Day 17 (0012).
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
      };
    },
    async batch(statements: any[]) {
      const results = [];
      for (const s of statements) {
        results.push(await s.run());
      }
      return results;
    },
    async exec(query: string) {
      syncDb.exec(query);
      return { count: 0, duration: 0 };
    },
  } as unknown as D1Database;

  return { syncDb, d1 };
}

describe("Day 17: Overtime Calculation Engine & Eligibility Rules", () => {
  let syncDb: DatabaseSync;
  let d1: D1Database;
  let env: Env;

  // Session Tokens
  const opsToken = "ops-ot-admin-token-secret-uuid";
  const clientAToken = "client-a-manager-token-uuid";
  const clientBToken = "client-b-manager-token-uuid";
  const employeeToken = "field-worker-session-token-uuid";

  // IDs
  const clientAId = "00000000-0000-4000-8000-000000000101";
  const clientBId = "00000000-0000-4000-8000-000000000102";
  const siteA1Id = "00000000-0000-4000-8000-000000000201";
  const shiftDayId = "00000000-0000-4000-8000-000000000301";
  const shiftNightId = "00000000-0000-4000-8000-000000000302";
  const empActiveId = "00000000-0000-4000-8000-000000000401";
  const empTerminatedId = "00000000-0000-4000-8000-000000000402";
  const deploymentAId = "00000000-0000-4000-8000-000000000501";
  const attendanceRecordId = "00000000-0000-4000-8000-000000000601";
  const testDate = "2026-10-15";

  beforeEach(async () => {
    const dbSetup = setupTestDb();
    syncDb = dbSetup.syncDb;
    d1 = dbSetup.d1;

    env = {
      DB: d1,
      ENVIRONMENT: "development",
      API_VERSION: "v1",
    };

    // 1. Roles
    syncDb.exec(`
      INSERT INTO roles (id, name, description) VALUES
      ('role-ops', 'OPS', 'Operations Admin'),
      ('role-client', 'CLIENT', 'Client Representative'),
      ('role-employee', 'EMPLOYEE', 'Field Worker');
    `);

    // 2. Clients
    syncDb.exec(`
      INSERT INTO client_companies (id, company_name, billing_address, billing_rate_paise, status) VALUES
      ('${clientAId}', 'Tata Precision Ltd', 'Sanand Industrial Estate', 2850000, 'ACTIVE'),
      ('${clientBId}', 'Bajaj Automotive', 'Chakan MIDC Phase 3', 2400000, 'ACTIVE');
    `);

    // 3. Users
    syncDb.exec(`
      INSERT INTO users (id, email, phone, password_hash, role_id, client_company_id, status) VALUES
      ('usr-ops', 'ops.admin@vdworkforce.com', '9876543210', 'hash', 'role-ops', NULL, 'ACTIVE'),
      ('usr-client-a', 'manager@client-a.com', '9876543211', 'hash', 'role-client', '${clientAId}', 'ACTIVE'),
      ('usr-client-b', 'manager@client-b.com', '9876543212', 'hash', 'role-client', '${clientBId}', 'ACTIVE'),
      ('usr-emp', 'worker@field.com', '9876543213', 'hash', 'role-employee', NULL, 'ACTIVE');
    `);

    // 4. Sessions
    const opsHash = await hashToken(opsToken);
    const clientAHash = await hashToken(clientAToken);
    const clientBHash = await hashToken(clientBToken);
    const employeeHash = await hashToken(employeeToken);

    syncDb.exec(`
      INSERT INTO user_sessions (id, user_id, token_hash, expires_at) VALUES
      ('sess-ops', 'usr-ops', '${opsHash}', '2030-01-01T00:00:00Z'),
      ('sess-client-a', 'usr-client-a', '${clientAHash}', '2030-01-01T00:00:00Z'),
      ('sess-client-b', 'usr-client-b', '${clientBHash}', '2030-01-01T00:00:00Z'),
      ('sess-emp', 'usr-emp', '${employeeHash}', '2030-01-01T00:00:00Z');
    `);

    // 5. Sites
    syncDb.exec(`
      INSERT INTO sites (id, client_company_id, site_name, site_code, geofence_radius_meters, punch_policy, status) VALUES
      ('${siteA1Id}', '${clientAId}', 'Sanand Machine Plant 1', 'TATA-SND-01', 300, 'GPS', 'ACTIVE');
    `);

    // 6. Shifts (Daytime: 08:00 - 17:00 with 60m break = 480m net; Overnight: 22:00 - 06:30 with 45m break = 465m net)
    syncDb.exec(`
      INSERT INTO shifts (id, client_company_id, site_id, shift_name, shift_code, start_time, end_time, break_duration_minutes, grace_time_minutes, status) VALUES
      ('${shiftDayId}', '${clientAId}', '${siteA1Id}', 'General Day Shift', 'DAY-01', '08:00', '17:00', 60, 15, 'ACTIVE'),
      ('${shiftNightId}', '${clientAId}', '${siteA1Id}', 'Night Shift C (Overnight)', 'NGT-01', '22:00', '06:30', 45, 15, 'ACTIVE');
    `);

    // 7. Employees (Verify Lifelong Master rule: zero client_company_id in employees table)
    syncDb.exec(`
      INSERT INTO employees (id, employee_code, full_name, phone, trade, experience_years, employment_status) VALUES
      ('${empActiveId}', 'VDWF-2026-0042', 'Anand Verma', '9876543210', 'CNC Operator', 4, 'ACTIVE'),
      ('${empTerminatedId}', 'VDWF-2026-0099', 'Ex Worker', '9876543299', 'Helper', 1, 'TERMINATED');
    `);

    // 8. Deployments
    syncDb.exec(`
      INSERT INTO deployments (id, employee_id, client_company_id, site_id, shift_id, start_date, billing_rate_paise, billing_cycle, trade, status) VALUES
      ('${deploymentAId}', '${empActiveId}', '${clientAId}', '${siteA1Id}', '${shiftDayId}', '2026-01-01', 2850000, 'MONTHLY', 'CNC Operator', 'ACTIVE');
    `);

    // 9. Attendance Record (630 total worked minutes: 480 net scheduled + 150 minutes overtime)
    syncDb.exec(`
      INSERT INTO attendance_records (id, employee_id, deployment_id, site_id, attendance_date, status, total_work_minutes) VALUES
      ('${attendanceRecordId}', '${empActiveId}', '${deploymentAId}', '${siteA1Id}', '${testDate}', 'PRESENT', 630);
    `);
  });

  // ============================================================================
  // 1. PURE ENGINE UNIT TESTS
  // ============================================================================

  describe("1. Pure Overtime Calculation Engine", () => {
    it("1.1 Calculates standard daytime overtime exceeding threshold", () => {
      // 480m scheduled, 630m worked -> 150m excess -> 2.50 hours eligible OT
      // Hourly rate: 12000 paise (₹120/hr), 2.0x multiplier -> 60000 paise (₹600)
      const result = OvertimeService.calculateOvertime({
        actualWorkMinutes: 630,
        scheduledMinutes: 480,
        breakDurationMinutes: 60,
        hourlyRatePaise: 12000,
        rateMultiplier: 2.0,
      });

      expect(result.isEligible).toBe(true);
      expect(result.rawExcessMinutes).toBe(150);
      expect(result.eligibleOtMinutes).toBe(150);
      expect(result.otHours).toBe(2.5);
      expect(result.hourlyRatePaise).toBe(12000);
      expect(result.rateMultiplier).toBe(2.0);
      expect(result.estimatedPayPaise).toBe(60000); // 2.5 * 12000 * 2 = 60,000 paise
      expect(result.ruleApplied).toBe("STANDARD_FACTORIES_ACT_2X_OVERTIME");
    });

    it("1.2 Disqualifies excess work below the minimum 30-minute threshold", () => {
      // 480m scheduled, 500m worked -> 20m excess (below 30m threshold) -> 0 OT
      const result = OvertimeService.calculateOvertime({
        actualWorkMinutes: 500,
        scheduledMinutes: 480,
        hourlyRatePaise: 15000,
      });

      expect(result.isEligible).toBe(false);
      expect(result.rawExcessMinutes).toBe(20);
      expect(result.eligibleOtMinutes).toBe(0);
      expect(result.otHours).toBe(0);
      expect(result.estimatedPayPaise).toBe(0);
      expect(result.ruleApplied).toBe("BELOW_THRESHOLD_RULE");
    });

    it("1.3 Qualifies work at exactly the 30-minute threshold", () => {
      // 480m scheduled, 510m worked -> 30m excess -> 0.50 hours eligible OT
      const result = OvertimeService.calculateOvertime({
        actualWorkMinutes: 510,
        scheduledMinutes: 480,
        hourlyRatePaise: 10000,
        rateMultiplier: 2.0,
      });

      expect(result.isEligible).toBe(true);
      expect(result.rawExcessMinutes).toBe(30);
      expect(result.eligibleOtMinutes).toBe(30);
      expect(result.otHours).toBe(0.5);
      expect(result.estimatedPayPaise).toBe(10000); // 0.5 * 10000 * 2 = 10,000 paise
    });

    it("1.4 Applies 15-minute block rounding down policy", () => {
      // 480m scheduled, 535m worked -> 55m excess -> rounded down to 45m (3 blocks of 15m) -> 0.75 hrs
      const result = OvertimeService.calculateOvertime({
        actualWorkMinutes: 535,
        scheduledMinutes: 480,
        hourlyRatePaise: 20000,
        rateMultiplier: 2.0,
      });

      expect(result.isEligible).toBe(true);
      expect(result.rawExcessMinutes).toBe(55);
      expect(result.eligibleOtMinutes).toBe(45);
      expect(result.otHours).toBe(0.75);
      expect(result.estimatedPayPaise).toBe(30000); // 0.75 * 20000 * 2 = 30,000 paise
    });

    it("1.5 Computes overnight shift overtime correctly", () => {
      // Overnight scheduled: 465m net. Worked: 585m -> 120m excess -> 2.0 hours OT
      const result = OvertimeService.calculateOvertime({
        actualWorkMinutes: 585,
        scheduledMinutes: 465,
        hourlyRatePaise: 15000,
        rateMultiplier: 2.0,
      });

      expect(result.isEligible).toBe(true);
      expect(result.rawExcessMinutes).toBe(120);
      expect(result.eligibleOtMinutes).toBe(120);
      expect(result.otHours).toBe(2.0);
      expect(result.estimatedPayPaise).toBe(60000);
    });

    it("1.6 Guaranteed integer paise calculation without floating-point drift", () => {
      // Rate: 13,333 paise, 1.5 hours OT, 2.0x multiplier
      const result = OvertimeService.calculateOvertime({
        actualWorkMinutes: 570,
        scheduledMinutes: 480,
        hourlyRatePaise: 13333,
        rateMultiplier: 2.0,
      });

      expect(Number.isInteger(result.estimatedPayPaise)).toBe(true);
      expect(result.estimatedPayPaise).toBe(39999); // (90 / 60) * 13333 * 2 = 39,999 paise
    });
  });

  // ============================================================================
  // 2. API ENDPOINT & SERVICE INTEGRATION TESTS
  // ============================================================================

  describe("2. Overtime Calculation API (POST /api/v1/overtime/calculate)", () => {
    it("2.1 Successfully computes and records overtime for active employee attendance", async () => {
      const req = new Request("http://localhost/api/v1/overtime/calculate", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${opsToken}`,
        },
        body: JSON.stringify({
          employeeId: empActiveId,
          attendanceRecordId,
          overtimeDate: testDate,
          actualWorkMinutes: 630,
        }),
      });

      const res = await worker.fetch(req, env);
      expect(res.status).toBe(200);

      const json = (await res.json()) as any;
      expect(json.success).toBe(true);
      expect(json.data.breakdown.isEligible).toBe(true);
      expect(json.data.breakdown.otHours).toBe(2.5);

      const otRecord = json.data.overtimeRequest;
      expect(otRecord).toBeDefined();
      expect(otRecord.employeeId).toBe(empActiveId);
      expect(otRecord.clientCompanyId).toBe(clientAId);
      expect(otRecord.status).toBe("PENDING");
      expect(otRecord.otHours).toBe(2.5);

      // Verify hourly rate auto-derived from monthly billing rate (2,850,000 / (26 * 8) = 13,702 paise)
      expect(otRecord.hourlyRatePaise).toBe(13702);
      expect(otRecord.estimatedPayPaise).toBe(68510); // 2.5 * 13702 * 2 = 68,510 paise
    });

    it("2.2 Idempotent recalculation updates existing record without creating duplicate rows", async () => {
      // First calculation
      const req1 = new Request("http://localhost/api/v1/overtime/calculate", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${opsToken}`,
        },
        body: JSON.stringify({
          employeeId: empActiveId,
          attendanceRecordId,
          overtimeDate: testDate,
          actualWorkMinutes: 630, // 2.5 hrs OT
        }),
      });
      await worker.fetch(req1, env);

      // Recalculation with corrected worked minutes (e.g. supervisor adjusted to 690m = 3.5 hrs OT)
      const req2 = new Request("http://localhost/api/v1/overtime/calculate", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${opsToken}`,
        },
        body: JSON.stringify({
          employeeId: empActiveId,
          attendanceRecordId,
          overtimeDate: testDate,
          actualWorkMinutes: 690,
          notes: "Adjusted after supervisor floor reconciliation",
        }),
      });
      const res2 = await worker.fetch(req2, env);
      expect(res2.status).toBe(200);

      const json2 = (await res2.json()) as any;
      expect(json2.data.overtimeRequest.otHours).toBe(3.5);

      // Verify DB row count: Exactly 1 record in overtime_requests
      const countRow = syncDb.prepare("SELECT count(*) as count FROM overtime_requests").get() as any;
      expect(countRow.count).toBe(1);

      // Verify audit trail logged OVERTIME_RECALCULATED
      const auditRows = syncDb
        .prepare("SELECT action FROM audit_logs WHERE entity_type = 'OVERTIME' ORDER BY created_at DESC")
        .all() as any[];
      expect(auditRows.some((a) => a.action === "OVERTIME_RECALCULATED")).toBe(true);
    });

    it("2.3 Rejects overtime calculation for terminated or resigned employee", async () => {
      const req = new Request("http://localhost/api/v1/overtime/calculate", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${opsToken}`,
        },
        body: JSON.stringify({
          employeeId: empTerminatedId,
          overtimeDate: testDate,
          actualWorkMinutes: 600,
        }),
      });

      const res = await worker.fetch(req, env);
      expect(res.status).toBe(400);

      const json = (await res.json()) as any;
      expect(json.success).toBe(false);
      expect(json.error.message).toContain("terminated employee");
    });

    it("2.4 Rejects overtime calculation when worker has no active deployment on that date", async () => {
      const req = new Request("http://localhost/api/v1/overtime/calculate", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${opsToken}`,
        },
        body: JSON.stringify({
          employeeId: empActiveId,
          overtimeDate: "2024-01-01", // Prior to deployment start date (2026-01-01)
          actualWorkMinutes: 600,
        }),
      });

      const res = await worker.fetch(req, env);
      expect(res.status).toBe(400);

      const json = (await res.json()) as any;
      expect(json.success).toBe(false);
      expect(json.error.message).toContain("no active deployment");
    });

    it("2.5 Rejects overtime calculation when worked minutes are zero or missing", async () => {
      const req = new Request("http://localhost/api/v1/overtime/calculate", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${opsToken}`,
        },
        body: JSON.stringify({
          employeeId: empActiveId,
          attendanceRecordId,
          overtimeDate: testDate,
          actualWorkMinutes: 0,
        }),
      });

      const res = await worker.fetch(req, env);
      expect(res.status).toBe(400);

      const json = (await res.json()) as any;
      expect(json.success).toBe(false);
      expect(json.error.message).toContain("zero or missing worked minutes");
    });
  });

  // ============================================================================
  // 3. MULTI-TENANT QUERY & IDOR PROTECTION
  // ============================================================================

  describe("3. Multi-Tenant Overtime Queries & IDOR Defense", () => {
    let testOtId: string;

    beforeEach(async () => {
      // Seed an overtime request for Client A
      const calcReq = new Request("http://localhost/api/v1/overtime/calculate", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${opsToken}`,
        },
        body: JSON.stringify({
          employeeId: empActiveId,
          attendanceRecordId,
          overtimeDate: testDate,
          actualWorkMinutes: 630,
        }),
      });
      const calcRes = await worker.fetch(calcReq, env);
      const json = (await calcRes.json()) as any;
      testOtId = json.data.overtimeRequest.id;
    });

    it("3.1 Client A can view their own overtime claims via GET /api/v1/overtime", async () => {
      const req = new Request("http://localhost/api/v1/overtime", {
        method: "GET",
        headers: {
          Authorization: `Bearer ${clientAToken}`,
        },
      });

      const res = await worker.fetch(req, env);
      expect(res.status).toBe(200);

      const json = (await res.json()) as any;
      expect(json.success).toBe(true);
      expect(json.data.overtimeRequests.length).toBe(1);
      expect(json.data.overtimeRequests[0].id).toBe(testOtId);
      expect(json.data.overtimeRequests[0].clientCompanyId).toBe(clientAId);
    });

    it("3.2 Client B cannot see Client A's overtime records in directory list", async () => {
      const req = new Request("http://localhost/api/v1/overtime", {
        method: "GET",
        headers: {
          Authorization: `Bearer ${clientBToken}`,
        },
      });

      const res = await worker.fetch(req, env);
      expect(res.status).toBe(200);

      const json = (await res.json()) as any;
      expect(json.success).toBe(true);
      expect(json.data.overtimeRequests.length).toBe(0); // Scoped strictly to Client B
    });

    it("3.3 Cross-tenant IDOR defense: Client B cannot inspect Client A's overtime by ID", async () => {
      const req = new Request(`http://localhost/api/v1/overtime/${testOtId}`, {
        method: "GET",
        headers: {
          Authorization: `Bearer ${clientBToken}`,
        },
      });

      const res = await worker.fetch(req, env);
      expect(res.status).toBe(403);

      const json = (await res.json()) as any;
      expect(json.success).toBe(false);
      expect(json.error.message).toContain("another client");
    });

    it("3.4 Scoped Summary Endpoint aggregates accurate metrics per tenant", async () => {
      const req = new Request("http://localhost/api/v1/overtime/summary", {
        method: "GET",
        headers: {
          Authorization: `Bearer ${clientAToken}`,
        },
      });

      const res = await worker.fetch(req, env);
      expect(res.status).toBe(200);

      const json = (await res.json()) as any;
      expect(json.success).toBe(true);
      expect(json.data.totalRequests).toBe(1);
      expect(json.data.pendingCount).toBe(1);
      expect(json.data.approvedCount).toBe(0);
    });
  });

  // ============================================================================
  // 4. ROLE-BASED ACCESS CONTROL (RBAC) DEFENSE
  // ============================================================================

  describe("4. RBAC & Security Boundary Enforcement", () => {
    it("4.1 Rejects unauthenticated requests with HTTP 401", async () => {
      const req = new Request("http://localhost/api/v1/overtime", {
        method: "GET",
      });
      const res = await worker.fetch(req, env);
      expect(res.status).toBe(401);
    });

    it("4.2 Rejects non-OPS role attempting to trigger overtime calculation with HTTP 403", async () => {
      const req = new Request("http://localhost/api/v1/overtime/calculate", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${clientAToken}`,
        },
        body: JSON.stringify({
          employeeId: empActiveId,
          overtimeDate: testDate,
          actualWorkMinutes: 600,
        }),
      });

      const res = await worker.fetch(req, env);
      expect(res.status).toBe(403);
    });

    it("4.3 Rejects field employee attempting to inspect overtime register with HTTP 403", async () => {
      const req = new Request("http://localhost/api/v1/overtime", {
        method: "GET",
        headers: {
          Authorization: `Bearer ${employeeToken}`,
        },
      });

      const res = await worker.fetch(req, env);
      expect(res.status).toBe(403);
    });
  });

  // ============================================================================
  // 5. WEB UI COMPONENT RENDERING TESTS
  // ============================================================================

  describe("5. Web UI Component Rendering", () => {
    const mockContext = {
      user: {
        id: "usr-ops",
        roleId: "role-ops",
        roleName: SystemRole.OPS,
        clientCompanyId: null,
        instituteId: null,
        employeeId: null,
        email: "ops@vdworkforce.com",
        phone: "9876543210",
        status: "ACTIVE" as const,
        lastLoginAt: null,
        createdAt: "2026-10-01T00:00:00Z",
      },
      role: SystemRole.OPS,
      token: "mock-token",
      isAuthenticated: true,
      isLoading: false,
      error: null,
      activePath: "/ops/overtime",
    };

    it("5.1 Renders Overtime Directory view with stat cards, data table, and action triggers", () => {
      const html = renderOvertimeManagementView(mockContext, {
        overtimeRequests: [
          {
            id: "ot-001",
            employeeId: "emp-101",
            employeeCode: "VDWF-2026-0042",
            employeeName: "Anand Verma",
            employeeTrade: "CNC Operator",
            deploymentId: "dep-101",
            attendanceRecordId: "att-101",
            clientCompanyId: "client-001",
            clientCompanyName: "Tata Precision Ltd",
            siteId: "site-001",
            siteName: "Sanand Plant 1",
            shiftId: "shift-001",
            shiftName: "General Day Shift",
            overtimeDate: "2026-10-15",
            otMinutes: 150,
            otHours: 2.5,
            hourlyRatePaise: 13702,
            rateMultiplier: 2.0,
            estimatedPayPaise: 68510,
            status: "PENDING",
            approvedByUserId: null,
            approvedByName: null,
            approvedAt: null,
            rejectionReason: null,
            notes: "Floor extension",
            approvalChannel: null,
            createdAt: "2026-10-15T18:00:00Z",
            updatedAt: "2026-10-15T18:00:00Z",
          },
        ],
        total: 1,
        page: 1,
        limit: 10,
      });

      expect(html).toContain("Overtime Verification & Calculation Hub");
      expect(html).toContain("Anand Verma");
      expect(html).toContain("VDWF-2026-0042");
      expect(html).toContain("Tata Precision Ltd");
      expect(html).toContain("2.50 hrs");
      expect(html).toContain("2x multiplier");
      expect(html).toContain("Pending Approval");
      expect(html).toContain("Calculate Overtime");
      expect(html).toContain("Batch Approve Verified");
    });

    it("5.2 Renders Calculate Overtime Modal dialog with input controls", () => {
      const modalHtml = renderCalculateOvertimeModal([
        { id: "emp-101", employeeCode: "VDWF-2026-0042", name: "Anand Verma", trade: "CNC Operator" },
      ]);

      expect(modalHtml).toContain("Calculate Daily Employee Overtime");
      expect(modalHtml).toContain("Target Employee");
      expect(modalHtml).toContain("Anand Verma (VDWF-2026-0042 • CNC Operator)");
      expect(modalHtml).toContain("Actual Work Duration (Minutes)");
      expect(modalHtml).toContain("2.0x (Factories Act Standard)");
    });

    it("5.3 Rejects unauthorized role rendering with forbidden state", () => {
      const forbiddenContext = {
        ...mockContext,
        user: { ...mockContext.user, roleName: SystemRole.EMPLOYEE },
        role: SystemRole.EMPLOYEE,
      };

      const html = renderOvertimeManagementView(forbiddenContext, {
        overtimeRequests: [],
        total: 0,
        page: 1,
        limit: 10,
      });

      expect(html).toContain("Access Forbidden");
      expect(html).toContain("You do not have authorization");
    });
  });
});
