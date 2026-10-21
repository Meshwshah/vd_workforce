# VD Workforce — Product Requirements Document (PRD)

**Document ID:** `PRD-VDWF-V1.0`  
**Author:** Lead Software Architect & Product Engineering Team  
**Approved Sources:** *VD Workforce Project Overview Report* & *VD Workforce Project Timeline*  
**Architecture:** Cloudflare-First / Cloudflare-Only  
**Status:** Active Living Document (Synchronized with Codebase)  
**Last Updated:** 21 October 2026 (Day 15 & Day 16 Complete)  

---

## 1. Product Overview

**VD Workforce** is an enterprise workforce management and staffing platform designed to automate and streamline industrial and blue-collar staffing operations.

The platform unifies four distinct user-facing products sharing a single Cloudflare Worker API backend (`@vd/api`) and shared Cloudflare D1 database:

```
+-------------------------------------------------------------------------------+
|                       Unified Web Platform (Cloudflare)                       |
|   +-----------------------+ +---------------------+ +---------------------+   |
|   |   VD Ops Web Panel    | |  Client Web Portal  | |   Institute Portal  |   |
|   |      (`OPS` Role)     | |   (`CLIENT` Role)   | |  (`INSTITUTE` Role) |   |
|   +-----------------------+ +---------------------+ +---------------------+   |
+-------------------------------------------------------------------------------+
                                        │
                                  HTTPS / JSON
                                        ▼
+-------------------------------------------------------------------------------+
|               Cloudflare Workers API Layer (@vd/api)                          |
|   - Server-side RBAC & Fail-Closed Tenant Isolation                           |
|   - Web Crypto Native PBKDF2 Auth & Hashed Session Tokens                     |
|   - Cryptographic Employee OTP Service with Single Session Binding            |
|   - Centralized Zod Validation & Standard JSON Error Boundary                 |
+-------------------------------------------------------------------------------+
             │                                                 │
             ▼                                                 ▼
+-----------------------------+               +---------------------------------+
| Cloudflare D1 Relational DB |               | Cloudflare R2 Object Storage    |
| - 30 Relational Tables      |               | - Encrypted KYC & Contract Files|
| - Paired Drizzle ORM        |               | - Scoped Private File Storage   |
+-----------------------------+               +---------------------------------+
             ▲
             │ HTTPS / JSON
+-------------------------------------------------------------------------------+
|               Employee Mobile Application (Flutter - Android First)           |
|   - Mobile Phone + OTP Authentication (`EMPLOYEE` Role)                       |
|   - Attendance Punching, Leave Requests, Payslips, PF/ESIC Statements         |
+-------------------------------------------------------------------------------+
```

### The 4 User Experiences:
1. **VD Ops Web Panel** (`OPS` Role): Internal control room for recruiters, deployment officers, attendance supervisors, payroll managers, and compliance officers. Full administrative control.
2. **Client Web Portal** (`CLIENT` Role): Dedicated portal for corporate client representatives to view contracted worker rosters, verify real-time site attendance, approve overtime before payroll lock, view invoices, and download compliance challans.
3. **Institute Portal** (`INSTITUTE` Role): Placement portal for partner ITIs and polytechnic colleges to register student batches, participate in campus recruitment drives, and track joining statuses.
4. **Employee Mobile App** (`EMPLOYEE` Role): Flutter mobile app (Android first) for placed field workers to view deployed shift schedules, submit geofenced punches, request leave, and download payslip PDFs.

---

## 2. Business Objectives & The Complete Workforce Lifecycle

VD Workforce enforces a strict, unified business lifecycle where attendance serves as the single source of truth for both employee payroll and client billing:

```
Recruitment
    │
    ▼
Onboarding (KYC Verification & Document Vault)
    │
    ▼
Employee Master (Permanent Lifetime Master Record)
    │
    ▼
Deployment (Client / Site / Shift / Commercial Rate Assignment)
    │
    ▼
Attendance (GPS Geofence / QR / Face / Biometric Sync)
    │
    ▼
Overtime & Leave Management (Pre-Payroll Verification & Client Signoff)
    │
    ▼
Payroll Processing (Gross Pay, Statutory PF/ESIC/PT, Net Pay in Paise)
    │
    ▼
Compliance (PF ECR, ESIC Challans, CLRA Registers, Form A/B)
    │
    ▼
Billing & Invoicing (GST-Compliant Client Invoices)
    │
    ▼
Reporting & Forensic Audit Trail
```

