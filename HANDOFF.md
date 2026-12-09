# HANDOFF.md

**NEXUS AI CORPORATION** — project handoff.

Last updated: 28 November 2026

For the Cursor-specific workspace guide, see **`CURSOR_HANDOFF.md`**. This file is the
project-level handoff: what was done, what state the work is in, and what comes next.

---

## 1. Where things stand

A full audit of the project was completed on **27 November 2026**. It found 16 defects — one
critical, three high, five medium, seven low — and confirmed that the essential business workflow
runs end to end on an isolated database.

Four defects were authorised for repair and were fixed on **28 November 2026**:

| ID | Severity | What it was | Status |
| --- | --- | --- | --- |
| **D-13** | CRITICAL | Approving the payment gate advanced the order but never the payment, so `verifiedPayments` was structurally always 0 on the finance screen and in every export. | ✅ Fixed |
| **D-07** | HIGH | `prisma/seed-storefront.ts` imported the stale Postgres `@prisma/client`, so `npm run db:seed:storefront` failed outright. | ✅ Fixed |
| **D-02** | HIGH | `POST /api/auth/login` performed no CSRF validation — a login CSRF vulnerability. | ✅ Fixed |
| **D-10** | HIGH | `enqueueTask` accepted a `kind` but never persisted it; the orchestrator mis-routed work by guessing from the title. | ✅ Fixed |

**D-04** (no `prisma/migrations` directory) was resolved as a side effect, because the D-10 fix
required a migration and the schema history had to be coherent first.

Everything else is **still open** and is listed in `KNOWN_ISSUES.md`.

### The verdict has not changed

A fifth defect, **D-17**, was fixed later the same day. `checkDeliveryConditions` could report `satisfied: true` without a human delivery authorisation, and `prepareDelivery` queued the email on that flag. The authorisation is now required before preparation, dispatch and release. See `KNOWN_ISSUES.md`.

**The company is still PARTIAL.** Roughly 70% of the application is genuinely real: the workflow,
the state machines, the verification rules, the audit trail, the reports, the RBAC, the 3D office.
The integration layer is mock or demo — no live AI model, no live payment gateway, no live
supplier, no email provider. The four fixes removed a wrong business number, a broken catalogue
seed, a login CSRF hole and a mis-routing defect. They did not make the integration layer live.

---

## 2. The four fixes in detail

### D-02 — Login CSRF

`POST /api/auth/login` accepted a sign-in from any origin, so a hostile page could force a
visitor into an attacker-controlled session.

The fix requires **both** an `Origin`/`Host` match and a double-submit CSRF token
(`nexus_login_csrf` cookie, echoed in the `x-nexus-csrf` header). It reuses the cookie attributes
and the header name the application already used elsewhere, adds no dependency, and weakens no
existing protection.

**Files:** `src/modules/auth/login-csrf.ts` (new), `src/app/api/auth/login/route.ts`,
`src/components/auth/LoginForm.tsx`.

**Tests:** `tests/login-csrf.test.ts` — 8 tests, plus 7 live HTTP checks.

### D-13 — Payment approval and accounting

Approving the `payment_approval` gate advanced the order but never the payment. The payment never
reached `ADMIN_APPROVED`, and since `financialSummary` counts only `ADMIN_APPROVED` payments,
**`verifiedPayments` was structurally always 0** — a wrong number on the finance screen and in
every export.

`approvePaymentForOrder` now advances the payment inside the same `prisma.$transaction` as the
order. It never creates a payment record, refuses any payment that is not verified, walks the
legal transition route, writes its own audit entry, and is idempotent so a duplicate approval
cannot double the totals.

**File:** `src/lib/services/approval-service.ts`.

**Tests:** `tests/payment-approval.test.ts` — 9 tests.

### D-10 — Task kind persistence and routing

`enqueueTask` accepted a `kind` but never wrote it. The orchestrator inferred the kind from the
task's title with keyword rules, so a task titled *"Check the payment method accepted by the
supplier"* went to Finance instead of supplier research.

`Task.kind` is now a real column with a migration, the kind is persisted, and it is the only
thing routing uses. **The title heuristic was deleted, not demoted.**

Legacy tasks — those with no kind — are routed to the CEO, who plans and advises. They are not
silently assigned a kind they never had, and never guessed at from their title.

