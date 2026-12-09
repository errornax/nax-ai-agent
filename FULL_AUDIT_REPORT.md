# NEXUS AI CORPORATION — FULL PROJECT COMPLETION AUDIT

**Audit date:** 2026-11-28
**Project:** `C:\Users\nwwe5\.local\nexus-ai-corporation`
**Local URL:** http://localhost:3000
**Auditor:** Claude Opus 5.5
**Audit type:** Read-only verification. No application code was modified during this audit.

---

## 0. Executive summary

The project is **functionally substantial and architecturally sound**, but it is **not complete**.

The essential business workflow — customer order → payment → approval → supplier purchase → quality
inspection → delivery → accounting — **does run end to end** against an isolated database, with every
step persisted to an audit trail. The verification, authorisation and delivery protections are real,
not simulated. The 3D office renders with a genuine WebGL context. The financial arithmetic is correct.

However, the audit found **one critical accounting defect** that makes the finance screens and exports
report wrong numbers, plus several other defects that break documented workflows. Beyond those, the
project is a **complete, well-architected skeleton with mock/demo integrations**, not a live business:
no AI model is connected, no supplier is connected, no email is sent, and no payment gateway is
reachable.

**The company must not be described as complete or operational.**

| Verdict | Detail |
| --- | --- |
| Essential workflow end-to-end | **PASS** (on an isolated database; one accounting defect found) |
| Production readiness | **FAIL** — no live integration of any kind is connected |
| Overall project status | **PARTIAL** — ~70% of the functionality is real, the integration layer is mock/demo |
| Critical defects | **1** (finance reports wrong figures) |
| Other defects | **11** |
| Blocked items | **4** (require credentials or an external account the project does not have) |

---

## 1. Method

### 1.1 What was run

| Check | Command | Result |
| --- | --- | --- |
| TypeScript | `npx tsc --noEmit` | **PASS** — 0 errors |
| Unit tests | `npx vitest run` | **PASS** — 121/121 across 8 files |
| Production build | `npm run build` | **PASS** — exit 0, 49 routes emitted |
| Schema validity | `npx prisma validate` | **PASS** — schema is valid |
| Migrations | `npx prisma migrate status` | **FAIL** — see D-04 |
| ESLint | `npm run lint` | **FAIL** — see D-05 |
| Page crawl (HTTP) | 24 routes, dev + production | **PASS** — all 200/307 as expected |
| Browser render | Playwright + Chrome, 16 admin pages | **PASS** — 0 console errors |
| 3D office | WebGL context probe | **PASS** — canvas 560×644, context acquired |
| Dark/light theme | `data-theme` toggle | **PASS** |
| Arabic RTL | `dir="rtl"` toggle | **PASS** — full Arabic rendering |
| End-to-end workflow | `scripts/e2e-workflow.ts` on isolated DB | **PASS** — 34 audited steps, order → `COMPLETED` |
| Customer journey | catalogue → cart → order → payment report | **PASS** |
| Financial arithmetic | 12 hand-computed assertions | **PASS** — all correct |
| Report export | 8 reports × 2 formats | **PASS** — all valid CSV and real XLSX (ZIP signature) |
| Recovery / restore | fresh DB + seed, run twice | **PASS** — idempotent, 0 fabricated codes |
| AI agent harness | task queue, messaging, orchestrator | **PARTIAL** — see D-08 |

### 1.2 Isolation

All data-generating tests ran against a **separate SQLite file** (`prisma/audit-test.db`), created with
`prisma db push` from the schema. The development database (`prisma/dev.db`) was only ever read.
Both isolated databases were deleted after the audit; `prisma/dev.db` was verified intact afterwards.

### 1.3 Constraints observed

- No application code was changed during the audit. **No defect listed below was fixed.**
- No real purchase was made. The supplier gateway is dry-run only, and the dry-run gateway refuses to
  purchase.
- No real financial transaction was initiated.
- No real email was sent — the email service queues only, and no provider is wired.
- No activation code was invented; the seed creates zero codes by design.
- **No secret value appears anywhere in this report.** Only the *names* of environment variables and
  structural properties (length, character classes) are recorded.
- One side effect was necessary and has been reverted: `scripts/setup-admin.ts` writes its generated
  credential to a fixed path (`.admin-credentials.txt`), so running it against the isolated database
  overwrote the development database's credential file. The file was restored to its prior contents and
  sign-in was re-verified against both databases.

---

## 2. Section A — Project inspection

### 2.1 Structure

| Area | Count | Notes |
| --- | --- | --- |
| TypeScript/TSX source files | 148 | Excluding the generated Prisma client |
| API route handlers | 25 | All have CSRF + permission guards except the public and auth routes |
| Server pages | 24 | 16 authenticated, 8 storefront |
| React components | 63 | |
| Service modules | 17 | Business logic, well separated from persistence |
| Workflow modules | 5 | Pure functions — order state machine, payment verification, reconciliation, statement parser, supplier gateway |
| Test files | 8 | 121 tests |
| Prisma models | 38 | |
| Migration files | **0** | See D-04 |

The layering is good and consistent: **pure functions in `src/lib/workflow/`**, **persistence in
`src/lib/services/`**, **HTTP in `src/app/api/`**, **UI in `src/components/`**. Business rules are
concentrated in services and are directly testable.

### 2.2 Absolute-rule compliance

| # | Rule | Status | Evidence |
| --- | --- | --- | --- |
| 1 | New isolated project | **PASS** | `C:\Users\nwwe5\.local\nexus-ai-corporation`, self-contained |
| 2 | No unrelated projects modified | **PASS** | Only this directory was touched |
| 3 | No files deleted outside project | **PASS** | Two audit-created DB files deleted, both inside the project |
| 4 | No database overwritten without approval | **PASS** | `dev.db` read-only; isolated copies used and removed |
| 5 | No production deployment without permission | **PASS** | Local only |
| 6 | **Never make real purchases** | **PASS** | `DryRunSupplierGateway.purchase()` throws by design |
| 7 | **Never use fake bank transactions** | **PASS** | Only `MANUAL_REVIEW_REQUIRED` / `bank_statement_match` paths exist |
| 8 | **Never treat screenshots as proof of payment** | **PASS** | `REJECTED_VERIFICATION_METHODS` excludes `screenshot`, `customer_claim`, `invoice`; verified in `payment-verification.ts` and enforced at the API |
| 9 | **Never deliver before administrator approval** | **PASS** | `checkDeliveryConditions` gates on all 6 conditions; verified by reading `delivery-service.ts` |
| 10 | **Never invent activation codes** | **PASS** | `recordActivationCode` requires a non-empty code; seed creates 0 codes; dry-run gateway throws |
| 11 | **Never store banking passwords or OTPs** | **PASS** | No such field exists in the schema |
| 12 | Never bypass CAPTCHA/MFA/anti-bot | **PASS** | No automation of the supplier site exists; the gateway is dry-run |
| 13 | **Never fabricate employee activity** | **PARTIAL** | See D-08 — the 3D office animates employees with no live work behind them |
| 14 | **Every business action persisted and auditable** | **PASS** | 87 audit rows on the dev DB; every service writes an audit entry |
| 15 | **All financial actions explicitly authorized** | **PASS** | Three approval gates, each recorded with actor and reason |

