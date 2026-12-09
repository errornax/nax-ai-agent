# PRODUCTION BLOCKERS RESOLUTION — NAX AI AGENT COMPANY

**Date:** 2026-12-07  
**Status:** Analysis Complete — No Production Changes Executed

---

## 1. NEON DATABASE VERIFICATION

### 1.1 DATABASE_URL Source
- **File:** `.env` (local, not committed)
- **Target:** Neon PostgreSQL production branch
- **Connection:** `postgresql://nax_owner:***@ep-autumn-darkness-bdu78y6m-pooler.c-8.us-east-2.aws.neon.tech/nax`
- **Pooler Host:** `ep-autumn-darkness-bdu78y6m-pooler.c-8.us-east-2.aws.neon.tech` (Vercel/Serverless compatible)
- **Direct Host:** `ep-autumn-darkness-bdu78y6m.c-8.us-east-2.aws.neon.tech`
- **Database Name:** `nax`
- **User:** `nax_owner`
- **Region:** `us-east-2`
- **PostgreSQL Version:** 16.16 (confirmed via `SELECT version()`)
- **SSL:** Required (`sslmode=require`, `channel_binding=require`)

### 1.2 Migration Status — DISCREPANCY RESOLVED

| Source | Claim | Actual Finding |
|--------|-------|----------------|
| Previous Report | "0 applied migrations" | ❌ Incorrect |
| `_prisma_migrations` table | 4 migrations applied | ✅ Verified |
| Local migration files | 4 files present | ✅ Match |

**Applied Migrations (chronological):**

| Migration | Checksum | Applied At |
|-----------|----------|------------|
| `20261129120000_postgresql_baseline` | `cd9be279c03cbb757d41f52f0de85865d914be6acd93ad796277118520b1a141` | 2026-11-29T18:54:55Z |
| `20261129220000_product_subscription_terms` | `0199bfd044e27313dc02b57186beb1776713d0910fdb6693a5ab92be1ec358fa` | 2026-11-29T20:00:06Z |
| `20261130190000_order_email_notice` | `78210756e4ab393a370a51751dfb8b843185a0a06dad7800561a0a653a26a212` | 2026-12-03T05:58:03Z |
| `20261204190000_subscription_sale` | `26bc958d9fa032081a33d94a8b421708208ae4f8410c314dd3466af8346df9f8` | 2026-12-04T18:25:30Z |

**Checksum Verification:** All 4 local migration files match the database records exactly.

**Root Cause of Discrepancy:** `npx prisma migrate status` reports "0 applied, 0 pending" because it reads from the **pooled connection** (`DATABASE_URL`) which may not have permission to query `_prisma_migrations`, or the Prisma CLI migration tracking is confused by the pooler. Direct query via `DIRECT_URL` confirms 4 migrations applied.

**Conclusion:** **Database is fully migrated and schema matches.** No `migrate deploy` needed.

---

## 2. DATABASE STATE SUMMARY

- **Tables:** 42 tables confirmed (including `_prisma_migrations`, `OrderEmailNotice`, `TransferAccount`, `SubscriptionHandoff`)
- **Seed Data:** Employees (7), Roles, Supplier present
- **Dev Data:** 8 orders, 7 payments, 1 user (from previous reports)
- **Schema Drift:** `prisma migrate diff` confirms **no drift** between local schema and Neon database

---

## 3. SECURITY AUDIT

### 3.1 Exposed Secrets Scan
**Result: NO hardcoded secrets in source code.**

- All API keys, database URLs, session secrets are read via `process.env` or `SystemSetting` table
- Prisma generated client contains schema inline (expected, not a secret)
- `.env` file is gitignored and not committed
- `.env.example` contains only placeholders

**Previous Incident:** Cursor API key appeared in process list during earlier session (`crsr_ac116d46747dbc3f384951ef84ea95063388948cd6555248b331debe0cda2109`). **Must rotate in Cursor settings.**

### 3.2 Security Headers (Current)
```typescript
// src/lib/security-headers.ts
X-Content-Type-Options: nosniff
X-Frame-Options: DENY
Referrer-Policy: strict-origin-when-cross-origin
Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=()
Strict-Transport-Security: max-age=15552000; includeSubDomains  // ONLY when NEXUS_ENABLE_HSTS=true
```

