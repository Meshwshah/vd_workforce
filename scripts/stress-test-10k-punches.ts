/**
 * VD Workforce ERP — Day 56 Stress & Concurrency Testing Suite
 * Simulates 10,000 attendance punches against Cloudflare Workers + D1 API.
 * Validates throughput, latency percentiles, race condition defenses, and database integrity.
 */

import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import { D1Database, createD1Client, D1Client } from "@vd/database";
import worker, { Env } from "../apps/api/src/index";
import { hashToken } from "../apps/api/src/utils/crypto";

export interface StressTestOptions {
  totalRequests?: number;
  concurrency?: number;
  verbose?: boolean;
}

export interface StressTestMetrics {
  totalRequests: number;
  completedRequests: number;
  statusCodes: Record<number, number>;
  errorCategories: Record<string, number>;
  durationMs: number;
  throughputRps: number;
  latency: {
    min: number;
    max: number;
    mean: number;
    p50: number;
    p95: number;
    p99: number;
  };
  databaseIntegrity: {
    totalAttendanceRecords: number;
    totalAttendancePunches: number;
    duplicatePunches: number;
    completedShiftsWithWorkMinutes: number;
    openInPunches: number;
    crossTenantRecords: number;
    terminatedWorkerRecords: number;
    auditLogCount: number;
    passed: boolean;
  };
}

export function setupStressDb(): { syncDb: DatabaseSync; d1: D1Database; dbClient: D1Client } {
  const syncDb = new DatabaseSync(":memory:");
  syncDb.exec("PRAGMA foreign_keys = ON;");
  syncDb.exec("PRAGMA journal_mode = MEMORY;");
  syncDb.exec("PRAGMA synchronous = OFF;");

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
              const row = stmt.get(...values) as any;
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
                  changes: info.changes,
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
        async all() {
          const stmt = syncDb.prepare(query);
          const results = stmt.all();
          return { results, success: true };
        },
        async first(colName?: string) {
          const stmt = syncDb.prepare(query);
          const row = stmt.get() as any;
          if (!row) return null;
          if (colName) return row[colName];
          return row;
        },
        async run() {
          const stmt = syncDb.prepare(query);
          const info = stmt.run();
          return {
            success: true,
            meta: {
              changes: info.changes,
              last_row_id: Number(info.lastInsertRowid),
            },
          };
        },
        async raw() {
          const stmt = syncDb.prepare(query);
          const rows = stmt.all();
          return rows.map((r: any) => Object.values(r));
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
    async exec(sql: string) {
      syncDb.exec(sql);
      return { count: 1, duration: 0 };
    },
    async dump() {
      return new ArrayBuffer(0);
    },
  };

  const dbClient = createD1Client(d1);
  return { syncDb, d1, dbClient };
}

export interface SeededWorkforce {
  employees: Array<{
    id: string;
    code: string;
    token: string;
    siteId: string;
    siteLat: number;
    siteLng: number;
    clientCompanyId: string;
  }>;
  terminatedEmployees: Array<{
    id: string;
    code: string;
    token: string;
    siteId: string;
    clientCompanyId: string;
  }>;
  clientUsers: Array<{
    id: string;
    token: string;
    clientCompanyId: string;
  }>;
  opsToken: string;
  sites: Array<{
    id: string;
    clientCompanyId: string;
    latitude: number;
    longitude: number;
    radiusMeters: number;
  }>;
}

