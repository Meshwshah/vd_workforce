# VD Workforce — System Rules & Engineering Invariants

**Document ID:** `RULES-VDWF-V1.0`  
**System:** VD Workforce ERP + Client Portal + Employee Mobile App + Institute Portal  
**Authority:** Project Lead Architect & Engineering Standards  
**Status:** Mandatory Engineering Policy  
**Last Updated:** 21 October 2026 (Day 17 & Day 18 Complete)  

---

## 1. Architectural & Technology Constraints

### Rule 1.1: Cloudflare-First / Cloudflare-Only Infrastructure
The platform is built strictly on the Cloudflare serverless edge ecosystem. 
- **Permitted Technologies:**
  - **Edge Runtime:** Cloudflare Workers (`@vd/api`).
  - **Relational Storage:** Cloudflare D1 (SQLite-compatible edge database via Drizzle ORM).
  - **Object Storage:** Cloudflare R2 (S3-compatible, zero-egress bucket storage).
  - **Asynchronous Processing:** Cloudflare Queues & Scheduled Cron Triggers.
  - **Web Frontend Hosting:** Cloudflare Pages (React / Vite single-page applications).
  - **Local Development / CLI:** Wrangler CLI and Miniflare.
- **Strictly Prohibited Technologies:**
  - **External Backend as a Service (BaaS):** Supabase, Firebase, Appwrite, Backendless.
  - **External Authentication SaaS:** Clerk, Auth0, Okta, Firebase Auth, Stytch.
  - **Hyperscale VM / Container Hosting:** AWS (EC2, ECS, RDS), Google Cloud (GCE, Cloud Run, Cloud SQL), Azure VMs.
  - **Serverless / Database SaaS:** Vercel, Netlify, PlanetScale, Neon, Upstash, Prisma Data Platform.
  - **Alternative ORMs:** Prisma, TypeORM, Sequelize (Drizzle ORM is the mandatory data access layer).

---

## 2. Database & Data Modeling Invariants

### Rule 2.1: Migration Immutability & Append-Only History
1. Migrations already applied to source control are **immutable**.
   - Migrations `0000_loving_unus.sql` through `0012_overtime_engine_expansion.sql` must **never** be edited, deleted, re-ordered, or replaced.
2. Any new database schema changes must be produced as new, forward-only migration scripts (`0013_...sql`).
3. Destructive schema alterations (e.g., `DROP TABLE`, `DROP COLUMN`, altering primary keys) are prohibited in single-step migrations. Any breaking changes must follow an expand-and-contract multi-phase strategy.

### Rule 2.2: Decoupling of Employee Master from Corporate Clients
- The `employees` table represents durable employment with VD Workforce.
- `employees` **MUST NEVER** contain a `client_company_id` foreign key.
- A worker's assignment to a client company, job site, and work shift is strictly dynamic and historical. It is modeled **exclusively** through the `deployments` table.
- Queries seeking current client assignments must join via active records in `deployments` (`WHERE status = 'ACTIVE'`).

### Rule 2.3: The Integer Paise Financial Guarantee
- Floating-point representations (`FLOAT`, `REAL`, `DOUBLE`, `DECIMAL` with rounding bugs) are strictly forbidden for monetary data.
- Every currency value in the database, API contracts, and calculations must be represented as an **integer in Indian Paise** (₹1 = 100 paise):
  - Base salary, HRA, DA, Special Allowances: stored in paise.
  - Overtime rates, hourly rates, daily rates: stored in paise.
  - Statutory deductions (EPF, ESIC, PT, TDS): calculated and stored in paise.
  - Invoices (subtotals, CGST, SGST, IGST, invoice totals): stored in paise.
- Conversions to Rupees (`₹`) are permitted **only** at the final presentation/display layer in UI views or PDF generators.

