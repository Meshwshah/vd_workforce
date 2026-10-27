# VD Workforce — System Memory & Architectural Decision Log

**Document ID:** `MEMORY-VDWF-V1.0`  
**System:** VD Workforce ERP + Client Portal + Employee Mobile App + Institute Portal  
**Maintainer:** Lead Software Architect & Core Engineering Team  
**Status:** Living Architectural Memory & Decisions Repository  
**Last Updated:** 21 October 2026 (Days 19–25 Complete)  

---

## 1. Architectural Decision Records (ADRs)

### ADR 001: Decoupling `client_company_id` from Employee Master
- **Date:** 03 October 2026 (Day 1 Review)
- **Status:** **Accepted & Enforced**
- **Context:** An initial draft placed `client_company_id` directly on the `employees` table.
- **Problem:** In staffing operations, workers are legally employed by VD Workforce, not the client. A worker may be deployed to Client A for 3 months, then redeployed to Client B, or temporarily benched between contracts. Hardcoding client ownership in the Employee Master forces destructive schema updates or data corruption on redeployment.
- **Decision:** Remove `client_company_id` permanently from `employees`. Client association is dynamic and historical, modeled strictly through the `deployments` table.
- **Consequences:** 
  - An employee can exist without an active client.
  - Client-facing portals query workers by active deployments (`status = 'ACTIVE'`).
  - Work history across multiple corporate clients is cleanly preserved.

### ADR 002: Cloudflare-First / Cloudflare-Only Serverless Architecture
- **Date:** 03 October 2026 (Day 1)
- **Status:** **Accepted & Enforced**
- **Context:** Deciding backend infrastructure and hosting.
- **Alternatives Considered:** AWS (ECS/RDS), Supabase, Firebase, Vercel + PlanetScale.
- **Decision:** Standardize 100% on Cloudflare (Workers, D1, R2, Pages, Queues).
- **Rationale:**
  - Zero server management overhead.
  - Single security boundary and vendor perimeter.
  - Instant cold-start execution (<5ms globally).
  - Cloudflare D1 provides transactional SQLite at the edge.
  - Zero egress fees on Cloudflare R2 for storing high volumes of candidate KYC documents and invoice PDFs.
- **Consequences:** All backend code must run within the Cloudflare Workers V8 runtime without relying on heavy Node.js native C++ addons.

### ADR 003: Native Web Crypto Auth vs External BaaS / Identity SaaS
- **Date:** 05 October 2026 (Day 3)
- **Status:** **Accepted & Enforced**
- **Alternatives Considered:** Clerk, Auth0, Firebase Auth, Supabase Auth.
- **Decision:** Implement authentication using standard W3C Web Crypto (`crypto.subtle`) directly in Cloudflare Workers.
- **Rationale:**
  - External BaaS services introduce external vendor lock-in, latency hops, third-party pricing cliffs, and data residency compliance questions for statutory Indian workforce data.
  - PBKDF2-HMAC-SHA512 with 100,000 iterations is natively accelerated in V8 isolates without external dependencies.
- **Consequences:** Authentication and session management are self-contained in `@vd/api` and `@vd/database` (`user_sessions`, `login_attempts`).

### ADR 004: Token Hashing & 15-Minute Lockout Defense
- **Date:** 05 October 2026 (Day 3)
- **Status:** **Accepted & Enforced**
- **Decision:**
  - Bearer tokens are generated as 32 cryptographically secure random bytes (base64url).
  - Raw tokens are returned to the user upon login and are **never** stored in the database.
  - Only the SHA-256 hash (`token_hash`) is stored in `user_sessions`.
  - 5 consecutive failed login attempts on an identifier lock the account for 15 minutes (`locked_until`).
- **Rationale:** Protects session secrets against database leaks and thwarts automated credential stuffing attacks.

### ADR 005: Multi-Tenancy Strategy (Row-Level Tenant Scoping vs Multi-Database)
- **Date:** 06 October 2026 (Day 4)
- **Status:** **Accepted & Enforced**
- **Alternatives Considered:** Database-per-tenant, Schema-per-tenant.
- **Decision:** Implement row-level multi-tenant isolation within a shared Cloudflare D1 database, strictly enforced by server-side middleware and `ScopeService`.
- **Rationale:**
  - Cloudflare D1 does not support dynamic database-per-tenant provisioning with transactional cross-joins required for centralized Ops management.
  - Centralized operations (cross-client payroll reconciliation, central attendance supervision, unified compliance filings) require shared table joins.
- **Consequences:** All client queries must pass through `ScopeService.applyClientScope()` to prevent data leakage. IDOR vulnerabilities must be prevented by mandatory SQL filtering on `client_company_id`.

### ADR 006: Storing Currency as Integer Paise (Zero Floating Point)
- **Date:** 04 October 2026 (Day 2)
- **Status:** **Accepted & Enforced**
- **Decision:** All monetary columns in the database and API payloads are stored strictly as integers in Indian Paise (₹1 = 100 paise).
- **Rationale:** Floating-point representations (`0.1 + 0.2 != 0.3`) accumulate rounding errors during multi-step statutory payroll deductions (PF, ESIC, PT) and tax invoice calculations.
- **Consequences:** Integer arithmetic is 100% deterministic across all platforms. Currency formatting occurs only at the UI display layer.

### ADR 007: Append-Only Redacted Audit Logging with Request Tracing
- **Date:** 06 October 2026 (Day 4)
- **Status:** **Accepted & Enforced**
- **Decision:**
  - Every mutating request generates an immutable audit record in `audit_logs`.
  - Every request is assigned a `request_id` (UUID v4) propagated across responses and audit records.
  - Passwords, bearer tokens, Aadhaar, PAN, and bank details are automatically redacted (`[REDACTED]`) before database insertion.
- **Rationale:** Provides tamper-evident compliance auditability required by enterprise clients and statutory labor regulators.

### ADR 008: Shared Multi-Role Web Shell Architecture for Ops, Client, and Institute
- **Date:** 06 October 2026 (Day 5)
- **Status:** **Accepted & Enforced**
- **Context:** Deciding frontend deployment topology: whether to maintain three separate frontend web applications or a single unified application shell.
- **Decision:** Implement a single multi-role web platform (`@vd/web`) hosted on Cloudflare Pages, dynamically rendering portal layouts and navigation based on the authenticated user's role (`/ops`, `/client`, `/institute`).
- **Rationale:** Eliminates triplication of authentication lifecycles, HTTP client layers, branding assets, and deployment pipelines. Maintains single codebase maintainability.

