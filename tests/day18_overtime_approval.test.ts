import { describe, it, expect, beforeEach } from "vitest";
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import { D1Database } from "@vd/database";
import { SystemRole } from "@vd/shared";
import worker, {
  hashToken,
  Env,
} from "../apps/api/src/index";
import {
  renderOvertimeApprovalModal,
  renderOvertimeRejectionModal,
  renderBatchOvertimeApprovalModal,
  renderOvertimeManagementView,
} from "../apps/web/src/components/overtime";

/**
 * Creates an in-memory SQLite database initialized with all migrations up to Day 18 (0012).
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

describe("Day 18: Overtime Approval Workflow (Client Supervisor & Ops Queues)", () => {
  let syncDb: DatabaseSync;
  let d1: D1Database;
  let env: Env;

  // Session Tokens
  const opsToken = "ops-ot-admin-token-secret-uuid";
  const clientAToken = "client-a-manager-token-uuid";
  const clientBToken = "client-b-manager-token-uuid";
  const employeeToken = "field-worker-session-token-uuid";

  // IDs
  const clientAId = "00000000-0000-4000-8000-000000000101";
  const clientBId = "00000000-0000-4000-8000-000000000102";
  const siteA1Id = "00000000-0000-4000-8000-000000000201";
  const empActiveId = "00000000-0000-4000-8000-000000000401";
  const deploymentAId = "00000000-0000-4000-8000-000000000501";
  const otRequestA1Id = "00000000-0000-4000-8000-000000000701";
  const otRequestA2Id = "00000000-0000-4000-8000-000000000702";
  const otRequestB1Id = "00000000-0000-4000-8000-000000000703";

  beforeEach(async () => {
    const dbSetup = setupTestDb();
    syncDb = dbSetup.syncDb;
    d1 = dbSetup.d1;

    env = {
      DB: d1,
      ENVIRONMENT: "development",
      API_VERSION: "v1",
    };

    // 1. Roles
    syncDb.exec(`
      INSERT INTO roles (id, name, description) VALUES
      ('role-ops', 'OPS', 'Operations Admin'),
      ('role-client', 'CLIENT', 'Client Representative'),
      ('role-employee', 'EMPLOYEE', 'Field Worker');
    `);

    // 2. Clients
    syncDb.exec(`
      INSERT INTO client_companies (id, company_name, billing_address, billing_rate_paise, status) VALUES
      ('${clientAId}', 'Tata Precision Ltd', 'Sanand Industrial Estate', 2850000, 'ACTIVE'),
      ('${clientBId}', 'Bajaj Automotive', 'Chakan MIDC Phase 3', 2400000, 'ACTIVE');
    `);

    // 3. Users
    syncDb.exec(`
      INSERT INTO users (id, email, phone, password_hash, role_id, client_company_id, status) VALUES
      ('usr-ops', 'ops.admin@vdworkforce.com', '9876543210', 'hash', 'role-ops', NULL, 'ACTIVE'),
      ('usr-client-a', 'manager@client-a.com', '9876543211', 'hash', 'role-client', '${clientAId}', 'ACTIVE'),
      ('usr-client-b', 'manager@client-b.com', '9876543212', 'hash', 'role-client', '${clientBId}', 'ACTIVE'),
      ('usr-emp', 'worker@field.com', '9876543213', 'hash', 'role-employee', NULL, 'ACTIVE');
    `);

    // 4. Sessions
    const opsHash = await hashToken(opsToken);
    const clientAHash = await hashToken(clientAToken);
    const clientBHash = await hashToken(clientBToken);
    const employeeHash = await hashToken(employeeToken);

    syncDb.exec(`
      INSERT INTO user_sessions (id, user_id, token_hash, expires_at) VALUES
      ('sess-ops', 'usr-ops', '${opsHash}', '2030-01-01T00:00:00Z'),
      ('sess-client-a', 'usr-client-a', '${clientAHash}', '2030-01-01T00:00:00Z'),
      ('sess-client-b', 'usr-client-b', '${clientBHash}', '2030-01-01T00:00:00Z'),
      ('sess-emp', 'usr-emp', '${employeeHash}', '2030-01-01T00:00:00Z');
    `);

    // 5. Sites
    syncDb.exec(`
      INSERT INTO sites (id, client_company_id, site_name, site_code, geofence_radius_meters, punch_policy, status) VALUES
      ('${siteA1Id}', '${clientAId}', 'Sanand Machine Plant 1', 'TATA-SND-01', 300, 'GPS', 'ACTIVE');
    `);

    // 6. Employees
    syncDb.exec(`
      INSERT INTO employees (id, employee_code, full_name, phone, trade, experience_years, employment_status) VALUES
      ('${empActiveId}', 'VDWF-2026-0042', 'Anand Verma', '9876543210', 'CNC Operator', 4, 'ACTIVE');
    `);

    // 7. Deployments
    syncDb.exec(`
      INSERT INTO deployments (id, employee_id, client_company_id, site_id, start_date, billing_rate_paise, billing_cycle, trade, status) VALUES
      ('${deploymentAId}', '${empActiveId}', '${clientAId}', '${siteA1Id}', '2026-01-01', 2850000, 'MONTHLY', 'CNC Operator', 'ACTIVE');
    `);

    // 8. Overtime Requests (Seed PENDING records)
    syncDb.exec(`
      INSERT INTO overtime_requests (id, employee_id, deployment_id, client_company_id, site_id, overtime_date, ot_minutes, ot_hours, hourly_rate_paise, rate_multiplier, estimated_pay_paise, status) VALUES
      ('${otRequestA1Id}', '${empActiveId}', '${deploymentAId}', '${clientAId}', '${siteA1Id}', '2026-10-15', 150, 2.5, 13702, 2.0, 68510, 'PENDING'),
      ('${otRequestA2Id}', '${empActiveId}', '${deploymentAId}', '${clientAId}', '${siteA1Id}', '2026-10-16', 120, 2.0, 13702, 2.0, 54808, 'PENDING'),
      ('${otRequestB1Id}', '${empActiveId}', NULL, '${clientBId}', NULL, '2026-10-15', 180, 3.0, 12000, 2.0, 72000, 'PENDING');
    `);
  });

  // ============================================================================
  // 1. SINGLE APPROVAL WORKFLOW
  // ============================================================================

  describe("1. Single Overtime Approval Workflow", () => {
    it("1.1 Operations Administrator approves pending overtime request", async () => {
      const req = new Request(`http://localhost/api/v1/overtime/${otRequestA1Id}/approve`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${opsToken}`,
        },
        body: JSON.stringify({
          notes: "Approved by Ops after biometric audit verification",
        }),
      });

      const res = await worker.fetch(req, env);
      expect(res.status).toBe(200);

      const json = (await res.json()) as any;
      expect(json.success).toBe(true);
      expect(json.data.status).toBe("APPROVED");
      expect(json.data.approvedByUserId).toBe("usr-ops");
      expect(json.data.approvalChannel).toBe("OPS");
      expect(json.data.notes).toBe("Approved by Ops after biometric audit verification");

      // Verify audit log recorded
      const audit = syncDb
        .prepare("SELECT * FROM audit_logs WHERE entity_id = ? AND action = 'OVERTIME_APPROVED'")
        .get(otRequestA1Id) as any;
      expect(audit).toBeDefined();
      expect(audit.actor_role).toBe("OPS");
    });

    it("1.2 Client Supervisor approves overtime within their own corporate scope", async () => {
      const req = new Request(`http://localhost/api/v1/overtime/${otRequestA2Id}/approve`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${clientAToken}`,
        },
        body: JSON.stringify({
          notes: "Verified by Plant HR Supervisor Rajesh Malhotra",
        }),
      });

      const res = await worker.fetch(req, env);
      expect(res.status).toBe(200);

      const json = (await res.json()) as any;
      expect(json.success).toBe(true);
      expect(json.data.status).toBe("APPROVED");
      expect(json.data.approvedByUserId).toBe("usr-client-a");
      expect(json.data.approvalChannel).toBe("CLIENT");

      // Verify audit log
      const audit = syncDb
        .prepare("SELECT * FROM audit_logs WHERE entity_id = ? AND action = 'OVERTIME_APPROVED'")
        .get(otRequestA2Id) as any;
      expect(audit.actor_role).toBe("CLIENT");
      expect(audit.client_company_id).toBe(clientAId);
    });

    it("1.3 Approver adjusts verified overtime hours, updating integer paise pay", async () => {
      // Original: 2.5 hrs @ 13702 paise * 2.0x = 68510 paise
      // Supervisor adjusts verified duration to 2.0 hrs -> 2.0 * 13702 * 2.0 = 54808 paise
      const req = new Request(`http://localhost/api/v1/overtime/${otRequestA1Id}/approve`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${clientAToken}`,
        },
        body: JSON.stringify({
          verifiedOtHours: 2.0,
          notes: "Adjusted 30m break on shift extension",
        }),
      });

      const res = await worker.fetch(req, env);
      expect(res.status).toBe(200);

      const json = (await res.json()) as any;
      expect(json.data.otHours).toBe(2.0);
      expect(json.data.otMinutes).toBe(120);
      expect(json.data.estimatedPayPaise).toBe(54808);
      expect(Number.isInteger(json.data.estimatedPayPaise)).toBe(true);
    });
  });

  // ============================================================================
  // 2. OVERTIME REJECTION WORKFLOW
  // ============================================================================

  describe("2. Overtime Rejection Workflow", () => {
    it("2.1 Rejects overtime request with mandatory rejection reason", async () => {
      const req = new Request(`http://localhost/api/v1/overtime/${otRequestA1Id}/reject`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${clientAToken}`,
        },
        body: JSON.stringify({
          rejectionReason: "Unauthorized post-shift stay on machine shop floor without supervisor permit.",
        }),
      });

      const res = await worker.fetch(req, env);
      expect(res.status).toBe(200);

      const json = (await res.json()) as any;
      expect(json.success).toBe(true);
      expect(json.data.status).toBe("REJECTED");
      expect(json.data.rejectionReason).toContain("Unauthorized post-shift stay");
      expect(json.data.approvedByUserId).toBe("usr-client-a");

      // Verify DB row
      const row = syncDb.prepare("SELECT status, rejection_reason FROM overtime_requests WHERE id = ?").get(otRequestA1Id) as any;
      expect(row.status).toBe("REJECTED");
      expect(row.rejection_reason).toContain("Unauthorized");
    });

    it("2.2 Rejects rejection attempt missing mandatory reason with HTTP 400", async () => {
      const req = new Request(`http://localhost/api/v1/overtime/${otRequestA1Id}/reject`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${clientAToken}`,
        },
        body: JSON.stringify({}),
      });

      const res = await worker.fetch(req, env);
      expect(res.status).toBe(400);

      const json = (await res.json()) as any;
      expect(json.success).toBe(false);
      expect(json.error.message).toContain("Rejection reason is mandatory");
    });

    it("2.3 Terminal status defense: Cannot approve already rejected request", async () => {
      // First reject the request
      const rejectReq = new Request(`http://localhost/api/v1/overtime/${otRequestA1Id}/reject`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${opsToken}`,
        },
        body: JSON.stringify({ rejectionReason: "Invalid punch interval" }),
      });
      await worker.fetch(rejectReq, env);

      // Now attempt to approve it directly
      const approveReq = new Request(`http://localhost/api/v1/overtime/${otRequestA1Id}/approve`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${opsToken}`,
        },
        body: JSON.stringify({ notes: "Attempt to override rejection" }),
      });
      const res = await worker.fetch(approveReq, env);
      expect(res.status).toBe(400);

      const json = (await res.json()) as any;
      expect(json.success).toBe(false);
      expect(json.error.message).toContain("rejected overtime request");
    });
  });

  // ============================================================================
  // 3. BATCH APPROVAL FLOW
  // ============================================================================

  describe("3. Batch Overtime Approval Flow", () => {
    it("3.1 Batch approves multiple pending overtime requests in one operation", async () => {
      const req = new Request("http://localhost/api/v1/overtime/batch-approve", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${clientAToken}`,
        },
        body: JSON.stringify({
          requestIds: [otRequestA1Id, otRequestA2Id],
          notes: "Batch sign-off for week ending 16 Oct 2026",
        }),
      });

      const res = await worker.fetch(req, env);
      expect(res.status).toBe(200);

      const json = (await res.json()) as any;
      expect(json.success).toBe(true);
      expect(json.data.approvedCount).toBe(2);
      expect(json.data.requestIds).toEqual([otRequestA1Id, otRequestA2Id]);

      // Verify both records updated in database
      const rows = syncDb
        .prepare("SELECT id, status, approval_channel FROM overtime_requests WHERE id IN (?, ?)")
        .all(otRequestA1Id, otRequestA2Id) as any[];
      expect(rows.every((r) => r.status === "APPROVED")).toBe(true);
      expect(rows.every((r) => r.approval_channel === "CLIENT")).toBe(true);

      // Verify audit log recorded
      const audit = syncDb
        .prepare("SELECT * FROM audit_logs WHERE action = 'OVERTIME_BATCH_APPROVED'")
        .get() as any;
      expect(audit).toBeDefined();
    });

    it("3.2 Rejects batch approval with empty request IDs array", async () => {
      const req = new Request("http://localhost/api/v1/overtime/batch-approve", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${opsToken}`,
        },
        body: JSON.stringify({
          requestIds: [],
        }),
      });

      const res = await worker.fetch(req, env);
      expect(res.status).toBe(400);
    });
  });

  // ============================================================================
  // 4. MULTI-TENANT ISOLATION & CROSS-CLIENT SECURITY DEFENSE
  // ============================================================================

  describe("4. Multi-Tenant Cross-Client Security Defense", () => {
    it("4.1 Client A cannot approve Client B's overtime request", async () => {
      const req = new Request(`http://localhost/api/v1/overtime/${otRequestB1Id}/approve`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${clientAToken}`,
        },
        body: JSON.stringify({ notes: "Malicious approval attempt" }),
      });

      const res = await worker.fetch(req, env);
      expect(res.status).toBe(403);

      const json = (await res.json()) as any;
      expect(json.success).toBe(false);
      expect(json.error.message).toContain("another client's workers");
    });

    it("4.2 Client A cannot reject Client B's overtime request", async () => {
      const req = new Request(`http://localhost/api/v1/overtime/${otRequestB1Id}/reject`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${clientAToken}`,
        },
        body: JSON.stringify({ rejectionReason: "Malicious rejection attempt" }),
      });

      const res = await worker.fetch(req, env);
      expect(res.status).toBe(403);
    });

    it("4.3 Client A batch approval containing Client B's request fails with 403", async () => {
      const req = new Request("http://localhost/api/v1/overtime/batch-approve", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${clientAToken}`,
        },
        body: JSON.stringify({
          requestIds: [otRequestA1Id, otRequestB1Id], // Cross-tenant mix
        }),
      });

      const res = await worker.fetch(req, env);
      expect(res.status).toBe(403);

      const json = (await res.json()) as any;
      expect(json.error.message).toContain("Cross-tenant violation");
    });

    it("4.4 Dedicated Client Portal route (/api/v1/client/overtime) strictly scopes to caller tenant", async () => {
      const req = new Request("http://localhost/api/v1/client/overtime", {
        method: "GET",
        headers: {
          Authorization: `Bearer ${clientAToken}`,
        },
      });

      const res = await worker.fetch(req, env);
      expect(res.status).toBe(200);

      const json = (await res.json()) as any;
      expect(json.success).toBe(true);
      expect(json.data.overtimeRequests.length).toBe(2);
      expect(json.data.overtimeRequests.every((r: any) => r.clientCompanyId === clientAId)).toBe(true);
    });
  });

  // ============================================================================
  // 5. ROLE-BASED ACCESS CONTROL (RBAC) DEFENSE
  // ============================================================================

  describe("5. Role-Based Access Control Defense", () => {
    it("5.1 Rejects unauthenticated request with HTTP 401", async () => {
      const req = new Request(`http://localhost/api/v1/overtime/${otRequestA1Id}/approve`, {
        method: "POST",
      });
      const res = await worker.fetch(req, env);
      expect(res.status).toBe(401);
    });

    it("5.2 Rejects field employee attempting to approve overtime with HTTP 403", async () => {
      const req = new Request(`http://localhost/api/v1/overtime/${otRequestA1Id}/approve`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${employeeToken}`,
        },
        body: JSON.stringify({ notes: "Unauthorized self-approval" }),
      });

      const res = await worker.fetch(req, env);
      expect(res.status).toBe(403);
    });
  });

  // ============================================================================
  // 6. WEB UI APPROVAL MODAL RENDERING TESTS
  // ============================================================================

  describe("6. Web UI Modal Component Rendering", () => {
    it("6.1 Renders Overtime Approval Modal with verified hours and notes input", () => {
      const html = renderOvertimeApprovalModal();
      expect(html).toContain("Approve Overtime Claim");
      expect(html).toContain("Verified Overtime Hours");
      expect(html).toContain("Confirm & Sign-Off OT");
    });

    it("6.2 Renders Overtime Rejection Modal requiring mandatory reason", () => {
      const html = renderOvertimeRejectionModal();
      expect(html).toContain("Reject Overtime Claim");
      expect(html).toContain("Mandatory Rejection Reason");
      expect(html).toContain("Confirm Rejection");
    });

    it("6.3 Renders Batch Overtime Approval Modal with bulk sign-off recap", () => {
      const html = renderBatchOvertimeApprovalModal();
      expect(html).toContain("Batch Approve Verified Overtime");
      expect(html).toContain("Bulk Overtime Verification");
      expect(html).toContain("Sign Off All Verified OT");
    });

    it("6.4 Client view in renderOvertimeManagementView hides Ops-only calculation trigger", () => {
      const clientContext = {
        user: {
          id: "usr-client-a",
          roleId: "role-client",
          roleName: SystemRole.CLIENT,
          clientCompanyId: clientAId,
          instituteId: null,
          employeeId: null,
          email: "manager@client-a.com",
          phone: "9876543211",
          status: "ACTIVE" as const,
          lastLoginAt: null,
          createdAt: "2026-10-01T00:00:00Z",
        },
        role: SystemRole.CLIENT,
        token: clientAToken,
        isAuthenticated: true,
        isLoading: false,
        error: null,
        activePath: "/client/overtime",
      };

      const html = renderOvertimeManagementView(clientContext, {
        overtimeRequests: [],
        total: 0,
        page: 1,
        limit: 10,
      });

      expect(html).toContain("Corporate Overtime Approval Inbox");
      expect(html).not.toContain("⏱️ Calculate Overtime"); // Ops-only calculation button is hidden for Client
      expect(html).toContain("⚡ Approve Verified OT");
    });
  });
});
