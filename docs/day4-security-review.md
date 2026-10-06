# VD Workforce ERP — Day 4 Security Review & Attack Simulation

**Document Version:** 1.0.0  
**Effective Date:** 06 October 2026 (Day 4 of Approved 60-Day Plan)  
**Author:** Lead Software Architect & Senior Full-Stack Engineer  
**Status:** Approved & Implemented

---

## 1. Threat Modeling & Scope

Day 4 addresses the authorization and isolation boundaries of the VD Workforce ERP. The primary threat vectors analyzed:

1. **Broken Object Level Authorization (BOLA / IDOR)**: Accessing resources of other tenants or workers by changing IDs in requests.
2. **Horizontal Privilege Escalation (Tenant Boundary Escape)**: Bypassing client-level data boundaries via query string or header tampering.
3. **Vertical Privilege Escalation**: Regular client or employee users invoking administrative OPS endpoints.
4. **Audit Log Tampering & Spoofing**: Impersonating other actors or modifying the audit trail.
5. **PII and Secret Leakage in Logs**: Accidental logging of authentication tokens, password hashes, or unmasked statutory identifiers.

---

## 2. Attack Simulations & Mitigations Matrix

| Attack Scenario                 | Technique Simulated                                    | Server Defense                                                                     | Result                      |
| :------------------------------ | :----------------------------------------------------- | :--------------------------------------------------------------------------------- | :-------------------------- |
| **BOLA / IDOR on Workers**      | Client A requests Employee 2 (contracted to Client B)  | `enforceEmployeeAccess()` checks `deployments` table for linkage to Client A       | **BLOCKED (403 Forbidden)** |
| **BOLA / IDOR on Deployments**  | Client A requests `dep-2` (Client B's deployment)      | `enforceResourceAccess()` checks `deployments.client_company_id = Client A`        | **BLOCKED (403 Forbidden)** |
| **BOLA / IDOR on Invoices**     | Client A requests `inv-b` (Client B's invoice)         | `enforceResourceAccess()` checks `invoices.client_company_id = Client A`           | **BLOCKED (403 Forbidden)** |
| **BOLA / IDOR on Compliance**   | Client A requests `comp-rec-b` (Client B's PF challan) | `enforceResourceAccess()` checks `compliance_records.client_company_id = Client A` | **BLOCKED (403 Forbidden)** |
| **BOLA / IDOR on Attendance**   | Client A requests `att-b` (Client B's attendance)      | Joins `deployments` to verify `deployments.client_company_id = Client A`           | **BLOCKED (403 Forbidden)** |
| **Tenant Parameter Tampering**  | Client A passes `?clientCompanyId=comp-client-b`       | `enforceClientScope()` detects mismatch with authenticated session                 | **BLOCKED (403 Forbidden)** |
| **Vertical Role Escalation**    | Client A calls `GET /api/v1/audit/logs`                | `requireRole(OPS)` and `requirePermission(audit.read)`                             | **BLOCKED (403 Forbidden)** |
| **Employee Horizontal Escape**  | Worker 1 requests Worker 2 profile                     | `verifyEmployeeSelfAccess()` checks `resourceId === authContext.employeeId`        | **BLOCKED (403 Forbidden)** |
| **Institute Horizontal Escape** | Institute A requests Institute B campus drive          | `enforceResourceAccess()` checks `campus_drives.institute_id = Institute A`        | **BLOCKED (403 Forbidden)** |
| **Audit Actor Impersonation**   | Request body contains forged `actorUserId`             | `AuditService` pulls actor strictly from server-validated `AuthContext`            | **IGNORED / PROTECTED**     |
| **Credential Leakage in Audit** | Mutation payload contains password or token            | `sanitizeForAudit()` redacts passwords and tokens                                  | **SANITIZED ([REDACTED])**  |
| **Statutory PII in Audit**      | Mutation payload contains Aadhaar or PAN               | `sanitizeForAudit()` masks values via `maskAadhaar()` & `maskPan()`                | **MASKED (XXXX-XXXX-1234)** |

---

## 3. Detailed Attack Walkthroughs

### 3.1 IDOR Attack on Employee Roster

- **Context:** An attacker authenticated as a representative of Client A observes that employee IDs are sequential or UUIDs.
- **Attack:** The attacker crafts an HTTP request targeting `EMP-002` (a welder assigned to Client B):
  ```http
  GET /api/v1/scopes/access-check?resourceType=EMPLOYEE&resourceId=emp-002
  Authorization: Bearer <client_a_token>
  ```
- **Execution:**
  1. The server authenticates the token and resolves `AuthContext`: `role = CLIENT`, `clientCompanyId = comp-client-a`.
  2. The server executes `ScopeService.verifyClientEmployeeAccess()`:
     ```sql
     SELECT 1 FROM deployments
     WHERE client_company_id = 'comp-client-a' AND employee_id = 'emp-002'
     LIMIT 1;
     ```
  3. No record exists because Employee 2 is contracted to Client B.
  4. The server throws `ForbiddenError("Access denied: Employee is not deployed to your client company")`.
- **Outcome:** The attacker receives HTTP 403 Forbidden. Zero worker data is disclosed.

### 3.2 Tenant Escape via Query Parameter Tampering

- **Attack:** An attacker attempts to override their server-assigned client scope by appending `clientCompanyId` in the query string:
  ```http
  GET /api/v1/scopes/access-check?resourceType=EMPLOYEE&resourceId=emp-001&clientCompanyId=comp-client-b
  Authorization: Bearer <client_a_token>
  ```
- **Execution:**
  1. `enforceClientScope()` compares the requested `comp-client-b` with `authContext.clientCompanyId` (`comp-client-a`).
  2. Because the values do not match, the system identifies a tenant boundary violation.
  3. The request is aborted immediately before any database query is issued.
- **Outcome:** HTTP 403 Forbidden (`Tenant boundary violation: Cannot access another client company's resources`).

---

## 4. Verification & Residual Risk Assessment

- **Automated Security Tests:** 23 dedicated security and isolation tests passed in `tests/day4_rbac_tenant_audit.test.ts`.
- **Fail-Closed Verification:** Unauthenticated users, users with missing scope associations, or users with unknown roles are denied by default.
- **Residual Risks:**
  - When future business APIs are implemented (Day 5+ recruitment, Day 11+ employee master, Day 16+ deployments), route handlers must continue using the centralized `enforceClientScope()`, `enforceResourceAccess()`, and `requirePermission()` guards.
