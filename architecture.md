# VD Workforce — Technical Architecture Blueprint

**Document ID:** `ARCH-VDWF-V1.0`  
**System:** VD Workforce ERP + Client Portal + Employee Mobile App + Institute Portal  
**Architecture:** Cloudflare-First / Cloudflare-Only Serverless Architecture  
**Status:** Active Living Blueprint (Synchronized with Codebase)  
**Last Updated:** 21 October 2026 (Day 17 & Day 18 Complete)  

---

## 1. High-Level System Architecture

VD Workforce is engineered as an enterprise-grade, multi-tenant workforce management platform. The entire system is built strictly around Cloudflare serverless edge infrastructure to provide global low-latency access, zero infrastructure maintenance overhead, robust data residency, and native security isolation.

```mermaid
flowchart TD
    subgraph Clients["User Facing Clients"]
        WebOps["VD Ops Web Panel\n(React / Vite on Cloudflare Pages)\nRole: OPS / ADMIN"]
        WebClient["Client Web Portal\n(React / Vite on Cloudflare Pages)\nRole: CLIENT / CLIENT_REP"]
        WebInst["Institute Portal\n(React / Vite on Cloudflare Pages)\nRole: INSTITUTE"]
        MobileApp["Employee Mobile App\n(Flutter Android/iOS)\nRole: EMPLOYEE"]
    end

    subgraph Edge["Cloudflare Global Network"]
        WAF["Cloudflare WAF / DDoS Protection / Edge TLS"]
        WorkerAPI["Cloudflare Workers API Gateway (@vd/api)\n- Native Router & Request Envelope\n- Native Web Crypto Auth (PBKDF2-HMAC-SHA512)\n- Employee OTP Verification & Rate Limiting\n- 53 Granular Permissions RBAC Engine\n- Fail-Closed Client Tenant Scoping\n- Automatic Redacted Audit Logging"]
    end

    subgraph Storage["Cloudflare Persistence & Compute"]
        D1[("Cloudflare D1 Relational DB\n- SQLite Edge Persistence\n- 30 Tables\n- Integer Paise Financials\n- Foreign Key Enforcement")]
        R2[("Cloudflare R2 Object Storage\n- Private S3-Compatible Storage\n- Aadhaar/PAN KYC Docs\n- Client Invoices & Payslip PDFs")]
        Queues[("Cloudflare Queues\n(Scheduled for Day 13+)\n- Async Attendance Ingestion\n- Bulk Notification Fanout")]
        Crons["Cloudflare Cron Triggers\n- Daily Punch Reconciliation\n- Shift Auto-Checkout"]
    end

    WebOps -->|HTTPS / REST API| WAF
    WebClient -->|HTTPS / REST API| WAF
    WebInst -->|HTTPS / REST API| WAF
    MobileApp -->|HTTPS / REST API| WAF

    WAF --> WorkerAPI
    WorkerAPI -->|Drizzle ORM / SQL| D1
    WorkerAPI -->|S3 REST API / Presigned URLs| R2
    WorkerAPI -.->|Async Message Enqueue| Queues
    Crons -.->|Trigger Worker Handlers| WorkerAPI
```

---

## 2. Infrastructure & Cloudflare-Only Stack

The architecture prohibits non-Cloudflare managed services or external BaaS platforms (no AWS, Google Cloud, Azure, Supabase, Firebase, Clerk, Auth0, PlanetScale, or Vercel).

| Layer | Technology | Rationale & Configuration |
| :--- | :--- | :--- |
| **Edge Compute / API** | Cloudflare Workers (`@vd/api`) | Ultra-low latency cold starts (<5ms), native V8 isolate execution, zero container orchestration overhead. |
| **Relational Database** | Cloudflare D1 | Serverless edge SQLite database. Zero server provisioning, instant branching for testing, transactional guarantees. |
| **Object Storage** | Cloudflare R2 | Zero egress fees S3-compatible storage. Used for candidate resumes, KYC docs, contract PDFs, and signed payslips. |
| **Background Processing** | Cloudflare Queues & Crons | Non-blocking execution for bulk punch ingest, biometric webhook processing, and scheduled payroll runs. |
| **Edge Hosting** | Cloudflare Pages (`apps/web`) | Direct Git deployment for Vite SPA powering Ops, Client, and Institute portals. |
| **ORM / Data Access** | Drizzle ORM | Zero-runtime overhead TypeScript ORM, native D1 adapter (`drizzle-orm/d1`), compile-time query type safety. |
| **Validation Engine** | Zod v3 | Schema-first request boundary validation, sanitization, and transformation. |
| **Cryptography** | Web Crypto API (`crypto.subtle`) | Standard V8 native crypto: PBKDF2-HMAC-SHA512 (100,000 iterations) for passwords; SHA-256 for session token hashing. |

---

## 3. Monorepo Repository Structure

The project is structured as a strictly decoupled TypeScript monorepo using `pnpm` workspaces:

```
c:\vd_workforce2.1\
├── .github/                      # CI/CD Workflows (GitHub Actions)
├── apps/
│   ├── api/                      # Cloudflare Worker Backend API (@vd/api)
│   │   ├── src/
│   │   │   ├── middleware/       # Auth, RBAC, Tenant Isolation, Error, CORS
│   │   │   ├── routes/           # REST endpoints (auth, health, upcoming domain routes)
│   │   │   ├── services/         # Auth, Password, Token, Scope, Audit services
│   │   │   ├── types/            # Worker environment bindings & request context
│   │   │   └── index.ts          # Main Worker export & request router
│   │   ├── wrangler.toml         # Cloudflare Worker & D1 binding configuration
│   │   ├── tsconfig.json         # Strict TypeScript worker configuration
│   │   └── package.json
│   ├── web/                      # Unified Web Portal (Ops, Client, Institute)
│   │   ├── src/                  # React + Vite frontend application
│   │   └── package.json
│   └── mobile/                   # Field Worker Mobile Application
│       └── ...                   # Flutter project structure (Android / iOS)
├── packages/
│   ├── database/                 # Core Data Persistence (@vd/database)
│   │   ├── drizzle/              # Drizzle artifacts & D1 SQL migrations (0000–0005)
│   │   ├── scripts/              # Backup, restore, and DR drill automation
│   │   ├── src/
│   │   │   ├── schema/           # Drizzle table schemas (30 tables including otp_requests)
│   │   │   │   ├── announcements.ts
│   │   │   │   ├── attendance.ts
│   │   │   │   ├── audit.ts
│   │   │   │   ├── auth.ts       # user_sessions, login_attempts, otp_requests
│   │   │   │   ├── candidates.ts
│   │   │   │   ├── clients.ts
│   │   │   │   ├── compliance.ts
│   │   │   │   ├── deployments.ts
│   │   │   │   ├── documents.ts
│   │   │   │   ├── employees.ts
│   │   │   │   ├── institutes.ts
│   │   │   │   ├── invoices.ts
│   │   │   │   ├── leaves.ts
│   │   │   │   ├── overtime.ts
│   │   │   │   ├── payroll.ts
│   │   │   │   ├── roles.ts
│   │   │   │   ├── shifts.ts
│   │   │   │   ├── sites.ts
│   │   │   │   ├── trainings.ts
│   │   │   │   ├── users.ts
│   │   │   │   └── index.ts      # Schema export & complete Drizzle relations
│   │   │   ├── client.ts         # D1 database client factory
│   │   │   └── seed.ts           # Development seed data
│   │   ├── drizzle.config.ts     # Drizzle Kit migration configuration
│   │   └── package.json
│   └── shared/                   # Shared Business Logic & Types (@vd/shared)
│       ├── src/
│       │   ├── constants/        # System constants & error codes
│       │   ├── masking/          # PII masking (Aadhaar, PAN, Bank Account)
│       │   ├── permissions.ts    # 53 permissions & role-to-permission mapping
│       │   ├── types/            # Domain interfaces, session context, enums
│       │   └── validation/       # Zod schemas for auth, employees, candidates, OTP
│       └── package.json
├── docs/                         # Historical validation & specification documents
├── tests/                        # Automated Vitest test suites (128 passing tests)
├── pnpm-workspace.yaml           # pnpm workspace definition
├── package.json                  # Root scripts (build, test, lint, typecheck, backup/restore)
└── tsconfig.base.json            # Root strict TypeScript configuration
```

---

## 4. Complete Relational Database Architecture (30 Tables)

The database consists of **30 tables** partitioned into 8 operational modules. All foreign keys enforce referential integrity.

### 4.1 Schema Overview & Tables

```mermaid
erDiagram
    client_companies ||--o{ sites : "operates"
    client_companies ||--o{ shifts : "defines"
    client_companies ||--o{ deployments : "contracts"
    client_companies ||--o{ invoices : "billed_to"
    client_companies ||--o{ compliance_records : "statutory_files"

    candidates ||--o| employees : "onboards_into"
    candidates ||--o{ campus_registrations : "sourced_via"

    employees ||--o{ deployments : "assigned_to"
    employees ||--o{ attendance_records : "punches"
    employees ||--o{ leave_requests : "submits"
    employees ||--o{ overtime_requests : "claims"
    employees ||--o{ payslips : "receives"
    employees ||--o{ salary_structures : "configured_with"

    sites ||--o{ shifts : "hosts"
    sites ||--o{ deployments : "work_location"
    sites ||--o{ attendance_records : "punch_location"

    shifts ||--o{ deployments : "scheduled_time"

    deployments ||--o{ attendance_records : "links"
    deployments ||--o{ overtime_requests : "links"
    deployments ||--o{ invoice_items : "billed_as"

    attendance_records ||--o{ attendance_punches : "contains"
    attendance_records ||--o{ overtime_requests : "triggers"

    payroll_periods ||--o{ payroll_runs : "processed_in"
    payroll_periods ||--o{ invoices : "billed_in"
    payroll_runs ||--o{ payslips : "generates"

    invoices ||--o{ invoice_items : "itemizes"

    users ||--o{ user_sessions : "authenticates"
    users ||--o{ audit_logs : "records_action"
    roles ||--o{ users : "governs"
```

