# VD Workforce ERP — Visual UI Walkthrough & Verification Report
**Milestones Verified:**
- Day 15 + Day 16: Worksites, Shifts & Deployments Engine
- Day 17 + Day 18: Overtime Calculation Engine & Dual Approval Queues
- Day 19–25: Attendance Engine, GPS Geofencing, QR Nonces, Biometrics, Late/Absence Rules, and Punch Overtime
**Execution Context:** Node.js Web Preview Server (`http://localhost:3000`) on Windows  
**Verification Date:** 21 October 2026  
**Status:** ✅ Fully Verified (Desktop & Mobile, 467 Vitest + 32 Flutter Tests Passing)

---

## 1. Executive Summary & Server State

The local preview server is running as an active daemon task at **http://localhost:3000**.
- **Backend API Contract:** Cloudflare Worker / Miniflare with local D1 SQLite and local R2.
- **Frontend Architecture:** Reusable Component System (`@vd/web`), WCAG 2.1 AA accessible forms, atomic tokens (`/styles/theme.css`), and role-scoped layout shells.
- **Visual Inspection Method:** High-resolution headless browser captures (1440×900 desktop viewport, 375×812 mobile viewport) directly inspecting the running HTTP server. Zero synthetic mockups or fabricated screenshots were used.

---

## 2. Milestone A (Day 15) — Worksites Management & Geofencing Directory

### Features Verified:
1. **Directory Table & KPIs:** Displays configured worksites, active operational status, geofence radius in meters, and punch verification policy (GPS, Biometric, Face, QR).
2. **Geospatial Bounds Enforcement:** Latitude strictly between -90 and 90, Longitude strictly between -180 and 180, radius positive integer.
3. **Client Ownership:** Sites are bound to owning corporate clients (`Tata Precision Ltd`, `Bajaj Automotive Components`, `Mahindra Heavy Engineering`).
4. **Responsive Layout:** Grid dynamically shifts from 4-column metric cards on desktop to stacked responsive cards on mobile viewports.

### Visual Captures:

#### Worksite Directory (Desktop 1440×900)
![Day 15 Worksite Directory Desktop](./day15-worksites-desktop.png)

#### Worksite Directory (Mobile Viewport 375×812)
![Day 15 Worksite Directory Mobile](./day15-worksites-mobile.png)

#### Add Worksite Modal with Geofence Configuration
![Day 15 Add Worksite Modal](./day15-worksite-modal-desktop.png)

> **Worksite Modal Form Features:** Includes client company selector, worksite name/code, physical address, coordinates with validation helper, radius setting (default 100m), and attendance punch policy selector.

---

## 3. Milestone B (Day 16) — Work Shifts Master & Overnight Computation

### Features Verified:
1. **Shifts Directory:** Displays schedule timing (`09:00 - 18:00`, `06:00 - 14:30`, `22:00 - 06:30`), break duration allowances, grace times, and working duration.
2. **Overnight Shift Identification:** Shifts crossing midnight (e.g. Night Shift C: 22:00 to 06:30) automatically display the `🌙 Overnight` badge and compute working duration across the midnight threshold.
3. **Site vs Client-Wide Applicability:** Shows whether a shift applies client-wide (default) or is locked to a specific worksite.
4. **Mobile Adaptability:** Table converts into touch-friendly cards on narrow screens.

### Visual Captures:

#### Work Shifts Master (Desktop 1440×900)
![Day 16 Work Shifts Master Desktop](./day16-shifts-desktop.png)

#### Work Shifts Master (Mobile Viewport 375×812)
![Day 16 Work Shifts Master Mobile](./day16-shifts-mobile.png)

#### Create Work Shift Modal
![Day 16 Create Work Shift Modal](./day16-shift-modal-desktop.png)

---

## 4. Milestone C (Days 15 & 16) — Workforce Deployments Engine

### Features Verified:
1. **Lifelong Employee Master Isolation:** Deployments link to `employees` by reference, preserving the invariant that `employees` master records never store `client_company_id`.
2. **Cross-Client Validation:** Every deployment validates that the worksite and shift belong strictly to the selected corporate client.
3. **Integer Paise Commercials:** Billing rates (e.g., ₹28,500.00 / month) are stored and computed strictly in integer paise (`2850000`) without floating-point drift.
4. **Assignment Modal:** Allows selecting eligible worker, client, site, optional shift, billable trade, and rate.

### Visual Captures:

#### Deployments Engine Directory (Desktop 1440×900)
![Deployments Engine Directory Desktop](./day15-16-deployments-desktop.png)

