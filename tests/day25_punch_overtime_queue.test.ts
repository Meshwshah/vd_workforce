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

describe("Day 25: Punch-Based Overtime Calculation & Operations Approval Queue", () => {
  let syncDb: DatabaseSync;
  let d1: D1Database;
  let env: Env;

  const opsToken = "ops-ot-token-secret-uuid";
  const clientToken = "client-ot-token-secret-uuid";

  const clientAId = "00000000-0000-4000-8000-000000000101";
  const siteAId = "00000000-0000-4000-8000-000000000201";
  const shiftDayId = "00000000-0000-4000-8000-000000000301";
  const empId = "00000000-0000-4000-8000-000000000401";
  const deploymentId = "00000000-0000-4000-8000-000000000501";

  const recordBelowThresholdId = "00000000-0000-4000-8000-000000000601";
  const recordOvertimeEligibleId = "00000000-0000-4000-8000-000000000602";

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
      VALUES ('${clientAId}', 'BAM Infratech', 'BAM Infra', 'ACTIVE', 'ANY', '${nowIso}', '${nowIso}');
    `);

    syncDb.exec(`
      INSERT INTO sites (id, client_company_id, site_name, site_code, latitude, longitude, geofence_radius_meters, status, created_at, updated_at)
      VALUES ('${siteAId}', '${clientAId}', 'Expressway Interchange 12', 'EXP-12', 19.2000, 72.9800, 250, 'ACTIVE', '${nowIso}', '${nowIso}');
    `);

    // Shift: 08:00 to 17:00 (9 hours = 540 min, 60m break -> scheduled net 480 min = 8 hours)
    syncDb.exec(`
      INSERT INTO shifts (id, client_company_id, site_id, shift_name, shift_code, start_time, end_time, grace_time_minutes, break_duration_minutes, status, created_at, updated_at)
      VALUES ('${shiftDayId}', '${clientAId}', '${siteAId}', 'Standard 8h Shift', 'S8H', '08:00', '17:00', 15, 60, 'ACTIVE', '${nowIso}', '${nowIso}');
    `);

    syncDb.exec(`
      INSERT INTO employees (id, employee_code, full_name, phone, trade, employment_status, created_at, updated_at)
      VALUES ('${empId}', 'EMP-2026-333', 'Dinesh Rawat', '+919877665544', 'STEEL_FIXER', 'ACTIVE', '${nowIso}', '${nowIso}');
    `);

    // Deployment with billingRatePaise = 100000 (Rs 1000/day = Rs 125/hr = 12500 paise/hr)
    syncDb.exec(`
      INSERT INTO deployments (id, employee_id, client_company_id, site_id, shift_id, start_date, billing_rate_paise, trade, status, created_at, updated_at)
      VALUES ('${deploymentId}', '${empId}', '${clientAId}', '${siteAId}', '${shiftDayId}', '2026-01-01', 100000, 'STEEL_FIXER', 'ACTIVE', '${nowIso}', '${nowIso}');
    `);

    // Record 1: 500 minutes worked (only 20m excess above 480m net scheduled) -> Below 30m threshold
    syncDb.exec(`
      INSERT INTO attendance_records (id, employee_id, deployment_id, client_company_id, site_id, shift_id, attendance_date, status, first_in_time, last_out_time, total_work_minutes, is_late, created_at, updated_at)
      VALUES ('${recordBelowThresholdId}', '${empId}', '${deploymentId}', '${clientAId}', '${siteAId}', '${shiftDayId}', '2026-10-20', 'PRESENT', '2026-10-20T08:00:00.000Z', '2026-10-20T16:20:00.000Z', 500, 0, '${nowIso}', '${nowIso}');
    `);

    // Record 2: 615 minutes worked (135m excess above 480m net scheduled) -> Eligible for OT
    syncDb.exec(`
      INSERT INTO attendance_records (id, employee_id, deployment_id, client_company_id, site_id, shift_id, attendance_date, status, first_in_time, last_out_time, total_work_minutes, is_late, created_at, updated_at)
      VALUES ('${recordOvertimeEligibleId}', '${empId}', '${deploymentId}', '${clientAId}', '${siteAId}', '${shiftDayId}', '2026-10-21', 'PRESENT', '2026-10-21T08:00:00.000Z', '2026-10-21T18:15:00.000Z', 615, 0, '${nowIso}', '${nowIso}');
    `);

    // Ops user
    const opsPasswordHash = await hashPassword("Admin123!");
    syncDb.exec(`
      INSERT INTO users (id, role_id, email, password_hash, status, created_at, updated_at)
      VALUES ('user-ops-ot', 'role-ops', 'ops.ot@vdworkforce.com', '${opsPasswordHash}', 'ACTIVE', '${nowIso}', '${nowIso}');
    `);
    const opsTokenHash = await hashToken(opsToken);
    syncDb.exec(`
      INSERT INTO user_sessions (id, user_id, token_hash, expires_at, created_at, last_active_at)
      VALUES ('sess-ops-ot', 'user-ops-ot', '${opsTokenHash}', '${expiresIso}', '${nowIso}', '${nowIso}');
    `);

    // Client user
    const clientPasswordHash = await hashPassword("Client123!");
    syncDb.exec(`
      INSERT INTO users (id, role_id, client_company_id, email, password_hash, status, created_at, updated_at)
      VALUES ('user-client-ot', 'role-client', '${clientAId}', 'manager@bam.com', '${clientPasswordHash}', 'ACTIVE', '${nowIso}', '${nowIso}');
    `);
    const clientTokenHash = await hashToken(clientToken);
    syncDb.exec(`
      INSERT INTO user_sessions (id, user_id, token_hash, expires_at, created_at, last_active_at)
      VALUES ('sess-client-ot', 'user-client-ot', '${clientTokenHash}', '${expiresIso}', '${nowIso}', '${nowIso}');
    `);
  });

  describe("1. Punch-Based Overtime Threshold Evaluation", () => {
    it("Evaluates below-threshold work duration (< 30 minutes excess) and marks not eligible", async () => {
      const res = await worker.fetch(
        new Request(`http://localhost/api/v1/attendance/${recordBelowThresholdId}/calculate-overtime`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${opsToken}`,
            "Content-Type": "application/json",
          },
        }),
        env,
      );

      expect(res.status).toBe(200);
      const body = (await res.json()) as any;
      expect(body.success).toBe(true);
      expect(body.data.breakdown.isEligible).toBe(false);
      expect(body.data.breakdown.eligibleOtMinutes).toBe(0);
      expect(body.data.breakdown.ruleApplied).toBe("BELOW_THRESHOLD_RULE");
      expect(body.data.overtimeRequest).toBeNull(); // No request claim created when below threshold
    });

    it("Calculates eligible overtime with 15-minute block rounding down and integer paise compensation", async () => {
      const res = await worker.fetch(
        new Request(`http://localhost/api/v1/attendance/${recordOvertimeEligibleId}/calculate-overtime`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${opsToken}`,
            "Content-Type": "application/json",
          },
        }),
        env,
      );

      expect(res.status).toBe(200);
      const body = (await res.json()) as any;
      expect(body.success).toBe(true);

      const breakdown = body.data.breakdown;
      expect(breakdown.isEligible).toBe(true);
      // 615 actual - 480 scheduled = 135 excess minutes. 135 / 15 * 15 = 135 eligible minutes (2.25 hours)
      expect(breakdown.eligibleOtMinutes).toBe(135);
      expect(breakdown.otHours).toBe(2.25);
      expect(breakdown.rateMultiplier).toBe(2.0); // Default 2.0x statutory overtime multiplier
      expect(breakdown.estimatedPayPaise).toBeGreaterThan(0);
      expect(Number.isInteger(breakdown.estimatedPayPaise)).toBe(true); // Integer paise financial invariant

      // Claim record created in overtime_requests table
      expect(body.data.overtimeRequest).toBeDefined();
      expect(body.data.overtimeRequest.status).toBe("PENDING");
      expect(body.data.overtimeRequest.attendanceRecordId).toBe(recordOvertimeEligibleId);

      const storedClaim = syncDb.prepare("SELECT * FROM overtime_requests WHERE attendance_record_id = ?").get(recordOvertimeEligibleId) as any;
      expect(storedClaim).toBeDefined();
      expect(storedClaim.status).toBe("PENDING");
      expect(storedClaim.ot_hours).toBe(2.25);
    });
  });

  describe("2. Operations Approval Queue Lifecycle", () => {
    it("Surfaces pending punch-overtime claim in the Day 18 Overtime Approval Queue and allows approval", async () => {
      // 1. Trigger punch calculation to create claim
      const calcRes = await worker.fetch(
        new Request(`http://localhost/api/v1/attendance/${recordOvertimeEligibleId}/calculate-overtime`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${opsToken}`,
            "Content-Type": "application/json",
          },
        }),
        env,
      );
      const calcBody = (await calcRes.json()) as any;
      const claimId = calcBody.data.overtimeRequest.id;

      // 2. Query Day 18 Overtime Queue (GET /api/v1/overtime?status=PENDING)
      const queueRes = await worker.fetch(
        new Request("http://localhost/api/v1/overtime?status=PENDING", {
          headers: { Authorization: `Bearer ${opsToken}` },
        }),
        env,
      );
      expect(queueRes.status).toBe(200);
      const queueBody = (await queueRes.json()) as any;
      expect(queueBody.data.overtimeRequests.some((r: any) => r.id === claimId)).toBe(true);

      // 3. Operations approves the overtime claim (POST /api/v1/overtime/:id/approve)
      const approveRes = await worker.fetch(
        new Request(`http://localhost/api/v1/overtime/${claimId}/approve`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${opsToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            approvedOtHours: 2.25,
            notes: "Verified punch logs against site supervisor shift handover report",
          }),
        }),
        env,
      );

      expect(approveRes.status).toBe(200);
      const approveBody = (await approveRes.json()) as any;
      expect(approveBody.success).toBe(true);
      expect(approveBody.data.status).toBe("APPROVED");

      // Verify in DB
      const claim = syncDb.prepare("SELECT status, approved_by_user_id FROM overtime_requests WHERE id = ?").get(claimId) as any;
      expect(claim.status).toBe("APPROVED");
      expect(claim.approved_by_user_id).toBe("user-ops-ot");
    });
  });
});
