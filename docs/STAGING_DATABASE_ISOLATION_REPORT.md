# STAGING DATABASE ISOLATION REPORT — NAX AI AGENT COMPANY

**Date:** 2026-12-07  
**Status:** Analysis Complete — No Changes Executed (Awaiting Approval)

---

## 1. EXECUTIVE SUMMARY

**Current State:** Production and Staging (Vercel Preview) share the **same Neon database** (`nax` on `ep-autumn-darkness-bdu78y6m-pooler.c-8.us-east-2.aws.neon.tech`).

**Risk:** Preview deployments execute against Production data. Any Cron jobs, Email Outbox runs, or background tasks in Preview will affect Production records.

**Required Action:** Create a Neon Branch (`nax-staging`) and configure Vercel to use it for Preview deployments.

---

## 2. CURRENT VERCEL CONFIGURATION

| Setting | Value |
|---------|-------|
| **Project ID** | `prj_dZM3FLUr7a2na16SDq9grc29POuP` |
| **Organization** | `team_fghnTrAae8FtrfPsosoh8IFc` |
| **Project Name** | `nax` |
| **Git Branch (Production)** | `main` |
| **Preview Deployments** | Enabled on push to `main` |
| **Build Command** | `prisma generate && next build --webpack` |

### 2.1 Environment Variables in Vercel (Current)

| Variable | Production | Preview (Inherited) |
|----------|------------|---------------------|
| `DATABASE_URL` | Neon `nax` (pooled) | Same as Production |
| `DIRECT_URL` | Neon `nax` (direct) | Same as Production |
| `SESSION_SECRET` | Set | Same as Production |
| `EMAIL_API_KEY` | Not set | Not set |
| `EMAIL_FROM` | Not set | Not set |
| `EMAIL_OUTBOX_SECRET` | Not set | Not set |
| `NEXUS_ENABLE_HSTS` | Not set | Not set |
| `EMAIL_API_KEY` | Not set | Not set |

**Critical Issue:** Preview deployments inherit **all Production environment variables**, including database connections. No isolation exists.

---

## 3. NEON DATABASE ANALYSIS

### 3.1 Production Database
- **Host (Pooled):** `ep-autumn-darkness-bdu78y6m-pooler.c-8.us-east-2.aws.neon.tech`
- **Host (Direct):** `ep-autumn-darkness-bdu78y6m.c-8.us-east-2.aws.neon.tech`
- **Database:** `nax`
- **User:** `nax_owner`
- **Region:** `us-east-2`
- **PostgreSQL:** 16.16
- **Migrations Applied:** 4 (baseline, product_terms, order_email_notice, subscription_sale)

### 3.2 Neon Branching Capability
Neon supports **instant branching** (copy-on-write) at the storage layer:
- Branches are isolated — writes to branch don't affect parent
- Branches share storage with parent until modified (cost-efficient)
- Branch creation is instantaneous
- Each branch gets its own connection endpoints (pooled + direct)

### 3.3 Required Branch: `nax-staging`
| Property | Value |
|----------|-------|
| **Branch Name** | `nax-staging` |
| **Parent** | `main` (production branch) |
| **Database Name** | `nax` (same logical name, isolated storage) |
| **Pooled Endpoint** | `ep-...-pooler.c-8.us-east-2.aws.neon.tech` (different host) |
| **Direct Endpoint** | `ep-...c-8.us-east-2.aws.neon.tech` (different host) |

---

## 4. ISOLATION PLAN

### 4.1 Neon Branch Creation (Requires Approval)
```bash
# Via Neon Console or CLI:
# 1. Go to Neon Console → Project nax → Branches
# 2. Create branch "nax-staging" from "main"
# 3. Note the new connection strings (pooled + direct)
```

### 4.2 Vercel Environment Variable Configuration

