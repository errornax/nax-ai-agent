# CURSOR_HANDOFF.md

**NEXUS AI CORPORATION** — handoff for Cursor (and Claude Code) working in this same directory.

Last updated: 28 November 2026

---

## 1. What this project is

A Next.js 16 application that runs a small digital company end to end:

1. A customer browses the storefront and places an order.
2. The customer reports a bank transfer.
3. Finance verifies the payment against a bank record — a screenshot is never accepted as proof.
4. An administrator approves the payment.
5. The purchasing agent prepares a supplier purchase request; an administrator approves it and a
   human performs it.
6. Quality control inspects the product and can reject it.
7. The activation code is retrieved from the purchase result.
8. An administrator authorises the delivery.
9. The delivery email is queued and the order completes.
10. Finance reports the revenue, the cost and the profit.

Alongside the application there is a **3D virtual office** where seven AI employees sit at desks,
and an **AI agent runtime** with a task queue, per-employee roles and an orchestrator that routes
work to the right employee.

**The central design principle:** an AI employee may *prepare* and *recommend*. It may never
*approve a payment*, *authorise a purchase* or *release a delivery*. Those require a named human
administrator. This is enforced in code, not just documented.

---

## 2. Technology stack

| Layer | Choice | Version |
| --- | --- | --- |
| Framework | Next.js (App Router) | 16.4.6 |
| UI | React | 19.2.4 |
| Language | TypeScript (strict) | 5.x |
| Styling | Tailwind CSS (CSS-first `@theme`) | 4.3.5 |
| ORM | Prisma | 6.19.3 |
| Database | SQLite | — |
| Validation | Zod | 4.6.7 |
| Tests | Vitest | 5.1.2 |
| 3D | three.js + @react-three/fiber + drei | 0.187.0 / 9.8.2 / 10.7.9 |
| Animation | Framer Motion | 14.14.0 |
| Auth | bcryptjs (cost 12) + jose (HS256 JWT) | 3.0.3 / 6.2.18 |
| Runtime | Node | ≥ 20 |

**Webpack, not Turbopack.** `next dev` and `next build` both pass `--webpack`. Turbopack cannot
resolve the Prisma external module in Next.js 16.4.6.

---

## 3. Architecture

### 3.1 The layout

```
src/
  app/                    Next.js routes (App Router)
    (auth)/login/         Sign-in page
    (app)/                The administrator console (16 pages)
    api/                  23 API route handlers
    storefront/           The public customer site (8 pages)
  components/             64 React components, grouped by domain
    ui/                   The design-system primitives
    providers/            I18n, theme, toast
  lib/
    workflow/             Pure business rules — no I/O, fully unit-tested
    services/             Persistence + auditing (one service per domain)
    i18n/                 Arabic/English catalogues
    office/               Floor plan geometry and avatar parsing
  modules/                Domain logic that is neither pure rules nor persistence
    auth/  orders/  payments/  purchasing/  delivery/  supplier/
    products/  customers/  finance/  employees/  agents/  storefront/
    virtual-office/
  generated/prisma/       The generated Prisma client (gitignored)
  middleware.ts           Route protection
```

**The important split:** `src/lib/workflow/` holds the *rules* as pure functions — the order
state machine, the payment verification rules, the approval gates, the reconciliation engine. They
take data and return data, they never touch the database, and they have their own unit tests.
`src/lib/services/` holds the *persistence* — the code that writes to the database and writes the
audit trail. Keeping these apart is why the business rules are testable without a database.

### 3.2 The database

38 models. The ones that matter most:

| Model | Purpose |
| --- | --- |
| `User`, `Role`, `Session`, `LoginAttempt` | Authentication, RBAC, session revocation, lockout |
| `Employee`, `Workstation` | The seven AI employees and their desks |
| `Task` | The agent work queue. Has a `kind` column (added 28 Nov 2026) |
| `Order`, `OrderItem` | The customer order and its state machine |
| `Payment`, `PaymentReceipt`, `BankTransaction` | Money in, and the record it is verified against |
| `Approval` | The three administrator gates, with an attributed actor |
| `Supplier`, `Product`, `PriceChange`, `Purchase`, `PurchaseRequest` | Procurement |
| `ActivationCode`, `Inspection`, `Delivery`, `EmailDispatch` | Fulfilment |
| `LedgerEntry`, `AuditLog` | Finance and the audit trail |
| `StorefrontProduct` | The customer-facing catalogue projection — a **separate table** from `Product` so the supplier cost is structurally unreachable from customer queries |

