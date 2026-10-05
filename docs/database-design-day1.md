# VD Workforce - Database Design (Day 1 Foundation)

> **Document ID**: `DB-DESIGN-DAY1-V1.0`  
> **Database Engine**: Cloudflare D1 (SQLite-compatible edge database)  
> **ORM Layer**: Drizzle ORM  
> **Scope**: Day 1 Entities ONLY (`roles`, `users`, `client_companies`, `candidates`, `employees`, `documents`)

---

## 1. Entity Overview & Catalog

The Day 1 database foundation models the 6 foundational entities of the VD Workforce platform:

| # | Table Name | Purpose | Primary Key | Foreign Keys | Key Indexes |
| :-: | :--- | :--- | :--- | :--- | :--- |
| 1 | `roles` | System role definitions (`OPS`, `CLIENT`, `INSTITUTE`, `EMPLOYEE`) | `id` (UUID) | None | `name` (unique) |
| 2 | `users` | Account identity, login credentials & portal bindings | `id` (UUID) | `role_id` -> `roles`, `client_company_id` -> `client_companies`, `employee_id` -> `employees` | `email` (unique), `phone` (unique), `role_id`, `client_company_id`, `employee_id`, `status` |
| 3 | `client_companies` | VD Workforce client corporate accounts & legal entities | `id` (UUID) | None | `status`, `pan` |
| 4 | `candidates` | Talent recruitment bank & candidate tracking | `id` (UUID) | None | `status`, `trade`, `phone` |
| 5 | `employees` | Central worker master record | `id` (UUID) | `client_company_id` -> `client_companies`, `candidate_id` -> `candidates` | `employee_code` (unique), `candidate_id` (unique), `client_company_id`, `trade`, `employment_status`, `phone` |
| 6 | `documents` | Metadata vault for private files stored in Cloudflare R2 | `id` (UUID) | `created_by_user_id` -> `users` | `r2_object_key` (unique), `(owner_type, owner_id)`, `document_type`, `upload_status` |

---

## 2. Detailed Entity Specifications

### A. `roles` Table
Defines the authorized roles recognized by the system.
- `id` (`text`, PK, NOT NULL): Stable UUID v4 identifier.
- `name` (`text`, UNIQUE, NOT NULL): Role name: `'OPS'`, `'CLIENT'`, `'INSTITUTE'`, `'EMPLOYEE'`.
- `description` (`text`, NULL): Explanation of permissions and scope.
- `created_at` (`text`, NOT NULL): ISO-8601 creation timestamp.
- `updated_at` (`text`, NOT NULL): ISO-8601 update timestamp.

### B. `users` Table
Handles platform authentication and account identity. Authentication identity is deliberately decoupled from worker and client business profiles.
- `id` (`text`, PK, NOT NULL): Stable UUID v4 identifier.
- `role_id` (`text`, FK -> `roles.id`, NOT NULL): Role binding. `ON DELETE RESTRICT`.
- `client_company_id` (`text`, FK -> `client_companies.id`, NULL): Populated when `role === 'CLIENT'`. Enforces client isolation. `ON DELETE RESTRICT`.
- `institute_id` (`text`, NULL): Populated for partner colleges/ITIs (Phase 3 / Day 53).
- `employee_id` (`text`, FK -> `employees.id`, UNIQUE, NULL): Populated for workers. `ON DELETE RESTRICT`.
- `email` (`text`, UNIQUE, NULL): Login identifier for web portal staff and clients.
- `phone` (`text`, UNIQUE, NULL): Primary login identifier for mobile workers.
- `password_hash` (`text`, NULL): Argon2id/bcrypt salted password hash for web users. Never plaintext.
- `status` (`text`, NOT NULL, DEFAULT `'ACTIVE'`): `'ACTIVE'`, `'INACTIVE'`, `'SUSPENDED'`, `'PENDING_VERIFICATION'`.
- `last_login_at` (`text`, NULL): Timestamp of most recent successful session.
- `created_at` (`text`, NOT NULL): ISO-8601 creation timestamp.
- `updated_at` (`text`, NOT NULL): ISO-8601 update timestamp.

### C. `client_companies` Table
Represents client organizations that contract workforce from VD Workforce.
- `id` (`text`, PK, NOT NULL): Stable UUID v4 identifier.
- `company_name` (`text`, NOT NULL): Registered corporate legal entity name.
- `trade_name` (`text`, NULL): Operating brand name used on invoices.
- `pan` (`text`, NULL): Corporate PAN (10 chars).
- `gstin` (`text`, NULL): 15-character GSTIN.
- `primary_contact_name` (`text`, NULL): Contact person.
- `primary_contact_email` (`text`, NULL): Corporate email for notifications.
- `primary_contact_phone` (`text`, NULL): Contact phone number.
- `billing_address` (`text`, NULL): Registered tax billing address.
- `status` (`text`, NOT NULL, DEFAULT `'ACTIVE'`): `'ACTIVE'`, `'INACTIVE'`, `'SUSPENDED'`.
- `created_at` (`text`, NOT NULL): ISO-8601 creation timestamp.
- `updated_at` (`text`, NOT NULL): ISO-8601 update timestamp.