#### Deployments Engine Directory (Mobile Viewport 375×812)
![Deployments Engine Directory Mobile](./day15-16-deployments-mobile.png)

#### Assign Worker Deployment Modal
![Assign Worker Deployment Modal](./day15-16-deployment-modal-desktop.png)

---

## 5. Milestone D (Day 17 & Day 18) — Overtime Calculation Engine & Dual Approval Queues

### Features Verified:
1. **Calculation Engine Foundation (Day 17):**
   - Automatically computes excess minutes beyond scheduled shift (break deductions incorporated).
   - 30-minute statutory eligibility threshold: work under 30 minutes over shift is credited as 0 OT minutes.
   - 15-minute block rounding: excess hours rounded down to nearest 15-minute chunk (`Math.floor(excess / 15) * 15`).
   - Statutory 2.0x hourly multiplier (Factories Act 1948).
   - Derived hourly rates and pay strictly rounded to integer paise (`Math.round(...)`), zero floating point discrepancies.
   - Idempotent execution on `attendance_record_id` prevents duplicate payroll claims.
2. **Dual-Channel Approval Queues (Day 18):**
   - **Client Supervisor Portal Queue (`OWN_OVERTIME_APPROVE`):** Client supervisors approve OT within their client perimeter with IDOR isolation.
   - **Central Operations Desk (`OVERTIME_MANAGE`):** Ops admins possess platform-wide clearance to calculate, approve, reject, and batch-approve.
   - **Rejection Enforcement:** Mandatory explanation required (minimum 3 characters) recorded in audit logs.
   - **Batch Approvals:** Multi-record batch approval endpoint updates statuses and emits individual audit events.

### Visual Captures:

#### Overtime Management Hub (Desktop 1440×900)
![Overtime Management Hub Desktop](./day17-18-overtime-hub-desktop.png)

#### Overtime Management Hub (Mobile Viewport 375×812)
![Overtime Management Hub Mobile](./day17-18-overtime-hub-mobile.png)

#### Calculate Overtime Modal (Day 17 Engine)
![Calculate Overtime Modal](./day17-calculate-overtime-modal-desktop.png)

#### Approve Overtime Claim Modal (Day 18 Workflow)
![Approve Overtime Claim Modal](./day18-approve-overtime-modal-desktop.png)

#### Reject Overtime Claim Modal (Day 18 Workflow)
![Reject Overtime Claim Modal](./day18-reject-overtime-modal-desktop.png)

#### Batch Approve Overtime Modal (Day 18 Workflow)
![Batch Approve Overtime Modal](./day18-batch-approve-modal-desktop.png)

---

## 6. Client Portal & Ops Overview Verification

### Features Verified:
1. **Client Corporate Portal (`/client`):** Tenant-scoped dashboard demonstrating strict multi-tenant boundary, displaying active SLAs, site counts, and deployed worker metrics for `Tata Precision Ltd`.
2. **Ops Control Panel (`/ops`):** Aggregated metrics across all clients, recent deployments, and immutable audit logging.

### Visual Captures:

#### Client Corporate Portal (Desktop 1440×900)
![Client Corporate Portal Desktop](./client-portal-desktop.png)

#### Client Corporate Portal (Mobile Viewport 375×812)
![Client Corporate Portal Mobile](./client-portal-mobile.png)

#### Ops Overview Dashboard (Desktop 1440×900)
![Ops Overview Dashboard Desktop](./ops-overview-desktop.png)

---

## 7. Milestone E (Days 19–25) — Attendance Engine, Biometrics, Geofencing, Late/Absence Rules & Punch Overtime

### Features Verified:
1. **Attendance Engine Foundation & Punch API (Day 19):**
   - Server-authoritative timestamps prevent device clock tampering.
   - Dual-punch state machine: IN records open attendance; OUT closes shift and computes duration.
   - 60-second duplicate punch cooldown protection prevents accidental double taps.
   - Client worksite punch policy configuration (`GEO_GPS`, `GEO_QR_DYNAMIC`, `GEO_FACE`, `BIOMETRIC_DEVICE`, `ANY`).
2. **Employee Mobile App Attendance & GPS Geofencing (Day 20):**
   - Flutter employee attendance screen (`apps/mobile/lib/features/attendance/attendance_screen.dart`) with worksite indicator and one-tap punch.
   - Server-authoritative Haversine distance calculation validates employee coordinates against worksite center and radius.
   - Rejects punches outside geofence boundary with `422 GEOFENCE_VIOLATION` detailing worker distance vs allowed radius.