### 4.2 Module-by-Module Table Breakdown

#### 1. Identity, Security & Authentication (4 Tables)
1. **`roles`**: System roles (`SUPER_ADMIN`, `OPS_ADMIN`, `RECRUITER`, `CLIENT_ADMIN`, `EMPLOYEE`, etc.).
2. **`users`**: User identity, email/phone, password hash, salt, active status, role reference, and optional scoping links (`client_company_id`, `employee_id`).
3. **`user_sessions`**: Active bearer sessions. Stores `token_hash` (SHA-256), `user_id`, `expires_at`, `revoked_at`, and client telemetry (`ip_address`, `user_agent`).
4. **`login_attempts`**: Brute-force lockout protection. Tracks consecutive failed logins per normalized identifier and sets `locked_until`.

#### 2. Client Master & Physical Infrastructure (3 Tables)
5. **`client_companies`**: Corporate clients (name, GSTIN, PAN, billing address, contact person, payment terms, contract start/end, status).
6. **`sites`**: Physical client facilities/plants/warehouses with geofencing coordinates (`latitude`, `longitude`, `radius_meters`).
7. **`shifts`**: Work shifts tied to clients/sites (`start_time`, `end_time`, `grace_period_minutes`, `break_duration_minutes`).

#### 3. Talent Pool & Employee Master (2 Tables)
8. **`candidates`**: Sourcing & recruitment master (`candidate_code`, contact info, status: `SOURCED` -> `SCREENED` -> `INTERVIEWED` -> `OFFERED` -> `JOINED`).
9. **`employees`**: Permanent workforce master (`employee_code`, personal details, Aadhaar/PAN/Bank details, status: `PROBATION`, `ACTIVE`, `TERMINATED`).  
   *Architectural Mandate:* `employees` contains **no** `client_company_id`. Client assignment is strictly temporal via `deployments`.

#### 4. Dynamic Deployments & Scheduling (1 Table)
10. **`deployments`**: Temporal contract assignment binding `employee_id` + `client_company_id` + `site_id` + `shift_id` with `start_date`, `end_date`, bill rate, and pay rate.

#### 5. Attendance & Time Tracking (4 Tables)
11. **`attendance_records`**: Daily consolidated attendance record per worker per date (`status`: `PRESENT`, `ABSENT`, `HALF_DAY`, `OVERTIME`, hours worked, OT hours).
12. **`attendance_punches`**: Raw punch events (`IN` / `OUT`) with timestamp, GPS coordinates, device ID, verification method (`BIOMETRIC`, `MOBILE_GPS`, `MANUAL`).
13. **`overtime_requests`**: Overtime hours claimed, reason, client approval status (`PENDING`, `APPROVED`, `REJECTED`), and approver ID.
14. **`leave_requests`**: Worker leave requests (`type`: `CASUAL`, `SICK`, `EARNED`, `UNPAID`), date range, approval status.

#### 6. Compensation, Payroll & Statutory Compliance (6 Tables)
15. **`salary_structures`**: Salary breakdown per employee in **paise** (`basic`, `hra`, `da`, `special_allowance`, `epf_applicable`, `esic_applicable`, `pt_applicable`).
16. **`payroll_periods`**: Calendar payroll month/year definition (`start_date`, `end_date`, `cutoff_date`, `status`: `OPEN`, `PROCESSING`, `LOCKED`).
17. **`payroll_runs`**: Executed payroll batch linked to a period, finalized by user, summary totals.
18. **`payslips`**: Individual employee monthly payslips with gross pay, statutory deductions (PF, ESIC, PT, TDS), and net pay (all integer paise).
19. **`compliance_records`**: Statutory compliance challans filed per client/site (EPF, ESIC, Professional Tax, Labor Welfare Fund) with reference numbers and document links.
20. **`documents`**: Document metadata pointing to Cloudflare R2 storage keys (`entity_type`, `entity_id`, `document_type`, `file_key`, `file_name`, `mime_type`, `file_size_bytes`).

#### 7. Corporate Billing & Invoicing (2 Tables)
21. **`invoices`**: Monthly client invoices generated from deployed headcount and verified attendance (`invoice_number`, `client_company_id`, subtotal, GST, total amount in paise, payment status).
22. **`invoice_items`**: Line items itemizing deployed employees, days worked, OT hours, billing rate, and item subtotal.

#### 8. Sourcing, Training, Operations & Governance (7 Tables)
23. **`announcements`**: Broadcast messages targeted to specific clients, sites, or system-wide.
24. **`trainings`**: Training courses and safety modules (`title`, `description`, `validity_months`).
25. **`employee_trainings`**: Worker training completion records and certification document references.
26. **`institutes`**: Partner ITIs, polytechnics, and vocational training institutes.
27. **`campus_drives`**: Scheduled recruitment drives hosted at partner institutes.
28. **`campus_registrations`**: Student candidates registered for specific campus drives.
29. **`audit_logs`**: Permanent append-only security log recording every sensitive action, actor user, client company, `request_id`, diff (`old_values`, `new_values`), IP, and status.

---

## 5. Architectural Decision Records (ADRs) & Core Tenets

### 5.1 Decoupling of Employee Master from Client Company
- **Context:** Initial Day 1 draft had `client_company_id` directly on `employees`.
- **Decision:** Remove `client_company_id` from `employees` completely. A worker is an employee of VD Workforce. Their assignment to a client is temporary, can change across sites/shifts, and can be ended while the employee remains active.
- **Implementation:** All client associations are handled dynamically and historically via the `deployments` entity.

### 5.2 Financial Precision: The Integer Paise Guarantee
- **Rule:** Floating-point numbers (`FLOAT`, `REAL`, `DOUBLE`) are strictly forbidden for currency in the schema and TypeScript code.
- **Implementation:** Every monetary field (rates, basic pay, deductions, gross, net, taxes, invoices) is typed as `INTEGER` in SQLite and stored in **paise** (1 Rupee = 100 Paise).
- **Utility:** Formatted to Rupee decimals only at the presentation boundary via utility helpers (`formatPaiseToRupees(paise)`).

### 5.3 Native Web Crypto Security Pipeline
- **Password Hashing:** Web Crypto `crypto.subtle.deriveBits` using `PBKDF2` with `SHA-512`, 100,000 iterations, and a 16-byte cryptographically secure random salt.
- **Session Tokens:** 32-byte cryptographically random secrets generated via `crypto.getRandomValues()`. Raw tokens are returned to clients once and never stored.
- **Token Hashing:** Stored in the database as a SHA-256 hex digest (`user_sessions.token_hash`). Compromise of the database does not leak active session bearer secrets.
- **Lockout Defense:** 5 failed login attempts lock the identifier for 15 minutes (`login_attempts.locked_until`).

---

## 6. Authorization (RBAC) & Multi-Tenant Scoping Engine

```mermaid
sequenceDiagram
    autonumber
    actor ClientUser as Client Admin (User)
    participant Worker as Cloudflare Worker API
    participant AuthMW as Auth Middleware
    participant RbacMW as RBAC Guard
    participant TenantMW as Tenant Scope Middleware
    participant ScopeSvc as ScopeService
    participant D1 as Cloudflare D1 DB
    participant AuditSvc as AuditService

    ClientUser->>Worker: GET /api/v1/client/deployments (Bearer Token)
    Worker->>AuthMW: Validate Authorization header
    AuthMW->>D1: Query user_sessions by token_hash
    D1-->>AuthMW: Return session + user + role
    AuthMW->>Worker: Attach UserContext to Request

    Worker->>RbacMW: requirePermission('deployments:read')
    RbacMW-->>Worker: Authorized (CLIENT_ADMIN has deployments:read)

    Worker->>TenantMW: Enforce Tenancy
    TenantMW->>ScopeSvc: Assert user.clientCompanyId != null
    ScopeSvc-->>TenantMW: Validated Client Company Scope

    Worker->>ScopeSvc: applyClientScope(query, user)
    ScopeSvc->>D1: SELECT * FROM deployments WHERE client_company_id = 'c123'
    D1-->>ScopeSvc: Filtered Roster Rows
    ScopeSvc-->>Worker: Scoped Dataset

    Worker->>AuditSvc: logSecurityEvent('READ', 'deployments', ...)
    AuditSvc->>D1: INSERT INTO audit_logs (request_id, actor_user_id, client_company_id, ...)
    Worker-->>ClientUser: 200 OK { success: true, data: [...] }
```