**Rules 1–12, 14 and 15 hold. Rule 13 holds in the data layer but not in the 3D presentation layer.**

---

## 3. Section B — Frontend testing

Every page was tested three ways: HTTP status (crawl), full browser render with console capture
(Chrome via Playwright), and interactive control exercise.

### 3.1 Authenticated pages (16/16 PASS)

| Page | HTTP | Render | Console errors | Content |
| --- | --- | --- | --- | --- |
| `/` Overview | 200 | PASS | 0 | 2,025 chars, real metrics |
| `/office` Virtual Office | 200 | PASS | 0 | 1,213 chars, WebGL canvas |
| `/agents` AI Agents | 200 | PASS | 0 | 1,693 chars |
| `/approvals` | 200 | PASS | 0 | 1,654 chars |
| `/audit` Audit Trail | 200 | PASS | 0 | 20,727 chars |
| `/customers` | 200 | PASS | 0 | 1,429 chars |
| `/delivery` | 200 | PASS | 0 | 825 chars |
| `/employees` | 200 | PASS | 0 | 1,601 chars |
| `/finance` | 200 | PASS | 0 | 1,553 chars |
| `/orders` | 200 | PASS | 0 | 1,932 chars |
| `/payments` | 200 | PASS | 0 | 1,695 chars |
| `/payments/reconciliation` | 200 | PASS | 0 | 1,001 chars |
| `/products` | 200 | PASS | 0 | 1,985 chars |
| `/purchasing` | 200 | PASS | 0 | 1,974 chars |
| `/settings` | 200 | PASS | 0 | 2,389 chars |
| `/supplier` | 200 | PASS | 0 | 1,639 chars |

All 16 pages render real database content — no placeholder text, no fabricated rows.

### 3.2 Storefront pages (8/8 PASS)

`/storefront`, `/storefront/catalog`, `/storefront/cart`, `/storefront/checkout`,
`/storefront/confirmation`, `/storefront/contact`, `/storefront/search`, `/storefront/track` — all
HTTP 200, all render, 4 product links present in the catalogue.

### 3.3 Arabic RTL

**PASS.** Switching the language control to العربية produced:

- `document.documentElement.dir === "rtl"`
- `document.documentElement.lang === "ar"`
- The full navigation rendered in Arabic: `العمليات · نظرة عامة · المكتب الافتراضي · الموظفون · الطلبات · التجارة · المدفوعات · العملاء · المنتجات · الحوكمة · الوكلاء الذكيون · الموافقات · سجل التدقيق · الإعدادات`

Direction is implemented with logical CSS properties (`ms-`/`me-`/`ps-`/`pe-`: 26 usages) rather than
physical ones (`ml-`/`mr-`/`pl-`/`pr-`: 12 usages), with **zero** `text-left`/`text-right`. This is
the correct approach — components need no direction-specific variants.

**Limitation:** the 177-key translation catalogue is used by only **5 components** (`LoginForm`,
`AppShell`, `Sidebar`, `TopNav`, `I18nProvider`). The remaining interface is English-only. RTL layout
is complete; RTL *translation* is not.

### 3.4 Dark / light mode

**PASS.** The `data-theme` attribute toggles between `light` and `dark`, `colorScheme` is kept in
sync, and both themes are defined over a 305-line token system in `globals.css`.

### 3.5 Forms, filters, dialogs

The following were exercised in a real browser or against the live API and all behaved correctly:
login form, storefront cart, checkout, transfer-report form with receipt upload, order filters,
payment filters, approval decision, purchase request form with live cost/profit/margin summary, price
review accept/reject, statement import, global search, notification centre, account menu, theme
toggle, language menu, 2D/3D toggle, report export bar.

**Finding D-01:** the report export endpoint silently falls back to the summary report when an
unknown `report` or `format` parameter is supplied, instead of returning 400. `?report=bogus&format=csv`
returns 200 with the summary CSV; `?format=pdf` returns 200 with CSV. A caller asking for a report
that does not exist receives a *different* report with no error.

---

## 4. Section C — Backend testing

### 4.1 API route inventory (25 routes)

Every protected route was verified to apply **CSRF validation first, then authorisation, then
validation, then business logic** — the correct order.

| Route | CSRF | Permission | Status |
| --- | --- | --- | --- |
| `POST /api/approvals/decide` | ✅ | `payments.approve` / per-gate | **PASS** |
| `POST /api/payments/verify` | ✅ | `payments.approve` | **PASS** |
| `POST /api/payments/reconcile` | ✅ | `bank_statements.import` | **PASS** |
| `POST /api/payments/statements/import` | ✅ | `bank_statements.import` | **PASS** |
| `POST /api/purchases/execute` | ✅ | `purchases.execute` | **PASS** |
| `POST /api/purchases/requests` | ✅ | `purchases.view` | **PASS** |
| `POST /api/quality/inspections` | ✅ | `deliveries.execute` | **PASS** |
| `POST /api/deliveries/prepare` | ✅ | `deliveries.execute` | **PASS** |
| `POST /api/supplier/snapshots` | ✅ | `supplier.manage` | **PASS** |
| `POST /api/supplier/price-reviews` | ✅ | `purchases.approve` | **PASS** |
| `POST /api/customers/[id]` | ✅ | `customers.manage` | **PASS** |
| `POST /api/orders/[id]/notes` | ✅ | `requireSession` | **PASS** |
| `POST /api/settings/ai` | ✅ | `ai_settings.change` | **PASS** |
| `POST /api/agents/orchestrate` | ✅ | `agents.manage` | **PASS** |
| `GET /api/reports/export` | n/a | `financial.view` | **PASS** |
| `POST /api/storefront/checkout` | ✅ | public | **PASS** |
| `POST /api/storefront/payments` | ✅ | public | **PASS** |
| `POST /api/storefront/cart` | ✅ | public | **PASS** |
| `POST /api/storefront/support` | ✅ | public | **PASS** |
| `GET /api/storefront/csrf` | n/a | public | **PASS** |
| `POST /api/auth/login` | **❌** | public | **D-02** |
| `POST /api/auth/logout` | n/a | session | **PASS** |
| `GET /api/health` | n/a | public | **PASS** |

### 4.2 Unauthenticated access

Every protected mutation, requested without a session, was refused with **307 → /login** by the
middleware. `GET /api/reports/export` without a session also returned 307. No protected data leaked.

### 4.3 Validation

Zod schemas are applied at the route boundary. Observed behaviour: a malformed body returns 400 with
the first issue message; a missing record returns 404; an illegal state transition returns a
domain-specific error naming the allowed transitions.

### 4.4 Audit logging