---

## 4. Getting set up

### 4.1 Install

```bash
npm install
```

### 4.2 Configure

```bash
cp .env.example .env
```

Then fill in `DATABASE_URL` (it defaults to `file:./dev.db`, which is correct) and
`SESSION_SECRET`. Generate a secret with:

```bash
openssl rand -base64 48
```

`SESSION_SECRET` **must** be at least 32 characters. The process refuses to start in production
without it.

The rest of `.env` is optional. The gateway, supplier and email keys can all stay empty — the
application degrades to the dry-run behaviour and says so.

### 4.3 Create the database and the administrator

```bash
npm run db:generate          # generate the Prisma client into src/generated/prisma
npx prisma migrate deploy    # create the schema
npm run db:seed              # seed the roster, roles and a supplier
npm run db:seed:storefront   # seed the four storefront products
npm run setup:admin          # create the first SUPER_ADMIN
```

`npm run setup:admin` prints the account and writes the password to `.admin-credentials.txt`.
**Read that file once, store it in a password manager, then delete it.** The file is gitignored.

> **Caution.** That script writes to a fixed path. If `.admin-credentials.txt` already exists and
> you run it against a database that already has an administrator, it refuses — but if you run it
> against a *different* database, it overwrites your credential file. This is defect **D-15**. Use
> `scripts/test-fixtures.ts` for test accounts; it does not touch that file.

### 4.4 Run

```bash
npm run dev                  # http://localhost:3000
```

Production:

```bash
npm run build
npm start
```

> The session cookie carries `Secure` in production, so the production build must be served over
> **HTTPS**. A browser treats `localhost` as trustworthy and accepts it anyway; a plain HTTP client
> does not.

---

## 5. Running the tests

```bash
npm test                     # everything
npm run test:watch           # watch mode
npm run typecheck            # tsc --noEmit
npm run build                # production build
npm run lint                 # FAILS — ESLint is not installed (D-05)
```

**Current state: 148 tests passing across 11 files, 0 type errors, build succeeds.**

### 5.1 How the test database works

The integration tests need a real database, and they must never touch the development one. The
Vitest global setup (`scripts/vitest-global-setup.ts`) therefore:

1. deletes `prisma/integration-test.db` if it exists,
2. builds a fresh database from the migrations with `prisma migrate deploy`,
3. seeds the roster and the catalogue,
4. creates a test administrator **without** touching `.admin-credentials.txt`.

`vitest.config.ts` then points `DATABASE_URL` at that file for the test workers.

`DATABASE_URL` is overridden in `vitest.config.ts` rather than inherited from `.env`, so the
development database cannot be reached by a test even by accident.

### 5.2 The other harnesses

| Command | What it proves |
| --- | --- |
| `npx tsx scripts/e2e-workflow.ts` | The **whole** workflow, 36 audited steps, order reaches `COMPLETED` |
| `npx tsx .audit-harness/audit-finance.ts` | 12 hand-computed financial assertions |
| `npx tsx .audit-harness/audit-crawl.ts` | Every page and API route; the unauthenticated mutation probes |
| `npx tsx .audit-harness/audit-browser.ts` | Real Chrome: every page renders, the 3D canvas draws, theme and RTL switch |
| `npx tsx .audit-harness/audit-db-inventory.ts` | Read-only row counts and status distributions |

The e2e workflow and the audit harnesses write to whichever `DATABASE_URL` you give them. **Point
them at a scratch database**, not `prisma/dev.db`.

---

## 6. Database configuration and safety

- **Provider: SQLite. Do not change it.**
- The Prisma client is generated into `src/generated/prisma`, not `node_modules`.
  Import it from `@/generated/prisma` in application code and `../src/generated/prisma` in scripts.
  **Never import from `@prisma/client`** — the copy in `node_modules` is a stale *Postgres* client
  that rejects `file:` URLs. This was defect **D-07**.
- Migrations are in `prisma/migrations` and are applied with `prisma migrate deploy`. The
  `prisma migrate dev` command wants to *reset* the development database because the baseline
  migration was resolved rather than replayed — **do not let it.** Use `migrate deploy`.

### The migrations

| Migration | Purpose |
| --- | --- |
| `20260101000000_baseline` | The full schema as it was before 28 November 2026. Marked *resolved* against the development database, because the data was already there. |
| `20261128000000_add_task_kind` | Adds `Task.kind` and its index. |

