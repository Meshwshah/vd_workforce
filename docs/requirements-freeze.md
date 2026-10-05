# VD Workforce - Requirement Freeze Document

> **Document ID**: `REQ-FREEZE-DAY1-V1.0`  
> **Source of Truth**: `VD Workforce Project Overview Report` & `VD Workforce Project Timeline`  
> **Infrastructure Model**: Cloudflare-First / Cloudflare-Only (Workers, Pages/Static Assets, D1, R2, Drizzle ORM)  
> **Status**: Frozen for Day 1

---

## 1. System Products & Architecture

The VD Workforce system consists of **4 distinct user-facing products** sharing a single unified backend API and a shared database:

```
+-----------------------------------------------------------------------------------+
|                           Unified Web Platform (Cloudflare)                       |
|   +-----------------------+ +-------------------------+ +---------------------+   |
|   |   VD Ops Web Panel    | |    Client Web Portal    | |   Institute Portal  |   |
|   |     (OPS Role)        | |      (CLIENT Role)      | |  (INSTITUTE Role)   |   |
|   +-----------------------+ +-------------------------+ +---------------------+   |
+-----------------------------------------------------------------------------------+
                                          |
                                    HTTPS / JSON
                                          v
+-----------------------------------------------------------------------------------+
|               Cloudflare Workers API Layer (@vd/api)                              |
|   - Server-side RBAC & Tenant/Client Data Isolation                               |
|   - Validation Layer & Error Handling                                             |
+-----------------------------------------------------------------------------------+
             |                                             |
             v                                             v
+-----------------------------+               +-------------------------------------+
| Cloudflare D1 Relational DB |               | Cloudflare R2 Object Storage Vault  |
| - Roles, Users, Clients     |               | - Encrypted KYC & Contract Files    |
| - Candidates, Employees     |               | - Private Pre-signed/Scoped Access   |
+-----------------------------+               +-------------------------------------+
             ^
             | HTTPS / JSON
+-----------------------------------------------------------------------------------+
|                 Employee Mobile Application (Flutter - Android First)             |
|   - Phone + OTP Authentication                                                    |
|   - Attendance Punching, Payslips, PF/ESIC Statements, Announcements             |
+-----------------------------------------------------------------------------------+
```

### Products:

1. **VD Ops Web Panel** (`OPS` Role):
   - Internal "control room" website for VD Workforce operations, recruiters, payroll managers, compliance officers, and system administrators.
   - Full administration of clients, deployments, attendance rules, payroll runs, statutory compliance registers, and invoicing.
2. **Client Web Portal** (`CLIENT` Role):
   - External client portal sharing the same web application codebase.
   - Strictly data-isolated view: clients view and interact with **only** their contracted sites and deployed workers.
   - Features: real-time site attendance, overtime (OT) approval prior to payroll processing, vacancy requests, invoice downloads, and statutory compliance receipts.
3. **Employee Mobile App** (Flutter, Android First):
   - Standalone mobile app for placed field workers.
   - Authentication via Mobile Number + OTP (no passwords).
   - Features: single-tap attendance punching (GPS geofencing, QR, Face, Biometric sync), leave requests, payslip PDFs, personal PF/ESIC statement downloads, broadcast announcements, training certificates.
4. **Institute Portal** (`INSTITUTE` Role, Scheduled Phase 3 / Day 53+):
   - Same web application codebase, third portal login role.
   - Used by partner colleges and Industrial Training Institutes (ITIs) for campus recruitment drives, student talent registration, interview scheduling, selections, and joining tracking.

---

## 2. Core User Roles & Permission Matrix

| Role Code   | Product / Interface | Target Users                                                          | Data Access & Isolation Scope                                                                                          |
| :---------- | :------------------ | :-------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------- |
| `OPS`       | VD Ops Web Panel    | VD Workforce Internal Staff (Admins, Recruiters, Payroll, Compliance) | Global access across all client companies, candidates, employees, and financial ledgers.                               |
| `CLIENT`    | Client Web Portal   | Client Organization Representatives                                   | Strictly scoped to the authenticated user's `client_company_id`. Zero access to other clients or non-deployed workers. |
| `INSTITUTE` | Institute Portal    | Partner Colleges / ITI Coordinators                                   | Strictly scoped to the authenticated user's `institute_id` and registered students.                                    |
| `EMPLOYEE`  | Employee Mobile App | Placed Field Workers                                                  | Strictly scoped to the authenticated worker's `employee_id`. Zero access to peer workers.                              |

_Note_: Internal Ops permissions are extensible to accommodate fine-grained sub-roles (Recruiter, Payroll Specialist, Compliance Auditor) in subsequent phases.

---

## 3. Major Functional Modules

### Ops Web Panel