### 6.1 Role Hierarchy & Permissions
- **14 Roles:** Grouped into Operations (`SUPER_ADMIN`, `OPS_ADMIN`, `RECRUITER`, `DEPLOYMENT_OFFICER`, `ATTENDANCE_SUPERVISOR`, `PAYROLL_OFFICER`, `COMPLIANCE_OFFICER`), Client (`CLIENT_ADMIN`, `CLIENT_SUPERVISOR`, `CLIENT_VIEWER`), Institute (`INSTITUTE_ADMIN`, `INSTITUTE_COORDINATOR`), Field (`EMPLOYEE`), and External (`AUDITOR`).
- **53 Granular Permissions:** String-literal typed permissions covering resources: `users`, `candidates`, `employees`, `deployments`, `attendance`, `leaves`, `overtime`, `payroll`, `compliance`, `invoices`, `announcements`, `institutes`, `audit_logs`.
- **Fail-Closed Execution:** An unauthenticated or unauthorized request halts immediately with `401 Unauthorized` or `403 Forbidden` before business services execute.

### 6.2 Server-Side Client Data Isolation
- Client users (`clientCompanyId != null`) cannot query, modify, or infer data belonging to any other corporate client or unassigned candidate pool.
- IDOR protections: Whenever an entity ID is accessed directly (e.g., `/deployments/:id`), the lookup query enforces `AND client_company_id = :userClientId` at the SQL level.

---

## 7. Audit Logging & Compliance Architecture

Every sensitive transaction produces an immutable record in `audit_logs`:
- **Traceability:** Every request receives a unique `request_id` (UUID v4) propagated across logs, database audits, and API error envelopes.
- **PII & Credential Redaction:** Passwords, tokens, Aadhaar, PAN, and bank account numbers are stripped or replaced with `[REDACTED]` before insertion into `audit_logs.new_values` or `old_values`.
- **Statutory PII Masking:** API responses return masked statutory identifiers by default:
  - Aadhaar: `XXXXXXXX1234`
  - PAN: `XXXXXX1234`
  - Bank Account: `XXXXXXXXXXXX5678`

---

## 8. Migration & Deployment Rules

1. **Migrations Are Append-Only & Immutable:** Migrations `0000_loving_unus.sql` through `0004_overjoyed_white_tiger.sql` must never be altered or deleted. New schema changes must strictly generate `0005_...`.
2. **Zero Breaking Schema Shifts:** Migrations must be non-destructive (add columns with defaults or nullable; do not drop columns in production without multi-stage deprecation).
3. **Automated Verification:** All migrations and schema definitions are validated in CI through Vitest SQLite migrations and strict TypeScript typechecking.

---

## 9. Web Application Shell & Private Document Storage Architecture (Day 5)

### 9.1 Shared Web Application Shell (`apps/web`)
The web frontend is a single multi-role application serving OPS, CLIENT, and INSTITUTE from a shared codebase on Cloudflare Pages.
- **Application Shell Components:** Reusable `Header`, `Sidebar`, `MainContent`, and `AppShell` supporting responsive layouts.
- **Role Routing:**
  - `OPS` → `/ops` (15 navigation modules covering full workforce ERP)
  - `CLIENT` → `/client` (8 navigation modules covering workforce rosters, attendance, invoices, compliance)
  - `INSTITUTE` → `/institute` (6 navigation modules covering campus drives, student rosters, joining status)
  - `EMPLOYEE` → Mobile App exclusive (`/employee-notice` displays controlled prompt pointing to Flutter Android app)
- **Frontend / Backend Authorization Boundary:** Frontend route guards provide navigation UX only; backend Worker API (`@vd/api`) maintains final, authoritative RBAC and tenant enforcement.
- **Client Tenant Isolation:** Client Portal views NEVER determine tenant identity from URL parameters, query parameters, or client state. The authenticated session `user.clientCompanyId` is the sole source of truth.

### 9.2 Private Cloudflare R2 Document Storage Architecture
```mermaid
flowchart LR
    Client["Client / User"] -->|POST /api/v1/documents/upload| Worker["Cloudflare Worker API (@vd/api)"]
    Worker -->|1. Authenticate & RBAC Check| Auth["Auth & Scope Middleware"]
    Worker -->|2. Validate Magic Bytes, Size, MIME| Val["File Validation Engine"]
    Worker -->|3. Put Object (Server Key)| R2[("Private Cloudflare R2 Bucket (DOCUMENTS)")]
    Worker -->|4. Insert Metadata| D1[("Cloudflare D1 (documents table)")]
    Worker -->|5. Record Audit Event| Audit[("Cloudflare D1 (audit_logs table)")]
    Worker -->|6. Return Sanitized Metadata| Client
```
- **Storage Privacy:** All workforce documents (Aadhaar KYC, PAN, contracts, resumes, certificates) remain in private Cloudflare R2 buckets. Public URLs and direct bucket credentials are never exposed.
- **Server-Controlled Key Strategy:** Object keys follow strict pattern: `documents/{ownerType}/{ownerId}/{documentId}.{extension}`.
- **Centralized Upload Validation:**
  - Extensions allowed: `.pdf`, `.jpg`, `.jpeg`, `.png`
  - MIME types allowed: `application/pdf`, `image/jpeg`, `image/png`
  - Maximum file size: 10 MB (10,485,760 bytes)
  - Path traversal rejection: Blocks `../`, `\`, and absolute paths.
  - Prohibited formats: Executables and scripts (`.exe`, `.sh`, `.bat`, `.cmd`, `.js`, `.php`, `.svg`, etc.) are rejected.
  - Binary Magic Bytes Verification: Enforces `%PDF-`, JPEG markers, and `\x89PNG` headers.
- **Authorized Streaming Access & IDOR Defense:**
  - `GET /api/v1/documents/:id` enforces tenancy before retrieval. Client A cannot access Client B's documents (HTTP 403 Forbidden).
  - Denied access attempts log tamper-evident security audit events (`DOCUMENT_ACCESS_DENIED`, status: `DENIED`).
  - Downloads are streamed with security headers (`X-Content-Type-Options: nosniff`, `Content-Security-Policy: default-src 'none'`).

---

## 10. Employee Mobile App Architecture (Day 6 Foundation)

### 10.1 System Role & Boundaries
The Employee Mobile App is built in Flutter (`apps/mobile`), targeting Android-first with iOS compatibility. It functions as a native, hardware-secured client exclusively for placed field workers (`EMPLOYEE` role).
- **Separation of Concerns:** Mobile client never handles administrative or operational workflows. If an `OPS_*`, `CLIENT_*`, or `INSTITUTE_*` account attempts authentication on the mobile client, the controller fails closed, wipes local credentials, and directs the user to the web portal.
- **Server Authority:** The mobile application contains zero authorization logic or business rule secrets. All identity contexts and access bounds are evaluated and enforced by `@vd/api`.

```mermaid
flowchart TD
    subgraph MobileClient["Flutter Employee Mobile App (apps/mobile)"]
        UI["Mobile UI Layer\n- Home Dashboard Shell\n- Feature Placeholders (Attendance, Leaves, Payslips)\n- Offline Connectivity Banner"]
        Router["AppRouter & Route Guards\n- Auth State Routing Guard\n- Employee Role Enforcer"]
        AuthCtrl["AuthController (ChangeNotifier)\n- 4-State Lifecycle Machine\n- Cold-Start Session Verification"]
        ApiClient["Centralized ApiClient\n- Base URL Injection\n- Bearer Token Interception\n- UUID Correlation X-Request-Id\n- Error Normalization & Timeout Guards"]
        Vault["SecureTokenStorage\n- Platform Hardware Vault\n- flutter_secure_storage\n- Android Keystore / iOS Keychain"]
        NetCtrl["NetworkStateController\n- ONLINE / OFFLINE / RECONNECTING"]
    end

    subgraph BackendAPI["Cloudflare Workers API Gateway (@vd/api)"]
        EdgeWAF["Edge WAF & TLS Gateway"]
        AuthEndpoints["/api/v1/auth/me & /api/v1/auth/logout\n(OTP Login arriving on Day 7)"]
        WorkerRouter["Worker Router & Middleware\n- Auth Middleware (Token Hash Validation)\n- RBAC Middleware (Role Verification)"]
    end

    UI --> Router
    Router --> AuthCtrl
    AuthCtrl --> ApiClient
    AuthCtrl --> Vault
    ApiClient --> Vault
    ApiClient --> NetCtrl
    ApiClient -->|HTTPS JSON with Bearer Token| EdgeWAF
    EdgeWAF --> AuthEndpoints
    AuthEndpoints --> WorkerRouter