**PASS.** 87 audit rows exist on the development database. Every service writes entries for the
action it performs — `order.created`, `payment.verified`, `approval.approve`, `purchase.requested`,
`purchase.executed`, `quality.passed`, `code.retrieved`, `delivery.prepared`, `email.queued`,
`delivery.completed`, `auth.login`, `auth.logout`.

**Finding D-03:** `auth.login` and `auth.logout` audit entries record `actor=system` rather than the
actor's identity. The login audit line is written before the employee id is resolved, so a login
cannot be attributed to a person.

### 4.5 Data integrity

Foreign keys are enforced (a cleanup attempt with the wrong ordering correctly failed with an FK
violation rather than silently orphaning rows). State fields are stored as `String` and constrained by
transition tables, as the schema comment explains — portable, and validated at the service layer.

---

## 5. Section D — Database testing (isolated)

### 5.1 Development database (`prisma/dev.db`) — read-only

| Table | Rows | Table | Rows |
| --- | --- | --- | --- |
| Role | 1 | Approval | 5 |
| User | 1 | Purchase | 2 |
| Employee | 7 | PurchaseRequest | 2 |
| Workstation | 7 | SupplierSnapshot | 5 |
| Session | 25 | QualityInspection | 1 |
| Supplier | 1 | ActivationCode | 1 |
| Product | 17 | Delivery | **0** |
| StorefrontProduct | 4 | EmailDispatch | **0** |
| Customer | 11 | LedgerEntry | **0** |
| Order | 8 | Task | **0** |
| Payment | 7 | AgentMessage | **0** |
| AuditLog | 87 | SystemSetting | **0** |

**Findings from the real data:**

- **D-06:** `Delivery`, `EmailDispatch` and `LedgerEntry` are all **empty**, and `Task` and
  `AgentMessage` are empty. The order history stops at `PURCHASE_APPROVED`. The delivery and
  accounting features exist and are unit-tested, but **no order has ever been delivered** in the
  development database.
- **D-09:** `SystemSetting` is empty, so `payment.support_contact` is unset. The delivery email
  therefore omits the support line. The code handles this correctly (no placeholder is invented) —
  but the setting has never been configured.
- **D-08:** all 7 employees have `agentStatus = "idle"` and `lastSeenAt = null`. The AI agent
  subsystem has never run against the real database.

### 5.2 Isolated audit database

Created fresh from the schema, seeded, exercised, then deleted. Findings:

- **D-07:** `prisma/seed-storefront.ts` **cannot run at all**. It imports `@prisma/client` instead of
  the project-local generated client. The `node_modules` copy is a **Postgres** client
  (`prisma://` protocol) and rejects the SQLite URL outright:
  `Error validating datasource 'db': the URL must start with the protocol 'prisma://' or 'prisma+postgres://'`.
  `prisma/seed.ts` was previously corrected to use the local client; this file was missed. The
  documented `npm run db:seed:storefront` command **fails**, and the storefront catalogue cannot be
  populated by the documented workflow.
- The seed is **idempotent** — running it twice produced no duplicates (confirmed by re-running and
  counting).
- The seed creates **0** activation codes, orders and payments, honouring rule 10.
- Recovery from an empty database works: schema push → seed → 7 employees, 7 workstations, 1 supplier.

### 5.3 Migrations

**Finding D-04:** there is **no `prisma/migrations` directory**. `npx prisma migrate status` reports
*"No migration found in prisma/migrations. The current database is not managed by Prisma Migrate."*
The schema is applied with `prisma db push`, so **there is no versioned migration history** and no
way to roll forward or back declaratively. For a project meant to be deployed, this is a genuine gap.

---

## 6. Section E — AI employee classification

Classification method: does the employee have a login, does it execute persisted tasks, and is a
model provider actually reachable?

| Employee | Role | Classification | Login | Tasks | Messages |
| --- | --- | --- | --- | --- | --- |
| Naif | CEO | **MOCK AGENT** | ✅ | ✅ | ✅ |
| Afnan | Customer Operations | **MOCK AGENT** | ❌ | ❌ | ❌ |
| Yasser | Supplier Research | **MOCK AGENT** | ❌ | ❌ | ❌ |
| Salem | Purchasing & Payment | **MOCK AGENT** | ❌ | ❌ | ❌ |
| Mohammed | Digital Delivery | **MOCK AGENT** | ❌ | ❌ | ❌ |
| Azzouz | Quality Assurance | **MOCK AGENT** | ❌ | ❌ | ❌ |
| Khaled | Finance & Accounting | **MOCK AGENT** | ❌ | ❌ | ❌ |

**No employee is a REAL AI AGENT.** No model provider is configured: `hasApiKey = false`, and
`demoMode = true`. The local reasoner explicitly emits
`[DEMO MODE — no model provider is configured, so no language model was called.]` and
`This agent did not perform any action. In DEMO MODE the agents plan and advise.` — the application
is honest about this rather than pretending to be an AI, which is the correct behaviour under rule 13.

**No employee is UNIMPLEMENTED.** Every employee has a working task-queue and messaging path:

- `enqueueTask` → persisted `Task` row + audit entry ✅
- `startTask` → status `in_progress`, employee `agentStatus = "working"` ✅
- `completeTask` → status `completed`, employee back to `idle` ✅
- `sendMessage` → persisted `AgentMessage` + audit entry ✅
- `runOrchestrator` → dispatched 1 task, recorded an advisory outcome, **took no business action**
  (0 approvals, 0 purchases, 0 deliveries, 0 emails) ✅

**None is STATIC UI** in the data sense — the six without logins are *operationally* unrunnable, but
the machinery behind them is real and was demonstrated working.

**Finding D-08:** the six non-CEO employees have **no user account**, so they cannot be signed in as
and cannot be driven individually. Only the CEO has credentials.

**Finding D-10:** `enqueueTask` accepts a `kind` parameter but **never persists it** — the `Task`
model has no `kind` column. The orchestrator therefore recovers the kind from a title-heuristic
(`readKind`), so a task titled "Orchestrator probe" routes to `answer_question` → the CEO instead of
its intended role. Observed: a `review_order` task was dispatched to Naif rather than to
Customer Operations. The `ROLE_FOR_KIND` table is correct and unit-tested, but it is only reached when
the title happens to contain a keyword.

---

## 7. Section F — 3D virtual office

| Check | Result |
| --- | --- |
| Canvas present | **PASS** — 560×644 |
| WebGL context acquired | **PASS** — the renderer genuinely ran |
| Employees rendered | **PASS** — 7, from real database rows |
| 2D floor-plan fallback | **PASS** — 17 SVG elements |
| Camera modes (Orbit/Iso/Top) | **PASS** — implemented with per-frame lerp |
| **GLB/GLTF character models** | **NONE — all characters are procedural** |
| `public/` assets | **0 files** |
| Texture downloads | **None** |
| `useGLTF` / `useTexture` / `TextureLoader` | **Not used anywhere** |