---

## 3. Functional Requirements

### 3.1 Recruitment & Candidate Management
- Sourcing candidates across walk-ins, mobilization drives, referrals, and institute drives.
- Candidate pipeline: `SOURCED` → `SCREENING` → `INTERVIEW_SCHEDULED` → `SELECTED` → `REJECTED` → `ONBOARDING` → `HIRED`.
- Deduplication by phone number and Aadhaar reference.

### 3.2 Onboarding & KYC Verification
- Digital collection of Aadhaar, PAN, Bank Passbook, and passport photographs.
- Polymorphic document vault in Cloudflare R2 with verification status tracking (`PENDING_UPLOAD`, `UPLOADED`, `VERIFIED`, `REJECTED`).

### 3.3 Employee Master
- Lifelong master record (`employees`) retaining personal details, emergency contacts, qualification, and trade.
- **Architectural Rule:** `employees` strictly contains **no client company reference**. Client assignment is temporal and governed solely through deployments.

### 3.4 Deployments, Sites & Shifts
- Assignment of workers to specific client companies, operational sites, and configured shifts.
- Tracks billing rate (in paise), trade, contract start date, and contract end date.
- Status lifecycle: `ACTIVE`, `COMPLETED`, `TERMINATED`, `TRANSFERRED`.

### 3.5 Attendance Engine (Single Source of Truth)
- Unified attendance records (`attendance_records`) consolidating raw punches from GPS, QR, Face, and Biometric hardware.
- Status: `PRESENT`, `ABSENT`, `HALF_DAY`, `ON_LEAVE`, `WEEKLY_OFF`, `HOLIDAY`.
- Supervisor correction workflow requiring reason and user attribution (`corrected_by_user_id`).

### 3.6 Overtime & Leave Management
- Overtime request tracking with mandatory client pre-approval before monthly payroll freeze.
- Leave management supporting Casual, Sick, and Earned leaves with approval workflows.

### 3.7 Payroll Engine
- Financial integrity: all salaries, allowances, and deductions calculated strictly in **integer paise** (₹1 = 100 paise).
- Monthly payroll runs (`payroll_runs`) transitioning from `DRAFT` → `PREVIEW` → `FINALIZED` → `DISBURSED`.
- Automated statutory deductions: Provident Fund (12% employee / 12% employer), ESIC (0.75% employee / 3.25% employer), and Professional Tax.

### 3.8 Statutory Compliance & Reporting
- Monthly generation of PF ECR files, ESIC challans, and CLRA registers.
- Compliance receipt vault accessible to clients for regulatory inspection.

### 3.9 Invoicing & Commercial Billing
- Automated client billing generated from finalized deployment attendance records.
- GST-compliant invoice generation with itemized line items and tax breakdown in paise.

### 3.10 Announcements & Training
- Targeted notifications broadcast system-wide or scoped to client company or specific trade.
- Safety and operational training assignment and completion tracking.

### 3.11 Institute Portal & Campus Drives
- Management of campus hiring drives with partner technical colleges and ITIs.
- Batch candidate registration, interview evaluation, selection, and deployment onboarding.

### 3.12 Web Application Shell & Private Document Storage (Day 5 Foundation)
- Unified multi-role web platform (`@vd/web`) serving OPS (`/ops`), CLIENT (`/client`), and INSTITUTE (`/institute`) from a single responsive application shell.
- Role-based routing and UX navigation guards with server-side authoritative enforcement via Day 4 RBAC.
- Client Portal multi-tenant isolation: Tenant identity is strictly derived from the verified backend session (`authContext.clientCompanyId`); URL parameters, query strings, and client-supplied tenant identifiers are never trusted.
- Field worker containment: The `EMPLOYEE` role is confined to the mobile app; web access renders a controlled instruction redirecting the worker to the mobile application.
- Private Cloudflare R2 Document Storage: Secure document upload, binary signature (magic bytes) validation, centralized upload size/extension controls, server-controlled object keys (`documents/{ownerType}/{ownerId}/{docId}.{ext}`), and streaming downloads with nosniff security headers and IDOR defense.