```

### 10.2 Four-State Authentication Lifecycle
The mobile application transitions through explicit states:
1. `UNINITIALIZED`: App cold-start. Reads hardware secure vault. If token is absent, transitions immediately to `UNAUTHENTICATED`. If token exists, calls `/api/v1/auth/me` with Bearer header to verify backend session validity.
2. `UNAUTHENTICATED`: No active session. Renders `LoginScreen` allowing phone number entry.
3. `AUTHENTICATED`: Validated employee session. Displays `EmployeeShell` and bottom navigation tabs.
4. `AUTHENTICATION_EXPIRED`: Triggered when an active request receives HTTP 401 Unauthorized. Secure vault is wiped, and user is cleanly redirected to login with an informational notice.

### 10.3 Centralized API Client & Network Reliability
- **Request Correlation:** Automatically generates UUID v4 for `X-Request-Id` and attaches it to every outgoing request.
- **Error Normalization:** Parses backend `{ success: false, error: { code, message, requestId, details } }` contracts into strongly-typed `ApiException` subclasses (`UnauthorizedException`, `ForbiddenException`, `ValidationException`, `ServerException`, `NetworkException`, `ApiTimeoutException`).
- **Network Resilience:** Distinguishes `ONLINE`, `OFFLINE`, and `RECONNECTING`. Offline state activates visual banners; weak network connectivity does not falsify attendance punch confirmations.

### 10.4 Zero Fake Data Guarantee
The mobile shell never displays hardcoded, mocked, or fabricated operational numbers. When backend data is not yet available, UI components explicitly render structured empty states (`UNASSIGNED`, `No active shift scheduled for today`).

---

## 11. Web UI Design System & Reusable Component Architecture (`apps/web`)

### 11.1 Zero-Framework High-Performance Edge Components
The shared web platform (`apps/web`) is engineered as a lightweight, zero-framework TypeScript UI system optimized for Cloudflare Pages delivery. Components generate semantic, accessible HTML templates backed by CSS custom properties defined in `apps/web/src/styles/theme.css`.

### 11.2 Component Topology
1. **Layout & Landmarks:**
   - `renderBreadcrumbs`: Hierarchical `<nav aria-label="Breadcrumb">` traversal with accessible separators and `aria-current="page"`.
   - `renderPageHeader`: Standardized title, subtitle, and action button bar.
   - `renderPageContainer`: Enforces maximum content bounds (`1280px`) and responsive padding.
   - `renderContentSection`: Semantic `<section>` containers with `aria-labelledby` bindings.
   - `renderMobileNav`: Responsive drawer dialog (`role="dialog"`, `aria-modal="true"`) with touch targets >= 44px.
2. **Data Presentation & Grids:**
   - `renderDataTable`: Responsive data table featuring column sort indicators (`▲`/`▼`), batch selection checkboxes, row selection highlighting, and empty state fallback.
   - `renderTableToolbar`, `renderSearchField`, `renderFilterSelect`, `renderPagination`: Full operational table controls adhering to WCAG 2.1 AA accessibility guidelines.
3. **Standardized Form System:**
   - `renderTextInput`, `renderSelect`, `renderDateInput`, `renderNumberInput`, `renderCheckbox`, `renderRadioGroup`, `renderToggle`, `renderFileUpload`.
   - `renderPhoneInput`: Mandatory `+91` prefix badge with `[6-9][0-9]{9}` pattern and numeric input mode.
   - `renderValidationMessage`: Accessible error notifications linked via `aria-describedby` and `role="alert"`.
4. **Feedback & Dialogs:**
   - `renderAlert`: 4 semantic variants (`info`, `success`, `warning`, `danger`).
   - `renderModal`: Accessible dialog container with backdrop and close actions.
   - `renderConfirmationDialog`: Explicit destructive action guard styling (`vd-btn-danger`).
   - `renderToast` & `renderToastContainer`: Ephemeral toast notification stack.
5. **Business Badges & Sensitive PII Presentation:**
   - `renderStatusBadge` & `renderRoleBadge`: Semantic mapping of 25+ domain statuses and 14 system roles.
   - `renderMaskedAadhaar`, `renderMaskedPan`, `renderMaskedBankAccount`, `renderMaskedPhone`, `renderMaskedEmail`.
   - `canUserViewSensitivePii`: Enforces that only verified `OPS` roles receive reveal triggers; client, institute, and field roles are strictly locked.
   - `formatPaiseToRupees`: Indian numbering system formatter preventing floating point presentation errors.
6. **Skeleton Loading Feedback:**
   - `renderSkeletonTable`, `renderSkeletonCard`, `renderSkeletonStat`: Non-blocking pulse animation during data fetch.

---

## 12. Client Management & Commercial Billing Architecture (`@vd/api` & `@vd/web`)

### 12.1 Relational Schema Evolution (Migration 0006)
The client enterprise master (`client_companies`) was extended via migration `0006_tiny_plazm.sql` with columns supporting commercial SLAs and billing configurations:
```sql
ALTER TABLE `client_companies` ADD `contract_start_date` text;
ALTER TABLE `client_companies` ADD `contract_end_date` text;
ALTER TABLE `client_companies` ADD `contract_reference` text;
ALTER TABLE `client_companies` ADD `contract_status` text DEFAULT 'ACTIVE' NOT NULL;
ALTER TABLE `client_companies` ADD `contract_terms` text;
ALTER TABLE `client_companies` ADD `billing_rate_paise` integer DEFAULT 0 NOT NULL;
ALTER TABLE `client_companies` ADD `billing_unit` text DEFAULT 'MONTHLY' NOT NULL;
ALTER TABLE `client_companies` ADD `payment_terms_days` integer DEFAULT 30 NOT NULL;
CREATE INDEX `idx_client_contract_status` ON `client_companies` (`contract_status`);
```

### 12.2 Integer Paise Guarantee & Financial Precision
All monetary billing values are strictly represented and stored as positive 64-bit integer paise (`billingRatePaise`). Floating-point currency calculations are strictly disallowed across D1 database columns, Drizzle models, Zod validation schemas, and REST endpoints.
- User input in ₹ Rupees is converted on input (`Rupees * 100`).
- Presentation values are rendered through `formatPaiseToRupees` enforcing Indian numbering separators (e.g. ₹28,500.00).

### 12.3 Multi-Tenant Isolation & IDOR Defense
- `GET /api/v1/clients`: Strictly guarded by `requirePermission(authContext, Permissions.CLIENTS_READ)`. Exclusively available to `OPS` roles. Non-OPS roles receive HTTP 403 Forbidden.
- `POST /api/v1/clients` & `PATCH /api/v1/clients/:id`: Strictly guarded by `requirePermission(authContext, Permissions.CLIENTS_MANAGE)`. Mutating client records is confined to `OPS`.
- `GET /api/v1/clients/:id`: Allows authenticated `CLIENT` users to view their **own** company record (`authContext.clientCompanyId === id`). Cross-tenant IDOR attempts immediately abort with HTTP 403 Forbidden. `INSTITUTE` and `EMPLOYEE` accounts are denied access.

### 12.4 Conflict Detection & Identity Deduplication
Before committing inserts or updates, `ClientService` validates:
1. Unique PAN across client accounts.
2. Unique GSTIN across client accounts.
3. Deduplication of normalized company names (`name.trim().toLowerCase()`) with matching primary phone or primary email. Conflicting attempts return HTTP 409 Conflict.

### 12.5 Granular Multi-Event Audit Logging
Every modification produces immutable audit log records via `AuditService.record`:
- `CLIENT_CREATED`: Logged upon new company registration.
- `CLIENT_STATUS_CHANGED`: Logged with before/after state when account status changes.
- `CLIENT_CONTRACT_UPDATED`: Logged when validity dates or contract references are amended.
- `CLIENT_BILLING_RATE_UPDATED`: Logged with old/new rate paise when commercial billing configurations change.
- `CLIENT_UPDATED`: Logged for general profile field modifications.
Credentials and authorization tokens are strictly sanitized from all before/after snapshots.

---

## 13. Client Portal Login Management & Client Portal Shell Architecture (Day 10)

### 13.1 Database Schema Evolution (Migration 0007)
Migration `0007_eminent_captain_britain.sql` introduced `password_reset_tokens` to manage expiring, single-use credential recovery securely at the edge:
```sql
CREATE TABLE `password_reset_tokens` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`token_hash` text NOT NULL,
	`expires_at` text NOT NULL,
	`used_at` text,
	`ip_address` text,
	`user_agent` text,
	`request_id` text,
	`created_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
	`updated_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
