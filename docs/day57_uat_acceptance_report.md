# VD Workforce ERP — Day 57 UAT Acceptance Report
## User Acceptance Testing (UAT), Defect Classification, Bug Fixes & Refinements

**Date:** 27 October 2026  
**Milestone:** Day 57 of 60 (Phase 8: Integration, UAT & Release Hardening)  
**Repository:** `C:\vd_workforce2.1`  
**Branch:** `main`  
**Execution Boundary:** **Day 57 completed and verified.**

---

### Executive Summary

Day 57 executed comprehensive User Acceptance Testing (UAT) across all implemented portals and user workflows:
1. **VD Operations Panel (`/ops/*`):** Recruitment, Onboarding, Employee Master, Worksite & Shift Management, Deployments, Attendance Roster, Supervisor Hub, Payroll Engine, Statutory Compliance, and Partner Institute Master.
2. **Corporate Client Portal (`/client/*`):** Corporate Dashboard, Deployed Workers, Live Attendance Register, Overtime Approvals, Staffing Vacancy Requests, and Statutory Compliance Reports.
3. **Partner Institute Portal (`/institute/*`):** Partner Dashboard, Campus Placement Drive Calendar, Bulk Student Roster Upload, and Candidate Selections.
4. **Field Employee Self-Service:** Mobile OTP and PIN authentication, Geofenced Attendance Punching, Offline Sync, Leave Applications, and Payslip Download.

All confirmed defects were triaged, categorized, and remediated with dedicated regression tests in `tests/day57_uat_and_bug_fixes.test.ts`.

---

### 1. Defect Classification & Remediation Summary

| Defect ID | Severity | Module / Workflow | Root Cause | Remediation / Fix | Regression Test |
| :--- | :---: | :--- | :--- | :--- | :--- |
| **DEFECT-57-01** | **P1** | Client Portal: Deployed Workers API | `apps/api/src/index.ts` was missing the route `/api/v1/client/workers`, returning 404 on worker list requests. | Mapped `/api/v1/client/workers` to `handleListDeployments` with verified client tenant scoping (`OWN_WORKERS_READ`). | `tests/day57_uat_and_bug_fixes.test.ts` (Test 1 & 2) |
| **DEFECT-57-02** | **P2** | Client Portal: Compliance Breakdown API | Route `/api/v1/client/compliance` was missing from `apps/api/src/index.ts`. | Mapped `/api/v1/client/compliance` to `handleListStatutoryBreakdown` enforcing client tenant isolation. | `tests/day57_uat_and_bug_fixes.test.ts` (Test 3) |
| **DEFECT-57-03** | **P2** | Multi-Role Web Navigation | Implemented modules across OPS, Client, and Institute had outdated `isComingSoon: true` flags in `navigation.ts`. | Updated `isComingSoon: false` across all completed modules in `OPS_NAVIGATION`, `CLIENT_NAVIGATION`, and `INSTITUTE_NAVIGATION`. | `tests/day57_uat_and_bug_fixes.test.ts` (Tests 6, 7 & 8) |
| **DEFECT-57-04** | **P2** | Client Portal Shell Markup | Stale `is-soon` CSS classes and `Phase 4` badges lingered on Deployed Workers and Sites navigation links. | Cleaned template in `apps/web/src/components/client-portal.ts` so live links render as active and clickable. | Component render verification |
| **DEFECT-57-06** | **P1** | Attendance Punch Engine: Late Arrival | Late arrival logic in `attendance.service.ts` evaluated wall-clock server time `now` instead of authoritative `punchTimestamp`. | Evaluated `punchTimestamp` in UTC using `setUTCHours` to guarantee consistent late arrival and grace period calculation. | `tests/day57_uat_and_bug_fixes.test.ts` (Tests 4 & 5) |

---

### 2. Defect Detail: Reproduction, Root Cause & Fix

#### DEFECT-57-01 (Severity: P1 — Core Business Workflow Blocked)
- **Title:** Missing API Route `/api/v1/client/workers` for Client Portal Deployed Workforce View
- **Reproduction:** Client admin logs in and attempts to fetch `/api/v1/client/workers`.
- **Expected:** Returns deployed workers for the authenticated client company.
- **Actual:** Returned `HTTP 404 Not Found`.
- **Fix:** In `apps/api/src/index.ts`, added route match `path === "/api/v1/client/workers" || path === "/api/client/workers"` dispatching to `handleListDeployments`.
- **Verification:** Verified that Client A can retrieve their workers, and verified tenant isolation (Client B receives 0 workers from Client A).

#### DEFECT-57-02 (Severity: P2 — Functional Inconsistency)
- **Title:** Missing API Route `/api/v1/client/compliance` for Client Portal Compliance View
- **Reproduction:** Client admin requests `/api/v1/client/compliance?periodMonth=10&periodYear=2026`.
- **Expected:** Returns statutory calculation breakdown for the authenticated client.
- **Actual:** Returned `HTTP 404 Not Found`.
- **Fix:** In `apps/api/src/index.ts`, added route match `path === "/api/v1/client/compliance" || path === "/api/client/compliance"` dispatching to `handleListStatutoryBreakdown`.
- **Verification:** Verified HTTP 200 response with typed statutory compliance breakdown data.

#### DEFECT-57-06 (Severity: P1 — Core Business Calculation Defect)
- **Title:** Late Arrival Marking Compares Against Wall-Clock Server `now` Instead of Authoritative `punchTimestamp`
- **Reproduction:** Worker punches offline or with valid client timestamp at 09:05 for a 09:00 shift (grace 15 min). Because the server processed it later, `now.getTime()` was evaluated against `shiftStartTime`, incorrectly marking the worker late.
- **Expected:** Punch at 09:05 within grace period (09:00–09:15) must be marked `isLate: false, lateMinutes: 0`.
- **Actual:** Evaluated as late based on server wall-clock time.
- **Fix:** Rewrote `AttendanceService.submitPunch` shift comparison to derive `punchDate = new Date(punchTimestamp)` and align `shiftStartTime.setUTCHours(shHour, shMin, 0, 0)`.
- **Verification:** Verified punch at 09:05 produces `isLate = false, lateMinutes = 0`, and punch at 09:25 produces `isLate = true, lateMinutes = 25`.

---

### 3. Verification & Acceptance Gate Status

- **Unresolved P0 Deficiencies:** **0**
- **Unresolved P1 Deficiencies:** **0** (All P1 defects resolved and tested)
- **New Automated Tests Added:** **8 tests** in `tests/day57_uat_and_bug_fixes.test.ts` (100% passing)
- **Workspace Typecheck:** **0 errors** across all 4 packages
- **Web Build:** Succeeded (`tsc` exit code 0)
- **Day 57 Acceptance Gate:** **PASSED (100%)**