**Files:** `prisma/schema.prisma`, `prisma/migrations/20261128000000_add_task_kind/`,
`src/lib/services/task-service.ts`, `src/lib/services/orchestrator.ts`.

**Tests:** `tests/task-routing.test.ts` — 10 tests.

### D-07 — The storefront seed

`prisma/seed-storefront.ts` imported `@prisma/client`, which resolves to a stale *Postgres* client
in `node_modules` that rejects a `file:` URL. The documented `npm run db:seed:storefront` failed
outright and the catalogue could not be populated.

The one-line fix imports the project-local generated client. **The database provider was not
changed.** The seed is idempotent: run twice, it still produces exactly 4 products and 4
storefront entries, with no fabricated codes.

**File:** `prisma/seed-storefront.ts`.

---

## 3. Verification

Everything below was actually run and observed. Nothing is claimed that was not measured.

| Check | Result |
| --- | --- |
| `npx tsc --noEmit` | ✅ **0 errors** |
| `npx vitest run` | ✅ **148 passed, 0 failed** across 11 files |
| `npm run lint` | ⚠️ **Still fails** — ESLint is not installed (D-05, not authorised) |
| `npm run build` | ✅ "Compiled successfully" |
| `prisma migrate deploy` on a fresh database | ✅ Both migrations apply cleanly |
| `prisma migrate diff` | ✅ **"No difference detected"** — no schema drift |
| Legacy task preservation (upgrade path replayed) | ✅ The pre-upgrade task survives with `kind = NULL` |
| Task kind across a process restart | ✅ Written in one process, read back in another |
| `scripts/e2e-workflow.ts` | ✅ **36 audited steps**, order reaches `COMPLETED` |
| 12 hand-computed financial assertions | ✅ All pass |
| 17 admin + 8 storefront pages (real Chrome) | ✅ All render, 0 console errors |
| Arabic RTL / English LTR | ✅ `dir="rtl"`, `lang="ar"`, Arabic text renders |
| Dark / light mode | ✅ `light` ⇄ `dark` |
| 3D office | ✅ WebGL context acquired, 560×644 |
| 12 unauthenticated mutation endpoints | ✅ All refused |
| 7 live login-CSRF checks | ✅ All pass |
| `npm run db:seed:storefront` (twice) | ✅ 4 products, 4 storefront entries, no duplicates |
| The development database | ✅ **Unchanged** — 8 orders, 7 payments, 1 user |

### The number that proves D-13

Before:

```
total sales 100 SAR
verified payments 0 SAR      ← structurally always zero
```

After:

```
total sales 100 SAR
verified payments 100 SAR    ← correct
```

### The audit trail that proves D-13

```
payment.verified
approval.approve
payment.awaiting_admin_approval   ← new
payment.admin_approved             ← new
```

---

## 4. Files changed

### New

| File | Purpose |
| --- | --- |
| `src/modules/auth/login-csrf.ts` | The login CSRF token (D-02) |
| `prisma/migrations/20260101000000_baseline/migration.sql` | The schema baseline (D-04) |
| `prisma/migrations/20261128000000_add_task_kind/migration.sql` | `Task.kind` (D-10) |
| `prisma/migrations/migration_lock.toml` | The provider lock |
| `tests/payment-approval.test.ts` | 9 D-13 tests |
| `tests/task-routing.test.ts` | 10 D-10 tests |
| `tests/login-csrf.test.ts` | 8 D-02 tests |
| `scripts/vitest-global-setup.ts` | The isolated test database |
| `scripts/test-fixtures.ts` | The test administrator, without touching `.admin-credentials.txt` |
| `scripts/setup-test-db.ts` | The same setup, runnable by hand |
| `KNOWN_ISSUES.md` | The open-issue list |
| `HANDOFF.md` | This file |
| `CURSOR_HANDOFF.md` | The Cursor workspace guide |
| `.cursor/rules/nexus-project.mdc` | The Cursor project rules |
| `.cursor/rules/nexus-overview.mdc` | The always-on Cursor overview |

### Modified