### D. `candidates` Table
Talent bank records created during recruitment. Separate from `employees` because a candidate is not automatically an employee.
- `id` (`text`, PK, NOT NULL): Stable UUID v4 identifier.
- `full_name` (`text`, NOT NULL): Candidate's full legal name.
- `phone` (`text`, NOT NULL): 10-digit mobile number.
- `email` (`text`, NULL): Optional email address.
- `qualification` (`text`, NULL): Highest education attainment.
- `trade` (`text`, NOT NULL): Trade/skill classification (e.g. Electrician, Fitter, Security Guard).
- `experience_years` (`integer`, NOT NULL, DEFAULT 0): Years of relevant work experience.
- `aadhaar_reference` (`text`, NULL): Tokenized reference to encrypted Aadhaar.
- `pan_reference` (`text`, NULL): Tokenized reference to encrypted PAN.
- `status` (`text`, NOT NULL, DEFAULT `'SOURCED'`): `'SOURCED'`, `'SCREENING'`, `'INTERVIEW_SCHEDULED'`, `'SELECTED'`, `'REJECTED'`, `'ONBOARDING'`, `'HIRED'`.
- `created_at` (`text`, NOT NULL): ISO-8601 creation timestamp.
- `updated_at` (`text`, NOT NULL): ISO-8601 update timestamp.

### E. `employees` Table
The central Employee Master. Authoritative single source of truth for worker identity across multiple tenures.
- `id` (`text`, PK, NOT NULL): Stable UUID v4 identifier.
- `employee_code` (`text`, UNIQUE, NOT NULL): Unique corporate employee code (e.g., `VD-EMP-2026-0001`).
- `client_company_id` (`text`, FK -> `client_companies.id`, NULL): Current client company placement. `ON DELETE RESTRICT`.
- `candidate_id` (`text`, FK -> `candidates.id`, UNIQUE, NULL): The candidate record from which this employee was promoted. `ON DELETE SET NULL`.
- `full_name` (`text`, NOT NULL): Worker's full legal name.
- `phone` (`text`, NOT NULL): Worker's mobile number.
- `email` (`text`, NULL): Worker's email (optional).
- `date_of_birth` (`text`, NULL): Birth date (`YYYY-MM-DD`).
- `gender` (`text`, NULL): `'MALE'`, `'FEMALE'`, `'OTHER'`.
- `address` (`text`, NULL): Permanent or local residential address.
- `qualification` (`text`, NULL): Educational qualification.
- `trade` (`text`, NOT NULL): Worker trade / occupational skill.
- `experience_years` (`integer`, NOT NULL, DEFAULT 0): Total experience in years.
- `aadhaar_reference` (`text`, NULL): Tokenized reference to encrypted Aadhaar.
- `pan_reference` (`text`, NULL): Tokenized reference to encrypted PAN.
- `bank_account_number` (`text`, NULL): Bank account number for disbursement.
- `bank_ifsc_code` (`text`, NULL): 11-character bank branch IFSC code.
- `bank_name` (`text`, NULL): Bank institution name.
- `uan_reference` (`text`, NULL): 12-digit Universal Account Number (EPF).
- `esic_reference` (`text`, NULL): 17-digit ESIC Insurance Number.
- `employment_status` (`text`, NOT NULL, DEFAULT `'ACTIVE'`): `'ACTIVE'`, `'PROBATION'`, `'NOTICE_PERIOD'`, `'SUSPENDED'`, `'RESIGNED'`, `'TERMINATED'`.
- `created_at` (`text`, NOT NULL): ISO-8601 creation timestamp.
- `updated_at` (`text`, NOT NULL): ISO-8601 update timestamp.

