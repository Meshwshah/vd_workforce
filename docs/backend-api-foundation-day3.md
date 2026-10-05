# VD Workforce ERP — Backend API Foundation (Day 3)

**Document Version:** 1.0.0  
**Effective Date:** 05 October 2026 (Day 3 of Approved 60-Day Plan)  
**Author:** Lead Software Architect & Senior Full-Stack Engineer  
**Status:** Approved & Implemented

---

## 1. Executive Summary

On Day 3 of the approved 60-day VD Workforce implementation plan, the foundational Cloudflare Worker backend API skeleton was engineered, configured, tested, and validated.

In strict adherence to the project's non-negotiable architectural mandates:

- **Cloudflare-First / Cloudflare-Only**: The backend runs exclusively on Cloudflare Workers (`workerd`), utilizing Cloudflare D1 for relational persistence and Cloudflare R2 for document storage.
- **Zero External Backend Services**: No third-party BaaS, authentication providers (e.g. Clerk, Auth0, Firebase, Supabase), or external server platforms were introduced.
- **Strict Envelope Standardization**: All API responses follow a uniform, predictable JSON envelope with per-request tracing (`X-Request-Id`).
- **Comprehensive Error Boundary**: Centralized error interceptors translate domain exceptions, Zod validation errors, and runtime failures into standardized error responses without leaking system internals.

---

## 2. Directory Structure & Module Organization

The API architecture under `apps/api/src/` is strictly modularized:

```
apps/api/
├── wrangler.toml                 # Cloudflare Worker configuration (D1, R2 bindings)
├── package.json                  # Dependencies (@vd/shared, @vd/database, drizzle-orm, zod)
├── tsconfig.json                 # TypeScript strict compiler configuration
└── src/
    ├── index.ts                  # Worker fetch entry point & request router
    ├── types.ts                  # Env bindings, RequestContext, API Envelopes, AppErrors
    ├── config/
    │   └── index.ts              # Typed configuration loader with environment parsing
    ├── utils/
    │   ├── crypto.ts             # Native Web Crypto (PBKDF2, SHA-256, secure tokens)
    │   └── response.ts           # JSON envelopes, security headers, CORS preflight
    ├── middleware/
    │   ├── error.ts              # Central error boundary (Zod, AppError, sanitized 500)
    │   └── auth.ts               # Session token extraction & validation middleware
    ├── services/
    │   └── auth.service.ts       # Staff authentication business logic & lockout manager
    └── routes/
        ├── health.ts             # Health check readiness probe
        └── auth.ts               # Login, Logout, and Current Profile (/me) route handlers
```

---

## 3. Configuration & Environment Management

Worker environment variables and secrets are defined in `wrangler.toml` and typed via the `Env` interface in `apps/api/src/types.ts`:

| Variable               | Type       | Default         | Description                                                         |
| :--------------------- | :--------- | :-------------- | :------------------------------------------------------------------ |
| `ENVIRONMENT`          | string     | `"development"` | Active runtime environment (`development`, `staging`, `production`) |
| `API_VERSION`          | string     | `"v1"`          | Current API version identifier                                      |
| `DB`                   | D1Database | Bound           | Cloudflare D1 database binding                                      |
| `DOCUMENTS`            | R2Bucket   | Bound           | Cloudflare R2 document storage bucket binding                       |
| `SESSION_TTL_HOURS`    | string     | `"24"`          | Session time-to-live before automatic expiration                    |
| `MAX_LOGIN_ATTEMPTS`   | string     | `"5"`           | Consecutive failed login threshold before lockout                   |
| `LOCKOUT_MINUTES`      | string     | `"15"`          | Duration of temporary account lockout upon failed threshold         |
| `CORS_ALLOWED_ORIGINS` | string     | `"*"`           | Permitted CORS origins (comma-delimited in production)              |

Configuration values are safely parsed and validated at runtime by `getConfig(env: Env)` in `apps/api/src/config/index.ts`.

---

## 4. API Envelope Standards

### 4.1 Success Envelope

Every successful response returns HTTP 200/201/204 with the following JSON schema:

