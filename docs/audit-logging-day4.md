# VD Workforce ERP — Audit Logging Architecture (Day 4)

**Document Version:** 1.0.0  
**Effective Date:** 06 October 2026 (Day 4 of Approved 60-Day Plan)  
**Author:** Lead Software Architect & Senior Full-Stack Engineer  
**Status:** Approved & Implemented

---

## 1. Overview

The audit logging subsystem ensures complete non-repudiation, compliance traceability, and security forensic readiness for all mutations and sensitive operations in the VD Workforce platform.

Every security event and data state change is captured in the Cloudflare D1 `audit_logs` table, correlated with the API gateway's `X-Request-Id`.

---

## 2. Database Schema (Migration 0004)

The `audit_logs` table schema was updated via migration `0004_overjoyed_white_tiger.sql` to include `request_id` and `status`:

```sql
CREATE TABLE `audit_logs` (
  `id` text PRIMARY KEY NOT NULL,          -- UUID v4 audit record ID
  `actor_user_id` text,                    -- User UUID (NULL for system/unauthenticated events)
  `actor_role` text NOT NULL,              -- 'OPS', 'CLIENT', 'INSTITUTE', 'EMPLOYEE', 'SYSTEM'
  `client_company_id` text,                -- Scoped client ID for tenant auditing
  `entity_type` text NOT NULL,             -- 'AUTH', 'EMPLOYEE', 'DEPLOYMENT', 'ATTENDANCE', etc.
  `entity_id` text NOT NULL,               -- Target entity ID
  `action` text NOT NULL,                  -- 'LOGIN', 'LOGOUT', 'READ', 'CREATE', 'UPDATE', 'DELETE', etc.
  `before_state_json` text,                -- Sanitized JSON snapshot prior to mutation
  `after_state_json` text,                 -- Sanitized JSON snapshot after mutation
  `reason` text,                           -- Mandatory justification for sensitive changes
  `request_id` text,                       -- Correlated X-Request-Id
  `status` text DEFAULT 'SUCCESS' NOT NULL,-- 'SUCCESS', 'DENIED', 'FAILURE'
  `ip_address` text,                       -- Client IP from CF-Connecting-IP
  `user_agent` text,                       -- Browser / client user-agent string
  `created_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
  FOREIGN KEY (`actor_user_id`) REFERENCES `users`(`id`) ON DELETE SET NULL,
  FOREIGN KEY (`client_company_id`) REFERENCES `client_companies`(`id`) ON DELETE SET NULL
);

CREATE INDEX `idx_audit_entity` ON `audit_logs` (`entity_type`, `entity_id`);
CREATE INDEX `idx_audit_actor_created` ON `audit_logs` (`actor_user_id`, `created_at`);
CREATE INDEX `idx_audit_client` ON `audit_logs` (`client_company_id`);
CREATE INDEX `idx_audit_action` ON `audit_logs` (`action`);
CREATE INDEX `idx_audit_request_id` ON `audit_logs` (`request_id`);
```

---

## 3. Audited Operations on Day 4

The following operations are captured in the audit trail:

1. **Authentication Events**:
   - `LOGIN` (`SUCCESS`): Captures actor user ID, client company ID, IP, user agent, and request ID.
   - `LOGIN` (`FAILURE`): Captures attempted email identifier, failure reason, IP, user agent, and request ID.
   - `LOGOUT`: Captures session termination timestamp and user identity.
2. **Authorization Boundary Violations**:
   - `AUTH_DENIAL` (`DENIED`): Records attempts to breach tenant boundaries or manipulate object IDs (IDOR).
3. **Sensitive Scope Access**:
   - `READ` (`SUCCESS`): Controlled logging for sensitive data verification checks.

---

## 4. Cryptographic & Statutory PII Sanitization

Under no circumstances are secrets, plaintext credentials, or unmasked statutory identifiers written to `audit_logs`.

`sanitizeForAudit()` in `apps/api/src/services/audit.service.ts` recursively sanitizes all serialized payloads:

| Field Category       | Keys Matched                               | Sanitization Action            | Result Example     |
| :------------------- | :----------------------------------------- | :----------------------------- | :----------------- |
| **Passwords**        | `password`, `passwordHash`, `newPassword`  | Completely Redacted            | `"[REDACTED]"`     |
| **Tokens & Secrets** | `token`, `rawToken`, `tokenHash`, `secret` | Completely Redacted            | `"[REDACTED]"`     |
| **OTPs**             | `otp`, `code`                              | Completely Redacted            | `"[REDACTED]"`     |
| **Aadhaar**          | `aadhaar`, `aadhaarNumber`                 | Masked via `maskAadhaar()`     | `"XXXX-XXXX-1234"` |
| **PAN**              | `pan`, `panNumber`                         | Masked via `maskPan()`         | `"XXXXX1234F"`     |
| **Bank Account**     | `bankAccount`, `accountNumber`             | Masked via `maskBankAccount()` | `"XXXXXXXX1234"`   |

---

## 5. Non-Repudiation & Tamper Resistance

1. **Server-Derived Actor**: The `actor_user_id` and `actor_role` are strictly extracted from the verified session identity (`AuthContext`). Clients cannot supply or override the actor ID.
2. **Append-Only Immutability**: The system exposes zero `UPDATE` or `DELETE` endpoints for `audit_logs`.
3. **Restricted Query Access**: The audit query endpoint (`GET /api/v1/audit/logs`) requires both the `OPS` system role and the `audit.read` permission. Normal users (`CLIENT`, `EMPLOYEE`, `INSTITUTE`) receive an immediate HTTP 403 Forbidden.