`prisma migrate diff` reports **no difference** between the migrations and the schema.

### Never run these without asking

```
prisma migrate reset
prisma db push --force
prisma migrate dev        # it will offer to reset dev.db
npm run db:reset
```

Also never delete `prisma/dev.db`, and never run an unfiltered `DELETE`.

---

## 7. What is implemented

| Area | State |
| --- | --- |
| Authentication | bcrypt (cost 12), JWT in httpOnly `SameSite=Strict` cookies, 8-hour absolute expiry, 30-minute idle timeout, server-side revocation, rate limiting (5/account, 20/IP per 15 min), dummy-hash timing equalisation |
| RBAC | 7 roles, a permission table, `requireSession`/`requirePermission` guards, and authoritative server-side checks on all 23 API routes |
| CSRF | Double-submit token on every mutation, **including login** (D-02, fixed 28 Nov 2026) |
| Storefront | Home, catalogue, product detail, search, cart, checkout, confirmation, tracking, contact. The cart is server-side with live price re-read. **Orders are never marked paid at checkout and nothing is delivered.** |
| Order workflow | 20 states with an explicit transition table; every move validated server-side |
| Payment verification | Explicitly rejects screenshots, customer claims and invoices as proof. Transitions `PAYMENT_VERIFIED → AWAITING_ADMIN_APPROVAL → ADMIN_APPROVED` |
| Approval centre | 3 gates (payment, purchase, delivery). Actor, reason, timestamp and audit entry. **An AI employee is refused outright** |
| Reconciliation | XLSX statement parser plus a matching engine that surfaces ambiguity rather than guessing |
| Procurement | Purchase request, margin computation, price-change protection with a pause-and-review rule, human-executed purchase records |
| Quality | 7 checks, all must be answered, a rejection blocks the delivery |
| Activation codes | Never invented, duplicates refused, never written to the audit log |
| Finance | 8 reports, CSV and real XLSX, formula-injection neutralised. **Verified revenue is correct** (D-13, fixed 28 Nov 2026) |
| Audit trail | Every state change, with actor, reason and detail |
| 3D office | React Three Fiber, procedural avatars, a real WebGL context, no external assets. A 2D SVG floor plan falls back automatically |
| AI runtime | Task queue, per-employee roles, an orchestrator that routes on the **persisted** task kind (D-10, fixed 28 Nov 2026), advisory-only output |
| i18n | Genuine RTL via logical CSS properties; both directions verified in a browser |
| Theme | Token-based dark/light, persisted |

---

## 8. Known issues and incomplete features

The full list with severities is in **`KNOWN_ISSUES.md`**. The short version:

| ID | Severity | Issue |
| --- | --- | --- |
| D-05 | MEDIUM | ESLint is not installed — `npm run lint` has never run |
| D-14 | MEDIUM | No `CSP`, `X-Frame-Options`, `HSTS` or `Referrer-Policy` |
| D-11 | MEDIUM | No live supplier client; the gateway is dry-run only |
| D-12 | MEDIUM | No email provider — delivery emails are queued, never sent |
| D-06 | MEDIUM | No order in the development database has ever been delivered |
| D-03 | LOW | `auth.login`/`auth.logout` audit rows record `actor=system` |
| D-01 | LOW | The report export silently falls back instead of returning 400 |
| D-08 | LOW | Six of the seven employees have no user account; all `lastSeenAt = null` |
| D-11b | LOW | Idle and working avatars animate identically |
| D-15 | LOW | `setup-admin.ts` writes to a fixed credential path |
| D-16 | LOW | 177 translation keys exist; only 5 components use them |

**Blocked on credentials the project does not have:** a live AI model, a live payment gateway, a
live supplier account, an email provider.

**The company is PARTIAL.** The application is genuinely real and the workflow runs end to end,
but the integration layer is mock or demo. Do not describe it as complete.

---

## 9. The AI agent architecture

### 9.1 The seven employees

| Employee | Role | Handles |
| --- | --- | --- |
| Naif | `ceo` | Coordination, company-wide status, advising the administrator |
| Afnan | `customer_operations` | Receiving orders, confirming details, keeping the customer informed |
| Yasser | `supplier_research` | Supplier products, observed prices and stock, flagging price changes |
| Salem | `purchasing` | Purchase requests, cost and margin, recording the supplier reference |
| Azzouz | `quality_assurance` | The 7 quality checks; can and must reject a failing product |
| Mohammed | `digital_delivery` | Retrieving the activation code, preparing the delivery email |
| Khaled | `finance` | Reconciliation, verified income, costs, fees, profit |

