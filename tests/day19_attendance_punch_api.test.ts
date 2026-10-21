import { describe, it, expect, beforeEach } from "vitest";
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import { D1Database } from "@vd/database";
import worker, {
  hashPassword,
  generateSessionToken,
  hashToken,
  Env,
} from "../apps/api/src/index";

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

describe("Day 19: Attendance Data Model & Server-Authoritative Punch API", () => {
  let syncDb: DatabaseSync;
  let d1: D1Database;
  let env: Env;

  const opsToken = "ops-attendance-token-secret-uuid";
  const employeeToken = "emp-attendance-token-secret-uuid";
  const clientToken = "client-attendance-token-secret-uuid";

  const clientAId = "00000000-0000-4000-8000-000000000101";
  const siteAId = "00000000-0000-4000-8000-000000000201";
  const shiftDayId = "00000000-0000-4000-8000-000000000301";
  const empActiveId = "00000000-0000-4000-8000-000000000401";
  const empInactiveId = "00000000-0000-4000-8000-000000000402";
  const deploymentId = "00000000-0000-4000-8000-000000000501";

  beforeEach(async () => {
    const dbSetup = setupTestDb();
    syncDb = dbSetup.syncDb;
    d1 = dbSetup.d1;

    env = {
      DB: d1,
      JWT_SECRET: "test-super-secret-jwt-attendance-key-32b",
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

    // 2. Client Company (Default punchPolicy: GPS)
    syncDb.exec(`
      INSERT INTO client_companies (id, company_name, trade_name, status, punch_policy, created_at, updated_at)
      VALUES ('${clientAId}', 'Apex Construction Ltd', 'Apex Infra', 'ACTIVE', 'GPS', '${nowIso}', '${nowIso}');
    `);

    // 3. Worksite with GPS coordinates
    syncDb.exec(`
      INSERT INTO sites (id, client_company_id, site_name, site_code, latitude, longitude, geofence_radius_meters, status, created_at, updated_at)
      VALUES ('${siteAId}', '${clientAId}', 'Metro Line 3 Pier 42', 'SITE-ML3-42', 19.0760, 72.8777, 150, 'ACTIVE', '${nowIso}', '${nowIso}');
    `);

    // 4. Shift
    syncDb.exec(`
      INSERT INTO shifts (id, client_company_id, site_id, shift_name, shift_code, start_time, end_time, grace_time_minutes, break_duration_minutes, status, created_at, updated_at)
      VALUES ('${shiftDayId}', '${clientAId}', '${siteAId}', 'Morning General', 'S1', '08:00', '17:00', 15, 60, 'ACTIVE', '${nowIso}', '${nowIso}');
    `);

    // 5. Employees (Master records)
    syncDb.exec(`
      INSERT INTO employees (id, employee_code, full_name, phone, trade, employment_status, created_at, updated_at)
      VALUES
        ('${empActiveId}', 'EMP-2026-001', 'Ramesh Kumar', '+919811122233', 'CARPENTER', 'ACTIVE', '${nowIso}', '${nowIso}'),
        ('${empInactiveId}', 'EMP-2026-002', 'Suresh Verma', '+919811122234', 'BARBENDER', 'TERMINATED', '${nowIso}', '${nowIso}');
    `);

    // 6. Active Deployment
    syncDb.exec(`
      INSERT INTO deployments (id, employee_id, client_company_id, site_id, shift_id, start_date, billing_rate_paise, trade, status, created_at, updated_at)
      VALUES ('${deploymentId}', '${empActiveId}', '${clientAId}', '${siteAId}', '${shiftDayId}', '2026-01-01', 85000, 'CARPENTER', 'ACTIVE', '${nowIso}', '${nowIso}');
    `);

    // 7. Users & Sessions
    const opsPasswordHash = await hashPassword("AdminSecret123!");
    syncDb.exec(`
      INSERT INTO users (id, role_id, email, password_hash, status, created_at, updated_at)
      VALUES ('user-ops-1', 'role-ops', 'ops@vdworkforce.com', '${opsPasswordHash}', 'ACTIVE', '${nowIso}', '${nowIso}');
    `);
    const opsTokenHash = await hashToken(opsToken);
    syncDb.exec(`
      INSERT INTO user_sessions (id, user_id, token_hash, expires_at, created_at, last_active_at)
      VALUES ('sess-ops-1', 'user-ops-1', '${opsTokenHash}', '${expiresIso}', '${nowIso}', '${nowIso}');
    `);

    // Client user
    const clientPasswordHash = await hashPassword("ClientSecret123!");
    syncDb.exec(`
      INSERT INTO users (id, role_id, client_company_id, email, password_hash, status, created_at, updated_at)
      VALUES ('user-client-1', 'role-client', '${clientAId}', 'manager@apex.com', '${clientPasswordHash}', 'ACTIVE', '${nowIso}', '${nowIso}');
    `);
    const clientTokenHash = await hashToken(clientToken);
    syncDb.exec(`
      INSERT INTO user_sessions (id, user_id, token_hash, expires_at, created_at, last_active_at)
      VALUES ('sess-client-1', 'user-client-1', '${clientTokenHash}', '${expiresIso}', '${nowIso}', '${nowIso}');
    `);

    // Employee user
    syncDb.exec(`
      INSERT INTO users (id, role_id, employee_id, phone, status, created_at, updated_at)
      VALUES ('user-emp-1', 'role-employee', '${empActiveId}', '+919811122233', 'ACTIVE', '${nowIso}', '${nowIso}');
    `);
    const empTokenHash = await hashToken(employeeToken);
    syncDb.exec(`
      INSERT INTO user_sessions (id, user_id, token_hash, expires_at, created_at, last_active_at)
      VALUES ('sess-emp-1', 'user-emp-1', '${empTokenHash}', '${expiresIso}', '${nowIso}', '${nowIso}');
    `);
  });

  it("1. Allows Operations to configure Client Company punch verification policy", async () => {
    const updateRes = await worker.fetch(
      new Request(`http://localhost/api/v1/clients/${clientAId}/punch-policy`, {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${opsToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ punchPolicy: "QR" }),
      }),
      env,
    );

    expect(updateRes.status).toBe(200);
    const body = (await updateRes.json()) as any;
    expect(body.success).toBe(true);
    expect(body.data.punchPolicy).toBe("QR");

    // Verify persisted
    const updated = syncDb.prepare("SELECT punch_policy FROM client_companies WHERE id = ?").get(clientAId) as any;
    expect(updated.punch_policy).toBe("QR");
  });

  it("2. Ingests valid employee IN punch with server-authoritative timestamp", async () => {
    const punchRes = await worker.fetch(
      new Request("http://localhost/api/v1/attendance/punch", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${employeeToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          siteId: siteAId,
          punchType: "IN",
          punchMethod: "GPS",
          latitude: 19.0760, // Exactly at site coordinates
          longitude: 72.8777,
          deviceInfo: "Samsung Galaxy A54 (Android 14)",
        }),
      }),
      env,
    );

    expect(punchRes.status).toBe(201);
    const body = (await punchRes.json()) as any;
    expect(body.success).toBe(true);
    expect(body.data.punch.punchType).toBe("IN");
    expect(body.data.punch.punchMethod).toBe("GPS");
    expect(body.data.punch.verified).toBe(true);
    expect(body.data.attendanceRecord.status).toBe("PRESENT");
    expect(body.data.attendanceRecord.firstInTime).toBeTruthy();

    // Verify punch persisted in DB
    const storedPunches = syncDb.prepare("SELECT * FROM attendance_punches WHERE employee_id = ?").all(empActiveId) as any[];
    expect(storedPunches.length).toBe(1);
    expect(storedPunches[0].punch_type).toBe("IN");
    expect(storedPunches[0].site_id).toBe(siteAId);
  });

  it("3. Enforces alternating punch sequence (Cannot punch OUT as first punch)", async () => {
    const punchRes = await worker.fetch(
      new Request("http://localhost/api/v1/attendance/punch", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${employeeToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          siteId: siteAId,
          punchType: "OUT",
          punchMethod: "GPS",
          latitude: 19.0760,
          longitude: 72.8777,
        }),
      }),
      env,
    );

    expect(punchRes.status).toBe(400);
    const body = (await punchRes.json()) as any;
    expect(body.error.message).toContain("First punch must be IN");
  });

  it("4. Prevents duplicate punch within 60-second cooldown window", async () => {
    // First punch
    const firstRes = await worker.fetch(
      new Request("http://localhost/api/v1/attendance/punch", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${employeeToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          siteId: siteAId,
          punchType: "IN",
          punchMethod: "GPS",
          latitude: 19.0760,
          longitude: 72.8777,
        }),
      }),
      env,
    );
    expect(firstRes.status).toBe(201);

    // Immediate second punch (within 60s)
    const duplicateRes = await worker.fetch(
      new Request("http://localhost/api/v1/attendance/punch", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${employeeToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          siteId: siteAId,
          punchType: "OUT",
          punchMethod: "GPS",
          latitude: 19.0760,
          longitude: 72.8777,
        }),
      }),
      env,
    );

    expect(duplicateRes.status).toBe(409);
    const dupBody = (await duplicateRes.json()) as any;
    expect(dupBody.error.message).toContain("Duplicate punch detected");
  });

  it("5. Rejects punch from non-active or terminated employee", async () => {
    // Attempting punch for terminated employee via administrative user
    const punchRes = await worker.fetch(
      new Request("http://localhost/api/v1/attendance/punch", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${opsToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          employeeId: empInactiveId,
          siteId: siteAId,
          punchType: "IN",
          punchMethod: "GPS",
          latitude: 19.0760,
          longitude: 72.8777,
        }),
      }),
      env,
    );

    expect(punchRes.status).toBe(400);
    const body = (await punchRes.json()) as any;
    expect(body.error.message).toContain("TERMINATED");
  });

  it("6. Rejects punch when worker is not deployed to the target worksite", async () => {
    const otherSiteId = "00000000-0000-4000-8000-000000000999";
    const nowIso = new Date().toISOString();
    syncDb.exec(`
      INSERT INTO sites (id, client_company_id, site_name, site_code, latitude, longitude, geofence_radius_meters, status, created_at, updated_at)
      VALUES ('${otherSiteId}', '${clientAId}', 'Bandra Depot', 'SITE-BD-01', 19.0596, 72.8295, 100, 'ACTIVE', '${nowIso}', '${nowIso}');
    `);

    const punchRes = await worker.fetch(
      new Request("http://localhost/api/v1/attendance/punch", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${employeeToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          siteId: otherSiteId,
          punchType: "IN",
          punchMethod: "GPS",
          latitude: 19.0596,
          longitude: 72.8295,
        }),
      }),
      env,
    );

    expect(punchRes.status).toBe(400);
    const body = (await punchRes.json()) as any;
    expect(body.error.message).toContain("Worker is not deployed to the specified worksite");
  });
});