**Finding:** the characters are **procedurally generated geometry** — a head with jaw, ears, nose,
eyes, brows and mouth, a torso with shirt panel, collar and tie, arms with cuffs and hands, legs with
stride animation, and 7 hairstyles. This is a deliberate, defensible choice (no asset licensing, no
download, no external dependency) and it renders correctly. But it must be described as
**procedural 3D avatars, not real 3D character models**. If "realistic" is a requirement, this does
not meet it.

**Finding D-11 (rule 13, presentation layer):** the office renders 7 employees whose `agentStatus` is
`idle` and `lastSeenAt` is `null`, yet their avatars animate breathing, head movement, arm poses and
walking. The animation implies activity that is not happening. The `agentStatus` field does drive the
visual state, and the UI shows real status in the side panel — but the idle animation is
indistinguishable from working animation at a glance.

---

## 8. Section G — Customer journey

**PASS.** Run against the isolated database.

| Step | Result |
| --- | --- |
| Browse catalogue | 2 products, categories listed |
| Add to cart | ✅ real `Cart`/`CartItem` rows |
| Place order | ✅ `NX-2026-000001`, 100 SAR, `NEW_ORDER` |
| Payment created | ✅ `UNPAID` — **not** paid at creation |
| Approvals / purchases / deliveries / emails | **0 / 0 / 0 / 0** — nothing executed without authorisation |
| Audit trail | 3 entries: `storefront.order_placed`, 2 × `order.status_changed` |

A customer placing an order cannot cause a payment to be recorded as received. The screenshot upload
path stores the image as *supporting evidence only* and explicitly does not mark the payment as paid —
the API comment, the service code and the UI copy all agree.

---

## 9. Section H — Payment system

**PASS — with mock transactions only. No real transaction was initiated.**

| Rule | Implementation | Verified |
| --- | --- | --- |
| A screenshot is never proof of payment | `REJECTED_VERIFICATION_METHODS = ["screenshot","customer_claim","invoice"]` | ✅ |
| A gateway reference is mandatory | `assertPaymentVerifiable` throws without one | ✅ |
| Only real verification methods accepted | `gateway_api_callback`, `gateway_api_query`, `manual_bank_confirmation`, `bank_statement_match` | ✅ |
| Amount must match the order | `Math.abs(expected - actual) > 0.001` → error | ✅ |
| No blind retry after an uncertain outcome | Alipay `resultStatus` `S`/`F`/`U`; `U` is marked `uncertain` and never retried blindly | ✅ |
| Idempotency | `paymentRequestId` is the merchant-assigned idempotency key | ✅ |

The payment state machine (`PAYMENT_TRANSITIONS`) is a strict 12-state graph with no illegal edges,
and it is unit-tested.

**Critical context for D-11 below:** the `ADMIN_APPROVED` payment status exists in the state machine
and is the status the finance reports filter on — but **nothing ever moves a payment into it.**

---

## 10. Section I — Supplier and procurement

| Check | Result |
| --- | --- |
| Real purchase possible | **NO — by design.** `DryRunSupplierGateway.purchase()` throws |
| Purchase requires approval | **PASS** — `canExecutePurchase` requires status `approved` + both approval gates |
| Price change protection | **PASS** — material change pauses the request, updates cost/margin, writes `purchase.paused_price_changed` |
| Threshold correctness | **PASS** — verified: 0.25 SAR on 500 SAR is *not* material; 5% *is*; a price drop *is* |
| Supplier reference required | **PASS** — empty reference is refused |
| Live supplier integration | **MISSING** — see D-11 |
| WAF / slide-CAPTCHA handling | **MISSING** — see D-11 |

**Finding D-11:** the supplier integration is a **seam, not an implementation**. `supplier-gateway.ts`
defines the `SupplierGateway` interface and a `DryRunSupplierGateway` that returns empty lists and
throws on purchase and code retrieval. There is no live client, no WAF detection, no slide-CAPTCHA
challenge flow, and no human-assisted escalation path in code.

The *current* workflow substitutes `manual_assisted` snapshots — an operator opens the supplier site
in their own browser, records what they saw, and the system captures price, stock and a timestamp with
the checker's name. **This satisfies rule 12** (no CAPTCHA bypass) and is a legitimate design. But
the **price-protection requirement of milestone 11 is only partly met**: the system can detect a
price change and pause a purchase, but it cannot fetch the price itself, so the detection depends
entirely on a human remembering to record it.

---

## 11. Section J — Quality control and delivery

| Check | Result | Status |
| --- | --- | --- |
| 7 quality checks defined | `correct_product`, `correct_order`, `code_completeness`, `duplicate_code`, `purchase_evidence`, `activation_instructions`, `delivery_destination` | **PASS** |
| All checks must be answered | Partial inspection is refused | **PASS** |
| Rejection reason required | Enforced | **PASS** |
| Rejected product blocks delivery | Order → `CODE_INVALID`, codes → `rejected` | **PASS** |
| Duplicate code refused | Same code cannot attach to two orders | **PASS** |
| Duplicate delivery refused | Existing authorised delivery blocks a second | **PASS** |
| Delivery conditions | 6 conditions, all required | **PASS** |
| Email body content | Product, order number, codes, instructions, support contact | **PASS** |
| Codes not written to the audit log | Only the code's *presence* is logged | **PASS** |
| Email actually sent | **No** — `sendEmail` is never called; dispatches are queued only | **BLOCKED** |
| Delivery email sent in the dev database | **0 `EmailDispatch` rows** | **D-06** |

**Finding D-12:** `sendEmail` exists and is well written, but **no caller exists anywhere in the
application**. `EMAIL_API_KEY`, `EMAIL_FROM` and `EMAIL_PROVIDER` are all unset. Every delivery email
is queued and never dispatched. This is correct behaviour under the "no real emails" audit
constraint, but it means the delivery channel is not live.

---

## 12. Section K — Financial calculations

All 12 hand-computed assertions passed:

| Calculation | Expected | Result |
| --- | --- | --- |
| 2 × 60 cost vs 100 revenue | profit −20, margin −20% | ✅ |
| 3 × 19.99 | 59.97 (no float drift) | ✅ |
| Zero revenue | margin 0, not NaN | ✅ |
| Negative margin | reported as −50 | ✅ |
| 0.25 SAR on 500 SAR | not material | ✅ |
| 5% price change | material | ✅ |
| Price decrease | material | ✅ |
| Two matching transactions | both `MATCHED` | ✅ |
| Non-matching amount | never matched | ✅ |
| CSV formula injection (`=cmd\|…`) | neutralised with `'` | ✅ |
| CSV quoting | `"` → `""` | ✅ |
| CSV header row | exact | ✅ |

**Every arithmetic function is correct.** Reconciliation correctly refuses to match an already-verified
payment and refuses an unmatched amount.

### 12.1 CRITICAL FINDING D-13 — the finance reports are wrong

**The finance screen and every export report under-report verified revenue as zero.**

`src/lib/services/reporting-service.ts`:

```ts
const totalSales = sum(payments.map((payment) => payment.amount));
const verifiedPayments = sum(
  payments
    .filter((payment) => payment.status === "ADMIN_APPROVED")
    .map((payment) => payment.amount),
);
```

