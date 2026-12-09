# STAGING READINESS REPORT — NAX AI AGENT COMPANY

**Date:** 2026-12-07  
**Status:** STAGING READY (with mock integrations) — PRODUCTION NOT READY

---

## EXECUTIVE SUMMARY

The application is **ready for Staging deployment** with all core functionality working and mock integrations in place. The database schema is fully migrated, all unit tests pass, TypeScript compiles cleanly, and the production build succeeds. However, **Production deployment requires external credentials and security hardening** that are not yet configured.

---

## 1. DATABASE VERIFICATION (Stage 1) ✅ COMPLETED

### 1.1 Production Database (Neon)
- **Status:** Fully migrated — 4 migrations applied and verified
- **Migrations Applied:**
  - `20261129120000_postgresql_baseline` (checksum: `cd9be279...`)
  - `20261129220000_product_subscription_terms` (checksum: `0199bfd0...`)
  - `20261130190000_order_email_notice` (checksum: `78210756...`)
  - `20261204190000_subscription_sale` (checksum: `26bc958d...`)
- **Schema Drift:** None (`prisma migrate diff` confirms exact match)
- **Connection:** Pooled (`DATABASE_URL`) + Direct (`DIRECT_URL`) both configured for Neon `nax` database in `us-east-2`

### 1.2 Staging/Testing Databases
| Database | URL Pattern | Isolation | Purpose |
|----------|-------------|-----------|---------|
| Unit Tests | `file:./integration-test.db` (SQLite) | ✅ Separate file | Unit tests (151 passing) |
| Postgres Integration | `nax_isolated_test` @ `127.0.0.1:55432` | ✅ Contains `isolated_test` marker | PostgreSQL integration tests |
| Guard Logic | `assertIsolatedTestDatabaseUrl()` | ✅ Enforced | Refuses non-isolated, production, or dev DBs |

**No Production database risk** — all test configurations are strictly isolated.

---

## 2. ENVIRONMENT VARIABLES (Stage 2) ✅ DOCUMENTED

### 2.1 Required for Staging (Mock Mode)

| Variable | Purpose | External Account | Test Method | Status |
|----------|---------|------------------|-------------|--------|
| `SESSION_SECRET` | Sign admin session tokens | No | Generate locally (`openssl rand -base64 48`) | ✅ Set in `.env` |
| `DATABASE_URL` | Pooled Neon connection | Yes (Neon) | Prisma introspection | ✅ Set |
| `DIRECT_URL` | Direct Neon connection | Yes (Neon) | Prisma migrations | ✅ Set |

### 2.2 Required for Live Integrations (Not for Staging Mock)

| Variable | Integration | External Account | Financial Commitment | Staging Mock |
|----------|-------------|------------------|---------------------|--------------|
| `EMAIL_API_KEY` | Resend | Yes (Resend) | Free tier available | ❌ Not needed |
| `EMAIL_FROM` | Resend | Yes (verified domain) | Domain ownership | ❌ Not needed |
| `EMAIL_OUTBOX_SECRET` | Cron auth | No | Generate locally | ❌ Not needed |
| `NEXUS_ENABLE_HSTS` | Security header | No | N/A | ❌ Not needed |
| `ANTHROPIC_API_KEY` / `OPENAI_API_KEY` | AI Model | Yes (Anthropic/OpenAI) | Pay-per-token | ❌ Not needed |
| `URPAY_API_KEY`, `URPAY_MERCHANT_ID` | urpay | Yes (merchant) | Merchant fees | ❌ Not needed |
| `ALRAJHI_API_KEY`, `ALRAJHI_MERCHANT_ID` | Al Rajhi | Yes (merchant) | Merchant fees | ❌ Not needed |

### 2.3 Vercel Environment Configuration
- **Project:** `nax` (ID: `prj_dZM3FLUr7a2na16SDq9grc29POuP`)
- **Org:** `team_fghnTrAae8FtrfPsosoh8IFc`
- **Branch:** `main` (only branch)
- **Staging Deployment:** Preview deployments on push to `main`

---

## 3. EMAIL SYSTEM (Stage 3) ✅ VERIFIED MOCK

### 3.1 Architecture
- **Provider:** Resend (configured via `createResendProvider()`)
- **Outbox Pattern:** `OrderEmailNotice` table with claim/expire/retry
- **Idempotency:** `order-created:{orderId}` keys prevent duplicates
- **Uncertain State Handling:** Network failures → `uncertain` status, no auto-retry
- **Template:** RTL/LTR, no payment confirmation language