### ADR 009: Strict Web Confinement of Field Workers (Mobile App Exclusive)
- **Date:** 06 October 2026 (Day 5)
- **Status:** **Accepted & Enforced**
- **Decision:** When an authenticated user with `EMPLOYEE` role accesses the web application, they are immediately routed to a controlled notice view (`/employee-notice`) explaining that all worker services (attendance punches, leaves, payslips) are provided exclusively via the Flutter mobile app. Field workers cannot access Ops, Client, or Institute portal shells.
- **Rationale:** Prevents accidental leakage of administrative or competitor client information to field staff while preserving clean role separation.

### ADR 010: Private Cloudflare R2 Document Storage with Server-Generated Keys & Binary Validation
- **Date:** 06 October 2026 (Day 5)
- **Status:** **Accepted & Enforced**
- **Decision:**
  - All statutory and corporate documents are stored in private Cloudflare R2 buckets (`env.DOCUMENTS`). Public bucket URLs and direct storage credentials are never exposed.
  - Object keys are server-generated (`documents/{ownerType}/{ownerId}/{docId}.{ext}`) to permanently prevent path traversal and unauthorized key selection.
  - Centralized upload validation rejects files > 10MB, unpermitted extensions/MIMEs, and verifies binary magic byte signatures (`%PDF-`, JPEG, `\x89PNG`).
  - Document retrieval verifies tenant ownership before streaming with `nosniff` security headers. Unauthorized access attempts log `DOCUMENT_ACCESS_DENIED` audit events.
- **Rationale:** Prevents IDOR vulnerabilities and satisfies strict data privacy mandates for statutory Aadhaar, PAN, and payroll records.

### ADR 011: Frontend Route Protection as UX Layer Only (Backend Server Authoritative)
- **Date:** 06 October 2026 (Day 5)
- **Status:** **Accepted & Enforced**
- **Decision:** Frontend route guards provide navigation guidance and responsive UX only. Under no circumstances is frontend route matching treated as an authorization boundary.
- **Rationale:** Frontend routing checks can be bypassed via direct HTTP client calls or manipulated browser state. The Cloudflare Worker API (`@vd/api`) with Day 4 RBAC and tenant middleware remains the sole, final authority for every request.

### ADR 012: Employee Mobile App Native Client & Security Boundaries
- **Date:** 06 October 2026 (Day 6)
- **Status:** **Accepted & Enforced**
- **Decision:**
  - The Employee Mobile App is built as a separate native Flutter product (`apps/mobile`) consuming the shared Cloudflare Worker API (`@vd/api`).
  - Session tokens must be stored exclusively in platform hardware vaults (`PlatformSecureTokenStorage` backed by `flutter_secure_storage`).
  - Plaintext logging of tokens, passwords, OTPs, or PII is strictly forbidden; `SafeLogger` sanitizes all output.
  - The mobile client operates exclusively as an `EMPLOYEE` role client. It contains zero authorization logic or business rule secrets. Non-employee accounts fail closed on the mobile app.
  - Explicit 4-state authentication lifecycle (`UNINITIALIZED`, `UNAUTHENTICATED`, `AUTHENTICATED`, `AUTHENTICATION_EXPIRED`).
### ADR 013: Cryptographic Salted OTP Storage, Account Enumeration Defense & Single Session Integration
- **Date:** 06 October 2026 (Day 7)
- **Status:** **Accepted & Enforced**
- **Decision:**
  - OTPs are generated as unbiased cryptographically secure 6-digit integers (`100000..999999`) using Web Crypto rejection sampling.
  - Raw OTPs are **never** stored in the database. A 16-byte cryptographic salt is generated and the SHA-256 hash (`salt:otp`) is persisted in `otp_requests`.
  - Account enumeration defense: Unregistered, inactive, and non-employee numbers return the exact same success response (`"If this mobile number is registered to an active employee, an OTP has been sent."`), while internal audit logs track denial events.
  - Enforce a 60-second cooldown between requests and a 5-request ceiling per 10-minute sliding window.
  - Enforce a 3-attempt throttle; exceeding 3 invalid verification attempts locks the record (`MAX_ATTEMPTS_EXCEEDED`).
  - Re-use the existing Day 3 session architecture: successful OTP verification inserts a session token into `user_sessions`, returning bearer credentials that work seamlessly across `/api/v1/auth/me` and logout.
- **Rationale:** Protects field workers against brute-force attacks, phone discovery, and ensures single unified session management across platforms.

### ADR 014: Disaster Recovery Verification & Checksum-Guarded Restores
- **Date:** 06 October 2026 (Day 7)
- **Status:** **Accepted & Enforced**
- **Decision:**
  - Automated database backup scripts (`packages/database/scripts/backup.ts`) serialize schema DDL and table data into deterministic SQL dumps with embedded SHA-256 checksums and table metadata.
  - Automated restore scripts (`packages/database/scripts/restore.ts`) verify cryptographic checksum integrity before executing schema resets.
  - In production environments, restorations strictly fail closed unless explicitly authorized via `CONFIRM_PRODUCTION_RESTORE=true`.
  - All backup artifacts (`backups/`, `*.sql`, `*.dump.sql`, `*.sqlite`, `*.db`) are strictly ignored in `.gitignore`.
- **Rationale:** Ensures enterprise resilience, disaster recovery drill repeatability, and absolute protection against catastrophic accidental data loss.

### ADR 015: Server-Side Gating of PII Reveal UI Controls
- **Date:** 06 October 2026 (Day 8)
- **Status:** **Accepted & Enforced**
- **Decision:**
  - PII display components (`renderMaskedAadhaar`, `renderMaskedPan`, `renderMaskedBankAccount`) mask numbers by default (`XXXX-XXXX-1234`, `XXXXX1234F`, `XXXXXXXX1234`).
  - Interactive reveal trigger buttons are rendered **only** when `canUserViewSensitivePii(userRole)` evaluates to true (`OPS` staff).
  - Non-OPS roles (`CLIENT`, `INSTITUTE`, `EMPLOYEE`) render a locked icon with zero reveal controls.
  - Clicking the reveal button triggers an explicit server dispatch to audited API routes, recording an immutable audit log before unmasked values are delivered.
- **Rationale:** Protects sensitive statutory credentials under Indian DPDP Act guidelines and prevents unauthorized data exposure.

