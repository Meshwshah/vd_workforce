# VD Workforce - Database Design (Day 2 Foundation & Planning)

> **Document ID**: `DB-DESIGN-DAY2-V1.0`  
> **Database Engine**: Cloudflare D1 (SQLite-compatible edge database)  
> **ORM Layer**: Drizzle ORM  
> **Scope**: Comprehensive Day 2 Entities (`sites`, `shifts`, `deployments`, `attendance_records`, `attendance_punches`, `overtime_requests`, `leave_requests`, `salary_structures`, `payroll_periods`, `payroll_runs`, `payslips`, `compliance_records`, `invoices`, `invoice_items`, `announcements`, `trainings`, `employee_trainings`, `institutes`, `campus_drives`, `campus_registrations`, `audit_logs`)

---

## 1. Entity List & Catalog

The Day 2 database design expands the foundational Day 1 schema (6 tables) to a complete **27-table relational architecture** covering all planned system capabilities without destructive future migrations:

| Domain                 | Table Name             | Purpose                                                   | Primary Key | Foreign Keys                                                                  | Key Indexes                                               |
| :--------------------- | :--------------------- | :-------------------------------------------------------- | :---------- | :---------------------------------------------------------------------------- | :-------------------------------------------------------- |
| **Foundation (Day 1)** | `roles`                | System roles (`OPS`, `CLIENT`, `INSTITUTE`, `EMPLOYEE`)   | `id` (UUID) | None                                                                          | `name` (unique)                                           |
|                        | `users`                | Account identity, login credentials & bindings            | `id` (UUID) | `role_id`, `client_company_id`, `employee_id`                                 | `email`, `phone`, `role_id`, `client_company_id`          |
|                        | `client_companies`     | Corporate client master & legal entities                  | `id` (UUID) | None                                                                          | `status`, `pan`                                           |
|                        | `candidates`           | Talent acquisition & recruitment bank                     | `id` (UUID) | None                                                                          | `status`, `trade`, `phone`                                |
|                        | `employees`            | Central lifelong Employee Master (No `client_company_id`) | `id` (UUID) | `candidate_id`                                                                | `employee_code` (unique), `status`, `trade`               |
|                        | `documents`            | Private R2 object metadata vault                          | `id` (UUID) | `created_by_user_id`                                                          | `r2_object_key` (unique), `(owner_type, owner_id)`        |
| **Site & Shift**       | `sites`                | Client physical facilities & punch geofences              | `id` (UUID) | `client_company_id`                                                           | `client_company_id`, `status`                             |
|                        | `shifts`               | Working shift schedules (Morning, Night, General)         | `id` (UUID) | `client_company_id`, `site_id` (opt)                                          | `client_company_id`, `site_id`, `status`                  |
| **Deployment**         | `deployments`          | Temporal placement of worker at client/site/shift         | `id` (UUID) | `employee_id`, `client_company_id`, `site_id`, `shift_id`                     | `employee_id`, `client_company_id`, `site_id`, `status`   |
| **Attendance**         | `attendance_records`   | Daily master attendance source of truth                   | `id` (UUID) | `employee_id`, `deployment_id`, `site_id`, `corrected_by_user_id`             | `(employee_id, attendance_date)` (unique), `status`       |
|                        | `attendance_punches`   | Raw punch telemetry events (GPS, QR, Face, Bio)           | `id` (UUID) | `attendance_record_id`, `employee_id`, `site_id`                              | `(employee_id, punch_time)`, `attendance_record_id`       |
| **OT & Leave**         | `overtime_requests`    | Overtime approval queue before payroll                    | `id` (UUID) | `employee_id`, `deployment_id`, `attendance_record_id`, `approved_by_user_id` | `employee_id`, `deployment_id`, `status`, `date`          |
|                        | `leave_requests`       | Worker leave applications and approval                    | `id` (UUID) | `employee_id`, `approved_by_user_id`                                          | `employee_id`, `status`, `(start_date, end_date)`         |
| **Payroll**            | `salary_structures`    | Worker salary component slabs (paise)                     | `id` (UUID) | `employee_id`                                                                 | `(employee_id, status)`                                   |
|                        | `payroll_periods`      | Monthly pay cycles (e.g. October 2026)                    | `id` (UUID) | None                                                                          | `(period_month, period_year)` (unique), `status`          |
|                        | `payroll_runs`         | Payroll calculation runs (Draft / Finalized lock)         | `id` (UUID) | `payroll_period_id`, `finalized_by_user_id`                                   | `payroll_period_id`, `status`                             |
|                        | `payslips`             | Worker monthly earnings, deductions & net pay             | `id` (UUID) | `payroll_run_id`, `employee_id`, `document_id`                                | `(payroll_run_id, employee_id)` (unique), `employee_id`   |
| **Compliance**         | `compliance_records`   | PF/ESIC challans, CLRA licenses & registers               | `id` (UUID) | `client_company_id`, `site_id`, `document_id`                                 | `(compliance_type, status)`, `client_company_id`          |
| **Billing**            | `invoices`             | Client tax invoices generated from attendance/rates       | `id` (UUID) | `client_company_id`, `billing_period_id`, `document_id`                       | `invoice_number` (unique), `client_company_id`, `status`  |
|                        | `invoice_items`        | Itemized invoice lines linked to deployments              | `id` (UUID) | `invoice_id`, `deployment_id`                                                 | `invoice_id`, `deployment_id`                             |
| **Communications**     | `announcements`        | Broadcast messages sent to worker mobile app              | `id` (UUID) | `client_company_id` (opt), `created_by_user_id`                               | `status`, `audience_scope`, `client_company_id`           |
| **Training**           | `trainings`            | Safety & trade training course catalog                    | `id` (UUID) | None                                                                          | `status`, `trade`                                         |
|                        | `employee_trainings`   | Training assignment, completion & certificates            | `id` (UUID) | `training_id`, `employee_id`, `certificate_document_id`                       | `(training_id, employee_id)` (unique), `employee_id`      |
| **Institute**          | `institutes`           | Partner colleges & ITIs for campus drives                 | `id` (UUID) | None                                                                          | `institute_code` (unique), `status`                       |
|                        | `campus_drives`        | Scheduled recruitment placement drive events              | `id` (UUID) | `institute_id`                                                                | `institute_id`, `drive_date`                              |
|                        | `campus_registrations` | Student registration, interview & selection tracking      | `id` (UUID) | `campus_drive_id`, `candidate_id`                                             | `(campus_drive_id, candidate_id)` (unique), `drive_id`    |
| **Audit**              | `audit_logs`           | Immutable audit trail of state changes & actions          | `id` (UUID) | `actor_user_id`, `client_company_id`                                          | `(entity_type, entity_id)`, `(actor_user_id, created_at)` |