1. **Dashboard / Analytics**: Live metrics (active workers, deployment %, attrition %, cost per employee, today's attendance %, trade-wise hiring).
2. **Recruitment**: Candidate talent bank, trade/skill classification, resume storage, duplicate detection, PII masking.
3. **Onboarding**: 8-point verification checklist (Aadhaar, PAN, Bank, Photo, UAN, ESIC, Education, Police Verification), "Generate Joining Kit" gating (100% completion required).
4. **Employee Master**: Authoritative single source of truth for all workers across multiple client tenures.
5. **Deployment**: Worker assignment to client sites, shift configuration, contract billing rates.
6. **Attendance Admin**: Site punch method policy (Biometric, Face, GPS, QR), live table (present/absent/late), manual correction with mandatory reason, OT calculation.
7. **Payroll Engine**: Effective-dated statutory slabs (PF, ESIC, PT, LWF, Bonus), payable days calculation, pre-run validation, draft preview, immutable final lock, bank disbursement file generation, payslip PDF generation.
8. **Compliance**: PF, ESIC, Bonus, CLRA, Labour Licence tracking; auto-generated statutory registers (Forms A, B, C); document vault.
9. **Client Management**: Client master, commercial contract terms, billing rates, client portal account provisioning.
10. **Billing / Invoicing**: Auto-generation of client tax invoices from attendance and payroll, GST calculation, PDF invoices.
11. **Announcements**: Broadcast messaging to worker mobile devices.

### Client Web Portal

1. **Dashboard**: Daily snapshot (present, absent, late, OT for deployed workers only).
2. **Attendance View**: Real-time attendance list for client facilities.
3. **OT Approval**: Approve/reject overtime requests prior to payroll execution.
4. **Vacancies**: Request additional workforce by trade.
5. **Invoices**: View and download monthly tax invoices.
6. **Reports**: Download site deployment and attendance reports.
7. **Compliance View**: View proof of PF/ESIC challan payments for deployed workers.

### Employee Mobile App

1. **OTP Login**: Mobile number + secure OTP verification.
2. **Punch Attendance**: One-tap punch enforcing site method (GPS, QR, Face, Biometric sync).
3. **Leave Management**: Apply for leaves, view approval status.
4. **Salary / Payslips**: View salary breakdown, download payslip PDFs.
5. **PF / ESIC Statements**: Download personal contribution statements.
6. **Announcements**: View broadcast company communications.
7. **Training & Certificates**: Access assigned training, download completion certificates.

### Institute Portal

1. **Dashboard**: Placement drive metrics and progress.
2. **Campus Calendar**: Drive dates and interview schedules.
3. **Student Registration**: Batch student talent registration.
4. **Interview Scheduling**: Slot allocation and status.
5. **Selected Candidates**: List of selected students.
6. **Joining Status**: Real-time onboarding and joining tracking.

---

## 4. Authoritative Core Data Flow

```
Candidate (Recruitment)
    │
    ▼
Onboarding Checklist (8 verification items)
    │ [100% Complete + Joining Kit Generated]
    ▼
Employee Master Record (Zero manual re-entry)
    │
    ▼
Deployment (Assigned to Client Site, Shift & Billing Rate)
    │
    ▼
Attendance Punches (Single Source of Truth across App, Biometric & Web)
    │
    ▼
OT Approval (Client Portal) & Leave Verification (Ops)
    │
    ▼
Payroll Engine (Calculates Payable Days, Gross, PF, ESIC, PT, LWF, Bonus, Net Pay)
    │
    ├──▶ Compliance (Statutory Registers & Monthly Returns)
    │
    └──▶ Billing / Invoicing (Tax Invoices generated for Client Companies)
```

**Attendance Integrity Principle**: Attendance is the single source of truth. Punches recorded via any channel (Mobile GPS, QR, Face, or Biometric device) flow into the central attendance record. Payroll, client OT approval, and client invoicing consume this identical record without duplicate manual entry.

---

## 5. Items Requiring Confirmation ("REQUIRES CONFIRMATION")

1. **Module 2 Formal Identity**: `REQUIRES CONFIRMATION` — In the Project Overview PDF Section 2, the module numbering skips from Module 1 (Recruitment) directly to Module 3 (Onboarding). Client Management and Deployment are listed as `CORE`. Confirmation is needed whether Module 2 is Client Management, Deployment, or Employee Master.
2. **Institute Portal Phasing Clarification**: `REQUIRES CONFIRMATION` — The Overview Report Section 1 lists Institute Portal as `"(later) ... Phase 3"`, while the Project Timeline schedules build tasks on Days 53–56.
3. **Biometric Device Hardware & Integration Protocol**: `REQUIRES CONFIRMATION` — Exact hardware vendor (e.g., eSSL, Matrix, Realtime) and sync mechanism (push webhook vs cloud poll API).
4. **Corporate Bank Disbursement Layout**: `REQUIRES CONFIRMATION` — Destination bank format (HDFC / SBI / ICICI bulk payout format).
5. **State-wise PT & LWF Jurisdiction List**: `REQUIRES CONFIRMATION` — Specific Indian states where VD Workforce currently operates sites.
6. **Face Recognition Verification Engine**: `REQUIRES CONFIRMATION` — Mobile on-device ML Kit vs server-side vector comparison.
7. **Production SMS/OTP Gateway Provider**: `REQUIRES CONFIRMATION` — Fast2SMS, MSG91, or Twilio credentials for mobile OTP delivery.
