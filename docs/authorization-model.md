# VD Workforce - Authorization & Data Isolation Model

> **Document ID**: `AUTH-MODEL-DAY1-V1.0`  
> **Source of Truth**: `VD Workforce Project Overview Report` & `VD Workforce Project Timeline`  
> **Enforcement Tier**: Server-side API & Database Query Scope (Fail-closed)

---

## 1. Principles of Authorization & Tenant Isolation

1. **Server-Side Enforcement**: Authorization is strictly enforced in the Cloudflare Workers API layer. Frontend UI hiding or route disabling is purely cosmetic and never considered a security boundary.
2. **Fail-Closed by Default**: If an incoming request lacks a validated identity, valid session token, or explicit role permission, it is rejected immediately with HTTP 401 (Unauthorized) or HTTP 403 (Forbidden).
3. **Strict Client Data Isolation**:
   - A client portal user is permanently bound to their `client_company_id`.
   - Every database query for client-facing endpoints appends an enforced `WHERE client_company_id = :session_client_id` predicate.
   - An authenticated client user attempting to access `GET /api/v1/employees/:id` or `GET /api/v1/invoices/:id` cannot view a record belonging to another client by tampering with the URL parameter or JSON payload. The query explicitly enforces client ownership.
4. **Strict Institute Data Isolation**:
   - Institute users are bound to their `institute_id`.
   - Queries for candidates, campus drives, and interview batches are scoped to `:session_institute_id`.
5. **Strict Employee Self-Service Isolation**:
   - Field workers authenticated via mobile OTP receive a scoped token bound to their `employee_id`.
   - Workers can query **only** their own attendance punches, leave balances, payslips, and compliance records.
6. **Ops Role Extensibility**:
   - Internal staff with role `OPS` have cross-client operational privileges, subject to audit logging and role-specific permissions (e.g. Recruiter vs Payroll Officer).

---

## 2. Role Hierarchy & Access Matrix

```
                       +-------------------+
                       |      OPS Role     |
                       | (Global Access)   |
                       +---------+---------+
                                 |
        +------------------------+------------------------+
        |                                                 |
        v                                                 v
+-------------------+                             +-------------------+
|    CLIENT Role    |                             |  INSTITUTE Role   |
| (Scoped to own    |                             | (Scoped to own    |
|  client_company)  |                             |  institute_id)    |
+-------------------+                             +-------------------+
        |
        v
+-------------------+
|   EMPLOYEE Role   |
| (Scoped to own    |
|   employee_id)    |
+-------------------+
```

### Access Scope Matrix

| Entity               | `OPS` Role                                | `CLIENT` Role                                   | `INSTITUTE` Role                   | `EMPLOYEE` Role                    |
| :------------------- | :---------------------------------------- | :---------------------------------------------- | :--------------------------------- | :--------------------------------- |
| **Users**            | Full CRUD                                 | Manage own client users only                    | Manage own institute staff         | View own profile                   |
| **Client Companies** | Full CRUD                                 | Read own company profile only                   | None                               | None                               |
| **Candidates**       | Full CRUD                                 | None                                            | Read/write own registered students | None                               |
| **Employee Master**  | Full CRUD                                 | Read-only for workers deployed to their company | None                               | View own profile only (masked PII) |
| **Documents**        | Access based on permission & audit logged | View own contracts & invoices                   | View own drive documents           | View own uploaded KYC documents    |

---

## 3. Server-Side Data Scoping Pattern (Cloudflare Workers)

In the Cloudflare Workers API layer, context is extracted from the verified session token into an `AuthContext` object:

```typescript
export interface AuthContext {
  userId: string;
  role: "OPS" | "CLIENT" | "INSTITUTE" | "EMPLOYEE";
  clientCompanyId?: string; // Required if role === 'CLIENT'
  instituteId?: string; // Required if role === 'INSTITUTE'
  employeeId?: string; // Required if role === 'EMPLOYEE'
}
```

### Query Scoping Rules:

```typescript
// Example: Client retrieving an employee
export async function getEmployeeForClient(
  db: D1Database,
  auth: AuthContext,
  employeeId: string,
) {
  if (auth.role !== "CLIENT" && auth.role !== "OPS") {
    throw new ForbiddenError("Insufficient permissions");
  }

  if (auth.role === "CLIENT") {
    // HARD SERVER-SIDE SCOPING: Client ID condition CANNOT be bypassed
    const employee = await db
      .prepare(
        `
        SELECT id, employee_code, full_name, trade, employment_status
        FROM employees
        WHERE id = ? AND client_company_id = ?
      `,
      )
      .bind(employeeId, auth.clientCompanyId)
      .first();

    if (!employee) {
      throw new NotFoundError("Employee record not found or unauthorized");
    }
    return employee;
  }

  // OPS Role logic
  return await db
    .prepare(`SELECT * FROM employees WHERE id = ?`)
    .bind(employeeId)
    .first();
}
```

---

## 4. Protected Document Access Pattern

Private documents stored in Cloudflare R2 are never served via public bucket URLs.
All downloads follow this strict flow:

1. Client requests document download via `GET /api/v1/documents/:id/download`.
2. API inspects document metadata in D1 (`owner_type`, `owner_id`).
3. Authorization check:
   - If `owner_type === 'CLIENT'`, verify `owner_id === auth.clientCompanyId`.
   - If `owner_type === 'EMPLOYEE'`, verify `owner_id === auth.employeeId` (or caller is `OPS` or the client employing this worker).
4. If approved, API logs the access event to `audit_trail` (scheduled for Day 4) and returns a time-limited (e.g. 5-minute) signed URL or streams the object through the Worker with security headers.