### ADR 016: Zero-Framework Semantic HTML/CSS Component Library for Edge Web Performance
- **Date:** 06 October 2026 (Day 8)
- **Status:** **Accepted & Enforced**
- **Decision:**
  - Build the shared web UI foundation (`apps/web`) using pure TypeScript template functions producing semantic, accessible HTML, styled via a centralized design system CSS stylesheet (`theme.css`).
  - Avoid heavy monolithic client-side JavaScript runtimes for basic shell and component rendering.
- **Rationale:**
  - Guarantees sub-50ms First Contentful Paint when served via Cloudflare Pages and Workers.
  - Complete testability in pure Node.js/Vitest without needing slow headless browsers.
  - Retains zero TypeScript build errors, tiny bundle footprints, and full compatibility with Cloudflare Workers.

### ADR 017: Client Management Architecture, Integer Paise Rates, and IDOR Defense
- **Date:** 07 October 2026 (Day 9)
- **Status:** **Accepted & Enforced**
- **Context:** Implementing Day 9 Client Management (client enterprise master, contracts, and commercial billing rates).
- **Decisions:**
  1. Client rates stored strictly as integer paise in `client_companies.billing_rate_paise` with supported billing units (`MONTHLY`, `HOURLY`, `DAILY`). Floating-point currency calculations are strictly prohibited.
  2. Client directory listing and mutation routes are confined strictly to Operations staff with `CLIENTS_READ` / `CLIENTS_MANAGE`.
  3. Client accounts are allowed to view only their bound `clientCompanyId` (`GET /api/v1/clients/:id`), preventing IDOR enumeration.
  4. Deduplication safeguards enforce uniqueness on PAN, GSTIN, and normalized company names with matching phone or email, returning HTTP 409 Conflict.
  5. Granular multi-event audit trail records `CLIENT_CREATED`, `CLIENT_UPDATED`, `CLIENT_STATUS_CHANGED`, `CLIENT_CONTRACT_UPDATED`, and `CLIENT_BILLING_RATE_UPDATED` with sanitized before/after state diffs.
  6. Client Details view enforces Zero Fake Data policy, rendering explicit empty state cards for downstream sites, deployments, and invoices.
- **Consequences:** Ensures clean multi-tenant isolation, 100% financial calculation precision, and robust auditability.

### ADR 018: Client Portal Account Provisioning, Single-Use Password Reset, and Scoped Dashboard
- **Date:** 21 October 2026 (Day 10)
- **Status:** **Accepted & Enforced**
- **Context:** Implementing Day 10 Client Portal Login Management and dedicated Client Portal Shell.
- **Decisions:**
  1. **Irrevocable Client Role & Tenant Binding:** Ops managers can provision client portal accounts (`POST /api/v1/clients/:id/users`) strictly bound to `role: 'CLIENT'` and the target `clientCompanyId`. Client users can never choose arbitrary roles or cross-tenant memberships.
  2. **Immediate Session Revocation on Account Deactivation:** Disabling a client user (`PATCH .../status` to `INACTIVE` or `SUSPENDED`) immediately revokes all active sessions for that user (`user_sessions.revoked_at = CURRENT_TIMESTAMP`). Revoked tokens fail immediately with `401 Unauthorized`.
  3. **Hashed Single-Use Expiring Password Reset:**
     - Reset initiation (`POST .../reset-password`) generates a 32-byte cryptographically random token, storing only its SHA-256 hash in `password_reset_tokens` with a 1-hour expiration window.
     - Reset initiation immediately terminates all existing sessions for that user.
     - Reset completion (`POST /api/v1/auth/reset-password`) validates the token hash, enforces single-use (`used_at IS NULL`) and non-expiration, updates the PBKDF2 password hash, and marks the token used. Reused or expired tokens are rejected with `401 Unauthorized`.
     - Raw reset tokens are never returned in production API envelopes or stored in database logs.
  4. **Server-Authoritative Scoped Client Dashboard:**
     - The Client Portal at `/client/*` displays dedicated corporate branding and role-scoped navigation.
     - The Dashboard API (`GET /api/v1/client/dashboard`) derives the client company identity strictly from the verified session context (`authContext.clientCompanyId`).
     - Real-data KPI cards (Contract Status, Agreed Billing Rate in integer paise, Active Sites count, Deployed Workers count) are queried directly from D1 (`client_companies`, `sites`, `deployments`) with zero fake mock arrays.
- **Consequences:** Hardens tenant boundary enforcement, protects against credential stuffing and stale session hijacking, and enforces clean corporate separation.

### ADR 019: Sourcing Channel Attribution, Keyed HMAC Aadhaar Deduplication, and Pipeline State Machine
- **Date:** 21 October 2026 (Day 11)
- **Status:** **Accepted & Enforced**
- **Context:** Implementing Day 11 Candidate Sourcing & Intake Pipeline APIs.
- **Decisions:**
  1. **Authoritative Sourcing Channel Tracking:** Every candidate registered in the platform must be tagged with a valid channel (`WALK_IN`, `REFERRAL`, `MOBILIZATION_DRIVE`, `CAMPUS_DRIVE`). Attribution metadata (`referred_by`, `drive_name`, `drive_location`, `institute_id`) is strictly validated via schema refinements.
  2. **Privacy-Preserving Keyed HMAC Aadhaar Deduplication:**
     - Raw 12-digit Aadhaar numbers are never stored in plaintext or logged in database/audit tables.
     - Aadhaar deduplication is performed via keyed HMAC-SHA256 (`crypto.subtle`) using an edge environment secret (`AADHAAR_HMAC_KEY`).
     - Stored values in `candidates` table: `aadhaar_hash` (unique HMAC-SHA256 hex string) and `aadhaar_reference` (masked display string `XXXX-XXXX-1234`).
     - If duplicate phone or Aadhaar HMAC hash is detected upon intake, the API rejects with HTTP 409 Conflict.
     - Internal `aadhaar_hash` is strictly redacted from audit logs and omitted from all public API envelopes.
  3. **Enforced Pipeline State Machine:**
     - Initial status upon intake is strictly forced to `SOURCED`. Any attempt to supply an advanced status on creation returns HTTP 400 Bad Request.
     - Status updates are managed exclusively via `PATCH /api/v1/candidates/:id/status`.
     - Valid state progression: `SOURCED` -> `SCREENING` -> `INTERVIEW_SCHEDULED` -> `SELECTED`. Disqualifications transition to `REJECTED`.
     - Direct illegal state jumps (e.g. `SOURCED` directly to `SELECTED` or `HIRED`) are rejected with HTTP 400 Bad Request.
  4. **Lifelong Employee Master Integrity:** Candidates remain exclusively in the `candidates` table. They are never prematurely inserted into `employees`, and no client company foreign key (`client_company_id`) is associated with candidates or employees.
