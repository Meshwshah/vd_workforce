import { describe, it, expect, beforeAll } from "vitest";
import { DatabaseSync } from "node:sqlite";
import { D1Database } from "@vd/database";
import {
  setupStressDb,
  seedStressDataset,
  executeStressTest,
  SeededWorkforce,
} from "../scripts/stress-test-10k-punches";
import worker, { Env } from "../apps/api/src/index";

describe("Day 56: Stress & Concurrency Testing (10,000 Attendance Punches)", () => {
  let syncDb: DatabaseSync;
  let d1: D1Database;
  let dataset: SeededWorkforce;
  let testEnv: Env;

  beforeAll(async () => {
    const setup = setupStressDb();
    syncDb = setup.syncDb;
    d1 = setup.d1;

    testEnv = {
      ENVIRONMENT: "test",
      API_VERSION: "v1",
      DB: d1,
      SESSION_TTL_HOURS: "24",
      MAX_LOGIN_ATTEMPTS: "5",
      LOCKOUT_MINUTES: "15",
      CORS_ALLOWED_ORIGINS: "*",
    };

    dataset = await seedStressDataset(syncDb, 4000);
  }, 60000);

  it(
    "executes 10,000 concurrent attendance punches and verifies throughput, latency percentiles, and 100% database integrity",
    async () => {
      const metrics = await executeStressTest(d1, dataset, {
        concurrency: 50,
        verbose: false,
      });

      // 1. Throughput & Completion
      expect(metrics.totalRequests).toBe(10000);
      expect(metrics.completedRequests).toBe(10000);
      expect(metrics.throughputRps).toBeGreaterThan(50); // Minimum 50 req/s required on single-thread Node test

      // 2. HTTP Status Breakdown
      expect(metrics.statusCodes[201]).toBe(7500); // 4,000 IN + 1,000 Replay + 2,500 OUT
      expect(metrics.statusCodes[400]).toBe(500); // 500 Sequence errors
      expect(metrics.statusCodes[401]).toBe(250); // 250 Unauthenticated
      expect(metrics.statusCodes[403]).toBe(500); // 350 Cross-tenant IDOR + 150 Inactive
      expect(metrics.statusCodes[409]).toBe(750); // 750 Cooldown violations
      expect(metrics.statusCodes[422]).toBe(500); // 500 Geofence violations
      expect(metrics.statusCodes[500] || 0).toBe(0); // 0 Internal Server Errors / Zero Crashes

      // 3. Latency Percentiles
      expect(metrics.latency.p50).toBeLessThan(1000); // p50 < 1s
      expect(metrics.latency.p95).toBeLessThan(1500); // p95 < 1.5s
      expect(metrics.latency.p99).toBeLessThan(2000); // p99 < 2s

      // 4. Post-Test Relational Database Integrity
      expect(metrics.databaseIntegrity.totalAttendanceRecords).toBe(4000);
      expect(metrics.databaseIntegrity.totalAttendancePunches).toBe(6500);
      expect(metrics.databaseIntegrity.duplicatePunches).toBe(0);
      expect(metrics.databaseIntegrity.completedShiftsWithWorkMinutes).toBe(2500);
      expect(metrics.databaseIntegrity.openInPunches).toBe(1500);
      expect(metrics.databaseIntegrity.terminatedWorkerRecords).toBe(0);
      expect(metrics.databaseIntegrity.auditLogCount).toBe(6500);
      expect(metrics.databaseIntegrity.passed).toBe(true);
    },
    120000, // 2-minute timeout for 10,000 live requests
  );

  it("handles extreme single-worker concurrency race condition (50 simultaneous punches at the exact same millisecond)", async () => {
    // Pick employee #3000 who has already punched IN
    const emp = dataset.employees[2999];
    const timestamp = new Date(Date.now() + 7200000).toISOString(); // 2 hours later

    // Dispatch 50 simultaneous OUT punches for the SAME worker
    const promises = Array.from({ length: 50 }, (_, idx) => {
      const req = new Request("http://localhost/api/v1/attendance/punch", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${emp.token}`,
        },
        body: JSON.stringify({
          siteId: emp.siteId,
          punchType: "OUT",
          punchMethod: "GPS",
          latitude: emp.siteLat,
          longitude: emp.siteLng,
          clientTimestamp: timestamp,
          idempotencyKey: `simultaneous-race-${idx}`,
        }),
      });
      return worker.fetch(req, testEnv);
    });

    const responses = await Promise.all(promises);
    const statuses = responses.map((r) => r.status);

    const successCount = statuses.filter((s) => s === 201).length;
    const rejectedCount = statuses.filter((s) => s === 409 || s === 400).length;

    // Exactly 1 punch can succeed; all 49 concurrent attempts must be rejected by sequence or cooldown guards
    expect(successCount).toBe(1);
    expect(rejectedCount).toBe(49);
  });

  it("safely handles 50 concurrent idempotent retries with the exact same idempotencyKey", async () => {
    // Pick employee #3001
    const emp = dataset.employees[3000];
    const timestamp = new Date(Date.now() + 7200000).toISOString();
    const fixedIdempotencyKey = "strictly-unique-idemp-key-50-replays";

    // First punch to establish the record
    const initialReq = new Request("http://localhost/api/v1/attendance/punch", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${emp.token}`,
      },
      body: JSON.stringify({
        siteId: emp.siteId,
        punchType: "OUT",
        punchMethod: "GPS",
        latitude: emp.siteLat,
        longitude: emp.siteLng,
        clientTimestamp: timestamp,
        idempotencyKey: fixedIdempotencyKey,
      }),
    });
    const initialRes = await worker.fetch(initialReq, testEnv);
    expect(initialRes.status).toBe(201);

    // Now dispatch 50 concurrent retries with the SAME key
    const replayPromises = Array.from({ length: 50 }, () => {
      const req = new Request("http://localhost/api/v1/attendance/punch", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${emp.token}`,
        },
        body: JSON.stringify({
          siteId: emp.siteId,
          punchType: "OUT",
          punchMethod: "GPS",
          latitude: emp.siteLat,
          longitude: emp.siteLng,
          clientTimestamp: timestamp,
          idempotencyKey: fixedIdempotencyKey,
        }),
      });
      return worker.fetch(req, testEnv);
    });

    const replayResponses = await Promise.all(replayPromises);
    const replayStatuses = replayResponses.map((r) => r.status);

    // All 50 retries must succeed with 201 (idempotent replay)
    expect(replayStatuses.every((s) => s === 201)).toBe(true);

    // Verify database only has 1 record for this idempotency key
    const countStmt = d1.prepare(
      "SELECT COUNT(*) as cnt FROM attendance_punches WHERE idempotency_key = ?",
    );
    const countRes = await countStmt.bind(fixedIdempotencyKey).first<{ cnt: number }>();
    expect(countRes?.cnt).toBe(1);
  });

  it("verifies multi-tenant punch isolation under concurrent traffic across different client companies", async () => {
    // Client Company 1 and Client Company 2
    const client1Emp = dataset.employees[0];
    const client2Emp = dataset.employees.find(
      (e) => e.clientCompanyId !== client1Emp.clientCompanyId,
    )!;

    // Both workers punch at their respective sites concurrently
    const req1 = new Request("http://localhost/api/v1/attendance/punch", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${client1Emp.token}`,
      },
      body: JSON.stringify({
        siteId: client1Emp.siteId,
        punchType: "IN",
        punchMethod: "GPS",
        latitude: client1Emp.siteLat,
        longitude: client1Emp.siteLng,
        clientTimestamp: new Date().toISOString(),
        idempotencyKey: `tenant-test-emp1-${Date.now()}`,
      }),
    });

    const req2 = new Request("http://localhost/api/v1/attendance/punch", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${client2Emp.token}`,
      },
      body: JSON.stringify({
        siteId: client2Emp.siteId,
        punchType: "IN",
        punchMethod: "GPS",
        latitude: client2Emp.siteLat,
        longitude: client2Emp.siteLng,
        clientTimestamp: new Date().toISOString(),
        idempotencyKey: `tenant-test-emp2-${Date.now()}`,
      }),
    });

    // Employee 1 attempts to punch at Employee 2's site (should fail because not deployed to site 2)
    const reqCrossSite = new Request("http://localhost/api/v1/attendance/punch", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${client1Emp.token}`,
      },
      body: JSON.stringify({
        siteId: client2Emp.siteId,
        punchType: "IN",
        punchMethod: "GPS",
        latitude: client2Emp.siteLat,
        longitude: client2Emp.siteLng,
        clientTimestamp: new Date().toISOString(),
      }),
    });

    const [res1, res2, resCross] = await Promise.all([
      worker.fetch(req1, testEnv),
      worker.fetch(req2, testEnv),
      worker.fetch(reqCrossSite, testEnv),
    ]);

    expect(res1.status).toBe(201);
    expect(res2.status).toBe(201);
    expect(resCross.status).toBe(400); // Worker not deployed to site 2

    const crossBody = (await resCross.json()) as any;
    expect(crossBody.error.message).toContain("not deployed to the specified worksite");
  });
});
