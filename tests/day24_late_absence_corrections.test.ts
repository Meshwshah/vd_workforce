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

describe("Day 24: Late/Absence Rules & Audited Attendance Corrections", () => {
  let syncDb: DatabaseSync;
  let d1: D1Database;
  let env: Env;

  const opsToken = "ops-correction-token-secret-uuid";
  const clientToken = "client-correction-token-secret-uuid";
  const employeeToken = "emp-correction-token-secret-uuid";

  const clientAId = "00000000-0000-4000-8000-000000000101";
  const siteAId = "00000000-0000-4000-8000-000000000201";
  const shiftDayId = "00000000-0000-4000-8000-000000000301";
  const emp1Id = "00000000-0000-4000-8000-000000000401";
  const emp2Id = "00000000-0000-4000-8000-000000000402";

  const record1Id = "00000000-0000-4000-8000-000000000601";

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

    syncDb.exec(`
      INSERT INTO client_companies (id, company_name, trade_name, status, punch_policy, created_at, updated_at)
      VALUES ('${clientAId}', 'HCC Infrastructure', 'HCC Infra', 'ACTIVE', 'ANY', '${nowIso}', '${nowIso}');
    `);

    syncDb.exec(`
      INSERT INTO sites (id, client_company_id, site_name, site_code, latitude, longitude, geofence_radius_meters, status, created_at, updated_at)
      VALUES ('${siteAId}', '${clientAId}', 'Coastal Road Package 2', 'CR-02', 18.9700, 72.8100, 200, 'ACTIVE', '${nowIso}', '${nowIso}');
    `);

    // Shift: 08:00 start with 15 minute grace period
    syncDb.exec(`
      INSERT INTO shifts (id, client_company_id, site_id, shift_name, shift_code, start_time, end_time, grace_time_minutes, break_duration_minutes, status, created_at, updated_at)
      VALUES ('${shiftDayId}', '${clientAId}', '${siteAId}', 'Morning Shift', 'MS1', '08:00', '17:00', 15, 60, 'ACTIVE', '${nowIso}', '${nowIso}');
    `);

    syncDb.exec(`
      INSERT INTO employees (id, employee_code, full_name, phone, trade, employment_status, created_at, updated_at)
      VALUES
        ('${emp1Id}', 'EMP-2026-601', 'Sunil Gaikwad', '+919866112233', 'SURVEYOR', 'ACTIVE', '${nowIso}', '${nowIso}'),
        ('${emp2Id}', 'EMP-2026-602', 'Mahesh Shinde', '+919866112234', 'OPERATOR', 'ACTIVE', '${nowIso}', '${nowIso}');
    `);

    syncDb.exec(`
      INSERT INTO deployments (id, employee_id, client_company_id, site_id, shift_id, start_date, billing_rate_paise, trade, status, created_at, updated_at)
      VALUES
        ('dep-1', '${emp1Id}', '${clientAId}', '${siteAId}', '${shiftDayId}', '2026-01-01', 92000, 'SURVEYOR', 'ACTIVE', '${nowIso}', '${nowIso}'),
        ('dep-2', '${emp2Id}', '${clientAId}', '${siteAId}', '${shiftDayId}', '2026-01-01', 95000, 'OPERATOR', 'ACTIVE', '${nowIso}', '${nowIso}');
    `);

    // Existing attendance record for emp1: Marked ABSENT by mistake
    syncDb.exec(`
      INSERT INTO attendance_records (id, employee_id, deployment_id, client_company_id, site_id, shift_id, attendance_date, status, first_in_time, last_out_time, total_work_minutes, is_late, created_at, updated_at)
      VALUES ('${record1Id}', '${emp1Id}', 'dep-1', '${clientAId}', '${siteAId}', '${shiftDayId}', '2026-10-21', 'ABSENT', NULL, NULL, 0, 0, '${nowIso}', '${nowIso}');
    `);

    // Ops user
    const opsPasswordHash = await hashPassword("Admin123!");
    syncDb.exec(`
      INSERT INTO users (id, role_id, email, password_hash, status, created_at, updated_at)
      VALUES ('user-ops-corr', 'role-ops', 'ops.corr@vdworkforce.com', '${opsPasswordHash}', 'ACTIVE', '${nowIso}', '${nowIso}');
    `);
    const opsTokenHash = await hashToken(opsToken);
    syncDb.exec(`
      INSERT INTO user_sessions (id, user_id, token_hash, expires_at, created_at, last_active_at)
      VALUES ('sess-ops-corr', 'user-ops-corr', '${opsTokenHash}', '${expiresIso}', '${nowIso}', '${nowIso}');
    `);

    // Client user
    const clientPasswordHash = await hashPassword("Client123!");
    syncDb.exec(`
      INSERT INTO users (id, role_id, client_company_id, email, password_hash, status, created_at, updated_at)
      VALUES ('user-client-corr', 'role-client', '${clientAId}', 'manager@hcc.com', '${clientPasswordHash}', 'ACTIVE', '${nowIso}', '${nowIso}');
    `);
    const clientTokenHash = await hashToken(clientToken);
    syncDb.exec(`
      INSERT INTO user_sessions (id, user_id, token_hash, expires_at, created_at, last_active_at)
      VALUES ('sess-client-corr', 'user-client-corr', '${clientTokenHash}', '${expiresIso}', '${nowIso}', '${nowIso}');
    `);

    // Employee user
    syncDb.exec(`
      INSERT INTO users (id, role_id, employee_id, phone, status, created_at, updated_at)
      VALUES ('user-emp-corr', 'role-employee', '${emp1Id}', '+919866112233', 'ACTIVE', '${nowIso}', '${nowIso}');
    `);
    const empTokenHash = await hashToken(employeeToken);
    syncDb.exec(`
      INSERT INTO user_sessions (id, user_id, token_hash, expires_at, created_at, last_active_at)
      VALUES ('sess-emp-corr', 'user-emp-corr', '${empTokenHash}', '${expiresIso}', '${nowIso}', '${nowIso}');
    `);
  });

  describe("1. Auto-Mark Absence Engine", () => {
    it("Automatically marks ABSENT for active deployed workers who had no punch on date", async () => {
      // emp1 already has attendance record for 2026-10-21
      // emp2 has active deployment but no attendance record for 2026-10-21
      const res = await worker.fetch(
        new Request("http://localhost/api/v1/attendance/auto-mark-absences", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${opsToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ date: "2026-10-21" }),
        }),
        env,
      );

      expect(res.status).toBe(200);
      const body = (await res.json()) as any;
      expect(body.success).toBe(true);
      expect(body.data.markedAbsent).toBe(1); // Only emp2
      expect(body.data.totalActiveDeployments).toBe(2);

      // Verify emp2 now has attendance record with status = ABSENT
      const emp2Record = syncDb.prepare("SELECT * FROM attendance_records WHERE employee_id = ? AND attendance_date = ?").get(emp2Id, "2026-10-21") as any;
      expect(emp2Record).toBeDefined();
      expect(emp2Record.status).toBe("ABSENT");
      expect(emp2Record.total_work_minutes).toBe(0);
    });
  });

  describe("2. Audited Attendance Corrections", () => {
    it("Allows Operations to correct attendance record with mandatory operational reason", async () => {
      const correctionRes = await worker.fetch(
        new Request(`http://localhost/api/v1/attendance/${record1Id}/correct`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${opsToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            status: "PRESENT",
            firstInTime: "2026-10-21T08:00:00.000Z",
            lastOutTime: "2026-10-21T17:00:00.000Z",
            totalWorkMinutes: 540,
            reason: "Hardware scanner network cable disconnected; supervisor confirmed manual logbook attendance",
          }),
        }),
        env,
      );

      expect(correctionRes.status).toBe(200);
      const body = (await correctionRes.json()) as any;
      expect(body.success).toBe(true);
      expect(body.data.status).toBe("PRESENT");
      expect(body.data.isCorrected).toBe(true);
      expect(body.data.correctionReason).toContain("Hardware scanner network cable");

      // Verify entry in attendance_corrections_audit table
      const auditEntries = syncDb.prepare("SELECT * FROM attendance_corrections_audit WHERE attendance_record_id = ?").all(record1Id) as any[];
      expect(auditEntries.length).toBe(1);
      expect(auditEntries[0].previous_status).toBe("ABSENT");
      expect(auditEntries[0].new_status).toBe("PRESENT");
      expect(auditEntries[0].previous_work_minutes).toBe(0);
      expect(auditEntries[0].new_work_minutes).toBe(540);
      expect(auditEntries[0].corrected_by_user_id).toBe("user-ops-corr");

      // Verify central audit log
      const centralLogs = syncDb.prepare("SELECT * FROM audit_logs WHERE entity_id = ? AND action = ?").all(record1Id, "CORRECTION") as any[];
      expect(centralLogs.length).toBe(1);
    });

    it("Rejects attendance correction when mandatory reason is missing or too short", async () => {
      const correctionRes = await worker.fetch(
        new Request(`http://localhost/api/v1/attendance/${record1Id}/correct`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${opsToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            status: "PRESENT",
            reason: "ok", // Too short (min 3 chars required)
          }),
        }),
        env,
      );

      expect(correctionRes.status).toBe(422);
    });

    it("Forbids unauthorized non-Ops users from modifying attendance records", async () => {
      // Client representative cannot correct attendance
      const clientRes = await worker.fetch(
        new Request(`http://localhost/api/v1/attendance/${record1Id}/correct`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${clientToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            status: "PRESENT",
            reason: "Client attempt to adjust record",
          }),
        }),
        env,
      );
      expect(clientRes.status).toBe(403);

      // Employee cannot correct own attendance
      const empRes = await worker.fetch(
        new Request(`http://localhost/api/v1/attendance/${record1Id}/correct`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${employeeToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            status: "PRESENT",
            reason: "Employee self-correction attempt",
          }),
        }),
        env,
      );
      expect(empRes.status).toBe(403);
    });
  });
});
