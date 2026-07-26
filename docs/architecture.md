# Architecture and security

How Frontier for All is put together, why it is put together that way, and what
it does and does not record.

## Why this exists at all

The obvious version of this product is not buildable. Three approaches were
considered and ruled out before the first line was written, and the shape of
what remains is a direct consequence.

**Proxying personal subscription OAuth.** Routing a person's Gemini, ChatGPT or
Claude subscription through a third party proxy. Google explicitly banned this
in February 2026 and mass-suspended accounts over it, including paying
subscribers. OpenAI's "Sign in with ChatGPT" works only inside their own Codex
tooling. Anthropic withdrew third party support for the equivalent. All three
doors are shut, and walking through them anyway gets users banned. Frontier does
not build toward this.

**Relaying one shared key through an open proxy.** Handing everyone access to a
single public or quickstart credential. The terms that come with those
credentials forbid use "on behalf of any third party" and ban load that is not
from an individual logged in user. The predictable outcome is the credential
being killed, which ends free access for everybody rather than spreading it.

**Using a provider that offers real OAuth delegation.** OpenRouter, GitHub
Models and Hugging Face all do sanctioned delegation properly. They also all
have thin free quotas by design: OpenRouter penalises zero-spend accounts at
around 50 requests a day, GitHub Models caps around 10 to 50 a day, Hugging Face
gives a one-time credit and stops. Real delegation, not enough of it to matter.

Meanwhile the providers with genuinely generous recurring free tiers (Groq at
roughly 14,400 requests a day, Cerebras at roughly 1M tokens a day, Mistral at
roughly 1B tokens a month) have no OAuth at all. API key only.

No provider combines real OAuth delegation with a generous ongoing free quota.
So Frontier builds the OAuth layer itself and sits in front of whichever
provider actually has the quota.

The consequence that keeps this legitimate: **each user's own key only ever
serves that same user's own requests.** There is no shared secret, no pooling,
and no traffic on a credential from anyone but the person who owns it. That is
the same thing the user would be doing with the key on their own machine, with
the key handling taken off their hands.

## The pieces

```
    Partner site                     CLI or coding agent
         |                                    |
   authorization code                   device grant
     with PKCE                          (RFC 8628)
         |                                    |
         +----------------+-------------------+
                          |
                 Frontier (Next.js on Vercel)
                          |
        +-----------------+------------------+
        |                 |                  |
   Supabase Auth     Postgres          Supabase Vault
   (who the user     (clients,         (the provider
    is at Frontier)   tokens,           key, encrypted
                      prefs, audit)     at rest)
                          |
                   provider adapter
                          |
                        Groq
```

**Next.js App Router on Vercel.** Every OAuth endpoint and the proxy are route
handlers on the Node runtime. Every page that touches user data is dynamic.

**Supabase Auth.** Frontier's own accounts, by email magic link. This is
identity into Frontier and nothing else. It is not the provider credential and
it is not what partner sites receive.

**Postgres.** Clients, tokens, preferences, audit, and the short-lived state of
both OAuth flows.

**Supabase Vault.** The provider keys. Covered in its own section below.

## Data model

| Table | Holds | Who can read it |
| --- | --- | --- |
| `oauth_clients` | Registered sites and CLIs, redirect URIs, hashed client secret, declared capability requirements | Any signed in user (the consent screen has to name the app, and state what it needs) |
| `oauth_auth_codes` | Authorization codes in flight, hashed, with the PKCE challenge | Service role only |
| `oauth_tokens` | Access and refresh token hashes, scoped per client, with family lineage | The owning user, read only |
| `device_codes` | Device flow state, hashed device code, plain user code | Service role only |
| `provider_keys` | A pointer to a vault secret, plus a four character hint | The owning user, read only |
| `model_preferences` | Global default and per-client overrides, plus the hint flag | The owning user, read only |
| `audit_log` | One metadata row per proxied call | The owning user, read only |
| `rate_limit_windows` | Fixed-window counters per token | Service role only |
| `vault_access_log` | One row per key decrypt | The owning user, read only |
| `security_alerts` | Anomaly notices shown on the dashboard | The owning user, read only |

Row level security is on for all ten. Reads on the dashboard go through the
signed in user's JWT, so the policies do real work rather than sitting behind a
service role that ignores them. Writes go through server actions that establish
the session first and then use the service role. The user id in a write never
comes from a form field.

The three tables with no policies at all (`oauth_auth_codes`, `device_codes`,
`rate_limit_windows`) are service role only by design. The Supabase linter flags
this as an informational notice, which is the correct reading: RLS enabled with
no policy denies everyone, which is exactly what is wanted.