### Rule 2.4: Candidate Onboarding & Employee Master Conversion Invariants
1. A candidate can only enter onboarding if their recruitment status is `SELECTED`.
2. A candidate cannot be converted to Employee Master (`employees`) unless their onboarding record is in `APPROVED` status with all 6 statutory checklist items verified (Identity, Address Proof, Bank Details, Statutory Forms, Medical Fitness, Joining Kit).
3. Employee creation must generate an immutable, unique `employee_code` formatted as `VDWF-{YYYY}-{0001}`.
4. Converting a candidate to an Employee Master updates the candidate status to `HIRED` and onboarding status to `COMPLETED`.
5. Duplicate conversion attempts must fail safely with HTTP 409 Conflict.
6. The created Employee Master record must have zero client assignment. Client assignment is deferred strictly to `deployments`.

### Rule 2.5: Overtime Calculation & Approval Invariants
1. **Statutory Threshold & Rounding:** Overtime requires a minimum 30-minute threshold of excess work beyond net scheduled shift duration (break subtracted). Excess duration under 30 minutes yields 0 OT minutes. Eligible excess is rounded down to 15-minute blocks (`Math.floor(excess / 15) * 15`).
2. **Double Rate Multiplier:** Overtime uses the standard $2.0\times$ multiplier under the Indian Factories Act 1948 unless custom SLA terms apply.
3. **Integer Paise Financial Guarantee:** Derived hourly wage and overtime compensation must strictly use integer paise rounding (`Math.round(...)`), with zero floating-point currency calculations.
4. **Idempotency on Attendance Record:** `overtime_requests` enforces a unique index on `attendance_record_id`. Recalculating overtime for the same attendance entry updates in place with an `OVERTIME_RECALCULATED` audit trail, preventing duplicate payroll liability.
5. **Dual Approval Queues & Tenant Isolation:** Client supervisors can approve only claims within their client perimeter (`OWN_OVERTIME_APPROVE`). Ops admins possess platform-wide clearance (`OVERTIME_MANAGE`). Rejections require an explicit operational reason of at least 3 characters.

---

## 3. Security, Authentication & Data Protection

### Rule 3.1: Fail-Closed Security & Deny by Default
- All endpoints outside explicitly public routes (`/health`, `/api/v1/auth/login`) must enforce authentication middleware.
- If a token is expired, invalid, revoked, or missing, the request must fail immediately with `401 Unauthorized`.
- If an authenticated user lacks the required permission or attempts to access a cross-tenant resource, the request must fail immediately with `403 Forbidden`.
- No route handler may proceed on ambiguous access states.

### Rule 3.2: Native Cryptography Standards
- Passwords must be hashed using the W3C Web Crypto API (`crypto.subtle`):
  - Algorithm: **PBKDF2-HMAC-SHA512**.
  - Iteration Count: **100,000 iterations**.
  - Salt: **16 cryptographically secure random bytes** generated via `crypto.getRandomValues()`.
- Bearer session tokens must consist of **32 cryptographically secure random bytes** (base64url-encoded).
- Raw bearer session tokens are **NEVER** stored in the database. Only their SHA-256 hex digest (`token_hash`) is persisted.
- Brute-force protection: 5 consecutive failed login attempts on an identifier lock the account for 15 minutes (`login_attempts.locked_until`).

### Rule 3.3: Statutory PII Protection & Redaction
- Indian statutory identifiers must be protected:
  - **Aadhaar Number (12 digits):** Never exposed in full in general API responses. Must be masked as `XXXXXXXX` + last 4 digits (e.g., `XXXXXXXX1234`).
  - **PAN (10 alphanumeric):** Masked as `XXXXXX` + last 4 characters (e.g., `XXXXXX1234`).
  - **Bank Account Number:** Masked showing only the last 4 digits (e.g., `XXXXXXXXXXXX5678`).
- Plaintext passwords, bearer tokens, and session secrets must **NEVER** appear in:
  - Application logs (`console.log`, console errors).
  - API error response bodies.
  - Audit log payloads (`old_values` or `new_values` must use `[REDACTED]`).