### 3.13 Employee Mobile App Foundation (Day 6 Foundation)
- Dedicated native mobile client built with Flutter (`apps/mobile`), targeting Android (primary) and iOS (compatible).
- Clear product separation: The mobile app serves exclusively field workers (`EMPLOYEE` role); all other roles are directed to the web portal.
- Four-state authentication lifecycle: `UNINITIALIZED` (checking local hardware vault), `UNAUTHENTICATED` (mobile phone sign-in shell), `AUTHENTICATED` (field worker dashboard shell), and `AUTHENTICATION_EXPIRED` (safe session expiration redirect).
- Hardware-backed secure storage (`PlatformSecureTokenStorage` via `flutter_secure_storage` using Android Keystore/EncryptedSharedPreferences and iOS Keychain) for sensitive session tokens. Plaintext tokens, SharedPreferences, and debug log exposure are strictly prohibited.
- Centralized `ApiClient` supporting GET, POST, PUT, DELETE with automated Bearer token injection, request correlation UUIDs (`X-Request-Id`), network timeout guards, and standardized error mapping to backend JSON envelopes.
- Multi-tier environment configuration (`dev`, `staging`, `production`) avoiding hardcoded API endpoints and secrets.
- Network state management tracking `ONLINE`, `OFFLINE`, and `RECONNECTING` connectivity with offline warnings; no fake offline punch synchronization.
- Reusable UI component library matching corporate design tokens, including Home dashboard, route guards, and placeholders for Attendance, Leave, Payslips, PF/ESIC, Announcements, Training, and Profile (with strict zero fake data policy).

### 3.14 Employee Mobile OTP Authentication End-to-End & Disaster Recovery (Day 7)
- Unbiased cryptographically secure 6-digit numeric OTP generation (`100000..999999`) with 16-byte random salts and SHA-256 storage (`salt:otp`); plain OTPs are never stored in the database.
- 5-minute (300s) expiration window, 60-second cooldown between requests, and maximum 5 requests per 10-minute sliding window.
- Maximum 3 incorrect verification attempts before locking the OTP request (`MAX_ATTEMPTS_EXCEEDED`).
- Account enumeration defense: unregistered, inactive, and non-employee numbers receive identical generic responses, preventing phone discovery.
- Single session architecture: successful OTP verification establishes standard session in `user_sessions`, returning bearer token compatible with `/api/v1/auth/me`.
- Mobile verification UI: `OtpVerificationScreen` with 6-digit PIN input, countdown timer, resend button, and error alerts.
- Database backup & restore: automated SQL dump generation with SHA-256 checksums, production safety guard (`CONFIRM_PRODUCTION_RESTORE=true`), and DR drill.

### 3.15 Client Management & Commercial Billing Configuration (Day 9)
- **Corporate Client Enterprise Master**: Centralized account records for client manufacturing companies (`client_companies`), including legal business name, brand/trade name, registered billing address, and statutory identifiers (GSTIN, corporate PAN).
- **Contract Terms & SLA Management**: Formal contract lifecycle management with contract reference/SLA number, validity periods (`contractStartDate`, `contractEndDate`), contract status (`DRAFT`, `ACTIVE`, `EXPIRED`, `TERMINATED`), and custom service terms. End date must be on or after start date.
- **Integer Paise Billing Rate Cards**: Commercial staffing rate configuration strictly stored as integer paise (`billingRatePaise`), preventing floating-point rounding errors across monthly, hourly, or daily billing units (`billingUnit`). Converted to ₹ rupees in presentation views via `formatPaiseToRupees`.
- **Duplicate Company Conflict Detection**: Protection against duplicate registrations via exact PAN, exact GSTIN, or normalized company name combined with identical contact phone or email (HTTP 409 Conflict).
- **Strict Role-Confinement & IDOR Defense**: Management routes (`POST`, `PATCH`, `GET /api/v1/clients`) confined strictly to Operations staff with `CLIENTS_READ` / `CLIENTS_MANAGE`. Client portal users can only access their own bound `clientCompanyId` (`GET /api/v1/clients/:id`), preventing IDOR enumeration.
- **Granular Multi-Event Audit Trail**: Immutable logging recording `CLIENT_CREATED`, `CLIENT_UPDATED`, `CLIENT_STATUS_CHANGED`, `CLIENT_CONTRACT_UPDATED`, and `CLIENT_BILLING_RATE_UPDATED` with sanitized before/after state diffs and zero secret exposure.
- **Web UI & Zero Fake Data Policy**: Accessible client management dashboard with KPI stat summary, searchable data table, Add/Edit modals, and client details drawer with explicit empty states for downstream operational modules (physical sites, deployments, invoices).

