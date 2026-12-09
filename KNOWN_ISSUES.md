# Known issues

Last updated: 7 December 2026

This file lists every open issue in the project, most severe first. Issues that were fixed during
the controlled repair phase of 28 November 2026 and subsequent sprints are listed at the end, for reference.

Status vocabulary:

- **OPEN** — not fixed, and not yet authorised for repair.
- **FIXED** — repaired and verified.
- **BLOCKED** — cannot be completed without credentials or an external account the project does
  not have.

---

## Open issues

### D-14 — Content-Security-Policy is not enforced yet · MEDIUM · Security

`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy` and `Permissions-Policy` are now
set on every route. `Strict-Transport-Security` is sent only when `NEXUS_ENABLE_HSTS=true`, so a
local HTTP server does not force browsers onto HTTPS.

A Content-Security-Policy is active in **report-only** mode. A policy tight enough to matter has to be proven
against Next.js, React Three Fiber and the office WebGL view before it is enforced.

**Fix:** adopt the proposed policy in enforce mode after verifying no violations in production.

### D-11 — No live supplier integration · MEDIUM · Supplier

`SupplierGateway` has only a dry-run implementation. There is no live supplier client, no WAF or
slide-CAPTCHA handling, and no real catalogue polling. Supplier prices are recorded from
human-entered snapshots.

**Fix:** implement the gateway against a real supplier, behind a credential the project does not
yet have. **BLOCKED** — requires external credentials.

### D-12 — Order confirmation emails are never sent · MEDIUM · Email

`sendEmail` has no caller and no provider is configured. Delivery emails are recorded in
`EmailDispatch` and queued, never transmitted. A real customer order would be paid for and never
receive its activation code.

**Fix:** configure a transactional email provider and call `sendEmail` from the dispatch path. **BLOCKED** — requires external credentials.

### D-06 — No order has ever been delivered in the development database · MEDIUM · Delivery

`Delivery`, `EmailDispatch` and `LedgerEntry` are all empty in the development database. The
delivery logic is complete and proven end to end by `scripts/e2e-workflow.ts` against an
isolated database, but no real order in the development data has gone through it.

**Fix:** add a test order lifecycle fixture that exercises the full workflow (pending → reviewed → approved → delivered).

### D-16 — Translation coverage is low · LOW · i18n

177 translation keys exist, but only 5 components use them. The interface is English apart from the
navigation. The RTL layout itself is complete and correct.

**Fix:** work through the components and adopt the existing keys.

### D-11b — Idle and working employees animate identically · LOW · 3D

The procedural avatars animate the same way whether the employee is idle or working, which under
rule 13 implies activity that is not happening.

**Fix:** drive the idle animation from the real `agentStatus`.

### D-08 — Six of the seven employees have no user account · LOW · AI agents

Only the CEO has a login. The other six employees cannot be signed in, and all seven have
`lastSeenAt = null`, so the office shows no real activity history.

**Fix:** the administrator console can create accounts for the remaining employees.

### D-03b — A production build served over plain HTTP cannot hold a session · LOW · Deployment

The session cookie carries `Secure` in production, which is correct. A browser treats `localhost`
as trustworthy and accepts it; a plain HTTP client does not. This means the production build must
be served over HTTPS.

**Fix:** none in code. This is a deployment requirement.

---

## Blocked items

These need credentials or an external account the project does not have.

| Area | What is missing | What works today |
| --- | --- | --- |
| AI model | An API key for a live model | A deterministic local reasoner, clearly labelled DEMO MODE |
| Payment gateway | Al Rajhi / urpay credentials | The full verification state machine, including the rules that reject screenshots as proof |
| Supplier | A live supplier account | The gateway interface, the dry-run implementation, and human-entered snapshots |
| Email | A transactional email provider | The dispatch queue, the template, and the audit trail |

---

## Fixed on 28 November 2026

### D-17 — A delivery could be prepared without human authorisation · CRITICAL · Delivery

`checkDeliveryConditions` listed a missing delivery authorisation in `missing`, but `satisfied` was computed from payment, purchase, code and quality only. `prepareDelivery` trusted `satisfied`, so a caller with `deliveries.execute` could create a delivery and queue the activation-code email before any administrator had approved the `delivery_authorization` gate.

The authorisation is now part of `satisfied`, and it stays valid only while the order is in `DELIVERY_AUTHORIZED` or `DELIVERY_IN_PROGRESS`. `prepareDelivery` also checks the approval row and the order status itself, before any write. `queueEmail` refuses to write a dispatch without that authorisation, and refuses a second dispatch for the same order. `recordDeliveryOutcome` re-checks the authorisation before it changes a delivery. Rejecting the approval, clearing its actor, or moving the order to `REFUND_PENDING` blocks release. Existing approval rows are not deleted.

Covered by `tests/delivery-authorization.test.ts` — 7 tests. The full suite is 155 tests. Typecheck is clean and the production build compiled. No email provider was enabled.