---

## 2. Purpose of Each Entity & Detailed Field Design

### A. Deployment Model (`deployments`)

- **Purpose**: Establishes the temporal placement of an employee to a client company, site, and shift with an agreed commercial billing rate.
- **Architectural Rationale**: Confirms Day 1 decision: `employees` maintains permanent worker identity; `deployments` manages client assignment over time. Enables a worker to be deployed to Client A (Jan–Jun) and later Client B (Jul onward) without modifying or duplicating Employee Master.
- **Key Fields**:
  - `id` (`text`, PK, UUID)
  - `employee_id` (`text`, FK -> `employees.id`, `ON DELETE RESTRICT`)
  - `client_company_id` (`text`, FK -> `client_companies.id`, `ON DELETE RESTRICT`)
  - `site_id` (`text`, FK -> `sites.id`, `ON DELETE RESTRICT`)
  - `shift_id` (`text`, FK -> `shifts.id`, NULL, `ON DELETE RESTRICT`)
  - `start_date` (`text`, NOT NULL, `YYYY-MM-DD`)
  - `end_date` (`text`, NULL, `YYYY-MM-DD` - NULL indicates ongoing placement)
  - `billing_rate_paise` (`integer`, NOT NULL - monetary figures stored in integer paise)
  - `billing_cycle` (`text`, DEFAULT `'MONTHLY'`, `'MONTHLY' | 'DAILY' | 'HOURLY'`)
  - `trade` (`text`, NOT NULL - trade classification for this deployment)
  - `status` (`text`, DEFAULT `'ACTIVE'`, `'ACTIVE' | 'COMPLETED' | 'TERMINATED' | 'TRANSFERRED'`)

