# Migration Execution Plan for Staging Database

**Date:** 2026-12-09
**Status:** Plan Only — No Execution Performed
**Target:** Isolated Neon Branch `nax-staging` (not yet created)

---

## 1. Pre-Execution Verification Checklist

Before executing ANY migration, positively verify:

| Check | Command | Expected Result |
|-------|---------|-----------------|
| Target branch exists | Neon Console → Project → Branches | `nax-staging` branch visible, parent = `main` |
| Connection strings differ | Compare endpoints | Pooled: `ep-<staging>-pooler...` ≠ Production; Direct: `ep-<staging>...` ≠ Production |
| Preview env vars set | Vercel Dashboard → Project → Settings → Environment Variables | `DATABASE_URL` and `DIRECT_URL` point to Staging branch |
| `NAX_ENABLE_STAGING_INTEGRATIONS` | Vercel Preview env vars | **NOT set** (defaults to mock integrations) |
| `NAX_ENV` | Vercel Preview env vars | Set to `staging` |
| `SESSION_SECRET` | Vercel Preview env vars | Unique value, different from Production |
| `EMAIL_OUTBOX_SECRET` | Vercel Preview env vars | Unique value, different from Production |

**❌ DO NOT EXECUTE MIGRATIONS** until ALL checks above are verified.

---

## 2. Migration Sequence

The 4 migrations must be applied in exact order:

| Order | Migration | Description | Risk |
|-------|-----------|-------------|------|
| 1 | `20261129120000_postgresql_baseline` | Full schema baseline (39 tables) | **HIGH** — Creates all tables; must target empty DB |
| 2 | `20261129220000_product_subscription_terms` | Adds `durationDays`, `maxConcurrentSessions` to Product | **LOW** — Additive only; Product table empty |
| 3 | `20261130190000_order_email_notice` | Creates `OrderEmailNotice` table | **LOW** — New table only; no data dependencies |
| 4 | `20261204190000_subscription_sale` | Creates `TransferAccount`, `SubscriptionHandoff`, adds `transferAccountId` to Payment | **LOW** — Additive only; new tables + nullable column |

---

## 3. Execution Commands (For Verified Environment Only)

### Option A: Using Prisma CLI (Recommended)

```bash
# 1. Verify target database is empty and correct
npx prisma db pull --preview-feature --schema=prisma/schema.prisma

# 2. Apply migrations in sequence (from project root)
npx prisma migrate deploy --schema=prisma/schema.prisma

# 3. Verify all migrations applied
npx prisma migrate status --schema=prisma/schema.prisma
```

### Option B: Individual Migration Execution (If Needed)

```bash
# Apply each migration individually
npx prisma migrate resolve --applied 20261129120000_postgresql_baseline
npx prisma migrate resolve --applied 2061129220000_product_subscription_terms
npx prisma migrate resolve --applied 20261130190000_order_email_notice
npx prisma migrate resolve --applied 20261204190000_subscription_sale
```

**⚠️ Never use `--force` or `--skip-generate` without explicit approval.**

---

## 4. Post-Execution Verification

| Check | Command | Expected |
|-------|---------|----------|
| Schema matches | `npx prisma db pull` | All 42 models present |
| Migration history | `npx prisma migrate status` | All 4 marked "Applied" |
| No drift | `npx prisma migrate diff --from-migrations prisma/migrations --to-schema-datamodel prisma/schema.prisma` | No output (empty diff) |
| Data isolation | Query `Order` table | 0 rows (fresh branch) |

---

## 5. Seed Data (Optional — After Migration Verification)

```bash
# Seed the database (if needed for testing)
npx tsx prisma/seed.ts
npx tsx prisma/seed-storefront.ts
```

---

## 6. Rollback Plan

| Scenario | Action |
|----------|--------|
| Migration fails mid-sequence | Neon branch is isolated — delete `nax-staging` branch and recreate from `main` |
| Schema drift detected | `npx prisma migrate diff` to identify; manual correction or branch reset |
| Wrong database targeted | **IMMEDIATELY STOP** — verify DATABASE_URL before any command |

---

## 7. Critical Safety Rules

1. **Never run against Production** — Verify DATABASE_URL points to `nax-staging` endpoint
2. **Never use `--force`** — Let migration fail rather than force
3. **Verify branch isolation** — Neon branches are copy-on-write; confirm separate endpoint
4. **No Preview cron until verified** — Cron only on Production deployment (see vercel.json)
5. **Unique secrets per environment** — SESSION_SECRET, EMAIL_OUTBOX_SECRET must differ

---

## 8. Approval Required

This plan requires explicit approval before execution:

- [ ] Neon branch `nax-staging` created and verified
- [ ] Vercel Preview env vars configured with Staging branch connection strings
- [ ] `NAX_ENV=staging` set in Vercel Preview
- [ ] `NAX_ENABLE_STAGING_INTEGRATIONS` **NOT** set in Preview
- [ ] Unique `SESSION_SECRET` and `EMAIL_OUTBOX_SECRET` for Preview
- [ ] Migration execution approved

**Next Step:** Complete infrastructure setup (Neon branch + Vercel config), then return for migration execution approval.