```json
{
  "success": true,
  "data": { ... },
  "meta": {
    "requestId": "f268818f-2200-4b46-8d80-e586f1d2f20b",
    "timestamp": "2026-10-05T14:15:01.062Z"
  }
}
```

### 4.2 Error Envelope

Every failure response returns the corresponding HTTP 4xx/5xx status code with the following JSON schema:

```json
{
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Request validation failed",
    "requestId": "641fcd7d-1238-4774-8d53-57b5a55dda59",
    "details": [
      {
        "path": "email",
        "message": "Invalid email address format",
        "code": "invalid_string"
      }
    ]
  }
}
```

### 4.3 Standard Error Codes

| HTTP Status | Error Code              | Description                                                |
| :---------- | :---------------------- | :--------------------------------------------------------- |
| 400         | `VALIDATION_ERROR`      | Request payload failed Zod schema validation               |
| 400         | `MALFORMED_JSON`        | Request body is invalid or unparseable JSON                |
| 401         | `UNAUTHORIZED`          | Authentication missing, invalid, or expired                |
| 403         | `FORBIDDEN`             | Authenticated user is inactive, suspended, or unauthorized |
| 404         | `NOT_FOUND`             | Endpoint route or entity does not exist                    |
| 429         | `ACCOUNT_LOCKED`        | Account temporarily locked due to brute-force protection   |
| 500         | `INTERNAL_SERVER_ERROR` | Unexpected internal exception (stack traces sanitized)     |
| 503         | `SERVICE_DEGRADED`      | Critical dependency (such as D1 connectivity) failed probe |

---

## 5. Security Headers & CORS Preflight

All responses generated by `apps/api/src/utils/response.ts` automatically inject hardened HTTP security headers:

- `X-Content-Type-Options: nosniff` — Prevents MIME-type sniffing.
- `X-Frame-Options: DENY` — Prohibits clickjacking by preventing iframe embedding.
- `X-Request-Id: <uuid>` — Injects end-to-end correlation ID for audit logging and tracing.
- `Strict-Transport-Security: max-age=31536000; includeSubDomains` — Mandates HTTPS transport.
- `Content-Security-Policy: default-src 'none'; frame-ancestors 'none';` — Blocks unauthorized asset execution.
- `Referrer-Policy: strict-origin-when-cross-origin` — Protects referral leakage.

CORS `OPTIONS` preflight requests are handled uniformly, returning HTTP 204 with authorized origins, methods (`GET, POST, PUT, PATCH, DELETE, OPTIONS`), headers (`Content-Type, Authorization, X-Request-Id`), and an `Access-Control-Max-Age` cache of 24 hours.

---

## 6. Endpoints Implemented on Day 3

### 6.1 `GET /health` and `GET /api/v1/health`

- **Method:** `GET`
- **Authentication:** Public
- **Function:** Zero-overhead health and readiness probe executing `SELECT 1` on Cloudflare D1.
- **Response:** Reports worker operational status, D1 database connectivity, runtime environment, and API version without leaking internal connection parameters or system metadata.

### 6.2 `POST /api/v1/auth/login` (and `/api/auth/login`)

- **Method:** `POST`
- **Authentication:** Public (Rate-limited via brute-force tracker)
- **Payload:** `{ "email": string, "password": string }`
- **Function:** Authenticates staff credentials against PBKDF2 hash, handles brute-force lockout, creates hashed session in `user_sessions`, updates last login, and sets HttpOnly session cookie.

### 6.3 `POST /api/v1/auth/logout` (and `/api/auth/logout`)

- **Method:** `POST`
- **Authentication:** Bearer token or session cookie
- **Function:** Marks the session record as revoked in `user_sessions` and clears the HttpOnly session cookie (`Max-Age=0`).

### 6.4 `GET /api/v1/auth/me` (and `/api/auth/me`)

- **Method:** `GET`
- **Authentication:** Required (Bearer token or session cookie)
- **Function:** Returns the safe user profile of the authenticated staff member. Ensures password hashes, raw tokens, and unmasked statutory PII are never returned.
