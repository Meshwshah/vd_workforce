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
 * Creates an in-memory SQLite database initialized with all migrations up to Day 48.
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
              stmt.setReturnArrays(true);
              return stmt.all(...values);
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

describe("Day 48: Institute Portal Authentication & Partner Dashboard", () => {
  let env: Env;
  let syncDb: DatabaseSync;

  const inst1Id = "inst-d48-pune-01";
  const inst2Id = "inst-d48-mumbai-02";

  const inst1Token = "d48_inst1_token";
  const inst2Token = "d48_inst2_token";
  const opsToken = "d48_ops_token";
  const empToken = "d48_emp_token";

  const drive1Id = "drive-d48-01";
  const drive2Id = "drive-d48-02";
  const drive3Id = "drive-d48-03";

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
    const tokenHash1 = await hashToken(inst1Token);
    const tokenHash2 = await hashToken(inst2Token);
    const opsHash = await hashToken(opsToken);
    const empHash = await hashToken(empToken);
    const passHash = await hashPassword("SecurePass123!");

    // 1. Roles
    syncDb.exec(`
      INSERT INTO roles (id, name, description) VALUES
        ('role-ops', 'OPS', 'Operations Staff'),
        ('role-institute', 'INSTITUTE', 'Partner Institute Admin'),
        ('role-employee', 'EMPLOYEE', 'Workforce Field Employee');
    `);

    // 2. Partner Institutes
    syncDb.exec(`
      INSERT INTO institutes (
        id, institute_name, institute_code, contact_person, email, phone, city, status, created_at, updated_at
      ) VALUES
      (
        '${inst1Id}', 'Government Polytechnic Pune', 'ITI-PUNE-01', 'Prof. Rajesh Deshmukh',
        'placement@gp-pune.ac.in', '+91 98230 12345', 'Pune', 'ACTIVE', '${nowIso}', '${nowIso}'
      ),
      (
        '${inst2Id}', 'VJTI Technical Institute', 'ITI-MUMBAI-02', 'Dr. Sunil Kulkarni',
        'placement@vjti.ac.in', '+91 98230 54321', 'Mumbai', 'ACTIVE', '${nowIso}', '${nowIso}'
      );
    `);

    // 3. Candidates for Sourcing
    syncDb.exec(`
      INSERT INTO candidates (
        id, full_name, phone, email, trade, experience_years, sourcing_channel, institute_id, status, created_at, updated_at
      ) VALUES
      (
        'cand-d48-01', 'Amit Shinde', '+919900000001', 'amit.s@example.com', 'Fitter', 1, 'CAMPUS_DRIVE', '${inst1Id}', 'INTERVIEW_SCHEDULED', '${nowIso}', '${nowIso}'
      ),
      (
        'cand-d48-02', 'Nitin Jadhav', '+919900000002', 'nitin.j@example.com', 'Electrician', 1, 'CAMPUS_DRIVE', '${inst1Id}', 'SELECTED', '${nowIso}', '${nowIso}'
      ),
      (
        'cand-d48-03', 'Pravin Raut', '+919900000003', 'pravin.r@example.com', 'Welder', 0, 'CAMPUS_DRIVE', '${inst1Id}', 'ONBOARDING', '${nowIso}', '${nowIso}'
      );
    `);

    // 4. Campus Placement Drives
    syncDb.exec(`
      INSERT INTO campus_drives (
        id, institute_id, title, drive_date, location, status, created_at, updated_at
      ) VALUES
      (
        '${drive1Id}', '${inst1Id}', 'Mechanical & Automobile Campus Drive 2026',
        '2026-10-15', 'Main Auditorium Hall A', 'COMPLETED', '${nowIso}', '${nowIso}'
      ),
      (
        '${drive2Id}', '${inst1Id}', 'CNC Operator & Fitter Specialized Drive',
        '2026-11-20', 'Workshop Block B', 'SCHEDULED', '${nowIso}', '${nowIso}'
      ),
      (
        '${drive3Id}', '${inst2Id}', 'VJTI Electrical & Instrumentation Drive',
        '2026-12-05', 'Seminar Hall 2', 'SCHEDULED', '${nowIso}', '${nowIso}'
      );
    `);

    // 5. Campus Registrations
    syncDb.exec(`
      INSERT INTO campus_registrations (
        id, campus_drive_id, candidate_id, interview_status, joining_status, created_at, updated_at
      ) VALUES
      (
        'reg-d48-01', '${drive1Id}', 'cand-d48-01', 'INTERVIEWED', 'PENDING', '${nowIso}', '${nowIso}'
      ),
      (
        'reg-d48-02', '${drive1Id}', 'cand-d48-02', 'SELECTED', 'ONBOARDING', '${nowIso}', '${nowIso}'
      ),
      (
        'reg-d48-03', '${drive1Id}', 'cand-d48-03', 'SELECTED', 'JOINED', '${nowIso}', '${nowIso}'
      );
    `);

    // 6. Users & User Sessions
    syncDb.exec(`
      INSERT INTO users (
        id, role_id, institute_id, email, password_hash, status, created_at, updated_at
      ) VALUES
      (
        'usr-inst-1', 'role-institute', '${inst1Id}', 'placement@gp-pune.ac.in', '${passHash}', 'ACTIVE', '${nowIso}', '${nowIso}'
      ),
      (
        'usr-inst-2', 'role-institute', '${inst2Id}', 'placement@vjti.ac.in', '${passHash}', 'ACTIVE', '${nowIso}', '${nowIso}'
      ),
      (
        'usr-ops-48', 'role-ops', NULL, 'ops.d48@example.com', '${passHash}', 'ACTIVE', '${nowIso}', '${nowIso}'
      ),
      (
        'usr-emp-48', 'role-employee', NULL, 'worker.d48@example.com', '${passHash}', 'ACTIVE', '${nowIso}', '${nowIso}'
      );

      INSERT INTO user_sessions (id, user_id, token_hash, expires_at, created_at, last_active_at)
      VALUES
        ('sess-d48-01', 'usr-inst-1', '${tokenHash1}', '${expiresIso}', '${nowIso}', '${nowIso}'),
        ('sess-d48-02', 'usr-inst-2', '${tokenHash2}', '${expiresIso}', '${nowIso}', '${nowIso}'),
        ('sess-d48-03', 'usr-ops-48', '${opsHash}', '${expiresIso}', '${nowIso}', '${nowIso}'),
        ('sess-d48-04', 'usr-emp-48', '${empHash}', '${expiresIso}', '${nowIso}', '${nowIso}');
    `);
  });

  it("1. GET /api/v1/institute/dashboard returns institute profile, KPI metrics, and drives list", async () => {
    const req = new Request("http://localhost/api/v1/institute/dashboard", {
      headers: { Authorization: `Bearer ${inst1Token}` },
    });
    const res = await worker.fetch(req, env);
    expect(res.status).toBe(200);

    const body = (await res.json()) as any;
    expect(body.success).toBe(true);

    // Institute Info
    expect(body.data.institute.id).toBe(inst1Id);
    expect(body.data.institute.instituteName).toBe("Government Polytechnic Pune");
    expect(body.data.institute.instituteCode).toBe("ITI-PUNE-01");
    expect(body.data.institute.city).toBe("Pune");

    // KPI Metrics
    expect(body.data.summary.totalDrives).toBe(2);
    expect(body.data.summary.totalRegistered).toBe(3);
    expect(body.data.summary.totalSelected).toBe(2); // reg-02 and reg-03
    expect(body.data.summary.totalJoined).toBe(1); // reg-03

    // Drives list
    expect(body.data.drives.length).toBe(2);
    const drive1 = body.data.drives.find((d: any) => d.id === drive1Id);
    expect(drive1).toBeDefined();
    expect(drive1.title).toBe("Mechanical & Automobile Campus Drive 2026");
    expect(drive1.registeredCount).toBe(3);
    expect(drive1.status).toBe("COMPLETED");
  });

  it("2. Multi-tenant isolation: Institute A session strictly queries Institute A data", async () => {
    const req = new Request("http://localhost/api/v1/institute/dashboard", {
      headers: { Authorization: `Bearer ${inst2Token}` },
    });
    const res = await worker.fetch(req, env);
    expect(res.status).toBe(200);

    const body = (await res.json()) as any;
    expect(body.success).toBe(true);

    // Institute 2 profile
    expect(body.data.institute.id).toBe(inst2Id);
    expect(body.data.institute.instituteName).toBe("VJTI Technical Institute");

    // Institute 2 metrics: 1 drive, 0 registered
    expect(body.data.summary.totalDrives).toBe(1);
    expect(body.data.summary.totalRegistered).toBe(0);
    expect(body.data.summary.totalSelected).toBe(0);

    // Drives list should contain only drive 3, NEVER drive 1 or 2
    expect(body.data.drives.length).toBe(1);
    expect(body.data.drives[0].id).toBe(drive3Id);
  });

  it("3. GET /api/v1/institute/drives lists drives scoped to the authenticated partner institute", async () => {
    const req = new Request("http://localhost/api/v1/institute/drives", {
      headers: { Authorization: `Bearer ${inst1Token}` },
    });
    const res = await worker.fetch(req, env);
    expect(res.status).toBe(200);

    const body = (await res.json()) as any;
    expect(body.success).toBe(true);
    expect(Array.isArray(body.data)).toBe(true);
    expect(body.data.length).toBe(2);

    const ids = body.data.map((d: any) => d.id);
    expect(ids).toContain(drive1Id);
    expect(ids).toContain(drive2Id);
    expect(ids).not.toContain(drive3Id);
  });

  it("4. Ops staff can list partner institutes and register new institute", async () => {
    // List institutes
    const listReq = new Request("http://localhost/api/v1/ops/institutes?search=Pune", {
      headers: { Authorization: `Bearer ${opsToken}` },
    });
    const listRes = await worker.fetch(listReq, env);
    expect(listRes.status).toBe(200);

    const listBody = (await listRes.json()) as any;
    expect(listBody.data.length).toBe(1);
    expect(listBody.data[0].instituteName).toBe("Government Polytechnic Pune");

    // Create new institute
    const createReq = new Request("http://localhost/api/v1/ops/institutes", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${opsToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        instituteName: "Government ITI Nashik",
        instituteCode: "ITI-NASHIK-03",
        contactPerson: "Prof. Aniket Joshi",
        email: "iti.nashik@gov.in",
        phone: "+91 98230 99999",
        city: "Nashik",
      }),
    });
    const createRes = await worker.fetch(createReq, env);
    expect(createRes.status).toBe(201);

    const createBody = (await createRes.json()) as any;
    expect(createBody.data.instituteCode).toBe("ITI-NASHIK-03");
    expect(createBody.data.instituteName).toBe("Government ITI Nashik");

    // Duplicate code check returns 400
    const dupRes = await worker.fetch(
      new Request("http://localhost/api/v1/ops/institutes", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${opsToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          instituteName: "Another ITI",
          instituteCode: "ITI-NASHIK-03",
        }),
      }),
      env,
    );
    expect(dupRes.status).toBe(400);
  });

  it("5. Employee role confinement: Field worker is forbidden from accessing Institute Portal endpoints", async () => {
    const req = new Request("http://localhost/api/v1/institute/dashboard", {
      headers: { Authorization: `Bearer ${empToken}` },
    });
    const res = await worker.fetch(req, env);
    expect(res.status).toBe(403);

    const drivesReq = new Request("http://localhost/api/v1/institute/drives", {
      headers: { Authorization: `Bearer ${empToken}` },
    });
    const drivesRes = await worker.fetch(drivesReq, env);
    expect(drivesRes.status).toBe(403);
  });
});