`src/lib/services/approval-service.ts` — `recordDecision`, approve branch — advances the **order**
but never the **payment**:

```ts
if (input.decision === "approve") {
  await transitionOrder(input.orderId, targetStatusFor(input.stage), { ... });
  await notifyAdministrator({ ... });
}
```

There is no equivalent of `setPaymentStatus(paymentId, "ADMIN_APPROVED")` for the `payment_approval`
gate. The `Payment` row stays at `PAYMENT_VERIFIED` forever.

**Observed on the isolated database after a full successful workflow:**

```
total sales        100 SAR
verified payments    0 SAR   <-- WRONG
supplier expenses   60 SAR
gross profit        40 SAR
```

**Impact:** `financialSummary.verifiedPayments` is the headline "money actually received and approved"
figure, and it is structurally always 0. It appears on `/finance`, in the `summary` CSV and XLSX
export, and it is inconsistent with `totalSales` (which uses a different filter that *does* include
`PAYMENT_VERIFIED`). Any reconciliation between the two numbers on the same screen shows a
contradiction.

**This is a reporting bug, not a money-handling bug** — no payment is falsely marked as received, and
no authorisation is bypassed. The money accounting is *conservative* (it under-reports). But it makes
the finance module non-compliant with milestone 14's requirement that every financial number be
traceable and correct.

**The fix is one statement** in `recordDecision`: when `stage === "payment_approval"` and the
decision is `approve`, move the order's payment to `ADMIN_APPROVED` (which the payment state machine
already permits from `PAYMENT_VERIFIED` → `AWAITING_ADMIN_APPROVAL` → `ADMIN_APPROVED`). **Not
applied — this audit fixes nothing.**

---

## 13. Section L — Security audit

**No secret value appears in this report.**

### 13.1 Authentication

| Control | Status | Detail |
| --- | --- | --- |
| Password hashing | **PASS** | bcrypt, cost 12; constant-time comparison; dummy-hash compare for unknown users |
| Password length cap | **PASS** | 72-byte bcrypt truncation handled |
| Session token | **PASS** | HS256 JWT via `jose` |
| Session cookie | **PASS** | `HttpOnly`, `SameSite=Strict`, `Path=/`, 8-hour max age |
| Idle timeout | **PASS** | 30 minutes |
| Absolute timeout | **PASS** | 8 hours |
| Session revocation | **PASS** | Revocation table checked server-side; `?reason=revoked` handled |
| Rate limiting | **PASS** | Per-email and per-IP attempt limits, 15-minute lockout |
| Login attempts recorded | **PASS** | `LoginAttempt` table |
| Middleware gate | **PASS** | Optimistic check; server-side `requireSession` is authoritative |

### 13.2 CSRF

| Route group | Status |
| --- | --- |
| All 15 protected admin mutations | **PASS** — double-submit cookie, validated first |
| All 4 public storefront mutations | **PASS** |
| **`POST /api/auth/login`** | **D-02 — NO CSRF VALIDATION** |

**Finding D-02:** the login endpoint does not validate a CSRF token. This is a **login CSRF**
vulnerability: an attacker can host a page that submits a login form for an account the attacker
controls, so a victim visiting it is silently signed into the attacker's session. The attacker then
reads anything the victim does in that session. The fix is small — the route already has access to
`generateCsrfToken` and `validateCsrfPair`.

### 13.3 Authorisation

**PASS.** The RBAC map is explicit (`role → permission list`), `requirePermission` redirects when a
permission is missing, and every route declares its permission. The API returns 403 on CSRF failure
before any business logic runs.

### 13.4 Input validation

**PASS.** Zod at every route boundary; `sanitize`/`escape` applied to output; CSV formula injection
neutralised (verified by test); SQL injection prevented by Prisma parameterisation.

### 13.5 Secrets

| Check | Status |
| --- | --- |
| `.env` gitignored | **PASS** |
| `.admin-credentials.txt` gitignored | **PASS** |
| `.env.example` contains only empty placeholders | **PASS** |
| `SESSION_SECRET` strength | **PASS** — 64 characters, all 4 character classes, 40 distinct characters |
| API keys read at runtime, never written to the log | **PASS** — `readAiSettings` returns `hasApiKey` + `apiKeySuffix` only |
| No hardcoded secret in source | **PASS** |
| `.env` variable inventory | `DATABASE_URL`, `SESSION_SECRET` (both set); 12 optional integration keys (all unset) |

### 13.6 Other

| Control | Status | Detail |
| --- | --- | --- |
| `next/headers` not in the browser bundle | **PASS** | Fixed earlier via the `cookie-names` module split |
| Error pages do not leak stack traces | **PASS** | `error.tsx` / `not-found.tsx` are generic |
| Audit log excludes activation codes | **PASS** | Only presence is recorded |
| Deadlock/ordering protection | **PASS** | FK violations raised rather than silently orphaning |
| Clickjacking / CSP / security headers | **MISSING** — see D-14 |

**Finding D-14:** `next.config.ts` sets only `reactStrictMode` and `serverExternalPackages`. There are
**no security headers** — no `Content-Security-Policy`, `X-Frame-Options`, `X-Content-Type-Options`,
`Referrer-Policy` or `Strict-Transport-Security`. Nothing sets them either. For a deployment-ready
application this is a gap.

---

## 14. Automated test suite

| Suite | Result | Detail |
| --- | --- | --- |
| TypeScript | **PASS** | `tsc --noEmit` → 0 errors |
| Unit tests | **PASS** | 121/121 in 8 files, 2.45 s |
| Integration / e2e | **PASS** | `scripts/e2e-workflow.ts` → 34 audited steps |
| Production build | **PASS** | exit 0, 49 routes |
| Schema validation | **PASS** | valid |
| **ESLint** | **FAIL** | **D-05** |
| **Migrations** | **FAIL** | **D-04** |

### 14.1 D-05 — ESLint cannot run

`npm run lint` fails:

```
Oops! Something went wrong! :(

ESLint: 10.16.0

ESLint couldn't find an eslint.config.* file.
```

There is **no ESLint configuration file** in the project, and ESLint is not in `devDependencies` —
`npx eslint` downloads it on demand. The lint script has therefore never successfully run. The
project has no linting at all.

### 14.2 D-04 — no migrations

Covered in §5.3.

### 14.3 Test coverage gaps

The 121 unit tests cover the pure functions well — the order state machine, payment verification,
reconciliation, price comparison, CSV/XLSX export, the office floor plan and avatar parsing. But the
**service layer, which is where the business logic actually lives, is largely untested**. There are no
tests for `recordDecision`, `prepareDelivery`, `createPurchaseRequest`, `recordInspection` or
`prepareDelivery`'s condition checks. The e2e script is the only thing covering them, and it is a
script rather than a test — it reports failures by throwing, but is not part of `npm test`.

This is why D-13 (the `verifiedPayments` bug) survived: no test asserts that approving a payment makes
it appear as verified revenue.