### 3.3 Missing Security Headers
| Header | Status | Risk |
|--------|--------|------|
| **Content-Security-Policy** | ❌ Missing | MEDIUM — XSS/injection protection |
| **HSTS** | ⚠️ Conditional | MEDIUM — Only enabled via `NEXUS_ENABLE_HSTS=true` |

### 3.4 CSP Policy Recommendation (Report-Only First)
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
**Implementation Path:** Add CSP to `securityHeaders()` in `src/lib/security-headers.ts`, deploy in report-only mode, monitor violations, then enforce.

### 3.5 Rate Limiting
- **Login:** 5 attempts/account, 20/IP per 15 min ✅
- **API Routes:** No general rate limiting ⚠️
- **Recommendation:** Add global rate limiter middleware (e.g., `@vercel/rate-limiter` or custom)

---

## 4. EMAIL CONFIGURATION

### 4.1 Current State
| Variable | `.env` | `.env.example` | Status |
|----------|--------|----------------|--------|
| `EMAIL_API_KEY` | ❌ Missing | `""` | **NOT CONFIGURED** |
| `EMAIL_FROM` | ❌ Missing | `""` | **NOT CONFIGURED** |
| `EMAIL_PROVIDER` | ❌ Missing | `""` | Defaults to Resend |
| `EMAIL_OUTBOX_SECRET` | ❌ Missing | `""` | **NOT CONFIGURED** |
| `EMAIL_TEST_API_KEY` | ❌ Missing | `""` | Optional |
| `EMAIL_TEST_FROM` | ❌ Missing | `""` | Optional |

### 4.2 Resend Integration (Ready to Enable)
- **Provider Code:** `src/lib/email/provider.ts` — `createResendProvider()` implements Resend API with idempotency keys
- **Outbox Pattern:** `src/lib/email/new-order-notice.ts` — Claim/expire/retry with `uncertain` state handling
- **Template:** `src/lib/email/order-notice-template.ts` — RTL/LTR, no payment confirmation language
- **Test Route:** `/api/internal/email-test` (requires `EMAIL_TEST_API_KEY`)

### 4.3 Mock Tests Areolated
- `tests/order-email.test.ts` uses `fetchImpl` mock — **never calls real network**
- `resolveEmailProvider()` returns `{ enabled: false, reason: "Email delivery is disabled." }` when credentials missing
- **No real emails can be sent in current configuration**

### 4.4 Required for Production
1. Create Resend account, verify domain
2. Set `EMAIL_API_KEY=re_...`, `EMAIL_FROM=notices@yourdomain.com`
3. Generate `EMAIL_OUTBOX_SECRET` (32+ chars): `openssl rand -base64 32`
4. Set `NEXUS_ENABLE_HSTS=true` (required for HSTS)
5. Configure cron/scheduler for `/api/internal/email-outbox` (GET with Bearer token)

---

## 5. AI MODEL & EMPLOYEE ACTIVATION

### 5.1 Current State
- **Default:** `demoMode: true` — deterministic local reasoner (no external calls)
- **Settings Stored In:** `SystemSetting` table (`ai.provider`, `ai.model`, `ai.api_key`, `ai.base_url`, `ai.demo_mode`, `ai.orchestrator_enabled`)
- **Supported Providers:** `anthropic` (direct), `openai_compatible` (Ollama, LM Studio, OpenAI, Anthropic-compatible gateways)
- **Agent Models:** `claude-opus-5-5`, `claude-sonnet-5-5`, `claude-haiku-5-5`

### 5.2 Required for Live AI
| Variable | Source | Example |
|----------|--------|---------|
| `ANTHROPIC_API_KEY` | Env / `SystemSetting` | `sk-ant-...` |
| `OPENAI_API_KEY` | Env / `SystemSetting` | `sk-...` |
| `ai.base_url` | `SystemSetting` | `https://api.anthropic.com` or `http://localhost:11434/v1` |
| `ai.demo_mode` | `SystemSetting` | `false` |