### 9.2 The task kinds and the routing table

`ROLE_FOR_KIND` in `src/lib/services/orchestrator.ts` is the single routing table:

| Kind | Role |
| --- | --- |
| `review_order` | `customer_operations` |
| `verify_payment` | `finance` |
| `research_supplier_product` | `supplier_research` |
| `prepare_purchase` | `purchasing` |
| `inspect_product` | `quality_assurance` |
| `prepare_delivery` | `digital_delivery` |
| `reconcile_statement` | `finance` |
| `answer_question` | `ceo` |

### 9.3 How routing works — and what changed on 28 November 2026

The task's **`kind` is persisted on the row** (`Task.kind`) and is the *only* thing routing uses.

Before the fix, the kind was never written to the database and the orchestrator inferred it from
the task's **title** with keyword rules — so a task titled *"Check the payment method accepted by
the supplier"* would have been routed to Finance when it was really supplier research. The title
heuristic has been **deleted**, not demoted.

**Legacy tasks.** A task created before the column existed has `kind = NULL`. It is routed to
`answer_question` (the CEO, who plans and advises) — it is **not** silently assigned a kind it
never had, and it is never guessed at from its title. The same applies to a kind this version does
not recognise.

### 9.4 What an agent may and may not do

`HUMAN_ONLY_TASK_KINDS` is `["prepare_purchase", "prepare_delivery"]`. These are never assigned to
an agent to complete on its own authority.

Even when an agent does run, its output is recorded as a **recommendation**:

```json
{ "authority": "advisory — no business action was taken" }
```

### 9.5 The model

`src/lib/services/ai-service.ts`. There is **no live model connected**. The reasoning is a
deterministic local reasoner, clearly labelled DEMO MODE in the interface. The API key is stored
write-only and only its suffix is ever displayed.

### 9.6 The 3D office

`src/components/office/` and `src/lib/office/`. React Three Fiber, procedural geometry — there
are **no external GLB/GLTF assets and no texture downloads**. A 2D SVG floor plan is built from
the same data and renders as a fallback.

---

## 10. The payment approval workflow

This is the money path, and it was the site of the critical defect D-13.

### 10.1 The order state machine

```
NEW_ORDER
  → ORDER_VALIDATED
  → AWAITING_CUSTOMER_PAYMENT
  → TRANSFER_REPORTED
  → PAYMENT_UNDER_VERIFICATION
  → PAYMENT_VERIFIED
  → AWAITING_ADMIN_APPROVAL        ← hard gate
  → PAYMENT_APPROVED
  → SUPPLIER_CHECKING
  → PRODUCT_AVAILABLE
  → PURCHASE_PREPARATION
  → AWAITING_PURCHASE_APPROVAL     ← hard gate
  → PURCHASE_APPROVED
  → PURCHASE_COMPLETED
  → QUALITY_CHECK
  → QUALITY_APPROVED
  → DELIVERY_AUTHORIZED            ← hard gate
  → DELIVERY_IN_PROGRESS
  → DELIVERED
  → COMPLETED
```

Every `AWAITING_*_APPROVAL` state can only be left with an attributed approval.

### 10.2 The three gates

| Gate | Permission | Required order status | Unlocks |
| --- | --- | --- | --- |
| `payment_approval` | `payments.approve` | `AWAITING_ADMIN_APPROVAL` | `PAYMENT_APPROVED` |
| `purchase_approval` | `purchases.approve` | `AWAITING_PURCHASE_APPROVAL` | `PURCHASE_APPROVED` |
| `delivery_authorization` | `deliveries.authorize` | `QUALITY_APPROVED` | `DELIVERY_AUTHORIZED` |

`recordDecision` in `src/lib/services/approval-service.ts` requires a reason, refuses an AI
employee, and refuses a second decision on the same gate.

### 10.3 What D-13 fixed

**Before:** approving the payment gate advanced the **order** but never the **payment**. The
payment stayed at `PAYMENT_VERIFIED`, never reached `ADMIN_APPROVED`, and because
`financialSummary` counts only `ADMIN_APPROVED` payments, **`verifiedPayments` was structurally
always 0** on the finance screen and in every export.

**After:** `approvePaymentForOrder` moves the payment to `ADMIN_APPROVED` in the **same
`prisma.$transaction`** as the order. It:

