import { sqliteTable, text, index } from "drizzle-orm/sqlite-core";
import { sql } from "drizzle-orm";
import { users } from "./users";
import { clientCompanies } from "./clients";

export const auditLogs = sqliteTable(
  "audit_logs",
  {
    id: text("id").primaryKey(), // UUID v4
    actorUserId: text("actor_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    actorRole: text("actor_role").notNull(), // 'OPS', 'CLIENT', 'INSTITUTE', 'EMPLOYEE', 'SYSTEM'
    clientCompanyId: text("client_company_id").references(
      () => clientCompanies.id,
      {
        onDelete: "set null",
      },
    ), // Scoped tenant ID for client actions
    entityType: text("entity_type").notNull(), // 'EMPLOYEE', 'DEPLOYMENT', 'ATTENDANCE', 'PAYROLL', 'INVOICE', 'DOCUMENT', etc.
    entityId: text("entity_id").notNull(), // Target entity UUID
    action: text("action").notNull(), // 'CREATE', 'UPDATE', 'DELETE', 'STATUS_CHANGE', 'CORRECTION', 'LOCK'
    beforeStateJson: text("before_state_json"), // Sanitized JSON snapshot (MUST NEVER contain unmasked Aadhaar/PAN/Bank)
    afterStateJson: text("after_state_json"), // Sanitized JSON snapshot
    reason: text("reason"), // Mandatory for attendance corrections and payroll adjustments
    requestId: text("request_id"), // Correlated X-Request-Id from API gateway
    status: text("status").notNull().default("SUCCESS"), // 'SUCCESS', 'DENIED', 'FAILURE'
    ipAddress: text("ip_address"), // Cloudflare client IP
    userAgent: text("user_agent"), // Client user agent
    createdAt: text("created_at")
      .notNull()
      .default(sql`(CURRENT_TIMESTAMP)`),
  },
  (table) => [
    index("idx_audit_entity").on(table.entityType, table.entityId),
    index("idx_audit_actor_created").on(table.actorUserId, table.createdAt),
    index("idx_audit_client").on(table.clientCompanyId),
    index("idx_audit_action").on(table.action),
    index("idx_audit_request_id").on(table.requestId),
  ],
);

export type AuditLog = typeof auditLogs.$inferSelect;
export type NewAuditLog = typeof auditLogs.$inferInsert;
