# VD Workforce ERP — Role-Based Access Control (RBAC) Architecture (Day 4)

**Document Version:** 1.0.0  
**Effective Date:** 06 October 2026 (Day 4 of Approved 60-Day Plan)  
**Author:** Lead Software Architect & Senior Full-Stack Engineer  
**Status:** Approved & Implemented

---

## 1. Executive Summary

On Day 4 of the approved 60-day development plan for VD Workforce, the **Role-Based Access Control (RBAC)** subsystem was designed, implemented, and validated.

### Core Architectural Principle

> **Authentication answers: "WHO ARE YOU?"**  
> **Authorization answers: "WHAT ARE YOU ALLOWED TO DO?"**

Day 3 established cryptographic session authentication (identity extraction via PBKDF2 and hashed session tokens). Day 4 enforces server-side authorization guards to ensure that users access only the features, endpoints, and domain capabilities permitted by their assigned system role.

---

## 2. System Roles

The system uses the 4 authoritative roles defined in the _VD Workforce Project Overview Report_:

| Role Code   | Role Name                      | Intended Audience                                                                                | Access Topology                                                              |
| :---------- | :----------------------------- | :----------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------- |
| `OPS`       | Operations Administrator       | Internal VD Workforce staffing managers, recruiters, payroll officers, and compliance executives | Global cross-client operational oversight                                    |
| `CLIENT`    | Client Portal User             | Corporate clients contracted with VD Workforce                                                   | Strictly isolated to their own company's contracted sites & deployed workers |
| `INSTITUTE` | Institute Partner User         | ITI and Polytechnic college placement officers                                                   | Strictly isolated to their own students, drives, and interview batches       |
| `EMPLOYEE`  | Field Worker / Placed Employee | Placed field workers accessing the Flutter mobile application                                    | Strictly isolated to their own profile, punches, leaves, and payslips        |

---

## 3. Granular Permission Nodes

Permissions are defined in `packages/shared/src/permissions.ts` using structured, dot-notated action keys:

### 3.1 Operations Permissions (`OPS`)

- **Dashboard & Administration**: `dashboard.read`, `users.read`, `users.manage`, `clients.read`, `clients.manage`, `audit.read`
- **Talent Acquisition**: `recruitment.read`, `recruitment.manage`, `onboarding.read`, `onboarding.manage`
- **Workforce Management**: `employees.read`, `employees.manage`, `deployments.read`, `deployments.manage`
- **Time & Attendance**: `attendance.read`, `attendance.manage`, `overtime.read`, `overtime.manage`, `leave.read`, `leave.manage`
- **Finance & Compliance**: `payroll.read`, `payroll.manage`, `compliance.read`, `compliance.manage`, `billing.read`, `billing.manage`
- **Partner & Communication**: `announcements.manage`, `training.manage`, `institutes.read`, `institutes.manage`

### 3.2 Client Permissions (`CLIENT`)

- `own_workers.read` — View roster of workers currently or historically deployed to their sites
- `own_attendance.read` — View real-time attendance registers for their sites
- `own_overtime.read` — View requested overtime hours for deployed workers
- `own_overtime.approve` — Approve/reject OT before monthly payroll lock
- `own_vacancies.read` — Track open requisition fulfillment
- `own_invoices.read` — View and download monthly GST invoices
- `own_reports.read` — View operational workforce dashboards
- `own_compliance.read` — View PF/ESIC statutory compliance challans and proof of payment

### 3.3 Institute Permissions (`INSTITUTE`)

- `institute.read` — View institute profile and campus drive history
- `students.manage` — Register student candidates for placement drives
- `campus_drives.manage` — Request and manage campus recruitment drives
- `interviews.manage` — View interview schedules and candidate pipelines
- `selections.manage` — View candidate selection and offer statuses
- `joining_status.read` — Track candidate deployment and joining confirmation

### 3.4 Employee Self-Service Permissions (`EMPLOYEE`)

- `self.profile.read` — View personal master profile (statutory PII masked)
- `self.attendance.read` — View personal monthly attendance calendar
- `self.attendance.punch` — Submit mobile attendance punches (GPS/QR/Face)
- `self.leave.create` — Submit leave requests with reason and dates
- `self.leave.read` — View personal leave balances and approval status
- `self.payroll.read` — View salary structure and breakdown
- `self.payslip.read` — Download monthly payslip PDFs
- `self.compliance.read` — Download individual PF UAN and ESIC statements
- `self.announcements.read` — Receive company-wide and trade broadcast notices
- `self.training.read` — Access assigned safety and skill training modules

---

## 4. Authoritative Role-Permission Matrix

The central mapping in `packages/shared/src/permissions.ts` guarantees consistent permission evaluation:

```
[SystemRole.OPS]       ──> 25+ administrative permissions across all operational modules
[SystemRole.CLIENT]    ──> 8 client-scoped permissions (zero cross-client or ops access)
[SystemRole.INSTITUTE] ──> 6 institute-scoped permissions (zero client or payroll access)
[SystemRole.EMPLOYEE]  ──> 10 self-scoped permissions (zero administrative or peer access)
```

Helper utilities:

- `hasPermission(role: SystemRoleType, permission: Permission): boolean`
- `getPermissionsForRole(role: SystemRoleType): readonly Permission[]`

---

## 5. Middleware Architecture & Request Lifecycle

The request lifecycle is organized as a fail-closed pipeline:

```
1. Request Ingestion & Header Correlation
   │ Injects `X-Request-Id` and handles CORS preflight (`OPTIONS` -> 204)
   ▼
2. Authentication (`authenticateRequest`)
   │ Validates Bearer token / cookie session hash against `user_sessions`
   ▼
3. Identity Context Resolution (`getAuthContext`)
   │ Extracts safe `AuthContext`: userId, role, clientCompanyId, employeeId, instituteId
   ▼
4. RBAC Authorization (`requireRole` / `requirePermission`)
   │ Enforces required system role and permission nodes
   │ Rejects unauthorized roles with HTTP 403 Forbidden
   ▼
5. Tenant & Resource Scope Validation (`enforceClientScope` / `enforceResourceAccess`)
   │ Resolves authorized tenant; verifies target resource ID against tenant ownership
   │ Prevents cross-client leakage and IDOR attacks
   ▼
6. Business Route Execution
   │ Processes verified business logic against Cloudflare D1 / R2
   ▼
7. Audit Logging (`AuditService.recordFromContext`)
   │ Automatically persists actor, action, entity, sanitized diff, and request ID
   ▼
8. Standardized JSON Response (`jsonSuccess`)
```

---

## 6. Fail-Closed Guarantees

All authorization checks fail closed:

1. **Missing Authentication:** Unauthenticated requests or invalid/revoked tokens are rejected immediately with HTTP 401 (`UNAUTHORIZED`).
2. **Missing Role Assignment:** If an authenticated identity has no role, authorization is rejected immediately with HTTP 401/403.
3. **Missing Permission:** Attempting an operation without the required permission throws HTTP 403 (`FORBIDDEN`).
4. **Missing Scope Binding:** If a `CLIENT` user has `client_company_id = NULL`, or an `EMPLOYEE` user has `employee_id = NULL`, all tenant-scoped routes reject the request with HTTP 403.
