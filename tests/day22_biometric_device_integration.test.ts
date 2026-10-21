import { describe, it, expect, beforeEach } from "vitest";
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import { D1Database } from "@vd/database";
import worker, {
  hashPassword,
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

describe("Day 22: Biometric Device Integration Foundation", () => {
  let syncDb: DatabaseSync;
  let d1: D1Database;
  let env: Env;

  const opsToken = "ops-bio-token-secret-uuid";
  const clientAId = "00000000-0000-4000-8000-000000000101";
  const siteAId = "00000000-0000-4000-8000-000000000201";
  const shiftId = "00000000-0000-4000-8000-000000000301";
  const empId = "00000000-0000-4000-8000-000000000401";
  const deploymentId = "00000000-0000-4000-8000-000000000501";

  const deviceSerial = "ZKT-IN01-987654";
  const rawApiKey = "bio-terminal-secure-key-12345678";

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

    syncDb.exec(`
      INSERT INTO roles (id, name, description) VALUES
        ('role-ops', 'OPS', 'Operations Staff'),
        ('role-employee', 'EMPLOYEE', 'Workforce Field Employee');
    `);

    syncDb.exec(`
      INSERT INTO client_companies (id, company_name, trade_name, status, punch_policy, created_at, updated_at)
      VALUES ('${clientAId}', 'Godrej Construction', 'Godrej Infra', 'ACTIVE', 'BIOMETRIC', '${nowIso}', '${nowIso}');
    `);

    syncDb.exec(`
      INSERT INTO sites (id, client_company_id, site_name, site_code, latitude, longitude, geofence_radius_meters, status, created_at, updated_at)
      VALUES ('${siteAId}', '${clientAId}', 'Godrej Vikhroli Tech Park', 'GV-01', 19.1025, 72.9300, 150, 'ACTIVE', '${nowIso}', '${nowIso}');
    `);

    syncDb.exec(`
      INSERT INTO shifts (id, client_company_id, site_id, shift_name, shift_code, start_time, end_time, grace_time_minutes, break_duration_minutes, status, created_at, updated_at)
      VALUES ('${shiftId}', '${clientAId}', '${siteAId}', 'General Day', 'GEN', '08:00', '17:00', 15, 60, 'ACTIVE', '${nowIso}', '${nowIso}');
    `);

    syncDb.exec(`
      INSERT INTO employees (id, employee_code, full_name, phone, trade, employment_status, created_at, updated_at)
      VALUES ('${empId}', 'EMP-2026-888', 'Prakash Sawant', '+919822334455', 'MASON', 'ACTIVE', '${nowIso}', '${nowIso}');
    `);

    syncDb.exec(`
      INSERT INTO deployments (id, employee_id, client_company_id, site_id, shift_id, start_date, billing_rate_paise, trade, status, created_at, updated_at)
      VALUES ('${deploymentId}', '${empId}', '${clientAId}', '${siteAId}', '${shiftId}', '2026-01-01', 88000, 'MASON', 'ACTIVE', '${nowIso}', '${nowIso}');
    `);

    const opsPasswordHash = await hashPassword("Admin123!");
    syncDb.exec(`
      INSERT INTO users (id, role_id, email, password_hash, status, created_at, updated_at)
      VALUES ('user-ops-bio', 'role-ops', 'ops.bio@vdworkforce.com', '${opsPasswordHash}', 'ACTIVE', '${nowIso}', '${nowIso}');
    `);
    const opsTokenHash = await hashToken(opsToken);
    syncDb.exec(`
      INSERT INTO user_sessions (id, user_id, token_hash, expires_at, created_at, last_active_at)
      VALUES ('sess-ops-bio', 'user-ops-bio', '${opsTokenHash}', '${expiresIso}', '${nowIso}', '${nowIso}');
    `);
  });

  it("1. Registers a biometric terminal with salted SHA-256 API key hashing", async () => {
    const res = await worker.fetch(
      new Request("http://localhost/api/v1/biometric/devices", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${opsToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          clientCompanyId: clientAId,
          siteId: siteAId,
          deviceName: "Vikhroli Gate 1 Scanner",
          deviceSerial,
          deviceModel: "ZKTECO_IN01",
          apiKey: rawApiKey,
          ipAddress: "192.168.1.120",
        }),
      }),
      env,
    );

    expect(res.status).toBe(201);
    const body = (await res.json()) as any;
    expect(body.success).toBe(true);
    expect(body.data.deviceSerial).toBe(deviceSerial);
    expect(body.data.status).toBe("ACTIVE");

    // Ensure raw API key is NEVER stored
    const stored = syncDb.prepare("SELECT api_key_hash FROM biometric_devices WHERE device_serial = ?").get(deviceSerial) as any;
    expect(stored.api_key_hash).not.toBe(rawApiKey);
    expect(stored.api_key_hash.length).toBe(64); // SHA-256 hex string
  });

  it("2. Enrolls a worker onto a registered biometric device", async () => {
    // 1. Register device
    const devRes = await worker.fetch(
      new Request("http://localhost/api/v1/biometric/devices", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${opsToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          clientCompanyId: clientAId,
          siteId: siteAId,
          deviceName: "Gate 1 Scanner",
          deviceSerial,
          deviceModel: "ZKTECO_IN01",
          apiKey: rawApiKey,
        }),
      }),
      env,
    );
    const { data: device } = (await devRes.json()) as any;

    // 2. Enroll worker
    const enrollRes = await worker.fetch(
      new Request(`http://localhost/api/v1/biometric/devices/${device.id}/enroll`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${opsToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          employeeId: empId,
          biometricUserId: "PIN-1001",
        }),
      }),
      env,
    );

    expect(enrollRes.status).toBe(201);
    const enrollBody = (await enrollRes.json()) as any;
    expect(enrollBody.success).toBe(true);
    expect(enrollBody.data.biometricUserId).toBe("PIN-1001");

    // Check DB
    const mapping = syncDb.prepare("SELECT * FROM biometric_device_workers WHERE device_id = ?").get(device.id) as any;
    expect(mapping.biometric_user_id).toBe("PIN-1001");
    expect(mapping.employee_id).toBe(empId);
  });

  it("3. Ingests punch batch from biometric scanner with terminal authentication", async () => {
    // 1. Setup device and enrolled worker
    const devRes = await worker.fetch(
      new Request("http://localhost/api/v1/biometric/devices", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${opsToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          clientCompanyId: clientAId,
          siteId: siteAId,
          deviceName: "Gate 1 Scanner",
          deviceSerial,
          deviceModel: "ZKTECO_IN01",
          apiKey: rawApiKey,
        }),
      }),
      env,
    );
    const { data: device } = (await devRes.json()) as any;

    await worker.fetch(
      new Request(`http://localhost/api/v1/biometric/devices/${device.id}/enroll`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${opsToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          employeeId: empId,
          biometricUserId: "PIN-1001",
        }),
      }),
      env,
    );

    // 2. Send batch punches
    const punchTime = new Date().toISOString();
    const ingestRes = await worker.fetch(
      new Request("http://localhost/api/v1/biometric/ingest", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          deviceSerial,
          apiKey: rawApiKey,
          punches: [
            {
              eventId: "EVT-LOG-001",
              biometricUserId: "PIN-1001",
              punchType: "IN",
              timestamp: punchTime,
              rawLog: "CARD_PUNCH_OK",
            },
          ],
        }),
      }),
      env,
    );

    expect(ingestRes.status).toBe(200);
    const ingestBody = (await ingestRes.json()) as any;
    expect(ingestBody.success).toBe(true);
    expect(ingestBody.data.processed).toBe(1);
    expect(ingestBody.data.errors).toBe(0);

    // Verify punch and attendance record created
    const punches = syncDb.prepare("SELECT * FROM attendance_punches WHERE employee_id = ?").all(empId) as any[];
    expect(punches.length).toBe(1);
    expect(punches[0].punch_method).toBe("BIOMETRIC");
    expect(punches[0].verified).toBe(1);
  });

  it("4. Rejects biometric punch ingestion when API key is invalid", async () => {
    // Register device
    await worker.fetch(
      new Request("http://localhost/api/v1/biometric/devices", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${opsToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          clientCompanyId: clientAId,
          siteId: siteAId,
          deviceName: "Gate 1 Scanner",
          deviceSerial,
          deviceModel: "ZKTECO_IN01",
          apiKey: rawApiKey,
        }),
      }),
      env,
    );

    // Ingestion with invalid key
    const ingestRes = await worker.fetch(
      new Request("http://localhost/api/v1/biometric/ingest", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          deviceSerial,
          apiKey: "wrong-terminal-secret-key",
          punches: [
            {
              eventId: "EVT-001",
              biometricUserId: "PIN-1001",
              punchType: "IN",
              timestamp: new Date().toISOString(),
            },
          ],
        }),
      }),
      env,
    );

    expect(ingestRes.status).toBe(400);
    const body = (await ingestRes.json()) as any;
    expect(body.error.message).toContain("Invalid biometric device authentication token");
  });
});