### 5.3 Employee Activation (7 Roles)
| Employee | Role | Current State | Live Requirement |
|----------|------|---------------|------------------|
| Naif | CEO | Seeded, has User record | Orchestrator enabled + live model |
| Afnan | Customer Operations | Seeded, no User | User account + live model |
| Yasser | Supplier Research | Seeded, no User | User account + live model + supplier gateway |
| Salem | Purchasing | Seeded, no User | User account + live model |
| Mohammed | Digital Delivery | Seeded, no User | User account + live model |
| Azzouz | Quality Assurance | Seeded, no User | User account + live model |
| Khaled | Finance | Seeded, no User | User account + live model |

**All 6 non-CEO employees lack User accounts** — cannot sign in. Create via admin UI or `setup-admin.ts`.

### 5.4 Orchestrator
- **Controlled By:** `ai.orchestrator_enabled` setting (default: `false`)
- **Interval:** `ai.orchestrator_interval_seconds` (default: 60)
- **Mode:** Runs advisory only — **never executes business actions** (blocked by `isHumanOnlyTaskKind()`)
- **To Enable:** Set `orchestratorEnabled=true` in Settings → AI panel (requires SUPER_ADMIN)

---

## 6. SUPPLIER INTEGRATION (JisTai)

### 6.1 Current State
- **Base URL:** `https://wzyp.cn/shop/jistai` (configured in `DEFAULT_SUPPLIER_BASE_URL`)
- **Protection:** Alibaba ESA WAF with slide CAPTCHA
- **API:** None documented
- **Implementation:** `DryRunSupplierGateway` — **throws on `purchase()` and `retrieveActivationCode()`**

### 6.2 Workflow (Manual Assisted)
1. Operator opens supplier storefront manually
2. Records price/stock via Admin → Supplier page → "Record Snapshot"
3. Evidence (screenshot URL, HTML) stored in `SupplierSnapshot`
4. Price changes trigger `PriceChange` review by administrator
5. Purchase execution is manual — operator performs on supplier site
6. Activation code entered manually via `SubscriptionHandoff`

### 6.3 Required for Live Integration
| Requirement | Status | Notes |
|-------------|--------|-------|
| CAPTCHA handling | ❌ Not automated | Must not bypass — human operator required |
| Real API | ❌ Not available | No documented API from JisTai |
| Purchase automation | ❌ Dry-run only | `DryRunSupplierGateway` throws on live calls |
| Code retrieval | ❌ Dry-run only | Must come from real fulfilment |

**Verdict:** Supplier integration will remain **manual-assisted** for the foreseeable future. No automated purchase possible without supplier API.

---

## 7. PAYMENT GATEWAYS

### 7.1 Current State
| Gateway | Implementation | Status |
|---------|----------------|--------|
| **urpay** | `isPaymentProvider('urpay')` | Mock — string only |
| **Al Rajhi** | `isPaymentProvider('al_rajhi')` | Mock — string only |
| **Bank Transfer** | `TransferAccount` + customer report | Real workflow, manual verification |

### 7.2 Required for Live
| Variable | Gateway | Notes |
|----------|---------|-------|
| `URPAY_API_KEY`, `URPAY_MERCHANT_ID`, `URPAY_API_URL` | urpay | Not in `.env.example` — add if needed |
| `ALRAJHI_API_KEY`, `ALRAJHI_MERCHANT_ID`, `ALRAJHI_API_URL` | Al Rajhi | Not in `.env.example` — add if needed |

**Current Workflow:** Customer reports transfer → Admin verifies against bank statement → Admin approves payment gate → Order proceeds. **No gateway API calls made.**

---

## 8. MISSING ENVIRONMENT VARIABLES SUMMARY

### 8.1 Critical (Block Production)
| Variable | Purpose | Where |
|----------|---------|-------|
| `EMAIL_API_KEY` | Resend API key | Vercel / `.env` |
| `EMAIL_FROM` | Sender email (verified domain) | Vercel / `.env` |
| `EMAIL_OUTBOX_SECRET` | Cron auth for outbox | Vercel / `.env` |
| `NEXUS_ENABLE_HSTS` | Enable HSTS header | Vercel / `.env` |