### B. Site Model (`sites`)

- **Purpose**: Represents a client company's physical facility, warehouse, plant, or branch office.
- **Key Fields**:
  - `id` (`text`, PK, UUID)
  - `client_company_id` (`text`, FK -> `client_companies.id`, `ON DELETE RESTRICT`)
  - `site_name` (`text`, NOT NULL)
  - `site_code` (`text`, NULL)
  - `address` (`text`, NULL)
  - `latitude`, `longitude` (`real`, NULL - geofence center point)
  - `geofence_radius_meters` (`integer`, DEFAULT 100)
  - `punch_policy` (`text`, DEFAULT `'GPS'`, `'BIOMETRIC' | 'FACE' | 'GPS' | 'QR'`)
  - `status` (`text`, DEFAULT `'ACTIVE'`)

### C. Shift Model (`shifts`)

- **Purpose**: Defines duty hours, grace periods, and break rules.
- **Extensibility Design**: Shifts belong strictly to `client_companies.id`, with an optional `site_id` foreign key. If `site_id IS NULL`, the shift is client-wide default; if `site_id IS NOT NULL`, the shift applies specifically to that site.
- **Key Fields**:
  - `id` (`text`, PK, UUID)
  - `client_company_id` (`text`, FK -> `client_companies.id`, `ON DELETE RESTRICT`)
  - `site_id` (`text`, FK -> `sites.id`, NULL, `ON DELETE RESTRICT`)
  - `shift_name` (`text`, NOT NULL)
  - `shift_code` (`text`, NULL)
  - `start_time`, `end_time` (`text`, NOT NULL, `HH:MM`)
  - `grace_time_minutes` (`integer`, DEFAULT 15)
  - `break_duration_minutes` (`integer`, DEFAULT 60)
  - `status` (`text`, DEFAULT `'ACTIVE'`)

### D. Attendance Model (`attendance_records` & `attendance_punches`)

- **Architecture**: Decouples daily summarized attendance state from raw hardware/app ingestion telemetry.
- **`attendance_records`** (Daily Source of Truth):
  - `id` (`text`, PK, UUID)
  - `employee_id` (`text`, FK -> `employees.id`, `ON DELETE RESTRICT`)
  - `deployment_id` (`text`, FK -> `deployments.id`, NULL, `ON DELETE RESTRICT`)
  - `site_id` (`text`, FK -> `sites.id`, NULL, `ON DELETE RESTRICT`)
  - `attendance_date` (`text`, NOT NULL, `YYYY-MM-DD`)
  - `status` (`text`, DEFAULT `'PRESENT'`, `'PRESENT' | 'ABSENT' | 'HALF_DAY' | 'ON_LEAVE' | 'WEEKLY_OFF' | 'HOLIDAY'`)
  - `first_in_time`, `last_out_time` (`text`, NULL, ISO-8601 UTC)
  - `total_work_minutes`, `overtime_minutes` (`integer`, DEFAULT 0)
  - `is_late` (`integer` boolean, DEFAULT 0), `late_minutes` (`integer`, DEFAULT 0)
  - `is_corrected` (`integer` boolean, DEFAULT 0), `correction_reason` (`text`, NULL)
  - `corrected_by_user_id` (`text`, FK -> `users.id`, NULL, `ON DELETE SET NULL`)
  - Constraint: `UNIQUE (employee_id, attendance_date)`
- **`attendance_punches`** (Raw Ingestion Telemetry):
  - `id` (`text`, PK, UUID)
  - `attendance_record_id` (`text`, FK -> `attendance_records.id`, `ON DELETE CASCADE`)
  - `employee_id` (`text`, FK -> `employees.id`, `ON DELETE RESTRICT`)
  - `site_id` (`text`, FK -> `sites.id`, NULL, `ON DELETE RESTRICT`)
  - `punch_type` (`text`, NOT NULL, `'IN' | 'OUT'`)
  - `punch_method` (`text`, NOT NULL, `'GPS' | 'QR' | 'FACE' | 'BIOMETRIC'`)
  - `punch_time` (`text`, NOT NULL, Server authoritative ISO-8601 UTC)
  - `latitude`, `longitude` (`real`, NULL)
  - `device_info` (`text`, NULL), `raw_payload` (`text`, NULL)