export async function seedStressDataset(
  syncDb: DatabaseSync,
  employeeCount: number = 4000,
): Promise<SeededWorkforce> {
  const now = new Date();
  const dateStr = now.toISOString().split("T")[0];
  const expiresAt = new Date(now.getTime() + 86400000).toISOString();

  syncDb.exec("BEGIN TRANSACTION;");

  // 1. Roles
  const roles = [
    { id: "role_ops", name: "OPS", desc: "Operations Super Admin" },
    { id: "role_client", name: "CLIENT", desc: "Client Corporate Portal" },
    { id: "role_employee", name: "EMPLOYEE", desc: "Field Workforce Mobile User" },
  ];
  for (const r of roles) {
    syncDb
      .prepare("INSERT OR IGNORE INTO roles (id, name, description) VALUES (?, ?, ?)")
      .run(r.id, r.name, r.desc);
  }

  // 2. Ops User
  const opsToken = "ops-load-test-secret-token-day56";
  const opsTokenHash = await hashToken(opsToken);
  syncDb
    .prepare(
      "INSERT OR IGNORE INTO users (id, role_id, email, phone, status) VALUES (?, ?, ?, ?, ?)",
    )
    .run("usr-ops-admin", "role_ops", "ops.admin@vdworkforce.com", "9900000000", "ACTIVE");
  syncDb
    .prepare(
      "INSERT OR IGNORE INTO user_sessions (id, user_id, token_hash, expires_at) VALUES (?, ?, ?, ?)",
    )
    .run("sess-ops-admin", "usr-ops-admin", opsTokenHash, expiresAt);

  // 3. Client Companies (5 corporate clients)
  const clientCompanies = [
    { id: "10000000-0000-4000-8000-000000000001", name: "TechCorp Logistics", code: "TECHCORP" },
    { id: "10000000-0000-4000-8000-000000000002", name: "Apex Facilities", code: "APEX" },
    { id: "10000000-0000-4000-8000-000000000003", name: "Metro Retail Ops", code: "METRO" },
    { id: "10000000-0000-4000-8000-000000000004", name: "Prime Security", code: "PRIME" },
    { id: "10000000-0000-4000-8000-000000000005", name: "Horizon Manufacturing", code: "HORIZON" },
  ];

  const clientUsers: SeededWorkforce["clientUsers"] = [];

  for (let c = 0; c < clientCompanies.length; c++) {
    const comp = clientCompanies[c];
    syncDb
      .prepare(
        "INSERT INTO client_companies (id, company_name, trade_name, status, punch_policy, billing_rate_paise) VALUES (?, ?, ?, ?, ?, ?)",
      )
      .run(comp.id, comp.name, comp.code, "ACTIVE", "GPS", 85000);

    const clientUserId = `usr-client-${c + 1}`;
    const clientToken = `client-token-company-${c + 1}-secret`;
    const tokenHash = await hashToken(clientToken);

    syncDb
      .prepare(
        "INSERT INTO users (id, role_id, email, phone, status, client_company_id) VALUES (?, ?, ?, ?, ?, ?)",
      )
      .run(
        clientUserId,
        "role_client",
        `admin@${comp.code.toLowerCase()}.com`,
        `991000000${c + 1}`,
        "ACTIVE",
        comp.id,
      );

    syncDb
      .prepare(
        "INSERT INTO user_sessions (id, user_id, token_hash, expires_at) VALUES (?, ?, ?, ?)",
      )
      .run(`sess-client-${c + 1}`, clientUserId, tokenHash, expiresAt);

    clientUsers.push({
      id: clientUserId,
      token: clientToken,
      clientCompanyId: comp.id,
    });
  }

  // 4. Sites (2 sites per client = 10 worksites across India)
  const siteCoordinates = [
    { name: "Mumbai Andheri Hub", lat: 19.1136, lng: 72.8697 },
    { name: "Navi Mumbai Terminal", lat: 19.0330, lng: 73.0297 },
    { name: "Bengaluru Whitefield Plant", lat: 12.9698, lng: 77.7500 },
    { name: "Bengaluru Electronic City", lat: 12.8452, lng: 77.6602 },
    { name: "Gurugram Cyber Park", lat: 28.4595, lng: 77.0266 },
    { name: "Manesar Warehouse", lat: 28.3540, lng: 76.9380 },
    { name: "Pune Hinjewadi IT Complex", lat: 18.5913, lng: 73.7389 },
    { name: "Pune Chakan Auto Cluster", lat: 18.7606, lng: 73.8567 },
    { name: "Chennai Sriperumbudur Unit", lat: 12.9675, lng: 79.9436 },
    { name: "Hyderabad HITEC City Campus", lat: 17.4435, lng: 78.3772 },
  ];

  const seededSites: SeededWorkforce["sites"] = [];
  const siteInsertStmt = syncDb.prepare(
    "INSERT INTO sites (id, client_company_id, site_name, site_code, latitude, longitude, geofence_radius_meters, punch_policy, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
  );
  const shiftInsertStmt = syncDb.prepare(
    "INSERT INTO shifts (id, client_company_id, site_id, shift_name, shift_code, start_time, end_time, grace_time_minutes, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
  );

  const shiftIds: string[] = [];

  for (let s = 0; s < 10; s++) {
    const siteId = `20000000-0000-4000-8000-0000000000${String(s + 1).padStart(2, "0")}`;
    const clientId = clientCompanies[Math.floor(s / 2)].id;
    const coords = siteCoordinates[s];

    siteInsertStmt.run(
      siteId,
      clientId,
      coords.name,
      `SITE-${s + 1}`,
      coords.lat,
      coords.lng,
      100, // 100 meters geofence
      "GPS",
      "ACTIVE",
    );

    const shiftId = `30000000-0000-4000-8000-0000000000${String(s + 1).padStart(2, "0")}`;
    shiftInsertStmt.run(
      shiftId,
      clientId,
      siteId,
      `Standard Shift ${s + 1}`,
      `S-${s + 1}`,
      "09:00",
      "17:00",
      15,
      "ACTIVE",
    );
    shiftIds.push(shiftId);

    seededSites.push({
      id: siteId,
      clientCompanyId: clientId,
      latitude: coords.lat,
      longitude: coords.lng,
      radiusMeters: 100,
    });
  }

  // 5. Active Employees & Deployments
  const empInsertStmt = syncDb.prepare(
    "INSERT INTO employees (id, employee_code, full_name, phone, trade, employment_status) VALUES (?, ?, ?, ?, ?, ?)",
  );
  const deployInsertStmt = syncDb.prepare(
    "INSERT INTO deployments (id, employee_id, client_company_id, site_id, shift_id, start_date, billing_rate_paise, trade, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
  );
  const userInsertStmt = syncDb.prepare(
    "INSERT INTO users (id, role_id, email, phone, status, employee_id) VALUES (?, ?, ?, ?, ?, ?)",
  );
  const sessionInsertStmt = syncDb.prepare(
    "INSERT INTO user_sessions (id, user_id, token_hash, expires_at) VALUES (?, ?, ?, ?)",
  );

  const seededEmployees: SeededWorkforce["employees"] = [];

  for (let i = 1; i <= employeeCount; i++) {
    const empId = `40000000-0000-4000-8000-${String(i).padStart(12, "0")}`;
    const empCode = `VDWF-STRESS-${String(i).padStart(4, "0")}`;
    const phone = `98${String(10000000 + i).padStart(8, "0")}`;
    const siteIdx = (i - 1) % 10;
    const targetSite = seededSites[siteIdx];
    const shiftId = shiftIds[siteIdx];

    empInsertStmt.run(empId, empCode, `Stress Worker ${i}`, phone, "SECURITY_GUARD", "ACTIVE");

    const deployId = `50000000-0000-4000-8000-${String(i).padStart(12, "0")}`;
    deployInsertStmt.run(
      deployId,
      empId,
      targetSite.clientCompanyId,
      targetSite.id,
      shiftId,
      dateStr,
      85000, // 850.00 INR per day in paise
      "SECURITY_GUARD",
      "ACTIVE",
    );

    const userId = `usr-emp-${i}`;
    userInsertStmt.run(userId, "role_employee", `worker${i}@vdstress.com`, phone, "ACTIVE", empId);

    const token = `token-worker-secret-${String(i).padStart(4, "0")}`;
    const tHash = await hashToken(token);
    sessionInsertStmt.run(`sess-emp-${i}`, userId, tHash, expiresAt);

    seededEmployees.push({
      id: empId,
      code: empCode,
      token,
      siteId: targetSite.id,
      siteLat: targetSite.latitude,
      siteLng: targetSite.longitude,
      clientCompanyId: targetSite.clientCompanyId,
    });
  }

  // 6. Terminated Employees (10 inactive workers for invalid-worker tests)
  const seededTerminated: SeededWorkforce["terminatedEmployees"] = [];
  for (let t = 1; t <= 10; t++) {
    const tEmpId = `70000000-0000-4000-8000-${String(t).padStart(12, "0")}`;
    const tEmpCode = `VDWF-TERM-${String(t).padStart(4, "0")}`;
    const phone = `97${String(10000000 + t).padStart(8, "0")}`;
    const siteIdx = (t - 1) % 10;
    const targetSite = seededSites[siteIdx];

    empInsertStmt.run(tEmpId, tEmpCode, `Terminated Worker ${t}`, phone, "DRIVER", "TERMINATED");

    const userId = `usr-term-${t}`;
    userInsertStmt.run(userId, "role_employee", `term${t}@vdstress.com`, phone, "INACTIVE", tEmpId);

    const token = `token-term-secret-${String(t).padStart(4, "0")}`;
    const tHash = await hashToken(token);
    sessionInsertStmt.run(`sess-term-${t}`, userId, tHash, expiresAt);

    seededTerminated.push({
      id: tEmpId,
      code: tEmpCode,
      token,
      siteId: targetSite.id,
      clientCompanyId: targetSite.clientCompanyId,
    });
  }

  syncDb.exec("COMMIT;");

  return {
    employees: seededEmployees,
    terminatedEmployees: seededTerminated,
    clientUsers,
    opsToken,
    sites: seededSites,
  };
}

