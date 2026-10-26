import { describe, it, expect, beforeEach } from "vitest";
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import { D1Database } from "@vd/database";
import worker, { Env } from "../apps/api/src/index";
import {
  renderNotificationTemplate,
  NOTIFICATION_TEMPLATES,
} from "@vd/shared";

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
              const row = stmt.get(...values) as any;
              if (!row) return null;
              if (colName) return row[colName];
              return row;
            },
            async run() {
              const stmt = syncDb.prepare(query);
              const info = stmt.run(...values);
              return { success: true, meta: { changes: info.changes } };
            },
            async raw() {
              const stmt = syncDb.prepare(query);
              stmt.setReturnArrays(true);
              const rows = stmt.all(...values) as any[];
              return rows;
            },
          };
        },
        async all() {
          const stmt = syncDb.prepare(query);
          const results = stmt.all();
          return { results, success: true };
        },
        async run() {
          const stmt = syncDb.prepare(query);
          const info = stmt.run();
          return { success: true, meta: { changes: info.changes } };
        },
        async raw() {
          const stmt = syncDb.prepare(query);
          stmt.setReturnArrays(true);
          const rows = stmt.all() as any[];
          return rows;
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

  return { syncDb, d1 };
}

describe("Day 53: Notification Engine (SMS, WhatsApp, Email Alerts)", () => {
  let syncDb: DatabaseSync;
  let d1: D1Database;
  let testEnv: Env;

  const TOKEN_OPS = "ops-user-token-secret-uuid";
  const TOKEN_CLIENT = "client-user-token-secret-uuid";
  const TOKEN_EMPLOYEE = "emp-token-secret-uuid";

  beforeEach(async () => {
    const setup = setupTestDb();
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

    // 1. Seed Roles
    syncDb.prepare("INSERT INTO roles (id, name, description) VALUES (?, ?, ?)").run("role_ops", "OPS", "Operations Super Admin");
    syncDb.prepare("INSERT INTO roles (id, name, description) VALUES (?, ?, ?)").run("role_client", "CLIENT", "Client User");
    syncDb.prepare("INSERT INTO roles (id, name, description) VALUES (?, ?, ?)").run("role_emp", "EMPLOYEE", "Worker");

    // 2. Seed Users
    syncDb.prepare("INSERT INTO users (id, role_id, email, phone, status) VALUES (?, ?, ?, ?, ?)").run("usr-ops", "role_ops", "ops@vdworkforce.com", "9800000001", "ACTIVE");
    syncDb.prepare("INSERT INTO users (id, role_id, email, phone, status) VALUES (?, ?, ?, ?, ?)").run("usr-client", "role_client", "client@example.com", "9800000002", "ACTIVE");
    syncDb.prepare("INSERT INTO users (id, role_id, email, phone, status) VALUES (?, ?, ?, ?, ?)").run("usr-emp", "role_emp", "worker@example.com", "9800000003", "ACTIVE");

    // 3. Seed User Sessions
    const cryptoMod = await import("../apps/api/src/utils/crypto");
    const hashOps = await cryptoMod.hashToken(TOKEN_OPS);
    const hashClient = await cryptoMod.hashToken(TOKEN_CLIENT);
    const hashEmp = await cryptoMod.hashToken(TOKEN_EMPLOYEE);

    const expiresAt = new Date(Date.now() + 86400000).toISOString();
    syncDb.prepare("INSERT INTO user_sessions (id, user_id, token_hash, expires_at) VALUES (?, ?, ?, ?)").run("sess-ops", "usr-ops", hashOps, expiresAt);
    syncDb.prepare("INSERT INTO user_sessions (id, user_id, token_hash, expires_at) VALUES (?, ?, ?, ?)").run("sess-client", "usr-client", hashClient, expiresAt);
    syncDb.prepare("INSERT INTO user_sessions (id, user_id, token_hash, expires_at) VALUES (?, ?, ?, ?)").run("sess-emp", "usr-emp", hashEmp, expiresAt);
  });

  describe("Template Catalog & Interpolation Engine", () => {
    it("interpolates template variables correctly into the message body", () => {
      const template = NOTIFICATION_TEMPLATES.DEPLOYMENT_ASSIGNED.templateText;
      const rendered = renderNotificationTemplate(template, {
        employeeName: "Amit Kumar",
        siteName: "Tata Motors Plant",
        startDate: "2026-11-01",
        shiftName: "Morning Shift (06:00-14:00)",
      });

      expect(rendered).toBe(
        "Hello Amit Kumar, you have been deployed to Tata Motors Plant starting 2026-11-01 for shift Morning Shift (06:00-14:00). Check your VD Workforce mobile app for details.",
      );
    });

    it("interpolates payslip generation template with Rupees formatting", () => {
      const template = NOTIFICATION_TEMPLATES.PAYSLIP_GENERATED.templateText;
      const rendered = renderNotificationTemplate(template, {
        employeeName: "Rohan Sharma",
        periodMonth: "10",
        periodYear: "2026",
        netPay: "22,887.50",
      });

      expect(rendered).toBe(
        "Dear Rohan Sharma, your payslip for 10/2026 is now available in the employee portal. Net take-home: ₹22,887.50.",
      );
    });

    it("retains missing placeholders without throwing errors", () => {
      const template = "Hello {name}, your code is {otp}";
      const rendered = renderNotificationTemplate(template, { name: "Sunil" });
      expect(rendered).toBe("Hello Sunil, your code is {otp}");
    });
  });

  describe("On-Demand Dispatch API (POST /api/v1/notifications/send)", () => {
    it("dispatches SMS notification and logs delivery successfully", async () => {
      const req = new Request("http://localhost/api/v1/notifications/send", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${TOKEN_OPS}`,
        },
        body: JSON.stringify({
          recipient: "+919876543210",
          channel: "SMS",
          templateId: "OTP_LOGIN",
          payload: { otp: "839201" },
        }),
      });

      const res = await worker.fetch(req, testEnv);
      expect(res.status).toBe(201);
      const json = await res.json() as any;

      expect(json.success).toBe(true);
      expect(json.data.recipient).toBe("+919876543210");
      expect(json.data.channel).toBe("SMS");
      expect(json.data.templateId).toBe("OTP_LOGIN");
      expect(json.data.status).toBe("DELIVERED");
      expect(json.data.renderedMessage).toContain("839201");
      expect(json.data.providerMessageId).toBeDefined();

      // Verify stored in DB
      const dbRow = syncDb.prepare("SELECT * FROM notification_logs WHERE id = ?").get(json.data.id) as any;
      expect(dbRow).toBeDefined();
      expect(dbRow.recipient).toBe("+919876543210");
      expect(dbRow.status).toBe("DELIVERED");

      // Verify audit log
      const auditLog = syncDb.prepare("SELECT * FROM audit_logs WHERE action = 'NOTIFICATION_DISPATCHED'").get() as any;
      expect(auditLog).toBeDefined();
      expect(auditLog.entity_id).toBe(json.data.id);
    });

    it("dispatches WhatsApp notification for deployment assignment", async () => {
      const req = new Request("http://localhost/api/v1/notifications/send", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${TOKEN_OPS}`,
        },
        body: JSON.stringify({
          recipient: "+919811122233",
          channel: "WHATSAPP",
          templateId: "DEPLOYMENT_ASSIGNED",
          payload: {
            employeeName: "Rohan Sharma",
            siteName: "Tata Motors Pune",
            startDate: "2026-11-01",
            shiftName: "General Shift",
          },
        }),
      });

      const res = await worker.fetch(req, testEnv);
      expect(res.status).toBe(201);
      const json = await res.json() as any;
      expect(json.data.channel).toBe("WHATSAPP");
      expect(json.data.status).toBe("DELIVERED");
      expect(json.data.renderedMessage).toContain("Rohan Sharma");
      expect(json.data.renderedMessage).toContain("Tata Motors Pune");
    });

    it("prevents rapid double-sending within 60 seconds (deduplication check)", async () => {
      const payload = {
        recipient: "+919876543210",
        channel: "SMS",
        templateId: "OTP_LOGIN",
        payload: { otp: "555444" },
      };

      const req1 = new Request("http://localhost/api/v1/notifications/send", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${TOKEN_OPS}` },
        body: JSON.stringify(payload),
      });
      const res1 = await worker.fetch(req1, testEnv);
      const json1 = await res1.json() as any;

      const req2 = new Request("http://localhost/api/v1/notifications/send", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${TOKEN_OPS}` },
        body: JSON.stringify(payload),
      });
      const res2 = await worker.fetch(req2, testEnv);
      const json2 = await res2.json() as any;

      // Deduplication returns the existing log ID rather than dispatching a duplicate
      expect(json2.data.id).toBe(json1.data.id);

      const count = syncDb.prepare("SELECT count(*) as c FROM notification_logs WHERE recipient = ?").get("+919876543210") as any;
      expect(count.c).toBe(1);
    });

    it("captures provider delivery failures gracefully without crashing", async () => {
      const req = new Request("http://localhost/api/v1/notifications/send", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${TOKEN_OPS}`,
        },
        body: JSON.stringify({
          recipient: "+91999999fail",
          channel: "SMS",
          templateId: "OTP_LOGIN",
          payload: { otp: "111222" },
        }),
      });

      const res = await worker.fetch(req, testEnv);
      expect(res.status).toBe(201);
      const json = await res.json() as any;

      expect(json.data.status).toBe("FAILED");
      expect(json.data.errorMessage).toContain("Simulated gateway failure");

      const dbRow = syncDb.prepare("SELECT * FROM notification_logs WHERE id = ?").get(json.data.id) as any;
      expect(dbRow.status).toBe("FAILED");
      expect(dbRow.error_message).toContain("Simulated gateway failure");
    });

    it("rejects unauthorized non-OPS roles with 403 Forbidden", async () => {
      const clientReq = new Request("http://localhost/api/v1/notifications/send", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${TOKEN_CLIENT}` },
        body: JSON.stringify({
          recipient: "+919876543210",
          channel: "SMS",
          templateId: "OTP_LOGIN",
          payload: { otp: "123456" },
        }),
      });
      const clientRes = await worker.fetch(clientReq, testEnv);
      expect(clientRes.status).toBe(403);

      const empReq = new Request("http://localhost/api/v1/notifications/send", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${TOKEN_EMPLOYEE}` },
        body: JSON.stringify({
          recipient: "+919876543210",
          channel: "SMS",
          templateId: "OTP_LOGIN",
          payload: { otp: "123456" },
        }),
      });
      const empRes = await worker.fetch(empReq, testEnv);
      expect(empRes.status).toBe(403);
    });

    it("validates channel support for the specified template", async () => {
      const req = new Request("http://localhost/api/v1/notifications/send", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${TOKEN_OPS}` },
        body: JSON.stringify({
          recipient: "compliance@example.com",
          channel: "SMS", // COMPLIANCE_REMINDER only supports EMAIL and WHATSAPP
          templateId: "COMPLIANCE_REMINDER",
          payload: { periodMonth: "10", periodYear: "2026", dueDate: "2026-11-15" },
        }),
      });

      const res = await worker.fetch(req, testEnv);
      expect(res.status).toBe(400);
      const json = await res.json() as any;
      expect(json.error.message).toContain("is not supported for template");
    });
  });

  describe("Notification Logs Query API (GET /api/v1/notifications/logs)", () => {
    beforeEach(() => {
      syncDb.prepare(`
        INSERT INTO notification_logs (id, recipient, channel, template_id, rendered_message, status, provider, sent_at)
        VALUES
          ('log-1', '+919800000001', 'SMS', 'OTP_LOGIN', 'OTP 1', 'DELIVERED', 'MOCK', '2026-10-25 10:00:00'),
          ('log-2', '+919800000002', 'WHATSAPP', 'DEPLOYMENT_ASSIGNED', 'Assigned', 'DELIVERED', 'MOCK', '2026-10-25 11:00:00'),
          ('log-3', '+919800000003', 'SMS', 'OTP_LOGIN', 'OTP 3', 'FAILED', 'MOCK', '2026-10-25 12:00:00')
      `).run();
    });

    it("lists notification logs for OPS user with pagination", async () => {
      const req = new Request("http://localhost/api/v1/notifications/logs?limit=10&offset=0", {
        method: "GET",
        headers: { Authorization: `Bearer ${TOKEN_OPS}` },
      });

      const res = await worker.fetch(req, testEnv);
      expect(res.status).toBe(200);
      const json = await res.json() as any;

      expect(json.success).toBe(true);
      expect(json.data.total).toBe(3);
      expect(json.data.items.length).toBe(3);
    });

    it("filters notification logs by channel and status", async () => {
      const req = new Request("http://localhost/api/v1/notifications/logs?channel=SMS&status=FAILED", {
        method: "GET",
        headers: { Authorization: `Bearer ${TOKEN_OPS}` },
      });

      const res = await worker.fetch(req, testEnv);
      expect(res.status).toBe(200);
      const json = await res.json() as any;

      expect(json.data.total).toBe(1);
      expect(json.data.items[0].id).toBe("log-3");
      expect(json.data.items[0].channel).toBe("SMS");
      expect(json.data.items[0].status).toBe("FAILED");
    });

    it("rejects non-OPS users from querying notification logs", async () => {
      const req = new Request("http://localhost/api/v1/notifications/logs", {
        method: "GET",
        headers: { Authorization: `Bearer ${TOKEN_CLIENT}` },
      });

      const res = await worker.fetch(req, testEnv);
      expect(res.status).toBe(403);
    });
  });
});
