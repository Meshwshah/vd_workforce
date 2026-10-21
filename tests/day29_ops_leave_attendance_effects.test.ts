import { describe, it, expect, beforeEach } from "vitest";
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import { D1Database } from "@vd/database";
import { SystemRole } from "@vd/shared";
import worker, {
  hashToken,
  hashPassword,
  Env,
} from "../apps/api/src/index";
import {
  renderOpsLeaveQueueView,
  renderLeaveApprovalModal,
  renderLeaveRejectionModal,
} from "../apps/web/src/components/leaves";

/**
 * Creates an in-memory SQLite database initialized with all migrations up to Day 29 (0014).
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

describe("Day 29: Operations Leave Approval Queue & Leave Effect on Attendance/Payroll", () => {
  let syncDb: DatabaseSync;
  let d1: D1Database;
  let env: Env;

  const opsToken = "test-token-ops-day29-1234567890";
  const emp1Token = "test-token-emp1-day29-1234567890";
  const emp2Token = "test-token-emp2-day29-1234567890";

  const clientAId = "00000000-0000-4000-8000-000000000101";
  const siteAId = "00000000-0000-4000-8000-000000000201";
  const shiftAId = "00000000-0000-4000-8000-000000000301";

  const emp1Id = "00000000-0000-4000-8000-000000000401";
  const emp2Id = "00000000-0000-4000-8000-000000000402";
  const emp3Id = "00000000-0000-4000-8000-000000000403";

  const dep1Id = "00000000-0000-4000-8000-000000000501";
  const dep2Id = "00000000-0000-4000-8000-000000000502";
  const dep3Id = "00000000-0000-4000-8000-000000000503";

  beforeEach(async () => {
    const dbSetup = setupTestDb();
    syncDb = dbSetup.syncDb;
    d1 = dbSetup.d1;

    env = {
      DB: d1,
      JWT_SECRET: "test-jwt-secret-key-32-bytes-minimum-size!!",
      ENVIRONMENT: "test",
    };

    const nowIso = new Date().toISOString();
    const expiresIso = new Date(Date.now() + 86400000).toISOString();

    // 1. Roles
    syncDb.exec(`
      INSERT INTO roles (id, name, description) VALUES
        ('role-ops', 'OPS', 'Operations Staff'),
        ('role-employee', 'EMPLOYEE', 'Workforce Field Employee');
    `);

    // 2. Client Company, Site, Shift
    syncDb.exec(`
      INSERT INTO client_companies (id, company_name, trade_name, status, punch_policy, created_at, updated_at)
      VALUES ('${clientAId}', 'Tata Precision Ltd', 'Tata Precision', 'ACTIVE', 'GPS', '${nowIso}', '${nowIso}');
    `);
    syncDb.exec(`
      INSERT INTO sites (id, client_company_id, site_name, site_code, latitude, longitude, geofence_radius_meters, status, created_at, updated_at)
      VALUES ('${siteAId}', '${clientAId}', 'Sanand Plant 1', 'SITE-SANAND-01', 19.0760, 72.8777, 200, 'ACTIVE', '${nowIso}', '${nowIso}');
    `);
    syncDb.exec(`
      INSERT INTO shifts (id, client_company_id, site_id, shift_name, shift_code, start_time, end_time, grace_time_minutes, break_duration_minutes, status, created_at, updated_at)
      VALUES ('${shiftAId}', '${clientAId}', '${siteAId}', 'General Day', 'GEN-01', '08:00', '17:00', 15, 60, 'ACTIVE', '${nowIso}', '${nowIso}');
    `);

    // 3. Employees (Master records)
    syncDb.exec(`
      INSERT INTO employees (id, employee_code, full_name, phone, trade, employment_status, created_at, updated_at)
      VALUES 
        ('${emp1Id}', 'VDWF-2026-0001', 'Anand Verma', '+919876543210', 'CNC Operator', 'ACTIVE', '${nowIso}', '${nowIso}'),
        ('${emp2Id}', 'VDWF-2026-0002', 'Pooja Sharma', '+919876543211', 'Quality Inspector', 'ACTIVE', '${nowIso}', '${nowIso}'),
        ('${emp3Id}', 'VDWF-2026-0003', 'Deepak Patel', '+919876543212', 'Assembler', 'ACTIVE', '${nowIso}', '${nowIso}');
    `);

    // 4. Deployments
    syncDb.exec(`
      INSERT INTO deployments (id, employee_id, client_company_id, site_id, shift_id, start_date, billing_rate_paise, trade, status, created_at, updated_at)
      VALUES 
        ('${dep1Id}', '${emp1Id}', '${clientAId}', '${siteAId}', '${shiftAId}', '2026-01-01', 85000, 'CNC Operator', 'ACTIVE', '${nowIso}', '${nowIso}'),
        ('${dep2Id}', '${emp2Id}', '${clientAId}', '${siteAId}', '${shiftAId}', '2026-01-01', 90000, 'Quality Inspector', 'ACTIVE', '${nowIso}', '${nowIso}'),
        ('${dep3Id}', '${emp3Id}', '${clientAId}', '${siteAId}', '${shiftAId}', '2026-01-01', 80000, 'Assembler', 'ACTIVE', '${nowIso}', '${nowIso}');
    `);

    // 5. Users and Sessions
    const passwordHash = await hashPassword("ValidPassword123!");

    // Ops user
    syncDb.exec(`
      INSERT INTO users (id, role_id, email, password_hash, status, created_at, updated_at)
      VALUES ('user-ops-1', 'role-ops', 'ops@vdworkforce.com', '${passwordHash}', 'ACTIVE', '${nowIso}', '${nowIso}');
    `);
    const opsHash = await hashToken(opsToken);
    syncDb.exec(`
      INSERT INTO user_sessions (id, user_id, token_hash, expires_at, created_at, last_active_at)
      VALUES ('sess-ops-1', 'user-ops-1', '${opsHash}', '${expiresIso}', '${nowIso}', '${nowIso}');
    `);

    // Employee 1 user
    syncDb.exec(`
      INSERT INTO users (id, role_id, employee_id, email, password_hash, status, created_at, updated_at)
      VALUES ('user-emp-1', 'role-employee', '${emp1Id}', 'anand@vdworkforce.com', '${passwordHash}', 'ACTIVE', '${nowIso}', '${nowIso}');
    `);
    const emp1Hash = await hashToken(emp1Token);
    syncDb.exec(`
      INSERT INTO user_sessions (id, user_id, token_hash, expires_at, created_at, last_active_at)
      VALUES ('sess-emp-1', 'user-emp-1', '${emp1Hash}', '${expiresIso}', '${nowIso}', '${nowIso}');
    `);

    // Employee 2 user
    syncDb.exec(`
      INSERT INTO users (id, role_id, employee_id, email, password_hash, status, created_at, updated_at)
      VALUES ('user-emp-2', 'role-employee', '${emp2Id}', 'pooja@vdworkforce.com', '${passwordHash}', 'ACTIVE', '${nowIso}', '${nowIso}');
    `);
    const emp2Hash = await hashToken(emp2Token);
    syncDb.exec(`
      INSERT INTO user_sessions (id, user_id, token_hash, expires_at, created_at, last_active_at)
      VALUES ('sess-emp-2', 'user-emp-2', '${emp2Hash}', '${expiresIso}', '${nowIso}', '${nowIso}');
    `);
  });

  // =========================================================================
  // SUBTASK 1: OPS LEAVE APPROVAL QUEUE & DECISION WORKFLOWS
  // =========================================================================

  it("1. Ops lists all workforce leave requests with status and details", async () => {
    // Employee 1 applies for leave
    await worker.fetch(new Request("http://localhost/api/v1/leaves/apply", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${emp1Token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        leaveType: "CASUAL",
        startDate: "2026-10-25",
        endDate: "2026-10-25",
        daysCount: 1.0,
        reason: "Family event",
      }),
    }), env);

    const opsReq = new Request("http://localhost/api/v1/ops/leaves", {
      headers: { Authorization: `Bearer ${opsToken}` },
    });
    const opsRes = await worker.fetch(opsReq, env);
    expect(opsRes.status).toBe(200);

    const body = (await opsRes.json()) as any;
    expect(body.success).toBe(true);
    expect(body.data.leaveRequests).toHaveLength(1);
    expect(body.data.leaveRequests[0].employeeName).toBe("Anand Verma");
    expect(body.data.leaveRequests[0].employeeCode).toBe("VDWF-2026-0001");
    expect(body.data.leaveRequests[0].status).toBe("PENDING");
  });

  it("2. Ops approves pending leave request, moving balance from pending to used", async () => {
    // 1. Employee applies
    const applyRes = await worker.fetch(new Request("http://localhost/api/v1/leaves/apply", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${emp1Token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        leaveType: "CASUAL",
        startDate: "2026-10-25",
        endDate: "2026-10-25",
        daysCount: 1.0,
        reason: "Urgent personal work",
      }),
    }), env);
    const leaveId = ((await applyRes.json()) as any).data.id;

    // 2. Ops approves
    const decideReq = new Request(`http://localhost/api/v1/ops/leaves/${leaveId}/decide`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${opsToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ action: "APPROVE" }),
    });
    const decideRes = await worker.fetch(decideReq, env);
    expect(decideRes.status).toBe(200);

    const decideBody = (await decideRes.json()) as any;
    expect(decideBody.success).toBe(true);
    expect(decideBody.data.status).toBe("APPROVED");
    expect(decideBody.data.approvedByUserId).toBe("user-ops-1");

    // 3. Verify balance: pending = 0, used = 1.0, available = 11.0
    const balRes = await worker.fetch(new Request("http://localhost/api/v1/employee/leave-balances", {
      headers: { Authorization: `Bearer ${emp1Token}` },
    }), env);
    const balBody = (await balRes.json()) as any;
    const cl = balBody.data.find((b: any) => b.leaveType === "CASUAL");
    expect(cl.pendingDays).toBe(0);
    expect(cl.usedDays).toBe(1.0);
    expect(cl.availableDays).toBe(11.0);

    // 4. Audit Log
    const audit = syncDb.prepare("SELECT * FROM audit_logs WHERE entity_id = ? AND action = 'LEAVE_APPROVED'").get(leaveId) as any;
    expect(audit).toBeDefined();
    expect(audit.actor_user_id).toBe("user-ops-1");
  });

  it("3. Ops rejects pending leave request with mandatory reason, restoring balance", async () => {
    // 1. Employee applies
    const applyRes = await worker.fetch(new Request("http://localhost/api/v1/leaves/apply", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${emp1Token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        leaveType: "SICK",
        startDate: "2026-10-28",
        endDate: "2026-10-28",
        daysCount: 1.0,
        reason: "Mild headache",
      }),
    }), env);
    const leaveId = ((await applyRes.json()) as any).data.id;

    // 2. Rejection fails without reason
    const failReq = new Request(`http://localhost/api/v1/ops/leaves/${leaveId}/decide`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${opsToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ action: "REJECT", rejectionReason: "  " }),
    });
    const failRes = await worker.fetch(failReq, env);
    expect(failRes.status).toBe(400);

    // 3. Rejection succeeds with valid reason
    const decideReq = new Request(`http://localhost/api/v1/ops/leaves/${leaveId}/decide`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${opsToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        action: "REJECT",
        rejectionReason: "Critical client audit on shop floor",
      }),
    });
    const decideRes = await worker.fetch(decideReq, env);
    expect(decideRes.status).toBe(200);

    const decideBody = (await decideRes.json()) as any;
    expect(decideBody.data.status).toBe("REJECTED");
    expect(decideBody.data.rejectionReason).toBe("Critical client audit on shop floor");

    // 4. Verify balance restored
    const balRes = await worker.fetch(new Request("http://localhost/api/v1/employee/leave-balances", {
      headers: { Authorization: `Bearer ${emp1Token}` },
    }), env);
    const balBody = (await balRes.json()) as any;
    const sl = balBody.data.find((b: any) => b.leaveType === "SICK");
    expect(sl.pendingDays).toBe(0);
    expect(sl.usedDays).toBe(0);
    expect(sl.availableDays).toBe(12.0);
  });

  // =========================================================================
  // SUBTASK 2: LEAVE EFFECT ON ATTENDANCE & PAYROLL (PAID / UNPAID FLAGS)
  // =========================================================================

  it("4. Auto-marking absences converts approved leave to ON_LEAVE and preserves paid/unpaid flags", async () => {
    const targetDate = "2026-10-25";

    // 1. Employee 1 has APPROVED Casual Leave (Paid)
    const apply1Res = await worker.fetch(new Request("http://localhost/api/v1/leaves/apply", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${emp1Token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        leaveType: "CASUAL",
        startDate: targetDate,
        endDate: targetDate,
        daysCount: 1.0,
        reason: "Family function",
      }),
    }), env);
    const leave1Id = ((await apply1Res.json()) as any).data.id;
    await worker.fetch(new Request(`http://localhost/api/v1/ops/leaves/${leave1Id}/decide`, {
      method: "POST",
      headers: { Authorization: `Bearer ${opsToken}`, "Content-Type": "application/json" },
      body: JSON.stringify({ action: "APPROVE" }),
    }), env);

    // 2. Employee 2 has APPROVED Unpaid Leave (Loss of Pay)
    const apply2Res = await worker.fetch(new Request("http://localhost/api/v1/leaves/apply", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${emp2Token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        leaveType: "UNPAID",
        startDate: targetDate,
        endDate: targetDate,
        daysCount: 1.0,
        reason: "Personal urgent leave",
      }),
    }), env);
    const leave2Id = ((await apply2Res.json()) as any).data.id;
    await worker.fetch(new Request(`http://localhost/api/v1/ops/leaves/${leave2Id}/decide`, {
      method: "POST",
      headers: { Authorization: `Bearer ${opsToken}`, "Content-Type": "application/json" },
      body: JSON.stringify({ action: "APPROVE" }),
    }), env);

    // 3. Employee 3 has NO leave

    // 4. Run auto-mark absences for targetDate
    const autoReq = new Request(`http://localhost/api/v1/attendance/auto-mark-absences?date=${targetDate}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${opsToken}` },
    });
    const autoRes = await worker.fetch(autoReq, env);
    expect(autoRes.status).toBe(200);
    const autoBody = (await autoRes.json()) as any;
    expect(autoBody.data.markedOnLeave).toBe(2);
    expect(autoBody.data.markedAbsent).toBe(1);

    // 5. Inspect generated attendance records
    // Employee 1: ON_LEAVE, isPaid = true
    const rec1 = syncDb.prepare("SELECT * FROM attendance_records WHERE employee_id = ? AND attendance_date = ?").get(emp1Id, targetDate) as any;
    expect(rec1).toBeDefined();
    expect(rec1.status).toBe("ON_LEAVE");
    expect(Boolean(rec1.is_paid)).toBe(true);
    expect(rec1.leave_request_id).toBe(leave1Id);

    // Employee 2: ON_LEAVE, isPaid = false
    const rec2 = syncDb.prepare("SELECT * FROM attendance_records WHERE employee_id = ? AND attendance_date = ?").get(emp2Id, targetDate) as any;
    expect(rec2).toBeDefined();
    expect(rec2.status).toBe("ON_LEAVE");
    expect(Boolean(rec2.is_paid)).toBe(false);
    expect(rec2.leave_request_id).toBe(leave2Id);

    // Employee 3: ABSENT, isPaid = false
    const rec3 = syncDb.prepare("SELECT * FROM attendance_records WHERE employee_id = ? AND attendance_date = ?").get(emp3Id, targetDate) as any;
    expect(rec3).toBeDefined();
    expect(rec3.status).toBe("ABSENT");
    expect(Boolean(rec3.is_paid)).toBe(false);
  });

  // =========================================================================
  // SUBTASK 3: UI INTEGRATION & DECISION MODALS
  // =========================================================================

  it("5. Renders Ops Leave Queue view and Decision modals", () => {
    const mockContext = {
      user: {
        id: "user-ops-1",
        roleId: "role-ops",
        roleName: SystemRole.OPS,
        clientCompanyId: null,
        instituteId: null,
        employeeId: null,
        email: "ops@vdworkforce.com",
        phone: "9876543210",
        status: "ACTIVE",
        lastLoginAt: null,
        createdAt: new Date().toISOString(),
      },
      role: SystemRole.OPS,
      token: "mock-token",
      isAuthenticated: true,
      isLoading: false,
      error: null,
      activePath: "/ops/leaves",
    };

    const mockRecords = [
      {
        id: "leave-rec-1",
        employeeId: emp1Id,
        employeeName: "Anand Verma",
        employeeCode: "VDWF-2026-0001",
        leaveType: "CASUAL" as const,
        startDate: "2026-10-25",
        endDate: "2026-10-26",
        daysCount: 2.0,
        isPaid: true,
        reason: "Family function in hometown",
        status: "PENDING" as const,
        approvedByUserId: null,
        approvedByName: null,
        approvedAt: null,
        rejectionReason: null,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    ];

    const html = renderOpsLeaveQueueView(mockContext, {
      leaveRequests: mockRecords,
      total: 1,
      page: 1,
      limit: 10,
    });

    expect(html).toContain("Leave Approval Queue & Decision Hub");
    expect(html).toContain("Anand Verma");
    expect(html).toContain("CASUAL");
    expect(html).toContain("PAID LEAVE");
    expect(html).toContain("Approve");
    expect(html).toContain("Reject");

    // Modal rendering
    const approveModal = renderLeaveApprovalModal();
    expect(approveModal).toContain("Authorize Employee Leave");
    expect(approveModal).toContain("Confirm & Authorize Leave");

    const rejectModal = renderLeaveRejectionModal();
    expect(rejectModal).toContain("Reject Leave Request");
    expect(rejectModal).toContain("Mandatory Rejection Reason");
  });
});