### Rule 3.4: Server-Side Multi-Tenant Data Isolation
- Client users (`clientCompanyId != null`) must be strictly constrained to their own organization's data.
- Tenant isolation must be enforced in the SQL query where-clauses, not via client-side filtering.
- Prevent Insecure Direct Object References (IDOR): Any lookup by ID (e.g., `GET /deployments/:id`) must verify `AND client_company_id = :tenantId` when executed by a client user.

### Rule 3.5: Private Cloudflare R2 Document Storage Invariants
1. **Zero Public Storage:** Cloudflare R2 buckets (`DOCUMENTS`) are strictly private. Public bucket access and direct public object URLs are permanently forbidden.
2. **Server-Generated Object Keys:** Storage keys are strictly generated server-side following the pattern `documents/{ownerType}/{ownerId}/{documentId}.{ext}`. Client-supplied paths and keys are unconditionally ignored.
3. **Mandatory Centralized Upload Validation:** All uploads must pass `validateUploadFile`:
   - Reject empty files (0 bytes) and oversized files (> 10MB).
   - Allow only `.pdf`, `.jpg`, `.jpeg`, `.png`.
   - Reject dangerous executable/script extensions (`.exe`, `.sh`, `.bat`, `.cmd`, `.js`, `.php`, `.svg`, etc.).
   - Verify binary magic bytes signatures (`%PDF-`, SOI+Marker, `\x89PNG`).
   - Detect and reject path traversal attempts (`..`, `\`, `/`).
4. **Enforce Tenant Boundaries on Documents (IDOR Defense):** Document retrieval must verify that the requesting user's tenant matches the document owner before streaming. Denied attempts must log audit events with status `DENIED`.
5. **No Exposure of Storage Credentials:** Raw R2 storage keys and internal storage paths must never appear in public API response envelopes.

### Rule 3.6: Web Application Shell & Role Boundary Invariants
1. **UX-Only Frontend Route Guards:** Frontend route guards provide navigation guidance and role-aware UX only. Authoritative authorization remains strictly enforced on the server.
2. **Untrusted Client Tenant Identity:** The Client Web Portal must NEVER determine tenant identity from URL parameters, query parameters, localStorage, or frontend state. The verified server session `authContext.clientCompanyId` is the sole authority.
3. **Field Employee Confinement:** The `EMPLOYEE` role is confined to the mobile app. Web requests by field workers must render a controlled notice redirecting them to the mobile application without exposing administrative or client UI views.

---

## 4. Code Quality & Monorepo Governance

### Rule 4.1: Strict TypeScript Enforcement
- TypeScript `strict` mode is enabled across the monorepo.
- `noImplicitAny: true`, `strictNullChecks: true`, and `noUncheckedIndexedAccess: true` are mandatory.
- Use of the `any` keyword is prohibited. Complex types must use `unknown`, typed generics, or specific Discriminated Unions.
- All request payloads and query parameters must be validated with Zod schemas before being processed by application services.

### Rule 4.2: Clean Monorepo Package Boundaries
- **`apps/api`**: Owns HTTP routing, middleware, controllers, and services. It depends on `@vd/shared` and `@vd/database`.
- **`packages/database`**: Owns Drizzle schemas, migrations, relations, and database connection factories. It depends on `@vd/shared`.
- **`packages/shared`**: Pure TypeScript. Contains permission matrices, validation schemas, PII masking functions, constants, and shared domain interfaces. It must **never** depend on Node.js-specific modules, database drivers, or HTTP frameworks.
- **`apps/web`**: Owns UI components, state management, and Pages deployment. Depends on `@vd/shared`.
- **`apps/mobile`**: Flutter mobile application for field employees. Consumes `@vd/api` REST contracts.

### Rule 4.3: Testing Discipline
- No feature is considered complete without automated tests.
- Every new route, business service, security middleware, and database schema change must be accompanied by Vitest unit or integration tests.
- CI must verify that `pnpm run typecheck`, `pnpm run lint`, and `pnpm test` pass with 100% success before any code merges.

---

## 5. Development Cadence & Living Documentation Rules

### Rule 5.1: Faithful Living Documentation
1. The 7 root-level documentation files must remain strictly synchronized with the repository state:
   - `prd.md`
   - `architecture.md`
   - `rules.md`
   - `design.md`
   - `tasks.md`
   - `memory.md`
   - `report.md`
2. **Never document unbuilt features as implemented.** If a feature is scheduled for Day 15, it must be marked as future work in `tasks.md` and absent from the "current implementation" sections of `architecture.md`.
3. Update documentation in the **same development task** as the code changes.

### Rule 5.2: Sequential Development & Scope Discipline
1. The 60-day development plan must be executed strictly in day-by-day order.
2. **Do not skip ahead** to future days.
3. **Do not invent business features** not specified in the *VD Workforce Project Overview Report* or *Project Timeline*.
4. Any business rule or data relationship that is ambiguous or not defined in the source documents must be formally tagged as:
   `REQUIRES CONFIRMATION`
   and escalated to the product stakeholders before implementation.

---

## 6. Mobile Application Engineering & Security Invariants

### Rule 6.1: Hardware-Backed Secure Token Storage
- Mobile session tokens must be stored exclusively in platform hardware vaults (`flutter_secure_storage` backed by Android Keystore / EncryptedSharedPreferences and iOS Keychain).
- **Prohibited Storage Mechanisms:** SharedPreferences, plaintext files, SQLite database fields, and hardcoded variables are forbidden for authentication tokens.

### Rule 6.2: Zero Plaintext Credential Emission in Mobile Logs
- Passwords, OTP codes, raw session tokens, Aadhaar, PAN, and bank account numbers must **NEVER** be printed to console logs, debug streams, or error trackers.
- All debug printing in the mobile client must pass through `SafeLogger`, which sanitizes credentials and PII.

### Rule 6.3: Mobile Client Lacks Authorization Authority
- The mobile application is strictly an untrusted client representing field workers (`EMPLOYEE` role).
- It must **never** contain authorization secrets, role definition tables, or override access policies.
- The Cloudflare Worker API backend (`@vd/api`) remains the sole, final authority for permissions and resource access.
- Any attempt by non-employee roles (`OPS_*`, `CLIENT_*`, `INSTITUTE_*`) to access the mobile application must fail closed and clear local storage.

### Rule 6.4: Environment Configurable Endpoints
- Production and staging API endpoints must **never** be hardcoded throughout UI widgets or controllers.
- Base URLs and timeouts must be injected dynamically via `AppConfig.fromEnvironment()` or compile-time flags (`--dart-define`).

### Rule 6.5: Zero Fake Business Data Invariant
- The mobile application must **never** present fabricated attendance punches, synthetic deployment sites, or fake salary figures.
- When backend data or active shift allocations do not exist, the UI must explicitly render structured empty states (`UNASSIGNED`, `No active shift scheduled for today`).

---

## 7. Disaster Recovery & Backup Invariants

### Rule 7.1: Production Restore Confirmation Guard
- Database restorations in production environments strictly require explicit confirmation (`CONFIRM_PRODUCTION_RESTORE=true`).
- Execution without this explicit guard must immediately terminate with a fatal security exception to prevent catastrophic accidental data overwrite.

### Rule 7.2: Backup Integrity Checksums
- Every database backup artifact must include an embedded SHA-256 cryptographic checksum computed over the SQL payload.
- Automated restoration pipelines must verify the computed hash against the header checksum before executing destructive DDL or table truncations.

### Rule 7.3: Backup Artifact Secret Hygiene
- Database backup artifacts (`backups/`, `*.sql`, `*.dump.sql`, `*.sqlite`, `*.db`) must **NEVER** be committed to Git source control.
- All backup directories and file extensions must remain permanently ignored in `.gitignore`.

---

## 8. Web Component & UI Security Invariants

### Rule 8.1: Server-Side Authorization as the Sole Security Boundary
- Frontend role routing guards (`checkRouteAccess`), navigation item visibility, and disabled button states are purely user experience conveniences.
- The web client must never be treated as a security perimeter.
- All API endpoints must independently enforce role permissions, client tenant isolation, and employee self-scope at the Worker API edge.

### Rule 8.2: Sensitive PII Masking by Default
- Plaintext Aadhaar, PAN, and Bank Account numbers must **NEVER** be rendered by default in web templates or HTML source.
- PII components must display masked representations (`XXXX-XXXX-1234`, `XXXXX1234F`, `XXXXXXXX1234`).
- Reveal controls are rendered only for authenticated `OPS` roles (`canUserViewSensitivePii(role)`).
- Triggering an unmasking action requires explicit server dispatch to audited endpoints (`action: 'PII_REVEAL'`).

### Rule 8.3: Statutory Indian Mobile Number Formatting
- All mobile phone entry inputs must provide a dedicated, fixed `+91` country code prefix badge.
- Inputs must enforce `maxlength="10"`, `pattern="[6-9][0-9]{9}"`, and `inputmode="numeric"`.

### Rule 8.4: Indian Currency Presentation
- Monetary values must be stored exclusively in integer paise.
- Template rendering must strictly utilize `formatPaiseToRupees` to format values in Indian Rupee notation (e.g. `₹21,450.00`).
- Floating point mathematical operations inside HTML or presentation string interpolation are strictly forbidden.

### Rule 8.5: High-Contrast Accessibility & Touch Target Standards
- All interactive controls (buttons, links, inputs, selects, toggles) must meet WCAG 2.1 AA contrast requirements (minimum 4.5:1 for regular text, 3:1 for large text).
- On mobile web viewports (<768px), interactive elements must maintain a minimum touch target size of 44×44px (recommended 48×48px).
- All actionable elements must provide visible, high-contrast focus rings (`:focus-visible` with `outline: 2px solid var(--brand-primary)`).

---

## 9. Client Management & Commercial Invariants (Day 9)

### Rule 9.1: Role Confinement for Client Administration
- The master client directory (`GET /api/v1/clients`) and all client mutation routes (`POST /api/v1/clients`, `PATCH /api/v1/clients/:id`) are strictly confined to Operations administrators possessing `CLIENTS_READ` and `CLIENTS_MANAGE`.
- Non-OPS roles (`CLIENT`, `INSTITUTE`, `EMPLOYEE`) must be unconditionally rejected with HTTP 403 Forbidden.

### Rule 9.2: Integer Paise Rate Card Precision
- Commercial client billing rates must be stored in database columns and communicated in API payloads strictly as integer paise (`billingRatePaise`).
- Rates must be non-negative integers (`billingRatePaise >= 0`). Fractional paise are prohibited.
- User input in Rupees must be converted immediately to paise prior to validation and database insertion.

### Rule 9.3: Contract Temporal Consistency
- When contract start and end dates are provided, `contractEndDate` must never precede `contractStartDate`.
- Violations must be rejected by both frontend validation and backend schema validation (`VALIDATION_ERROR`).

### Rule 9.4: Multi-Tenant Scoping & IDOR Prevention
- Corporate client accounts are strictly confined to viewing their own registered company details (`GET /api/v1/clients/:id` where `id === user.clientCompanyId`).
- Attempting to inspect or access another client company ID must fail immediately with HTTP 403 Forbidden. Client accounts cannot enumerate or probe IDs.

### Rule 9.5: Zero Fake Data in Downstream Operational Views
- In the Client Details view and drawers, downstream operational modules (physical deployment sites, deployed workers, monthly invoices) that are scheduled for later development days must render explicit empty state indicators stating the upcoming phase/day.
- Hardcoded mock counts, simulated worker rosters, or fabricated invoice totals are strictly forbidden.

---

## 10. Worksites, Geofencing & Geospatial Invariants (Day 15)

### Rule 10.1: Coordinate Pair Invariant & Bounds Validation
- Latitude and Longitude must always be supplied as a joint pair. Specifying one without the other is strictly invalid (`VALIDATION_ERROR`).
- Coordinates must be finite numbers conforming to standard geographic spherical limits:
  - Latitude: $-90.0 \le \text{lat} \le 90.0$.
  - Longitude: $-180.0 \le \text{lng} \le 180.0$.
- Geofence radius must be a positive integer between 20 meters and 5,000 meters.
- Geofencing establishes a spatial attendance boundary policy; it does not claim cryptographic GPS spoofing defense by itself.

### Rule 10.2: Worksite Client Ownership & Tenant Isolation
- A worksite belongs immutably to its owning `client_company_id`. A user cannot change the owning client simply by submitting a modified client ID.
- Client Portal accounts can only access worksites belonging to their own company (`clientCompanyId`). Cross-client queries must fail immediately with HTTP 403 Forbidden.

---

## 11. Work Shifts & Operational Schedule Invariants (Day 16)

### Rule 11.1: Overnight Shift & Working Duration Invariants
- Shift start and end times must strictly follow 24-hour `HH:MM` format.
- If `endTime < startTime`, the shift is automatically identified and marked as an overnight shift spanning midnight.
- Break duration cannot equal or exceed total gross shift duration (`breakDurationMinutes < grossDurationMinutes`).
- Net working duration must be at least 30 minutes.

### Rule 11.2: Scope Applicability & Historical Integrity
- Client-wide default shifts have `siteId = null`.
- Site-specific shifts have `siteId != null` and must strictly belong to the same `clientCompanyId`.
- Updating shift parameters or marking a shift inactive does not alter or corrupt historical attendance or past deployment records.

---

## 12. Workforce Deployment Lifecycle & Worker Transfer Invariants (Day 15 & Day 16)

### Rule 12.1: Lifelong Employee Master Invariant
- The `employees` table represents the worker's permanent employment identity and must **NEVER contain `client_company_id`**.
- Client assignments are strictly temporal and modeled exclusively via `deployments`.

### Rule 12.2: Cross-Client Integrity Verification
Before creating or transferring any deployment, the engine must verify:
1. The employee exists and holds `ACTIVE` or `PROBATION` status in Employee Master.
2. The client company exists and is in `ACTIVE` status.
3. The selected worksite belongs strictly to that exact client company.
4. The selected shift belongs to that client company and is applicable to that worksite.

### Rule 12.3: Non-Destructive Transfer & Terminal Immutability
- Active deployments can be transferred (`POST /api/v1/deployments/:id/transfer`), which transitions the current record to `TRANSFERRED` and atomically spawns a new `ACTIVE` deployment record.
- Deployments in terminal states (`COMPLETED`, `TERMINATED`, `TRANSFERRED`) cannot be modified or re-activated.

---

## 13. Overtime Calculation & Dual Approval Rules (Day 17 & Day 18)

### Rule 13.1: Statutory Overtime Calculation
- **30-Minute Grace Threshold:** Work exceeding scheduled shift by less than 30 minutes yields 0 OT minutes.
- **15-Minute Floor Block Rounding:** Overtime is rounded down to the nearest 15-minute interval (`Math.floor(excess / 15) * 15`).
- **2.0x Statutory Multiplier:** Standard statutory double-time rate applied under the Indian Factories Act 1948.
- **Strict Integer Paise Arithmetic:** Derived hourly rates and pay amounts are rounded to integer paise; floating-point currency is prohibited.
- **Idempotency on Attendance Record:** `overtime_requests` maintains a unique index on `attendance_record_id`. Duplicate calculations update in place with an `OVERTIME_RECALCULATED` audit trail.

### Rule 13.2: Dual-Channel Approval & Client Isolation
- **Client Supervisor Approval:** Operates via `CLIENT_PORTAL` channel requiring `OWN_OVERTIME_APPROVE` permission. Strictly isolated to the user's `client_company_id`.
- **Operations Desk Approval:** Operates via `OPS_ADMIN` channel requiring `OVERTIME_MANAGE` permission across all worksites.
- **Mandatory Rejection Reason:** Rejecting an overtime claim requires a non-empty explanation of at least 3 characters.

---

## 14. Attendance, Geofencing, Biometrics & Punch Policies (Days 19–25)

### Rule 14.1: Server-Authoritative Clock & Cooldown
- All punch-in and punch-out timestamps are determined exclusively by the server isolate (`new Date().toISOString()`). Device clocks are untrusted.
- A 60-second cooldown per employee rejects duplicate punches with HTTP 429 (`PUNCH_COOLDOWN_ACTIVE`).

### Rule 14.2: Pure Haversine Geofencing
- Worker GPS coordinates are validated against worksite center and radius using the pure spherical Haversine formula.
- Punches outside the allowed radius are rejected with HTTP 422 (`GEOFENCE_VIOLATION`) reporting distance vs permitted radius.

### Rule 14.3: Dynamic QR Nonces & Single-Use Enforcement
- Worksites dynamic QR nonces are cryptographically signed with HMAC SHA-256 and have a validity of 15 to 120 seconds.
- Nonces are single-use; redemption marks the nonce consumed, and replay attempts fail with HTTP 422 (`QR_NONCE_ALREADY_USED`).

### Rule 14.4: Hardware Biometric Integration & Ingestion
- Hardware scanner API keys are hashed with salted SHA-256; raw keys are shown once and never persisted.
- Biometric sync is idempotent; events are deduplicated using `(device_id, event_identifier)`.
- Malformed or unparseable hardware records are queued in `biometric_sync_logs` for operational diagnostics.

### Rule 14.5: Late / Absence Rules & Audited Corrections
- Punch-in timestamps past the shift scheduled start plus grace period automatically flag `is_late = true` with calculated `late_minutes`.
- Scheduled auto-absence marks deployed workers without attendance on a given shift day as `ABSENT`.
- Manual attendance adjustments require a mandatory operational justification (minimum 5 characters) and write to the immutable central audit log (`ATTENDANCE_CORRECTED`).

---

## 15. Statutory PF & ESIC Calculation Engine Invariants (Day 33)

### Rule 15.1: 100% Integer Paise Math & Precision Guarantees
- All wage bases, gross pro-rations, statutory ceilings, deduction amounts, employer contributions, and net payouts must be represented and computed strictly in integer paise.
- Floating-point representations for currency values are strictly prohibited in database schemas, domain models, calculation engines, and API contracts.

### Rule 15.2: EPF Act 1952 Ceiling Capping & Statutory EPS Cap
- Employee Provident Fund contribution is strictly 12.0% on basic wages (pro-rated to payable days).
- When `pfRestrictToCeiling` is true, the PF wage base is capped at ₹15,000 (1,500,000 paise).
- Employer EPS contribution is calculated at $8 \frac{1}{3}\%$ (one-twelfth, 25/300) capped at strictly ₹1,250 (125,000 paise) per month.
- Employer EPF contribution is the balance of the 12.0% employer contribution (`employerPaise - employerEpsPaise`).
- EDLI insurance (0.50%) and EPF Admin charges (0.50%) are calculated on the capped PF wage base.

### Rule 15.3: ESI Act 1948 Remuneration Threshold & Overtime Treatment
- Gross monthly remuneration strictly excludes overtime pay when determining coverage eligibility against the ₹21,000 (2,100,000 paise) statutory ceiling.
- If eligible, the statutory contribution base includes total gross earnings (including approved overtime pay).

### Rule 15.4: Statutory ESI Rule 57 Rounding & Exemption Thresholds
- Contributions payable under the ESI Act 1948 follow ESI Rule 57: amounts are rounded up to the next higher rupee (`Math.ceil(rawPaise / 100) * 100`).
- Employees earning an average daily wage $\le$ ₹176 (17,600 paise) are exempt from the 0.75% employee deduction (`employeePaise = 0`). The employer remains liable for the 3.25% contribution.

### Rule 15.5: Idempotent Recalculation & Immutable Auditing
- Statutory calculation runs for a payroll period must be strictly idempotent. The compound unique index on `(payroll_period_id, employee_id)` prevents duplicate records at the database level.
- Re-calculating an employee or period updates the existing row and logs an audit trail event attributing the recalculation to the requesting operator.

---

## 16. Payroll Completion, Maker-Checker, and Compliance Invariants (Days 34–40)

### Rule 16.1: Professional Tax & LWF State Slabs
- Professional Tax (PT) calculations must adhere to state-specific legislative schedules:
  - Gujarat: Gross > ₹12,000 $\implies$ ₹200/month.
  - Maharashtra: Gross ₹7,501–₹10,000 $\implies$ ₹175/month; Gross > ₹10,000 $\implies$ ₹200/month for March–January, and ₹300 for February (reconciling to exact ₹2,500 statutory annual cap); female employees earning $\le$ ₹25,000 are completely exempt.
  - Karnataka: Gross $\ge$ ₹15,000 $\implies$ ₹200/month.
- Labour Welfare Fund (LWF) is collected semi-annually (June & December payroll runs) with exact state-specific employer/employee splits.

### Rule 16.2: Payment of Bonus Act, 1965 Invariants
- Statutory bonus is accrued at 8.33% (up to 20%) on Basic+DA, capped at ₹7,000 (700,000 paise) or the state minimum wage (whichever is higher).
- Eligibility requires a minimum of 30 working days in the accounting year.
- Bonus accrual is tracked in `bonus_paise` and reported on Form C; it is not distributed as regular monthly take-home salary unless explicitly disbursed as an annual festival bonus.

### Rule 16.3: Advances Partitioning & Net Pay Protection
- Advance disbursement installments must use integer division remainder absorption on the final installment (`i === count ? remaining : Math.min(amt, remaining)`), guaranteeing zero lost paise across installments.
- Net pay must never be negative (`netPay = Math.max(0, gross - totalDeductions)`). If earnings are insufficient, scheduled deductions must be paused or pro-rated.

### Rule 16.4: Per-Component Salary Ledger Reconciliation
- Every payroll run must generate double-sided ledger entries (`salary_ledger_entries`) across all five component types: `EARNING`, `STATUTORY_DEDUCTION`, `OTHER_DEDUCTION`, `EMPLOYER_CONTRIBUTION`, and `NET_PAY`.
- Financial balance invariant: $\sum \text{Earnings} - \sum \text{Employee Deductions} \equiv \sum \text{Net Pay}$ with zero variance.

### Rule 16.5: Strict Maker-Checker Separation & Controlled Rerun
- The user who created/submitted the payroll run draft (`initiatedByUserId`) is strictly forbidden by the server from approving or finalizing the run (`initiatedByUserId !== approvedByUserId`). An independent checker must approve.
- Rejection requires a mandatory reason (non-empty string) recorded in the central audit log.
- Controlled rerun is permitted only while the run is in `DRAFT` or `PENDING_APPROVAL`. Once `FINALIZED` or `LOCKED`, the records are immutable.

### Rule 16.6: Bank Export Reconciliation Invariant
- Bank transfer batches must verify that total batch amount equals the exact sum of approved employee net pay amounts before generating NEFT/RTGS files. Discrepancies block export generation.

### Rule 16.7: Statutory Compliance Filing Integrity
- Compliance tasks must never be marked `SUBMITTED` or `COMPLIED` without a verified government challan receipt reference and filing date.
- EPFO ECR text files must strictly adhere to the official `#~#` delimited layout with integer rupee rounding.
- Labour Licence statuses must dynamically reflect expiry dates: `ACTIVE` if $> 30$ days to renewal/validity, `EXPIRING_SOON` if $\le 30$ days, and `EXPIRED` if past `validTo`.