| Variable | Production Environment | Preview Environment |
|----------|------------------------|---------------------|
| `DATABASE_URL` | `postgresql://nax_owner:...@ep-autumn-darkness-...pooler.../nax` | `postgresql://nax_owner:...@ep-<staging>-pooler.../nax` |
| `DIRECT_URL` | `postgresql://nax_owner:...@ep-autumn-darkness-.../nax` | `postgresql://nax_owner:...@ep-<staging>.../nax` |
| `SESSION_SECRET` | Current value | **New unique value** (generate: `openssl rand -base64 48`) |
| `EMAIL_API_KEY` | Resend key | Resend key (or test key) |
| `EMAIL_FROM` | `notices@nax.ai` | `notices-staging@nax.ai` (or same) |
| `EMAIL_OUTBOX_SECRET` | Strong secret | **Different secret** |
| `NEXUS_ENABLE_HSTS` | `true` | `true` |
| `EMAIL_TEST_API_KEY` | Test key | Test key |

**Key Principle:** Each environment gets its own unique secrets. No sharing.

### 4.3 Vercel Settings Changes
1. **Production Environment:** Connect to `main` branch, set Production variables
2. **Preview Environment:** Set to use `nax-staging` Neon branch variables
3. **Disable Preview for Production Branch:** Only deploy Preview from feature branches (optional, but recommended)

---

## 5. CRON JOBS & BACKGROUND JOBS ISOLATION

### 5.1 Current Cron/Background Jobs
| Job | Route | Trigger | Current Risk |
|-----|-------|---------|--------------|
| **Email Outbox** | `GET /api/internal/email-outbox` | Vercel Cron / External Scheduler | **HIGH** — Preview would process Production emails |
| **Orchestrator** | `POST /api/agents/orchestrate` | Manual / Internal | **MEDIUM** — Preview would run agents on Production data |
| **Reconciliation** | `POST /api/payments/reconcile` | Manual | **LOW** — Manual only |

### 5.2 Isolation Strategy
| Job | Isolation Method |
|-----|------------------|
| **Email Outbox** | `EMAIL_OUTBOX_SECRET` differs per environment → Preview returns 503/401 |
| **Orchestrator** | `orchestratorEnabled` setting in DB → Preview DB has `false` by default |
| **All Admin APIs** | Different `SESSION_SECRET` → Preview sessions invalid in Production |
| **Webhook Endpoints** | Different URLs (Preview vs Production) |

### 5.3 Vercel Cron Configuration
```json
// vercel.json (to be created)
{
  "crons": [
    {
      "path": "/api/internal/email-outbox",
      "schedule": "*/5 * * * *"
    }
  ]
}
```
**Important:** Cron only runs on **Production deployment**, not Preview deployments.

---

## 6. GIT BRANCH STRATEGY

### 6.1 Current State
- **Single Branch:** `main` (only branch)
- **No Remote:** Local repository only (`git remote -v` empty)
- **Production Deploy:** Vercel linked to `main`

