# Project status

Last updated: 28 November 2026

> **Audit status.** A full audit was completed on 27 November 2026 and four defects were repaired
> on 28 November 2026 under a controlled fix phase. See `FULL_AUDIT_REPORT.md` for the audit and the
> repair record, `KNOWN_ISSUES.md` for what remains open, and `HANDOFF.md` for the handoff.

---

## Milestones

| # | Milestone | Status |
|---|---|---|
| 1 | Project foundation | ✅ Complete |
| 2 | Design system and UX | ✅ Complete |
| 3 | Authentication and authorization | ✅ Complete |
| 4 | Customer storefront | ✅ Complete |
| 5 | AI agent runtime | ⚠️ Partial — queue, messaging and orchestrator are real; the model is a deterministic local reasoner in DEMO MODE |
| 6 | Saudi payment and bank reconciliation | ⚠️ Partial — reconciliation engine and XLSX parser are real; no live gateway |
| 7 | Administrator approval center | ✅ Complete — 3 gates, attributed actors, audited |
| 8 | Interactive 3D virtual office | ⚠️ Partial — WebGL scene renders; avatars are procedural, not scanned models |
| 9 | Digital human employees | ⚠️ Partial — 7 employees with roles, desks and task queues |

---

## What is built

### Milestone 1 — Foundation

- Next.js 16 (App Router), TypeScript, Tailwind CSS 4, Prisma 6, SQLite, Zod
- Full data model: users, roles, employees, workstations, tasks, messages,
  customers, orders, order items, suppliers, products, payments, approvals,
  verifications, purchases, activation codes, inspections, deliveries, email
  dispatch, ledger entries, audit log
- Order workflow state machine with a single transition table
- Payment verification rules that reject screenshots as proof
- Administrator approval gates with attributed actors
- Supplier gateway seam (dry-run only — no real purchases possible)
- Audit trail writer, structured logger with credential redaction
- Modular directory structure with per-domain module folders
- Health-check endpoint, error boundary, 404, loading skeletons

### Milestone 2 — Design system

- Token-based colour system for dark and light themes
- Sidebar, top navigation, breadcrumbs, global search (⌘K), notification
  centre, account menu, page headers
- Component library: Button, Input, Select, Table, Dialog, ConfirmDialog,
  Dropdown, StatusBadge, Toast, BarChart, Sparkline, EmptyState, Skeleton
- English and Arabic with genuine RTL via logical CSS properties
- Reduced-motion support (OS preference plus manual override)
- Responsive across desktop, tablet and mobile

### Milestone 3 — Authentication and authorization

- bcrypt password hashing (cost 12), policy enforcement, dummy-hash timing
  equalisation
- Signed JWT sessions in httpOnly SameSite=Strict cookies
- 8-hour absolute expiry, 30-minute idle timeout, server-side revocation
- Double-submit CSRF protection on the console and the storefront
- Login rate limiting: 5 per account, 20 per IP, per 15 minutes
- Seven roles with a permission table; sensitive permissions isolated
- Protected routes via middleware plus authoritative server-side guards
- Audit records for login, logout, failed login, blocked login and account
  creation
- One-time administrator setup script that refuses to run twice and writes the
  generated password to a git-ignored file

### Milestone 4b — Repair phase (28 November 2026)

Four defects found by the audit were repaired:

- **D-02** — `POST /api/auth/login` now requires both an `Origin`/`Host` match and a
  double-submit CSRF token. See `src/modules/auth/login-csrf.ts`.
- **D-13** — approving the payment gate now advances the **payment** to `ADMIN_APPROVED` in the
  same transaction as the order, so `verifiedPayments` is correct.
- **D-10** — `Task.kind` is a real database column with a migration; the orchestrator routes on
  the persisted kind and the title heuristic was removed.
- **D-07** — the storefront seed imports the correct generated Prisma client and runs.

### Milestone 4 — Customer storefront

- Home, catalogue, product detail, search, cart, checkout, confirmation,
  order tracking, contact
- Public product projection that structurally cannot expose supplier cost
- Server-side cart with live price re-read and quantity validation
- Checkout collecting name, email, product, quantity, total and payment
  method, generating a unique order number
- Payment instructions that are administrator-configured — never invented
- Order confirmation with a tracking reference and a real status timeline
- **Orders are not marked paid at checkout and nothing is delivered.**

---

## Verification performed

Last verified 28 November 2026, against the production build.

- `npm run typecheck` — **0 errors**
- `npm test` — **148 tests passing across 11 files** (includes DB-backed integration tests
  against an isolated SQLite database)
- `npm run build` — succeeds ("Compiled successfully")
- `npm run lint` — **fails**: ESLint is not installed (D-05, still open)
- `npx prisma migrate deploy` on a fresh database — both migrations apply cleanly
- `npx prisma migrate diff` — **"No difference detected"** (no schema drift)
- `scripts/e2e-workflow.ts` — **36 audited steps**, order reaches `COMPLETED`, and the finance
  report now shows `verified payments 100 SAR` (it was 0 before D-13)
- 12 hand-computed financial assertions — all pass
- Browser checks — 17 admin + 8 storefront pages render with 0 console errors; Arabic RTL and
  English LTR both switch correctly; dark/light mode switches; the 3D office acquires a WebGL
  context
- 12 unauthenticated mutation endpoints — all refused
- 7 live login-CSRF checks — all pass
- The development database was **not** damaged: 8 orders, 7 payments, 1 user, unchanged

---

## Known limitations

> The full list, with severities and the ones fixed in the repair phase, is in `KNOWN_ISSUES.md`.

1. **No real payment integration.** The urpay and Al Rajhi gateways are
   declared seams; no credentials are configured and no API calls are made.
2. **No bank statement import or transaction matching.** That is Milestone 6.
3. **The 3D office and the approval centre are built**, but the avatars are
   procedural rather than scanned digital-human models.
4. **The approval centre** records an attributed actor, a reason and an audit
   entry for every decision, and refuses an AI employee outright.
5. **No live AI model.** The task queue, the employee roles, the orchestrator routing and the
   audit trail are all real, and the agent output is genuinely advisory. The reasoning itself is a
   deterministic local reasoner, clearly labelled DEMO MODE, not a connected model.
6. **Payment instructions are unset**, so the storefront confirmation reports
   that instructions are pending rather than showing placeholder bank details.
7. **Order confirmation e-mails are queued, not sent** — outbound email needs
   a provider.
8. **`next build` uses `--webpack`.** Turbopack fails to resolve the Prisma
   external module in Next.js 16.4.6.
9. **No ESLint configuration or dependency** — `npm run lint` has never run (D-05).
10. **No security headers** (`CSP`, `X-Frame-Options`, `HSTS`, `Referrer-Policy`) (D-14).
11. **The schema history was created on 28 November 2026.** There was no
    `prisma/migrations` directory before, so a baseline migration was added
    alongside the `add_task_kind` migration.

---

## Decisions taken that may need review

1. **Webpack over Turbopack** for build and dev, due to the Prisma external
   module resolution failure.
2. **The administrator setup script writes the password to a file** rather
   than printing it, so it does not enter shell history or transcripts.
3. **Sessions are stateless JWTs** with a revocation table, rather than
   server-side session objects. This trades an immediate lookup for the
   ability to revoke; the lookup happens on every authenticated request.
4. **`StorefrontProduct` is a separate table from `Product`** so the supplier
   cost is structurally unreachable from customer-facing queries.
5. **The mobile drawer animation is the only direction-specific code** in the
   layout; everything else relies on logical CSS properties.
