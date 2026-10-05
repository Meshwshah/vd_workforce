# VD Workforce - Security Baseline & Audit Architecture (Day 1)

> **Document ID**: `SEC-BASELINE-DAY1-V1.0`  
> **Status**: Baseline Established & Implemented  
> **Compliance Context**: Indian Personal Data Protection & Statutory Privacy (Aadhaar Act, IT Act, DPDP Act)

---

## 1. Security Controls: Implemented vs. Documented (Timeline Alignment)

To maintain absolute architectural integrity, the following matrix distinguishes what is **IMPLEMENTED TODAY (Day 1)** versus what is **PLANNED FOR FUTURE TIMELINE DAYS**:

| Security Control                                       | Current Status (Day 1)   | Implementation Details / Target Day                                                                                          |
| :----------------------------------------------------- | :----------------------- | :--------------------------------------------------------------------------------------------------------------------------- |
| **Masking Utilities (Pure functions)**                 | **IMPLEMENTED TODAY**    | `maskAadhaar`, `maskPan`, `maskBankAccount`, `maskPhone`, `maskEmail` implemented in `@vd/shared` with 100% test coverage.   |
| **Input Validation & Regex Constraints**               | **IMPLEMENTED TODAY**    | Zod schemas and strict regex patterns for PAN, Aadhaar, GSTIN, IFSC, UAN, ESIC in `@vd/shared`.                              |
| **Zero Plaintext Passwords**                           | **IMPLEMENTED TODAY**    | Schema strictly defines `password_hash` in `users` table; plaintext passwords prohibited by design.                          |
| **Document Privacy Architecture**                      | **IMPLEMENTED TODAY**    | Metadata in D1 points to private R2 keys; zero public access URLs configured.                                                |
| **Client Data Isolation Design**                       | **IMPLEMENTED TODAY**    | Database schema enforces `client_company_id` foreign keys; server-side isolation queries validated in Day 1 test suite.      |
| **Audit Trail Data Model & Endpoints**                 | **PLANNED (Day 4)**      | Day 1 designs the audit architecture; Day 4 implements `audit_logs` table, trigger recording, and admin log viewer.          |
| **Field-Level Encryption at Rest (AES-256-GCM)**       | **DOCUMENTED FOR DAY 3** | Encryption keys and tokenization workflow architected below; actual crypto module to be implemented on Day 3 with auth base. |
| **Document Download Permission Gate & Presigned URLs** | **PLANNED (Day 5)**      | Cloudflare R2 worker binding defined; download gating service scheduled for Day 5 (Secure document storage service).         |
| **Worker Mobile Number + OTP Rate Limiting**           | **PLANNED (Day 6)**      | Scheduled for Day 6 (Foundation: Mobile OTP backend).                                                                        |

---

## 2. Sensitive Data Protection Architecture

### A. PII Masking Rules

All UI renders and application logs must strictly use masked formats:

1. **Aadhaar**: Display format `XXXX-XXXX-1234` (12 digits masked except last 4).
2. **PAN**: Display format `XXXXX1234F` (Masked corporate/individual identity).
3. **Bank Account**: Display format `XXXXXXXX1234` (Masked except last 4 digits).
4. **Phone**: Display format `XXXXXX1234` (Masked except last 4 digits).

### B. Planned Field-Level Encryption Workflow (AES-256-GCM)

Sensitive fields (`aadhaar_reference`, `pan_reference`, `bank_account_number`) will not be stored in plaintext in Cloudflare D1.

```
+-------------------------------------------------------------------------+
| Incoming Sensitive Data: "999912345678"                                  |
+-------------------------------------------------------------------------+
                               |
                               v
+-------------------------------------------------------------------------+
| Cloudflare Worker Encryption Service (Web Crypto API)                   |
| - Key: FIELD_ENCRYPTION_KEY (from Cloudflare Worker Secrets)            |
| - Algorithm: AES-256-GCM                                                |
| - Initialization Vector: 12-byte random IV                              |
| - Authentication Tag: 16-byte GCM Tag                                   |
+-------------------------------------------------------------------------+
                               |
                               v
+-------------------------------------------------------------------------+
| Stored Ciphertext in D1: "v1:iv_hex:ciphertext_hex:tag_hex"              |
+-------------------------------------------------------------------------+
```

### C. Application Log Sanitation Mandate

Engineers are prohibited from logging raw request payloads or SQL parameters that contain KYC or bank credentials.

- `console.log(candidate)` is strictly prohibited if `candidate` contains unmasked statutory fields.
- Masking utilities must be applied prior to log output.

---

## 3. Audit Trail Architecture Foundation

### Purpose

Every subsequent module in the 60-day timeline must be accountable. Day 1 defines the canonical audit event structure so future modules conform to a consistent audit standard.

### Planned Audit Schema Structure (Scheduled for Day 4):

```typescript
export interface AuditLogEntry {
  id: string; // UUID
  actorUserId: string; // User who performed the action
  actorRole: string; // OPS | CLIENT | INSTITUTE | EMPLOYEE
  clientCompanyId?: string; // Scoped tenant ID if applicable
  entityType: string; // 'EMPLOYEE', 'CANDIDATE', 'CLIENT', 'DOCUMENT', etc.
  entityId: string; // Primary key of affected entity
  action: "CREATE" | "UPDATE" | "DELETE" | "ACCESS" | "STATUS_CHANGE";
  ipAddress?: string; // Cloudflare cf.connecting_ip
  userAgent?: string; // Client User-Agent
  beforeStateJson?: string; // Sanitized JSON snapshot before mutation
  afterStateJson?: string; // Sanitized JSON snapshot after mutation
  reason?: string; // Mandatory for manual attendance corrections & payroll reversals
  createdAt: string; // ISO-8601 UTC timestamp
}
```

### Critical Audit Rule for Sensitive Data:

**NEVER store raw Aadhaar, PAN, or bank credentials in `beforeStateJson` or `afterStateJson`.**
Before writing snapshots into audit logs, all sensitive fields must be sanitized using the masking utility (`maskAadhaar`, `maskPan`, `maskBankAccount`).
An audit log that preserves plaintext Aadhaar violates both the Aadhaar Act and internal security guidelines.