### F. `documents` Table
Stores metadata for files uploaded into private Cloudflare R2 object storage.
- `id` (`text`, PK, NOT NULL): Stable UUID v4 identifier.
- `owner_type` (`text`, NOT NULL): Polymorphic owner entity (`'CANDIDATE'`, `'EMPLOYEE'`, `'CLIENT'`, `'INSTITUTE'`).
- `owner_id` (`text`, NOT NULL): UUID of the parent entity.
- `document_type` (`text`, NOT NULL): Type classification: `'AADHAAR'`, `'PAN'`, `'BANK_PASSBOOK'`, `'PASSPORT_PHOTO'`, `'RESUME'`, `'VOTER_ID'`, `'DRIVING_LICENSE'`, `'EDUCATION_CERTIFICATE'`, `'POLICE_VERIFICATION'`, `'CLIENT_CONTRACT'`, `'OTHER'`.
- `r2_object_key` (`text`, UNIQUE, NOT NULL): The unique private Cloudflare R2 bucket path (e.g. `documents/employees/<id>/aadhaar.pdf`).
- `original_filename` (`text`, NOT NULL): Original uploaded file name.
- `mime_type` (`text`, NOT NULL): File MIME type (e.g. `application/pdf`, `image/jpeg`).
- `file_size_bytes` (`integer`, NOT NULL): File size in bytes.
- `checksum_sha256` (`text`, NULL): SHA-256 integrity hash.
- `upload_status` (`text`, NOT NULL, DEFAULT `'PENDING_UPLOAD'`): `'PENDING_UPLOAD'`, `'UPLOADED'`, `'VERIFIED'`, `'REJECTED'`.
- `created_by_user_id` (`text`, FK -> `users.id`, NULL): Uploader user identity. `ON DELETE SET NULL`.
- `created_at` (`text`, NOT NULL): ISO-8601 creation timestamp.
- `updated_at` (`text`, NOT NULL): ISO-8601 update timestamp.

---

## 3. Relationships & Cardinality

```
+---------------+           +---------------+
|     roles     | 1       * |     users     |
+---------------+-----------+---------------+
                                | 1
                                |
                                | 1 (optional)
+-------------------+           |
| client_companies  | 1       * |
+-------------------+-----------+
        | 1
        |
        | * (optional)
+---------------+           +---------------+
|   employees   | 1       1 |  candidates   |
+---------------+-----------+---------------+
        | 1                         | 1
        | (polymorphic)             | (polymorphic)
        v                           v
+-------------------------------------------+
|                 documents                 |
+-------------------------------------------+
```

1. **Role -> Users (`1 : N`)**: Every user belongs to exactly one role.
2. **Client Company -> Users (`1 : N`)**: A client company can have multiple portal logins.
3. **Client Company -> Employees (`1 : N`)**: Multiple employees can be deployed to a client company.
4. **Candidate -> Employee (`1 : 1`)**: When an onboarded candidate is promoted, a single employee record is linked to that candidate.
5. **Polymorphic Documents (`1 : N`)**:
   - `candidates` -> `documents` where `owner_type = 'CANDIDATE'` and `owner_id = candidates.id`.
   - `employees` -> `documents` where `owner_type = 'EMPLOYEE'` and `owner_id = employees.id`.
   - `client_companies` -> `documents` where `owner_type = 'CLIENT'` and `owner_id = client_companies.id`.

---

## 4. Indexing Rationale

1. **`users` Indexes**:
   - `idx_users_role_id`: Enables fast role-based permission lookups during token verification.
   - `idx_users_client_company_id`: Optimizes client-scoped filtering of portal user accounts.
   - `idx_users_email_unique` & `idx_users_phone_unique`: Fast O(1) login lookup by credentials.
2. **`client_companies` Indexes**:
   - `idx_client_companies_status`: Filters active clients for deployment and billing selection.
   - `idx_client_companies_pan`: Prevents duplicate onboarding of the same corporate entity.
3. **`candidates` Indexes**:
   - `idx_candidates_status`: Powers recruitment funnel views (`SOURCED` -> `SCREENING` -> `SELECTED`).
   - `idx_candidates_trade`: Accelerates skill-based candidate filtering for vacancies.
   - `idx_candidates_phone`: Enables instant duplicate candidate detection during intake.
4. **`employees` Indexes**:
   - `idx_employees_code_unique`: Guarantees unique employee identification codes across the organization.
   - `idx_employees_client_company_id`: Critical for client data isolation—accelerates client worker listings.
   - `idx_employees_trade`: Accelerates deployment planning by skill.
   - `idx_employees_status`: Filters currently active workers for attendance and payroll generation.
5. **`documents` Indexes**:
   - `idx_documents_owner` (`owner_type`, `owner_id`): Composite index accelerating retrieval of all documents for a given candidate or employee.
   - `idx_documents_r2_key_unique`: Prevents object collision in Cloudflare R2 bucket.
   - `idx_documents_type`: Accelerates verification checklist lookups (e.g. checking whether Aadhaar document exists).

---

## 5. Security & Isolation Safeguards

1. **Sensitive Fields**:
   - `aadhaar_reference`, `pan_reference`, `bank_account_number`: Stored as tokenized/encrypted ciphertext references.
   - Raw statutory numbers are never exposed in generic list endpoints.
2. **Document Privacy**:
   - Zero public URLs in R2.
   - Document downloads must validate ownership (`owner_id`) and role permission in Cloudflare Workers before issuing time-limited presigned URLs.
3. **Future Extension Points**:
   - Day 2 tables (`deployments`, `shifts`, `sites`, `attendance_punches`, `leave_records`) will foreign-key link to `employees.id` and `client_companies.id`.
   - Day 3 tables (`audit_logs`) will track state changes across all Day 1 entities.