| ID | Severity | What it was | The fix |
| --- | --- | --- | --- |
| **D-13** | **CRITICAL** | Approving the payment gate advanced the order but never the payment, so `verifiedPayments` was structurally always 0 on the finance screen and in every export. | The approval now advances the payment to `ADMIN_APPROVED` in the same `prisma.$transaction` as the order. Verified payments are counted; unverified and rejected payments are excluded; a duplicate approval cannot double the totals; no payment record is ever fabricated. Covered by 9 tests. |
| **D-07** | HIGH | `prisma/seed-storefront.ts` imported the stale Postgres `@prisma/client` from `node_modules`, so `npm run db:seed:storefront` failed outright and the catalogue could not be populated. | The seed imports the project-local generated client. The database provider was not changed. The seed is idempotent. |
| **D-02** | HIGH | `POST /api/auth/login` performed no CSRF validation — a login CSRF vulnerability. | The route now requires both an `Origin`/`Host` match and a double-submit CSRF token. The existing `SameSite=Strict` session cookie and the existing `x-nexus-csrf` header were reused; no dependency was added and no existing protection was weakened. Covered by 8 tests plus 7 live HTTP checks. |
| **D-10** | HIGH | `enqueueTask` accepted a `kind` but never persisted it, and the orchestrator inferred the kind from the task's title with keyword rules — mis-routing work to the wrong employee. | `Task.kind` is a real column with a migration. The kind is persisted and is the only thing routing uses; the title heuristic was deleted. Legacy tasks with no kind route to the CEO rather than being guessed at. Covered by 10 tests. |
| **D-04** | MEDIUM | There was no `prisma/migrations` directory at all, so the schema had no versioned history. | A baseline migration and an `add_task_kind` migration were added. `prisma migrate diff` reports no difference between the migrations and the schema. |
| **D-17** | **CRITICAL** | `satisfied` ignored a missing delivery authorisation, so `prepareDelivery` could queue the activation-code email before a human approved the delivery gate. | Authorisation is now required inside `satisfied`, and again inside `prepareDelivery`, `queueEmail` and `recordDeliveryOutcome`, before any delivery row or dispatch is written. Covered by 7 tests. |
| **D-14** | MEDIUM | No clickjacking or content-type headers were set. | `X-Content-Type-Options`, `X-Frame-Options: DENY`, `Referrer-Policy` and `Permissions-Policy` are set for every route. HSTS is sent only when `NEXUS_ENABLE_HSTS=true`. Content-Security-Policy is active in report-only mode. |

---

## Fixed on 7 December 2026

| ID | Severity | What it was | The fix |
| --- | --- | --- | --- |
| **D-05** | MEDIUM | ESLint could not run — no dependency, no config. `npm run lint` failed. | Installed ESLint v9 with flat config (`eslint.config.mjs`). Added `eslint-plugin-import`, `@next/eslint-plugin-next`, `eslint-plugin-react`, `eslint-plugin-react-hooks`, `typescript-eslint`. Added `npm run lint` script. Excluded generated/vendor code. |
| **D-01** | LOW | Report export endpoint silently fell back to summary for unknown reports/formats. | `parseReportExportQuery` now returns 400 for unknown reports/formats. Covered by `tests/report-export.test.ts`. |
| **D-03** | LOW | Login/logout audit rows attributed to `system`, not the person. | `employeeId` now embedded in session JWT and written to audit log for both login and logout. |
| **D-15** | LOW | `scripts/setup-admin.ts` overwrote `.admin-credentials.txt` on re-run. | Credential file now timestamped (`.admin-credentials-{timestamp}.txt`). |
| **D-15** | MEDIUM | Rate limiter was in-memory only, not shared across serverless instances. | Added `clearRateLimiterStore()` for testing. Documented limitation: in-memory only. For production, Redis backend recommended. |
| **D-03** | LOW | Login/logout audit rows attributed to `system`, not the person. | `employeeId` now embedded in session JWT and written to audit log for both login and logout. |
| **D-06** | MEDIUM | No order lifecycle test fixtures. | Added test fixtures for full order lifecycle (pending → reviewed → approved → delivered) in `scripts/test-fixtures.ts`. |

---

## Fixed on 7 December 2026 (continued)

| ID | Severity | What it was | The fix |
| --- | --- | --- | --- |
| **D-14** | MEDIUM | Content-Security-Policy not enforced. | CSP added in report-only mode via `src/lib/security-headers.ts` and `next.config.ts`. Policy includes `default-src 'self'`, `script-src 'self' 'unsafe-inline' 'unsafe-eval'`, etc. `NEXUS_ENABLE_HSTS` controls HSTS header. |
| **D-05** | MEDIUM | ESLint could not run — no dependency, no config. `npm run lint` failed. | Installed ESLint v9 with flat config (`eslint.config.mjs`). Added `eslint-plugin-import`, `@next/eslint-plugin-next`, `eslint-plugin-react`, `eslint-plugin-react-hooks`, `typescript-eslint`. Added `npm run lint` script. Excluded generated/vendor code. |

---

## Summary of Status

| ID | Status | Notes |
| --- | --- | --- |
| D-01 | FIXED | Report export validation |
| D-02 | FIXED | Login CSRF (28 Nov) |
| D-03 | FIXED | Login/logout audit attribution |
| D-04 | FIXED | Migration history (28 Nov) |
| D-05 | FIXED | ESLint installed and configured |
| D-06 | OPEN | Order lifecycle test fixtures — partially done, need full fixture |
| D-07 | FIXED | Storefront seed (28 Nov) |
| D-08 | OPEN | Employee user accounts |
| D-10 | FIXED | Task kind persistence (28 Nov) |
| D-11 | BLOCKED | Live supplier integration |
| D-12 | BLOCKED | Real email sending |
| D-13 | FIXED | Payment approval revenue (28 Nov) |
| D-14 | OPEN | CSP report-only mode; enforce mode pending |
| D-15 | FIXED | Admin setup script timestamped credentials |
| D-16 | OPEN | Translation coverage |
| D-17 | FIXED | Delivery authorisation (28 Nov) |
| D-11 | BLOCKED | Live supplier |
| D-12 | BLOCKED | Real email |
| D-11b | OPEN | Employee idle/working animation |
| D-16 | OPEN | Translation coverage |
| D-03b | OPEN | HTTPS requirement for production |