### 3.16 Client Portal Login Management & Client Portal Shell (Day 10)
- **Ops Panel Client Portal Account Administration**:
  - Provisioning authorized login accounts for client companies (`POST /api/v1/clients/:id/users`) with automatic `CLIENT` role assignment and server-side binding to `clientCompanyId`.
  - Directory listing of portal users (`GET /api/v1/clients/:id/users`) with sensitive fields (password hashes, tokens) strictly redacted.
  - Lifecycle status management (`PATCH /api/v1/clients/:id/users/:userId/status`): toggling between `ACTIVE`, `INACTIVE`, and `SUSPENDED`. Toggling to non-active status immediately revokes all active sessions for that user.
  - Multi-tenant IDOR protection: Client users can only list and inspect users belonging to their own bound client company (403 Forbidden on cross-tenant access).
- **Cryptographically Secure Single-Use Password Reset**:
  - Secure reset initiation (`POST /api/v1/clients/:id/users/:userId/reset-password`) generating single-use, 32-byte cryptographically random tokens whose SHA-256 hash alone is stored server-side with a 1-hour expiration window.
  - Immediate session invalidation: initiating a password reset terminates all existing active sessions for the user.
  - Single-use redemption (`POST /api/v1/auth/reset-password`) verifying token hash, expiration, and prior usage, updating PBKDF2 password hash, and revoking any active sessions. Reused, expired, or tampered tokens are rejected with HTTP 401.
  - Delivery architecture: non-production test provider allows safe automated testing; production environment secrets safeguard against unauthorized secret disclosure.
- **Dedicated Branded Client Portal Shell & Scoped Dashboard**:
  - Branded layout at `/client/*` with corporate client company name, trade brand, active contract status badge, and role-scoped navigation.
  - Scoped Dashboard API (`GET /api/v1/client/dashboard`): derives client identity strictly from the server-verified session `clientCompanyId` (never trusting client-supplied URL or query parameters).
  - 4 real-data stat cards: (1) Contract Status & SLA reference, (2) Agreed Billing Rate in integer paise formatted to ₹ with payment terms, (3) Active Physical Sites count, and (4) Currently Deployed Workers count.
  - Zero Fake Data guarantee: displays honest, database-backed metrics and explicit empty states for upcoming modules (physical worksites, deployed workforce rosters, automated billing invoices).

### 3.17 Candidate Sourcing & Intake Pipeline APIs (Day 11)
- **Multi-Channel Intake Registration (`POST /api/v1/candidates`)**:
  - Multi-channel attribution capturing `WALK_IN`, `REFERRAL` (with `referredBy`), `MOBILIZATION_DRIVE` (with `driveName`, `driveLocation`), and `CAMPUS_DRIVE` (with `instituteId` foreign key).
  - Privacy-preserving duplicate defense: E.164 phone normalization with database uniqueness, and keyed HMAC-SHA256 Aadhaar deduplication using edge secret (`AADHAAR_HMAC_KEY`).
  - Stored references are strictly masked (`XXXX-XXXX-1234`), while internal HMAC hashes are redacted from audit logs and excluded from public API responses.
  - Strict initial state enforcement: all newly created candidates start at `SOURCED`.
- **Enforced Recruitment Pipeline State Machine (`PATCH /api/v1/candidates/:id/status`)**:
  - Valid transitions: `SOURCED` -> `SCREENING` -> `INTERVIEW_SCHEDULED` -> `SELECTED`, with disqualification to `REJECTED`.
  - Rejection of illegal state jumps and attempts to revive terminal `REJECTED` records.
  - Immutable audit trail recording before/after states with zero sensitive identity leakage.
- **Lifelong Employee Master Rule**:
  - Candidates remain strictly in `candidates` table without `client_company_id` foreign key.