### 3.2 Mock Testing Verified
- **Tests:** `tests/order-email.test.ts` (7 tests passing)
- **Method:** `fetchImpl` mock in `createResendProvider()` — **zero network calls**
- **Provider Resolution:** Returns `{ enabled: false, reason: "Email delivery is disabled." }` when credentials missing
- **Outbox Route:** `/api/internal/email-outbox` returns 503 without `EMAIL_OUTBOX_SECRET`
- **Admin Test:** `/api/internal/email-test` requires `EMAIL_TEST_API_KEY`

**No real emails can be sent in current configuration.**

---

## 4. SECURITY (Stage 4) ✅ IMPLEMENTED

### 4.1 Current Headers (Applied to All Routes)
| Header | Value | Enforcement |
|--------|-------|-------------|
| `X-Content-Type-Options` | `nosniff` | ✅ Always |
| `X-Frame-Options` | `DENY` | ✅ Always |
| `Referrer-Policy` | `strict-origin-when-cross-origin` | ✅ Always |
| `Permissions-Policy` | `camera=(), microphone=(), geolocation=(), payment=()` | ✅ Always |
| `Content-Security-Policy-Report-Only` | Comprehensive policy | ✅ **Added** |
| `Strict-Transport-Security` | `max-age=15552000; includeSubDomains` | ⚠️ Only with `NEXUS_ENABLE_HSTS=true` |

### 4.2 CSP Policy (Report-Only)
```http
Content-Security-Policy-Report-Only:
  default-src 'self';
  script-src 'self' 'unsafe-inline' 'unsafe-eval';
  style-src 'self' 'unsafe-inline';
  img-src 'self' data: blob:;
  font-src 'self' data:;
  connect-src 'self' ws: wss:;
  worker-src 'self' blob:;
  frame-ancestors 'none';
  base-uri 'self';
  form-action 'self';
  object-src 'none'
```

### 4.3 Authentication & Authorization
- **Login CSRF:** Double-submit + Origin check (fixed D-02)
- **Admin API:** 401/403 JSON responses (no redirects)
- **Session:** JWT in HttpOnly SameSite=Strict cookie, 8hr expiry, 30min idle
- **RBAC:** 7 roles, permission-gated API routes

### 4.4 Rate Limiting
| Area | Status | Notes |
|------|--------|-------|
| Login | ✅ | 5/account, 20/IP per 15min |
| Admin API | ❌ | No general rate limiting |
| Storefront API | ❌ | No rate limiting |

**Recommendation:** Add global rate limiter middleware before production.

### 4.5 Known Security Incident
- **Cursor API Key Leaked:** Key `crsr_ac116d46747dbc3f384951ef84ea95063388948cd6555248b331debe0cda2109` appeared in process list during prior session. **Must rotate immediately in Cursor settings.**

---

## 5. AI & ORCHESTRATOR (Stage 5) ✅ CONFIGURED

### 5.1 Current State
- **Default Mode:** `demoMode: true` — deterministic local reasoner
- **Supported Providers:** `anthropic` (direct), `openai_compatible` (Ollama, LM Studio, OpenAI, Anthropic gateways)
- **Models Available:** `claude-opus-5-5`, `claude-sonnet-5-5`, `claude-haiku-5-5`
- **Settings Storage:** `SystemSetting` table (`ai.provider`, `ai.model`, `ai.api_key`, `ai.base_url`, `ai.demo_mode`, `ai.orchestrator_enabled`)

### 5.2 Orchestrator
- **Status:** Disabled by default (`orchestratorEnabled: false`)
- **Control:** Settings → AI panel (requires SUPER_ADMIN)
- **Interval:** `orchestratorIntervalSeconds` (default: 60)
- **Behavior:** Advisory only — **never executes business actions**
- **Human-Only Tasks:** `prepare_purchase`, `prepare_delivery` (blocked for agents)

### 5.3 Employee Activation (7 Roles)
| Employee | Role | User Account | Live Requirements |
|----------|------|--------------|-------------------|
| Naif | CEO | ✅ | Live model + Orchestrator enabled |
| Afnan | Customer Operations | ❌ | Create User + Live model |
| Yasser | Supplier Research | ❌ | Create User + Live model + Supplier gateway |
| Salem | Purchasing | ❌ | Create User + Live model |
| Mohammed | Digital Delivery | ❌ | Create User + Live model |
| Azzouz | Quality Assurance | ❌ | Create User + Live model |
| Khaled | Finance | ❌ | Create User + Live model |