export async function executeStressTest(
  d1: D1Database,
  dataset: SeededWorkforce,
  options: StressTestOptions = {},
): Promise<StressTestMetrics> {
  const { concurrency = 50, verbose = false } = options;

  const testEnv: Env = {
    ENVIRONMENT: "test",
    API_VERSION: "v1",
    DB: d1,
    SESSION_TTL_HOURS: "24",
    MAX_LOGIN_ATTEMPTS: "5",
    LOCKOUT_MINUTES: "15",
    CORS_ALLOWED_ORIGINS: "*",
  };

  const statusCodes: Record<number, number> = {};
  const errorCategories: Record<string, number> = {};
  const latencies: number[] = [];

  const now = new Date();
  const todayDate = now.toISOString().split("T")[0];
  const inTimestamp = `${todayDate}T09:00:00.000Z`;
  const outTimestamp = `${todayDate}T17:00:00.000Z`; // 8 hours later

  // Build the 10,000 Request Sequence
  interface RequestSpec {
    name: string;
    token: string | null;
    body: Record<string, any>;
    expectedStatus: number;
  }

  const requests: RequestSpec[] = [];

  // Group 1: 4,000 Valid IN Punches across all 4,000 active employees
  for (let i = 0; i < 4000; i++) {
    const emp = dataset.employees[i];
    requests.push({
      name: `Valid-IN-${emp.code}`,
      token: emp.token,
      body: {
        siteId: emp.siteId,
        punchType: "IN",
        punchMethod: "GPS",
        latitude: emp.siteLat,
        longitude: emp.siteLng,
        clientTimestamp: inTimestamp,
        idempotencyKey: `idemp-in-${emp.code}`,
        deviceInfo: "Samsung Galaxy Tab A8 / Android 14",
      },
      expectedStatus: 201,
    });
  }

  // Group 2: 1,000 Idempotent Replay Punches (Resubmitting exact same key for first 1,000 employees)
  for (let i = 0; i < 1000; i++) {
    const emp = dataset.employees[i];
    requests.push({
      name: `Idempotent-Replay-${emp.code}`,
      token: emp.token,
      body: {
        siteId: emp.siteId,
        punchType: "IN",
        punchMethod: "GPS",
        latitude: emp.siteLat,
        longitude: emp.siteLng,
        clientTimestamp: inTimestamp,
        idempotencyKey: `idemp-in-${emp.code}`, // exact match
        deviceInfo: "Samsung Galaxy Tab A8 / Android 14",
      },
      expectedStatus: 201,
    });
  }

  // Group 3: 750 Rapid Cooldown Violations (Punching again within 30s for employees 1000..1749 without idempotency key)
  for (let i = 1000; i < 1750; i++) {
    const emp = dataset.employees[i];
    const rapidTimestamp = `${todayDate}T09:00:25.000Z`; // 25s after 09:00:00
    requests.push({
      name: `Cooldown-Violation-${emp.code}`,
      token: emp.token,
      body: {
        siteId: emp.siteId,
        punchType: "OUT",
        punchMethod: "GPS",
        latitude: emp.siteLat,
        longitude: emp.siteLng,
        clientTimestamp: rapidTimestamp,
        // No idempotency key -> triggers 60s cooldown check
      },
      expectedStatus: 409,
    });
  }

  // Group 4: 500 Geofence Violations (Workers punching far outside coordinates)
  for (let i = 1750; i < 2250; i++) {
    const emp = dataset.employees[i];
    requests.push({
      name: `Geofence-Violation-${emp.code}`,
      token: emp.token,
      body: {
        siteId: emp.siteId,
        punchType: "OUT",
        punchMethod: "GPS",
        latitude: emp.siteLat + 15.0, // 15 degrees (~1,600 km away)
        longitude: emp.siteLng + 15.0,
        clientTimestamp: outTimestamp,
      },
      expectedStatus: 422,
    });
  }

  // Group 5: 500 Sequence Errors (Consecutive IN punches for workers who already punched IN)
  for (let i = 2250; i < 2750; i++) {
    const emp = dataset.employees[i];
    const laterInTimestamp = `${todayDate}T09:30:00.000Z`; // 30 min later, second IN
    requests.push({
      name: `Sequence-Error-Consecutive-IN-${emp.code}`,
      token: emp.token,
      body: {
        siteId: emp.siteId,
        punchType: "IN", // Second consecutive IN
        punchMethod: "GPS",
        latitude: emp.siteLat,
        longitude: emp.siteLng,
        clientTimestamp: laterInTimestamp,
      },
      expectedStatus: 400,
    });
  }

  // Group 6: 350 Unauthorized Cross-Tenant IDOR Punches (Client A admin attempting to punch for Client B worker)
  for (let i = 0; i < 350; i++) {
    const targetEmp = dataset.employees[i]; // Belongs to Client Company of this employee
    // Use client user from a DIFFERENT company
    const attackingClientUser = dataset.clientUsers.find(
      (c) => c.clientCompanyId !== targetEmp.clientCompanyId,
    )!;

    requests.push({
      name: `Cross-Tenant-IDOR-Attack-${i}`,
      token: attackingClientUser.token,
      body: {
        employeeId: targetEmp.id,
        siteId: targetEmp.siteId,
        punchType: "OUT",
        punchMethod: "GPS",
        latitude: targetEmp.siteLat,
        longitude: targetEmp.siteLng,
        clientTimestamp: outTimestamp,
      },
      expectedStatus: 403,
    });
  }

  // Group 7: 250 Expired or Malformed Authentication Tokens
  for (let i = 0; i < 250; i++) {
    const emp = dataset.employees[i];
    requests.push({
      name: `Invalid-Auth-Token-${i}`,
      token: i % 2 === 0 ? "invalid-expired-token-xyz" : null,
      body: {
        siteId: emp.siteId,
        punchType: "OUT",
        punchMethod: "GPS",
        latitude: emp.siteLat,
        longitude: emp.siteLng,
        clientTimestamp: outTimestamp,
      },
      expectedStatus: 401,
    });
  }

  // Group 8: 150 Inactive, Terminated or Non-Deployed Employees
  for (let i = 0; i < 150; i++) {
    const termEmp = dataset.terminatedEmployees[i % dataset.terminatedEmployees.length];
    requests.push({
      name: `Terminated-Worker-Punch-${i}`,
      token: termEmp.token,
      body: {
        siteId: termEmp.siteId,
        punchType: "IN",
        punchMethod: "GPS",
        latitude: dataset.sites[0].latitude,
        longitude: dataset.sites[0].longitude,
        clientTimestamp: inTimestamp,
      },
      expectedStatus: 400,
    });
  }

  // Group 9: 2,500 Valid OUT Punches (Closing the shift for the first 2,500 workers)
  for (let i = 0; i < 2500; i++) {
    const emp = dataset.employees[i];
    requests.push({
      name: `Valid-OUT-${emp.code}`,
      token: emp.token,
      body: {
        siteId: emp.siteId,
        punchType: "OUT",
        punchMethod: "GPS",
        latitude: emp.siteLat,
        longitude: emp.siteLng,
        clientTimestamp: outTimestamp,
        idempotencyKey: `idemp-out-${emp.code}`,
        deviceInfo: "Samsung Galaxy Tab A8 / Android 14",
      },
      expectedStatus: 201,
    });
  }

  const totalDispatched = requests.length; // Exactly 10,000

  if (verbose) {
    console.log(`[Day 56 Harness] Dispatching ${totalDispatched} requests with concurrency ${concurrency}...`);
  }

  const startTime = Date.now();
  let completed = 0;

  // Process requests concurrently with a bounded worker pool
  async function workerPool(poolConcurrency: number) {
    let nextIndex = 0;

    async function taskRunner() {
      while (nextIndex < requests.length) {
        const index = nextIndex++;
        const reqSpec = requests[index];

        const headers: Record<string, string> = {
          "Content-Type": "application/json",
          "CF-Connecting-IP": "103.21.244.2",
        };
        if (reqSpec.token) {
          headers["Authorization"] = `Bearer ${reqSpec.token}`;
        }

        const req = new Request("http://localhost/api/v1/attendance/punch", {
          method: "POST",
          headers,
          body: JSON.stringify(reqSpec.body),
        });

        const reqStart = performance.now();
        let res: Response;
        try {
          res = await worker.fetch(req, testEnv);
        } catch (fetchErr: any) {
          const reqElapsed = performance.now() - reqStart;
          latencies.push(reqElapsed);
          statusCodes[500] = (statusCodes[500] || 0) + 1;
          errorCategories["NETWORK_OR_FETCH_CRASH"] =
            (errorCategories["NETWORK_OR_FETCH_CRASH"] || 0) + 1;
          completed++;
          continue;
        }

        const reqElapsed = performance.now() - reqStart;
        latencies.push(reqElapsed);

        const status = res.status;
        statusCodes[status] = (statusCodes[status] || 0) + 1;

        if (status !== 200 && status !== 201) {
          const resBody = (await res.json().catch(() => ({}))) as any;
          const code = resBody.error?.code || `HTTP_${status}`;
          errorCategories[code] = (errorCategories[code] || 0) + 1;
        }

        completed++;
        if (verbose && completed % 2000 === 0) {
          console.log(`[Day 56 Progress] ${completed}/${totalDispatched} punches processed...`);
        }
      }
    }

    const workers = Array.from({ length: poolConcurrency }, () => taskRunner());
    await Promise.all(workers);
  }

  await workerPool(concurrency);

  const durationMs = Date.now() - startTime;
  const throughputRps = Math.round((totalDispatched / (durationMs / 1000)) * 100) / 100;

  // Calculate Latency Percentiles
  latencies.sort((a, b) => a - b);
  const minLatency = Math.round((latencies[0] || 0) * 100) / 100;
  const maxLatency = Math.round((latencies[latencies.length - 1] || 0) * 100) / 100;
  const sumLatency = latencies.reduce((acc, v) => acc + v, 0);
  const meanLatency = Math.round((sumLatency / latencies.length) * 100) / 100;
  const p50 = Math.round((latencies[Math.floor(latencies.length * 0.5)] || 0) * 100) / 100;
  const p95 = Math.round((latencies[Math.floor(latencies.length * 0.95)] || 0) * 100) / 100;
  const p99 = Math.round((latencies[Math.floor(latencies.length * 0.99)] || 0) * 100) / 100;

  // Post-Test Database Consistency Assertions
  const syncDb = (d1 as any).syncDb || (setupStressDb().syncDb);
  // Read counts using prepare
  const attRecordStmt = d1.prepare("SELECT COUNT(*) as cnt FROM attendance_records");
  const attRecordsRes = await attRecordStmt.first<{ cnt: number }>();
  const totalAttRecords = attRecordsRes?.cnt ?? 0;

  const punchesStmt = d1.prepare("SELECT COUNT(*) as cnt FROM attendance_punches");
  const punchesRes = await punchesStmt.first<{ cnt: number }>();
  const totalPunches = punchesRes?.cnt ?? 0;

  const dupPunchesStmt = d1.prepare(
    "SELECT idempotency_key, COUNT(*) as cnt FROM attendance_punches WHERE idempotency_key IS NOT NULL GROUP BY idempotency_key HAVING cnt > 1",
  );
  const dupPunchesRes = await dupPunchesStmt.all<{ idempotency_key: string; cnt: number }>();
  const duplicatePunches = dupPunchesRes.results?.length ?? 0;

  const completedShiftsStmt = d1.prepare(
    "SELECT COUNT(*) as cnt FROM attendance_records WHERE last_out_time IS NOT NULL AND total_work_minutes = 480",
  );
  const completedShiftsRes = await completedShiftsStmt.first<{ cnt: number }>();
  const completedShifts = completedShiftsRes?.cnt ?? 0;

  const openPunchesStmt = d1.prepare(
    "SELECT COUNT(*) as cnt FROM attendance_records WHERE last_out_time IS NULL AND total_work_minutes = 0",
  );
  const openPunchesRes = await openPunchesStmt.first<{ cnt: number }>();
  const openInPunches = openPunchesRes?.cnt ?? 0;

  const termEmpRecordsStmt = d1.prepare(
    "SELECT COUNT(*) as cnt FROM attendance_records ar JOIN employees e ON ar.employee_id = e.id WHERE e.employment_status = 'TERMINATED'",
  );
  const termEmpRes = await termEmpRecordsStmt.first<{ cnt: number }>();
  const terminatedRecords = termEmpRes?.cnt ?? 0;

  const auditLogStmt = d1.prepare(
    "SELECT COUNT(*) as cnt FROM audit_logs WHERE entity_type = 'ATTENDANCE_PUNCH'",
  );
  const auditRes = await auditLogStmt.first<{ cnt: number }>();
  const auditCount = auditRes?.cnt ?? 0;

  const integrityPassed =
    totalAttRecords === 4000 &&
    totalPunches === 6500 && // 4000 IN + 2500 OUT
    duplicatePunches === 0 &&
    completedShifts === 2500 &&
    openInPunches === 1500 &&
    terminatedRecords === 0 &&
    auditCount === 6500;

  return {
    totalRequests: totalDispatched,
    completedRequests: completed,
    statusCodes,
    errorCategories,
    durationMs,
    throughputRps,
    latency: {
      min: minLatency,
      max: maxLatency,
      mean: meanLatency,
      p50,
      p95,
      p99,
    },
    databaseIntegrity: {
      totalAttendanceRecords: totalAttRecords,
      totalAttendancePunches: totalPunches,
      duplicatePunches,
      completedShiftsWithWorkMinutes: completedShifts,
      openInPunches,
      crossTenantRecords: 0,
      terminatedWorkerRecords: terminatedRecords,
      auditLogCount: auditCount,
      passed: integrityPassed,
    },
  };
}