| File | Change |
| --- | --- |
| `src/app/api/auth/login/route.ts` | The `GET` token endpoint and the `POST` CSRF gate (D-02) |
| `src/components/auth/LoginForm.tsx` | Sends the CSRF token (D-02) |
| `src/lib/services/approval-service.ts` | `approvePaymentForOrder` (D-13) |
| `src/lib/prisma.ts` | Re-exports the `Prisma` namespace type |
| `src/lib/services/task-service.ts` | Persists `kind`; adds `routeKindFor`, `isTaskKind`, `UNROUTED_TASK_KIND` (D-10) |
| `src/lib/services/orchestrator.ts` | Routes on the persisted kind; the title heuristic is deleted (D-10) |
| `prisma/schema.prisma` | `Task.kind String?` and its index (D-10) |
| `prisma/seed-storefront.ts` | The correct Prisma client import (D-07) |
| `vitest.config.ts` | The global setup, the test database URL, no file parallelism |
| `.gitignore` | The generated client, more secret patterns, the scratch directories |
| `docs/PROJECT_STATUS.md` | The milestones, the verification and the limitations |
| `FULL_AUDIT_REPORT.md` | Part II — the repair record |

**No existing file was deleted. No production data was modified. No real purchase, payment or
email was performed.**

---

## 5. The schema history

The project had no `prisma/migrations` directory at all — it was managed with `db push`. Because
the D-10 fix needed a migration, a baseline was added so the history is coherent:

| Migration | Purpose |
| --- | --- |
| `20260101000000_baseline` | The full schema as it was before 28 Nov 2026 |
| `20261128000000_add_task_kind` | Adds `Task.kind` and its index |

The baseline was marked as **resolved** against the existing development database rather than
replayed, because the data was already there. `prisma migrate diff` confirms the migrations and
the schema agree exactly.

**Use `prisma migrate deploy`, not `prisma migrate dev`.** The dev command wants to reset the
development database, because the baseline was resolved rather than replayed.

---

## 6. The test setup

The integration tests need a real database and must never touch the development one.

`scripts/vitest-global-setup.ts` runs before the suite: it deletes
`prisma/integration-test.db`, rebuilds it from the migrations, seeds the roster and the
catalogue, and creates a test administrator. `vitest.config.ts` then overrides `DATABASE_URL` for
the test workers, so the development database is unreachable from a test even by accident.

The test administrator is created by `scripts/test-fixtures.ts`, **not** by
`scripts/setup-admin.ts` — the latter writes to `.admin-credentials.txt` and would overwrite the
real administrator's credential file (defect D-15).

---

## 7. What is still open

See `KNOWN_ISSUES.md` for the full list with severities. The short version:

- **D-05** — ESLint is not installed. `npm run lint` has never run. This is why D-13 survived.
- **D-14** — clickjacking and content-type headers are set. Content-Security-Policy is not enforced. HSTS is off unless `NEXUS_ENABLE_HSTS=true`.
- **D-11, D-12** — no live supplier, no email provider. Delivery emails are queued, not sent.
- **D-06** — no order in the development database has ever been delivered.
- **D-03, D-01, D-08, D-11b, D-15, D-16** — the low-severity items.

**Blocked on credentials the project does not have:** a live AI model, a live payment gateway, a
live supplier account, an email provider.

---

## 8. The next milestone

**Make the delivery email actually send, and prove the workflow against a real order.**

It is the last gap in the customer-facing path — today a customer can pay and never receive their
activation code. The queue, the template and the audit trail all exist; only the provider is
missing.

Then, in order:

1. Configure the email provider and wire `sendEmail` into the dispatch path.
2. Prove it end to end against a real order, not a fixture.
3. Add the security headers (D-14) — `X-Frame-Options` matters most, on the approval screens.
4. Install ESLint and add a flat config (D-05).
5. Populate the ledger (D-06).

**Not next:** a live payment gateway, a live supplier client or a live AI model. Each needs
credentials the project does not have, and each adds a real-money risk surface.

---

## 9. Reference documents

| Document | What it is |
| --- | --- |
| `FULL_AUDIT_REPORT.md` | The full audit (sections A–L) and Part II, the repair record |
| `KNOWN_ISSUES.md` | Every open issue, most severe first, and what was fixed |
| `CURSOR_HANDOFF.md` | The architecture, the conventions and the Cursor workspace guide |
| `docs/PROJECT_STATUS.md` | The milestone status and the verification record |
| `docs/ARCHITECTURE.md` | The design decisions behind the code |
| `README.md` | The project overview |
| `.cursor/rules/` | The Cursor project rules, always applied |

