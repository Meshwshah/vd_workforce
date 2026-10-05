# VD Workforce ERP — Authentication Architecture & Staff Auth (Day 3)

**Document Version:** 1.0.0  
**Effective Date:** 05 October 2026 (Day 3 of Approved 60-Day Plan)  
**Author:** Lead Software Architect & Senior Full-Stack Engineer  
**Status:** Approved & Implemented

---

## 1. Authentication Strategy Overview

The VD Workforce ERP system implements a **native, zero-dependency, Cloudflare-first authentication architecture**.

External authentication providers (e.g., Auth0, Clerk, Supabase, Firebase) are strictly disallowed to maintain absolute control over data sovereignty, compliance records, and zero vendor lock-in.

### Key Pillars:

1. **Web Crypto Native Primitives**: Password derivation using PBKDF2-HMAC-SHA512 running directly in Cloudflare Workers V8 isolate.
2. **Hashed Session Tokens**: Session tokens are cryptographically random 32-byte secrets. The database persists _only_ the SHA-256 hash of the token (`token_hash`), ensuring that a database compromise does not leak active session tokens.
3. **Dual Transport Support**: Tokens are returned in the response payload for mobile / programmatic clients (`Authorization: Bearer <token>`) and simultaneously in `HttpOnly; SameSite=Lax` cookies for web clients.
4. **Brute-Force & Account Lockout Defense**: Dedicated tracking in `login_attempts` with configurable thresholds (5 failed attempts -> 15-minute temporary lockout).
5. **Anti-Enumeration Safeguards**: Generic error responses ("Invalid email or password") returned identically whether the user exists or not, paired with constant-time dummy work to mitigate timing side-channel attacks.

---

## 2. Database Schema Additions (Day 3 Migration 0003)

Two dedicated authentication tables were added via Drizzle migration `0003_mature_ulik.sql`:

### 2.1 `user_sessions` Table

Persists active and revoked staff sessions.

```sql
CREATE TABLE `user_sessions` (
  `id` text PRIMARY KEY NOT NULL,          -- UUID v4 session ID
  `user_id` text NOT NULL,                 -- Foreign key -> users.id (CASCADE on delete)
  `token_hash` text NOT NULL,              -- SHA-256 hash of raw bearer token
  `ip_address` text,                       -- Request IP (from CF-Connecting-IP)
  `user_agent` text,                       -- Client User-Agent string
  `expires_at` text NOT NULL,              -- ISO-8601 expiration timestamp (default: +24h)
  `revoked_at` text,                       -- Set upon logout or manual revocation
  `created_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
  `last_active_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
  FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE
);

CREATE INDEX `idx_sessions_user_id` ON `user_sessions` (`user_id`);
CREATE UNIQUE INDEX `idx_sessions_token_hash` ON `user_sessions` (`token_hash`);
CREATE INDEX `idx_sessions_expires_at` ON `user_sessions` (`expires_at`);
```

### 2.2 `login_attempts` Table

Tracks failed login attempts and temporary account locks.

```sql
CREATE TABLE `login_attempts` (
  `id` text PRIMARY KEY NOT NULL,          -- UUID v4
  `identifier` text NOT NULL,              -- Normalized email or phone (lowercased)
  `ip_address` text,                       -- Originating client IP
  `failed_attempts` integer DEFAULT 1 NOT NULL, -- Running failed count
  `locked_until` text,                     -- ISO-8601 lockout expiration timestamp
  `last_attempt_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
  `created_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
  `updated_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL
);