3. **Worksites Dynamic QR Attendance & Face-Punch Flow (Day 21):**
   - Ops generates time-bound signed nonces with SHA-256 HMAC and configurable validity (15s–120s).
   - Single-use nonce enforcement: once redeemed by a worker, nonce is marked consumed and duplicate attempts are rejected.
   - Face punch verification validates worker photograph enrollment match with biometric confidence scoring.
4. **Biometric Device Integration Foundation (Day 22):**
   - Central registration for hardware biometric scanners with unique terminal IDs and serial numbers.
   - Secure salted SHA-256 API key hashing: plaintext key shown only once at provisioning time.
   - Per-site device assignment with support for push and pull sync protocols.
5. **Biometric Synchronization & Live Operations Attendance Table (Day 23):**
   - Idempotent batch event ingestion API (`POST /api/attendance/biometrics/sync`) processing hardware punch logs.
   - Automatic deduplication of biometric scan events using `(device_id, event_identifier)`.
   - Real-time Operations attendance monitoring table with live KPI counters (Total Deployed, Present, Absent, Late, On Leave).
6. **Late / Absence Automation & Audited Corrections (Day 24):**
   - Automated evaluation comparing punch-in time against scheduled shift start plus grace period threshold.
   - Scheduled auto-absence marking for deployed personnel who fail to clock in.
   - Mandatory operational audit trail for corrections: Ops personnel must supply verified justification reason (minimum 5 chars).
7. **Punch-Based Overtime Integration & Dual Approval Queue (Day 25):**
   - Seamless handoff from validated punch-out timestamps to the Day 17 overtime calculation engine.
   - 30-minute statutory threshold and 15-minute chunk floor rounding applied to actual worked minutes.
   - Generated claims dispatched directly into Day 18 Client and Ops dual approval queues.

### Visual Captures:

#### Operations Attendance Management Hub (Desktop 1440×900)
![Operations Attendance Management Hub Desktop](./day19-23-attendance-hub-desktop.png)

#### Operations Attendance Management Hub (Mobile Viewport 375×812)
![Operations Attendance Management Hub Mobile](./day19-23-attendance-hub-mobile.png)

#### Worksite Dynamic QR Code Station Modal (Day 21)
![Worksite Dynamic QR Code Station Modal](./day21-qr-code-modal-desktop.png)

#### Register Biometric Scanner Terminal Modal (Day 22)
![Register Biometric Scanner Terminal Modal](./day22-biometric-device-modal-desktop.png)

#### Audited Attendance Correction Modal (Day 24)
![Audited Attendance Correction Modal](./day24-attendance-correction-modal-desktop.png)

---

## 8. Milestone F — Attendance Supervisor System (Priority Milestone Post-Day 32)

### Features Verified:
1. **Operations Supervisor Assignment Control (`/ops/supervisors`):**
   - Assignment table displaying assigned supervisor name, corporate client, worksite scope, shift binding (or All Shifts), active date windows, and operational status (`ACTIVE`, `REVOKED`, `EXPIRED`).
   - Summary stat cards displaying Total Assignments, Active Field Supervisors, Assigned Worksites, and Revoked Assignments.
   - Cross-client and worksite validation strictly preventing invalid assignment combinations.
2. **Supervisor Field Attendance Portal (`/supervisor/attendance`):**
   - Mobile-first responsive interface optimized for 375×812 phone viewports on field sites as well as 1440×900 desktop screens.
   - Header with site details, client name, attendance date, shift parameters, server connectivity indicator (`SERVER CONNECTED`), and live roster coverage ratio.
   - Quick Batch Fill controls (`Day 08:00 - 17:00`, `Night 22:00 - 06:00`, `All Present`).
   - Worker cards showing worker code, trade, attendance status pills (`PRESENT`, `HALF DAY`, `ABSENT`), entry source tagging (`SUPERVISOR`), editable IN/OUT time pickers, and break interval breakdown (deducting break minutes server-side).
   - Mandatory reason text field for any attendance corrections on previously recorded workers.
   - Sticky submit bar with worker count and central server submission trigger.
3. **Strict Central Server Authority Invariant:**
   - Supervisor device submits raw timestamps and break intervals.
   - Central server calculates `totalWorkMinutes`, `totalBreakMinutes`, checks shift grace times for lateness, applies 30m overtime thresholds, and records audit logs.
   - Calculated overtime automatically flows directly into the central overtime approval queue in `PENDING` status.