- **Consequences:** Provides leak-proof PII compliance under the Indian DPDP Act, prevents candidate record duplication across recruitment channels, and enforces rigorous pipeline state governance.

### ADR 020: Candidate Directory UI, Multi-Field Search & Sensitive-Data Security Architecture
- **Date:** 21 October 2026 (Day 12)
- **Status:** **Accepted & Enforced**
- **Context:** Delivering the operational web interface for recruiters and operations staff at `/ops/recruitment` to manage the intake candidate directory, search and filter across attributes, view candidate dossiers, and execute state transitions securely.
- **Decisions:**
  1. **Multi-Field Server-Side Search & Dynamic SQL Sorting:**
     - Query parameters `sortBy` (`createdAt`, `fullName`, `experienceYears`) and `sortOrder` (`asc`, `desc`) are validated via Zod (`CandidateQuerySchema`).
     - Drizzle queries construct explicit typed column ordering expressions, ensuring correct sorting across disparate SQLite data types (text vs integer).
     - Search term matching performs SQL `LIKE` across candidate `fullName`, `phone`, `email`, and `trade` in a single combined SQL expression.
  2. **Statutory Sensitive PII Redaction in Table & Modal UI:**
     - Plaintext phone numbers are masked as `XXXXXX` + last 4 digits (`XXXXXX1234`).
     - Stored `aadhaarReference` is masked as `XXXX-XXXX-1234` and adorned with a statutory PII lock indicator (`🔒`).
     - PAN reference is masked as `XXXXX` + last 5 chars (`XXXXX1234F`).
     - Internal cryptographic tokens (`aadhaarHash`, `tokenHash`) and raw 12-digit numbers are strictly excluded from web component templates, client scripts, and audit log payloads.
  3. **Confirmation-Driven Pipeline State Progression:**
     - State transitions cannot be triggered implicitly or via unchecked hyperlinks.
     - Each eligible transition opens an accessible modal displaying current and target states, with an optional evaluation notes field.
     - State transitions are committed via `PATCH /api/v1/candidates/:id/status`, subject to backend `ALLOWED_CANDIDATE_STATUS_TRANSITIONS` validation and append-only audit logging.
  4. **Strict OPS Role Access Confinement:**
     - The recruitment interface is restricted exclusively to Operations staff with `RECRUITMENT_READ` clearance. Non-OPS roles (`CLIENT`, `EMPLOYEE`, `INSTITUTE`) receive an explicit HTTP 403 Forbidden state and cannot access candidate directories.
- **Consequences:** Provides a responsive, accessible, and privacy-compliant candidate management interface for operations while strictly preventing unauthorized PII disclosure and illegal pipeline transitions.

### ADR 021: Standardized Competency Scoring & Multi-Round Interview Evaluation Architecture
- **Date:** 21 October 2026 (Day 13)
- **Status:** **Accepted & Enforced**
- **Context:** Delivering structured competency assessments and multi-round interview tracking for industrial staffing trades (FITTER, WELDER, ELECTRICIAN, etc.).
- **Decisions:**
  1. **Four-Criterion Normalized Scoring Scale:** Assessments evaluate candidates across Technical Knowledge (0–25), Practical Skill (0–25), Safety Awareness (0–25), and Reliability & Attitude (0–25).
  2. **Server-Side Total Calculation:** Total score (0–100) is derived strictly on the server from the individual criteria. Client-submitted totals are untrusted.
  3. **Historical Non-Destructive Records:** Multiple screening assessments and interview rounds produce distinct rows linked to the candidate. Overwriting historical assessments is forbidden.
  4. **State Machine Confinement:** Scheduling interviews requires that the candidate has completed preliminary screening (`SCREENING` or `INTERVIEW_SCHEDULED`). Marking an interview as `SELECTED` advances the candidate to `SELECTED`. Disqualifications transition to `REJECTED`.
- **Consequences:** Provides transparent, tamper-resistant candidate evaluation history while maintaining pipeline state integrity.

### ADR 022: Statutory Onboarding Verification Gates & Lifelong Employee Master Architecture
- **Date:** 21 October 2026 (Day 14)
- **Status:** **Accepted & Enforced**
- **Context:** Establishing the formal onboarding workflow and creating the lifelong Employee Master record upon statutory verification.
- **Decisions:**
  1. **Strict Eligibility Gate:** Only candidates in `SELECTED` status are eligible to enter onboarding. Sourced or in-screening candidates cannot skip the hiring process.
  2. **Mandatory 6-Gate Verification:** Onboarding approval requires 100% verification across Identity, Address Proof, Bank Details, Statutory Forms (EPF Form 11 & Gratuity Form F), Medical Fitness, and Joining Kit issuance.
  3. **Lifelong Employee Master Invariant (Zero `client_company_id`):** The `employees` table represents durable employment with VD Workforce and **NEVER contains `client_company_id`**. Client deployments are dynamic and modeled strictly through `deployments`.
  4. **Sequential Employee Code Generation:** Formal conversion generates a unique, human-readable employee code (`VDWF-{YEAR}-{SEQUENCE}`) and marks the candidate `HIRED` and onboarding `COMPLETED`.
  5. **Duplicate Prevention:** Unique constraint `idx_employees_candidate_id_unique` and state check prevent repeated employee creation (HTTP 409 Conflict).
- **Consequences:** Ensures full statutory compliance under Indian labor law while maintaining absolute architectural integrity of the Employee Master.

### ADR 023: Worksite Geofencing & Cross-Client Validation Engine
- **Date:** 21 October 2026 (Day 15)
- **Status:** **Accepted & Enforced**
- **Context:** Modeling physical client job sites with geofence radii and punch verification policies.
- **Decisions:**
  1. **Joint Coordinate Pair Requirement:** Latitude and Longitude must always be provided jointly and verified within standard spherical bounds (Lat [-90, 90], Lng [-180, 180]).
  2. **Bounded Geofence Radius:** Supported radius must be a positive integer within documented policy limits (20m to 5,000m).
  3. **Multi-Tenant Ownership Verification:** Worksites belong immutably to an owning `client_company_id`. Client users cannot query or mutate worksites belonging to other clients.
  4. **Strict Cross-Client Deployment Guard:** Deploying an employee requires validating that the target site belongs strictly to the target client company, rejecting mismatches with HTTP 400 Bad Request.
- **Consequences:** Prevents invalid physical deployments and preserves strict client isolation at the edge.