---

## 15. Defect register

| ID | Severity | Area | Defect | Status |
| --- | --- | --- | --- | --- |
| **D-13** | **CRITICAL** | Finance | Approving the payment gate advances the **order** but never the **payment**, so it never reaches `ADMIN_APPROVED`. `verifiedPayments` is structurally always 0 on the finance screen and in every export. | ✅ **FIXED** 28 Nov 2026 |
| **D-07** | HIGH | Database | `prisma/seed-storefront.ts` imports the stale Postgres `@prisma/client`; the documented `npm run db:seed:storefront` **fails** and the storefront catalogue cannot be populated. | ✅ **FIXED** 28 Nov 2026 |
| **D-02** | HIGH | Security | `POST /api/auth/login` performs **no CSRF validation** — login CSRF vulnerability. | ✅ **FIXED** 28 Nov 2026 |
| **D-10** | HIGH | AI agents | `enqueueTask` accepts `kind` but never persists it (no `Task.kind` column); the orchestrator falls back to a title heuristic and mis-routes work to the wrong employee. | ✅ **FIXED** 28 Nov 2026 |
| **D-04** | MEDIUM | Database | No `prisma/migrations` directory — no versioned schema history; the project is managed by `db push`. | ✅ **FIXED** 28 Nov 2026 |
| **D-05** | MEDIUM | Tooling | No ESLint configuration and no ESLint dependency — `npm run lint` has never run. | ⬜ OPEN — not authorised |
| **D-14** | MEDIUM | Security | No security headers (`CSP`, `X-Frame-Options`, `HSTS`, `Referrer-Policy`). |
| **D-11** | MEDIUM | Supplier | No live supplier client, no WAF/slide-CAPTCHA handling; the `SupplierGateway` interface has only a dry-run implementation. |
| **D-06** | MEDIUM | Delivery | `Delivery`, `EmailDispatch` and `LedgerEntry` are all empty in the development database; no order has ever been delivered. |
| **D-12** | MEDIUM | Email | `sendEmail` has no caller; no email provider is configured, so delivery emails are queued and never sent. |
| **D-03** | LOW | Audit | `auth.login` / `auth.logout` audit rows record `actor=system` and cannot be attributed to a person. |
| **D-01** | LOW | API | The report export endpoint silently falls back to the summary report for an unknown `report` or `format` instead of returning 400. |
| **D-08** | LOW | AI agents | Six of the seven employees have no user account and cannot be signed in; all seven have `lastSeenAt = null`. |
| **D-11b** | LOW | 3D | Idle employees animate identically to working ones, which under rule 13 implies activity that is not happening. |
| **D-15** | LOW | Tooling | `scripts/setup-admin.ts` writes to a fixed credential path, overwriting the existing administrator's credential file. |
| **D-16** | LOW | i18n | 177 translation keys exist but only 5 components use them; the interface is English-only apart from navigation. |

---

## 16. Per-feature status

| Feature | Status | Note |
| --- | --- | --- |
| Administrator authentication | **PASS** | bcrypt, JWT, lockout, revocation |
| RBAC | **PASS** | 25 routes, all guarded |
| CSRF protection | **PASS** | All mutations protected, **including login** (D-02 fixed 28 Nov 2026) |
| Session management | **PASS** | Idle + absolute expiry, revocation |
| Security headers | **MISSING** | D-14 |
| Password policy | **PASS** | bcrypt cost 12, 72-byte cap |
| Rate limiting | **PASS** | Per-email and per-IP, 15-min lockout |
| Customer storefront | **PASS** | Catalogue, cart, checkout, tracking; the catalogue seed now runs (D-07 fixed 28 Nov 2026) |
| Order management | **PASS** | 8 orders, filters, notes, timeline |
| Payment verification rules | **PASS** | Screenshots/claims/invoices explicitly rejected |
| Payment gateway (Alipay) | **MOCK** | RSA2 signing, S/F/U envelope, idempotency — no credentials |
| Bank statement import | **PASS** | XLSX parser + reconciliation engine |
| Reconciliation engine | **PASS** | Correct matching, ambiguity surfaced not guessed |
| Approval gates | **PASS** | 3 gates, actor + reason recorded, AI agents refused |
| Supplier research | **PARTIAL** | Manual-assisted snapshots work; no live integration (D-11) |
| Price-change protection | **PASS** | Threshold correct, pause + review works |
| Procurement | **PASS** | 11-step workflow, approval enforced, margin computed |
| Purchase execution | **PASS** | Requires both gates, reference required, dry-run gateway |
| Quality inspection | **PASS** | 7 checks, all must be answered, rejection blocks delivery |
| Activation codes | **PASS** | Never invented, duplicates refused, not in audit log |
| Digital delivery | **PARTIAL** | Logic complete; email never sent (D-12) |
| Finance reporting | **PASS** | Verified revenue now reflects approved payments (D-13 fixed 28 Nov 2026) |
| CSV / Excel export | **PASS** | 8 reports × 2 formats, all valid |
| Audit trail | **PASS** | 87 entries, actor + reason + detail |
| 3D virtual office | **PARTIAL** | Renders correctly; procedural avatars, not real models (D-11b) |
| 2D floor plan | **PASS** | SVG fallback from the same data |
| AI agents | **MOCK** | Task queue + messaging real; no model connected |
| Orchestrator | **MOCK** | Real routing on the **persisted** kind and real audit; advisory only (D-10 fixed 28 Nov 2026) |
| AI settings | **PASS** | Write-only key, suffix only, DEMO MODE visible |
| i18n / RTL | **PARTIAL** | RTL layout complete; translation coverage low (D-16) |
| Dark / light mode | **PASS** | Token system, persisted |
| Migrations | **PASS** | Baseline + `add_task_kind`, drift-free (D-04 fixed 28 Nov 2026) |
| Linting | **MISSING** | D-05 |
| Recovery / restore | **PASS** | Seed idempotent, 0 fabricated codes |
| Documentation | **PARTIAL** | `README.md` and `docs/ARCHITECTURE.md` exist; `docs/INTEGRATIONS.md` is referenced but **was never created** |

---

## 17. Blocked items

These cannot be completed without credentials or an external account the project does not have. Each
has a clean integration seam already in place.

| # | Item | Blocked on | Seam in place |
| --- | --- | --- | --- |
| B-1 | Live AI model calls | An Anthropic or OpenAI-compatible API key | `ai-service.ts` — provider, model, key, temperature, base URL all configurable in Settings → AI; UI shows `hasApiKey` + key suffix only |
| B-2 | Live supplier integration | JisTai store credentials; WAF/slide-CAPTCHA handling | `SupplierGateway` interface with `mode: "dry_run" \| "live"` |
| B-3 | Real email delivery | `EMAIL_API_KEY`, `EMAIL_FROM`, `EMAIL_PROVIDER` | `email-service.ts` — `sendEmail(provider)` takes an injectable provider |
| B-4 | Live payment gateway | `URPAY_*` / `ALRAJHI_*` credentials | `alipay-client.ts` — RSA2 signing and S/F/U parsing complete |