- selects the order's most recent payment, and **never creates one** — an order with no payment
  fails the approval rather than having a payment invented;
- refuses any payment that is not `PAYMENT_VERIFIED` or `AWAITING_ADMIN_APPROVAL`;
- walks the legal route, checking each hop against the transition table;
- writes a `payment.admin_approved` audit entry with the before/after status, amount, currency
  and reason;
- leaves an already-approved payment alone, so a duplicate approval cannot double the totals.

**The number that proves it.** The end-to-end workflow used to report:

```
total sales 100 SAR
verified payments 0 SAR      ← structurally always zero
```

It now reports:

```
total sales 100 SAR
verified payments 100 SAR    ← correct
```

### 10.4 The payment rules

`src/lib/workflow/payment-verification.ts`. A screenshot, a customer claim, an invoice image and
an email are each **explicitly rejected** as proof. Only a real bank record verifies a payment.

The payment transitions are `PAYMENT_VERIFIED → AWAITING_ADMIN_APPROVAL → ADMIN_APPROVED`, with
`REJECTED`, `PAYMENT_MISMATCH` and `MANUAL_REVIEW_REQUIRED` as the off-ramps.

---

## 11. The supplier and delivery workflows

### 11.1 Supplier

`src/lib/services/supplier-service.ts` and `src/lib/workflow/supplier-gateway.ts`.

The gateway is an **interface with a dry-run implementation only**. There is no live client, no
WAF or CAPTCHA handling, and no real catalogue polling. Prices come from human-entered snapshots.

`recordSnapshot` records an observed price. `PriceChange` holds the comparison, and a material
change (5% by default) **pauses the purchase** and raises a review instead of proceeding.

`comparePrice` decides materiality. `reconcile` in `src/lib/workflow/reconciliation.ts` matches
bank transactions against payments and **surfaces ambiguity rather than guessing**.

### 11.2 Procurement

`src/lib/services/procurement-service.ts`.

`createPurchaseRequest` computes the cost, the expected profit and the margin, and raises a
request. It does **not** buy anything. `recordPurchaseExecution` records a purchase that a human
performed, with the supplier's reference. The reference is required — it is not invented.

### 11.3 Quality

`src/lib/services/delivery-service.ts`. `recordInspection` records the 7 checks. Every check must
be answered. A `failed` inspection **blocks the delivery**.

### 11.4 Delivery

`checkDeliveryConditions` requires **all** of the following before `satisfied` is true:

- the payment approval exists,
- the purchase is confirmed (`executed`/`completed`/`confirmed`),
- an activation code has been retrieved,
- the latest inspection passed,
- an attributed `delivery_authorization` approval exists,
- the order is still in `DELIVERY_AUTHORIZED` or `DELIVERY_IN_PROGRESS`.

`prepareDelivery` does not rely on `satisfied` alone. It refuses unless the approval row itself is approved with an actor and the order status is `DELIVERY_AUTHORIZED`, and it does that before creating a delivery or queueing an email. `queueEmail` and `recordDeliveryOutcome` check the authorisation again. This closed defect **D-17**: `satisfied` previously omitted the authorisation, so a caller with `deliveries.execute` could queue the code email with no human grant.

`recordActivationCode` stores a code that came from the recorded purchase result. It is never
invented, duplicates are refused, and the code is never written to the audit log.

`prepareDelivery` queues the email through `EmailDispatch`. **The email is queued, not sent** —
there is no provider configured (D-12). `recordDeliveryOutcome` records what happened.

---

## 12. Security restrictions

These are the rules that must not be broken. They are also encoded in
`.cursor/rules/nexus-project.mdc`.

1. **Paper / demo mode stays the default.** No hard-coded model key, endpoint or credential. The
   DEMO MODE label stays.
2. **Manual approval before any real purchase.** No auto-approve path, no retry on an unknown
   purchase outcome.
3. **Manual approval before any product delivery.** No bypass of the delivery conditions.
4. **No fabricated payment confirmations.** No invented `Payment` rows, activation codes or
   financial figures.
5. **No real banking automation, no credential scraping.** Reconciliation reads an uploaded file;
   it never logs in anywhere.
6. **No destructive database operations without explicit approval.**
7. **No production deployment without approval.**

**Secrets.** `.env` and `.admin-credentials.txt` are gitignored and must stay that way. Never
print a secret into a source file, a log, a test, a commit message or a report. The structured
logger (`src/lib/logger.ts`) redacts credentials — keep that behaviour.