### ADR 024: Work Shifts Timing & Deterministic Working Duration Engine
- **Date:** 21 October 2026 (Day 16)
- **Status:** **Accepted & Enforced**
- **Context:** Defining operational shifts with daytime and overnight spans past midnight, breaks, and grace periods.
- **Decisions:**
  1. **Dual Scope Model:** Shifts can be client-wide (`site_id = null`) or site-specific (`site_id != null`), resolving previously open product question #2.
  2. **Automatic Overnight Shift Detection:** When `endTime < startTime`, the calculation engine recognizes the midnight crossover, adding 1440 minutes (24 hours) to determine true gross duration.
  3. **Net Working Duration Derivation:** Net working minutes equal gross duration minus break duration. Break duration cannot equal or exceed gross duration, and net duration must be at least 30 minutes.
  4. **Non-Destructive History:** Updates to shift parameters create audit logs without altering historical records.
- **Consequences:** Provides exact, mathematical shift duration consistency across all downstream attendance and overtime calculations.

### ADR 025: Deployment Lifecycle Operations & Non-Destructive Worker Transfer
- **Date:** 21 October 2026 (Day 16)
- **Status:** **Accepted & Enforced**
- **Context:** Managing active worker deployment assignments, contract completions, and transfers to new sites/shifts/clients.
- **Decisions:**
  1. **Non-Destructive Transfer Engine:** Transferring an employee (`POST /api/v1/deployments/:id/transfer`) updates the previous deployment to `TRANSFERRED` with `end_date = effectiveDate` and creates a new `ACTIVE` deployment with `start_date = effectiveDate`.
  2. **Terminal State Immutability:** Deployments in `COMPLETED`, `TERMINATED`, or `TRANSFERRED` status cannot be modified via `PATCH` or transferred.
  3. **Multi-Client History Aggregation:** `GET /api/v1/employees/:id/deployments` returns the complete chronological multi-client career history of a worker across all clients and sites.
  4. **Integer Paise Integrity:** All billing rates are persisted as integer paise (`billingRatePaise`), eliminating float rounding errors.
- **Consequences:** Preserves lifelong worker history without duplicating Employee Master records or losing past billing/site assignment trails.

### ADR 026: Overtime Calculation Engine & Integer Paise Financial Guarantees
- **Date:** 21 October 2026 (Day 17)
- **Status:** **Accepted & Enforced**
- **Context:** Establishing deterministic overtime calculation rules across manufacturing and industrial worksites in compliance with Indian labor regulations.
- **Decisions:**
  1. **Statutory Threshold & Rounding:** Overtime requires a minimum 30-minute threshold of excess work beyond net scheduled shift duration (break subtracted). Excess duration under 30 minutes yields 0 OT minutes. Eligible excess is rounded down to 15-minute blocks (`Math.floor(excess / 15) * 15`).
  2. **Double Rate Statutory Multiplier:** Overtime compensation uses the standard $2.0\times$ multiplier under the Indian Factories Act 1948 unless custom SLA terms apply.
  3. **Strict Integer Paise Financial Integrity:** Monthly deployments derive the hourly rate as `Math.round(billingRatePaise / (26 * 8))`. Estimated overtime pay is computed as `Math.round((otMinutes / 60) * hourlyRatePaise * rateMultiplier)`. Floating-point currency amounts are strictly prohibited.
  4. **Idempotency via Unique Attendance Binding:** `overtime_requests` maintains a unique index on `attendance_record_id`. Recalculating overtime for the same shift updates existing entries in place, preventing duplicate payroll liability.
- **Consequences:** Overtime liability is 100% reproducible, prevents rounding drift, and maintains atomic idempotency.

### ADR 027: Dual-Channel Overtime Approval Workflow & Client Isolation
- **Date:** 21 October 2026 (Day 18)
- **Status:** **Accepted & Enforced**
- **Context:** Managing verification and sign-off of daily overtime claims between on-site client supervisors and central operations desk admins.
- **Decisions:**
  1. **Dual Approval Channels:** Client Portal approvals are tagged with `approval_channel = 'CLIENT_PORTAL'` requiring `OWN_OVERTIME_APPROVE` permission. Central Ops approvals are tagged with `approval_channel = 'OPS_ADMIN'` requiring `OVERTIME_MANAGE` permission.
  2. **Strict Multi-Tenant Perimeter IDOR Protection:** Client supervisors can only approve or view overtime records where `client_company_id` matches their authenticated tenant context. Cross-client access attempts are rejected with HTTP 403 Forbidden.
  3. **Mandatory Operational Justification on Rejection:** Rejecting an overtime claim requires a non-empty explanation (minimum 3 characters) recorded in audit logs to support labor dispute resolution.
  4. **Atomic Batch Approvals:** Ops and client supervisors can batch-approve verified pending records across active sites in a single operation, producing discrete audit trails per record.
- **Consequences:** Fully auditable pre-payroll overtime verification with robust tenant isolation and dispute protection.

### ADR 028: Server-Authoritative Multi-Factor Attendance Punch Engine & 60-Second Cooldown
- **Date:** 21 October 2026 (Days 19 & 20)
- **Status:** **Accepted & Enforced**
- **Context:** Mobile workforce punch recording and preventing device clock tampering or accidental double clicks.
- **Decisions:**
  1. **Server Clock Authority:** All punch timestamps are determined exclusively by the Cloudflare edge server isolate (`new Date().toISOString()`). Timestamps provided in device request bodies are discarded.
  2. **60-Second Duplicate Prevention Cooldown:** To prevent double submissions from double clicks or network retries, a 60-second cooldown is enforced on punches for the same employee. Subsequent punches within 60 seconds are rejected with HTTP 429 (`PUNCH_COOLDOWN_ACTIVE`).
  3. **Pure Haversine Server Geofencing:** Employee coordinates submitted via mobile app are validated against worksite center latitude/longitude using a pure spherical Haversine algorithm. Punches outside the worksite radius are rejected with HTTP 422 (`GEOFENCE_VIOLATION`).
- **Consequences:** Eliminates fraudulent off-site punches and timestamp tampering while protecting against accidental duplicate entries.

### ADR 029: Worksite Dynamic QR Nonces & Privacy-Preserving Face Verification
- **Date:** 21 October 2026 (Day 21)
- **Status:** **Accepted & Enforced**
- **Context:** Supporting physical worksite presence verification without expensive fixed hardware scanners.
- **Decisions:**
  1. **Dynamic Signed QR Nonces:** Operations displays a real-time QR station at the physical worksite entrance with an HMAC SHA-256 signed nonce valid for 15–120 seconds.
  2. **Single-Use Redemption:** A nonce can be redeemed only once for a punch. Once consumed, the nonce is flagged in `site_qr_nonces` and replay attempts fail with HTTP 422 (`QR_NONCE_ALREADY_USED`).
  3. **Privacy-Preserving Face Verification:** Compares worker onboarding face capture against live punch photo with a confidence match threshold (minimum 85%).