### 6.2 Recommended Branch Structure
| Branch | Purpose | Vercel Deployment |
|--------|---------|-------------------|
| `main` | Production-ready code | Production (manual) |
| `staging` | Staging-ready code | Preview (auto) |
| `develop` / feature/* | Development | Preview (auto) |

### 6.3 Required Git Changes
```bash
# Create staging branch
git checkout -b staging
git push origin staging

# Configure Vercel:
# - Production: main branch → Production env vars
# - Preview: staging branch + feature branches → Preview env vars
```

---

## 7. FILES REQUIRING MODIFICATION

| File | Change Required | Reason |
|------|-----------------|--------|
| `.env.example` | Add comments about Staging/Production separation | Documentation |
| `vercel.json` (new) | Add Cron configuration for Production only | Cron isolation |
| `next.config.ts` | No change needed — already uses `process.env` | Already dynamic |
| `src/lib/security-headers.ts` | Already reads `NEXUS_ENABLE_HSTS` | Already dynamic |
| `.github/workflows/` (new) | Optional: CI pipeline for Staging branch | Automation |

---

## 8. VERIFICATION CHECKLIST (Post-Isolation)

| Check | Method | Expected Result |
|-------|--------|-----------------|
| **Preview DB is isolated** | `npx prisma db pull` on Preview URL | Shows `nax` schema, different data |
| **Preview DB empty of prod data** | Query `Order` table on Preview | 0 rows (or only test data) |
| **Cron doesn't run on Preview** | Check Vercel Cron logs | Only Production deployment has Cron |
| **Email Outbox blocked on Preview** | Call `GET /api/internal/email-outbox` with wrong secret | Returns 401/503 |
| **Orchestrator disabled on Preview** | Check `ai.orchestrator_enabled` in Preview DB | `false` |
| **Sessions don't cross environments** | Login to Production, then Preview | Separate logins required |
| **No data leakage** | Create order on Preview, check Production | Production unchanged |

---

## 9. RISKS & MITIGATIONS

| Risk | Severity | Mitigation |
|------|----------|------------|
| **Accidental Preview → Production write** | CRITICAL | Separate DB branches; different secrets |
| **Vercel Cron runs on Preview** | HIGH | Cron only on Production deployment |
| **Email Outbox processes Prod emails from Preview** | HIGH | Different `EMAIL_OUTBOX_SECRET` → 401 |
| **Orchestrator acts on Prod data** | MEDIUM | `orchestratorEnabled=false` in Staging DB |
| **Session hijack across envs** | MEDIUM | Different `SESSION_SECRET` per env |
| **Migration drift** | LOW | Both branches from same parent; migrations applied to both |

---

## 10. EXECUTION SEQUENCE (Requires Approval)

### Phase 1: Neon Branch (You + Neon Console)
1. Create `nax-staging` branch from `main` in Neon Console
2. Copy new pooled + direct connection strings

### Phase 2: Vercel Configuration (You + Vercel Dashboard)
1. Add **Preview Environment Variables** (using Staging Neon branch)
2. Add **Production Environment Variables** (current Neon main branch)
3. Generate new `SESSION_SECRET` for Preview
4. Generate new `EMAIL_OUTBOX_SECRET` for Preview
5. Set `NEXUS_ENABLE_HSTS=true` for both

### Phase 3: Git & Vercel Link (You)
1. Create `staging` branch: `git checkout -b staging && git push origin staging`
2. In Vercel: Set Preview to deploy from `staging` branch
6. Set Production to deploy from `main` branch (manual)

### Phase 4: Verification (Automated + Manual)
1. Deploy Preview (push to `staging`)
2. Run verification checklist (Section 8)
3. Confirm zero data leakage

### Phase 5: Production Deploy (Manual Approval)
1. Merge `staging` → `main`
2. Vercel Production deploy (manual trigger)
3. Verify Production health

---

## 11. ENVIRONMENT VARIABLE MATRIX

| Variable | Production | Preview (Staging) | Local Dev |
|----------|------------|-------------------|-----------|
| `DATABASE_URL` | Neon main (pooled) | Neon staging (pooled) | Neon main (pooled) |
| `DIRECT_URL` | Neon main (direct) | Neon staging (direct) | Neon main (direct) |
| `SESSION_SECRET` | `B6p43PWoh...` | **NEW: `openssl rand -base64 48`** | Same as Prod |
| `EMAIL_API_KEY` | Resend Prod Key | Resend Test Key / Prod Key | Not set |
| `EMAIL_FROM` | `notices@nax.ai` | `notices-staging@nax.ai` | Not set |
| `EMAIL_OUTBOX_SECRET` | **Prod Secret** | **NEW: `openssl rand -base64 32`** | Not set |
| `NEXUS_ENABLE_HSTS` | `true` | `true` | `false` |
| `EMAIL_TEST_API_KEY` | Test Key | Test Key | Not set |

---

## 12. CONCLUSION

**Current State:** Preview deployments share Production database — **unsafe for Staging**.

**Required:** Neon Branch creation + Vercel environment separation.

**No Code Changes Needed:** Application already reads all config from environment variables.

**Approval Required:** Neon Branch creation (you), Vercel environment configuration (you), Git branch push (you).

**Estimated Effort:** 30 minutes for setup, 15 minutes verification.

**Next Step:** You create `nax-staging` branch in Neon Console, then configure Vercel environments. I'll assist with verification after deployment.

---

**Report Generated:** 2026-12-07  
**Status:** Awaiting your approval to create Neon Branch and configure Vercel environments.