---

## 13. Important files and directories

| Path | What it is |
| --- | --- |
| `src/lib/workflow/order-state-machine.ts` | The order transition table |
| `src/lib/workflow/payment-verification.ts` | The payment rules and the transition table |
| `src/lib/workflow/approvals.ts` | The three gates and their target statuses |
| `src/lib/workflow/reconciliation.ts` | The matching engine |
| `src/lib/workflow/statement-parser.ts` | The XLSX statement parser |
| `src/lib/services/approval-service.ts` | **D-13 lives here** — the transactional payment approval |
| `src/lib/services/task-service.ts` | The task queue and the routing helpers |
| `src/lib/services/orchestrator.ts` | `ROLE_FOR_KIND`, the routing table, the agent pass |
| `src/lib/services/payment-service.ts` | Verification and the payment transitions |
| `src/lib/services/reporting-service.ts` | `financialSummary` and the 8 reports |
| `src/lib/services/ai-service.ts` | The model seam and the DEMO MODE reasoner |
| `src/lib/audit.ts` | `writeAuditLog` — the single audit entry point |
| `src/lib/prisma.ts` | The Prisma singleton |
| `src/modules/auth/permissions.ts` | The roles and the permission table |
| `src/modules/auth/login-csrf.ts` | **D-02 lives here** — the login CSRF token |
| `src/modules/auth/cookie-names.ts` | Cookie/header names, shared with client components |
| `src/app/api/auth/login/route.ts` | The login route, with the CSRF gate |
| `prisma/schema.prisma` | The 38 models |
| `prisma/migrations/` | The schema history |
| `prisma/seed.ts` | The roster, roles and supplier |
| `prisma/seed-storefront.ts` | The four storefront products — **D-07 lives here** |
| `tests/` | 11 test files, 148 tests |
| `scripts/e2e-workflow.ts` | The 36-step workflow |
| `scripts/vitest-global-setup.ts` | The isolated test database |
| `scripts/test-fixtures.ts` | The test administrator |
| `src/generated/prisma/` | The generated client — gitignored, regenerated by `npm run db:generate` |

---

## 14. Recommended next milestone

**Make the delivery email actually send, and prove the workflow against a real order.**

It is the shortest path to a genuinely complete company, because it is the last gap in the
customer-facing path: today a customer can pay and never receive their code.

Recommended order:

1. **Configure a transactional email provider** (D-12) and wire `sendEmail` into the dispatch
   path. The queue, the template and the audit trail all exist.
2. **Prove it end to end against a real order** — not a fixture — and check the order reaches
   `COMPLETED` with a delivered email.
3. **Add the security headers** (D-14). `X-Frame-Options` matters most, on the approval screens
   where one click has financial consequences.
4. **Install ESLint and add a flat config** (D-05). The absence of linting is why a defect like
   D-13 survived.
5. **Populate the ledger** (D-06) so the finance reports have real entries to work from.

Deliberately **not** next: a live payment gateway, a live supplier client or a live AI model.
Each needs credentials the project does not have, and each adds a real-money risk surface. Get
the deterministic path right first.

---

## 15. A note on working in this directory

This directory is shared between Cursor and Claude Code. Two things follow:

- **Do not create a second copy of the project.** Work in place.
- **Do not move or rename the project directory** without asking. The absolute path is baked into
  the tooling.

The project rules for Cursor live in `.cursor/rules/` and are set to `alwaysApply: true`.

---

## 16. Security handoff — 28 November 2026

The API security remediation is accepted provisionally. Detail is in `HANDOFF.md` section 10.

Protected API routes use `enforceApiPermission`. Missing sessions return **401**. A signed-in user without the permission returns **403**. Pages still redirect. `GET /api/health` no longer returns the administrator email or a raw database error.

`X-Content-Type-Options`, `X-Frame-Options: DENY`, `Referrer-Policy` and `Permissions-Policy` are set. HSTS is sent only when `NEXUS_ENABLE_HSTS=true`. Content-Security-Policy is not enforced.

The DELIVERY role still holds both `deliveries.authorize` and `deliveries.execute`. Do not split that until the owner approves it.

`prisma/dev.db` was not migrated. The unapplied migration `20261128143000_one_approved_gate` exists for the isolated test database only.

The office frontend, `tests/office.test.ts`, and the office TypeScript errors belong to Claude Code. This handoff does not claim that the full suite or `tsc --noEmit` is clean.