### One deliberate deviation from the original spec

The spec's data model lists `oauth_tokens` as holding `token` and
`refresh_token`. The implementation stores `token_hash` and
`refresh_token_hash`, both SHA-256 hex.

The reason: a database dump, a backup, a support engineer with read access, or a
SQL injection in some future feature should not yield working credentials.
Hashing costs nothing here because Frontier only ever needs to look a token up,
never to display it. The same reasoning applies to authorization codes, device
codes and client secrets, all of which are stored hashed.

## Supabase Vault, and why

Provider keys are the one thing in this system that is directly valuable to
steal. They are stored in Supabase Vault rather than in a Postgres column.

Vault encrypts each secret with authenticated encryption using a root key held
outside the database. The root key is not in the table, not in `pg_dump` output,
not in a PITR snapshot, and not reachable from SQL. What lands in a database
dump is ciphertext.

`provider_keys` has no column that could hold a plaintext key. There is nothing
to accidentally select, log, or serialise into an API response, because the
column does not exist.

Three SECURITY DEFINER functions are the entire interface:

- `store_provider_key(user_id, provider, secret, label, priority)` writes to
  Vault and upserts the pointer row.
- `reveal_provider_key(user_id, provider, token_id, client_id)` decrypts, logs
  the access, and runs the anomaly check.
- `delete_provider_key(user_id, provider)` removes the pointer and the vault
  entry together.

`EXECUTE` on all three is revoked from `public`, `anon` and `authenticated`, and
granted to `service_role` alone. A leaked publishable key or a stolen user JWT
cannot call them.

Exactly one place in the application calls `reveal_provider_key`: the
`revealKey` function in the proxy route handler. The decrypted value lives in a
local variable, goes into an outbound `Authorization` header, and is never
written to a log, a response body, or another table.

## The OAuth flows

Both are standard. Nothing here was invented.

### Authorization code with PKCE, RFC 7636

S256 only. The `plain` method is rejected. PKCE is required on every
authorization request, including from confidential clients, because there is no
reason not to.

- Authorization codes are 32 random bytes, stored hashed, valid for 60 seconds,
  single use.
- Redirect URIs match exactly. No prefix matching, no wildcards, no subdomain
  patterns.
- An unknown client or an unregistered redirect URI renders an error page rather
  than redirecting. Sending an error to an unverified address is how open
  redirectors get built.
- Consent is per client and is shown every time until the user approves.
- Redemption claims the code with a conditional `UPDATE ... WHERE consumed_at IS
  NULL`, so two simultaneous exchanges resolve to one winner.
- Replaying a code revokes the entire token family it produced. That is why
  `oauth_auth_codes` carries a `token_family_id`.

### Device authorization grant, RFC 8628

- Device codes are 32 random bytes, stored hashed.
- User codes are eight characters from a 29 character alphabet that omits 0, O,
  1, I, L, U and V, formatted as ABCD-EFGH. Roughly 40 bits of entropy, expiring
  in ten minutes, which is a poor target for guessing.
- Polling faster than the advertised interval returns `slow_down`.
- Approval requires a signed in Frontier user, and the approval screen names the
  tool and the model before anything is granted. It states any capability the
  tool declared, in the same three forms the browser consent screen uses: both
  screens call `requirementStateFor`, so they decide identically rather than
  similarly.
- Claiming is a conditional `UPDATE ... WHERE status = 'approved'`, so two
  racing polls cannot both get a token.

## Token model