### E. Overtime Model (`overtime_requests`)

- **Purpose**: Captures overtime hours generated from attendance and tracks approval prior to entering the payroll engine.
- **Key Fields**:
  - `id` (`text`, PK, UUID)
  - `employee_id` (`text`, FK -> `employees.id`, `ON DELETE RESTRICT`)
  - `deployment_id` (`text`, FK -> `deployments.id`, NULL, `ON DELETE RESTRICT`)
  - `attendance_record_id` (`text`, FK -> `attendance_records.id`, NULL, `ON DELETE RESTRICT`)
  - `overtime_date` (`text`, NOT NULL, `YYYY-MM-DD`)
  - `ot_hours` (`real`, NOT NULL)
  - `status` (`text`, DEFAULT `'PENDING'`, `'PENDING' | 'APPROVED' | 'REJECTED'`)
  - `approved_by_user_id` (`text`, FK -> `users.id`, NULL, `ON DELETE SET NULL`)
  - `approved_at` (`text`, NULL), `rejection_reason` (`text`, NULL)

### F. Leave Model (`leave_requests`)

- **Purpose**: Worker leave requests and Ops approval workflow.
- **Key Fields**:
  - `id` (`text`, PK, UUID)
  - `employee_id` (`text`, FK -> `employees.id`, `ON DELETE RESTRICT`)
  - `leave_type` (`text`, NOT NULL, `'CASUAL' | 'SICK' | 'EARNED' | 'UNPAID'`)
  - `start_date`, `end_date` (`text`, NOT NULL, `YYYY-MM-DD`)
  - `days_count` (`real`, NOT NULL)
  - `reason` (`text`, NOT NULL)
  - `status` (`text`, DEFAULT `'PENDING'`, `'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED'`)
  - `approved_by_user_id` (`text`, FK -> `users.id`, NULL, `ON DELETE SET NULL`)
  - `approved_at` (`text`, NULL), `rejection_reason` (`text`, NULL)

### G. Payroll Model

- **`salary_structures`**: Effective-dated pay components per worker (`employee_id`, `effective_from`, `effective_to`, `base_salary_paise`, `hra_paise`, `gross_salary_paise`, `pf_applicable`, `esic_applicable`, `pt_applicable`, `status`).
- **`payroll_periods`**: Calendar pay month tracking (`period_month`, `period_year`, `start_date`, `end_date`, `status: 'OPEN' | 'PROCESSING' | 'LOCKED' | 'DISBURSED'`).
- **`payroll_runs`**: Execution runs per period (`payroll_period_id`, `run_number`, `run_type`, `status: 'DRAFT' | 'PREVIEW' | 'FINALIZED' | 'SUPERSEDED'`, `total_employees`, `total_gross_paise`, `total_net_paise`, `finalized_by_user_id`, `finalized_at`).
- **`payslips`**: Itemized payslips (`payroll_run_id`, `employee_id`, `payable_days`, `present_days`, `basic_earned_paise`, `hra_earned_paise`, `ot_pay_paise`, `gross_earnings_paise`, `pf_employee_paise`, `esic_employee_paise`, `pt_paise`, `lwf_paise`, `total_deductions_paise`, `net_payable_paise`, `payment_status: 'UNPAID' | 'PAID'`, `document_id`).

### H. Compliance Model (`compliance_records`)

