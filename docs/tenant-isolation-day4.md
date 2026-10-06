# VD Workforce ERP — Multi-Tenant Isolation & IDOR Protection (Day 4)

**Document Version:** 1.0.0  
**Effective Date:** 06 October 2026 (Day 4 of Approved 60-Day Plan)  
**Author:** Lead Software Architect & Senior Full-Stack Engineer  
**Status:** Approved & Implemented

---

## 1. Executive Summary

A core requirement of the VD Workforce ERP is **strict server-side data isolation** across tenant boundaries:

1. Client A must never see Client B's workers, attendance, invoices, compliance receipts, or deployments.
2. Institute A must never see Institute B's campus recruitment drives or registered candidates.
3. Employee A must never see Employee B's master records, punch logs, or payslips.

Under no circumstances does the system rely on client-side filtering, cosmetic UI hiding, or trusted client parameters. All tenant scope resolution is derived strictly on the server from the authenticated session context.

---

## 2. Preservation of Day 1 Architecture: Employee Master vs. Client Deployment

A critical architectural decision established on Day 1 and re-verified on Day 4:

> **The `employees` table does NOT contain `client_company_id`.**  
> An employee is a lifelong Employee Master record. Client association is temporal and handled exclusively through the `deployments` table.

```
+------------------+         +-------------------+         +--------------------+
|  Employee Master | 1 ─── * |    Deployments    | * ─── 1 |   Client Company   |
|   (employees)    |         |   (deployments)   |         | (client_companies) |
+------------------+         +-------------------+         +--------------------+
```

### Deployment-Based Worker Ownership Verification

When a client portal user queries an employee, the system verifies access via the `deployments` table:

```sql
SELECT 1
FROM deployments
WHERE client_company_id = :session_client_id
  AND employee_id = :target_employee_id
LIMIT 1;
```

If no deployment record links the target employee to the client company, access is rejected with HTTP 403 (`Access denied: Employee is not deployed to your client company`).

### Historical Deployment Isolation

If Employee E was deployed to Client A from January to May (`COMPLETED`), and then deployed to Client B in June (`ACTIVE`):

- Client A has authorized access to Employee E's profile and historical deployment (`dep-a`).
- Client A is **strictly prohibited** from accessing Employee E's Client B deployment (`dep-b`), Client B attendance records, or Client B billing rates.
- The authorization check evaluates each specific deployment and resource against `:session_client_id`.

---

## 3. Insecure Direct Object Reference (IDOR) Protection

IDOR attacks occur when an attacker modifies a record ID in a URL or body (e.g., `GET /invoices/inv-beta` sent by Client A) hoping the backend will return the object without checking ownership.

`ScopeService.verifyResourceAccess()` in `apps/api/src/services/scope.service.ts` enforces centralized resource authorization across domain entities:

| Resource Type  | Scope Verification Query / Condition                                                                            |
| :------------- | :-------------------------------------------------------------------------------------------------------------- |
| `EMPLOYEE`     | Verified via `deployments.client_company_id = :session_client_id`                                               |
| `DEPLOYMENT`   | `deployments.client_company_id = :session_client_id`                                                            |
| `ATTENDANCE`   | `attendance_records` inner-joined with `deployments` where `deployments.client_company_id = :session_client_id` |
| `INVOICE`      | `invoices.client_company_id = :session_client_id`                                                               |
| `COMPLIANCE`   | `compliance_records.client_company_id = :session_client_id`                                                     |
| `SITE`         | `sites.client_company_id = :session_client_id`                                                                  |
| `SHIFT`        | `shifts.client_company_id = :session_client_id`                                                                 |
| `CAMPUS_DRIVE` | `campus_drives.institute_id = :session_institute_id`                                                            |
| `LEAVE`        | `leave_requests.employee_id = :session_employee_id`                                                             |
| `OVERTIME`     | `overtime_requests.employee_id = :session_employee_id`                                                          |
| `PAYSLIP`      | `payslips.employee_id = :session_employee_id`                                                                   |

---

## 4. Tenant Parameter Tampering Defense

If an attacker injects a foreign `clientCompanyId` parameter into a query string, URL path, or JSON body:

- Example: `GET /api/v1/scopes/access-check?resourceId=emp-1&clientCompanyId=comp-client-b` sent with Client A's credentials.
- The `enforceClientScope` guard checks:
  ```typescript
  if (
    requestedClientId &&
    requestedClientId.toLowerCase() !==
      authContext.clientCompanyId.toLowerCase()
  ) {
    throw new ForbiddenError(
      "Tenant boundary violation: Cannot access another client company's resources",
    );
  }
  ```
- The request is immediately blocked with HTTP 403 Forbidden.
- The effective client ID used for database querying is **always** `authContext.clientCompanyId` derived from the validated server session.

---

## 5. Employee Self-Service Scope

For field workers authenticated via mobile credentials (`EMPLOYEE` role):

1. The server binds `authContext.employeeId` from the verified session.
2. Any request attempting to access another worker's ID (e.g. `emp-002` requested by `emp-001`) is rejected with:
   `HTTP 403: Access denied: Workers may only access their own profile and records`.
3. Workers can only query their own punches, leave requests, and payslips.

---

## 6. Institute Scope Isolation

For college placement partners (`INSTITUTE` role):

1. The server binds `authContext.instituteId` from the verified session.
2. Queries for campus drives, student candidate rosters, and selection statuses are scoped strictly to `authContext.instituteId`.
3. Parameter tampering targeting another institute's data is rejected with HTTP 403.
