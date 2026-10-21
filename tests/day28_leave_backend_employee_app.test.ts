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

/**
 * Creates an in-memory SQLite database initialized with all migrations up to Day 28 (0014).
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

describe("Day 28: Leave Backend & Employee App Leave", () => {
  let syncDb: DatabaseSync;
  let d1: D1Database;
  let env: Env;

  const opsToken = "test-token-ops-day28-1234567890";
  const emp1Token = "test-token-emp1-day28-1234567890";
  const emp2Token = "test-token-emp2-day28-1234567890";

  const emp1Id = "00000000-0000-4000-8000-000000000401";
  const emp2Id = "00000000-0000-4000-8000-000000000402";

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

    // 2. Employees (Lifelong invariant: No client_company_id!)
    syncDb.exec(`
      INSERT INTO employees (id, employee_code, full_name, phone, trade, employment_status, created_at, updated_at)
      VALUES 
        ('${emp1Id}', 'VDWF-2026-0001', 'Anand Verma', '+919876543210', 'CNC Operator', 'ACTIVE', '${nowIso}', '${nowIso}'),
        ('${emp2Id}', 'VDWF-2026-0002', 'Pooja Sharma', '+919876543211', 'Quality Inspector', 'ACTIVE', '${nowIso}', '${nowIso}');
    `);

    // 3. Users and Sessions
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
  // SUBTASK 1: LEAVE BALANCES & QUOTA INITIALIZATION
  // =========================================================================

  it("1. Initializes and retrieves annual leave balances with baseline quotas (CL 12, SL 12, EL 15)", async () => {
    const req = new Request("http://localhost/api/v1/employee/leave-balances", {
      headers: { Authorization: `Bearer ${emp1Token}` },
    });
    const res = await worker.fetch(req, env);
    expect(res.status).toBe(200);

    const body = (await res.json()) as any;
    expect(body.success).toBe(true);
    expect(body.data).toHaveLength(4);

    const cl = body.data.find((b: any) => b.leaveType === "CASUAL");
    expect(cl).toBeDefined();
    expect(cl.allocatedDays).toBe(12);
    expect(cl.usedDays).toBe(0);
    expect(cl.pendingDays).toBe(0);
    expect(cl.availableDays).toBe(12);

    const sl = body.data.find((b: any) => b.leaveType === "SICK");
    expect(sl).toBeDefined();
    expect(sl.allocatedDays).toBe(12);
    expect(sl.availableDays).toBe(12);

    const el = body.data.find((b: any) => b.leaveType === "EARNED");
    expect(el).toBeDefined();
    expect(el.allocatedDays).toBe(15);
    expect(el.availableDays).toBe(15);

    const unpaid = body.data.find((b: any) => b.leaveType === "UNPAID");
    expect(unpaid).toBeDefined();
    expect(unpaid.allocatedDays).toBe(0);
  });

  // =========================================================================
  // SUBTASK 2: LEAVE APPLICATION & BALANCE RESERVATION
  // =========================================================================

  it("2. Submits valid paid leave application and reserves balance in pending status", async () => {
    const payload = {
      leaveType: "CASUAL",
      startDate: "2026-10-26",
      endDate: "2026-10-27",
      daysCount: 2.0,
      reason: "Family wedding in hometown",
    };

    const req = new Request("http://localhost/api/v1/leaves/apply", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${emp1Token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    });

    const res = await worker.fetch(req, env);
    expect(res.status).toBe(201);

    const body = (await res.json()) as any;
    expect(body.success).toBe(true);
    expect(body.data.leaveType).toBe("CASUAL");
    expect(body.data.status).toBe("PENDING");
    expect(body.data.isPaid).toBe(true);
    expect(body.data.daysCount).toBe(2.0);

    // Verify balance was reserved
    const balReq = new Request("http://localhost/api/v1/employee/leave-balances", {
      headers: { Authorization: `Bearer ${emp1Token}` },
    });
    const balRes = await worker.fetch(balReq, env);
    const balBody = (await balRes.json()) as any;
    const cl = balBody.data.find((b: any) => b.leaveType === "CASUAL");
    expect(cl.pendingDays).toBe(2.0);
    expect(cl.availableDays).toBe(10.0); // 12 - 2

    // Verify Audit log
    const audit = syncDb.prepare("SELECT * FROM audit_logs WHERE entity_id = ?").get(body.data.id) as any;
    expect(audit).toBeDefined();
    expect(audit.action).toBe("LEAVE_APPLIED");
  });

  // =========================================================================
  // SUBTASK 3: INSUFFICIENT BALANCE REJECTION
  // =========================================================================

  it("3. Rejects leave application when requested days exceed available quota", async () => {
    const payload = {
      leaveType: "CASUAL",
      startDate: "2026-11-01",
      endDate: "2026-11-20",
      daysCount: 15.0, // Exceeds 12-day total quota
      reason: "Extended vacation",
    };

    const req = new Request("http://localhost/api/v1/leaves/apply", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${emp1Token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    });

    const res = await worker.fetch(req, env);
    expect(res.status).toBe(422);

    const body = (await res.json()) as any;
    expect(body.success).toBe(false);
    expect(body.error.message).toContain("Insufficient CASUAL balance");
  });

  // =========================================================================
  // SUBTASK 4: DATE ORDERING & OVERLAP PREVENTION
  // =========================================================================

  it("4. Fails when startDate is after endDate", async () => {
    const payload = {
      leaveType: "SICK",
      startDate: "2026-10-30",
      endDate: "2026-10-25", // Inverted dates
      daysCount: 1.0,
      reason: "Medical checkup",
    };

    const req = new Request("http://localhost/api/v1/leaves/apply", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${emp1Token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    });

    const res = await worker.fetch(req, env);
    expect([400, 422]).toContain(res.status);

    const body = (await res.json()) as any;
    expect(body.success).toBe(false);
  });

  it("5. Rejects overlapping leave requests for the same employee", async () => {
    // 1. Initial application: 2026-10-25 to 2026-10-27
    await worker.fetch(new Request("http://localhost/api/v1/leaves/apply", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${emp1Token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        leaveType: "CASUAL",
        startDate: "2026-10-25",
        endDate: "2026-10-27",
        daysCount: 3.0,
        reason: "Family trip",
      }),
    }), env);

    // 2. Overlapping application: 2026-10-26 to 2026-10-28
    const overlapReq = new Request("http://localhost/api/v1/leaves/apply", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${emp1Token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        leaveType: "SICK",
        startDate: "2026-10-26",
        endDate: "2026-10-28",
        daysCount: 3.0,
        reason: "Doctor appointment",
      }),
    });

    const overlapRes = await worker.fetch(overlapReq, env);
    expect(overlapRes.status).toBe(422);

    const overlapBody = (await overlapRes.json()) as any;
    expect(overlapBody.error.message).toContain("overlaps with an existing leave application");
  });

  // =========================================================================
  // SUBTASK 5: EMPLOYEE CANCELLATION & RESTORATION OF BALANCE
  // =========================================================================

  it("6. Employee successfully cancels pending leave and balance is restored", async () => {
    // 1. Apply
    const applyRes = await worker.fetch(new Request("http://localhost/api/v1/leaves/apply", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${emp1Token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        leaveType: "CASUAL",
        startDate: "2026-11-05",
        endDate: "2026-11-06",
        daysCount: 2.0,
        reason: "Personal work",
      }),
    }), env);
    const applyBody = (await applyRes.json()) as any;
    const leaveId = applyBody.data.id;

    // 2. Cancel
    const cancelReq = new Request(`http://localhost/api/v1/employee/leaves/${leaveId}/cancel`, {
      method: "POST",
      headers: { Authorization: `Bearer ${emp1Token}` },
    });
    const cancelRes = await worker.fetch(cancelReq, env);
    expect(cancelRes.status).toBe(200);

    const cancelBody = (await cancelRes.json()) as any;
    expect(cancelBody.success).toBe(true);
    expect(cancelBody.data.status).toBe("CANCELLED");

    // 3. Verify balance restored
    const balRes = await worker.fetch(new Request("http://localhost/api/v1/employee/leave-balances", {
      headers: { Authorization: `Bearer ${emp1Token}` },
    }), env);
    const balBody = (await balRes.json()) as any;
    const cl = balBody.data.find((b: any) => b.leaveType === "CASUAL");
    expect(cl.pendingDays).toBe(0);
    expect(cl.availableDays).toBe(12.0);
  });

  // =========================================================================
  // SUBTASK 6: MULTI-TENANT & CROSS-EMPLOYEE ISOLATION
  // =========================================================================

  it("7. Cross-employee isolation: Employee A cannot cancel or view Employee B's leave", async () => {
    // Employee 2 applies
    const applyRes = await worker.fetch(new Request("http://localhost/api/v1/leaves/apply", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${emp2Token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        leaveType: "SICK",
        startDate: "2026-11-10",
        endDate: "2026-11-10",
        daysCount: 1.0,
        reason: "Dentist visit",
      }),
    }), env);
    const emp2LeaveId = ((await applyRes.json()) as any).data.id;

    // Employee 1 attempts to cancel Employee 2's leave -> 403 Forbidden
    const cancelReq = new Request(`http://localhost/api/v1/employee/leaves/${emp2LeaveId}/cancel`, {
      method: "POST",
      headers: { Authorization: `Bearer ${emp1Token}` },
    });
    const cancelRes = await worker.fetch(cancelReq, env);
    expect(cancelRes.status).toBe(403);

    // Employee 1 lists their own leaves -> does NOT contain Employee 2's leave
    const listReq = new Request("http://localhost/api/v1/employee/leaves", {
      headers: { Authorization: `Bearer ${emp1Token}` },
    });
    const listRes = await worker.fetch(listReq, env);
    const listBody = (await listRes.json()) as any;
    const found = listBody.data.leaveRequests.find((r: any) => r.id === emp2LeaveId);
    expect(found).toBeUndefined();
  });

  // =========================================================================
  // SUBTASK 7: UNPAID LEAVE (LOSS OF PAY)
  // =========================================================================

  it("8. Allows applying for UNPAID leave with isPaid = false", async () => {
    const payload = {
      leaveType: "UNPAID",
      startDate: "2026-12-01",
      endDate: "2026-12-05",
      daysCount: 5.0,
      reason: "Urgent leave beyond quota",
    };

    const req = new Request("http://localhost/api/v1/leaves/apply", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${emp1Token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    });

    const res = await worker.fetch(req, env);
    expect(res.status).toBe(201);

    const body = (await res.json()) as any;
    expect(body.success).toBe(true);
    expect(body.data.leaveType).toBe("UNPAID");
    expect(body.data.isPaid).toBe(false);
  });
});
