# VD Workforce - Entity-Relationship (ER) Architecture Review (Day 2)

> **Document ID**: `ER-REVIEW-DAY2-V1.0`  
> **Status**: Comprehensive Day 2 Relational Model Review  
> **Database Engine**: Cloudflare D1 (SQLite) via Drizzle ORM

---

## 1. Core Visual ER Diagram (Mermaid)

```mermaid
erDiagram
    CLIENT-COMPANIES ||--o{ SITES : "operates"
    CLIENT-COMPANIES ||--o{ SHIFTS : "defines"
    CLIENT-COMPANIES ||--o{ DEPLOYMENTS : "contracts"
    CLIENT-COMPANIES ||--o{ INVOICES : "billed to"
    CLIENT-COMPANIES ||--o{ USERS : "portal users"
    CLIENT-COMPANIES ||--o{ COMPLIANCE-RECORDS : "statutory dues"

    SITES ||--o{ DEPLOYMENTS : "assigned facility"
    SITES ||--o{ SHIFTS : "site specific shifts"
    SITES ||--o{ ATTENDANCE-RECORDS : "punch location"

    SHIFTS ||--o{ DEPLOYMENTS : "scheduled shift"

    EMPLOYEES ||--o{ DEPLOYMENTS : "work placement"
    EMPLOYEES ||--o{ ATTENDANCE-RECORDS : "daily presence"
    EMPLOYEES ||--o{ ATTENDANCE-PUNCHES : "telemetry events"
    EMPLOYEES ||--o{ OVERTIME-REQUESTS : "extra duty"
    EMPLOYEES ||--o{ LEAVE-REQUESTS : "time off"
    EMPLOYEES ||--o{ SALARY-STRUCTURES : "pay components"
    EMPLOYEES ||--o{ PAYSLIPS : "monthly compensation"
    EMPLOYEES ||--o{ EMPLOYEE-TRAININGS : "certifications"
    EMPLOYEES ||--o| USERS : "mobile app account"

    CANDIDATES ||--o| EMPLOYEES : "promoted to"
    CANDIDATES ||--o{ CAMPUS-REGISTRATIONS : "drive candidate"

    DEPLOYMENTS ||--o{ ATTENDANCE-RECORDS : "active contract"
    DEPLOYMENTS ||--o{ OVERTIME-REQUESTS : "billable OT"
    DEPLOYMENTS ||--o{ INVOICE-ITEMS : "billed mandays"

    ATTENDANCE-RECORDS ||--o{ ATTENDANCE-PUNCHES : "raw punches"
    ATTENDANCE-RECORDS ||--o{ OVERTIME-REQUESTS : "source hours"

    PAYROLL-PERIODS ||--o{ PAYROLL-RUNS : "execution batch"
    PAYROLL-PERIODS ||--o{ INVOICES : "billing cycle"

    PAYROLL-RUNS ||--o{ PAYSLIPS : "individual slips"

    INVOICES ||--o{ INVOICE-ITEMS : "line items"

    INSTITUTES ||--o{ CAMPUS-DRIVES : "hosts"
    CAMPUS-DRIVES ||--o{ CAMPUS-REGISTRATIONS : "attending students"

    TRAININGS ||--o{ EMPLOYEE-TRAININGS : "enrolled workers"

    ROLES ||--o{ USERS : "assigned permission"
    USERS ||--o{ AUDIT-LOGS : "actor activity"
    DOCUMENTS ||--o| PAYSLIPS : "PDF file"
    DOCUMENTS ||--o| INVOICES : "PDF file"
```

---

## 2. Textual Architectural Review

### A. The Core Quad: Client $\rightarrow$ Site $\rightarrow$ Deployment $\rightarrow$ Employee

1. **`client_companies`**: The corporate enterprise contracting workforce from VD Workforce.
2. **`sites`**: The physical facility (warehouse, factory, office) operated by the client company. Every site strictly references `client_company_id`.
3. **`employees`**: The lifelong Employee Master record maintained by VD Workforce. It preserves identity, permanent EPFO UAN, ESIC IP numbers, banking details, and trade skills. It does **NOT** contain `client_company_id`.
4. **`deployments`**: The authoritative associative entity linking an Employee to a Client Company, Site, and Shift with an agreed billing rate and timeframe (`[start_date, end_date]`).

### B. Connections from Deployment & Employee to Downstream Modules

1. **Attendance Engine**:
   - `attendance_records` references `employee_id`, `deployment_id`, and `site_id`.
   - Punches captured on the mobile app or biometric device link to the daily master attendance record via `attendance_punches`.
   - Attendance is a single shared source of truth across the Ops Panel, Client Portal, and Mobile App.

2. **Overtime (OT) Engine**:
   - `overtime_requests` references `employee_id`, `deployment_id`, and `attendance_record_id`.
   - Client Portal managers approve or reject OT against the active deployment prior to payroll finalization.

3. **Leave Engine**:
   - `leave_requests` references `employee_id`.
   - Approved leave days feed into payable day calculations during monthly payroll execution.

4. **Payroll Engine**:
   - `salary_structures` defines wage components per `employee_id`.
   - `payroll_runs` executes for a `payroll_period_id`.
   - `payslips` links `payroll_run_id` to `employee_id`, capturing payable days from attendance, approved OT, statutory deductions (PF, ESIC, PT, LWF), and net pay.
   - Generated payslip PDFs are stored in R2 and referenced via `document_id`.

5. **Billing / Invoicing Engine**:
   - `invoices` represents the monthly bill issued to `client_company_id` for a `billing_period_id`.
   - `invoice_items` itemizes billable mandays and hours linked directly to `deployment_id`.
   - Invoices are locked upon issuance.

6. **Institute Portal (Phase 3 / W8 Planning)**:
   - `institutes` hosts `campus_drives`.
   - `campus_registrations` links students from campus drives to the `candidates` recruitment pool, from which successful hires convert into `employees`.

7. **Auditability**:
   - `audit_logs` captures mutations across all operational entities (`EMPLOYEE`, `DEPLOYMENT`, `ATTENDANCE`, `PAYROLL`, `INVOICE`).
   - Tenant actions are scoped via `client_company_id`. Plaintext sensitive data is strictly prohibited.
