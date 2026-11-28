# Known issues

Last updated: 28 November 2026

This file lists every open issue in the project, most severe first. Issues that were fixed during
the controlled repair phase of 28 November 2026 are listed at the end, for reference.

Status vocabulary:

- **OPEN** — not fixed, and not yet authorised for repair.
- **FIXED** — repaired and verified.
- **BLOCKED** — cannot be completed without credentials or an external account the project does
  not have.

---

## Open issues

### D-05 — ESLint cannot run · MEDIUM · Tooling

`npm run lint` fails with `'eslint' is not recognized`. There is no ESLint dependency and no
`eslint.config.*` file. The `lint` script exists in `package.json`, which makes it look like
linting is covered when it is not.

This is why D-13 survived: no automated test asserted that approving a payment makes it count as
verified revenue.

**Fix:** install ESLint, add a flat config, and run it in CI.

### D-14 — No security headers · MEDIUM · Security

The application sets no `Content-Security-Policy`, `X-Frame-Options`, `Strict-Transport-Security`
or `Referrer-Policy` header. `X-Frame-Options` in particular would close clickjacking on the
approval screens, where a single click has financial consequences.

**Fix:** add the headers in `next.config.ts`.

### D-11 — No live supplier integration · MEDIUM · Supplier

`SupplierGateway` has only a dry-run implementation. There is no live supplier client, no WAF or
slide-CAPTCHA handling, and no real catalogue polling. Supplier prices are recorded from
human-entered snapshots.

**Fix:** implement the gateway against a real supplier, behind a credential the project does not
yet have.

### D-12 — Order confirmation emails are never sent · MEDIUM · Email

`sendEmail` has no caller and no provider is configured. Delivery emails are recorded in
`EmailDispatch` and queued, never transmitted. A real customer order would be paid for and never
receive its activation code.

**Fix:** configure a transactional email provider and call `sendEmail` from the dispatch path.

### D-06 — No order has ever been delivered in the development database · MEDIUM · Delivery

`Delivery`, `EmailDispatch` and `LedgerEntry` are all empty in the development database. The
delivery logic is complete and is proven end to end by `scripts/e2e-workflow.ts` against an
isolated database, but no real order in the development data has gone through it.

**Fix:** none needed in code. Run the workflow against a scratch database, or use a real order once
email is configured.

### D-03 — Login and logout audit rows are not attributed to a person · LOW · Audit

`auth.login` and `auth.logout` are recorded with `actor=system`, so they cannot be tied to the
account that performed them. Every other audited action names a real actor.

**Fix:** pass the session's employee id into the audit call in the login and logout routes.

### D-01 — The report export endpoint silently falls back · LOW · API

An unknown `report` or `format` query parameter returns the summary report in CSV rather than a
400. A caller asking for a report that does not exist receives valid-looking data for a different
report, which is the wrong failure mode for a financial export.

**Fix:** validate the parameters and return 400 on an unknown value.

### D-08 — Six of the seven employees have no user account · LOW · AI agents

Only the CEO has a login. The other six employees cannot be signed in, and all seven have
`lastSeenAt = null`, so the office shows no real activity history.

**Fix:** the administrator console can create accounts for the remaining employees.

### D-11b — Idle and working employees animate identically · LOW · 3D

The procedural avatars animate the same way whether the employee is idle or working, which under
rule 13 implies activity that is not happening.

**Fix:** drive the idle animation from the real `agentStatus`.

### D-15 — The administrator setup script overwrites the credential file · LOW · Tooling

`scripts/setup-admin.ts` writes to the fixed path `.admin-credentials.txt` in the project root. If
it is ever run against a database that already has an administrator, it refuses — but if it is run
after the credential file has been moved or renamed, it silently creates a new one. During the
audit this script clobbered the real administrator's credential file.

**Partial mitigation in place:** `scripts/test-fixtures.ts` creates the test administrator without
touching that file, and the test suite uses it.

**Fix:** make the output path a parameter, defaulting to a timestamped name.

### D-16 — Translation coverage is low · LOW · i18n

177 translation keys exist, but only 5 components use them. The interface is English apart from the
navigation. The RTL layout itself is complete and correct.

**Fix:** work through the components and adopt the existing keys.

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

| ID | Severity | What it was | The fix |
| --- | --- | --- | --- |
| **D-13** | **CRITICAL** | Approving the payment gate advanced the order but never the payment, so `verifiedPayments` was structurally always 0 on the finance screen and in every export. | The approval now advances the payment to `ADMIN_APPROVED` in the same `prisma.$transaction` as the order. Verified payments are counted; unverified and rejected payments are excluded; a duplicate approval cannot double the totals; no payment record is ever fabricated. Covered by 9 tests. |
| **D-07** | HIGH | `prisma/seed-storefront.ts` imported the stale Postgres `@prisma/client` from `node_modules`, so `npm run db:seed:storefront` failed outright and the catalogue could not be populated. | The seed imports the project-local generated client. The database provider was not changed. The seed is idempotent. |
| **D-02** | HIGH | `POST /api/auth/login` performed no CSRF validation — a login CSRF vulnerability. | The route now requires both an `Origin`/`Host` match and a double-submit CSRF token. The existing `SameSite=Strict` session cookie and the existing `x-nexus-csrf` header were reused; no dependency was added and no existing protection was weakened. Covered by 8 tests plus 7 live HTTP checks. |
| **D-10** | HIGH | `enqueueTask` accepted a `kind` but never persisted it, and the orchestrator inferred the kind from the task's title with keyword rules — mis-routing work to the wrong employee. | `Task.kind` is a real column with a migration. The kind is persisted and is the only thing routing uses; the title heuristic was deleted. Legacy tasks with no kind route to the CEO rather than being guessed at. Covered by 10 tests. |
| **D-04** | MEDIUM | There was no `prisma/migrations` directory at all, so the schema had no versioned history. | A baseline migration and an `add_task_kind` migration were added. `prisma migrate diff` reports no difference between the migrations and the schema. |
