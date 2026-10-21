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
import {
  renderOpsVacancyInboxView,
  renderClientVacanciesView,
  renderCreateVacancyModal,
} from "../apps/web/src/components/vacancies";

/**
 * Creates an in-memory SQLite database initialized with all migrations up to Day 30 (0015).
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

describe("Day 30: Client Vacancy Requests & Operations Vacancy Inbox Linked with Recruitment", () => {
  let syncDb: DatabaseSync;
  let d1: D1Database;
  let env: Env;

  const opsToken = "test-token-ops-day30-1234567890";
  const clientAToken = "test-token-client-a-day30-1234567890";
  const clientBToken = "test-token-client-b-day30-1234567890";

  const clientAId = "00000000-0000-4000-8000-000000000101";
  const clientBId = "00000000-0000-4000-8000-000000000102";

  const siteA1Id = "00000000-0000-4000-8000-000000000201";
  const siteB1Id = "00000000-0000-4000-8000-000000000202";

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
        ('role-client', 'CLIENT', 'Corporate Client Representative');
    `);

    // 2. Client Companies
    syncDb.exec(`
      INSERT INTO client_companies (id, company_name, trade_name, status, punch_policy, created_at, updated_at)
      VALUES 
        ('${clientAId}', 'Tata Precision Ltd', 'Tata Precision', 'ACTIVE', 'GPS', '${nowIso}', '${nowIso}'),
        ('${clientBId}', 'Bajaj Auto Components', 'Bajaj Auto', 'ACTIVE', 'GPS', '${nowIso}', '${nowIso}');
    `);

    // 3. Sites
    syncDb.exec(`
      INSERT INTO sites (id, client_company_id, site_name, site_code, latitude, longitude, geofence_radius_meters, status, created_at, updated_at)
      VALUES 
        ('${siteA1Id}', '${clientAId}', 'Tata Sanand Plant 1', 'SITE-TATA-01', 19.0760, 72.8777, 200, 'ACTIVE', '${nowIso}', '${nowIso}'),
        ('${siteB1Id}', '${clientBId}', 'Bajaj Chakan Plant', 'SITE-BAJAJ-01', 18.7500, 73.8000, 200, 'ACTIVE', '${nowIso}', '${nowIso}');
    `);

    // 4. Users and Sessions
    const passwordHash = await hashPassword("ValidPassword123!");

    // Ops user
    syncDb.exec(`
      INSERT INTO users (id, role_id, email, password_hash, status, created_at, updated_at)
      VALUES ('user-ops-day30', 'role-ops', 'ops@vdworkforce.com', '${passwordHash}', 'ACTIVE', '${nowIso}', '${nowIso}');
    `);
    const opsHash = await hashToken(opsToken);
    syncDb.exec(`
      INSERT INTO user_sessions (id, user_id, token_hash, expires_at, created_at, last_active_at)
      VALUES ('sess-ops-day30', 'user-ops-day30', '${opsHash}', '${expiresIso}', '${nowIso}', '${nowIso}');
    `);

    // Client A user
    syncDb.exec(`
      INSERT INTO users (id, role_id, client_company_id, email, password_hash, status, created_at, updated_at)
      VALUES ('user-client-a', 'role-client', '${clientAId}', 'clienta@tataprecision.com', '${passwordHash}', 'ACTIVE', '${nowIso}', '${nowIso}');
    `);
    const clientAHash = await hashToken(clientAToken);
    syncDb.exec(`
      INSERT INTO user_sessions (id, user_id, token_hash, expires_at, created_at, last_active_at)
      VALUES ('sess-client-a', 'user-client-a', '${clientAHash}', '${expiresIso}', '${nowIso}', '${nowIso}');
    `);

    // Client B user
    syncDb.exec(`
      INSERT INTO users (id, role_id, client_company_id, email, password_hash, status, created_at, updated_at)
      VALUES ('user-client-b', 'role-client', '${clientBId}', 'clientb@bajajauto.com', '${passwordHash}', 'ACTIVE', '${nowIso}', '${nowIso}');
    `);
    const clientBHash = await hashToken(clientBToken);
    syncDb.exec(`
      INSERT INTO user_sessions (id, user_id, token_hash, expires_at, created_at, last_active_at)
      VALUES ('sess-client-b', 'user-client-b', '${clientBHash}', '${expiresIso}', '${nowIso}', '${nowIso}');
    `);

    // 5. Seed Candidates in Recruitment Pool for matching tests
    syncDb.exec(`
      INSERT INTO candidates (id, full_name, phone, trade, qualification, experience_years, status, sourcing_channel, created_at, updated_at)
      VALUES
        ('cand-01', 'Ramesh Sharma', '+919876500001', 'FITTER', 'ITI Fitter', 3, 'SOURCED', 'DIRECT', '${nowIso}', '${nowIso}'),
        ('cand-02', 'Mahesh Patel', '+919876500002', 'FITTER', 'ITI Fitter', 2, 'SCREENING', 'JOB_PORTAL', '${nowIso}', '${nowIso}'),
        ('cand-03', 'Suresh Kumar', '+919876500003', 'WELDER', 'ITI Welder', 4, 'INTERVIEW_SCHEDULED', 'CAMPUS', '${nowIso}', '${nowIso}'),
        ('cand-04', 'Dinesh Singh', '+919876500004', 'FITTER', 'ITI Fitter', 1, 'REJECTED', 'DIRECT', '${nowIso}', '${nowIso}');
    `);
  });

  it("allows client user to submit a valid vacancy request for their worksite", async () => {
    const payload = {
      siteId: siteA1Id,
      trade: "FITTER",
      requiredCount: 5,
      experienceYears: 2,
      urgency: "HIGH",
      requestedStartDate: "2026-11-01",
      notes: "Urgent need for Line 3 assembly expansion.",
    };

    const res = await worker.fetch(
      new Request("http://localhost/api/v1/client/vacancies", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${clientAToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      }),
      env,
    );

    expect(res.status).toBe(201);
    const body = (await res.json()) as any;
    expect(body.success).toBe(true);
    expect(body.data.id).toBeDefined();
    expect(body.data.clientCompanyId).toBe(clientAId);
    expect(body.data.siteId).toBe(siteA1Id);
    expect(body.data.trade).toBe("FITTER");
    expect(body.data.requiredCount).toBe(5);
    expect(body.data.fulfilledCount).toBe(0);
    expect(body.data.urgency).toBe("HIGH");
    expect(body.data.status).toBe("OPEN");
  });

  it("rejects client attempt to create vacancy for a site belonging to a different client company", async () => {
    const payload = {
      siteId: siteB1Id, // Belongs to Client B, but caller is Client A
      trade: "FITTER",
      requiredCount: 3,
      urgency: "NORMAL",
    };

    const res = await worker.fetch(
      new Request("http://localhost/api/v1/client/vacancies", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${clientAToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      }),
      env,
    );

    expect(res.status).toBe(400);
    const body = (await res.json()) as any;
    expect(body.success).toBe(false);
    expect(body.error.message).toContain("Worksite does not exist or does not belong");
  });

  it("enforces tenant isolation: client portal only returns vacancies of the authenticated client", async () => {
    // 1. Client A creates a vacancy
    await worker.fetch(
      new Request("http://localhost/api/v1/client/vacancies", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${clientAToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          siteId: siteA1Id,
          trade: "FITTER",
          requiredCount: 4,
          urgency: "NORMAL",
        }),
      }),
      env,
    );

    // 2. Client B creates a vacancy
    await worker.fetch(
      new Request("http://localhost/api/v1/client/vacancies", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${clientBToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          siteId: siteB1Id,
          trade: "WELDER",
          requiredCount: 6,
          urgency: "CRITICAL",
        }),
      }),
      env,
    );

    // 3. Client A queries vacancies
    const resA = await worker.fetch(
      new Request("http://localhost/api/v1/client/vacancies", {
        method: "GET",
        headers: { Authorization: `Bearer ${clientAToken}` },
      }),
      env,
    );
    expect(resA.status).toBe(200);
    const bodyA = (await resA.json()) as any;
    expect(bodyA.data.vacancyRequests.length).toBe(1);
    expect(bodyA.data.vacancyRequests[0].trade).toBe("FITTER");
    expect(bodyA.data.vacancyRequests[0].clientCompanyId).toBe(clientAId);

    // 4. Client B queries vacancies
    const resB = await worker.fetch(
      new Request("http://localhost/api/v1/client/vacancies", {
        method: "GET",
        headers: { Authorization: `Bearer ${clientBToken}` },
      }),
      env,
    );
    expect(resB.status).toBe(200);
    const bodyB = (await resB.json()) as any;
    expect(bodyB.data.vacancyRequests.length).toBe(1);
    expect(bodyB.data.vacancyRequests[0].trade).toBe("WELDER");
    expect(bodyB.data.vacancyRequests[0].clientCompanyId).toBe(clientBId);
  });

  it("Operations Vacancy Inbox lists all client vacancies and computes recruitment pool candidate match count", async () => {
    // Client A creates FITTER vacancy
    await worker.fetch(
      new Request("http://localhost/api/v1/client/vacancies", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${clientAToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          siteId: siteA1Id,
          trade: "FITTER",
          requiredCount: 5,
          urgency: "HIGH",
        }),
      }),
      env,
    );

    // Client B creates WELDER vacancy
    await worker.fetch(
      new Request("http://localhost/api/v1/client/vacancies", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${clientBToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          siteId: siteB1Id,
          trade: "WELDER",
          requiredCount: 2,
          urgency: "NORMAL",
        }),
      }),
      env,
    );

    // Ops user queries all vacancies
    const opsRes = await worker.fetch(
      new Request("http://localhost/api/v1/ops/vacancies", {
        method: "GET",
        headers: { Authorization: `Bearer ${opsToken}` },
      }),
      env,
    );

    expect(opsRes.status).toBe(200);
    const opsBody = (await opsRes.json()) as any;
    expect(opsBody.data.vacancyRequests.length).toBe(2);

    // Candidates seeded: FITTER has 2 eligible candidates ('SOURCED', 'SCREENING') and 1 REJECTED (not counted)
    const fitterVac = opsBody.data.vacancyRequests.find((v: any) => v.trade === "FITTER");
    expect(fitterVac).toBeDefined();
    expect(fitterVac.matchingCandidatesCount).toBe(2);

    // WELDER has 1 candidate in 'INTERVIEW_SCHEDULED'
    const welderVac = opsBody.data.vacancyRequests.find((v: any) => v.trade === "WELDER");
    expect(welderVac).toBeDefined();
    expect(welderVac.matchingCandidatesCount).toBe(1);
  });

  it("Operations fetches vacancy details with recruitment candidate recommendations", async () => {
    // Create vacancy
    const createRes = await worker.fetch(
      new Request("http://localhost/api/v1/client/vacancies", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${clientAToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          siteId: siteA1Id,
          trade: "FITTER",
          requiredCount: 3,
          urgency: "CRITICAL",
        }),
      }),
      env,
    );
    const createdVac = (await createRes.json()) as any;
    const vacId = createdVac.data.id;

    // Get vacancy by id
    const getRes = await worker.fetch(
      new Request(`http://localhost/api/v1/ops/vacancies/${vacId}`, {
        method: "GET",
        headers: { Authorization: `Bearer ${opsToken}` },
      }),
      env,
    );

    expect(getRes.status).toBe(200);
    const getBody = (await getRes.json()) as any;
    expect(getBody.data.vacancy.id).toBe(vacId);
    expect(getBody.data.matchingCandidates).toBeDefined();
    expect(getBody.data.matchingCandidates.length).toBe(2);
    expect(getBody.data.matchingCandidates[0].trade).toBe("FITTER");
  });

  it("Operations updates vacancy status and fulfilled headcount with audit logging", async () => {
    // Create vacancy
    const createRes = await worker.fetch(
      new Request("http://localhost/api/v1/client/vacancies", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${clientAToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          siteId: siteA1Id,
          trade: "FITTER",
          requiredCount: 4,
          urgency: "HIGH",
        }),
      }),
      env,
    );
    const createdVac = (await createRes.json()) as any;
    const vacId = createdVac.data.id;

    // Update status to FULFILLING with 2 deployed
    const patchRes = await worker.fetch(
      new Request(`http://localhost/api/v1/ops/vacancies/${vacId}/status`, {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${opsToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          status: "FULFILLING",
          fulfilledCount: 2,
          notes: "Two fitters deployed from morning batch.",
        }),
      }),
      env,
    );

    expect(patchRes.status).toBe(200);
    const patchBody = (await patchRes.json()) as any;
    expect(patchBody.data.status).toBe("FULFILLING");
    expect(patchBody.data.fulfilledCount).toBe(2);

    // Verify audit log exists
    const audits = syncDb
      .prepare("SELECT * FROM audit_logs WHERE entity_type = 'VACANCY_REQUEST' AND entity_id = ?")
      .all(vacId);
    expect(audits.length).toBeGreaterThanOrEqual(1);
    const updateAudit = audits.find((a: any) => a.action === "VACANCY_STATUS_UPDATED") as any;
    expect(updateAudit).toBeDefined();
    expect(updateAudit.reason).toContain("Vacancy status updated to FULFILLING");
  });

  it("renders UI components correctly without throwing", () => {
    const mockVacancies: any[] = [
      {
        id: "vac-001",
        clientCompanyId: clientAId,
        clientCompanyName: "Tata Precision Ltd",
        siteId: siteA1Id,
        siteName: "Sanand Plant 1",
        trade: "FITTER",
        requiredCount: 5,
        fulfilledCount: 3,
        experienceYears: 2,
        urgency: "HIGH",
        status: "FULFILLING",
        matchingCandidatesCount: 4,
      },
    ];

    const inboxHtml = renderOpsVacancyInboxView({
      vacancies: mockVacancies,
    });
    expect(inboxHtml).toContain("Vacancy Request Inbox");
    expect(inboxHtml).toContain("FITTER");
    expect(inboxHtml).toContain("4 in Pool");

    const clientHtml = renderClientVacanciesView({
      vacancies: mockVacancies,
    });
    expect(clientHtml).toContain("Staffing & Vacancy Requests");
    expect(clientHtml).toContain("Sanand Plant 1");

    const modalHtml = renderCreateVacancyModal({
      sites: [{ id: siteA1Id, name: "Sanand Plant 1" }],
    });
    expect(modalHtml).toContain("Request New Workforce Vacancy");
    expect(modalHtml).toContain("Sanand Plant 1");
  });
});
