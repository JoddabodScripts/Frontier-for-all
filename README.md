# Frontier for All

An OAuth broker and AI proxy. Any website or CLI tool can get AI access through
a "Sign in with Frontier" button, without ever handling the user's real provider
API key.

A person connects a free-tier provider key (Groq, Cerebras, Mistral or
OpenRouter) to their Frontier account, once. After that, every site or agent with the Frontier button just
asks Frontier for access. No key handling, no re-auth, no per-site setup.

Frontier holds the real credential, issues its own scoped tokens to partner
sites and CLIs, and proxies the model calls.

**The partner site does not choose the model. The user does.** Model selection
lives on the Frontier dashboard, not with whatever site or tool someone is
signed in to.

An app may declare what it *needs* from a model - tool calling, a minimum
context window - and the consent screen states that in plain words before
anyone approves it. A declaration narrows the models that qualify; it never
picks one, and it cannot name a provider or a model id. If a request arrives for
a model that does not qualify, Frontier returns a 409 addressed to the user
before spending any of their quota.

Live at https://frontier-for-all.vercel.app

## Try it in one command

```bash
curl -fsSL https://frontier-for-all.vercel.app/chat.sh | bash
```

A one-file bash chat client. Nothing is installed. It prints a code, you approve
it in a browser, and then you are talking to whichever model you picked on your
dashboard. Ask once and exit instead:

```bash
curl -fsSL https://frontier-for-all.vercel.app/chat.sh | bash -s -- "say hello"
```

It needs bash, curl and python3. It never touches an AI provider key: it holds a
Frontier token scoped to itself, which you can revoke on its own. Read the
script first if you would rather not pipe a URL into a shell, which is a fair
instinct:

```bash
curl -fsSL https://frontier-for-all.vercel.app/chat.sh -o chat.sh && less chat.sh && bash chat.sh
```

## Documentation

| | |
| --- | --- |
| [User guide](docs/user-guide.md) | Connecting a key, choosing a model, per-app overrides, revoking access, reading the audit log |
| [Partner integration](docs/partners.md) | Registering an application, both OAuth flows, the proxy endpoint, the model rule |
| [Architecture and security](docs/architecture.md) | Why it is built this way, the token model, Supabase Vault, what is and is not logged |

The same three are served at `/docs` on the running site. There is a working
example partner site at `/demo`: it signs in with the real widget, chats through
the proxy, and asks for a model it is not allowed to have so you can watch
Frontier ignore it.

## Running it

```bash
cp .env.example .env.local
npm install
npm run dev
```

`.env.local` needs three values from your Supabase project:

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY` (server only, from Project Settings, API keys)

Plus `NEXT_PUBLIC_SITE_URL`, which is the address CLI tools print for device
verification. It has to be an address a person can actually open.

No AI provider key goes in this file. Provider keys belong to users and live in
Supabase Vault.

## What is here

```
app/
  page.tsx                        landing
  login/                          magic link sign in
  authorize/                      the consent screen
  device/verify/                  device code approval
  dashboard/                      keys, model choice, apps, audit log
  developers/                     self-serve client registration
  demo/                           a working example partner site
  docs/[slug]/                    renders the markdown in /docs
  api/oauth/token/                POST /token
  api/oauth/revoke/               POST /revoke
  api/oauth/metadata/             RFC 8414 discovery
  api/device/code/                POST /device/code
  api/device/token/               POST /device/token
  api/v1/chat/completions/        the proxy
  api/v1/models/                  the one model this user chose for you
lib/
  models.ts                       where the user's model choice is enforced
  capabilities.ts                 what an app may require, and what it may not
  providers/                      the adapter layer, four providers wired
  oauth/                          clients, tokens, device flow, CORS, errors
  proxy/                          request allow list, usage extraction
  supabase/                       browser, server, and service role clients
  crypto.ts                       token material, hashing, PKCE, user codes
  ratelimit.ts                    Frontier's own per-token cap
  audit.ts                        metadata only, by construction
public/
  frontier-button.js              the embeddable button, no dependencies
packages/cli/                     device flow CLI, stores tokens in the keychain
docs/                             the three documentation pieces
```

Short addresses like `/token` and `/device/code` are rewrites onto the handlers
under `/api`, set up in `next.config.ts`.

## Endpoints

| Endpoint | Purpose |
| --- | --- |
| `GET /authorize` | Consent screen. Authorization code with PKCE, S256 only |
| `POST /token` | Authorization code, refresh token, and device code grants |
| `POST /revoke` | RFC 7009. Revokes the whole token family |
| `POST /device/code` | Start the device flow |
| `POST /device/token` | Poll for the device flow result |
| `GET /device/verify` | Where a person enters the user code |
| `POST /api/v1/chat/completions` | The proxy. OpenAI-compatible |
| `GET /api/v1/models` | The one model this user chose for this app |
| `GET /.well-known/oauth-authorization-server` | RFC 8414 metadata |

## Security in one paragraph

Provider keys live in Supabase Vault, reachable only through three SECURITY
DEFINER functions granted to the service role alone. Access tokens, refresh
tokens, authorization codes, device codes and client secrets are all stored as
SHA-256 hashes. Refresh tokens rotate on every use, and reuse of a rotated one
revokes the entire family. Tokens are scoped per client and cannot be used by
another. CORS is an allow list built from registered redirect URIs, with no
wildcard anywhere. The proxy has its own per-token rate limit, separate from the
provider's. Prompts and completions are never logged. Details are in the
[architecture and security doc](docs/architecture.md).

## Providers

Four, all wired end to end, all connectable at the same time. Frontier tries
them in the order you set and fails over when one reports it is out of quota.

| Provider | Free tier, as published | Notes |
| --- | --- | --- |
| Groq | around 14,400 requests a day | The most generous recurring allowance |
| Cerebras | around 1M tokens a day | Fastest inference of the four |
| Mistral | around 1B tokens a month | Largest monthly allowance |
| OpenRouter | around 50 requests a day | Thin. Best used as a last resort |

None of them offers OAuth delegation, which is the whole reason Frontier exists:
it provides that layer itself and keeps the key.

The dashboard shows usage against each of these, counted from Frontier's own
audit log.