### 3.18 Recruitment Candidate Directory, Search, Filtering & Sensitive-Data Security (Day 12)
- **Recruitment Management Interface (`/ops/recruitment`)**:
  - Connected to live backend data (`GET /api/v1/candidates`), accessible exclusively to OPS staff with `RECRUITMENT_READ` clearance.
  - Real database-backed KPI stat cards: Total Candidates Sourced, Active Pipeline in Screening/Interview, Selected Candidates, and Active Sourcing Channels.
  - Responsive candidate directory table displaying Candidate Name, Qualification, Protected Phone (`XXXXXX1234`), Trade & Experience, Sourcing Channel with Attribution, Pipeline Status badge, and Registration Date.
- **Search, Filtering, Dynamic Sorting & Pagination**:
  - Keyword search matching across candidate full name, phone number, email address, and trade category.
  - Sourcing status filter (`ALL`, `SOURCED`, `SCREENING`, `INTERVIEW_SCHEDULED`, `SELECTED`, `REJECTED`).
  - Sourcing channel filter (`ALL`, `WALK_IN`, `REFERRAL`, `MOBILIZATION_DRIVE`, `CAMPUS_DRIVE`).
  - Server-side sorting dropdown supporting `createdAt:desc`, `createdAt:asc`, `fullName:asc`, `fullName:desc`, `experienceYears:desc`.
  - Accessible pagination controls (`currentPage`, `totalPages`, `totalItems`, `itemsPerPage`) with upper limit cap (100).
- **Candidate Details Dossier View & Pipeline Actions**:
  - Modal dossier displaying full candidate profile, trade, experience, masked contact details, sourcing channel attribution, and intake assessment notes.
  - Statutory identity protection: masked Aadhaar reference (`XXXX-XXXX-1234`) with PII restricted lock indicator, masked PAN (`XXXXX1234F`), and zero HMAC leak.
  - Confirmation-based pipeline status transitions with notes capture dialogs triggering `PATCH /api/v1/candidates/:id/status`.
  - Zero raw PII exposure guarantee across table views, detail dossiers, and client-side payloads.

### 3.19 Candidate Screening, Trade-Specific Scoring and Interview Evaluation (Day 13)
- **Trade Competency Screening Assessment (`candidate_assessments`)**:
  - Evaluation rubric based on 4 standardized criteria: Technical Knowledge (0–25), Practical Hands-on Skill (0–25), Industrial Safety & PPE Awareness (0–25), and Reliability & Attitude (0–25).
  - Server-calculated total score out of 100 (`totalScore = sum of 4 criteria`); client-submitted totals are strictly unauthoritative.
  - Historical assessment rounds are preserved without destructive overwriting.
  - Creating an assessment on a `SOURCED` candidate automatically advances their pipeline status to `SCREENING`.
  - Disqualified/rejected candidates cannot receive new assessments.
- **Candidate Interview Scheduling & Evaluation (`candidate_interviews`)**:
  - Structured scheduling supporting `TECHNICAL`, `HR`, `CLIENT_PREVIEW`, and `FINAL` interview rounds with ISO timestamps.
  - Interviewer assignment validated against active system users.
  - Scheduling an interview validates candidate state (requires `SCREENING` or `INTERVIEW_SCHEDULED`) and transitions `SCREENING` candidates to `INTERVIEW_SCHEDULED`.
  - Interview feedback capture with 1–5 star rating and evaluation remarks.
  - Outcome progression: marking an interview as `SELECTED` advances the candidate to `SELECTED`. Marking as `REJECTED` transitions the candidate to terminal `REJECTED`.
- **Recruitment Pipeline Overview (`GET /api/v1/recruitment/overview`)**:
  - Consolidated metrics across pipeline states, recent assessments, and upcoming scheduled interviews.

### 3.20 Candidate Onboarding, Joining Kit & Employee Master Creation (Day 14)
- **Candidate Onboarding Workflow (`candidate_onboarding`)**:
  - Initiation restricted strictly to candidates in `SELECTED` status (`POST /api/v1/candidates/:id/onboarding`); sets candidate status to `ONBOARDING`.
  - Captures anticipated joining date, reporting location, emergency contact, verified bank details, UAN, and ESIC numbers.
  - Duplicate prevention: attempting to re-initiate onboarding for a candidate with an active record fails with HTTP 409 Conflict.