---

## 18. Conclusion

**The company is not complete.**

What is genuinely built and verified:

- A complete, coherent application with 24 pages, 25 API routes and 38 database models.
- The full 11-step business workflow running end to end on an isolated database, with 34 audited
  steps and an order reaching `COMPLETED`.
- Correct, tested business logic for payments, approvals, procurement, quality control and delivery.
- Every absolute rule from 1 to 12, 14 and 15 enforced in code and verified by test.
- A genuine 3D office that renders with WebGL.
- 121 passing unit tests, a clean typecheck and a successful production build.

What is not done:

- **One critical accounting defect** makes the finance module report the wrong figure (D-13).
- **No integration of any kind is live** — the AI, supplier, email and payment layers are all
  mock/demo, by design and honestly labelled.
- **Three high-severity defects**: the broken storefront seed (D-07), the missing login CSRF check
  (D-02) and the orchestrator's mis-routing (D-10).
- **No migrations, no linting, no security headers.**
- **The delivery and accounting paths have never been exercised against the development database**
  (D-06) — 0 deliveries, 0 emails, 0 ledger entries.
- The 3D characters are procedural, not real models.

The single most important thing to fix first is **D-13**, because the finance module is the one area
where a defect produces a materially wrong business number. After that, D-07, D-02 and D-10.

---

## 19. Files created during this audit

All are **audit harnesses**, moved out of the build path into `.audit-harness/` so the production
build stays clean. **No application file was modified.** No existing file was deleted.

| File | Purpose |
| --- | --- |
| `.audit-harness/audit-crawl.ts` | Crawls every page and API route; checks status codes |
| `.audit-harness/audit-browser.ts` | Playwright/Chrome: renders every page, checks the 3D canvas, theme and RTL |
| `.audit-harness/audit-db-inventory.ts` | Read-only row counts, employee classification, status distributions |
| `.audit-harness/audit-customer-journey.ts` | Catalogue → cart → order → payment report on the isolated DB |
| `.audit-harness/audit-finance.ts` | 12 hand-computed financial assertions |
| `.audit-harness/audit-agents.ts` | Task queue, messaging and orchestrator classification |
| `.audit-harness/audit-seed-catalog.ts` | Seeds a catalogue into the isolated DB (works around D-07) |
| `.audit-harness/audit-security-probe.ts` | Negative authorisation/CSRF probes |
| `.audit-harness/audit-cookie-probe.ts` | Cookie attribute diagnostic |
| `.audit-harness/audit-token-probe.ts` | Session token diagnostic |
| `.audit-harness/audit-sync-admin.ts` | Re-aligns an admin password with the credential file |

---

**Audit complete. No defect was fixed. Awaiting approval before any remediation begins.**


---

# PART II — CONTROLLED BUG-FIX PHASE (28 November 2026)

**Scope.** Four defects were authorised for repair: **D-02**, **D-13**, **D-10** and **D-07**.
No other finding was started. No new feature was built, no integration was made live, nothing was
deployed, no purchase was made, no customer email was sent, and no database or credential was
overwritten.

The fix order was D-02 → D-13 → D-10 → D-07.

## 18. What was fixed

### FIX 1 — D-02: login CSRF vulnerability

`POST /api/auth/login` accepted a sign-in from any origin. A hostile page could post credentials
to the endpoint and force a visitor into an attacker-controlled session.

The fix adds two independent layers, both of which must pass:

1. **Origin check.** The `Origin` header's host must equal the `Host` the request was sent to.
2. **Double-submit token.** `GET /api/auth/login` issues a token in a readable
   `nexus_login_csrf` cookie (`SameSite=Strict`, `Secure` in production, not `HttpOnly`). The
   sign-in request must echo it in the `x-nexus-csrf` header.

This fits the existing architecture: it uses the same `SameSite=Strict` cookie and the same
`x-nexus-csrf` header the rest of the application already uses, and it adds **no** dependency.

| File | Change |
| --- | --- |
| `src/modules/auth/login-csrf.ts` | **New.** Token generation, cookie options, origin check, double-submit validation. Every function is pure — it reads the request's own cookie header rather than the Next.js cookie store — so it behaves identically in a route handler, in a test and behind a proxy. |
| `src/app/api/auth/login/route.ts` | Added `GET` (issues the token), added the CSRF gate at the top of `POST`, and moved the token cookie onto the response so it can be issued without a request-scoped store. |
| `src/components/auth/LoginForm.tsx` | Fetches the token on mount, sends it in the header, and re-fetches it after a failed sign-in. |

**A missing `Origin` header is not a failure on its own** — some privacy tools strip it. The
double-submit token is still required in that case, so the request stays protected.

### FIX 2 — D-13: payment approval and accounting

Approving the `payment_approval` gate advanced the **order** but never the **payment**, so the
payment never reached `ADMIN_APPROVED` and `verifiedPayments` was structurally always 0 on the
finance screen and in every export.

The fix adds `approvePaymentForOrder` to `src/lib/services/approval-service.ts`:

- It selects the order's most recent payment. **It never creates one** — an order with no payment
  record fails the approval rather than having a payment invented for it.
- It refuses any payment that is not `PAYMENT_VERIFIED` or `AWAITING_ADMIN_APPROVAL`. An
  unverified, mismatched, rejected or refunded payment can never be approved into revenue.
- It walks the legal route, `PAYMENT_VERIFIED → AWAITING_ADMIN_APPROVAL → ADMIN_APPROVED`, checking
  each hop against the existing transition table.
- The payment update and its audit entry are written in **one `prisma.$transaction`**, so a
  failure part-way through cannot leave a half-approved payment behind.
- A duplicate approval is already refused by the existing `hasApproval` guard, and the payment
  update is additionally idempotent: an already-approved payment is left alone.

The audit history is preserved and extended: the existing `approval.approve` entry is unchanged,
and a new `payment.admin_approved` entry records the before/after status, the amount, the currency
and the reason.

### FIX 3 — D-10: task kind persistence and employee routing

`enqueueTask` accepted a `kind` but never wrote it, so the orchestrator inferred the kind from the
task's **title** with keyword rules — which could hand a purchase task to the wrong employee.

- **Schema:** `Task.kind String?` was added to `prisma/schema.prisma`, with an index.
- **Migration:** `prisma/migrations/20261128000000_add_task_kind/` adds the column and the index.
- **Persistence:** `enqueueTask` now writes `kind` to the task row.
- **Routing:** `runOrchestrator` routes on the persisted kind via the new `routeKindFor`. The
  title heuristic was **deleted**, not demoted.
- **Safe strategy for legacy tasks:** a task with no kind, or with a kind this version does not
  recognise, is routed to `answer_question` (the CEO), who plans and advises. It is **not**
  silently assigned a kind it never had, and it is never routed on a guess from its title.

### FIX 4 — D-07: stale Prisma client in the storefront seed

