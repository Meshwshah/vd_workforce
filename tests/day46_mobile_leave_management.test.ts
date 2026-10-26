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

/**
 * Creates an in-memory SQLite database initialized with all migrations up to Day 46.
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
    dump() {
      throw new Error("dump not implemented in mock");
    },
  };

  return { syncDb, d1 };
}

describe("Day 46: Mobile Leave Request Submission & Status Tracking Engine", () => {
  let env: Env;
  let syncDb: DatabaseSync;

  const emp1Id = "emp-day46-worker-01";
  const emp2Id = "emp-day46-worker-02";
  const rawToken1 = "day46_emp1_bearer_token";
  const rawToken2 = "day46_emp2_bearer_token";

  beforeEach(async () => {
    const dbSetup = setupTestDb();
    syncDb = dbSetup.syncDb;

    env = {
      DB: dbSetup.d1,
      JWT_SECRET: "test-jwt-secret-at-least-32-chars-long!",
      ENVIRONMENT: "test",
    } as unknown as Env;

    const nowIso = new Date().toISOString();
    const expiresIso = new Date(Date.now() + 86400000).toISOString();
    const tokenHash1 = await hashToken(rawToken1);
    const tokenHash2 = await hashToken(rawToken2);
    const passHash = await hashPassword("SecurePass123!");

    // 1. Roles
    syncDb.exec(`
      INSERT INTO roles (id, name, description) VALUES
        ('role-ops', 'OPS', 'Operations Staff'),
        ('role-employee', 'EMPLOYEE', 'Workforce Field Employee');
    `);

    // 2. Employees (Lifelong invariant: No client_company_id!)
    syncDb.exec(`
      INSERT INTO employees (
        id, employee_code, full_name, phone, trade, employment_status, created_at, updated_at
      ) VALUES
      (
        '${emp1Id}', 'VDWF-2026-0046', 'Ramesh Patel', '+919876543210', 'Fitter', 'ACTIVE',
        '${nowIso}', '${nowIso}'
      ),
      (
        '${emp2Id}', 'VDWF-2026-0047', 'Suresh Kumar', '+919876543211', 'Welder', 'ACTIVE',
        '${nowIso}', '${nowIso}'
      );
    `);

    // 3. Users and User Sessions
    syncDb.exec(`
      INSERT INTO users (
        id, role_id, employee_id, email, password_hash, status, created_at, updated_at
      ) VALUES
      (
        'usr-d46-01', 'role-employee', '${emp1Id}', 'ramesh.day46@example.com', '${passHash}',
        'ACTIVE', '${nowIso}', '${nowIso}'
      ),
      (
        'usr-d46-02', 'role-employee', '${emp2Id}', 'suresh.day46@example.com', '${passHash}',
        'ACTIVE', '${nowIso}', '${nowIso}'
      );

      INSERT INTO user_sessions (
        id, user_id, token_hash, expires_at, created_at, last_active_at
      ) VALUES
      (
        'sess-d46-01', 'usr-d46-01', '${tokenHash1}', '${expiresIso}', '${nowIso}', '${nowIso}'
      ),
      (
        'sess-d46-02', 'usr-d46-02', '${tokenHash2}', '${expiresIso}', '${nowIso}', '${nowIso}'
      );
    `);
  });

  it("1. GET /api/v1/employee/leave-balances returns initial annual quotas and availability", async () => {
    const req = new Request("http://localhost/api/v1/employee/leave-balances", {
      headers: { Authorization: `Bearer ${rawToken1}` },
    });
    const res = await worker.fetch(req, env);
    expect(res.status).toBe(200);

    const body = (await res.json()) as any;
    expect(body.success).toBe(true);
    expect(Array.isArray(body.data)).toBe(true);

    const cl = body.data.find((b: any) => b.leaveType === "CASUAL");
    const sl = body.data.find((b: any) => b.leaveType === "SICK");
    const el = body.data.find((b: any) => b.leaveType === "EARNED");
    const unpaid = body.data.find((b: any) => b.leaveType === "UNPAID");

    expect(cl).toBeDefined();
    expect(cl.allocatedDays).toBe(12.0);
    expect(cl.usedDays).toBe(0.0);
    expect(cl.pendingDays).toBe(0.0);
    expect(cl.availableDays).toBe(12.0);

    expect(sl).toBeDefined();
    expect(sl.allocatedDays).toBe(12.0);
    expect(el).toBeDefined();
    expect(el.allocatedDays).toBe(15.0);
    expect(unpaid).toBeDefined();
  });

  it("2. POST /api/v1/leaves/apply applies for leave, reserves pending quota and records request", async () => {
    const applyReq = new Request("http://localhost/api/v1/leaves/apply", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${rawToken1}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        leaveType: "CASUAL",
        startDate: "2026-11-10",
        endDate: "2026-11-11",
        daysCount: 2.0,
        reason: "Sister marriage function in village",
      }),
    });

    const res = await worker.fetch(applyReq, env);
    expect(res.status).toBe(201);

    const body = (await res.json()) as any;
    expect(body.success).toBe(true);
    expect(body.data.leaveType).toBe("CASUAL");
    expect(body.data.status).toBe("PENDING");
    expect(body.data.daysCount).toBe(2.0);
    expect(body.data.isPaid).toBe(true);

    // Verify balance reservation
    const balRes = await worker.fetch(
      new Request("http://localhost/api/v1/employee/leave-balances", {
        headers: { Authorization: `Bearer ${rawToken1}` },
      }),
      env,
    );
    const balBody = (await balRes.json()) as any;
    const cl = balBody.data.find((b: any) => b.leaveType === "CASUAL");
    expect(cl.pendingDays).toBe(2.0);
    expect(cl.availableDays).toBe(10.0);
  });

  it("3. Overlap check: rejects application with overlapping dates", async () => {
    // First leave: Nov 15 to Nov 16
    await worker.fetch(
      new Request("http://localhost/api/v1/leaves/apply", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${rawToken1}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          leaveType: "CASUAL",
          startDate: "2026-11-15",
          endDate: "2026-11-16",
          daysCount: 2.0,
          reason: "Attending event",
        }),
      }),
      env,
    );

    // Second leave: overlaps Nov 16 to Nov 17
    const conflictReq = new Request("http://localhost/api/v1/leaves/apply", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${rawToken1}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        leaveType: "CASUAL",
        startDate: "2026-11-16",
        endDate: "2026-11-17",
        daysCount: 2.0,
        reason: "Overlapping request",
      }),
    });

    const res = await worker.fetch(conflictReq, env);
    expect(res.status).toBe(422);

    const body = (await res.json()) as any;
    expect(body.success).toBe(false);
    expect(body.error.message).toContain("overlaps with an existing leave application");
  });

  it("4. Insufficient balance check: rejects application exceeding available days", async () => {
    const excessiveReq = new Request("http://localhost/api/v1/leaves/apply", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${rawToken1}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        leaveType: "CASUAL",
        startDate: "2026-12-01",
        endDate: "2026-12-20",
        daysCount: 15.0, // Only 12 days allocated
        reason: "Extended holiday",
      }),
    });

    const res = await worker.fetch(excessiveReq, env);
    expect(res.status).toBe(422);

    const body = (await res.json()) as any;
    expect(body.success).toBe(false);
    expect(body.error.message).toContain("Insufficient CASUAL balance");
  });

  it("5. GET /api/v1/employee/leaves retrieves worker's own requests", async () => {
    await worker.fetch(
      new Request("http://localhost/api/v1/leaves/apply", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${rawToken1}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          leaveType: "SICK",
          startDate: "2026-11-20",
          endDate: "2026-11-20",
          daysCount: 1.0,
          reason: "Fever and doctor rest",
        }),
      }),
      env,
    );

    const res = await worker.fetch(
      new Request("http://localhost/api/v1/employee/leaves", {
        headers: { Authorization: `Bearer ${rawToken1}` },
      }),
      env,
    );
    expect(res.status).toBe(200);

    const body = (await res.json()) as any;
    expect(body.success).toBe(true);
    expect(body.data.leaveRequests.length).toBe(1);
    expect(body.data.leaveRequests[0].leaveType).toBe("SICK");
    expect(body.data.leaveRequests[0].reason).toBe("Fever and doctor rest");
  });

  it("6. POST /api/v1/employee/leaves/:id/cancel cancels request and restores quota", async () => {
    const applyRes = await worker.fetch(
      new Request("http://localhost/api/v1/leaves/apply", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${rawToken1}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          leaveType: "CASUAL",
          startDate: "2026-11-25",
          endDate: "2026-11-26",
          daysCount: 2.0,
          reason: "Plan cancelled later",
        }),
      }),
      env,
    );
    const leaveId = ((await applyRes.json()) as any).data.id;

    // Cancel leave
    const cancelRes = await worker.fetch(
      new Request(`http://localhost/api/v1/employee/leaves/${leaveId}/cancel`, {
        method: "POST",
        headers: { Authorization: `Bearer ${rawToken1}` },
      }),
      env,
    );
    expect(cancelRes.status).toBe(200);

    const cancelBody = (await cancelRes.json()) as any;
    expect(cancelBody.success).toBe(true);
    expect(cancelBody.data.status).toBe("CANCELLED");

    // Verify balance restored: pending is 0, available is 12
    const balRes = await worker.fetch(
      new Request("http://localhost/api/v1/employee/leave-balances", {
        headers: { Authorization: `Bearer ${rawToken1}` },
      }),
      env,
    );
    const balBody = (await balRes.json()) as any;
    const cl = balBody.data.find((b: any) => b.leaveType === "CASUAL");
    expect(cl.pendingDays).toBe(0.0);
    expect(cl.availableDays).toBe(12.0);
  });

  it("7. Cross-employee isolation: Employee A cannot cancel or inspect Employee B's leave", async () => {
    // Employee 2 applies for leave
    const applyRes = await worker.fetch(
      new Request("http://localhost/api/v1/leaves/apply", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${rawToken2}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          leaveType: "CASUAL",
          startDate: "2026-11-28",
          endDate: "2026-11-28",
          daysCount: 1.0,
          reason: "Employee 2 private leave",
        }),
      }),
      env,
    );
    const emp2LeaveId = ((await applyRes.json()) as any).data.id;

    // Employee 1 attempts to cancel Employee 2's leave -> 403 Forbidden
    const cancelRes = await worker.fetch(
      new Request(`http://localhost/api/v1/employee/leaves/${emp2LeaveId}/cancel`, {
        method: "POST",
        headers: { Authorization: `Bearer ${rawToken1}` },
      }),
      env,
    );
    expect(cancelRes.status).toBe(403);

    // Employee 1 lists their own leaves -> does NOT contain Employee 2's leave
    const listRes = await worker.fetch(
      new Request("http://localhost/api/v1/employee/leaves", {
        headers: { Authorization: `Bearer ${rawToken1}` },
      }),
      env,
    );
    const listBody = (await listRes.json()) as any;
    const found = listBody.data.leaveRequests.find((r: any) => r.id === emp2LeaveId);
    expect(found).toBeUndefined();
  });
});