- **Statutory Joining Checklist & Verification Gates**:
  - 6 mandatory verification gates:
    1. Identity Verification (Aadhaar / Photo ID)
    2. Address Proof Verification
    3. Bank Details Verification
    4. Statutory Forms Execution (EPF Form 11 & Gratuity Form F)
    5. Medical Fitness Certificate Approval
    6. Joining Kit Issuance & Safety Guidelines Acknowledgement
  - Incremental updates via `PATCH /api/v1/candidates/:id/onboarding/checklist`.
  - Strict approval gate (`POST /api/v1/candidates/:id/onboarding/approve`): all 6 items must be verified before onboarding can be approved.
- **Lifelong Employee Master Creation (`POST /api/v1/candidates/:id/onboarding/convert-to-employee`)**:
  - **NON-NEGOTIABLE ARCHITECTURAL INVARIANT**: The `employees` table represents lifelong employment with VD Workforce and **NEVER contains `client_company_id`**. Client assignment belongs exclusively in `deployments`.
  - Generates immutable sequential Employee Code formatted as `VDWF-{YYYY}-{0001}`.
  - Converts candidate identity, verified bank account, and statutory references into the `employees` table.
  - Updates candidate status to `HIRED` and onboarding status to `COMPLETED`.
  - Duplicate conversion prevention: repeated calls fail safely with HTTP 409 Conflict.
  - Immutable audit trail recording `EMPLOYEE_CREATED` with zero sensitive data leakage.

### Day 15 Deliverables: Worksites Management, Geofencing & Deployment Engine Foundation
- **Worksite Data Model & Geospatial Verification**:
  - `sites` table: `id` (UUIDv4), `client_company_id`, `site_name`, `site_code`, `description`, `address`, `latitude`, `longitude`, `geofence_radius_meters`, `punch_policy` (`GPS`, `QR`, `FACE`, `BIOMETRIC`), `status` (`ACTIVE`, `INACTIVE`), `created_at`, `updated_at`.
  - Server-side coordinate bounds validation: Latitude [-90.0, 90.0], Longitude [-180.0, 180.0], Geofence radius positive integer [20m, 5000m].
  - Multi-tenant client ownership enforcement: Client user restricted strictly to own company worksites; OPS user has global management.
- **Initial Deployment Engine Foundation (`POST /api/v1/deployments`)**:
  - Non-negotiable cross-client integrity checks:
    1. Employee exists, is verified in Employee Master, and holds `ACTIVE` or `PROBATION` employment status.
    2. Target client company exists and is active.
    3. Selected worksite strictly belongs to target client company (`SITE_CLIENT_MISMATCH` rejection).
    4. Selected shift (if provided) strictly belongs to target client and matches site applicability rules.
    5. Billing rate configured strictly as positive integer paise with specified billing cycle (`MONTHLY`, `DAILY`, `HOURLY`).
  - Immutable audit trail on creation (`DEPLOYMENT_CREATED`).

### Day 16 Deliverables: Work Shifts Master, Deployment Lifecycle & Employee Master Dossier
- **Work Shifts Master Engine (`/api/v1/shifts`, `/api/v1/clients/:id/shifts`)**:
  - Client-wide and site-specific shifts (`client_company_id`, optional `site_id`).
  - Shift timing parameters: `start_time` (HH:MM), `end_time` (HH:MM), `grace_time_minutes` (0–120m), `break_duration_minutes` (0–240m), `status` (`ACTIVE`, `INACTIVE`).
  - Dynamic duration calculation: automatic detection of overnight shifts crossing midnight (e.g. 22:00 to 06:00 = 8h gross minus break = net working duration).
  - Validation guards: break duration cannot equal or exceed gross shift duration; net working duration minimum 30 minutes.
  - Multi-tenant boundary isolation: client users can only inspect and manage their own company shifts.
- **Deployment Lifecycle Operations (`/api/v1/deployments/:id`)**:
  - Updating assignment parameters (`PATCH /api/v1/deployments/:id`): permits updating shift, billing rate, trade, end date, and operational notes on active deployments. Modifying terminal deployments (`COMPLETED`, `TERMINATED`, `CANCELLED`) is strictly rejected.
  - Ending deployment (`POST /api/v1/deployments/:id/end`): cleanly terminates active assignment, sets `end_date`, updates status to `COMPLETED` or `TERMINATED`, appends reason, and writes `DEPLOYMENT_ENDED` audit log.
  - Transferring deployment (`POST /api/v1/deployments/:id/transfer`): atomic transition closing the current deployment as `TRANSFERRED` on the effective date and creating a new `ACTIVE` deployment record at the target client, site, and shift. Completely preserves continuous employment history.
