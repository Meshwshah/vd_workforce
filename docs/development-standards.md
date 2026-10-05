# VD Workforce - Development & Coding Standards

> **Document ID**: `DEV-STANDARDS-DAY1-V1.0`  
> **Status**: Active Mandate for all Contributors

---

## 1. Core Principles

1. **Type Safety & TypeScript Strict Mode**:
   - `strict: true`, `noImplicitAny: true`, `strictNullChecks: true`, `noUncheckedIndexedAccess: true` enabled across all packages.
   - Prohibit the use of `any` without an explicit, documented architectural justification.
2. **Clear Naming & Readability**:
   - PascalCase for types, interfaces, and classes (`EmployeeMaster`, `ClientCompany`).
   - camelCase for functions, variables, and properties (`formatAadhaar`, `clientCompanyId`).
   - snake_case for database tables and column names (`employee_code`, `client_companies`).
   - UPPER_SNAKE_CASE for immutable constants and enum values (`SystemRole.OPS`).
   - No obscure abbreviations: use `employee` instead of `emp`, `candidate` instead of `cnd`, `attendance` instead of `att`.
3. **Architecture Layering**:
   - **Routes / Handlers**: HTTP parsing, cookie/header extraction, and response formatting only.
   - **Services / Business Logic**: Pure business rules, statutory calculations, and permission evaluation. Never place business rules inside controllers.
   - **Data Access Layer**: Drizzle queries and D1 operations isolated from business and UI layers.
   - **Shared Libraries**: Core utilities, Zod schemas, masking logic, and shared types residing in `@vd/shared`.

---

## 2. Security & Sensitive Data Mandates

1. **Zero Raw Secrets in Source Control**:
   - Never commit passwords, tokens, API keys, or encryption keys.
   - Use Cloudflare Worker Secrets (`wrangler secret put <NAME>`).
2. **Strict PII Protection**:
   - Aadhaar, PAN, and Bank Account numbers must NEVER be logged to `console.log`, `console.error`, or worker telemetry.
   - All screen displays and logging must use pure masking functions (`maskAadhaar`, `maskPan`, `maskBankAccount`).
   - Generic API responses must never serialize raw unmasked statutory numbers.
3. **Server-Side Input Validation**:
   - Every input payload must be validated server-side using Zod schemas before reaching the business logic layer.
   - Reject untrusted client data eagerly with structured 400 Bad Request responses.
4. **No Hardcoded Statutory or Client Rules**:
   - Statutory rates (PF wage ceiling, ESIC threshold, PT slabs, LWF rates) must be stored in effective-dated database configuration tables (to be built on Day 5). Never hardcode tax slabs or deduction percentages.
   - Client billing rules and commercial terms must be loaded from `client_companies` / contract configurations.

---

## 3. Database & Migration Standards

1. **Version-Controlled Migrations**:
   - Every schema change must be represented by a generated, tested SQL migration file managed under `packages/database/drizzle/migrations`.
   - Never modify production or staging schemas manually.
2. **Stable Identifiers**:
   - Use UUID v4 strings for primary keys. Never use mutable strings (like email, company name, or phone) as primary keys.
3. **Foreign Key & Integrity Constraints**:
   - Always declare foreign keys with explicit `ON DELETE` rules (`RESTRICT` or `CASCADE` where strictly appropriate).
   - Use `PRAGMA foreign_keys = ON;` in SQLite / D1 connections.
4. **Explicit Indexing**:
   - Add targeted indexes on foreign keys, tenant identifiers, and search/filter fields.
   - Avoid redundant indexes.

---

## 4. Testing & Quality Assurance

1. **Deterministic Unit & Integration Tests**:
   - Write tests for business calculations, schema constraints, data relationships, and validation schemas.
   - Run tests via `pnpm test` prior to submitting code.
2. **Synthetic Test Data Only**:
   - Never use real employee names, genuine Aadhaar numbers, real PANs, or actual bank accounts in test fixtures or mock files.
   - Always use synthetic test values.
