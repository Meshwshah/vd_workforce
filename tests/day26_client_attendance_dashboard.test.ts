import { describe, it, expect, beforeEach } from "vitest";
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import { D1Database } from "@vd/database";
import { SystemRole } from "@vd/shared";
import worker, {
  hashToken,
  Env,
} from "../apps/api/src/index";
import {
  renderClientAttendanceView,
  renderClientDashboardView,
} from "../apps/web/src/components/client-portal";

/**
 * Creates an in-memory SQLite database initialized with all migrations up to Day 25 (0013).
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
                success: true,
                meta: {
                  changes: Number(info.changes),
                  last_row_id: Number(info.lastInsertRowid),
                },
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
      return { count: 1, duration: 0 };
    },
  } as unknown as D1Database;

  return { syncDb, d1 };
}

describe("Day 26: Client Portal Attendance View & Client Attendance Dashboard", () => {
  let syncDb: DatabaseSync;
  let d1: D1Database;
  let testEnv: Env;

  const CLIENT_A_ID = "00000000-0000-4000-8000-000000000101";
  const CLIENT_B_ID = "00000000-0000-4000-8000-000000000102";
  const SITE_A1_ID = "00000000-0000-4000-8000-000000000201";
  const SITE_B1_ID = "00000000-0000-4000-8000-000000000202";
  const SHIFT_A1_ID = "00000000-0000-4000-8000-000000000301";

  const EMP_1_ID = "00000000-0000-4000-8000-000000000401";
  const EMP_2_ID = "00000000-0000-4000-8000-000000000402";
  const EMP_3_ID = "00000000-0000-4000-8000-000000000403";
  const EMP_4_ID = "00000000-0000-4000-8000-000000000404";

  const DEP_1_ID = "00000000-0000-4000-8000-000000000501";
  const DEP_2_ID = "00000000-0000-4000-8000-000000000502";
  const DEP_3_ID = "00000000-0000-4000-8000-000000000503";
  const DEP_4_ID = "00000000-0000-4000-8000-000000000504";

  const ATT_1_ID = "00000000-0000-4000-8000-000000000601";
  const ATT_2_ID = "00000000-0000-4000-8000-000000000602";
  const ATT_3_ID = "00000000-0000-4000-8000-000000000603";
  const ATT_4_ID = "00000000-0000-4000-8000-000000000604";

  const tokenClientA = "token-client-a-supervisor";
  const tokenClientB = "token-client-b-supervisor";
  const tokenOps = "token-ops-admin";
  const tokenEmployee = "token-field-worker";

  const today = new Date().toISOString().split("T")[0]!;

  beforeEach(async () => {
    const dbBundle = setupTestDb();
    syncDb = dbBundle.syncDb;
    d1 = dbBundle.d1;

    testEnv = {
      DB: d1,
      JWT_SECRET: "test-jwt-secret-key-at-least-32-bytes-long",
      DOCUMENTS: {} as any,
    };

    // 1. Roles
    syncDb.exec(`
      INSERT INTO roles (id, name, description) VALUES
      ('role-ops', 'OPS', 'Central Operations Staff'),
      ('role-client', 'CLIENT', 'Client Corporate Portal Representative'),
      ('role-emp', 'EMPLOYEE', 'Field Employee');
    `);

    // 2. Client Companies
    syncDb.exec(`
      INSERT INTO client_companies (id, company_name, trade_name, status, contract_status, billing_rate_paise, billing_unit, payment_terms_days) VALUES
      ('${CLIENT_A_ID}', 'Alpha Automotive Ltd', 'Alpha Auto', 'ACTIVE', 'ACTIVE', 2800000, 'MONTHLY', 30),
      ('${CLIENT_B_ID}', 'Beta Heavy Engineering', 'Beta Eng', 'ACTIVE', 'ACTIVE', 3200000, 'MONTHLY', 45);
    `);

    // 3. Worksites
    syncDb.exec(`
      INSERT INTO sites (id, client_company_id, site_name, site_code, address, latitude, longitude, geofence_radius_meters, status) VALUES
      ('${SITE_A1_ID}', '${CLIENT_A_ID}', 'Alpha Pune Plant', 'ALPHA-PUN', 'MIDC Pune', 18.5204, 73.8567, 100, 'ACTIVE'),
      ('${SITE_B1_ID}', '${CLIENT_B_ID}', 'Beta Sanand Plant', 'BETA-SND', 'Sanand GIDC', 23.0000, 72.0000, 100, 'ACTIVE');
    `);

    // 4. Shifts
    syncDb.exec(`
      INSERT INTO shifts (id, client_company_id, shift_name, shift_code, start_time, end_time, break_duration_minutes, grace_time_minutes, status) VALUES
      ('${SHIFT_A1_ID}', '${CLIENT_A_ID}', 'Morning Shift A', 'MS-A', '09:00', '18:00', 60, 15, 'ACTIVE');
    `);

    // 5. Employees (Lifelong Master: NEVER contains client_company_id)
    syncDb.exec(`
      INSERT INTO employees (id, employee_code, full_name, phone, trade, employment_status) VALUES
      ('${EMP_1_ID}', 'VD-EMP-001', 'Anand Verma', '9876500001', 'CNC Operator', 'ACTIVE'),
      ('${EMP_2_ID}', 'VD-EMP-002', 'Pooja Sharma', '9876500002', 'Quality Inspector', 'ACTIVE'),
      ('${EMP_3_ID}', 'VD-EMP-003', 'Ramesh Patel', '9876500003', 'Fitter', 'ACTIVE'),
      ('${EMP_4_ID}', 'VD-EMP-004', 'Sunil Gaikwad', '9876500004', 'Welder', 'ACTIVE');
    `);

    // 6. Deployments
    syncDb.exec(`
      INSERT INTO deployments (id, employee_id, client_company_id, site_id, shift_id, start_date, billing_rate_paise, trade, status) VALUES
      ('${DEP_1_ID}', '${EMP_1_ID}', '${CLIENT_A_ID}', '${SITE_A1_ID}', '${SHIFT_A1_ID}', '${today}', 2800000, 'CNC Operator', 'ACTIVE'),
      ('${DEP_2_ID}', '${EMP_2_ID}', '${CLIENT_A_ID}', '${SITE_A1_ID}', '${SHIFT_A1_ID}', '${today}', 2800000, 'Quality Inspector', 'ACTIVE'),
      ('${DEP_3_ID}', '${EMP_3_ID}', '${CLIENT_A_ID}', '${SITE_A1_ID}', '${SHIFT_A1_ID}', '${today}', 2800000, 'Fitter', 'ACTIVE'),
      ('${DEP_4_ID}', '${EMP_4_ID}', '${CLIENT_B_ID}', '${SITE_B1_ID}', NULL, '${today}', 3200000, 'Welder', 'ACTIVE');
    `);

    // 7. Attendance records for today
    syncDb.exec(`
      INSERT INTO attendance_records (id, employee_id, deployment_id, client_company_id, site_id, shift_id, attendance_date, status, first_in_time, last_out_time, total_work_minutes, is_late, late_minutes) VALUES
      ('${ATT_1_ID}', '${EMP_1_ID}', '${DEP_1_ID}', '${CLIENT_A_ID}', '${SITE_A1_ID}', '${SHIFT_A1_ID}', '${today}', 'PRESENT', '${today}T09:00:00Z', '${today}T18:00:00Z', 540, 0, 0),
      ('${ATT_2_ID}', '${EMP_2_ID}', '${DEP_2_ID}', '${CLIENT_A_ID}', '${SITE_A1_ID}', '${SHIFT_A1_ID}', '${today}', 'PRESENT', '${today}T09:25:00Z', '${today}T18:00:00Z', 515, 1, 25),
      ('${ATT_3_ID}', '${EMP_3_ID}', '${DEP_3_ID}', '${CLIENT_A_ID}', '${SITE_A1_ID}', '${SHIFT_A1_ID}', '${today}', 'ABSENT', NULL, NULL, 0, 0, 0),
      ('${ATT_4_ID}', '${EMP_4_ID}', '${DEP_4_ID}', '${CLIENT_B_ID}', '${SITE_B1_ID}', NULL, '${today}', 'PRESENT', '${today}T09:00:00Z', '${today}T18:00:00Z', 540, 0, 0);
    `);

    // 8. Overtime records
    syncDb.exec(`
      INSERT INTO overtime_requests (id, employee_id, deployment_id, attendance_record_id, client_company_id, site_id, shift_id, overtime_date, ot_minutes, ot_hours, hourly_rate_paise, rate_multiplier, estimated_pay_paise, status) VALUES
      ('ot-1', '${EMP_1_ID}', '${DEP_1_ID}', '${ATT_1_ID}', '${CLIENT_A_ID}', '${SITE_A1_ID}', '${SHIFT_A1_ID}', '${today}', 150, 2.5, 15000, 2.0, 75000, 'PENDING'),
      ('ot-2', '${EMP_2_ID}', '${DEP_2_ID}', '${ATT_2_ID}', '${CLIENT_A_ID}', '${SITE_A1_ID}', '${SHIFT_A1_ID}', '${today}', 90, 1.5, 15000, 2.0, 45000, 'APPROVED'),
      ('ot-3', '${EMP_4_ID}', '${DEP_4_ID}', '${ATT_4_ID}', '${CLIENT_B_ID}', '${SITE_B1_ID}', NULL, '${today}', 180, 3.0, 18000, 2.0, 108000, 'PENDING');
    `);

    // 9. Users & Sessions
    const clientAHash = await hashToken(tokenClientA);
    const clientBHash = await hashToken(tokenClientB);
    const opsHash = await hashToken(tokenOps);
    const empHash = await hashToken(tokenEmployee);
    const exp = new Date(Date.now() + 86400000).toISOString();

    syncDb.exec(`
      INSERT INTO users (id, email, password_hash, role_id, client_company_id, status) VALUES
      ('usr-client-a', 'supervisor@alpha.com', 'hash', 'role-client', '${CLIENT_A_ID}', 'ACTIVE'),
      ('usr-client-b', 'supervisor@beta.com', 'hash', 'role-client', '${CLIENT_B_ID}', 'ACTIVE'),
      ('usr-ops', 'ops@vdworkforce.com', 'hash', 'role-ops', NULL, 'ACTIVE'),
      ('usr-emp', 'worker@vdworkforce.com', 'hash', 'role-emp', NULL, 'ACTIVE');

      INSERT INTO user_sessions (id, user_id, token_hash, expires_at) VALUES
      ('sess-client-a', 'usr-client-a', '${clientAHash}', '${exp}'),
      ('sess-client-b', 'usr-client-b', '${clientBHash}', '${exp}'),
      ('sess-ops', 'usr-ops', '${opsHash}', '${exp}'),
      ('sess-emp', 'usr-emp', '${empHash}', '${exp}');
    `);
  });

  describe("1. Client Portal Attendance Dashboard Snapshot (GET /api/v1/client/dashboard)", () => {
    it("1.1 Returns live, server-scoped attendance & overtime counts for authenticated client", async () => {
      const res = await worker.fetch(
        new Request("http://localhost/api/v1/client/dashboard", {
          method: "GET",
          headers: { Authorization: `Bearer ${tokenClientA}` },
        }),
        testEnv,
      );

      expect(res.status).toBe(200);
      const json: any = await res.json();
      expect(json.success).toBe(true);

      const metrics = json.data.metrics;
      // Client A has 2 present (emp-1, emp-2), 1 absent (emp-3), 1 late (emp-2)
      expect(metrics.todayPresentCount).toBe(2);
      expect(metrics.todayAbsentCount).toBe(1);
      expect(metrics.todayLateCount).toBe(1);

      // Client A overtime: 1 pending (2.5 hrs), 1 approved (1.5 hrs, 45,000 paise)
      expect(metrics.overtimeSummary).toBeDefined();
      expect(metrics.overtimeSummary.pendingClaimsCount).toBe(1);
      expect(metrics.overtimeSummary.pendingHours).toBe(2.5);
      expect(metrics.overtimeSummary.approvedClaimsCount).toBe(1);
      expect(metrics.overtimeSummary.approvedHours).toBe(1.5);
      expect(metrics.overtimeSummary.approvedPayPaise).toBe(45000);
    });

    it("1.2 Enforces strict tenant isolation: Client B sees only Client B's counts", async () => {
      const res = await worker.fetch(
        new Request("http://localhost/api/v1/client/dashboard", {
          method: "GET",
          headers: { Authorization: `Bearer ${tokenClientB}` },
        }),
        testEnv,
      );

      expect(res.status).toBe(200);
      const json: any = await res.json();
      const metrics = json.data.metrics;

      // Client B has 1 present (emp-4), 0 absent, 0 late
      expect(metrics.todayPresentCount).toBe(1);
      expect(metrics.todayAbsentCount).toBe(0);
      expect(metrics.todayLateCount).toBe(0);

      // Client B overtime: 1 pending (3.0 hrs), 0 approved
      expect(metrics.overtimeSummary.pendingClaimsCount).toBe(1);
      expect(metrics.overtimeSummary.pendingHours).toBe(3.0);
      expect(metrics.overtimeSummary.approvedClaimsCount).toBe(0);
      expect(metrics.overtimeSummary.approvedPayPaise).toBe(0);
    });

    it("1.3 Unauthenticated request to /api/v1/client/dashboard returns 401 Unauthorized", async () => {
      const res = await worker.fetch(
        new Request("http://localhost/api/v1/client/dashboard", {
          method: "GET",
        }),
        testEnv,
      );
      expect(res.status).toBe(401);
    });

    it("1.4 Non-client account without clientCompanyId returns 403 Forbidden", async () => {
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

  describe("2. Client Portal Live Attendance List View (GET /api/v1/client/attendance)", () => {
    it("2.1 Returns detailed attendance records strictly for client's deployed workers", async () => {
      const res = await worker.fetch(
        new Request("http://localhost/api/v1/client/attendance", {
          method: "GET",
          headers: { Authorization: `Bearer ${tokenClientA}` },
        }),
        testEnv,
      );

      expect(res.status).toBe(200);
      const json: any = await res.json();
      expect(json.success).toBe(true);

      const records = json.data.attendanceRecords;
      expect(records.length).toBe(3); // emp-1, emp-2, emp-3 (Client A only)

      const empIds = records.map((r: any) => r.employeeId);
      expect(empIds).toContain(EMP_1_ID);
      expect(empIds).toContain(EMP_2_ID);
      expect(empIds).toContain(EMP_3_ID);
      expect(empIds).not.toContain(EMP_4_ID); // Client B worker must NOT appear

      // Detailed field checks
      const emp1Record = records.find((r: any) => r.employeeId === EMP_1_ID);
      expect(emp1Record.employeeName).toBe("Anand Verma");
      expect(emp1Record.siteName).toBe("Alpha Pune Plant");
      expect(emp1Record.shiftName).toBe("Morning Shift A");
      expect(emp1Record.status).toBe("PRESENT");
      expect(emp1Record.isLate).toBe(false);
      expect(emp1Record.totalWorkMinutes).toBe(540);
    });

    it("2.2 Supports filtering by status (e.g. status=PRESENT)", async () => {
      const res = await worker.fetch(
        new Request("http://localhost/api/v1/client/attendance?status=PRESENT", {
          method: "GET",
          headers: { Authorization: `Bearer ${tokenClientA}` },
        }),
        testEnv,
      );

      expect(res.status).toBe(200);
      const json: any = await res.json();
      expect(json.data.attendanceRecords.length).toBe(2);
      expect(json.data.attendanceRecords.every((r: any) => r.status === "PRESENT")).toBe(true);
    });

    it("2.3 Supports filtering by isLate (e.g. isLate=true)", async () => {
      const res = await worker.fetch(
        new Request("http://localhost/api/v1/client/attendance?isLate=true", {
          method: "GET",
          headers: { Authorization: `Bearer ${tokenClientA}` },
        }),
        testEnv,
      );

      expect(res.status).toBe(200);
      const json: any = await res.json();
      expect(json.data.attendanceRecords.length).toBe(1);
      expect(json.data.attendanceRecords[0].employeeId).toBe(EMP_2_ID);
      expect(json.data.attendanceRecords[0].lateMinutes).toBe(25);
    });

    it("2.4 Defense in depth: Client cannot bypass tenant scoping by passing clientCompanyId in query param", async () => {
      // Client A attempts to query Client B's records by injecting query parameter
      const res = await worker.fetch(
        new Request(`http://localhost/api/v1/client/attendance?clientCompanyId=${CLIENT_B_ID}`, {
          method: "GET",
          headers: { Authorization: `Bearer ${tokenClientA}` },
        }),
        testEnv,
      );

      expect(res.status).toBe(200);
      const json: any = await res.json();
      // Server overrides clientCompanyId with authContext.clientCompanyId!
      const records = json.data.attendanceRecords;
      expect(records.every((r: any) => r.clientCompanyId === CLIENT_A_ID)).toBe(true);
      expect(records.some((r: any) => r.employeeId === EMP_4_ID)).toBe(false);
    });

    it("2.5 Returns empty list cleanly when no records match filter criteria", async () => {
      const res = await worker.fetch(
        new Request("http://localhost/api/v1/client/attendance?date=2020-01-01", {
          method: "GET",
          headers: { Authorization: `Bearer ${tokenClientA}` },
        }),
        testEnv,
      );

      expect(res.status).toBe(200);
      const json: any = await res.json();
      expect(json.data.attendanceRecords.length).toBe(0);
      expect(json.data.total).toBe(0);
    });

    it("2.6 Client Portal displays identical underlying records as Operations desk for same client", async () => {
      // 1. Client calls /api/v1/client/attendance
      const clientRes = await worker.fetch(
        new Request("http://localhost/api/v1/client/attendance", {
          method: "GET",
          headers: { Authorization: `Bearer ${tokenClientA}` },
        }),
        testEnv,
      );
      const clientJson: any = await clientRes.json();

      // 2. Ops calls /api/v1/attendance?clientCompanyId=client-a
      const opsRes = await worker.fetch(
        new Request(`http://localhost/api/v1/attendance?clientCompanyId=${CLIENT_A_ID}`, {
          method: "GET",
          headers: { Authorization: `Bearer ${tokenOps}` },
        }),
        testEnv,
      );
      const opsJson: any = await opsRes.json();

      expect(clientJson.data.total).toBe(opsJson.data.total);
      expect(clientJson.data.attendanceRecords.map((r: any) => r.id).sort())
        .toEqual(opsJson.data.attendanceRecords.map((r: any) => r.id).sort());
    });
  });

  describe("3. Client Portal UI Components (Web)", () => {
    it("3.1 renderClientAttendanceView renders full register table and status badges", () => {
      const mockRecords: any[] = [
        {
          id: "att-1",
          employeeId: "emp-1",
          employeeName: "Anand Verma",
          employeeCode: "VD-EMP-001",
          siteName: "Alpha Pune Plant",
          shiftName: "Morning Shift A",
          attendanceDate: today,
          firstInTime: `${today}T09:00:00Z`,
          lastOutTime: `${today}T18:00:00Z`,
          totalWorkMinutes: 540,
          status: "PRESENT",
          isLate: false,
        },
      ];

      const html = renderClientAttendanceView(
        { user: { id: "usr-1", roleName: SystemRole.CLIENT }, activePath: "/client/attendance", clientTenantName: "Alpha Auto" },
        {
          attendanceRecords: mockRecords,
          total: 1,
          page: 1,
          limit: 10,
          todayMetrics: { totalDeployed: 10, presentCount: 8, absentCount: 2, lateCount: 1, onLeaveCount: 0 },
        },
      );

      expect(html).toContain("Deployed Workforce Attendance");
      expect(html).toContain("Anand Verma");
      expect(html).toContain("VD-EMP-001");
      expect(html).toContain("Alpha Pune Plant");
      expect(html).toContain("Morning Shift A");
      expect(html).toContain("PRESENT");
      expect(html).toContain("9.0 hrs");
    });

    it("3.2 renderClientDashboardView renders Today's Attendance and Overtime Snapshot", () => {
      const dashboardData: any = {
        company: {
          id: CLIENT_A_ID,
          companyName: "Alpha Automotive Ltd",
          tradeName: "Alpha Auto",
          contractStatus: "ACTIVE",
          contractReference: "AGR-2026-001",
          billingRatePaise: 2800000,
          billingUnit: "MONTHLY",
          paymentTermsDays: 30,
        },
        metrics: {
          contractStatus: "ACTIVE",
          contractStartDate: "2026-01-01",
          contractEndDate: "2026-12-31",
          contractReference: "AGR-2026-001",
          billingRatePaise: 2800000,
          billingUnit: "MONTHLY",
          paymentTermsDays: 30,
          activeSiteCount: 2,
          deployedWorkerCount: 15,
          todayPresentCount: 14,
          todayAbsentCount: 1,
          todayLateCount: 2,
          overtimeSummary: {
            pendingClaimsCount: 3,
            pendingHours: 6.0,
            approvedClaimsCount: 8,
            approvedHours: 16.5,
            approvedPayPaise: 247500,
          },
        },
      };

      const html = renderClientDashboardView(
        { user: { id: "usr-1", roleName: SystemRole.CLIENT }, activePath: "/client", clientTenantName: "Alpha Auto" },
        { data: dashboardData },
      );

      expect(html).toContain("Today's Attendance Snapshot");
      expect(html).toContain("Present");
      expect(html).toContain("14");
      expect(html).toContain("Absent");
      expect(html).toContain("1");
      expect(html).toContain("Late");
      expect(html).toContain("2");
      expect(html).toContain("Overtime Verification");
      expect(html).toContain("3 Claims");
      expect(html).toContain("6 hrs total");
    });
  });
});