- **Employee Master Directory & Statutory Dossier (`/api/v1/employees`, `/api/v1/employees/:id`)**:
  - Lifelong Employee Master Invariant: zero client reference in `employees`.
  - Directory search and filtering by trade, qualification, and employment status.
  - Detailed dossier with current deployment resolution and full multi-client career history timeline (`GET /api/v1/employees/:id/deployments`).
  - Strict PII protection: Aadhaar masked (`XXXX-XXXX-1234`), PAN masked (`XXXXX1234F`), bank account masked (`XXXXXX7890`), phone and email masked. Fully responsive Web UI components.

---

## 4. Role & Authorization Model

| Role | Intended Audience | Access Scope | Key Permissions |
| :--- | :--- | :--- | :--- |
| `OPS` | VD Operations Staff | Global system oversight | Full CRUD across recruitment, deployments, payroll, compliance, and audit logs |
| `CLIENT` | Corporate Clients | Own company & deployed workers | Read-only workers roster, view attendance, approve OT, view invoices, download compliance |
| `INSTITUTE`| ITI / College Partners | Own registered campus drives | Register students, view drive schedules, track candidate selection & joining |
| `EMPLOYEE` | Deployed Field Workers | Self-only records | View personal profile, submit mobile punch, request leave, download payslips |

---

## 5. Security & Privacy Requirements

1. **Statutory PII Protection**: Plaintext Aadhaar (12 digits), PAN (10 chars), and Bank Account numbers must NEVER be exposed in generic API responses or written to application logs. Utilities (`maskAadhaar`, `maskPan`, `maskBankAccount`) mask sensitive digits.
2. **Hashed Session Storage**: The database persists only the SHA-256 hash of session bearer tokens (`token_hash`). Raw tokens are never stored in D1.
3. **Password Security**: Native Web Crypto PBKDF2-HMAC-SHA512 with 100,000 iterations and unique 16-byte random salt per user.
4. **Server-Side Tenant Isolation**: Multi-tenant boundaries are strictly enforced on the server. Client users can only access records linked to their validated session `clientCompanyId`.
5. **IDOR Prevention**: All object requests (deployments, invoices, attendance) verify ownership against the authenticated identity before returning data.
6. **Immutable Audit Trail**: Append-only audit logs capturing actor, role, entity, action, request correlation ID (`X-Request-Id`), and sanitized before/after state diffs.
7. **Private Document Storage**: Files stored in private Cloudflare R2 buckets with pre-signed / permission-checked access URLs.

---

## 6. Non-Functional Requirements

- **Cloudflare-Only Mandate**: Cloudflare Workers, Cloudflare D1, Cloudflare R2, Cloudflare Queues. Zero external BaaS (no Firebase, Supabase, Clerk, Auth0, AWS).
- **Latency & Performance**: Sub-100ms API response target at the edge.
- **Fail-Closed Security**: Any request with unverified identity, missing scope binding, or unverified permission is rejected with HTTP 401 or HTTP 403.
- **Reliability & Auditability**: Zero loss of financial or attendance records; tamper-resistant audit logs.

---

## 7. 60-Day Development Timeline Summary

| Phase | Days | Focus Area |
| :--- | :---: | :--- |
| **Phase 1: Architecture & Data Foundation** | 1–4 | Repository setup, schema design, Worker API foundation, staff auth, RBAC & tenant isolation |
| **Phase 2: Core Master & Operations** | 5–15 | Candidate recruitment, onboarding workflows, Employee Master CRUD, client management |
| **Phase 3: Deployments & Attendance** | 16–30 | Deployment engine, site geofencing, attendance punch engine, supervisor corrections, leave/OT |
| **Phase 4: Payroll, Compliance & Billing** | 31–45 | Payroll calculation engine, PF/ESIC deductions, client invoice generation, compliance registers |
| **Phase 5: Web UI & Client Portal** | 46–55 | Ops control panel, Client Web Portal, Institute Portal screens, Tailwind CSS component system |
| **Phase 6: Mobile App & Production Release**| 56–60 | Flutter employee mobile app, end-to-end integration, performance tuning, production launch |
