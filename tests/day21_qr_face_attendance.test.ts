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

describe("Day 21: QR Attendance & Face-Punch Flow", () => {
  let syncDb: DatabaseSync;
  let d1: D1Database;
  let env: Env;

  const opsToken = "ops-qr-token-secret-uuid";
  const employeeToken = "emp-qr-token-secret-uuid";
  const clientAToken = "client-a-token-secret-uuid";

  const clientAId = "00000000-0000-4000-8000-000000000101";
  const clientBId = "00000000-0000-4000-8000-000000000102";
  const siteAId = "00000000-0000-4000-8000-000000000201";
  const siteBId = "00000000-0000-4000-8000-000000000202";
  const shiftId = "00000000-0000-4000-8000-000000000301";
  const empId = "00000000-0000-4000-8000-000000000401";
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

    syncDb.exec(`
      INSERT INTO roles (id, name, description) VALUES
        ('role-ops', 'OPS', 'Operations Staff'),
        ('role-client', 'CLIENT', 'Client Representative'),
        ('role-employee', 'EMPLOYEE', 'Workforce Field Employee');
    `);

    // Client A allows ANY verification; Client B allows QR only
    syncDb.exec(`
      INSERT INTO client_companies (id, company_name, trade_name, status, punch_policy, created_at, updated_at)
      VALUES
        ('${clientAId}', 'Tata Projects', 'TPL Infra', 'ACTIVE', 'ANY', '${nowIso}', '${nowIso}'),
        ('${clientBId}', 'Shapoorji Pallonji', 'SP Group', 'ACTIVE', 'QR', '${nowIso}', '${nowIso}');
    `);

    syncDb.exec(`
      INSERT INTO sites (id, client_company_id, site_name, site_code, latitude, longitude, geofence_radius_meters, status, created_at, updated_at)
      VALUES
        ('${siteAId}', '${clientAId}', 'Airport Terminal 2', 'T2-AIRPORT', 19.0896, 72.8656, 200, 'ACTIVE', '${nowIso}', '${nowIso}'),
        ('${siteBId}', '${clientBId}', 'Express Towers', 'ET-NARIMAN', 18.9270, 72.8228, 100, 'ACTIVE', '${nowIso}', '${nowIso}');
    `);

    syncDb.exec(`
      INSERT INTO shifts (id, client_company_id, site_id, shift_name, shift_code, start_time, end_time, grace_time_minutes, break_duration_minutes, status, created_at, updated_at)
      VALUES ('${shiftId}', '${clientAId}', '${siteAId}', 'Standard Shift', 'STD', '09:00', '18:00', 15, 60, 'ACTIVE', '${nowIso}', '${nowIso}');
    `);

    syncDb.exec(`
      INSERT INTO employees (id, employee_code, full_name, phone, trade, employment_status, created_at, updated_at)
      VALUES ('${empId}', 'EMP-2026-777', 'Vikram Singh', '+919877700011', 'ELECTRICIAN', 'ACTIVE', '${nowIso}', '${nowIso}');
    `);

    syncDb.exec(`
      INSERT INTO deployments (id, employee_id, client_company_id, site_id, shift_id, start_date, billing_rate_paise, trade, status, created_at, updated_at)
      VALUES ('${deploymentId}', '${empId}', '${clientAId}', '${siteAId}', '${shiftId}', '2026-01-01', 95000, 'ELECTRICIAN', 'ACTIVE', '${nowIso}', '${nowIso}');
    `);

    // Ops user
    const opsPasswordHash = await hashPassword("Admin123!");
    syncDb.exec(`
      INSERT INTO users (id, role_id, email, password_hash, status, created_at, updated_at)
      VALUES ('user-ops-qr', 'role-ops', 'ops.qr@vdworkforce.com', '${opsPasswordHash}', 'ACTIVE', '${nowIso}', '${nowIso}');
    `);
    const opsTokenHash = await hashToken(opsToken);
    syncDb.exec(`
      INSERT INTO user_sessions (id, user_id, token_hash, expires_at, created_at, last_active_at)
      VALUES ('sess-ops-qr', 'user-ops-qr', '${opsTokenHash}', '${expiresIso}', '${nowIso}', '${nowIso}');
    `);

    // Client user (Client A)
    const clientPasswordHash = await hashPassword("Client123!");
    syncDb.exec(`
      INSERT INTO users (id, role_id, client_company_id, email, password_hash, status, created_at, updated_at)
      VALUES ('user-client-a', 'role-client', '${clientAId}', 'mgr@tata.com', '${clientPasswordHash}', 'ACTIVE', '${nowIso}', '${nowIso}');
    `);
    const clientTokenHash = await hashToken(clientAToken);
    syncDb.exec(`
      INSERT INTO user_sessions (id, user_id, token_hash, expires_at, created_at, last_active_at)
      VALUES ('sess-client-a', 'user-client-a', '${clientTokenHash}', '${expiresIso}', '${nowIso}', '${nowIso}');
    `);

    // Employee user
    syncDb.exec(`
      INSERT INTO users (id, role_id, employee_id, phone, status, created_at, updated_at)
      VALUES ('user-emp-qr', 'role-employee', '${empId}', '+919877700011', 'ACTIVE', '${nowIso}', '${nowIso}');
    `);
    const empTokenHash = await hashToken(employeeToken);
    syncDb.exec(`
      INSERT INTO user_sessions (id, user_id, token_hash, expires_at, created_at, last_active_at)
      VALUES ('sess-emp-qr', 'user-emp-qr', '${empTokenHash}', '${expiresIso}', '${nowIso}', '${nowIso}');
    `);
  });

  describe("1. Dynamic Worksite QR Nonce Generation", () => {
    it("Allows Ops to generate a signed, time-bound QR nonce for a worksite", async () => {
      const res = await worker.fetch(
        new Request(`http://localhost/api/v1/sites/${siteAId}/qr-nonce`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${opsToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ validityMinutes: 30 }),
        }),
        env,
      );

      expect(res.status).toBe(201);
      const body = (await res.json()) as any;
      expect(body.success).toBe(true);
      expect(body.data.siteId).toBe(siteAId);
      expect(body.data.nonce).toBeDefined();
      expect(body.data.expiresAt).toBeDefined();
      expect(body.data.qrData).toContain("T2-AIRPORT");

      // Verify stored in site_qr_nonces table
      const stored = syncDb.prepare("SELECT * FROM site_qr_nonces WHERE nonce = ?").get(body.data.nonce) as any;
      expect(stored.site_id).toBe(siteAId);
      expect(stored.is_used).toBe(0);
    });

    it("Enforces multi-tenant isolation: Client cannot generate QR for another company's site", async () => {
      const res = await worker.fetch(
        new Request(`http://localhost/api/v1/sites/${siteBId}/qr-nonce`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${clientAToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ validityMinutes: 60 }),
        }),
        env,
      );

      // Client A representative cannot generate QR for Client B site
      expect(res.status).toBe(403);
    });
  });

  describe("2. QR Code Attendance & Replay Protection", () => {
    it("Allows employee to punch IN by scanning valid site QR nonce", async () => {
      // 1. Generate nonce
      const qrGenRes = await worker.fetch(
        new Request(`http://localhost/api/v1/sites/${siteAId}/qr-nonce`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${opsToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ validityMinutes: 60 }),
        }),
        env,
      );
      const { data } = (await qrGenRes.json()) as any;

      // 2. Scan and punch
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
            punchMethod: "QR",
            qrNonce: data.nonce,
          }),
        }),
        env,
      );

      expect(punchRes.status).toBe(201);
      const punchBody = (await punchRes.json()) as any;
      expect(punchBody.success).toBe(true);
      expect(punchBody.data.punch.punchMethod).toBe("QR");
      expect(punchBody.data.punch.verified).toBe(true);

      // Nonce must now be marked used
      const storedNonce = syncDb.prepare("SELECT is_used, used_by_employee_id FROM site_qr_nonces WHERE nonce = ?").get(data.nonce) as any;
      expect(storedNonce.is_used).toBe(1);
      expect(storedNonce.used_by_employee_id).toBe(empId);
    });

    it("Strictly blocks QR replay attacks: Re-using the same QR nonce fails", async () => {
      // 1. Generate nonce
      const qrGenRes = await worker.fetch(
        new Request(`http://localhost/api/v1/sites/${siteAId}/qr-nonce`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${opsToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ validityMinutes: 60 }),
        }),
        env,
      );
      const { data } = (await qrGenRes.json()) as any;

      // 2. Consume nonce
      const firstPunch = await worker.fetch(
        new Request("http://localhost/api/v1/attendance/punch", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${employeeToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            siteId: siteAId,
            punchType: "IN",
            punchMethod: "QR",
            qrNonce: data.nonce,
          }),
        }),
        env,
      );
      expect(firstPunch.status).toBe(201);

      // 3. Replay attempt
      const replayPunch = await worker.fetch(
        new Request("http://localhost/api/v1/attendance/punch", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${employeeToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            siteId: siteAId,
            punchType: "OUT",
            punchMethod: "QR",
            qrNonce: data.nonce,
          }),
        }),
        env,
      );

      expect(replayPunch.status).toBe(400);
      const replayBody = (await replayPunch.json()) as any;
      expect(replayBody.error.message).toContain("already been scanned and consumed");
    });

    it("Rejects punch when QR nonce has expired", async () => {
      // Insert an expired nonce directly
      const expiredNonce = "expired-token-nonce-123456789";
      const pastTime = new Date(Date.now() - 3600000).toISOString();
      syncDb.exec(`
        INSERT INTO site_qr_nonces (id, site_id, nonce, expires_at, is_used, created_at)
        VALUES ('nonce-exp-1', '${siteAId}', '${expiredNonce}', '${pastTime}', 0, '${pastTime}');
      `);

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
            punchMethod: "QR",
            qrNonce: expiredNonce,
          }),
        }),
        env,
      );

      expect(punchRes.status).toBe(400);
      const body = (await punchRes.json()) as any;
      expect(body.error.message).toContain("QR code has expired");
    });
  });

  describe("3. Face Verification Punch Flow", () => {
    it("Allows punch IN with valid base64 face capture image", async () => {
      // Synthetic base64 encoded jpeg face capture
      const sampleFaceBase64 = "data:image/jpeg;base64," + "A".repeat(120);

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
            punchMethod: "FACE",
            faceImageBase64: sampleFaceBase64,
          }),
        }),
        env,
      );

      expect(punchRes.status).toBe(201);
      const body = (await punchRes.json()) as any;
      expect(body.success).toBe(true);
      expect(body.data.punch.punchMethod).toBe("FACE");
      expect(body.data.punch.verified).toBe(true);
    });

    it("Rejects FACE punch when image payload is missing or too short", async () => {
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
            punchMethod: "FACE",
            faceImageBase64: "too-short",
          }),
        }),
        env,
      );

      expect(punchRes.status).toBe(422);
    });
  });
});