- **Purpose**: Statutory register tracking, challan payments (PF/ESIC), CLRA license tracking.
- **Key Fields**:
  - `id` (`text`, PK, UUID)
  - `client_company_id` (`text`, FK -> `client_companies.id`, NULL, `ON DELETE RESTRICT`)
  - `site_id` (`text`, FK -> `sites.id`, NULL, `ON DELETE RESTRICT`)
  - `compliance_type` (`text`, NOT NULL, `'PF_CHALLAN' | 'ESIC_CHALLAN' | 'CLRA_LICENSE' | 'LABOUR_LICENSE' | 'FORM_A_REGISTER' | 'FORM_B_REGISTER' | 'BONUS_RETURN'`)
  - `period_month`, `period_year` (`integer`, NULL)
  - `license_number` (`text`, NULL), `valid_from`, `valid_to`, `due_date`, `filed_date` (`text`, NULL)
  - `challan_amount_paise` (`integer`, NULL), `challan_reference_number` (`text`, NULL)
  - `document_id` (`text`, FK -> `documents.id`, NULL, `ON DELETE SET NULL`)
  - `status` (`text`, DEFAULT `'PENDING'`, `'PENDING' | 'COMPLIED' | 'EXPIRED' | 'OVERDUE'`)

### I. Billing Model (`invoices` & `invoice_items`)

- **`invoices`**: Tax invoice master (`client_company_id`, `invoice_number UNIQUE`, `billing_period_id`, `period_start_date`, `period_end_date`, `subtotal_paise`, `tax_rate_percent`, `tax_amount_paise`, `total_amount_paise`, `status: 'DRAFT' | 'ISSUED' | 'PAID' | 'CANCELLED'`, `document_id`).
- **`invoice_items`**: Itemized lines (`invoice_id`, `deployment_id`, `description`, `quantity`, `unit_rate_paise`, `total_amount_paise`).

### J. Announcements Model (`announcements`)

- **Purpose**: One-to-many communications broadcast to worker mobile applications.
- **Key Fields**: `id`, `title`, `content`, `audience_scope: 'ALL' | 'CLIENT_SCOPED' | 'TRADE_SCOPED'`, `client_company_id`, `target_trade`, `status: 'DRAFT' | 'PUBLISHED' | 'ARCHIVED'`, `published_at`, `created_by_user_id`.

### K. Training Model (`trainings` & `employee_trainings`)

- **`trainings`**: Course catalog (`title`, `description`, `trade`, `duration_hours`, `status`).
- **`employee_trainings`**: Course assignment & completion (`training_id`, `employee_id`, `status: 'ASSIGNED' | 'IN_PROGRESS' | 'COMPLETED'`, `completion_date`, `certificate_document_id`).

### L. Institute Portal Model (`institutes`, `campus_drives`, `campus_registrations`)

- **`institutes`**: Partner college/ITI master (`institute_name`, `institute_code UNIQUE`, `contact_person`, `city`, `status`).
- **`campus_drives`**: Placement drive events (`institute_id`, `title`, `drive_date`, `location`, `status`).
- **`campus_registrations`**: Student talent link (`campus_drive_id`, `candidate_id`, `interview_status`, `joining_status`).

### M. Audit Trail Model (`audit_logs`)

- **Purpose**: Immutable audit log of data mutations and administrative actions.
- **Key Fields**: `id`, `actor_user_id`, `actor_role`, `client_company_id`, `entity_type`, `entity_id`, `action`, `before_state_json`, `after_state_json`, `reason`, `ip_address`, `user_agent`, `created_at`.
- **Security Rule**: Sanitized JSON snapshots MUST NEVER contain unmasked Aadhaar, PAN, or Bank account credentials.

---

## 3. Cardinality & Relationship Map

```
roles (1) ───────────< users (N)
client_companies (1) ─┬─< users (N)
                      ├─< sites (1..N) ──────────< deployments (N) >─────────── (1) employees
                      ├─< shifts (1..N) ─────────< deployments (N)
                      ├─< compliance_records (N)
                      └─< invoices (1..N) ───────< invoice_items (N) >───────── (1) deployments

candidates (1) ───────< employees (0..1)
candidates (1) ───────< campus_registrations (N) >────── (1) campus_drives >─── (1) institutes

employees (1) ────────┬─< deployments (N)
                      ├─< attendance_records (N) ─< attendance_punches (N)
                      │          │
                      │          └───< overtime_requests (N)
                      ├─< leave_requests (N)
                      ├─< salary_structures (N)
                      ├─< payslips (N) >─────────── (1) payroll_runs >─────────── (1) payroll_periods
                      └─< employee_trainings (N) >── (1) trainings

documents (1) ────────< payslips (0..1), invoices (0..1), compliance_records (0..1), employee_trainings (0..1)
polymorphic           (owner_type, owner_id) -> candidates, employees, client_companies, institutes
```