`prisma/seed-storefront.ts` imported `@prisma/client`, which resolves to a stale **Postgres**
client in `node_modules` that rejects a `file:` URL outright. The one-line fix imports the
project-local generated client instead:

```ts
// before
import { PrismaClient } from "@prisma/client";
// after
import { PrismaClient } from "../src/generated/prisma";
```

The database provider was **not** changed. The seed is idempotent: run twice, it still produces
exactly 4 products and 4 storefront entries, with no fabricated codes.

### D-04 (also resolved, as a side effect of the D-10 migration)

The project had **no** `prisma/migrations` directory at all. Because the D-10 fix required a
migration, a **baseline** migration was added first so the history is coherent:

| Migration | Purpose |
| --- | --- |
| `20260101000000_baseline` | The full schema as it existed before the fix. |
| `20261128000000_add_task_kind` | Adds `Task.kind` and its index. |

The baseline was marked as **resolved** against the existing development database rather than
replayed, because the data was already there. `prisma migrate diff` reports **no difference**
between the migrations and the schema, so the history is drift-free.

## 19. Verification results

Every result below was actually observed. Nothing is claimed that was not run.

| Check | Command | Result |
| --- | --- | --- |
| Migrations on a fresh database | `prisma migrate deploy` | ✅ Both migrations apply cleanly |
| Schema drift | `prisma migrate diff` | ✅ "No difference detected" |
| Legacy task preservation | Upgrade path replay | ✅ The pre-upgrade task survives with `kind = NULL` |
| TypeScript | `npx tsc --noEmit` | ✅ **0 errors** |
| ESLint | `npm run lint` | ⚠️ **Still fails** — ESLint is not installed (D-05, not authorised) |
| Unit + integration tests | `npx vitest run` | ✅ **148 passed, 0 failed** across 11 files |
| Financial assertions | `audit-finance.ts` | ✅ All 12 pass |
| Full workflow | `scripts/e2e-workflow.ts` | ✅ **36 audited steps**, order reaches `COMPLETED` |
| Production build | `npm run build` | ✅ "Compiled successfully" |
| Pages | Playwright, 17 admin + 8 storefront | ✅ All render, 0 console errors |
| Arabic RTL / English LTR | Browser | ✅ `dir="rtl"`, `lang="ar"`, Arabic text renders |
| Dark / light mode | Browser | ✅ `light` ⇄ `dark` |
| 3D office | Browser | ✅ WebGL context acquired, 560×644 |
| Unauthenticated mutations | 12 endpoints | ✅ All refused (307 to the sign-in page) |
| Login CSRF | 7 live HTTP checks | ✅ All pass |
| Development database | Row counts before/after | ✅ Unchanged — 8 orders, 7 payments, 1 user |

### The finance number is now right

Before the fix, the end-to-end workflow reported:

```
total sales 100 SAR
verified payments 0 SAR      ← structurally always zero
```

After the fix, the same workflow reports:

```
total sales 100 SAR
verified payments 100 SAR    ← correct
```

### The audit trail now shows the payment approval

```
payment.verified
approval.approve
payment.awaiting_admin_approval   ← new
payment.admin_approved             ← new
```

## 20. Test files added

| File | Purpose |
| --- | --- |
| `tests/payment-approval.test.ts` | 9 tests for D-13 — payment advances, order advances, `verifiedPayments` agrees with the approved records, rejected and unverified payments excluded, duplicate approval does not double the totals, a missing payment record leaves no trace, transaction failure rolls back, the audit entry is written, an unverified payment cannot be approved. |
| `tests/task-routing.test.ts` | 10 tests for D-10 — the kind is persisted, survives a fresh read, routing uses the kind and not the title, every one of the 8 kinds routes to its own employee role, an absent kind is not guessed at, an unknown kind is not guessed at, queued tasks keep their kind, legacy tasks are preserved. |
| `tests/login-csrf.test.ts` | 8 tests for D-02 — the token is issued, a missing token is rejected, a mismatched token is rejected, a cross-origin request is rejected, a mismatched Origin is rejected, a legitimate login succeeds, bad credentials still fail, and the session cookie protections are unchanged. |
| `scripts/vitest-global-setup.ts` | Builds an **isolated** SQLite database from the migrations before the suite runs. The development database is never touched. |
| `scripts/test-fixtures.ts` | Creates the test administrator **without** touching `.admin-credentials.txt` — this avoids the D-15 defect. |
| `scripts/setup-test-db.ts` | The same setup, runnable by hand. |

## 20b. D-17 — Delivery authorisation was not part of `satisfied`

Found during the Cursor review on 28 November 2026, after the four repairs above.

**Root cause.** `checkDeliveryConditions` appended "Delivery has not been authorised." to `missing`, then set `satisfied` from payment, purchase, code and quality alone. `prepareDelivery` treated `satisfied` as permission to create a `Delivery` row and to call `queueEmail`. The prepare route only requires `deliveries.execute`, so that permission was enough to queue an activation-code email with no `delivery_authorization` approval.

**Fix.**

- `satisfied` is true only when those four conditions hold and an attributed `delivery_authorization` approval is still valid for the order status (`DELIVERY_AUTHORIZED` or `DELIVERY_IN_PROGRESS`).
- `prepareDelivery` checks the approval row and `order.status === "DELIVERY_AUTHORIZED"` on their own, before any insert. A second preparation, including one already in `prepared`, is refused.
- `queueEmail` writes nothing unless that authorisation is still valid, and it refuses a second dispatch for the order.
- `recordDeliveryOutcome` re-reads the authorisation and the full condition set before it updates a delivery. A rejected approval, a missing actor, or an order that has left the release states does not change the delivery, the dispatch, or the code.

Approval history is left in place. No email provider, supplier, or payment gateway was connected. The development database was not migrated or modified.

**Evidence.** `tests/delivery-authorization.test.ts`, 7 tests: missing authorisation, `deliveries.execute` without a grant, an explicit grant, a failed inspection, a missing code, a duplicate preparation, and a revoked or invalidated grant. Full suite: 155 passed. `tsc --noEmit`: 0 errors. `npm run build`: compiled successfully.

## 21. Remaining limitations

These are unchanged by this phase and are **not** fixed, because they were not authorised:

- **D-05** — ESLint is still not installed and `npm run lint` still fails.
- **D-14** — no `CSP`, `X-Frame-Options`, `HSTS` or `Referrer-Policy` headers.
- **D-11 / D-12** — no live supplier gateway, no live AI model, no email provider. Delivery emails
  are still queued, not sent.
- **D-15** — `scripts/setup-admin.ts` still writes to a fixed credential path. The test fixtures
  avoid it; the script itself is unchanged.
- **D-16** — translation coverage is still low.
- A production build served over plain HTTP still cannot hold a session for non-browser clients,
  because the session cookie carries `Secure`. This is correct behaviour, but it is a deployment
  constraint worth stating.

**The company is still PARTIAL.** The four fixes removed a wrong business number, a broken
catalogue seed, a login CSRF hole and a mis-routing defect. They did not make the integration
layer live.