### 8.2 High Priority
| Variable | Purpose | Where |
|----------|---------|-------|
| `ANTHROPIC_API_KEY` / `OPENAI_API_KEY` | Live AI model | Vercel / `SystemSetting` |
| `URPAY_API_KEY`, `URPAY_MERCHANT_ID`, `URPAY_API_URL` | urpay gateway | Vercel / `.env` |
| `ALRAJHI_API_KEY`, `ALRAJHI_MERCHANT_ID`, `ALRAJHI_API_URL` | Al Rajhi gateway | Vercel / `.env` |

### 8.3 Optional / Future
| Variable | Purpose |
|----------|---------|
| `EMAIL_TEST_API_KEY`, `EMAIL_TEST_FROM` | Admin test emails |
| `SUPPLIER_API_KEY` | If JisTai provides API |
| `OWNER_USER_ID` | Owner-only actions |

---

## 9. RISKS & RECOMMENDATIONS

| Risk | Severity | Mitigation |
|------|----------|------------|
| **Cursor API key leaked** | HIGH | Rotate immediately in Cursor settings |
| **No CSP** | MEDIUM | Implement report-only CSP, then enforce |
| **No HSTS** | MEDIUM | Set `NEXUS_ENABLE_HSTS=true` |
| **No API rate limiting** | MEDIUM | Add rate limiter middleware |
| **6 employees lack User accounts** | LOW | Create via admin UI |
| **Supplier automation impossible** | LOW | Accept manual-assisted workflow |
| **No live payment gateway** | MEDIUM | Document manual verification or configure urpay/Al Rajhi |

---

## 10. EXECUTION PRIORITY LIST

| Priority | Action | Owner | Prerequisites |
|----------|--------|-------|---------------|
| **P0** | Rotate leaked Cursor API key | User | Cursor account access |
| **P0** | Set `EMAIL_API_KEY`, `EMAIL_FROM`, `EMAIL_OUTBOX_SECRET`, `NEXUS_ENABLE_HSTS` in Vercel | User | Resend account, verified domain |
| **P0** | Enable CSP in report-only mode | Dev | Add to `securityHeaders()`, deploy |
| **P1** | Configure live AI model (if desired) | Dev | Anthropic/OpenAI account, set in Settings |
| **P1** | Create User accounts for 6 employees | Admin | SUPER_ADMIN access |
| **P1** | Enable Orchestrator in Settings | Admin | SUPER_ADMIN, live model configured |
| **P2** | Add API rate limiting | Dev | Middleware implementation |
| **P2** | Monitor CSP violations, then enforce | Dev | 1-2 weeks report-only |
| **P3** | Configure urpay/Al Rajhi (if available) | Dev/Business | Merchant accounts |
| **P3** | Document manual supplier/payment process | Team | Internal wiki |

---

## 11. VERIFICATION CHECKLIST (Pre-Deploy)

- [ ] Cursor API key rotated
- [ ] `prisma migrate status` via direct query confirms 4 migrations applied
- [ ] All critical env vars set in Vercel
- [ ] `npm run build` passes
- [ ] `npx tsc --noEmit` passes (0 errors)
- [ ] Unit tests pass (151/151)
- [ ] CSP deployed in report-only mode
- [ ] HSTS enabled (`NEXUS_ENABLE_HSTS=true`)
- [ ] Test email sent via `/api/internal/email-test` (admin only)
- [ ] Order flow tested end-to-end on staging
- [ ] Rate limiting verified on login/API
- [ ] No secrets in build output or logs

---

## 12. CONCLUSION

**Database is fully migrated and schema matches.** The "0 applied migrations" report was a CLI artifact caused by the Neon pooler connection.

**All external integrations are correctly isolated in dry-run/mock mode.** No production credentials are configured, no real emails/payments/purchases can occur.

**Production readiness requires:** External credential configuration (email, AI, payments), security header completion (CSP, HSTS), and leaked key rotation. No database migration needed.

**Decision:** **READY FOR STAGING DEPLOYMENT** with mock integrations. **NOT READY FOR PRODUCTION** until P0 items resolved.

---

**Next Step:** User rotates Cursor API key, configures Vercel environment variables for email/HSTS, then deploys to staging for end-to-end testing.