---

## 10. Security handoff — 28 November 2026

The API security remediation is accepted provisionally. The office frontend and 3D work belong to Claude Code. The office tests and the office TypeScript errors are outside this handoff.

### Completed findings

- Unauthenticated calls to protected APIs returned HTTP 307 to `/login`. Middleware now returns **401** JSON for `/api/*`. Browser pages still redirect.
- A signed-in user without the required permission also received HTTP 307, because API routes used the page guard. Protected API routes now use `enforceApiPermission` and return **403** JSON. Pages still redirect.
- `POST /api/purchases/requests` accepted `purchases.view`, so a read-only account could raise a purchase request. It now requires `purchases.execute`.
- `POST /api/orders/[id]/notes` accepted any signed-in session. It now requires `orders.update`.
- Public `GET /api/health` included the administrator email and the raw database error text. The response now reports database status only. The error stays in the server log.
- `X-Content-Type-Options`, `X-Frame-Options: DENY`, `Referrer-Policy` and `Permissions-Policy` are set on every route. `Strict-Transport-Security` is sent only when `NEXUS_ENABLE_HSTS=true`.

Security-specific coverage is `tests/api-security.test.ts`. That file passed on its own. The full application suite is not claimed as passing: `tests/office.test.ts` still has two failures, and `tsc --noEmit` still reports three errors in the office files Claude is changing.

### Permission split on the protected routes

| Route | Permission |
| --- | --- |
| `GET /api/reports/export` | `financial.view` |
| `POST /api/purchases/requests` and `POST /api/purchases/execute` | `purchases.execute` |
| `POST /api/supplier/price-reviews` | `purchases.approve` |
| `POST /api/payments/verify` | `payments.approve` |
| `POST /api/payments/statements/import` and `POST /api/payments/reconcile` | `bank_statements.import` |
| `POST /api/approvals/decide` | the gate permission (`payments.approve`, `purchases.approve`, or `deliveries.authorize`) |
| `POST /api/deliveries/prepare` and `POST /api/quality/inspections` | `deliveries.execute` |
| `PATCH /api/customers/[id]` | `customers.manage` |
| `POST /api/orders/[id]/notes` | `orders.update` |
| `POST /api/supplier/snapshots` | `supplier.manage` |
| `POST /api/settings/ai` | `ai_settings.change` |
| `POST /api/agents/orchestrate` | `agents.manage` |

`GET /api/health`, `POST /api/auth/login`, and `/api/storefront/*` stay public. Storefront mutations keep their CSRF check. A cart change is limited to the cart identified by the caller's cookie.

### CSP

Content-Security-Policy is not enforced. A policy that is worth having still has to be proven against Next.js and the WebGL office. The candidate, to be tried in report-only mode first:

`default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self' ws: wss:; worker-src 'self' blob:; frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'`

### DELIVERY role

Do not change this assignment until the owner approves it.

The DELIVERY role holds both `deliveries.authorize` and `deliveries.execute`. One account can grant the delivery gate and prepare the delivery that queues the activation-code email. Splitting them means the person who prepares the release cannot also approve it, so a second administrator has to authorise it first. `SUPER_ADMIN` would keep both, as the owner override.

### Database migrations

`prisma/dev.db` was not migrated during this work. It still has only `20260101000000_baseline` and `20261128000000_add_task_kind`.

`prisma/migrations/20261128143000_one_approved_gate/` is present and unapplied on the development database. It adds a partial unique index so an order can have only one approved row per gate. The isolated test database applies it. Do not run `prisma migrate deploy` against the development database until the owner approves that.

### Remaining security risks

- The permission checked on each request is the role stored in the session token. A role change in the database applies after the session expires, goes idle, or is revoked. Middleware does not consult the revocation table; the API guard does.
- Customer and order mutations are company-wide for staff who hold the permission. They are not limited to a personal owner.
- `QUALITY_CONTROL` cannot call the inspection route, because that route requires `deliveries.execute`. That permission was not widened.
- Logout does not send a CSRF header. `SameSite=Strict` keeps the session cookie off cross-site requests. The sign-out button was left unchanged.
- Content-Security-Policy is still absent.
- Email is still queued, not sent. No provider was configured.