CREATE UNIQUE INDEX `idx_password_reset_tokens_hash` ON `password_reset_tokens` (`token_hash`);
CREATE INDEX `idx_password_reset_tokens_user_id` ON `password_reset_tokens` (`user_id`);
CREATE INDEX `idx_password_reset_tokens_expires_at` ON `password_reset_tokens` (`expires_at`);
```

### 13.2 Client Portal Account Provisioning & Role Binding
- **Endpoint:** `POST /api/v1/clients/:id/users`
- **Authorization:** Confined strictly to `OPS` roles with `CLIENTS_MANAGE`.
- **Role Binding:** Every provisioned portal account is irrevocably bound to `role: 'CLIENT'` and the path-specified `client_company_id`.
- **Password Hashing:** Web Crypto PBKDF2-HMAC-SHA512 with 100,000 iterations and 16-byte random salt. Raw passwords are never stored or returned.
- **Audit Logging:** Emits `CREATE` event on `CLIENT_USER` with sanitized state (zero secret leakage).

### 13.3 Account Status Lifecycle & Session Invalidation
- **Endpoint:** `PATCH /api/v1/clients/:id/users/:userId/status`
- **Transitions:** `ACTIVE`, `INACTIVE`, `SUSPENDED`.
- **Immediate Session Revocation:** When an account is transitioned to `INACTIVE` or `SUSPENDED`, all active sessions in `user_sessions` for that user are immediately invalidated (`revoked_at = CURRENT_TIMESTAMP`). Revoked tokens are rejected with `401 Unauthorized`, and subsequent login attempts fail with `403 Forbidden`.

### 13.4 Cryptographically Secure Single-Use Password Reset Flow
- **Initiation (`POST /api/v1/clients/:id/users/:userId/reset-password`):**
  - Generates 32 bytes cryptographically random token (`generateSessionToken`).
  - Stores only the SHA-256 hash (`token_hash`) in `password_reset_tokens` with 1-hour expiration window.
  - Immediately revokes all active sessions for the user.
  - Delivery provider abstraction: `MockResetDeliveryProvider` enables isolated automated testing in dev/test; `ProductionEmailProvider` guards secrets in production.
- **Redemption (`POST /api/v1/auth/reset-password`):**
  - Computes SHA-256 hash of provided token and looks up `password_reset_tokens`.
  - Enforces `used_at IS NULL` and `expires_at > CURRENT_TIMESTAMP`. Reused or expired tokens are rejected with `401 Unauthorized`.
  - Updates user's `password_hash` with PBKDF2 hash of new password.
  - Marks token `used_at = CURRENT_TIMESTAMP` and revokes any remaining sessions.

### 13.5 Dedicated Client Portal Shell & Scoped Dashboard (`apps/web`)
- **Branded Shell (`renderClientPortalShell`):** Layout dedicated to `/client/*` with corporate client company name, trade brand, active contract status badge, and navigation sidebar (`Dashboard`, `Sites & Locations`, `Deployed Workers`, `Contracts & Billing`).
- **Server-Authoritative Tenant Isolation:** Scoped dashboard API (`GET /api/v1/client/dashboard`) resolves company identity strictly from the verified session `authContext.clientCompanyId`. URL/query parameters are never trusted.
- **Real-Data KPI Cards & Zero Fake Data:**
  - `Contract Status`: Live status enum and contract reference from `client_companies`.
  - `Agreed Billing Rate`: Live rate stored in integer paise, rendered in ₹ Rupees with billing unit and payment terms.
  - `Active Physical Sites`: Real-time SQL count from `sites` (`WHERE client_company_id = ? AND status = 'ACTIVE'`).
  - `Deployed Workers`: Real-time distinct employee count from `deployments` (`WHERE client_company_id = ? AND status = 'ACTIVE'`).
  - Displays explicit, honest empty states when downstream records are pending onboarding in Phase 4.

---

## 14. Candidate Sourcing & Intake Pipeline Architecture (Day 11)

### 14.1 Schema Evolution & Database Architecture (Migration 0008)
```sql
ALTER TABLE `candidates` ADD `aadhaar_hash` text;
ALTER TABLE `candidates` ADD `sourcing_channel` text DEFAULT 'WALK_IN' NOT NULL;
ALTER TABLE `candidates` ADD `referred_by` text;
ALTER TABLE `candidates` ADD `drive_name` text;
ALTER TABLE `candidates` ADD `drive_location` text;
ALTER TABLE `candidates` ADD `institute_id` text REFERENCES institutes(id) ON DELETE set null;
ALTER TABLE `candidates` ADD `notes` text;
DROP INDEX IF EXISTS `idx_candidates_phone`;
CREATE UNIQUE INDEX `idx_candidates_phone` ON `candidates` (`phone`);
CREATE UNIQUE INDEX `idx_candidates_aadhaar_hash` ON `candidates` (`aadhaar_hash`);
CREATE INDEX `idx_candidates_sourcing_channel` ON `candidates` (`sourcing_channel`);
CREATE INDEX `idx_candidates_institute_id` ON `candidates` (`institute_id`);
```

### 14.2 Multi-Channel Sourcing Attribution
Every candidate record captured in the intake pipeline is attributed to one of four authoritative sourcing channels:
1. `WALK_IN`: Candidate applies directly at the physical branch or recruitment office.
2. `REFERRAL`: Candidate referred by an existing workforce member, supervisor, or field agent. Requires `referred_by` attribution metadata.
3. `MOBILIZATION_DRIVE`: Sourced through organized rural or industrial workforce mobilization camps. Requires `drive_name` and optional `drive_location`.
4. `CAMPUS_DRIVE`: Sourced through partner ITIs, polytechnics, or vocational training institutes. Foreign key references `institutes.id`.

### 14.3 Privacy-Preserving Duplicate Defense
- **Phone Deduplication:** All raw phone inputs are normalized through `normalizePhone` (strips country prefix `+91`, leading zeros, dashes, and whitespace). Database-level uniqueness constraint (`idx_candidates_phone`) and pre-insert query check return `HTTP 409 Conflict` on duplicates.
- **Keyed HMAC-SHA256 Aadhaar Deduplication:**
  - Raw 12-digit Aadhaar numbers are never stored in plaintext or logged.
  - Hashing uses Web Crypto API (`crypto.subtle.sign("HMAC", ...)`) with a dedicated edge secret key (`AADHAAR_HMAC_KEY`).
  - Uniqueness is enforced at the database level (`idx_candidates_aadhaar_hash`). A matching hash returns `HTTP 409 Conflict`.
  - Stored references are strictly masked (`XXXX-XXXX-1234`) via `aadhaar_reference`.
  - Internal sensitive hash values (`aadhaar_hash`) are automatically redacted in audit logging and omitted from all public API envelopes.

### 14.4 Enforced Intake State Machine
```mermaid
stateDiagram-v2
    [*] --> SOURCED : POST /api/v1/candidates
    SOURCED --> SCREENING : PATCH /candidates/:id/status
    SOURCED --> REJECTED : Disqualified
    SCREENING --> INTERVIEW_SCHEDULED : Cleared Screening
    SCREENING --> REJECTED : Failed Screening
    INTERVIEW_SCHEDULED --> SELECTED : Assessment Cleared
    INTERVIEW_SCHEDULED --> REJECTED : Assessment Failed
    SELECTED --> ONBOARDING : Phase 3 Pre-Onboarding (Day 13+)
    REJECTED --> [*] : Terminal
```
- **Privileged State Jump Prevention:** New candidate registrations must strictly enter as `SOURCED`. Supplying an advanced state returns `400 Bad Request`.
- **State Transition Guard:** `CandidateService.updateCandidateStatus` verifies valid state machine transitions via `isValidCandidateStatusTransition`. Any disallowed transition throws a `400 Bad Request`.
- **Comprehensive Audit Trail:** Every status change emits an immutable `STATUS_CHANGE` audit log recording `beforeState` and `afterState` without leaking sensitive identity data.

### 14.5 Lifelong Employee Master Architecture Preservation
- Candidates remain in the `candidates` table throughout all recruitment stages.
- No client company foreign key (`client_company_id`) or employee record (`employees`) is created at the intake stage.
- Client assignments remain strictly temporal via `deployments` during Phase 4.

---

## 15. Recruitment Candidate Directory, Search, Filtering & Sensitive-Data Security Architecture (Day 12)

### 15.1 Component Hierarchy & Route Placement
The recruitment candidate directory interface resides under `/ops/recruitment` and is mounted in the shared web application shell (`apps/web`):
```
apps/web/src/
├── components/
│   ├── candidates.ts             # Candidate directory view, modal dossier, and state transition dialogs
│   ├── sensitive.ts              # PII masking (renderMaskedAadhaar, renderMaskedPan, renderMaskedPhone)
│   ├── data-table.ts             # Reusable data table, toolbar, pagination
│   └── layout.ts                 # Breadcrumbs, header, container, section wrapper
├── navigation.ts                 # Active navigation link for OPS role (Phase Day 12)
└── index.ts                      # Export of recruitment components
```

### 15.2 Server-Side Dynamic Search, Multi-Filter & Sorting Architecture
1. **Dynamic Ordering Expression**:
   `CandidateQuerySchema` accepts `sortBy` (`createdAt`, `fullName`, `experienceYears`) and `sortOrder` (`asc`, `desc`). The database layer constructs explicit typed Drizzle ordering expressions:
   ```typescript
   let orderExpr = sortOrder === "asc" ? asc(candidates.createdAt) : desc(candidates.createdAt);
   if (sortBy === "fullName") {
     orderExpr = sortOrder === "asc" ? asc(candidates.fullName) : desc(candidates.fullName);
   } else if (sortBy === "experienceYears") {
     orderExpr = sortOrder === "asc" ? asc(candidates.experienceYears) : desc(candidates.experienceYears);
   }
   ```
2. **Multi-Field Keyword Search**:
   The `search` query parameter dynamically builds a SQL `OR` filter combining `candidates.fullName`, `candidates.phone`, `candidates.email`, and `candidates.trade` via SQLite `LIKE %term%`. Special SQL characters (e.g. `%`, `'`, `"`, `;`) are parameterized safely by Drizzle.
3. **Compound Filtering**:
   Status (`status`), sourcing channel (`sourcingChannel`), and trade (`trade`) are combined cleanly using SQL `AND` operators alongside search expressions and pagination parameters (`limit`, `page`).

### 15.3 Zero-Fake-Data KPI Metric Derivation
All summary cards rendered on the recruitment dashboard derive exclusively from real D1 database records:
- **Total Sourced**: Monotonic count of candidate rows from the current query context.
- **Active In Screening**: Count of records where `status IN ('SOURCED', 'SCREENING', 'INTERVIEW_SCHEDULED')`.
- **Selected**: Count of records where `status = 'SELECTED'`.
- **Sourcing Channels**: Count of distinct non-null sourcing channels currently present in candidate records.

### 15.4 Sensitive Identity Protection Architecture
In full compliance with statutory data privacy requirements and the Indian DPDP Act:
- **Phone Number Masking**: Displayed as `XXXXXX` followed by the last 4 digits (`XXXXXX3210`) in directory tables and summary headers.
- **Aadhaar Masking**: Stored reference `XXXX-XXXX-1234` is presented with an explicit PII locked indicator (`🔒`). Raw 12-digit Aadhaar numbers and internal HMAC hashes (`aadhaar_hash`) are strictly excluded from all web views and public API envelopes.
- **PAN Masking**: Rendered as `XXXXX` followed by the last 5 characters (`XXXXX1234F`).
- **Audit Logging Redaction**: All state change audit logs redact sensitive tokens and PII before writing to the append-only `audit_logs` table.

### 15.5 Confirmation-Based Status Transitions
All pipeline status changes require explicit confirmation through modal dialogs with optional evaluation notes:
```
[Candidate Directory Table / Dossier]
         │ Click "Advance to Screening" / "Disqualify"
         ▼
[Accessible Confirmation Modal]
         │ Captures evaluation notes / reason
         ▼
[PATCH /api/v1/candidates/:id/status]
         │ Validated against ALLOWED_CANDIDATE_STATUS_TRANSITIONS
         ▼
[Immutable Audit Log + Success Notification]
```
Attempts to execute unauthorized or invalid status jumps (e.g. attempting to re-activate a `REJECTED` candidate) are rejected by the server-side state machine with `HTTP 400 Bad Request`.

---

## 16. Candidate Screening, Trade-Specific Scoring & Interview Evaluation Architecture (Day 13)

### 16.1 Screening & Evaluation Schema (Migration 0009)
```sql
CREATE TABLE `candidate_assessments` (
	`id` text PRIMARY KEY NOT NULL,
	`candidate_id` text NOT NULL REFERENCES `candidates`(`id`) ON DELETE cascade,
	`assessor_user_id` text REFERENCES `users`(`id`) ON DELETE set null,
	`trade` text NOT NULL,
	`assessment_date` text NOT NULL,
	`technical_knowledge_score` integer NOT NULL,
	`practical_skill_score` integer NOT NULL,
	`safety_awareness_score` integer NOT NULL,
	`reliability_attitude_score` integer NOT NULL,
	`total_score` integer NOT NULL,
	`outcome` text NOT NULL,
	`notes` text,
	`created_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
	`updated_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL
);

CREATE TABLE `candidate_interviews` (
	`id` text PRIMARY KEY NOT NULL,
	`candidate_id` text NOT NULL REFERENCES `candidates`(`id`) ON DELETE cascade,
	`assessment_id` text REFERENCES `candidate_assessments`(`id`) ON DELETE set null,
	`interviewer_user_id` text REFERENCES `users`(`id`) ON DELETE set null,
	`interview_type` text DEFAULT 'TECHNICAL' NOT NULL,
	`scheduled_at` text NOT NULL,
	`status` text DEFAULT 'SCHEDULED' NOT NULL,
	`outcome` text DEFAULT 'PENDING' NOT NULL,
	`feedback` text,
	`rating` integer,
	`created_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
	`updated_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL
);
```

### 16.2 Standardized Competency Scoring Rubric
Trade competency is evaluated across 4 standardized criteria, each scored on an integer scale from 0 to 25:
1. **Technical / Trade Knowledge (0–25):** Blueprint interpretation, tool selection, equipment operation, tolerances.
2. **Practical Hands-on Skill (0–25):** Execution accuracy, joint quality/finishing, operational speed, craftsmanship.
3. **Safety & PPE Awareness (0–25):** PPE compliance, hazard identification, lockout/tagout awareness, workshop orderliness.
4. **Reliability & Attitude (0–25):** Shift punctuality, communication, teamwork, adherence to supervisor instructions.

**Server-Side Score Authority:** Total score (`0–100`) is computed exclusively on the server as `totalScore = technical + practical + safety + reliability`. Client-submitted totals are disregarded.

### 16.3 Historical Assessment Integrity
- Historical assessments are preserved: multiple assessment attempts generate new records rather than overwriting historical attempts.
- Creating an assessment on a candidate in `SOURCED` state automatically advances their status to `SCREENING`.
- Disqualified/rejected candidates cannot receive new assessments or interviews.

---

## 17. Candidate Onboarding, Joining Kit & Employee Master Creation Architecture (Day 14)

### 17.1 Onboarding Data Model (Migration 0010)
```sql
CREATE TABLE `candidate_onboarding` (
	`id` text PRIMARY KEY NOT NULL,
	`candidate_id` text NOT NULL REFERENCES `candidates`(`id`) ON DELETE cascade,
	`status` text DEFAULT 'INITIATED' NOT NULL,
	`initiated_by_user_id` text REFERENCES `users`(`id`) ON DELETE set null,
	`reviewed_by_user_id` text REFERENCES `users`(`id`) ON DELETE set null,
	`review_notes` text,
	`joining_date` text NOT NULL,
	`reporting_location` text NOT NULL,
	`emergency_contact_name` text,
	`emergency_contact_phone` text,
	`emergency_contact_relation` text,
	`bank_account_number` text,
	`bank_ifsc_code` text,
	`bank_name` text,
	`uan_number` text,
	`esic_number` text,
	`identity_verified` integer DEFAULT 0 NOT NULL,
	`address_proof_verified` integer DEFAULT 0 NOT NULL,
	`bank_details_verified` integer DEFAULT 0 NOT NULL,
	`statutory_forms_signed` integer DEFAULT 0 NOT NULL,
	`medical_fitness_verified` integer DEFAULT 0 NOT NULL,
	`joining_kit_issued` integer DEFAULT 0 NOT NULL,
	`created_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
	`updated_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL
);
CREATE UNIQUE INDEX `idx_onboarding_candidate_unique` ON `candidate_onboarding` (`candidate_id`);
```

### 17.2 The 6 Statutory Verification Gates
Onboarding review and approval requires 100% completion of the following 6 gates:
1. `identity_verified`: Verification of government photo identity (Aadhaar / Voter ID).
2. `address_proof_verified`: Proof of permanent / current residence verification.
3. `bank_details_verified`: Direct deposit verification via cancelled cheque or passbook copy.
4. `statutory_forms_signed`: Mandatory EPF Form 11 and Payment of Gratuity Form F nomination.
5. `medicalFitnessVerified`: Fit-to-work industrial health checkup confirmation.
6. `joiningKitIssued`: Physical or digital issuance of joining kit instructions, PPE guidelines, and safety code.

### 17.3 The Lifelong Employee Master Architecture
```
                               Candidate Sourcing & Intake Pipeline
                                                │
                          [SOURCED] ──► [SCREENING] ──► [INTERVIEW_SCHEDULED]
                                                              │
                                                              ▼
                                                         [SELECTED]
                                                              │
                                                              ▼ (POST /onboarding)
                                                    [candidate_onboarding]
                                                              │
                                                              ▼ (6 Verification Gates)
                                                     Status: APPROVED
                                                              │
                                                              ▼ (POST /convert-to-employee)
                                                     [employees] TABLE
                                                    Lifelong Employee Master
                                                (Zero client_company_id!)
                                                              │
                                                              ▼
                                                        [deployments]
                                                   (Client assignment in Phase 4)
```

**Non-Negotiable Architecture Invariant:**
- The `employees` table **NEVER contains `client_company_id`**.
- An employee is employed by VD Workforce, not the client. Client assignments belong strictly to the `deployments` table.
- Conversion creates a unique sequential Employee Code formatted as `VDWF-{YEAR}-{0001}` and sets candidate status to `HIRED` and onboarding to `COMPLETED`.
- Duplicate conversion attempts are rejected with `HTTP 409 Conflict`.

---

## 18. Worksites Management & Geospatial Geofencing Architecture (Day 15)

Worksites define physical, operational client deployment locations with server-validated GPS coordinates and geofence radii.

```mermaid
flowchart TD
    Client["Client Company\n(client_companies)"] -->|1:N| Site["Job Worksites\n(sites)"]
    Site -->|latitude, longitude| Geofence["Server Geofencing Engine\n- Bounds: Lat [-90,90], Lng [-180,180]\n- Radius: [20m, 5000m]\n- Policy: GPS / QR / FACE / BIOMETRIC"]
    Site -->|1:N| Deployment["Employee Deployments\n(deployments)"]
    Site -.->|Optional 1:N| Shift["Site-Specific Shifts\n(shifts.site_id)"]
```

### 18.1 Worksites Schema Definition (`sites`)
- `id` (text primary key UUID v4)
- `client_company_id` (foreign key -> `client_companies.id` with `onDelete: restrict`)
- `site_name` (text, not null)
- `site_code` (text, optional unique per client)
- `description` (text, operational notes, added in migration 0011)
- `address` (text)
- `latitude` (real, checked [-90, 90])
- `longitude` (real, checked [-180, 180])
- `geofence_radius_meters` (integer, default 100m, range 20m–5000m)
- `punch_policy` (`GPS`, `QR`, `FACE`, `BIOMETRIC`)
- `status` (`ACTIVE`, `INACTIVE`)
- `created_at`, `updated_at` (timestamps)

### 18.2 Server-Side Geospatial & Multi-Tenant Rules
- Validates latitude and longitude jointly: both must be supplied or both omitted.
- Coordinates must be finite numbers within standard spherical bounds.
- Multi-tenant client isolation: client portal users can list and inspect only their own company's worksites. Cross-client query attempts fail closed with `403 Forbidden`.

---

## 19. Work Shifts Master Architecture (Day 16)

Work shifts govern the operational schedule for deployed workforce, supporting both client-wide default timings and site-specific customizations.

```mermaid
flowchart LR
    ShiftModel["Shift Master\n(shifts)"] --> ClientScope["Client-Wide Scope\n(site_id IS NULL)"]
    ShiftModel --> SiteScope["Site-Specific Scope\n(site_id IS NOT NULL)"]
    ShiftModel --> DurationEngine["Shift Duration Engine\ncalculateShiftWorkingDurationMinutes()"]
    DurationEngine --> Daytime["Daytime Shift\n(endTime > startTime)"]
    DurationEngine --> Overnight["Overnight Shift\n(endTime < startTime, +1440m gross)"]
```

### 19.1 Overnight Shift & Working Duration Computation
The shared calculation utility `calculateShiftWorkingDurationMinutes` deterministically computes net working hours:
$$\text{Gross Minutes} = \begin{cases} \text{End} - \text{Start} & \text{if End} \ge \text{Start} \\ (\text{End} + 1440) - \text{Start} & \text{if End} < \text{Start (Overnight)} \end{cases}$$
$$\text{Net Working Minutes} = \text{Gross Minutes} - \text{Break Minutes}$$
- Rejects shifts where `breakDurationMinutes >= grossDurationMinutes`.
- Rejects shifts where net working duration is less than 30 minutes.

---

## 20. Workforce Deployments Engine & Lifecycle Operations (Day 15 & Day 16)

The deployment engine models worker assignments to client worksites and shifts, guaranteeing data integrity across transfers, terminations, and completions without mutating the Lifelong Employee Master.

```mermaid
stateDiagram-v2
    [*] --> ACTIVE: POST /api/v1/deployments\n(Cross-client validation)
    
    ACTIVE --> ACTIVE: PATCH /api/v1/deployments/:id\n(Notes, trade, billing rate)
    
    ACTIVE --> TRANSFERRED: POST /api/v1/deployments/:id/transfer\n(Closes previous assignment)
    TRANSFERRED --> [*]: Historic record preserved
    
    ACTIVE --> COMPLETED: POST /api/v1/deployments/:id/end\n(Contract fulfillment)
    ACTIVE --> TERMINATED: POST /api/v1/deployments/:id/end\n(Premature termination)
    
    COMPLETED --> [*]: Terminal state (immutable)
    TERMINATED --> [*]: Terminal state (immutable)
```

### 20.1 Atomic Transfer Engine
When a worker is transferred (`POST /api/v1/deployments/:id/transfer`):
1. The active deployment is updated to `status = 'TRANSFERRED'` with `end_date = effectiveDate` and transition audit notes.
2. A new active deployment is created with `status = 'ACTIVE'`, `start_date = effectiveDate`, linked to the target client company, worksite, and optional shift.
3. Both deployment records are linked via audit logs and returned in the API response.
4. The Employee Master identity remains completely unchanged and lifelong.

### 20.2 Financial Integrity Guarantee
- Every deployment records `billing_rate_paise` strictly as an integer in paise (e.g. ₹50,000/mo = `5000000`).
- No floating-point rounding errors can ever occur in billing or payroll computations.

---

## 21. Overtime Calculation Engine & Approval Workflow (Day 17 & Day 18)

The overtime subsystem establishes an automated, auditable pipeline from daily biometric attendance punches to payroll calculation and client billing.

```mermaid
flowchart TD
    Attendance["Attendance Punch Pair\n(Actual Working Minutes)"] --> CalcEngine["Overtime Calculation Engine\nOvertimeService.calculateOvertime()"]
    ShiftRules["Shift Scheduled Minutes\n(Net Working Duration)"] --> CalcEngine
    
    subgraph EngineRules["Statutory Calculation Rules"]
        Diff["Excess = Actual - Scheduled"] --> Threshold{"Excess >= 30m?"}
        Threshold -- No --> ZeroOT["OT Minutes = 0"]
        Threshold -- Yes --> Rounding["15m Block Rounding Down\nfloor(Excess / 15) * 15"]
        Rounding --> RateCalc["Derived Hourly Rate (Paise)\nround(MonthlyRate / (26 * 8))"]
        RateCalc --> Multiplier["Statutory 2.0x Multiplier\n(Factories Act 1948)"]
        Multiplier --> PayCalc["Estimated Pay (Paise)\nround((OT Mins / 60) * HourlyRate * Multiplier)"]
    end
    
    CalcEngine --> EngineRules
    PayCalc --> Record["Record Overtime Claim\n(overtime_requests: PENDING)"]
    Record --> UniqueKey["Idempotency Protection\n(Unique index: attendance_record_id)"]
    
    subgraph Approvals["Dual-Channel Approval Queues"]
        ClientQueue["Client Supervisor Portal\nPermission: OWN_OVERTIME_APPROVE\nChannel: CLIENT_PORTAL\nEnforces client_company_id boundary"]
        OpsQueue["Central Operations Desk\nPermission: OVERTIME_MANAGE\nChannel: OPS_ADMIN\nPlatform-wide verification"]
    end
    
    Record --> Approvals
    Approvals --> Approved["APPROVED State\n(Locks OT for Payroll & Client Invoice)"]
    Approvals --> Rejected["REJECTED State\n(Requires mandatory operational reason)"]
```

### 21.1 Mathematical Formulas & Financial Integrity
1. **Statutory Threshold & Rounding:**
   $$\text{Excess Minutes} = \text{Actual Work Minutes} - \text{Scheduled Work Minutes}$$
   $$\text{Eligible OT Minutes} = \begin{cases} 0 & \text{if Excess Minutes} < 30 \\ \lfloor \frac{\text{Excess Minutes}}{15} \rfloor \times 15 & \text{if Excess Minutes} \ge 30 \end{cases}$$
2. **Derived Hourly Rate:**
   $$\text{Hourly Rate (Paise)} = \text{round}\left( \frac{\text{Monthly Billing Rate (Paise)}}{26 \times 8} \right)$$
3. **Overtime Pay Computation:**
   $$\text{Estimated Pay (Paise)} = \text{round}\left( \frac{\text{Eligible OT Minutes}}{60} \times \text{Hourly Rate (Paise)} \times \text{Multiplier} \right)$$
   All monetary amounts are strictly persisted and computed in integer paise, eliminating rounding discrepancies.

### 21.2 Idempotency & Tenant Isolation Guarantees
- **Atomic Idempotency:** The `attendance_record_id` column in `overtime_requests` has a unique constraint. Recalculating overtime for the same attendance entry performs an in-place update and generates an `OVERTIME_RECALCULATED` audit log.
- **Tenant IDOR Protection:** Client portal users can strictly only view and approve overtime claims within their assigned `client_company_id`. Attempts to approve records belonging to other tenants fail with HTTP 403 Forbidden.

---

## 22. Attendance Supervisor System Architecture (Post-Day 32 Priority Milestone)

The Attendance Supervisor subsystem enables Operations-assigned site supervisors to record daily attendance for deployed workers while preserving the central VD Workforce platform as the single authority for all duration, overtime, and financial calculations.

```mermaid
flowchart TD
    OpsAdmin["Operations Manager\nPermission: SUPERVISOR_ASSIGNMENTS_MANAGE"] -->|Assign Supervisor| AssignTable["attendance_supervisor_assignments\n(supervisorUserId, clientCompanyId, siteId, shiftId, status)"]
    
    subgraph SupervisorField["Field Supervisor Web / Mobile App"]
        SupUser["Supervisor User\nPermission: SUPERVISOR_ATTENDANCE_RECORD"]
        RosterView["Site Roster View\n(GET /api/v1/supervisors/roster)"]
        BatchFill["Raw Time & Break Submissions\n(inTime, outTime, breakIntervals)"]
    end
    
    AssignTable -->|Scope Verification| SupUser
    SupUser --> RosterView
    RosterView --> BatchFill
    
    subgraph CentralAuthority["VD Workforce Central Server (Authoritative Engine)"]
        Ingestion["SupervisorService.submitAttendance()\nPOST /api/v1/supervisors/attendance"]
        ValidateScope["verifySupervisorScope()\nEnforce site/client/dates"]
        CalculateMinutes["Central Duration Calculation\ngrossMinutes = out - in\nnetMinutes = grossMinutes - breakMinutes\nFlag Lateness against Shift Grace"]
        StoreAttendance["attendance_records\nentrySource = 'SUPERVISOR'\nrecordedByUserId\ntotalBreakMinutes\nbreakIntervals"]
        StorePunches["attendance_punches\npunchMethod = 'SUPERVISOR'"]
        OvertimeHandoff["OvertimeService.calculateOvertime()\n(Existing Day 17 OT Engine)"]
        AuditTrail["AuditService.log()\n(Mandatory reason for corrections)"]
    end
    
    BatchFill --> Ingestion
    Ingestion --> ValidateScope
    ValidateScope --> CalculateMinutes
    CalculateMinutes --> StoreAttendance
    StoreAttendance --> StorePunches
    StoreAttendance --> OvertimeHandoff
    StoreAttendance --> AuditTrail
    
    OvertimeHandoff -->|Generate OT Claim (PENDING)| OTQueue["Central Overtime Queue\n(Client & Ops Dual Approval)"]
```

### 22.1 Invariants & Security Controls
1. **Central Authority Principle:** Supervisor devices transmit raw timestamps and break interval boundaries. All math (working minutes, break duration, lateness flags, overtime thresholds, and payable amounts) is executed exclusively on the Cloudflare backend.
2. **Strict Scope Verification:** Supervisors cannot view rosters or submit attendance outside their active `(client_company_id, site_id, shift_id)` assignment window. Cross-client attempts return HTTP 403 Forbidden.
3. **No Duplicate Engines:** Attendance records created by supervisors feed into the identical Day 17 `OvertimeService` pipeline, ensuring identical 30-minute threshold and 15-minute chunk floor rules apply uniformly.
4. **Mandatory Correction Auditing:** Modifying existing records requires a descriptive justification string ($\ge 5$ characters) written to `audit_logs` with actor attribution.

---

## 23. Statutory PF & ESIC Calculation Engine Architecture (Day 33)

The Statutory PF and ESIC calculation engine executes authoritative, deterministic statutory computations under the Employees' Provident Funds and Miscellaneous Provisions Act, 1952 and the Employees' State Insurance Act, 1948. It seamlessly consumes pro-rated gross earnings and approved overtime pay from the Day 32 payroll engine and guarantees 100% integer paise precision with full calculation breakdown persistence.

```mermaid
flowchart TD
    Day32["Day 32 Payroll Engine\n(proRatedBasicPaise, totalGrossEarningsPaise, otPayPaise, payableDays)"] --> Engine["StatutoryService.calculateEmployeeStatutory()"]
    
    subgraph PF["EPF Act 1952 Engine (calculatePf)"]
        PFEligible{"PF Applicable?"}
        PFWages["pfWagesPaise = min(proRatedBasicPaise, pfWageCeilingPaise)\n(Default ceiling: 1,500,000 paise / ₹15,000)"]
        PFEmp["pfEmployeePaise = round(pfWagesPaise * 12%)"]
        PFEmprTotal["pfEmployerPaise = round(pfWagesPaise * 12%)"]
        PFEps["pfEpsPaise = min(125,000, round(epsWages * 25/300))\n(Statutory EPS ₹1,250 monthly cap)"]
        PFEpf["pfEpfPaise = max(0, pfEmployerPaise - pfEpsPaise)"]
        PFEdli["pfEdliPaise = round(epsWages * 0.50%)"]
        PFAdmin["adminChargesPaise = round(pfWagesPaise * 0.50%)"]
    end

    subgraph ESIC["ESI Act 1948 Engine (calculateEsic)"]
        ESICEligible{"ESIC Applicable?"}
        ESIThreshold{"Gross without OT\n<= ₹21,000 ceiling?"}
        ESICWages["esicWagesPaise = totalGrossEarningsPaise\n(Includes approved OT pay)"]
        DailyWage{"Average Daily Wage\n<= ₹176 exemption limit?"}
        ESICEmpZero["esicEmployeePaise = 0\n(Daily Wage Exemption)"]
        ESICEmp["esicEmployeePaise = Rule 57 Round Up\nMath.ceil(rawPaise / 100) * 100"]
        ESICEmpr["esicEmployerPaise = Rule 57 Round Up\nMath.ceil(rawPaise / 100) * 100"]
    end

    subgraph Persistence["Authoritative Persistence & Audit"]
        NetSalary["netSalaryPaise = grossEarningsPaise - (pfEmp + esicEmp + pt)"]
        D1Upsert["INSERT / UPDATE statutory_calculations\n(payroll_period_id, employee_id) UNIQUE"]
        AuditLog["AuditService.log()\n(Statutory calculation tracked)"]
    end

    Engine --> PFEligible
    PFEligible -->|Yes| PFWages --> PFEmp --> PFEmprTotal --> PFEps --> PFEpf --> PFEdli --> PFAdmin
    PFEligible -->|No / Exempt| PFEmpZero["pfEmployee = 0, pfEmployer = 0"]

    Engine --> ESICEligible
    ESICEligible -->|Yes| ESIThreshold
    ESIThreshold -->|Yes| ESICWages --> DailyWage
    ESIThreshold -->|No: Exceeds ₹21k| ESICExempt["esicEmployee = 0, esicEmployer = 0\nReason: WAGE_CEILING_EXCEEDED"]
    DailyWage -->|Yes: <= ₹176| ESICEmpZero --> ESICEmpr
    DailyWage -->|No: > ₹176| ESICEmp --> ESICEmpr

    PFAdmin --> NetSalary
    PFEmpZero --> NetSalary
    ESICEmpr --> NetSalary
    ESICExempt --> NetSalary

    NetSalary --> D1Upsert --> AuditLog
```

### 23.1 Statutory Invariants & Mathematical Rules
1. **100% Integer Paise Math:** All earnings, thresholds, ceilings, contributions, and net payouts are calculated and persisted strictly as integer paise. Fractional paise from percentage multiplication are handled using explicit rounding policies before persisting.
2. **Statutory EPS Ceiling Capping:** Pursuant to Paragraph 3(1) of the Employees' Pension Scheme, 1995, employer EPS contributions are strictly capped at ₹1,250 (125,000 paise) per month ($8 \frac{1}{3}\%$ of ₹15,000 wage ceiling). The remainder of the 12% employer share is credited to EPF.
3. **ESIC Overtime Exclusion for Eligibility vs Wage Base:** Overtime pay is strictly excluded when evaluating the ₹21,000 gross wage threshold for statutory eligibility. For eligible employees, overtime pay is included in the wage base for the 0.75% employee and 3.25% employer contributions.
4. **ESI Rule 57 Rounding:** Under statutory ESI Rule 57, contributions payable by employee and employer are rounded up to the next higher rupee (`Math.ceil(rawPaise / 100) * 100`). Standard round-half-up and exact nearest-paise rounding modes are configurable on a per-policy basis.
5. **Daily Wage Exemption ($\le$ ₹176/day):** Employees whose average daily wage is $\le$ ₹176 (17,600 paise) are exempt from the 0.75% employee contribution. The employer remains obligated to remit the 3.25% employer contribution.
6. **Compound Idempotency Guarantee:** A compound unique index `idx_statutory_calc_period_emp` on `(payroll_period_id, employee_id)` in SQLite/D1 prevents duplicate calculation records for the same payroll period and employee. Re-calculating updates the existing row in place and produces an audited revision.

---

## 24. Days 34–40: Advances, Salary Ledger, Lifecycle, Bank Export & Compliance Architecture

### 24.1 Advances & Recovery Partitioning
- **Zero-Leakage Integer Partitioning:** When disbursing employee advances in installments (e.g. ₹10,000 in 3 installments), integer division remainder (`advanceAmount % installments`) is absorbed onto the final installment schedule (`scheduledAmount = i === count ? remaining : Math.min(amt, remaining)`), guaranteeing $\sum \text{Installments} \equiv \text{Principal}$.
- **Net Pay Protection:** Deductions cannot reduce take-home pay below zero (`netPay = Math.max(0, gross - totalDeductions)`). Advance recoveries are paused/capped if available earnings are insufficient.

### 24.2 Per-Component Salary Ledger (`salary_ledger_entries`)
- Every payroll run records double-sided immutable ledger rows for audit reconciliation:
  - `EARNING`: Basic, HRA, Conveyance, Special Allowance, Overtime, Bonus.
  - `STATUTORY_DEDUCTION`: PF Employee, ESIC Employee, Professional Tax (PT), Labour Welfare Fund (LWF).
  - `OTHER_DEDUCTION`: Advance Recovery, Uniform, PPE, Mess/Canteen.
  - `EMPLOYER_CONTRIBUTION`: PF Employer, ESIC Employer, LWF Employer.
  - `NET_PAY`: Authoritative Net Payable Amount.
- Ledger reconciliation verifies: $\text{Total Earnings} - \text{Total Employee Deductions} \equiv \text{Total Net Pay}$ with 0 paise variance.

### 24.3 Payroll Run Lifecycle & Strict Maker-Checker
- State transitions: `DRAFT` $\to$ `PENDING_APPROVAL` $\to$ `FINALIZED` $\to$ `LOCKED`.
- **Maker-Checker Separation:** The user who created the draft (`initiatedByUserId`) is strictly forbidden by the server from approving or finalizing the run (`initiatedByUserId !== approvedByUserId`).
- **Rejection Workflow:** Authorized checkers can reject a run with a mandatory reason, resetting the status to `REJECTED` and auditing the rejection reason.
- **Controlled Rerun:** Re-running a payroll run recalculates earnings and deductions only if the run is in `DRAFT` or `PENDING_APPROVAL`. Once `FINALIZED` or `LOCKED`, records are completely immutable.

### 24.4 Bank Salary-Transfer Adapter & Payslips
- **NEFT/RTGS CSV & TXT Export:** Standard corporate layout with Beneficiary Name, Account Number, IFSC, Net Amount (Rupees), and Reference ID.
- **Batch Reconciliation:** Automatically verifies that batch total equals the sum of payslips' net pay before allowing export.
- **Payslips:** Rendered as print-ready HTML with amount in words and masked PII (Bank account, PAN).

### 24.5 Statutory Compliance Backend & Labour Licences
- **Labour Licences (`labour_licences`):** Manages CLRA Principal, CLRA Contractor, Factory Act, and Shop & Establishment licences. Status is dynamically computed (`ACTIVE`, `EXPIRING_SOON` if $\le$ 30 days, `EXPIRED` if past `validTo`).
- **EPFO Electronic Challan cum Return (ECR):** Official `#~#` delimited text file generator.
- **ESIC Monthly Return:** CSV format return with IP Numbers and Gross Wages.
- **Payment of Bonus Act, 1965 (Form C):** Annual register of bonus paid with 30-day working threshold.
- **Compliance Tasks Workflow:** Automatic generation of recurring statutory tasks with due-date tracking and strict integrity (cannot mark `SUBMITTED` or `COMPLIED` without verified challan reference).









