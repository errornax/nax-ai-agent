# Architecture

## Principles

1. **The workflow is the contract.** Business rules live in
   `src/lib/workflow/`, not in route handlers. A handler moves an order; it
   does not decide whether it may.
2. **Explicit column lists.** Anything customer-facing selects its fields
   explicitly. `Product.unitPrice` (the supplier cost) cannot leak through an
   accidental spread or `include`.
3. **Nothing invented.** If a value is unknown — bank details, an activation
   code, an API response — the system says so. It never substitutes a
   plausible-looking placeholder.
4. **Every mutation is audited.** The audit writer is the single entry point.
5. **Fail closed.** Missing configuration, a missing session, a missing
   permission or a missing approval each stop the operation.

---

## Layers

```
Route (app/, storefront/)
        │
        ▼
Service / Module  (lib/workflow/, modules/*)
        │
        ▼
Data (prisma)
```

- **Route layer** — HTTP concerns only: parse input, call a service, shape the
  response. No business rules.
- **Service / module layer** — the business rules. Enforces the state
  machine, permissions, availability and audit requirements.
- **Data layer** — Prisma models. SQLite in development; the schema is
  portable to Postgres.

`src/server/` holds server-only data loaders that are safe to call from
server components.

---

## Workflow state machine

`src/lib/workflow/order-state-machine.ts`

A single transition table defines every legal move. `assertTransition`
throws `TransitionError` on an illegal move, which the service layer converts
into a rejected request rather than a silent no-op.

The three administrator gates are modelled as `Approval` rows with a stage, a
status and an attributed actor. A gate is only satisfied by an approval with a
recorded actor — there is no implicit or anonymous approval path.

`src/lib/workflow/payment-verification.ts` enforces that a payment can only
become `verified` with a gateway reference and one of:

- `gateway_api_callback`
- `gateway_api_query`
- `manual_bank_confirmation`

`screenshot`, `customer_claim` and `invoice` are explicitly rejected.

---

## Authentication

`src/modules/auth/`

| File | Responsibility |
|---|---|
| `password.ts` | bcrypt hashing, policy, dummy-hash timing equalisation |
| `session.ts` | JWT issue/verify, cookie policy, idle and absolute expiry |
| `csrf.ts` | Double-submit cookie generation and validation |
| `login-protection.ts` | Per-account and per-IP rate limiting |
| `permissions.ts` | The seven roles and the permission table |
| `guards.ts` | `requireSession` / `requirePermission` for pages |
| `auth-service.ts` | Sign-in, sign-out, session revocation, audit writes |

### Session design

Sessions are stateless signed JWTs, so they survive a server restart without
a session store lookup on the hot path. Two things keep that safe:

- A **session id** (`sid`) is embedded in the token and recorded in the
  `Session` table. `isSessionRevoked` checks that table, so a revoked session
  stops working immediately rather than at token expiry.
- A **lastSeen** claim enforces the 30-minute idle timeout independently of
  the 8-hour absolute expiry.

### Two layers of protection

`src/middleware.ts` performs an optimistic token check and redirects
unauthenticated requests. This is a fast path filter, not the authority — the
authoritative check is `requireSession` in `src/modules/auth/guards.ts`, which
consults the revocation table and the user record.

### CSRF

The session cookie is `SameSite=Strict`, which blocks the browser from
sending it cross-site. CSRF protection adds a second, independent layer: a
random token in a readable cookie that must be echoed in the
`x-nexus-csrf` header. The storefront has no session, so it relies entirely on
this double-submit mechanism.

---

## Design system

`src/app/globals.css` defines the token system once:

- Surfaces — `--nx-bg`, `--nx-surface`, `--nx-surface-elevated`, `--nx-surface-inset`
- Accent — `--nx-accent` with hover and active variants
- Status — `--nx-success`, `--nx-warning`, `--nx-error`, `--nx-info`
- Text — `--nx-text`, `--nx-text-secondary`, `--nx-text-muted`, `--nx-text-subtle`
- Borders, elevation, focus ring, overlay, chart palette

Dark is the default on `:root`; light overrides the same variable names under
`[data-theme="light"]`. Because every component reads the variables, switching
themes needs no component changes.

### RTL

`dir` is set on the document root by the i18n provider. The layout uses
logical properties (`ms-`, `me-`, `start-`, `end-`, `text-start`, `border-e`)
rather than left/right, so Arabic re-flows the layout correctly instead of
mirroring it. The only direction-dependent code is the mobile drawer
animation, which flips its offset based on `direction`.

### Motion

`framer-motion` handles transitions. A global `prefers-reduced-motion` rule
collapses animation durations, and a manual `data-reduce-motion` attribute
provides a second opt-out.

---

## Storefront

`src/modules/storefront/`

- `catalog.ts` — catalogue queries. `PUBLIC_PRODUCT_SELECT` is the allow-list
  of customer-visible fields.
- `cart.ts` — server-side cart keyed by an opaque cookie token. Prices are
  always re-read from the database, so a tampered client cannot set its own
  price.
- `checkout.ts` — validates the cart, creates the order and its line items,
  and issues a tracking access code.

**Orders are never marked paid at checkout.** The order is created with an
`initiated` payment. Payment verification is a separate, explicitly
authorised step.

The `StorefrontProduct` table is deliberately separate from `Product`. The
supplier record holds the cost; the storefront record holds the curated
customer-facing content and selling price. Nothing joins the two in a
customer-facing query.

---

## Audit trail

`src/lib/audit.ts`

`writeAuditLog` is the only way to record a business action. Payloads are
serialised defensively — dates become ISO strings, BigInt becomes a string,
and anything circular becomes `"[unserialisable]"` rather than throwing.

Authentication events (login, logout, failed login, blocked login, admin
account creation, session revocation) are audited alongside business events.

---

## Logging

`src/lib/logger.ts`

Emits one JSON object per line in production and a readable line in
development. Keys that look like credentials — `password`, `token`, `secret`,
`otp`, `iban`, `cardNumber` and similar — are replaced with `"[redacted]"`
before output.

---

## Testing

`tests/` uses Vitest. The suite covers the parts where a silent mistake would
be costly:

- the workflow state machine, including that no administrator gate can be
  skipped;
- payment verification, including that a screenshot is rejected;
- password hashing and the RBAC table;
- storefront quantity validation and checkout input;
- that the public product select-list cannot contain a cost field.

---

## Integration seams

External systems are reached through explicit interfaces rather than being
called directly:

- `SupplierGateway` (`src/lib/workflow/supplier-gateway.ts`) — the only
  implementation is `DryRunSupplierGateway`, which never contacts the supplier
  and never performs a purchase.
- `integrations` (`src/config/index.ts`) — declares the environment variables
  each integration needs and reports whether it is configured, without ever
  exposing a value.
