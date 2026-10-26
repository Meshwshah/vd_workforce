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
  renderOvertimeManagementView,
  renderOvertimeApprovalModal,
  renderOvertimeRejectionModal,
} from "../apps/web/src/components/overtime";

/**
 * Creates an in-memory SQLite database initialized with all migrations up to Day 25.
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

describe("Day 27: Client Portal Overtime Approval & Attendance End-to-End Tests", () => {
  let syncDb: DatabaseSync;
  let d1: D1Database;
  let env: Env;

  const opsToken = "test-token-ops-day27-sec-1234567890";
  const clientAToken = "test-token-client-a-day27-1234567890";
  const clientBToken = "test-token-client-b-day27-1234567890";
  const empToken = "test-token-emp-day27-1234567890";

  const clientAId = "00000000-0000-4000-8000-000000000101";
  const clientBId = "00000000-0000-4000-8000-000000000102";

  const siteAId = "00000000-0000-4000-8000-000000000201";
  const siteBId = "00000000-0000-4000-8000-000000000202";

  const shiftAId = "00000000-0000-4000-8000-000000000301";
  const shiftBId = "00000000-0000-4000-8000-000000000302";

  const emp1Id = "00000000-0000-4000-8000-000000000401";
  const emp2Id = "00000000-0000-4000-8000-000000000402";

  const dep1Id = "00000000-0000-4000-8000-000000000501";
  const dep2Id = "00000000-0000-4000-8000-000000000502";

  const ot1Id = "00000000-0000-4000-8000-000000000601";
  const ot2Id = "00000000-0000-4000-8000-000000000602";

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
        ('role-client', 'CLIENT', 'Client Representative'),
        ('role-employee', 'EMPLOYEE', 'Workforce Field Employee');
    `);

    // 2. Client Companies
    syncDb.exec(`
      INSERT INTO client_companies (id, company_name, trade_name, status, punch_policy, created_at, updated_at)
      VALUES 
        ('${clientAId}', 'Tata Precision Ltd', 'Tata Precision', 'ACTIVE', 'GPS', '${nowIso}', '${nowIso}'),
        ('${clientBId}', 'Bajaj Automotive Ltd', 'Bajaj Auto', 'ACTIVE', 'GPS', '${nowIso}', '${nowIso}');
    `);

    // 3. Sites
    syncDb.exec(`
      INSERT INTO sites (id, client_company_id, site_name, site_code, latitude, longitude, geofence_radius_meters, status, created_at, updated_at)
      VALUES 
        ('${siteAId}', '${clientAId}', 'Sanand Plant 1', 'SITE-SANAND-01', 19.0760, 72.8777, 200, 'ACTIVE', '${nowIso}', '${nowIso}'),
        ('${siteBId}', '${clientBId}', 'Chakan Plant 2', 'SITE-CHAKAN-02', 18.7500, 73.8500, 200, 'ACTIVE', '${nowIso}', '${nowIso}');
    `);

    // 4. Shifts
    syncDb.exec(`
      INSERT INTO shifts (id, client_company_id, site_id, shift_name, shift_code, start_time, end_time, grace_time_minutes, break_duration_minutes, status, created_at, updated_at)
      VALUES 
        ('${shiftAId}', '${clientAId}', '${siteAId}', 'General Day', 'GEN-01', '08:00', '17:00', 15, 60, 'ACTIVE', '${nowIso}', '${nowIso}'),
        ('${shiftBId}', '${clientBId}', '${siteBId}', 'Morning Shift', 'MRN-01', '06:00', '14:30', 15, 30, 'ACTIVE', '${nowIso}', '${nowIso}');
    `);

    // 5. Employees (Lifelong invariant: No client_company_id!)
    syncDb.exec(`
      INSERT INTO employees (id, employee_code, full_name, phone, trade, employment_status, created_at, updated_at)
      VALUES 
        ('${emp1Id}', 'VDWF-2026-0001', 'Anand Verma', '+919876543210', 'CNC Operator', 'ACTIVE', '${nowIso}', '${nowIso}'),
        ('${emp2Id}', 'VDWF-2026-0002', 'Pooja Sharma', '+919876543211', 'Quality Inspector', 'ACTIVE', '${nowIso}', '${nowIso}');
    `);

    // 6. Deployments
    syncDb.exec(`
      INSERT INTO deployments (id, employee_id, client_company_id, site_id, shift_id, start_date, billing_rate_paise, trade, status, created_at, updated_at)
      VALUES 
        ('${dep1Id}', '${emp1Id}', '${clientAId}', '${siteAId}', '${shiftAId}', '2026-01-01', 85000, 'CNC Operator', 'ACTIVE', '${nowIso}', '${nowIso}'),
        ('${dep2Id}', '${emp2Id}', '${clientBId}', '${siteBId}', '${shiftBId}', '2026-01-01', 90000, 'Quality Inspector', 'ACTIVE', '${nowIso}', '${nowIso}');
    `);

    // 7. Users and Sessions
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

    // Client A user
    syncDb.exec(`
      INSERT INTO users (id, role_id, client_company_id, email, password_hash, status, created_at, updated_at)
      VALUES ('user-client-a', 'role-client', '${clientAId}', 'manager@tataprecision.com', '${passwordHash}', 'ACTIVE', '${nowIso}', '${nowIso}');
    `);
    const clientAHash = await hashToken(clientAToken);
    syncDb.exec(`
      INSERT INTO user_sessions (id, user_id, token_hash, expires_at, created_at, last_active_at)
      VALUES ('sess-client-a', 'user-client-a', '${clientAHash}', '${expiresIso}', '${nowIso}', '${nowIso}');
    `);

    // Client B user
    syncDb.exec(`
      INSERT INTO users (id, role_id, client_company_id, email, password_hash, status, created_at, updated_at)
      VALUES ('user-client-b', 'role-client', '${clientBId}', 'manager@bajajauto.com', '${passwordHash}', 'ACTIVE', '${nowIso}', '${nowIso}');
    `);
    const clientBHash = await hashToken(clientBToken);
    syncDb.exec(`
      INSERT INTO user_sessions (id, user_id, token_hash, expires_at, created_at, last_active_at)
      VALUES ('sess-client-b', 'user-client-b', '${clientBHash}', '${expiresIso}', '${nowIso}', '${nowIso}');
    `);

    // Employee 1 user
    syncDb.exec(`
      INSERT INTO users (id, role_id, employee_id, email, password_hash, status, created_at, updated_at)
      VALUES ('user-emp-1', 'role-employee', '${emp1Id}', 'anand@vdworkforce.com', '${passwordHash}', 'ACTIVE', '${nowIso}', '${nowIso}');
    `);
    const empHash = await hashToken(empToken);
    syncDb.exec(`
      INSERT INTO user_sessions (id, user_id, token_hash, expires_at, created_at, last_active_at)
      VALUES ('sess-emp-1', 'user-emp-1', '${empHash}', '${expiresIso}', '${nowIso}', '${nowIso}');
    `);

    // 8. Pending Overtime Records
    syncDb.exec(`
      INSERT INTO overtime_requests (
        id, employee_id, deployment_id, client_company_id, site_id, shift_id,
        overtime_date, ot_minutes, ot_hours, hourly_rate_paise, rate_multiplier,
        estimated_pay_paise, status, notes, created_at, updated_at
      ) VALUES
        ('${ot1Id}', '${emp1Id}', '${dep1Id}', '${clientAId}', '${siteAId}', '${shiftAId}', '2026-10-25', 120, 2.0, 10000, 2.0, 40000, 'PENDING', 'Urgent batch production', '${nowIso}', '${nowIso}'),
        ('${ot2Id}', '${emp2Id}', '${dep2Id}', '${clientBId}', '${siteBId}', '${shiftBId}', '2026-10-25', 90, 1.5, 12000, 2.0, 36000, 'PENDING', 'Tooling maintenance', '${nowIso}', '${nowIso}');
    `);
  });

  // =========================================================================
  // SUBTASK 1: CLIENT PORTAL OVERTIME APPROVAL & REJECTION
  // =========================================================================

  it("1. Client Portal queries own overtime records with strict tenant filtering", async () => {
    const req = new Request("http://localhost/api/v1/client/overtime", {
      headers: { Authorization: `Bearer ${clientAToken}` },
    });
    const res = await worker.fetch(req, env);
    expect(res.status).toBe(200);

    const body = (await res.json()) as any;
    expect(body.success).toBe(true);
    expect(body.data.overtimeRequests).toHaveLength(1);
    expect(body.data.overtimeRequests[0].id).toBe(ot1Id);
    expect(body.data.overtimeRequests[0].clientCompanyId).toBe(clientAId);
    expect(body.data.overtimeRequests[0].status).toBe("PENDING");
  });

  it("2. Client successfully approves own company overtime claim", async () => {
    const req = new Request(`http://localhost/api/v1/overtime/${ot1Id}/approve`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${clientAToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ approvalNotes: "Verified with shopfloor supervisor." }),
    });

    const res = await worker.fetch(req, env);
    expect(res.status).toBe(200);

    const body = (await res.json()) as any;
    expect(body.success).toBe(true);
    expect(body.data.status).toBe("APPROVED");
    expect(body.data.approvedByUserId).toBe("user-client-a");
    expect(body.data.approvedAt).toBeDefined();

    // Verify DB update
    const dbRow = syncDb.prepare("SELECT * FROM overtime_requests WHERE id = ?").get(ot1Id) as any;
    expect(dbRow.status).toBe("APPROVED");
    expect(dbRow.approved_by_user_id).toBe("user-client-a");

    // Verify Audit Log
    const auditRow = syncDb.prepare("SELECT * FROM audit_logs WHERE entity_id = ? ORDER BY created_at DESC").get(ot1Id) as any;
    expect(auditRow).toBeDefined();
    expect(auditRow.action).toBe("OVERTIME_APPROVED");
    expect(auditRow.actor_user_id).toBe("user-client-a");
  });

  it("3. Client successfully rejects overtime claim with mandatory reason", async () => {
    const req = new Request(`http://localhost/api/v1/overtime/${ot1Id}/reject`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${clientAToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ rejectionReason: "Production line was paused during this time." }),
    });

    const res = await worker.fetch(req, env);
    expect(res.status).toBe(200);

    const body = (await res.json()) as any;
    expect(body.success).toBe(true);
    expect(body.data.status).toBe("REJECTED");
    expect(body.data.rejectionReason).toBe("Production line was paused during this time.");

    // Verify DB update
    const dbRowReject = syncDb.prepare("SELECT * FROM overtime_requests WHERE id = ?").get(ot1Id) as any;
    expect(dbRowReject.status).toBe("REJECTED");
    expect(dbRowReject.rejection_reason).toBe("Production line was paused during this time.");
  });

  it("4. Client rejection fails if rejection reason is missing or whitespace only", async () => {
    const req = new Request(`http://localhost/api/v1/overtime/${ot1Id}/reject`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${clientAToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ rejectionReason: "   " }),
    });

    const res = await worker.fetch(req, env);
    expect(res.status).toBe(400);

    const body = (await res.json()) as any;
    expect(body.success).toBe(false);
  });

  it("5. Multi-tenant IDOR protection: Client A cannot approve or reject Client B's overtime", async () => {
    // Attempt approve
    const approveReq = new Request(`http://localhost/api/v1/overtime/${ot2Id}/approve`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${clientAToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ approvalNotes: "Malicious approve attempt" }),
    });
    const approveRes = await worker.fetch(approveReq, env);
    expect([403, 404]).toContain(approveRes.status);

    // Attempt reject
    const rejectReq = new Request(`http://localhost/api/v1/overtime/${ot2Id}/reject`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${clientAToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ rejectionReason: "Malicious reject attempt" }),
    });
    const rejectRes = await worker.fetch(rejectReq, env);
    expect([403, 404]).toContain(rejectRes.status);

    // Verify ot2 is still pending
    const dbRow = syncDb.prepare("SELECT status FROM overtime_requests WHERE id = ?").get(ot2Id) as any;
    expect(dbRow.status).toBe("PENDING");
  });

  it("6. Approved overtime flows back to Operations view", async () => {
    // First, client approves
    await worker.fetch(new Request(`http://localhost/api/v1/overtime/${ot1Id}/approve`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${clientAToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ approvalNotes: "Client approved." }),
    }), env);

    // Ops user lists overtime
    const opsReq = new Request("http://localhost/api/v1/overtime?status=APPROVED", {
      headers: { Authorization: `Bearer ${opsToken}` },
    });
    const opsRes = await worker.fetch(opsReq, env);
    expect(opsRes.status).toBe(200);

    const opsBody = (await opsRes.json()) as any;
    expect(opsBody.success).toBe(true);
    const approvedOt = opsBody.data.overtimeRequests.find((r: any) => r.id === ot1Id);
    expect(approvedOt).toBeDefined();
    expect(approvedOt.status).toBe("APPROVED");
    expect(approvedOt.approvedByUserId).toBe("user-client-a");
  });

  // =========================================================================
  // SUBTASK 2: END-TO-END ATTENDANCE SYNCHRONIZATION & RETRY HANDLING
  // =========================================================================

  it("7. End-to-end punch: Employee punch creates single record visible to Ops and Client", async () => {
    // Employee punches IN via mobile app
    const punchInPayload = {
      employeeId: emp1Id,
      siteId: siteAId,
      punchType: "IN",
      punchMethod: "GPS",
      latitude: 19.0760,
      longitude: 72.8777,
      accuracyMeters: 8.5,
      deviceInfo: "Pixel 7 Pro (Android 14)",
    };

    const punchReq = new Request("http://localhost/api/v1/attendance/punch", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${empToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(punchInPayload),
    });

    const punchRes = await worker.fetch(punchReq, env);
    expect(punchRes.status).toBe(201);

    const punchBody = (await punchRes.json()) as any;
    expect(punchBody.success).toBe(true);
    expect(punchBody.data.punch.punchType).toBe("IN");
    expect(punchBody.data.attendanceRecord).toBeDefined();
    const recordId = punchBody.data.attendanceRecord.id;

    // 1. Ops table view: GET /api/v1/attendance
    const opsReq = new Request("http://localhost/api/v1/attendance", {
      headers: { Authorization: `Bearer ${opsToken}` },
    });
    const opsRes = await worker.fetch(opsReq, env);
    expect(opsRes.status).toBe(200);
    const opsBody = (await opsRes.json()) as any;
    const opsRecord = opsBody.data.attendanceRecords.find((r: any) => r.id === recordId);
    expect(opsRecord).toBeDefined();
    expect(opsRecord.employeeId).toBe(emp1Id);
    expect(opsRecord.status).toBe("PRESENT");
    expect(opsRecord.firstInTime).toBeDefined();

    // 2. Client Portal view: GET /api/v1/client/attendance
    const clientReq = new Request("http://localhost/api/v1/client/attendance", {
      headers: { Authorization: `Bearer ${clientAToken}` },
    });
    const clientRes = await worker.fetch(clientReq, env);
    expect(clientRes.status).toBe(200);
    const clientBody = (await clientRes.json()) as any;
    const clientRecord = clientBody.data.attendanceRecords.find((r: any) => r.id === recordId);
    expect(clientRecord).toBeDefined();
    expect(clientRecord.id).toBe(opsRecord.id); // Same single source of truth
    expect(clientRecord.employeeId).toBe(emp1Id);
    expect(clientRecord.firstInTime).toBe(opsRecord.firstInTime);

    // 3. Different client (Client B) isolation check
    const clientBReq = new Request("http://localhost/api/v1/client/attendance", {
      headers: { Authorization: `Bearer ${clientBToken}` },
    });
    const clientBRes = await worker.fetch(clientBReq, env);
    expect(clientBRes.status).toBe(200);
    const clientBBody = (await clientBRes.json()) as any;
    const clientBRecord = clientBBody.data.attendanceRecords.find((r: any) => r.id === recordId);
    expect(clientBRecord).toBeUndefined(); // Zero leakage across tenants
  });

  it("8. Weak-network / Retry handling: server enforces duplicate prevention cooldown window", async () => {
    const punchPayload = {
      employeeId: emp1Id,
      siteId: siteAId,
      punchType: "IN",
      punchMethod: "GPS",
      latitude: 19.0760,
      longitude: 72.8777,
      accuracyMeters: 10,
    };

    // First punch
    const firstReq = new Request("http://localhost/api/v1/attendance/punch", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${empToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(punchPayload),
    });
    const firstRes = await worker.fetch(firstReq, env);
    expect(firstRes.status).toBe(201);

    // Immediate retry (simulating weak network retry under 60 seconds)
    const retryReq = new Request("http://localhost/api/v1/attendance/punch", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${empToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(punchPayload),
    });
    const retryRes = await worker.fetch(retryReq, env);
    // Duplicate punch protection blocks second punch
    expect([400, 409]).toContain(retryRes.status);
    const retryBody = (await retryRes.json()) as any;
    expect(retryBody.error.message).toContain("Duplicate punch detected");

    // Only 1 raw punch recorded in DB
    const punchesCount = syncDb.prepare("SELECT count(*) as cnt FROM attendance_punches WHERE employee_id = ?").get(emp1Id) as any;
    expect(punchesCount.cnt).toBe(1);
  });

  it("9. Punch OUT updates duration and synchronizes across Ops and Client views", async () => {
    // 1. Initial IN punch
    const inReq = new Request("http://localhost/api/v1/attendance/punch", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${empToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        employeeId: emp1Id,
        siteId: siteAId,
        punchType: "IN",
        punchMethod: "GPS",
        latitude: 19.0760,
        longitude: 72.8777,
      }),
    });
    await worker.fetch(inReq, env);

    // Fast-forward punch timestamp in DB to simulate 8-hour shift (8 hours prior to now)
    const today = new Date().toISOString().split("T")[0];
    const morningTime = new Date(Date.now() - 8 * 60 * 60 * 1000).toISOString();
    syncDb.exec(`
      UPDATE attendance_records
      SET first_in_time = '${morningTime}', created_at = '${morningTime}'
      WHERE employee_id = '${emp1Id}' AND attendance_date = '${today}';
    `);
    syncDb.exec(`
      UPDATE attendance_punches
      SET punch_time = '${morningTime}'
      WHERE employee_id = '${emp1Id}';
    `);

    // 2. Punch OUT
    const outReq = new Request("http://localhost/api/v1/attendance/punch", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${empToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        employeeId: emp1Id,
        siteId: siteAId,
        punchType: "OUT",
        punchMethod: "GPS",
        latitude: 19.0760,
        longitude: 72.8777,
      }),
    });
    const outRes = await worker.fetch(outReq, env);
    expect(outRes.status).toBe(201);

    // Verify attendanceRecord in Ops
    const opsReq = new Request(`http://localhost/api/v1/attendance?employeeId=${emp1Id}`, {
      headers: { Authorization: `Bearer ${opsToken}` },
    });
    const opsRes = await worker.fetch(opsReq, env);
    const opsBody = (await opsRes.json()) as any;
    const rec = opsBody.data.attendanceRecords[0];
    expect(rec.lastOutTime).toBeDefined();
    expect(rec.totalWorkMinutes).toBeGreaterThan(0);

    // Verify attendanceRecord in Client Portal
    const clientReq = new Request("http://localhost/api/v1/client/attendance", {
      headers: { Authorization: `Bearer ${clientAToken}` },
    });
    const clientRes = await worker.fetch(clientReq, env);
    const clientBody = (await clientRes.json()) as any;
    const clientRec = clientBody.data.attendanceRecords.find((r: any) => r.employeeId === emp1Id);
    expect(clientRec.lastOutTime).toBe(rec.lastOutTime);
    expect(clientRec.totalWorkMinutes).toBe(rec.totalWorkMinutes);
  });

  // =========================================================================
  // SUBTASK 3: UI INTEGRATION & MODAL RENDERING
  // =========================================================================

  it("10. Renders Client Overtime view with Approval and Rejection modal triggers", () => {
    const mockContext = {
      user: {
        id: "user-client-a",
        roleId: "role-client",
        roleName: SystemRole.CLIENT,
        clientCompanyId: clientAId,
        instituteId: null,
        employeeId: null,
        email: "manager@tataprecision.com",
        phone: "9876543210",
        status: "ACTIVE",
        lastLoginAt: null,
        createdAt: new Date().toISOString(),
      },
      role: SystemRole.CLIENT,
      token: "mock-token",
      isAuthenticated: true,
      isLoading: false,
      error: null,
      activePath: "/client/overtime",
    };

    const mockRecord = {
      id: ot1Id,
      employeeId: emp1Id,
      employeeCode: "VDWF-2026-0001",
      employeeName: "Anand Verma",
      employeeTrade: "CNC Operator",
      deploymentId: dep1Id,
      attendanceRecordId: null,
      clientCompanyId: clientAId,
      clientCompanyName: "Tata Precision Ltd",
      siteId: siteAId,
      siteName: "Sanand Plant 1",
      shiftId: shiftAId,
      shiftName: "General Day",
      overtimeDate: "2026-10-25",
      otMinutes: 120,
      otHours: 2.0,
      hourlyRatePaise: 10000,
      rateMultiplier: 2.0,
      estimatedPayPaise: 40000,
      status: "PENDING" as const,
      approvedByUserId: null,
      approvedByName: null,
      approvedAt: null,
      rejectionReason: null,
      notes: "Urgent batch run",
      approvalChannel: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const html = renderOvertimeManagementView(mockContext, {
      overtimeRequests: [mockRecord],
      total: 1,
      page: 1,
      limit: 10,
    });

    expect(html).toContain("Corporate Overtime Approval Inbox");
    expect(html).toContain("Anand Verma");
    expect(html).toContain("2.00 hrs");
    expect(html).toContain("Approve");
    expect(html).toContain("Reject");

    // Approval modal
    const approveModalHtml = renderOvertimeApprovalModal();
    expect(approveModalHtml).toContain("Approve Overtime Claim");
    expect(approveModalHtml).toContain("Verified Overtime Hours");

    // Rejection modal
    const rejectModalHtml = renderOvertimeRejectionModal();
    expect(rejectModalHtml).toContain("Reject Overtime Claim");
    expect(rejectModalHtml).toContain("Mandatory Rejection Reason");
  });
});