CREATE UNIQUE INDEX `idx_login_attempts_identifier` ON `login_attempts` (`identifier`);
CREATE INDEX `idx_login_attempts_locked_until` ON `login_attempts` (`locked_until`);
```

---

## 3. Cryptographic Implementation Details

### 3.1 Password Hashing Specification

- **Algorithm:** PBKDF2 (Password-Based Key Derivation Function 2)
- **Hash Function:** HMAC-SHA-512
- **Iterations:** 100,000 rounds
- **Salt:** 16 bytes (128 bits) of cryptographically secure pseudo-random data from `crypto.getRandomValues()`
- **Derived Key Length:** 64 bytes (512 bits)
- **Storage Serialization:**
  ```
  pbkdf2_sha512$100000$<salt_hex_32chars>$<hash_hex_128chars>
  ```
  _Example:_ `pbkdf2_sha512$100000$a8b2c4...$e93f10...`

### 3.2 Password Verification Process

1. Split serialized string on `$` delimiter into algorithm, iteration count, salt, and hash.
2. Verify algorithm compatibility (`pbkdf2_sha512`) and iteration sanity (`>= 1000`).
3. Re-derive bits using `crypto.subtle.deriveBits()` using the extracted salt and iterations.
4. Perform constant-time string comparison (`timingSafeEqual`) against the stored hash to prevent timing attacks.

### 3.3 Session Token Generation & Hashing

1. **Raw Token Generation:** 32 cryptographically secure random bytes converted to 64 lowercase hexadecimal characters.
2. **Storage Hashing:** `SHA-256(raw_token)` computed via `crypto.subtle.digest("SHA-256", ...)`.
3. **Database Lookups:** The API receives the raw token from the client, calculates its SHA-256 hash in memory, and performs a single index lookup on `user_sessions.token_hash`.

---

## 4. Authentication Workflow

### 4.1 Login Lifecycle (`POST /api/v1/auth/login`)

```mermaid
sequenceDiagram
    autonumber
    Client->>Worker: POST /api/v1/auth/login { email, password }
    Worker->>D1: Check login_attempts for email
    alt Account is currently locked
        D1-->>Worker: locked_until > NOW()
        Worker-->>Client: 429 Account Locked ("Account temporarily locked...")
    else Account not locked
        Worker->>D1: Query user & role by normalized email
        alt User not found OR invalid password
            Worker->>D1: Increment login_attempts (lock if >= 5)
            Worker-->>Client: 401 Unauthorized ("Invalid email or password")
        else User found & valid password
            alt User status != 'ACTIVE'
                Worker-->>Client: 403 Forbidden ("Account is suspended/inactive...")
            else User is ACTIVE
                Worker->>D1: Reset login_attempts to 0
                Worker->>Worker: Generate 32-byte token & compute SHA-256 hash
                Worker->>D1: Insert user_sessions (token_hash, expires_at: +24h)
                Worker->>D1: Update users.last_login_at
                Worker-->>Client: 200 OK { token, expiresAt, user: SafeUser } + Set-Cookie: session=...
            end
        end
    end
```

### 4.2 Protected Request Lifecycle (`GET /api/v1/auth/me`)

```mermaid
sequenceDiagram
    autonumber
    Client->>Worker: GET /api/v1/auth/me (Authorization: Bearer <token>)
    Worker->>Worker: Extract token & compute SHA-256 hash
    Worker->>D1: Query user_sessions where token_hash = hash
    alt Session not found OR revoked OR expired
        D1-->>Worker: No valid session
        Worker-->>Client: 401 Unauthorized
    else Session valid
        Worker->>D1: Query user where id = session.user_id
        alt User not ACTIVE
            Worker-->>Client: 403 Forbidden ("User account is not active")
        else User ACTIVE
            Worker->>D1: Update user_sessions.last_active_at
            Worker-->>Client: 200 OK { success: true, data: SafeUser }
        end
    end
```

### 4.3 Logout Lifecycle (`POST /api/v1/auth/logout`)

1. Extract token from `Authorization` header or cookie.
2. Compute `SHA-256(token)`.
3. Update `user_sessions` setting `revoked_at = CURRENT_TIMESTAMP`.
4. Invalidate the client session cookie with `Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT`.
5. Return HTTP 200 `{ "success": true, "data": { "message": "Logged out successfully" } }`.

---

## 5. Safe User Projection

Under no circumstance does the authentication layer expose raw credentials, hashes, or statutory identifiers in user responses.

The `SafeUser` contract returned to clients:

```typescript
export interface SafeUser {
  id: string; // UUID
  roleId: string; // UUID
  roleName?: string; // e.g. "OPS_ADMIN", "CLIENT_USER"
  clientCompanyId: string | null; // Multi-tenant client association if applicable
  instituteId: string | null; // Institute association if applicable
  employeeId: string | null; // Linked Employee Master ID if staff member
  email: string | null; // Staff email address
  phone: string | null; // Staff contact phone
  status: UserStatus; // "ACTIVE"
  lastLoginAt: string | null; // ISO-8601
  createdAt: string; // ISO-8601
}
```

Excluded fields:

- `passwordHash`: Strictly omitted.
- Raw session tokens: Stored only in volatile memory during generation, never logged.
- PII / Identity documents: Not attached to auth endpoints.