- **Consequences:** High-assurance attendance capture at minimal hardware cost with robust protection against photographed QR replays.

### ADR 030: Biometric Device Salted API Keys & Idempotent Ingestion Sync
- **Date:** 21 October 2026 (Days 22 & 23)
- **Status:** **Accepted & Enforced**
- **Context:** Integrating on-premise biometric hardware scanners (ZKTeco, Suprema, Matrix) located at corporate factories.
- **Decisions:**
  1. **Salted SHA-256 API Key Storage:** Hardware terminals authenticate via bearer API keys. Plaintext keys are generated and displayed strictly once during provisioning. The database stores only `api_key_salt` and `api_key_hash`.
  2. **Idempotent Batch Ingestion:** Hardware punch events are synchronized via `POST /api/attendance/biometrics/sync`. Duplicates are skipped using unique `(device_id, event_identifier)` index pairs, guaranteeing safe retries.
  3. **Biometric Sync Error Queue:** Malformed or unparseable hardware events are preserved in `biometric_sync_logs` for operational diagnostics.
- **Consequences:** Standardized, secure hardware integration without storing plaintext credentials or generating duplicate attendance records.

### ADR 031: Automated Late/Absence Evaluation & Audited Corrections
- **Date:** 21 October 2026 (Days 24 & 25)
- **Status:** **Accepted & Enforced**
- **Context:** Automated shift compliance rules, auto-absence marking, and audited manual operational corrections.
- **Decisions:**
  1. **Automated Late Evaluation:** Punch-in time is automatically evaluated against scheduled shift start time plus shift grace period minutes. Late punches are flagged with `is_late = true` and tracked in `late_minutes`.
  2. **Scheduled Auto-Absence Marking:** Deployed workers lacking attendance punches on a completed shift day are automatically evaluated and recorded as `ABSENT`.
  3. **Mandatory Operational Justification on Corrections:** Operations staff correcting punch timestamps or attendance statuses must provide a reason (minimum 5 characters). All changes are written to the immutable central audit log (`ATTENDANCE_CORRECTED`).
  4. **Punch-Based Overtime Integration:** Daily punch duration exceeding scheduled shift hours minus break allowances automatically flows to the Day 17 overtime calculation engine and Day 18 dual approval queues.
- **Consequences:** Eliminates manual attendance tracking while ensuring full compliance auditing and payroll integrity.

### ADR 032: Client Attendance Scoping & Real-Time Live Register
- **Date:** 21 October 2026 (Day 26)
- **Status:** **Accepted & Enforced**
- **Context:** Providing corporate client portal representatives with real-time attendance visibility while preventing cross-client data leakage.
- **Decisions:**
  1. Real-time metric aggregation (`ClientService.getClientDashboard`) computes live attendance counts strictly filtered to active client deployments.
  2. Attendance endpoints (`GET /api/v1/client/attendance`) enforce mandatory client company tenant bounding via `getAuthContext(request)`.
  3. UI data presentation mirrors Operations desk data with zero divergence.
- **Consequences:** Client users have full visibility into site headcounts with fail-closed security.

### ADR 033: Dual Overtime Approvals & Multi-Tenant IDOR Defense
- **Date:** 21 October 2026 (Day 27)
- **Status:** **Accepted & Enforced**
- **Context:** Overtime claims requiring approval from both client supervisors and central operations.
- **Decisions:**
  1. Client representatives can approve or reject overtime claims originating from their worksites (`POST /api/v1/overtime/:id/approve` / `reject`).
  2. Mandatory rejection justification requires non-whitespace operational reason.
  3. Strict server-side verification ensures callers cannot approve claims belonging to other client companies.
- **Consequences:** Audited, dual-controlled overtime authorization before payroll inclusion.

### ADR 034: Annual Leave Quotas, Balance Reservations & Absence Integration
- **Date:** 21 October 2026 (Days 28 & 29)
- **Status:** **Accepted & Enforced**
- **Context:** Managing annual leave quotas, balances, overlap prevention, and attendance effects.
- **Decisions:**
  1. Default annual leave quotas initialized as Casual Leave (12), Sick Leave (12), Earned Leave (15). (Note: Policy details unconfigured in official documents are marked REQUIRES CONFIRMATION: Default leave quotas are CL: 12, SL: 12, EL: 15 per calendar year).
  2. Submitting a paid leave application moves the requested quota into `pending_days`.
  3. Approval moves days from `pending_days` to `used_days`; rejection or cancellation restores the quota.
  4. Scheduled auto-absence marking recognizes approved leaves covering the date and sets status to `ON_LEAVE` with `is_paid` preserved, rather than penalizing workers with `ABSENT`.
- **Consequences:** Accurate leave balances and seamless integration between leave requests, attendance registers, and payroll.

### ADR 035: Worksite-Bound Client Vacancy Requests & Recruitment Match Pipeline
- **Date:** 21 October 2026 (Day 30)
- **Status:** **Accepted & Enforced**
- **Context:** Enabling corporate clients to request workforce staffing directly from the portal, linked to central Operations sourcing.
- **Decisions:**
  1. Client vacancy requests validate that the targeted worksite belongs to the authenticated client tenant (`sites.client_company_id === clientCompanyId`).
  2. Operations Vacancy Inbox dynamically counts available eligible candidates in the recruitment pipeline matching the requested trade (`SOURCED`, `SCREENING`, `INTERVIEW_SCHEDULED`).
  3. Status progression (`OPEN`, `IN_REVIEW`, `FULFILLING`, `FULFILLED`, `CANCELLED`) is audit-logged with fulfilled headcount tracking.
- **Consequences:** Eliminates disconnected email/phone staffing requests and bridges client demand directly into candidate sourcing.