### Visual Captures:

#### Operations Supervisor Assignments (Desktop 1440×900)
![Operations Supervisor Assignments Desktop](./supervisor-assignments-desktop.png)

#### Operations Supervisor Assignments (Mobile Viewport 375×812)
![Operations Supervisor Assignments Mobile](./supervisor-assignments-mobile.png)

#### Supervisor Site Roster Attendance View (Desktop 1440×900)
![Supervisor Site Roster Attendance View Desktop](./supervisor-attendance-roster-desktop.png)

#### Supervisor Site Roster Attendance View (Mobile Viewport 375×812)
![Supervisor Site Roster Attendance View Mobile](./supervisor-attendance-roster-mobile.png)

---

## 9. Milestone G — Day 33: Statutory PF & ESIC Calculation Engine

### Features Verified:
1. **Operations Statutory PF & ESIC Engine (`/ops/payroll?tab=statutory`):**
   - Authoritative backend calculation engine computing Provident Fund (PF) and Employees' State Insurance (ESIC) strictly in integer paise.
   - **Employees' Provident Funds & Misc. Provisions Act 1952:**
     - Pure integer paise calculation of 12.0% employee contribution on basic wages capped at the ₹15,000 (1,500,000 paise) statutory ceiling.
     - Employer contribution split strictly into Pension Scheme (EPS) at 8.33% capped at ₹1,250 (125,000 paise), EPF balance (3.67%), EDLI insurance (0.50%), and EPF Admin charges (0.50%).
   - **Employees' State Insurance Act 1948:**
     - Statutory wage threshold of ₹21,000 (2,100,000 paise) evaluated strictly excluding overtime to determine coverage eligibility.
     - Total gross earnings including approved overtime used as the contribution base for eligible employees.
     - Statutory Rule 57 next-rupee rounding (`ROUND_UP_RUPEE`: `Math.ceil(rawPaise / 100) * 100`).
     - Daily wage exemption test ($\le$ ₹176/day) waiving employee contribution (`0%`) while retaining 3.25% employer share.
   - Multi-card summary overview displaying PF Employee & Employer totals, ESIC totals, and Net Disbursal.
   - Interactive recalculation button with audit logging and database compound unique index `(payroll_period_id, employee_id)` preventing duplicate rows.
2. **Operations Statutory Configuration Management (`/ops/payroll?tab=config`):**
   - Editable statutory controls for PF wage ceiling, PF restrict to ceiling, EPS rate, EDLI rate, EPF admin rate.
   - Editable ESIC controls for wage ceiling, daily wage exemption limit, and ESI Rule 57 rounding mode.
   - Legal reference notes and statutory compliance indicators.

### Visual Captures:

#### Statutory PF & ESIC Engine Breakdown View (Desktop 1440×900)
![Statutory PF & ESIC Engine Breakdown View Desktop](./day33-statutory-breakdown-desktop.png)

#### Statutory PF & ESIC Engine Breakdown View (Mobile Viewport 375×812)
![Statutory PF & ESIC Engine Breakdown View Mobile](./day33-statutory-breakdown-mobile.png)

#### Operations Statutory Configuration Policy Settings (Desktop 1440×900)
![Operations Statutory Configuration Policy Settings Desktop](./day33-statutory-config-desktop.png)

---

## 10. Milestone H — Days 34–38: PT, LWF, Bonus, Advances, Lifecycle & Multi-layer Reconciliation

### Features Verified:
1. **Day 34 Statutory Expansions:**
   - **Professional Tax (PT):** State-specific slabs for Gujarat (₹200 for gross > ₹12k), Maharashtra (with statutory February ₹300 adjustment reconciling to ₹2,500 annual cap, and female ₹25,000 exemption), and Karnataka.
   - **Labour Welfare Fund (LWF):** Semi-annual statutory deductions (June & December cycles) with exact employee/employer contributions.
   - **Statutory Bonus (Payment of Bonus Act, 1965):** 8.33% statutory accrual with ₹7,000 / minimum wage ceiling and 30 working days threshold.
2. **Day 35 Advances, Deductions & Salary Ledger:**
   - `employee_advances` and `advance_recovery_schedules` with exact integer division remainder partitioning (zero-leakage).
   - Non-statutory deductions (PPE, uniform, canteen/mess, disciplinary).
   - Net pay computation protected against negative salary.
   - Per-component `salary_ledger_entries` recording EARNING, STATUTORY_DEDUCTION, OTHER_DEDUCTION, EMPLOYER_CONTRIBUTION, and NET_PAY.