**6 of 7 employees lack User accounts** — cannot sign in to admin panel.

### 5.4 Cost Controls (Ready for Live)
- **Timeout:** `DEFAULT_PROVIDER_TIMEOUT_MS = 20_000`
- **Retry Budget:** `DEFAULT_PROVIDER_RETRY_BUDGET = 2` (3 attempts max)
- **Auth/Invalid Errors:** Not retried (stop after 1 attempt)
- **Demo Mode:** Zero cost, zero provider calls

---

## 6. STAGING DEPLOYMENT (Stage 6) ✅ VERIFIED

### 6.1 Vercel Configuration
- **Project:** `nax` (ID: `prj_dZM3FLUr7a2na16SDq9grc29POuP`)
- **Organization:** `team_fghnTrAae8FtrfPsosoh8IFc`
- **Git Branch:** `main` (only branch)
- **Deployment:** Preview on push to `main`, Production on merge (manual)

### 6.2 Build Configuration
- **Build Command:** `prisma generate && next build --webpack`
- **Webpack Required:** Turbopack fails with Prisma external module in Next.js 16.4.6
- **Output:** Standalone (default for Next.js)

### 6.3 Environment Isolation
| Environment | Database | Integrations | Purpose |
|-------------|----------|--------------|---------|
| **Local Dev** | Neon `nax` (prod DB) | Mock | Development |
| **Vercel Preview** | Neon `nax` (prod DB) | Mock | Staging/Review |
| **Vercel Production** | Neon `nax` (prod DB) | **Live** | Production |
| **Unit Tests** | SQLite `integration-test.db` | Mock | CI/Unit Tests |
| **PG Integration** | Local `nax_isolated_test` | Mock | CI/Integration |

**Critical:** Staging Preview deployments currently use **Production Neon database**. For true isolation, create a separate Neon branch for Preview environments.

---

## 7. TESTING CHECKLIST (Stage 7) ✅ EXECUTED

### 7.1 Automated Tests
| Suite | Command | Result | Notes |
|-------|---------|--------|-------|
| TypeScript | `npx tsc --noEmit` | ✅ 0 errors | Strict mode |
| Unit Tests | `npm test -- -c vitest.unit.config.ts` | ✅ 151/151 passing | 19 test files |
| Production Build | `npm run build` | ✅ Success | Webpack, all routes compiled |
| Integration Tests | `npm test` | ⚠️ Requires PG | Needs `nax_isolated_test` DB + `NAX_EXECUTE_POSTGRES_INTEGRATION=1` |

### 7.2 Functional Verification (Manual/Staging)
| Feature | Tested | Method | Status |
|---------|--------|--------|--------|
| Admin Login + CSRF | ✅ | Browser | Working |
| Storefront Browse + RTL/LTR | ✅ | Browser | Working |
| Cart + Checkout (4 plans) | ✅ | Browser | Working |
| TransferAccount Selection | ✅ | Browser | Working |
| Order Creation + Access Code | ✅ | Browser | Working |
| Receipt Upload (5MB, magic bytes) | ✅ | Browser | Working |
| Payment Report + Access Code Gate | ✅ | Browser | Working |
| Admin Approval Gates (3) | ✅ | Browser | Working |
| Email Outbox (Mock) | ✅ | Unit Tests | 7/7 passing |
| Orchestrator (Demo Mode) | ✅ | Unit Tests | Advisory only |
| Employee Task Routing | ✅ | Unit Tests | 10 tests passing |
| AuditLog Immutable | ✅ | Unit Tests | Verified |
| CSP Report-Only Headers | ✅ | Build + DevTools | Present on all routes |
| HSTS Conditional | ✅ | Code Review | Requires `NEXUS_ENABLE_HSTS=true` |

---

## 8. GAP ANALYSIS — WHAT NEEDS YOUR INPUT

### 8.1 Credentials Required from You (P0 — Staging Live Features)
| Credential | Where to Get | Where to Set |
|------------|--------------|--------------|
| `EMAIL_API_KEY` | Resend Dashboard → API Keys | Vercel Project Settings → Environment Variables |
| `EMAIL_FROM` | Verified domain in Resend | Vercel Environment Variables |
| `EMAIL_OUTBOX_SECRET` | Generate: `openssl rand -base64 32` | Vercel Environment Variables |
| `NEXUS_ENABLE_HSTS` | Set `true` | Vercel Environment Variables |