**Scoping.** Every token row carries a `client_id`. The proxy resolves the
bearer to that row and uses its client. A token issued to site A is not usable
by site B: not at the proxy, not at refresh (which checks the presenting client
and revokes the family on mismatch), and not at revoke (which silently ignores
another client's token).

**Lifetimes.** Access tokens last one hour. Refresh tokens last thirty days.

**Rotation.** Every refresh issues a new pair and retires the old one in the
same operation, recording `replaced_by` so the lineage is visible.

**Reuse detection.** Presenting a refresh token that has already been rotated
revokes the whole family. The reasoning is that Frontier cannot distinguish a
buggy client retrying from an attacker replaying a stolen token, and the cost of
being wrong in one direction (a user signs in again) is much lower than in the
other (an attacker keeps a working credential indefinitely).

**Revocation, three ways.**

1. The user revokes one app on their dashboard. Every token for that pairing
   dies, plus any authorization code or approved device code still in flight.
   Other apps are untouched. There is no revoke-everything button anywhere in
   the product, deliberately: losing one integration should never cost a user
   all of them.
2. The partner calls `/revoke` on sign out. Revokes that family.
3. Frontier revokes a family automatically on refresh token reuse, authorization
   code replay, or a refresh presented by the wrong client.

Revocation is a database write with no cache in front of it, so it takes effect
on the next request.

## Model selection, enforced in one place

The product rule is that the user chooses the model, not the partner. In the
code that rule lives entirely in `resolveModelChoice` in `lib/models.ts`, and it
is worth reading, because it is short.

Order of resolution:

1. Load the user's preferences: the global default row (`client_id IS NULL`) and
   any override row for this specific client.
2. The override wins if it exists, otherwise the global default.
3. If the preferred provider is not one the user has connected, fall back to
   their first connected provider.
4. Read `allow_model_hint` from whichever row applied. It defaults to false and
   there is no path that sets it except the user's own checkbox for that app.
5. Only if it is true, and only then, does the `model` field from the request
   body replace the chosen model.
6. Read the capability requirements the client declared, if any, and compare them
   against what the catalogue publishes about whichever model won. This does not
   change the model. It attaches a verdict to it: `eligible`, and the list of
   requirements the model is published as not meeting.

Step six is the only place a partner has any say at all, and it is worth being
precise about how little. A requirement can narrow the set of models Frontier
will run for that app; it cannot pick from the set, and it cannot express a
provider or a model id, because every requirement key is also a key of the
`Capabilities` type and that is checked at compile time in `lib/capabilities.ts`.
A model whose capabilities are unknown satisfies every requirement, which is the
same lag-tolerance that keeps a retired model selectable.

Three properties follow, and all three are true in the code rather than only in
this document:

- The `model` field is deliberately absent from the forwarded-fields allow list
  in `lib/proxy/body.ts`. The proxy sets `model` itself from the resolved
  choice. A partner's value cannot reach the provider by accident, only through
  the one explicit branch above.
- A hint selects a model, never a provider. Nothing a partner sends can move a
  user's traffic to a different provider or a different key.
- A declared requirement is read after the model has been chosen, never before.
  A hinted model is checked against the requirements too, so declaring a
  capability narrows what a hint can do rather than widening it.

Every audit row records `model_source`, so a user can see which of the three
paths ran for any call.

## The proxy path

`POST /api/v1/chat/completions`, in order:

1. **Authenticate.** Hash the bearer token, look it up, reject if missing,
   expired, revoked, or belonging to a disabled client.
2. **Check the origin.** If the request carries an `Origin`, it must be one of
   the token's client's registered origins. If not, 403. Not merely a missing
   CORS header: an outright refusal.
3. **Check the scope.** `inference` must be present.
4. **Sanitise the body.** Allow list, described above. Reject non-JSON, empty
   `messages`, or bodies over 1 MB.
5. **Spend rate limit budget.** An atomic Postgres function increments a fixed
   window counter and returns the remaining allowance, or -1 when over.
6. **Resolve the model.** From the user's preferences, as above.
7. **Check the declared capabilities.** If the client declared requirements and
   the resolved model is published as not meeting them, stop with a 409 whose
   body is addressed to the user rather than the developer, and deep links to
   that app's row on their dashboard. Before the chain is built and before any
   key is decrypted, so a refusal costs the user no quota.
8. **Build the provider chain.** The chosen provider first, then anything else
   the user has connected, in their stored priority order.
9. **Decrypt.** `reveal_provider_key` for the current provider in the chain.
10. **Call upstream.** On a 429 with another provider left in the chain, move on
    to the next one. On any other error, return it.
11. **Stream through.** The response body is piped straight to the caller. A
    transform in the middle copies every byte untouched and reads only the
    `usage` block from the final SSE chunk.
12. **Audit.** One metadata row, written when the stream closes.

The 409 in step seven is a deliberate exception to the rule that Frontier does
not second-guess a provider. Everywhere else an unknown capability is treated as
workable and the provider gets to answer for itself; here, a capability the
catalogue positively records as absent is refused locally, because the
alternative is spending a request from someone's free tier to be told the same
thing less clearly.

The provider adapter layer is a small interface in `lib/providers/types.ts`.
Each provider is an `openAiCompatibleAdapter`: a base URL, a curated model
catalogue with whatever the provider publishes about what each model can do, and
the published shape of its free tier. Groq, Cerebras, Mistral and
OpenRouter are all registry entries. Adding a fifth is another entry, not a
change to the proxy.

One thing the adapters deliberately do not have is a "list models" call.
Fetching a provider's live catalogue would mean decrypting a user's key
somewhere other than the proxy, which is the one rule this codebase does not
bend. The catalogues are therefore curated and will lag a provider by a little.
A model the user has already saved is kept selectable even when it is not in the
catalogue, and the model the user chose is sent upstream exactly as chosen.

## Rate limiting

Per token, enforced by Frontier, separate from anything the provider does: 20
requests a minute and 300 an hour.

The threat this addresses is a partner site leaking one user's access token. The
provider's own limits are far higher, so without this a leaked token could burn
a user's entire daily quota before they noticed. With it, the ceiling is low
enough that the audit log shows the problem while there is still quota left.

Implementation is a fixed window counter in Postgres, incremented by an atomic
`INSERT ... ON CONFLICT DO UPDATE ... RETURNING`. Fixed windows allow a burst at
a boundary, which is an acceptable trade at these numbers for not needing a
separate store.

## CORS

The allow list is built from registered redirect URIs. There is no wildcard
anywhere in `lib/oauth/cors.ts`, and no code path that echoes an unknown
`Origin` back to the caller.

- `/token` and `/revoke`: the origins of the named client's redirect URIs.
- `/api/v1/*`: the browser sends no `Authorization` on a preflight, so preflight
  is answered for any origin registered by any client. The actual request then
  has to present a valid token, and that token is bound to one client, whose
  origins are checked exactly.
- An `Origin` that is present and not allowed gets a 403 rather than a quiet
  omission, so the failure is legible in a network tab.

## Anomaly detection on Vault access

Every decrypt writes a row to `vault_access_log`. After each one,
`check_vault_access_anomaly` compares the last hour for that token against that
token's own trailing seven day average.

An alert is written when all of these hold:

- At least 40 decrypts in the last hour (a floor, so a new token's first busy
  minute is not an event).
- The last hour is at least 5 times the trailing hourly average.
- No alert of the same kind for that token in the last 6 hours.

The alert lands on the user's dashboard in plain words with both numbers. It is
a notice, not a lockout: Frontier does not know whether the user simply started
using a tool more, and locking them out of their own key on a guess would be
worse than telling them.

Comparing a token against its own history rather than a global threshold is what
makes this work across very different usage patterns.

## What is logged, and what is not

Written on every proxied call:

- user id, client id, token id
- provider and model, and which of the three sources chose the model
- prompt, completion and total token counts as reported by the provider
- status, HTTP status code, error code, latency

Never written, anywhere, by default or otherwise:

- prompts, system messages, or any message content
- completions or streamed deltas
- tool definitions, tool arguments, or tool results
- provider API keys, in full or in part, beyond the four character hint the user
  sees on their own dashboard
- access tokens or refresh tokens in plaintext

This is a property of the type signature, not a policy. `AuditEntry` in
`lib/audit.ts` has no field that can hold message content, and there is no debug
flag that adds one. The streaming path reads the `usage` block out of the event
stream and copies everything else through without inspecting it.

The one thing written to `console.error` is a failed audit insert and a failed
vault read, and both messages are deliberately terse: they name the provider and
nothing else.

## Threat notes

**A partner site is compromised.** It holds Frontier tokens for its users, not
provider keys. Those tokens work only for that client, only through the proxy,
and are capped at 20 requests a minute each. Users revoke that one app and keep
everything else. No provider key is exposed, and no other partner is affected.

**The database is dumped.** Tokens, codes and client secrets are hashes.
Provider keys are Vault ciphertext, and the root key is not in the dump.

**The publishable anon key leaks.** It is designed to be public. RLS limits it
to rows owned by whoever is signed in, and the vault functions are not callable
with it.

**The service role key leaks.** This is the bad one. It bypasses RLS and can
call `reveal_provider_key`. It is server-only, never sent to the browser, and
guarded by a `server-only` import in `lib/supabase/admin.ts` that fails the build
if the module is ever pulled into a client component. If it leaks: rotate it in
Supabase, redeploy. Provider keys stay encrypted, but treat them as exposed and
ask users to rotate.

**A user's Frontier email is compromised.** The attacker can sign in, see the
audit metadata, change model preferences, and approve new apps. They cannot read
the provider key back out, because there is no interface that shows it.

**A partner tries to force a model.** It cannot. See the model selection section
above.

## Running it

```bash
cp .env.example .env.local     # fill in the three Supabase values
npm install
npm run dev
```

The schema, RLS policies, and the SQL functions referenced throughout this
document (`store_provider_key`, `reveal_provider_key`, `delete_provider_key`,
`consume_rate_limit`, `check_vault_access_anomaly`,
`purge_expired_frontier_state`, `frontier_usage_summary`) live in the Supabase
project itself. The project does track them as migrations - `frontier_core_schema`,
`frontier_row_level_security`, `frontier_vault_wrappers` and the rest - but
**almost none of those migrations exist as files in this repository.** Everything
the application code expects of the database (table and column names, function
signatures, RLS behavior) is documented above and inferable from the call sites
in `lib/`, `app/api/`, and `app/dashboard/`, but the SQL itself is largely not
source-controlled. Point a fresh Supabase project at this app without first
recreating that schema and every route that touches the database will fail.

`supabase/migrations/` holds the ones that were checked in, named with the
version they actually carry in the project's history so the two can be lined up.
It is not a full schema and cannot build one. The gap is worth closing by
exporting the earlier migrations into it; until then, treat the database as the
source of truth for schema and this document as the source of truth for what the
schema means.

Housekeeping: `purge_expired_frontier_state()` deletes expired codes, stale rate
limit windows, and vault access rows over 30 days old. It runs daily via the
Vercel cron in `vercel.json`, which calls `/api/cron/purge`. Set `CRON_SECRET`
in the deployment so nothing else can trigger it.

## Deploying

Two pieces of configuration live outside the repository. Both have exactly one
symptom when missing, and neither symptom points at the cause, so they are
written down here.

**Environment variables, on the host.** All four from `.env.example`, with
`NEXT_PUBLIC_SITE_URL` set to the deployment's real address. Miss any of them
and the Supabase client throws inside the request proxy, which means every
route returns 500, including static pages. `publicSupabaseConfig()` in
`lib/supabase/env.ts` names the missing variable rather than letting Supabase's
generic message through. `NEXT_PUBLIC_` values are baked in at build time, so
setting them requires a redeploy, not a restart.

If `NEXT_PUBLIC_SITE_URL` is left pointing at localhost on a build that is
plainly running on Vercel, `env.siteUrl` in `lib/config.ts` overrides it with
`VERCEL_PROJECT_PRODUCTION_URL` instead and logs a warning, rather than sending
users to a dead address. This only fires when the configured value actually
looks like localhost; a wrong-but-live URL is not second-guessed.

**Auth URLs, in Supabase.** Authentication, then URL Configuration.

- **Site URL**: the production address. It defaults to `http://localhost:3000`,
  and it is the fallback Supabase uses whenever a `redirectTo` is not on the
  allow list below.
- **Redirect URLs**: every address a magic link may return to. For a Vercel
  deployment with local development, that is the production URL, plus
  `http://localhost:3000/**`, plus a wildcard for preview builds.

**Email delivery.** Supabase's built-in email sender allows **2 messages an
hour**, project wide, and that number cannot be raised in the dashboard. It
exists for testing and nothing else. Two things follow.

First, configure custom SMTP before any real use: Project Settings,
Authentication, SMTP Settings. Then raise the send limit under Authentication,
Rate Limits, which only becomes adjustable once SMTP is set. For a provider with
no custom domain of its own, note that some services (Resend among them) only
let a free account send to its own address until a domain is verified, while
others (Brevo, for instance) will verify a single sender address instead.

Second, and more usefully, do not make email the only door. Set
`NEXT_PUBLIC_AUTH_PROVIDERS` to something like `github,google` and enable the
matching providers under Authentication, Sign In / Providers. Social sign in
sends no email, so it has no delivery ceiling at all, and for a tool whose users
are mostly developers it is the door most of them prefer. The login page shows
whichever providers are listed and keeps the magic link underneath as a
fallback. Listed providers that are not actually enabled in Supabase will fail
when clicked, so the list and the dashboard need to agree.

Getting the URL configuration wrong produces the confusing case: sign in on
production, receive an email pointing at localhost. Supabase is not ignoring the code, it is
rejecting an address it was never told about and quietly substituting the Site
URL. Following that link fails the code exchange, because the verifier cookie
belongs to the origin that asked for the link. Frontier detects that specific
failure and says so on the login page rather than blaming an expired link.

## The usage view

`frontier_usage_summary()` aggregates the audit log per provider: requests and
tokens today, and requests and tokens this month. The dashboard puts those
against each adapter's published free tier.

It is `security invoker`, so row level security applies and the function can
only ever see the calling user's own rows. There is no service role anywhere in
that path.

Two honest limitations, both stated on the dashboard itself. Day and month
boundaries are UTC and will not match every provider's own reset. And Frontier
can only count what Frontier proxied: anything a user sends to the same provider
directly, outside Frontier, draws on the same allowance and is invisible here.