3. **Day 36 Payroll Run Lifecycle & Locking:**
   - Full lifecycle: `DRAFT` $\to$ `PENDING_APPROVAL` $\to$ `FINALIZED` $\to$ `LOCKED`.
   - Pre-run validation report flagging negative net pay, missing bank/IFSC, and missing PAN.
   - Controlled rerun strictly prohibited once finalized or locked.
4. **Day 37 Payslips & Bank Transfer Export:**
   - Authoritative payslip data model with amount in words ("Rupees ... Only") and masked PII.
   - Print-ready individual and batch HTML payslips with dual earnings/deductions columns.
   - Bank salary-transfer export adapter (NEFT / RTGS standard layout) with batch checksum reconciliation.
5. **Day 38 Accuracy Verification & Multi-Layer Reconciliation:**
   - Hand-calculated tests for mid-month joining, mid-month exit, ESIC ceiling boundary (₹21,000 vs ₹21,001), and ESIC daily wage exemption ($\le$ ₹176).
   - Zero-difference financial reconciliation across Payslips, Salary Ledger, and Bank Transfer Batches.

---

## 11. Milestone I — Days 39 & 40: Payroll Register, Maker-Checker & Statutory Compliance Tracker

### Features Verified:
1. **Day 39 Authoritative Payroll Register & Maker-Checker Separation (`/ops/payroll?tab=register`):**
   - Full register view with employee-level earnings, employee deductions, net pay, employer liabilities, and CTC.
   - Client Portal tenant isolation: Client users see only workers deployed to their company with bank account numbers and PAN strictly masked.
   - Client billing summary reconciling direct employment costs, statutory liabilities, 8.5% agency management margin, and GST estimation.
   - Strict Maker-Checker enforcement: The initiator who submitted the draft cannot approve or finalize the run (`initiatedByUserId !== approvedByUserId`). Checker can approve or reject with a mandatory audit reason.
2. **Day 40 Statutory Compliance Backend & Ops Tracker (`/ops/compliance`):**
   - **Labour Licences Registry:** CLRA Contractor, Factory Act, Shop & Establishment licences with dynamic status (`ACTIVE`, `EXPIRING_SOON`, `EXPIRED`) based on validity and renewal dates, worker capacity tracking.
   - **EPFO Electronic Challan cum Return (ECR):** Official `#~#` delimited text file generator derived from finalized payroll runs.
   - **ESIC Monthly Return:** CSV filing return with IP numbers, days worked, and contribution wages.
   - **Payment of Bonus Act (Form C):** Official annual bonus register with 30-day working threshold.
   - **Compliance Tasks Workflow:** Automatic generation of recurring statutory tasks with due-date countdowns and strict integrity preventing `SUBMITTED` or `COMPLIED` status without verified challan reference.

### Visual Captures:

#### Authoritative Payroll Register View (Desktop 1440×900)
![Day 39 Payroll Register Desktop](./day39-payroll-register-desktop.png)

#### Authoritative Payroll Register View (Mobile Viewport 375×812)
![Day 39 Payroll Register Mobile](./day39-payroll-register-mobile.png)

#### Ops Statutory Compliance Tracker & Labour Licences (Desktop 1440×900)
![Day 40 Compliance Tracker Desktop](./day40-compliance-tracker-desktop.png)

#### Ops Statutory Compliance Tracker & Labour Licences (Mobile Viewport 375×812)
![Day 40 Compliance Tracker Mobile](./day40-compliance-tracker-mobile.png)

---

## 12. Network, Console & Automated Test Results

- **Network Requests:** All assets (`/styles/theme.css`, Google Fonts, API endpoints) return `HTTP 200 OK`.
- **404 / 500 Failures:** 0 failed requests across all tested pages, payroll tabs, register, and compliance tracker routes.
- **Console Errors:** 0 unhandled script exceptions in browser execution.
- **Responsive Adaptability:** Tested down to 375px mobile viewport with zero horizontal overflow across payroll register and compliance tracker.
- **Automated Vitest Tests:** 591 / 591 tests passing across all 42 test files (100% pass rate).
- **Automated Flutter Tests:** 35 / 35 tests passing across all mobile widget/unit tests (`flutter analyze` report: 0 issues, 0 warnings).
- **TypeScript Typecheck:** 0 errors across all monorepo workspaces (`packages/shared`, `packages/database`, `apps/api`, `apps/web`).