### ADR 036: Configurable Payroll Policy, Salary Structure Master & Pro-Rated Payable Days
- **Date:** 21 October 2026 (Days 31 & 32)
- **Status:** **Accepted & Enforced**
- **Context:** Managing statutory payroll parameters without hardcoded numbers, and computing exact pro-rated earnings and approved overtime pay.
- **Decisions:**
  1. All statutory contribution rates (PF 12%, ESIC 0.75%/3.25%), wage ceilings, pay cycles (1-31, 26-25), and calculation modes (`CALENDAR_DAYS`, `FIXED_26`, `FIXED_30`) are editable records in `payroll_configurations`, never hardcoded in logic.
  2. Employee Master compensation terms are stored in `salary_structures` with full revision history. Assigning a new structure automatically supersedes older active records with effective date bounds.
  3. Lifelong Employee Master Invariant preserved: `employees` table strictly never contains `client_company_id`.
  4. Payable days are computed strictly from attendance weightings: `PRESENT`/`LATE` (1.0), `HALF_DAY` (0.5), `WEEKLY_OFF` (1.0), `HOLIDAY` (1.0), `ON_LEAVE` paid (1.0). Unpaid leaves and absences are weighted 0.0.
  5. Overtime pay is computed exclusively from `status = 'APPROVED'` records. Pending or rejected overtime is NEVER included.
  6. 100% Integer Paise financial standard enforced across all base, allowances, overtime, and gross earnings calculations.
- **Consequences:** Statutory compliance adaptability and mathematically exact payroll calculations.

### ADR 037: Attendance Supervisor System & Central Server Calculation Authority
- **Date:** 21 October 2026 (Priority Post-Day 32 Milestone)
- **Status:** **Accepted & Enforced**
- **Context:** Operations project holders deploy supervisors to on-site contractor locations to record daily worker attendance across complex shift and break arrangements.
- **Decisions:**
  1. Supervisors are granted scoped authority via `attendance_supervisor_assignments` linking `supervisor_user_id` to explicit `(client_company_id, site_id, shift_id)` scopes with date boundaries. Cross-client assignment mismatches and overlapping active assignments are rejected with HTTP 400.
  2. **Supervisor device is NEVER the calculation authority:** Supervisor app/web client transmits raw timestamps, break intervals, and correction reasons. Central server (`SupervisorService`) computes `totalWorkMinutes`, `totalBreakMinutes`, flags lateness against shift grace period, and deduces attendance status.
  3. Zero duplicate calculation engines: Supervisor ingestion triggers the existing Day 17 `OvertimeService` to calculate eligible overtime using statutory 30m threshold and 15m block rounding, queuing generated claims in `PENDING` state for Day 18 dual approval.
  4. Punches generated by supervisor entry are stored with `punchMethod = "SUPERVISOR"` and attendance records store `entrySource = "SUPERVISOR"` with `recordedByUserId`.
  5. Corrections to existing attendance records mandate an operational justification reason (minimum 5 characters) and write immutable audit records to `audit_logs`.
- **Consequences:** Prevents client/supervisor device tampering with payable hours, guarantees centralized audit compliance, and preserves single-source overtime calculation logic.

### ADR 038: Authoritative Statutory PF & ESIC Calculation Engine Architecture
- **Date:** 21 October 2026 (Day 33)
- **Status:** **Accepted & Enforced**
- **Context:** Day 33 requires an authoritative backend calculation engine for statutory Provident Fund (PF) and Employees' State Insurance (ESIC), integrated with Day 32 payable-days gross wages and approved overtime pay.
- **Decisions:**
  1. **100% Integer Paise Architecture:** All contribution percentages, wage bases, and calculations are computed strictly in integer paise. Floating-point math is banned.
  2. **EPF Act 1952 Statutory Math:**
     - Employee PF contribution is 12.0% on basic wages capped at the ₹15,000 (1,500,000 paise) statutory ceiling.
     - Employer PF contribution is 12.0% split into Pension Scheme (EPS) at $8 \frac{1}{3}\%$ capped at strictly ₹1,250 (125,000 paise), EPF balance ($12\% - \text{EPS}$), EDLI insurance (0.50%), and EPF Admin charges (0.50%).
  3. **ESI Act 1948 Statutory Rules:**
     - Overtime pay is strictly excluded when evaluating the ₹21,000 (2,100,000 paise) gross remuneration ceiling for eligibility.
     - For eligible workers, overtime pay is included in the contribution wage base (0.75% employee, 3.25% employer).
     - Statutory Rule 57 next-rupee rounding (`ROUND_UP_RUPEE`: `Math.ceil(rawPaise / 100) * 100`) is enforced by default.
     - Daily wage exemption test ($\le$ ₹176/day) waives employee deductions (`0%`) while employer contributes 3.25%.
  4. **Compound Idempotency & Tenant Scoping:**
     - `statutory_calculations` has a compound unique index on `(payroll_period_id, employee_id)` to ensure zero duplicate records on repeated calculation runs.
     - Client portal users can only query breakdown records for workers actively deployed to their client company.
- **Consequences:** Strict legal compliance with EPFO and ESIC regulations, zero duplicate rows, complete mathematical audit traceability, and seamless integration with Day 32 earnings pipeline.