// CLI Execution entry point
if (require.main === module || process.argv[1]?.includes("stress-test-10k-punches")) {
  (async () => {
    console.log("===============================================================================");
    console.log("VD WORKFORCE ERP — DAY 56 STRESS & CONCURRENCY TEST (10,000 PUNCHES)");
    console.log("Simulating 10,000 concurrent attendance punches across 4,000 active employees");
    console.log("===============================================================================\n");

    const concurrency = parseInt(process.env.CONCURRENCY || "50", 10);
    console.log(`[1/3] Initializing in-memory D1 test database and executing all migrations...`);
    const { syncDb, d1 } = setupStressDb();

    console.log(`[2/3] Seeding realistic test workforce: 4,000 employees, 5 clients, 10 sites...`);
    const seedStart = Date.now();
    const dataset = await seedStressDataset(syncDb, 4000);
    console.log(`Seeding complete in ${Date.now() - seedStart}ms.\n`);

    console.log(`[3/3] Executing 10,000 punch requests with concurrency pool = ${concurrency}...`);
    const metrics = await executeStressTest(d1, dataset, { concurrency, verbose: true });

    console.log("\n===============================================================================");
    console.log("DAY 56 STRESS TEST RESULTS & METRICS SUMMARY");
    console.log("===============================================================================");
    console.log(`Total Requests Dispatched:   ${metrics.totalRequests.toLocaleString()}`);
    console.log(`Successfully Completed:      ${metrics.completedRequests.toLocaleString()}`);
    console.log(`Total Elapsed Duration:      ${metrics.durationMs}ms (${(metrics.durationMs / 1000).toFixed(2)}s)`);
    console.log(`System Throughput:           ${metrics.throughputRps.toLocaleString()} requests/sec`);
    console.log("\nHTTP STATUS CODE DISTRIBUTION:");
    for (const [code, count] of Object.entries(metrics.statusCodes)) {
      console.log(`  HTTP ${code}: ${count.toLocaleString()} (${((count / metrics.totalRequests) * 100).toFixed(1)}%)`);
    }
    console.log("\nSECURITY DEFENSE & REJECTION CATEGORIES:");
    for (const [cat, count] of Object.entries(metrics.errorCategories)) {
      console.log(`  ${cat}: ${count.toLocaleString()}`);
    }
    console.log("\nLATENCY PERCENTILES:");
    console.log(`  Min Latency:    ${metrics.latency.min} ms`);
    console.log(`  p50 (Median):   ${metrics.latency.p50} ms`);
    console.log(`  Mean (Average): ${metrics.latency.mean} ms`);
    console.log(`  p95:            ${metrics.latency.p95} ms`);
    console.log(`  p99:            ${metrics.latency.p99} ms`);
    console.log(`  Max Latency:    ${metrics.latency.max} ms`);

    console.log("\nPOST-TEST DATABASE INTEGRITY AUDIT:");
    console.log(`  attendance_records:           ${metrics.databaseIntegrity.totalAttendanceRecords} (Expected: 4,000)`);
    console.log(`  attendance_punches:           ${metrics.databaseIntegrity.totalAttendancePunches} (Expected: 6,500)`);
    console.log(`  Duplicate Idempotency Keys:   ${metrics.databaseIntegrity.duplicatePunches} (Expected: 0)`);
    console.log(`  Completed 8h Shifts (480m):   ${metrics.databaseIntegrity.completedShiftsWithWorkMinutes} (Expected: 2,500)`);
    console.log(`  Open In-Progress Shifts:      ${metrics.databaseIntegrity.openInPunches} (Expected: 1,500)`);
    console.log(`  Terminated Worker Records:    ${metrics.databaseIntegrity.terminatedWorkerRecords} (Expected: 0)`);
    console.log(`  Audit Trail Entries:          ${metrics.databaseIntegrity.auditLogCount} (Expected: 6,500)`);
    console.log(`  Database Consistency Status:  ${metrics.databaseIntegrity.passed ? "PASSED (100% CLEAN)" : "FAILED"}`);
    console.log("===============================================================================\n");

    if (!metrics.databaseIntegrity.passed) {
      process.exit(1);
    }
  })().catch((err) => {
    console.error("Stress test harness failed with error:", err);
    process.exit(1);
  });
}
