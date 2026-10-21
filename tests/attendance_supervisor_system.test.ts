import { describe, it, expect, beforeEach } from "vitest";
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import { D1Database } from "@vd/database";
import worker, {
  hashToken,
  hashPassword,
  Env,
} from "../apps/api/src/index";
import {
  renderSupervisorAssignmentsView,
  renderSupervisorAttendanceView,
} from "../apps/web/src/components/supervisors";

/**
 * Creates an in-memory SQLite database initialized with all migrations up to Day 32 + Milestone (0017).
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
      for (const statement of statements) {
        results.push(await statement.all());
      }
      return results;
    },
    async exec(query: string) {
      syncDb.exec(query);
      return { count: 0, duration: 0 };
    },
    dump() {
      throw new Error("dump not implemented");
    },
  };

  return { syncDb, d1 };
}

describe("Attendance Supervisor System — Priority Milestone", () => {
  let syncDb: DatabaseSync;
  let d1: D1Database;
  let env: Env;

  // Test Entities
  const OPS_TOKEN = "ops_supervisor_admin_token";
  const OPS_USER_ID = "usr_ops_01";

  const SUPERVISOR_TOKEN = "site_supervisor_token_01";
  const SUPERVISOR_USER_ID = "usr_supervisor_01";

  const OTHER_SUPERVISOR_TOKEN = "site_supervisor_token_02";
  const OTHER_SUPERVISOR_USER_ID = "usr_supervisor_02";

  const CLIENT_A_TOKEN = "client_a_supervisor_token";
  const CLIENT_A_USER_ID = "usr_client_a";

  const CLIENT_B_TOKEN = "client_b_supervisor_token";
  const CLIENT_B_USER_ID = "usr_client_b";
  const CLIENT_A_ID = "00000000-0000-4000-8000-000000000101";
  const CLIENT_B_ID = "00000000-0000-4000-8000-000000000102";

  const SITE_A1_ID = "00000000-0000-4000-8000-000000000201";
  const SITE_A2_ID = "00000000-0000-4000-8000-000000000202";
  const SITE_B1_ID = "00000000-0000-4000-8000-000000000203";

  const SHIFT_DAY_ID = "00000000-0000-4000-8000-000000000301";
  const SHIFT_NIGHT_ID = "00000000-0000-4000-8000-000000000302";

  const WORKER_1_ID = "00000000-0000-4000-8000-000000000401";
  const WORKER_2_ID = "00000000-0000-4000-8000-000000000402";
  const WORKER_3_ID = "00000000-0000-4000-8000-000000000403"; // Deployed to Client B

  const DEPLOYMENT_1_ID = "00000000-0000-4000-8000-000000000501";
  const DEPLOYMENT_2_ID = "00000000-0000-4000-8000-000000000502";
  const DEPLOYMENT_3_ID = "00000000-0000-4000-8000-000000000503";

  const TODAY = "2026-10-21";

  beforeEach(async () => {
    const dbSetup = setupTestDb();
    syncDb = dbSetup.syncDb;
    d1 = dbSetup.d1;

    env = {
      ENVIRONMENT: "test",
      API_VERSION: "v1",
      DB: d1,
    };

    // 1. Seed Roles
    syncDb.exec(`
      INSERT INTO roles (id, name, description) VALUES
      ('role_ops', 'OPS', 'Operations Admin'),
      ('role_client', 'CLIENT', 'Client User'),
      ('role_employee', 'EMPLOYEE', 'Field Employee');
    `);

    // 2. Seed Client Companies
    syncDb.exec(`
      INSERT INTO client_companies (id, company_name, trade_name, status) VALUES
      ('${CLIENT_A_ID}', 'Alpha Manufacturing Ltd', 'Alpha Corp', 'ACTIVE'),
      ('${CLIENT_B_ID}', 'Beta Infrastructure Ltd', 'Beta Infra', 'ACTIVE');
    `);

    // 3. Seed Users & Sessions
    const opsHash = await hashToken(OPS_TOKEN);
    const supHash = await hashToken(SUPERVISOR_TOKEN);
    const otherSupHash = await hashToken(OTHER_SUPERVISOR_TOKEN);
    const clientAHash = await hashToken(CLIENT_A_TOKEN);
    const clientBHash = await hashToken(CLIENT_B_TOKEN);
    const dummyPasswordHash = await hashPassword("SecureP@ss123");

    syncDb.exec(`
      INSERT INTO users (id, role_id, email, status, password_hash) VALUES
      ('${OPS_USER_ID}', 'role_ops', 'ops.admin@vdworkforce.com', 'ACTIVE', '${dummyPasswordHash}'),
      ('${SUPERVISOR_USER_ID}', 'role_employee', 'supervisor.alpha@vdworkforce.com', 'ACTIVE', '${dummyPasswordHash}'),
      ('${OTHER_SUPERVISOR_USER_ID}', 'role_employee', 'supervisor.beta@vdworkforce.com', 'ACTIVE', '${dummyPasswordHash}'),
      ('${CLIENT_A_USER_ID}', 'role_client', 'client.a@alphacorp.com', 'ACTIVE', '${dummyPasswordHash}'),
      ('${CLIENT_B_USER_ID}', 'role_client', 'client.b@betainfra.com', 'ACTIVE', '${dummyPasswordHash}');

      UPDATE users SET client_company_id = '${CLIENT_A_ID}' WHERE id = '${CLIENT_A_USER_ID}';
      UPDATE users SET client_company_id = '${CLIENT_B_ID}' WHERE id = '${CLIENT_B_USER_ID}';

      INSERT INTO user_sessions (id, user_id, token_hash, expires_at) VALUES
      ('sess_ops', '${OPS_USER_ID}', '${opsHash}', datetime('now', '+1 day')),
      ('sess_sup', '${SUPERVISOR_USER_ID}', '${supHash}', datetime('now', '+1 day')),
      ('sess_other_sup', '${OTHER_SUPERVISOR_USER_ID}', '${otherSupHash}', datetime('now', '+1 day')),
      ('sess_client_a', '${CLIENT_A_USER_ID}', '${clientAHash}', datetime('now', '+1 day')),
      ('sess_client_b', '${CLIENT_B_USER_ID}', '${clientBHash}', datetime('now', '+1 day'));
    `);

    // 4. Seed Worksites
    syncDb.exec(`
      INSERT INTO sites (id, client_company_id, site_name, status, latitude, longitude, geofence_radius_meters) VALUES
      ('${SITE_A1_ID}', '${CLIENT_A_ID}', 'Alpha Plant 1', 'ACTIVE', 19.0760, 72.8777, 100),
      ('${SITE_A2_ID}', '${CLIENT_A_ID}', 'Alpha Warehouse 2', 'ACTIVE', 19.0800, 72.8800, 150),
      ('${SITE_B1_ID}', '${CLIENT_B_ID}', 'Beta Construction Site', 'ACTIVE', 28.6139, 77.2090, 200);
    `);

    // 5. Seed Shifts
    syncDb.exec(`
      INSERT INTO shifts (id, client_company_id, site_id, shift_name, start_time, end_time, break_duration_minutes, status) VALUES
      ('${SHIFT_DAY_ID}', '${CLIENT_A_ID}', '${SITE_A1_ID}', 'Day Shift (8-5)', '08:00', '17:00', 60, 'ACTIVE'),
      ('${SHIFT_NIGHT_ID}', '${CLIENT_A_ID}', '${SITE_A1_ID}', 'Overnight Shift (10-6)', '22:00', '06:00', 60, 'ACTIVE');
    `);

    // 6. Seed Employees
    syncDb.exec(`
      INSERT INTO employees (id, employee_code, full_name, phone, employment_status, trade) VALUES
      ('${WORKER_1_ID}', 'EMP-001', 'Ramesh Kumar', '9876543210', 'ACTIVE', 'Welder'),
      ('${WORKER_2_ID}', 'EMP-002', 'Suresh Patel', '9876543211', 'ACTIVE', 'Fitter'),
      ('${WORKER_3_ID}', 'EMP-003', 'Vijay Sharma', '9876543212', 'ACTIVE', 'Electrician');
    `);

    // 7. Seed Deployments
    syncDb.exec(`
      INSERT INTO deployments (id, employee_id, client_company_id, site_id, shift_id, start_date, status, billing_rate_paise, billing_cycle, trade) VALUES
      ('${DEPLOYMENT_1_ID}', '${WORKER_1_ID}', '${CLIENT_A_ID}', '${SITE_A1_ID}', '${SHIFT_DAY_ID}', '2026-10-01', 'ACTIVE', 150000, 'HOURLY', 'Welder'),
      ('${DEPLOYMENT_2_ID}', '${WORKER_2_ID}', '${CLIENT_A_ID}', '${SITE_A1_ID}', '${SHIFT_DAY_ID}', '2026-10-01', 'ACTIVE', 150000, 'HOURLY', 'Fitter'),
      ('${DEPLOYMENT_3_ID}', '${WORKER_3_ID}', '${CLIENT_B_ID}', '${SITE_B1_ID}', NULL, '2026-10-01', 'ACTIVE', 180000, 'HOURLY', 'Electrician');
    `);

    // 8. Seed Default Payroll Config (Day 31)
    syncDb.exec(`
      INSERT INTO payroll_configurations (id, name, is_default, pay_cycle_start_day, pay_cycle_end_day, payable_days_mode, work_hours_per_day, ot_multiplier)
      VALUES ('config_default', 'Standard Policy', 1, 1, 31, 'CALENDAR_DAYS', 8.0, 2.0);
    `);
  });

  // ============================================================================
  // 1. OPERATIONS SUPERVISOR ASSIGNMENT & LIFECYCLE
  // ============================================================================
  describe("1. Operations Supervisor Assignment & Lifecycle Management", () => {
    it("1.1 Operations admin assigns supervisor to client, site, and shift with active validity dates", async () => {
      const res = await worker.fetch(
        new Request("http://localhost/api/v1/ops/supervisors/assign", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${OPS_TOKEN}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            supervisorUserId: SUPERVISOR_USER_ID,
            clientCompanyId: CLIENT_A_ID,
            siteId: SITE_A1_ID,
            shiftId: SHIFT_DAY_ID,
            startDate: TODAY,
            notes: "Assigned as primary morning shift supervisor",
          }),
        }),
        env,
      );

      expect(res.status).toBe(201);
      const json: any = await res.json();
      expect(json.success).toBe(true);
      expect(json.data.supervisorUserId).toBe(SUPERVISOR_USER_ID);
      expect(json.data.siteId).toBe(SITE_A1_ID);
      expect(json.data.status).toBe("ACTIVE");
      expect(json.data.clientCompanyName).toBe("Alpha Manufacturing Ltd");
      expect(json.data.siteName).toBe("Alpha Plant 1");
      expect(json.data.shiftName).toBe("Day Shift (8-5)");
    });

    it("1.2 Rejects assignment when worksite does not belong to the selected client company (Cross-client defense)", async () => {
      const res = await worker.fetch(
        new Request("http://localhost/api/v1/ops/supervisors/assign", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${OPS_TOKEN}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            supervisorUserId: SUPERVISOR_USER_ID,
            clientCompanyId: CLIENT_A_ID,
            siteId: SITE_B1_ID, // Belongs to Client B!
            startDate: TODAY,
          }),
        }),
        env,
      );

      expect(res.status).toBe(400);
      const json: any = await res.json();
      expect(json.success).toBe(false);
      expect(json.error.message).toContain("Worksite does not exist or does not belong to the selected client company");
    });

    it("1.3 Rejects overlapping conflict when supervisor is already actively assigned to the same worksite", async () => {
      // First assignment
      await worker.fetch(
        new Request("http://localhost/api/v1/ops/supervisors/assign", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${OPS_TOKEN}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            supervisorUserId: SUPERVISOR_USER_ID,
            clientCompanyId: CLIENT_A_ID,
            siteId: SITE_A1_ID,
            startDate: TODAY,
          }),
        }),
        env,
      );

      // Conflicting second assignment
      const conflictRes = await worker.fetch(
        new Request("http://localhost/api/v1/ops/supervisors/assign", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${OPS_TOKEN}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            supervisorUserId: SUPERVISOR_USER_ID,
            clientCompanyId: CLIENT_A_ID,
            siteId: SITE_A1_ID,
            startDate: TODAY,
          }),
        }),
        env,
      );

      expect(conflictRes.status).toBe(409);
      const json: any = await conflictRes.json();
      expect(json.error.message).toContain("Supervisor is already actively assigned");
    });

    it("1.4 Operations lists supervisor assignments with client, site, and status filters", async () => {
      // Create assignment
      await worker.fetch(
        new Request("http://localhost/api/v1/ops/supervisors/assign", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${OPS_TOKEN}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            supervisorUserId: SUPERVISOR_USER_ID,
            clientCompanyId: CLIENT_A_ID,
            siteId: SITE_A1_ID,
            startDate: TODAY,
          }),
        }),
        env,
      );

      const listRes = await worker.fetch(
        new Request(`http://localhost/api/v1/ops/supervisors/assignments?siteId=${SITE_A1_ID}&status=ACTIVE`, {
          method: "GET",
          headers: { Authorization: `Bearer ${OPS_TOKEN}` },
        }),
        env,
      );

      expect(listRes.status).toBe(200);
      const json: any = await listRes.json();
      expect(json.data.assignments.length).toBe(1);
      expect(json.data.assignments[0].siteId).toBe(SITE_A1_ID);
    });

    it("1.5 Operations revokes active assignment with mandatory audit reason", async () => {
      const assignRes = await worker.fetch(
        new Request("http://localhost/api/v1/ops/supervisors/assign", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${OPS_TOKEN}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            supervisorUserId: SUPERVISOR_USER_ID,
            clientCompanyId: CLIENT_A_ID,
            siteId: SITE_A1_ID,
            startDate: TODAY,
          }),
        }),
        env,
      );
      const assignJson: any = await assignRes.json();
      const assignmentId = assignJson.data.id;

      // Revoke assignment
      const revokeRes = await worker.fetch(
        new Request(`http://localhost/api/v1/ops/supervisors/assignments/${assignmentId}/revoke`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${OPS_TOKEN}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            reason: "Supervisor transferred to regional headquarters",
          }),
        }),
        env,
      );

      expect(revokeRes.status).toBe(200);
      const revokeJson: any = await revokeRes.json();
      expect(revokeJson.data.status).toBe("REVOKED");
      expect(revokeJson.data.revocationReason).toBe("Supervisor transferred to regional headquarters");

      // Verify second revocation attempt is rejected
      const secondRevokeRes = await worker.fetch(
        new Request(`http://localhost/api/v1/ops/supervisors/assignments/${assignmentId}/revoke`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${OPS_TOKEN}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ reason: "Again" }),
        }),
        env,
      );
      expect(secondRevokeRes.status).toBe(400);
    });

    it("1.6 Non-OPS user (Client or unauthorized Employee) is strictly denied assignment management (403)", async () => {
      const res = await worker.fetch(
        new Request("http://localhost/api/v1/ops/supervisors/assign", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${CLIENT_A_TOKEN}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            supervisorUserId: SUPERVISOR_USER_ID,
            clientCompanyId: CLIENT_A_ID,
            siteId: SITE_A1_ID,
            startDate: TODAY,
          }),
        }),
        env,
      );
      expect(res.status).toBe(403);
    });
  });

  // ============================================================================
  // 2. SUPERVISOR ROSTER & SCOPING DEFENSES
  // ============================================================================
  describe("2. Supervisor Worker Roster & Scope Authorization", () => {
    beforeEach(async () => {
      // Create active assignment for SUPERVISOR_USER_ID at SITE_A1_ID
      syncDb.exec(`
        INSERT INTO attendance_supervisor_assignments
        (id, supervisor_user_id, client_company_id, site_id, shift_id, start_date, status, assigned_by_user_id)
        VALUES
        ('asg_sup_01', '${SUPERVISOR_USER_ID}', '${CLIENT_A_ID}', '${SITE_A1_ID}', NULL, '${TODAY}', 'ACTIVE', '${OPS_USER_ID}');
      `);
    });

    it("2.1 Authorized supervisor queries roster and receives all workers deployed at the worksite", async () => {
      const res = await worker.fetch(
        new Request(`http://localhost/api/v1/supervisor/roster?siteId=${SITE_A1_ID}&attendanceDate=${TODAY}`, {
          method: "GET",
          headers: { Authorization: `Bearer ${SUPERVISOR_TOKEN}` },
        }),
        env,
      );

      expect(res.status).toBe(200);
      const json: any = await res.json();
      expect(json.success).toBe(true);
      expect(json.data.site.id).toBe(SITE_A1_ID);
      expect(json.data.workers.length).toBe(2);
      expect(json.data.workers.map((w: any) => w.employeeId)).toEqual([WORKER_1_ID, WORKER_2_ID]);
    });

    it("2.2 Supervisor is strictly blocked from querying an unassigned worksite (403 Forbidden)", async () => {
      const res = await worker.fetch(
        new Request(`http://localhost/api/v1/supervisor/roster?siteId=${SITE_A2_ID}&attendanceDate=${TODAY}`, {
          method: "GET",
          headers: { Authorization: `Bearer ${SUPERVISOR_TOKEN}` },
        }),
        env,
      );

      expect(res.status).toBe(403);
      const json: any = await res.json();
      expect(json.error.message).toContain("not an active attendance supervisor for worksite");
    });

    it("2.3 Blocked from accessing worksite after assignment is revoked", async () => {
      // Revoke the assignment
      syncDb.exec(`
        UPDATE attendance_supervisor_assignments
        SET status = 'REVOKED', revoked_at = datetime('now'), revocation_reason = 'Scope changed'
        WHERE id = 'asg_sup_01';
      `);

      const res = await worker.fetch(
        new Request(`http://localhost/api/v1/supervisor/roster?siteId=${SITE_A1_ID}&attendanceDate=${TODAY}`, {
          method: "GET",
          headers: { Authorization: `Bearer ${SUPERVISOR_TOKEN}` },
        }),
        env,
      );

      expect(res.status).toBe(403);
    });

    it("2.4 Blocked when query date is outside assignment validity period", async () => {
      // Date in the past before start_date
      const pastDate = "2026-09-01";
      const res = await worker.fetch(
        new Request(`http://localhost/api/v1/supervisor/roster?siteId=${SITE_A1_ID}&attendanceDate=${pastDate}`, {
          method: "GET",
          headers: { Authorization: `Bearer ${SUPERVISOR_TOKEN}` },
        }),
        env,
      );

      expect(res.status).toBe(403);
    });
  });

  // ============================================================================
  // 3. CENTRAL ATTENDANCE CALCULATION AUTHORITY & OVERTIME
  // ============================================================================
  describe("3. Central Server Calculation Authority, Break Deduction & Overtime", () => {
    beforeEach(async () => {
      syncDb.exec(`
        INSERT INTO attendance_supervisor_assignments
        (id, supervisor_user_id, client_company_id, site_id, shift_id, start_date, status, assigned_by_user_id)
        VALUES
        ('asg_sup_01', '${SUPERVISOR_USER_ID}', '${CLIENT_A_ID}', '${SITE_A1_ID}', NULL, '${TODAY}', 'ACTIVE', '${OPS_USER_ID}');
      `);
    });

    it("3.1 Server authoritatively calculates net elapsed minutes and deducts valid break intervals", async () => {
      // 08:00 to 17:00 (540m gross) with 60m lunch break (13:00 - 14:00) -> 480m net
      const res = await worker.fetch(
        new Request("http://localhost/api/v1/supervisor/attendance/submit", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${SUPERVISOR_TOKEN}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            siteId: SITE_A1_ID,
            attendanceDate: TODAY,
            records: [
              {
                employeeId: WORKER_1_ID,
                inTime: `${TODAY}T08:00:00Z`,
                outTime: `${TODAY}T17:00:00Z`,
                breaks: [
                  {
                    startTime: `${TODAY}T13:00:00Z`,
                    endTime: `${TODAY}T14:00:00Z`,
                    reason: "Lunch",
                  },
                ],
              },
            ],
          }),
        }),
        env,
      );

      expect(res.status).toBe(200);
      const json: any = await res.json();
      expect(json.success).toBe(true);
      expect(json.data.submittedCount).toBe(1);

      const record = json.data.records[0];
      expect(record.totalWorkMinutes).toBe(480); // 8 hours net
      expect(record.totalBreakMinutes).toBe(60);
      expect(record.status).toBe("PRESENT");

      // Verify database record has attribution and punch method = 'SUPERVISOR'
      const dbRow: any = syncDb
        .prepare(`SELECT * FROM attendance_records WHERE id = ?`)
        .get(record.attendanceRecordId);
      expect(dbRow.entry_source).toBe("SUPERVISOR");
      expect(dbRow.recorded_by_user_id).toBe(SUPERVISOR_USER_ID);
      expect(dbRow.total_work_minutes).toBe(480);
      expect(dbRow.total_break_minutes).toBe(60);

      // Verify punches
      const punches: any = syncDb
        .prepare(`SELECT * FROM attendance_punches WHERE attendance_record_id = ?`)
        .all(record.attendanceRecordId);
      expect(punches.length).toBe(2);
      expect(punches[0].punch_method).toBe("SUPERVISOR");
      expect(punches[1].punch_method).toBe("SUPERVISOR");
    });

    it("3.2 Central server enforces calculation authority: supervisor device cannot dictate totalWorkMinutes", async () => {
      // Supervisor attempts to claim 600 minutes for a 2-hour elapsed period
      const res = await worker.fetch(
        new Request("http://localhost/api/v1/supervisor/attendance/submit", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${SUPERVISOR_TOKEN}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            siteId: SITE_A1_ID,
            attendanceDate: TODAY,
            records: [
              {
                employeeId: WORKER_1_ID,
                inTime: `${TODAY}T08:00:00Z`,
                outTime: `${TODAY}T10:00:00Z`, // Exactly 120 minutes elapsed!
                totalWorkMinutes: 600, // Forged total!
              },
            ],
          }),
        }),
        env,
      );

      expect(res.status).toBe(200);
      const json: any = await res.json();
      // Server MUST compute actual 120m regardless of client input
      expect(json.data.records[0].totalWorkMinutes).toBe(120);
      expect(json.data.records[0].status).toBe("HALF_DAY");
    });

    it("3.3 Automatically triggers Day 17/25 Overtime Engine and queues claim in PENDING status", async () => {
      // Shift standard duration is 8 hours (480 mins).
      // Worker works from 08:00 to 19:00 (11 hours / 660 mins gross) with 60m lunch = 600m net (10 hours).
      // 600m - 480m = 120 minutes (2 hours) of overtime!
      const res = await worker.fetch(
        new Request("http://localhost/api/v1/supervisor/attendance/submit", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${SUPERVISOR_TOKEN}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            siteId: SITE_A1_ID,
            attendanceDate: TODAY,
            records: [
              {
                employeeId: WORKER_1_ID,
                inTime: `${TODAY}T08:00:00Z`,
                outTime: `${TODAY}T19:00:00Z`,
                breaks: [{ startTime: `${TODAY}T13:00:00Z`, endTime: `${TODAY}T14:00:00Z` }],
              },
            ],
          }),
        }),
        env,
      );

      expect(res.status).toBe(200);
      const json: any = await res.json();
      expect(json.data.records[0].overtimeMinutes).toBe(120);

      // Verify that overtime_requests table contains the pending request
      const otRows: any = syncDb
        .prepare(`SELECT * FROM overtime_requests WHERE employee_id = ? AND overtime_date = ?`)
        .all(WORKER_1_ID, TODAY);

      expect(otRows.length).toBe(1);
      expect(otRows[0].status).toBe("PENDING");
      expect(otRows[0].ot_minutes).toBe(120);
      expect(otRows[0].estimated_pay_paise).toBeGreaterThan(0);
      // Supervisor cannot approve overtime!
      expect(otRows[0].approved_by_user_id).toBeNull();
    });

    it("3.4 Handles overnight shifts crossing midnight accurately", async () => {
      // 22:00 on Day T to 06:00 on Day T+1 (8 hours / 480 mins gross)
      const inTime = `${TODAY}T22:00:00Z`;
      const outTime = "2026-10-22T06:00:00Z";

      const res = await worker.fetch(
        new Request("http://localhost/api/v1/supervisor/attendance/submit", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${SUPERVISOR_TOKEN}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            siteId: SITE_A1_ID,
            attendanceDate: TODAY,
            records: [
              {
                employeeId: WORKER_2_ID,
                inTime,
                outTime,
              },
            ],
          }),
        }),
        env,
      );

      expect(res.status).toBe(200);
      const json: any = await res.json();
      expect(json.data.records[0].totalWorkMinutes).toBe(480);
      expect(json.data.records[0].status).toBe("PRESENT");
    });

    it("3.5 Rejects invalid timestamps where OUT time is before or equal to IN time", async () => {
      const res = await worker.fetch(
        new Request("http://localhost/api/v1/supervisor/attendance/submit", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${SUPERVISOR_TOKEN}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            siteId: SITE_A1_ID,
            attendanceDate: TODAY,
            records: [
              {
                employeeId: WORKER_1_ID,
                inTime: `${TODAY}T17:00:00Z`,
                outTime: `${TODAY}T08:00:00Z`, // OUT before IN!
              },
            ],
          }),
        }),
        env,
      );

      expect(res.status).toBe(400);
      const json: any = await res.json();
      expect(json.error.message).toContain("Punch OUT time must be");
    });

    it("3.6 Rejects invalid break interval falling outside punch time bounds", async () => {
      const res = await worker.fetch(
        new Request("http://localhost/api/v1/supervisor/attendance/submit", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${SUPERVISOR_TOKEN}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            siteId: SITE_A1_ID,
            attendanceDate: TODAY,
            records: [
              {
                employeeId: WORKER_1_ID,
                inTime: `${TODAY}T08:00:00Z`,
                outTime: `${TODAY}T17:00:00Z`,
                breaks: [
                  {
                    startTime: `${TODAY}T07:00:00Z`, // Before punch IN!
                    endTime: `${TODAY}T07:30:00Z`,
                  },
                ],
              },
            ],
          }),
        }),
        env,
      );

      expect(res.status).toBe(400);
      const json: any = await res.json();
      expect(json.error.message).toContain("must fall entirely within punch times");
    });

    it("3.7 Rejects overlapping break intervals", async () => {
      const res = await worker.fetch(
        new Request("http://localhost/api/v1/supervisor/attendance/submit", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${SUPERVISOR_TOKEN}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            siteId: SITE_A1_ID,
            attendanceDate: TODAY,
            records: [
              {
                employeeId: WORKER_1_ID,
                inTime: `${TODAY}T08:00:00Z`,
                outTime: `${TODAY}T17:00:00Z`,
                breaks: [
                  { startTime: `${TODAY}T12:00:00Z`, endTime: `${TODAY}T13:00:00Z` },
                  { startTime: `${TODAY}T12:30:00Z`, endTime: `${TODAY}T13:30:00Z` }, // Overlaps!
                ],
              },
            ],
          }),
        }),
        env,
      );

      expect(res.status).toBe(400);
      const json: any = await res.json();
      expect(json.error.message).toContain("Overlapping break intervals");
    });
  });

  // ============================================================================
  // 4. CROSS-WORKER & CROSS-SITE SECURITY VIOLATIONS
  // ============================================================================
  describe("4. Cross-Worker & Cross-Site Security Injection Defenses", () => {
    beforeEach(async () => {
      syncDb.exec(`
        INSERT INTO attendance_supervisor_assignments
        (id, supervisor_user_id, client_company_id, site_id, shift_id, start_date, status, assigned_by_user_id)
        VALUES
        ('asg_sup_01', '${SUPERVISOR_USER_ID}', '${CLIENT_A_ID}', '${SITE_A1_ID}', NULL, '${TODAY}', 'ACTIVE', '${OPS_USER_ID}');
      `);
    });

    it("4.1 Rejects attempt to record attendance for a worker deployed at a DIFFERENT client/site (Worker 3 at Site B1)", async () => {
      const res = await worker.fetch(
        new Request("http://localhost/api/v1/supervisor/attendance/submit", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${SUPERVISOR_TOKEN}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            siteId: SITE_A1_ID,
            attendanceDate: TODAY,
            records: [
              {
                employeeId: WORKER_3_ID, // Deployed to Client B Site B1!
                inTime: `${TODAY}T08:00:00Z`,
                outTime: `${TODAY}T17:00:00Z`,
              },
            ],
          }),
        }),
        env,
      );

      expect(res.status).toBe(403);
      const json: any = await res.json();
      expect(json.error.message).toContain("Security violation: Worker");
      expect(json.error.message).toContain("does not have an active deployment at worksite");
    });

    it("4.2 Rejects attendance submission to an unassigned worksite", async () => {
      const res = await worker.fetch(
        new Request("http://localhost/api/v1/supervisor/attendance/submit", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${SUPERVISOR_TOKEN}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            siteId: SITE_B1_ID, // Unassigned!
            attendanceDate: TODAY,
            records: [
              {
                employeeId: WORKER_3_ID,
                inTime: `${TODAY}T08:00:00Z`,
                outTime: `${TODAY}T17:00:00Z`,
              },
            ],
          }),
        }),
        env,
      );

      expect(res.status).toBe(403);
    });
  });

  // ============================================================================
  // 5. ATTENDANCE CORRECTIONS AUDIT TRAIL
  // ============================================================================
  describe("5. Attendance Corrections & Immutable Audit Trail", () => {
    beforeEach(async () => {
      syncDb.exec(`
        INSERT INTO attendance_supervisor_assignments
        (id, supervisor_user_id, client_company_id, site_id, shift_id, start_date, status, assigned_by_user_id)
        VALUES
        ('asg_sup_01', '${SUPERVISOR_USER_ID}', '${CLIENT_A_ID}', '${SITE_A1_ID}', NULL, '${TODAY}', 'ACTIVE', '${OPS_USER_ID}');
      `);
    });

    it("5.1 Updating existing attendance record records previous state in attendance_corrections_audit", async () => {
      // 1. Initial submission: Half day (4 hours)
      const firstRes = await worker.fetch(
        new Request("http://localhost/api/v1/supervisor/attendance/submit", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${SUPERVISOR_TOKEN}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            siteId: SITE_A1_ID,
            attendanceDate: TODAY,
            records: [
              {
                employeeId: WORKER_1_ID,
                inTime: `${TODAY}T08:00:00Z`,
                outTime: `${TODAY}T11:00:00Z`, // 180 mins -> HALF_DAY
              },
            ],
          }),
        }),
        env,
      );
      expect(firstRes.status).toBe(200);

      // 2. Correction submission: Full day (8 hours)
      const updateRes = await worker.fetch(
        new Request("http://localhost/api/v1/supervisor/attendance/submit", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${SUPERVISOR_TOKEN}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            siteId: SITE_A1_ID,
            attendanceDate: TODAY,
            records: [
              {
                employeeId: WORKER_1_ID,
                inTime: `${TODAY}T08:00:00Z`,
                outTime: `${TODAY}T17:00:00Z`,
                breaks: [{ startTime: `${TODAY}T13:00:00Z`, endTime: `${TODAY}T14:00:00Z` }],
                correctionReason: "Worker completed overtime shift after midday verification",
              },
            ],
          }),
        }),
        env,
      );
      expect(updateRes.status).toBe(200);

      // Verify audit table captured previous state and reason
      const audits: any = syncDb
        .prepare(`SELECT * FROM attendance_corrections_audit WHERE employee_id = ?`)
        .all(WORKER_1_ID);

      expect(audits.length).toBe(1);
      expect(audits[0].previous_status).toBe("HALF_DAY");
      expect(audits[0].new_status).toBe("PRESENT");
      expect(audits[0].previous_work_minutes).toBe(180);
      expect(audits[0].new_work_minutes).toBe(480);
      expect(audits[0].reason).toContain("Worker completed overtime shift");
    });
  });

  // ============================================================================
  // 6. CLIENT PORTAL & OPERATIONS VISIBILITY
  // ============================================================================
  describe("6. Client Portal & Operations Visibility", () => {
    beforeEach(async () => {
      // Create supervisor attendance
      syncDb.exec(`
        INSERT INTO attendance_records
        (id, employee_id, deployment_id, client_company_id, site_id, attendance_date, status, total_work_minutes, entry_source, recorded_by_user_id)
        VALUES
        ('att_rec_01', '${WORKER_1_ID}', '${DEPLOYMENT_1_ID}', '${CLIENT_A_ID}', '${SITE_A1_ID}', '${TODAY}', 'PRESENT', 480, 'SUPERVISOR', '${SUPERVISOR_USER_ID}');
      `);
    });

    it("6.1 Operations Live Attendance table displays supervisor attribution and entry source badge", async () => {
      const res = await worker.fetch(
        new Request(`http://localhost/api/v1/attendance?date=${TODAY}`, {
          method: "GET",
          headers: { Authorization: `Bearer ${OPS_TOKEN}` },
        }),
        env,
      );

      expect(res.status).toBe(200);
      const json: any = await res.json();
      const records = json.data.attendanceRecords || json.data.records;
      const rec = records.find((r: any) => r.id === "att_rec_01");
      expect(rec).toBeDefined();
      expect(rec.entrySource).toBe("SUPERVISOR");
    });

    it("6.2 Client Portal A sees supervisor attendance for own workers", async () => {
      const res = await worker.fetch(
        new Request(`http://localhost/api/v1/client/attendance?date=${TODAY}`, {
          method: "GET",
          headers: { Authorization: `Bearer ${CLIENT_A_TOKEN}` },
        }),
        env,
      );

      expect(res.status).toBe(200);
      const json: any = await res.json();
      const records = json.data.attendanceRecords || json.data.records;
      expect(records.some((r: any) => r.id === "att_rec_01")).toBe(true);
    });

    it("6.3 Client Portal B is strictly prevented from seeing Client A's supervisor records (Tenant Isolation)", async () => {
      const res = await worker.fetch(
        new Request(`http://localhost/api/v1/client/attendance?date=${TODAY}`, {
          method: "GET",
          headers: { Authorization: `Bearer ${CLIENT_B_TOKEN}` },
        }),
        env,
      );

      expect(res.status).toBe(200);
      const json: any = await res.json();
      const records = json.data.attendanceRecords || json.data.records;
      expect(records.some((r: any) => r.id === "att_rec_01")).toBe(false);
    });
  });

  // ============================================================================
  // 7. WEB UI RENDERING CHECKS
  // ============================================================================
  describe("7. Web UI Components Rendering", () => {
    it("7.1 Renders Operations Supervisor Assignments View with metrics and action buttons", () => {
      const html = renderSupervisorAssignmentsView({
        assignments: [
          {
            id: "asg-01",
            supervisorUserId: SUPERVISOR_USER_ID,
            supervisorName: "Supervisor Alpha",
            supervisorEmail: "sup@alpha.com",
            supervisorPhone: "9876543210",
            clientCompanyId: CLIENT_A_ID,
            clientCompanyName: "Alpha Corp",
            siteId: SITE_A1_ID,
            siteName: "Plant 1",
            shiftId: SHIFT_DAY_ID,
            shiftName: "Day Shift",
            startDate: TODAY,
            endDate: null,
            status: "ACTIVE",
            notes: null,
            assignedByUserId: OPS_USER_ID,
            revokedAt: null,
            revocationReason: null,
            revokedByUserId: null,
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          },
        ],
      });

      expect(html).toContain("Attendance Supervisor System");
      expect(html).toContain("Supervisor Alpha");
      expect(html).toContain("Alpha Corp");
      expect(html).toContain("Plant 1");
      expect(html).toContain("+ Assign Supervisor");
      expect(html).toContain("ACTIVE");
    });

    it("7.2 Renders Supervisor Attendance Recording View with mobile-responsive layout and central authority banner", () => {
      const html = renderSupervisorAttendanceView({
        roster: {
          site: {
            id: SITE_A1_ID,
            name: "Alpha Plant 1",
            clientCompanyId: CLIENT_A_ID,
            clientCompanyName: "Alpha Corp",
          },
          shift: {
            id: SHIFT_DAY_ID,
            name: "Day Shift (8-5)",
            startTime: "08:00",
            endTime: "17:00",
          },
          attendanceDate: TODAY,
          workers: [
            {
              employeeId: WORKER_1_ID,
              employeeCode: "EMP-001",
              fullName: "Ramesh Kumar",
              trade: "Welder",
              deploymentId: DEPLOYMENT_1_ID,
              shiftId: SHIFT_DAY_ID,
              existingRecord: null,
            },
          ],
        },
      });

      expect(html).toContain("Alpha Plant 1");
      expect(html).toContain("Ramesh Kumar");
      expect(html).toContain("Welder");
      expect(html).toContain("Submit to Central Server");
      expect(html).toContain("Break Interval");
      expect(html).toContain("SERVER CONNECTED");
    });
  });
});