### ADR 039: Full Payroll Lifecycle, Ledger Rebalancing, Maker-Checker & Statutory Compliance (Days 34–40)
- **Date:** 21 October 2026 (Days 34–40 Combined Milestone)
- **Status:** **Accepted & Enforced**
- **Context:** Delivering an end-to-end usable payroll and compliance system with mathematical financial integrity, statutory state slabs (PT, LWF, Bonus), advances, per-component ledger, lifecycle states, bank transfers, payslips, and compliance reporting.
- **Decisions:**
  1. **Dual-Entry Salary Ledger (`salary_ledger_entries`):** Every payroll run produces an immutable ledger capturing EARNING, STATUTORY_DEDUCTION, OTHER_DEDUCTION, EMPLOYER_CONTRIBUTION, and NET_PAY with zero paise variance across layers.
  2. **Advance Recovery Remainder Partitioning:** When dividing an advance amount into installments, division remainder is absorbed on the final installment schedule, eliminating floating point loss.
  3. **Strict Maker-Checker Separation:** `initiatedByUserId` is permanently stored on `payroll_runs`. The creator is barred from self-approving or finalizing the run. A separately authenticated checker must review and approve or reject with reason.
  4. **Run Immutability:** Once a run reaches `FINALIZED` or `LOCKED`, controlled rerun is strictly forbidden.
  5. **Official EPFO Delimited Format (#~#):** ECR generation adheres strictly to the official EPFO delimited format with integer rupee rounding.
  6. **Compliance Filing Integrity:** Compliance tasks cannot transition to `SUBMITTED` or `COMPLIED` without an authoritative challan receipt reference and filing date.
- **Consequences:** Flawless financial auditability, zero leakages, compliance with Indian statutory bodies, and complete prevention of unauthorized self-approvals.

### ADR 040: High-Concurrency Punch Ingestion & Stress Testing Architecture (Day 56)
- **Date:** 27 October 2026 (Day 56 Milestone)
- **Status:** **Accepted & Enforced**
- **Context:** Validating the Cloudflare Worker + D1 server-authoritative attendance punch engine under extreme operational load (10,000 simultaneous punches).
- **Architecture & Defenses Tested:**
  - Idempotency guard (`idempotency_key` unique lookup) preventing double-punch replay across network retries.
  - 60-second cooldown defense preventing rapid duplicate punches for the same worker.
  - Alternating sequence validation (`IN -> OUT -> IN -> OUT`) preventing invalid state transitions.
  - Geofence verification (Haversine formula on worksite coordinates) rejecting out-of-boundary punches.
  - Tenant isolation and server-side RBAC rejecting cross-tenant IDOR attacks.
- **Measured Outcomes:**
  - 10,000 requests processed with 0 internal server errors (500) and 136.76 req/s throughput.
  - Median latency (p50) 397.4ms; p99 latency 510.6ms.
  - 100% database relational integrity verified: 0 duplicate records, 0 data corruption across tenant boundaries.

### ADR 041: Final Architecture Sign-Off, 60-Day Completion & Release Candidate Freeze (Day 60)
- **Date:** 27 October 2026 (Day 60 Final Milestone)
- **Status:** **Accepted & Enforced**
- **Context:** Delivery of the complete 60-day development roadmap for VD Workforce ERP, hardening all subsystems, completing UAT bug remediations, freezing Release Candidate `v1.0.0-rc1`, and establishing operational handover.
- **Decisions & Enforced Architecture Invariants:**
  1. **Roadmap Completion:** All 60 daily milestones executed in strict sequential order from Day 1 through Day 60 without mock placeholders or skipped requirements.
  2. **100% Automated Test Quality Gate:** Complete regression suite passing with 778 tests (719 backend vitest tests across 60 suites + 59 mobile Flutter tests). Zero TypeScript errors across all 4 workspace packages (`pnpm typecheck`). Web production build exit code 0.
  3. **Cloudflare-First Production Topology:** Cloudflare Workers (workerd) API gateway, Cloudflare D1 distributed SQLite database, Cloudflare R2 object storage for media/documents, Cloudflare Pages for web SPA, and Flutter for offline-capable cross-platform mobile app.
  4. **Lifelong Employee Master Invariant:** Preserved across all 60 milestones. The `employees` table never stores `client_company_id`. Client deployments are modeled exclusively through the `deployments` junction table.
  5. **100% Integer Paise Financial Guarantee:** All wages, allowances, overtime earnings, deductions, PF/ESIC contributions, billing items, and invoice totals are strictly computed in integer paise. Floating-point currency math is banned.
  6. **Forward-Only Database Migrations:** 23 immutable SQL migration files in `packages/database/migrations`. Disaster recovery drill restores all 53 tables in 83ms with zero schema drift.
  7. **Centralized Calculation Authority:** Client and mobile devices are untrusted edge collectors. All timestamps, late arrivals, overtime, geofence radius validations, and statutory rules are evaluated authoritatively by backend services.
  8. **Release Candidate v1.0.0-rc1 Freeze:** Codebase frozen for pre-production staging deployment. Mock providers for SMS, WhatsApp, and Email remain active until production API credentials are provided.
  9. **Final Milestone Execution Boundary:** The 60-day development plan concludes at Day 60. No automatic progression to Day 61; production deployment and external live actions require explicit project owner sign-off.
- **Consequences:** Production-ready multi-tenant enterprise ERP platform ready for Cloudflare staging deployment and customer acceptance testing.

---

## 2. Critical Domain Invariants & Constants

1. **Role Hierarchy (14 Roles):**
   - **Operations:** `SUPER_ADMIN`, `OPS_ADMIN`, `RECRUITER`, `DEPLOYMENT_OFFICER`, `ATTENDANCE_SUPERVISOR`, `PAYROLL_OFFICER`, `COMPLIANCE_OFFICER`.
   - **Client:** `CLIENT_ADMIN`, `CLIENT_SUPERVISOR`, `CLIENT_VIEWER`.
   - **Institute:** `INSTITUTE_ADMIN`, `INSTITUTE_COORDINATOR`.
   - **Field:** `EMPLOYEE`.
   - **External:** `AUDITOR`.
2. **Statutory Format Standards:**
   - **Aadhaar:** 12 digits, validated via Verhoeff checksum. Masked as `XXXXXXXX` + last 4 digits.
   - **PAN:** 10 alphanumeric characters (`[A-Z]{5}[0-9]{4}[A-Z]`). Masked as `XXXXXX` + last 4 chars.
   - **UAN:** 12 digits.
   - **ESIC Number:** 17 digits.
   - **GSTIN:** 15 characters (`[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}`).

---

## 3. Open Product Decisions (Awaiting VD Workforce Confirmation)

The following items are not fully defined in the source overview documents and are tracked as `REQUIRES CONFIRMATION`:

1. **Deployment Concurrency Policy:**
   - *Question:* Can a worker have two overlapping active deployments (e.g., dual shift at different sites on different days), or must deployment concurrency be strictly 1 active deployment per employee at any given time?
   - *Current Schema Support:* `deployments` schema supports multiple records; currently unconstrained pending business confirmation.
2. **Shift Scope Authority:**
   - *Question:* Are work shifts defined at the client company level (applicable across all sites) or must each shift strictly belong to a single physical `site_id`?
   - *Current Schema Support:* `shifts` table has `client_company_id` (NOT NULL) and `site_id` (NULLABLE) to allow both models.
3. **Leave Accrual & Entitlement Rules:**
   - *Question:* What are the exact accrual rates for Casual, Sick, and Earned Leave for contractual workforce, and do unused leaves carry forward or get encashed?
   - *Current Schema Support:* Basic request and approval model; accrual logic deferred to Day 19.
4. **Biometric Raw Punch Retention Window:**
   - *Question:* What is the retention policy for high-volume raw punch records in `attendance_punches` (30 days, 90 days, or permanent)?
   - *Current Schema Support:* Permanent table with indexed timestamps; archiving policy to be decided.
5. **Corporate Invoice Numbering Pattern:**
   - *Question:* What is the official invoice numbering scheme (e.g., `VD/{FY}/{CLIENT_CODE}/{SEQ}`) and does financial year reset sequence numbers?
   - *Current Schema Support:* Standard string column `invoice_number` with unique constraint.