---

## 4. Delete & Update Behavior (`ON DELETE`)

All financial, statutory, attendance, and identity relationships strictly use **`ON DELETE RESTRICT`** to protect historical data:

- `employees` $\rightarrow$ `deployments`: `RESTRICT` (Cannot delete an employee who has historical deployments).
- `client_companies` $\rightarrow$ `deployments`: `RESTRICT` (Cannot delete a client company with historical worker placements).
- `client_companies` $\rightarrow$ `invoices`: `RESTRICT` (Cannot delete a client with financial billing history).
- `payroll_runs` $\rightarrow$ `payslips`: `RESTRICT` (Cannot delete a run with generated salary slips).
- `attendance_records` $\rightarrow$ `attendance_punches`: `CASCADE` (Deleting a daily draft record purges associated raw telemetry).
- User foreign keys on optional metadata (`corrected_by_user_id`, `approved_by_user_id`, `created_by_user_id`): `SET NULL`.

---

## 5. Historical Data Protection Strategy

In a workforce ERP managing labor compliance and tax billing:

1. **No Hard Deletes on Operational Master Tables**:
   - `employees`, `client_companies`, `sites`, `deployments`, and `invoices` utilize status flags (`INACTIVE`, `COMPLETED`, `CANCELLED`).
2. **Immutable Finalized Records**:
   - `payroll_runs`: Once moved to `FINALIZED`, records are locked. Adjustments are handled via `SUPPLEMENTARY` or `REVERSAL` runs.
   - `invoices`: Once moved to `ISSUED`, monetary amounts are immutable. Corrections occur via credit notes or `CANCELLED` status.
3. **Monetary Precision**:
   - All financial amounts (`billing_rate_paise`, `base_salary_paise`, `subtotal_paise`, `net_payable_paise`) are stored in integer paise. Float rounding errors are completely eliminated.

---

## 6. Security & Tenant Isolation Considerations

1. **Client Isolation via Deployments Join**:
   - Client Portal queries for deployed workers join through `deployments` where `deployments.client_company_id = :session_client_id AND deployments.status = 'ACTIVE'`.
2. **Institute Isolation**:
   - Institute Portal queries scope strictly through `campus_drives` where `campus_drives.institute_id = :session_institute_id`.
3. **Audit Log Sanitization**:
   - Masking utilities (`maskAadhaar`, `maskPan`, `maskBankAccount`) must sanitize all JSON payloads before persisting into `audit_logs`.

---

## 7. Items Requiring Confirmation (`REQUIRES CONFIRMATION`)

1. **Deployment Overlap Policy**: `REQUIRES CONFIRMATION` — Does the business permit an employee to have concurrent active deployments (e.g. part-time roles at two different client sites), or must active deployments be strictly mutually exclusive (`[start_date, end_date]`)?
2. **Shift Scope Authority**: `REQUIRES CONFIRMATION` — Are shifts primarily configured at the client level or site level? (The database design accommodates both by making `shifts.site_id` optional).
3. **Leave Types & Accrual Rules**: `REQUIRES CONFIRMATION` — Exact leave categories (Casual, Sick, Earned, Unpaid) and annual allocation caps.
4. **Biometric Raw Retention Window**: `REQUIRES CONFIRMATION` — Data retention policy for raw biometric telemetry in `attendance_punches` (e.g. 90-day rolling purge vs permanent retention).
5. **Invoice Numbering Sequencer**: `REQUIRES CONFIRMATION` — Corporate invoice prefix conventions (e.g. `VD/YYYY-YY/NNNN`).

---

## 8. Future Extension Points

- **Day 3 (Backend Base & Auth)**: Password hashing with Argon2id and session token handling.
- **Day 4 (RBAC & Audit Middleware)**: Server-side route authorization middleware and automated audit logging interceptor.
- **Day 5 (Secure Document Storage)**: Presigned R2 upload/download service.
- **Day 6–7 (Mobile OTP & App Base)**: Mobile worker authentication and one-tap punch endpoints.