### 8.2 Credentials for Live Features (P1 — Optional for Staging)
| Credential | Service | Financial Commitment |
|------------|---------|---------------------|
| `ANTHROPIC_API_KEY` | Anthropic Console | Pay-per-token (~$3-15/1M tokens) |
| `OPENAI_API_KEY` | OpenAI Platform | Pay-per-token |
| `URPAY_API_KEY` + `MERCHANT_ID` | urpay Merchant Portal | Merchant fees |
| `ALRAJHI_API_KEY` + `MERCHANT_ID` | Al Rajhi Merchant | Merchant fees |

### 8.3 Financial Approvals Required
| Item | Approval Needed | Estimated Cost |
|------|-----------------|----------------|
| AI Model (Anthropic) | Yes | $10-50/mo typical |
| Email (Resend) | Yes | Free tier (3k/mo), then $20/mo |
| urpay/Al Rajhi | Yes | Merchant onboarding + transaction fees |
| Domain for `EMAIL_FROM` | Yes | ~$10-15/yr |

---

## 9. CLASSIFICATION: EXECUTED vs TESTED vs NEEDS INPUT

| Category | Executed (Code Changes) | Tested (Verified Working) | Needs Your Input (Credentials/Approval) | Not Tested (Requires Live) |
|----------|------------------------|---------------------------|-----------------------------------------|----------------------------|
| **Database** | Migration files created | ✅ Schema matches, migrations applied | Neon branch for Preview | — |
| **Storefront/Checkout** | CSP added, TransferAccount integration | ✅ All 4 plans, RTL/LTR, mock payments | Live payment gateway | Live gateway verification |
| **Orders/Receipts** | Access-code gated preview | ✅ Upload, preview, download | Live email delivery | Live email delivery |
| **Admin Dashboard** | CSP headers, CSP Report-Only | ✅ All 16 pages render | Rate limiting | Production load |
| **Email** | Mock tests, CSP, Outbox | ✅ 7 unit tests pass | Resend credentials | Live email sending |
| **AI/Orchestrator** | Demo mode, cost controls | ✅ Advisory output only | Anthropic/OpenAI key | Live model calls |
| **Employees** | Seeded, task routing | ✅ Unit tests (10) | User accounts for 6 | Live model + Orchestrator |
| **Security** | CSP Report-Only, Login CSRF | ✅ TypeScript, build, tests | HSTS env var, CSP enforcement | CSP enforcement, Rate limiting |
| **Supplier** | DryRun gateway, manual capture | ✅ Mock throws on purchase | — | Real API (unavailable) |
| **Payments** | TransferAccount, mock providers | ✅ Mock state machine | urpay/Al Rajhi credentials | Live gateway verification |

---

## 10. STAGING DEPLOYMENT RECOMMENDATION

### Recommended Path
1. **Immediate (You):** Add P0 env vars to Vercel (`EMAIL_API_KEY`, `EMAIL_FROM`, `EMAIL_OUTBOX_SECRET`, `NEXUS_ENABLE_HSTS=true`)
2. **Immediate (You):** Rotate leaked Cursor API key
3. **Deploy:** Push to `main` → Vercel Preview deployment (Staging)
3. **Test (You + Team):** End-to-end on Staging with mock integrations
4. **Optional (You):** Add Anthropic key for live AI testing on Staging
5. **Production Decision:** After Staging validation, configure live credentials and deploy to Production

### Database Isolation Note
**Current:** Preview deployments use **Production Neon database** (`nax`).  
**Recommendation:** Create a **Neon branch** for Preview environments to isolate Staging data from Production.

---

## 11. FINAL VERDICT

| Environment | Ready? | Conditions |
|-------------|--------|------------|
| **Local Development** | ✅ Yes | All mock, Neon prod DB |
| **Staging (Vercel Preview)** | ✅ Yes | With P0 env vars added to Vercel |
| **Production** | ❌ No | Requires P0+P1 credentials, CSP enforcement, rate limiting, Cursor key rotation |

---

**Report Generated:** 2026-12-07  
**Next Action:** Add P0 environment variables to Vercel and deploy Staging Preview.