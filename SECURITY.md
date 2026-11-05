# Security model

The threat that matters most for a cash business is not a stranger on the internet; it is a
signed-in person doing something they shouldn't, and then hiding it. The controls below are
built for both.

## Identity and sessions

| Control | Where |
|---|---|
| Passwords hashed with scrypt (N=2^15), random salt, NFKC-normalised, upgradeable parameters | `apps/api/src/core/security/password.ts` |
| Password policy: 10–128 chars, not the username, not trivially weak (length over complexity, NIST 800-63B) | `packages/shared/src/schemas/common.ts` |
| Admin-set passwords must be changed at first sign-in; nothing else is reachable until then | `auth.guard.ts` |
| Account lockout after 5 failures: 15 min, doubling, max 24 h | `auth.service.ts` |
| Per-IP failure cap (30 / 15 min) and route rate limits | `auth.service.ts`, `@Throttle` |
| Equal-time sign-in for unknown usernames (dummy hash) | `auth.service.ts` |
| Session = 256-bit random token in an `HttpOnly; Secure; SameSite=Strict; __Host-` cookie; only an HMAC of it is stored | `session.service.ts`, `tokens.ts` |
| Sessions expire after 8 h idle / 7 days absolute; password change and deactivation revoke sessions | `session.service.ts` |
| Users see and end their own sessions; managers can sign someone out everywhere | `/auth/sessions`, `/employees/:id/sessions` |

Deliberate trade-off: a locked account is reported as "locked" (rather than "wrong password"), which
tells the person their username exists. For a staff-only system the clarity is worth more than the
small enumeration risk.

## Authorisation

- **Deny by default.** A global guard requires a valid session on every route unless it is marked `@Public()`.
- **Permissions are checked on the server for every request** in the branch the request acts in
  (`X-Branch-Id`, verified against the employee's assignments).
- **No privilege escalation.** A non-owner can only grant permissions they hold, with limits no
  higher and scopes no wider than their own; can't edit roles they hold; can't edit their own
  account's roles or status; can't touch an owner.
- **Owners can't be locked out.** The last active owner can't be deactivated.
- Unknown permission keys are never granted; limits and scopes on permissions that don't support
  them are dropped (`packages/shared/src/permissions/resolve.ts`, unit-tested).

## Requests

- CSRF: `SameSite=Strict` cookies **plus** a required `X-Requested-With: pos` header on every
  state-changing request **plus** an Origin allow-list.
- Strict input validation with shared zod schemas; 256 KB body limit; ids format-checked.
- Errors return a stable code and a request id; stack traces and SQL never leave the server.
- API responses: `Cache-Control: no-store`, `default-src 'none'` CSP, Helmet headers.
- Web: strict CSP (`script-src 'self'`, no inline scripts or styles, no third-party origins), HSTS,
  `frame-ancestors 'none'`, `noindex`.

## Data integrity

- The audit log (and, from Phase 1, every money and stock record) is **append-only**: a database
  trigger refuses UPDATE, DELETE and TRUNCATE.
- The API connects as `pos_app`, a role that owns no tables, so it can't drop the trigger or alter
  tables, and has no UPDATE/DELETE rights on append-only tables. Migrations and backups use the
  owner role in separate one-off containers.
- Every change and its audit row are written in one serializable transaction. Secrets (hashes,
  tokens, passwords) are redacted from audit snapshots.

## Deployment

- Only Caddy is exposed; database and API sit on an internal Docker network.
- Containers run with `no-new-privileges`, dropped capabilities, and the API with a read-only
  filesystem as a non-root user.
- `install.sh` generates every secret; `.env` is created with mode 600 and never committed.
- Nightly `pg_dump` backups (plus one at first start), kept 14 days, written atomically; the owner
  sees backup status on the dashboard.

## Not done yet (planned)

- Two-factor sign-in (TOTP) for remote access, and PIN switching on registered tills (Phase 1).
- Device registration enforcement for till routes (Phase 1, with the till).
- Off-site backup copy other than a mounted drive; restore from the System page (Phase 4).
- Signed licence files and signed update packages (Phase 4).
- External penetration test before the first install for a store other than Jamrex.
