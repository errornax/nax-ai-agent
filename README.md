# NEXUS AI CORPORATION

AI-powered digital products company: virtual 3D office, AI employees, customer
storefront, financial workflows, supplier procurement and digital product delivery.

Local URL: <http://localhost:3000>

---

## Quick start

```bash
npm install
npm run db:push          # create the SQLite database from the schema
npm run db:seed          # company roster, workstations, supplier
npm run db:seed:storefront   # customer-facing catalogue
npm run setup:admin      # create the first administrator (one-time)
npm run dev
```

Then open <http://localhost:3000> — you will be redirected to `/login`.

`npm run setup:admin` writes the generated password to `.admin-credentials.txt`
(git-ignored). Read it once, store it in a password manager, then delete the file.

### Two entry points

| Surface | URL | Access |
|---|---|---|
| Operations console | `/` | Administrator session required |
| Customer storefront | `/storefront` | Public |

### Useful commands

| Command | Purpose |
|---|---|
| `npm run dev` | Development server (webpack) |
| `npm run build` | Production build |
| `npm run typecheck` | TypeScript, no emit |
| `npm test` | Vitest suite |
| `npm run db:studio` | Prisma Studio |
| `npm run db:reset` | Reset the database (destructive) |
| `npm run setup:admin` | One-time administrator creation |

---

## The business workflow

Every order follows one audited state machine. No step can be skipped, and the
three administrator gates are hard requirements.

```
placed → payment_initiated → payment_verified → admin_approved
       → product_verified → purchase_prepared → purchase_approved
       → purchase_executed → code_retrieved → quality_passed
       → delivery_authorized → delivered → accounted
```

Any in-flight order may be cancelled. The transition table lives in
`src/lib/workflow/order-state-machine.ts` and is enforced in
`src/lib/services/order-service.ts`.

### Administrator gates

| Gate | Unlocks | Permission |
|---|---|---|
| `order_approval` | `admin_approved` | `orders.update` |
| `purchase_approval` | `purchase_approved` | `purchases.approve` |
| `delivery_authorization` | `delivery_authorized` | `deliveries.authorize` |

---

## Project structure

```
src/
  app/
    (app)/          Authenticated console — sidebar, top nav, shell
    (auth)/         Login and setup (no shell)
    storefront/     Public customer-facing store
    api/            Route handlers
  components/
    layout/         Shell, sidebar, top nav, breadcrumbs, search
    ui/             Design-system primitives
    providers/      Theme, i18n, toasts
    store/          Storefront components
    auth/           Login form
  lib/
    workflow/       State machine, payment rules, approvals, supplier seam
    i18n/           Translations (en / ar)
    audit.ts        Audit trail writer
    logger.ts       Structured logging with redaction
    prisma.ts       Client singleton
  modules/
    auth/           Passwords, sessions, CSRF, RBAC, guards
    storefront/     Catalogue, cart, checkout
    payments/       Administrator-configured instructions
  server/           Server-only data loaders
  config/           Runtime configuration and integration status
prisma/             Schema, migrations, seeds
scripts/            setup-admin
tests/              Vitest suite
docs/               Architecture and status
```

---

## Design system

Dark and light themes, English and Arabic with genuine RTL layout. Tokens are
CSS custom properties defined once in `src/app/globals.css`; components never
hard-code a colour.

The layout uses logical CSS properties (`ms-`, `me-`, `start-`, `end-`,
`text-start`), so switching to Arabic re-flows the interface rather than
mirroring it.

Reduced-motion preferences are honoured from the OS, and can be toggled
manually from the settings panel.

---

## Security

- **Passwords** — bcrypt, cost 12. Plain-text passwords are never stored,
  logged or returned.
- **Sessions** — signed JWT (HS256) in an httpOnly, SameSite=Strict cookie.
  8-hour absolute expiry, 30-minute idle timeout. Revocable server-side.
- **CSRF** — double-submit cookie on every mutating request, for both the
  console and the storefront.
- **Login protection** — rate limited per account (5) and per IP (20) in a
  15-minute window. Unknown emails are compared against a dummy hash so that
  timing does not reveal whether an account exists.
- **RBAC** — seven roles, permission-based. See `src/modules/auth/permissions.ts`.
- **Audit** — every business action, login, logout and failed login is written
  to `AuditLog`.

`SESSION_SECRET` is **required in production** — the process refuses to start
without it. Generate one with `openssl rand -base64 48`.

---

## Integrations

No integration is active until its credentials are supplied. The application
starts and runs without them, and the health endpoint reports which are
configured.

| Integration | Required environment variables |
|---|---|
| urpay | `URPAY_API_KEY`, `URPAY_MERCHANT_ID` |
| Al Rajhi | `ALRAJHI_API_KEY`, `ALRAJHI_MERCHANT_ID` |
| Supplier | `SUPPLIER_API_KEY` |
| Email | `EMAIL_API_KEY`, `EMAIL_FROM` |

See `.env.example`. **Never commit real credentials.**

---

## Absolute rules

The build enforces the rules from the master instructions:

1. No real purchases are possible — the supplier gateway is dry-run only.
2. Payment verification requires a real gateway reference and an accepted
   verification method. A screenshot is never proof of payment.
3. Products are never delivered without an explicit administrator
   authorisation, a recorded payment approval, a confirmed purchase and a
   passed quality inspection.
4. Activation codes are never invented — retrieval throws in dry-run mode.
5. Bank details are administrator-configured. Nothing is ever invented.
6. Supplier cost is never exposed to customers; storefront queries select an
   explicit column list that excludes it.
7. Every business action is persisted and auditable.
8. Every financial action requires explicit authorisation.

---

## Documentation

- [`CURSOR_HANDOFF.md`](CURSOR_HANDOFF.md) — the full architecture, the conventions and how to work in this project
- [`HANDOFF.md`](HANDOFF.md) — the project handoff: what was fixed on 28 November 2026 and what comes next
- [`FULL_AUDIT_REPORT.md`](FULL_AUDIT_REPORT.md) — the full audit and the repair record
- [`KNOWN_ISSUES.md`](KNOWN_ISSUES.md) — every open issue, most severe first
- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) — module map and design decisions
- [`docs/PROJECT_STATUS.md`](docs/PROJECT_STATUS.md) — milestone progress

> `docs/INTEGRATIONS.md` was referenced here but never existed. The integration status now lives in
> `KNOWN_ISSUES.md` under "Blocked items" and in `CURSOR_HANDOFF.md` section 11.

---

Administrator: n.wwe5566@gmail.com
Supplier: https://wzyp.cn/shop/jistai
