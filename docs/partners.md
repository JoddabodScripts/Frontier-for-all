# Integrating with Frontier for All

This is the guide for people building a website, a CLI, or a coding agent that
wants AI access without asking anyone for an API key.

Frontier is a standard OAuth 2.0 authorization server plus an OpenAI-compatible
inference proxy. If you have integrated any OAuth provider before, none of this
will surprise you.

## Works today, no integration

If you already have an application that calls an OpenAI-compatible API, the
whole change is the base URL:

```js
import OpenAI from "openai";

const client = new OpenAI({
  apiKey: frontierAccessToken,
  baseURL: "https://frontier-for-all.vercel.app/api/v1",
});

const stream = await client.chat.completions.create({
  model: "ignored-by-frontier",
  messages: [{ role: "user", content: "hello" }],
  stream: true,
});
```

The `model` field is required by the SDK's types and ignored by Frontier. Put
something honest in it.

**Getting a token by hand, to try this now.** You do not need to register an
application or write any OAuth code to see it work. Run the reference client,
approve it in a browser, and it prints a token you can paste into the snippet
above:

```bash
curl -fsSL https://frontier-for-all.vercel.app/chat.sh | bash
```

That is enough to have a working call in under a minute. Everything below is
about getting your own users signed in, which is the part that takes an
afternoon.

## The one rule to read before you start

**You declare what your app needs. The user decides what runs.**

Every proxied request runs on the model the user set on their Frontier
dashboard. If your request body names a model, Frontier ignores it. You never
name a provider, and nothing you send can change which provider or which key
serves a call.

What you can do is declare *capabilities* at registration: tool calling, a
minimum context window, JSON mode, streaming, image input. Frontier then only
lets that user run models that qualify. You are narrowing the set. You are not
choosing from it.

**Requirements are not preferences.** A requirement is a statement that your app
is broken without something. Declaring one you do not need makes your app
unavailable to people whose only connected model does not qualify, so it costs
you users. If you merely have an opinion about which model is nicer, that is not
a requirement, and the honest place for it is your own interface.

When a user approves your app, one of three things happens, and the first is by
far the most common. This is the same on both consent screens, so a CLI using
the device flow gets it too:

| What the user sees | When |
| --- | --- |
| A single line confirming their model already qualifies | Their existing model meets what you declared. Nothing for them to do. |
| A picker limited to the models that qualify | Their usual model does not meet it, but something else they have connected does. Their choice is saved for your app alone. |
| No approve button, and a link to connect a provider | Nothing they have connected qualifies. Approving would only produce failed calls, so Frontier does not offer to. |

An unknown capability counts in your favour. Frontier's model catalogue is
curated by hand and lags the providers, so a model whose capabilities are not
published is treated as qualifying rather than excluded.

**Hints are a separate mechanism and stay separate.** A user can turn on "Let
this app suggest a model" for your app specifically. It is off by default for
every app and every user, it is not yours to enable, and it is the only way the
`model` field in your request body ever takes effect. Even then it selects a
model, never a provider, and it never gets near their key. A hinted model is
still checked against the capabilities you declared.

Design for all of this. Do not build a model picker and assume it works. If your
product needs a particular capability, declare it. If it needs a particular
*model*, say so in your interface and ask the user to set it on their dashboard.

`GET /api/v1/models` returns exactly one model: the one this user has chosen for
you, with what Frontier knows about its capabilities and whether it satisfies
what you declared. That is the honest answer to "what can I run".

## See it working first

`/demo` on any Frontier deployment is a complete partner site, about 250 lines,
using the real widget script rather than a copy of it. It signs in with PKCE,
sends a chat request, and prints which model Frontier actually ran.

It also sends a deliberately wrong model on every request, so you can watch the
rule above hold before you build around it. The source is in `app/demo/`.

## Registering an application

1. Sign in to Frontier.
2. Go to /developers.
3. Fill in the form:
   - **Name**: what users see on the consent screen. Use the name they know.
   - **Homepage**: optional, shown under the name.
   - **Redirect URIs**: one per line. Matched exactly, no wildcards, no prefix
     matching. Register every callback you use, including local development.
     https is required except on localhost, 127.0.0.1 and [::1].
   - **This is a command line tool**: tick for the device flow. No redirect URI
     needed.
   - **Issue a client secret**: only tick this if you have a server that can
     keep a secret. Browser apps and CLIs must not, and do not need to. PKCE is
     what protects them.
   - **Requirements**: optional, and blank is the right answer for most apps.
     Tick tool calling only if your app cannot function without it, and set a
     minimum context window only if short contexts genuinely break it. Users see
     these in plain words before they approve, and each one you declare narrows
     who can use your app.
4. You get a client id immediately. If you asked for a secret, it is shown once
   and never again, because Frontier stores only a hash of it.

Your redirect URIs do double duty: they are also the CORS allow list. A browser
request to Frontier from an origin you have not registered is refused. There is
no wildcard option.

## Flow one: authorization code with PKCE, for websites

### The short version

Drop in the button script:

```html
<div
  data-frontier-signin
  data-client-id="YOUR_CLIENT_ID"
  data-redirect-uri="https://example.com/auth/frontier"
></div>
<script src="https://frontier-for-all.vercel.app/frontier-button.js"></script>
```

That renders a quiet outlined button. Clicking it generates a PKCE verifier,
stores it in sessionStorage, and sends the user to Frontier.

On your callback page:

```html
<script src="https://frontier-for-all.vercel.app/frontier-button.js"></script>
<script>
  Frontier.completeSignIn({
    clientId: "YOUR_CLIENT_ID",
    redirectUri: "https://example.com/auth/frontier",
  }).then(function (tokens) {
    // tokens.access_token is a Frontier token. It is not a provider key.
  });
</script>
```

The script stores no tokens itself. It hands them to your code and gets out of
the way.

If you have a backend, prefer sending the authorization code to it and doing the
exchange server side. That keeps the refresh token out of the browser, which is
the safer arrangement and costs you very little.

The button can also be built by hand:

```js
const button = Frontier.createButton({
  clientId: "YOUR_CLIENT_ID",
  redirectUri: "https://example.com/auth/frontier",
  label: "Use my own AI",
});
document.querySelector("#slot").append(button);
```

### The Next.js version, in two files

Copy these into an App Router project. The same two files are on the
[developers page](/developers) with your own client id already filled in.

`app/frontier.tsx`:

```tsx
"use client";

import Script from "next/script";
import { useRef, useState } from "react";

// Frontier itself. You do not host this.
const FRONTIER = "https://frontier-for-all.vercel.app";
// Yours, from the developers page.
const CLIENT_ID = "YOUR_CLIENT_ID";
// Your own page, and it has to be one you registered, matched exactly.
const REDIRECT_URI = "http://localhost:3000/";

type Widget = {
  createButton(options: {
    clientId: string;
    redirectUri: string;
    label?: string;
  }): HTMLButtonElement;
  completeSignIn(options: {
    clientId: string;
    redirectUri: string;
  }): Promise<{ access_token: string; expires_in: number } | null>;
};

declare global {
  interface Window {
    Frontier?: Widget;
  }
}

export function SignInWithFrontier({
  onToken,
}: {
  onToken: (token: string) => void;
}) {
  const slot = useRef<HTMLDivElement>(null);
  const [signedIn, setSignedIn] = useState(false);

  function ready() {
    const widget = window.Frontier;
    if (!widget || !slot.current) return;

    widget
      .completeSignIn({ clientId: CLIENT_ID, redirectUri: REDIRECT_URI })
      .then((tokens) => {
        if (!tokens) return;
        setSignedIn(true);
        onToken(tokens.access_token);
      })
      .catch((error: Error) => console.error(error));

    if (slot.current.childElementCount === 0) {
      slot.current.append(
        widget.createButton({ clientId: CLIENT_ID, redirectUri: REDIRECT_URI }),
      );
    }
  }

  return (
    <>
      <Script src={FRONTIER + "/frontier-button.js"} onReady={ready} />
      <div ref={slot} hidden={signedIn} />
    </>
  );
}
```

`app/page.tsx`:

```tsx
"use client";

import { useState } from "react";
import { SignInWithFrontier } from "./frontier";

export default function Page() {
  const [token, setToken] = useState("");
  const [reply, setReply] = useState("");

  async function ask() {
    const response = await fetch(
      "https://frontier-for-all.vercel.app/api/v1/chat/completions",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + token,
        },
        body: JSON.stringify({
          messages: [{ role: "user", content: "Say hello in five words." }],
        }),
      },
    );

    const payload = await response.json();
    setReply(payload.choices?.[0]?.message?.content ?? "no answer");
  }

  return (
    <main>
      <SignInWithFrontier onToken={setToken} />
      {token ? <button onClick={() => void ask()}>Ask</button> : null}
      <p>{reply}</p>
    </main>
  );
}
```

Four things worth knowing about those files:

1. The two addresses are not the same thing. `FRONTIER` is where Frontier runs
   and you leave it alone. `REDIRECT_URI` is a page on your own site, it has to
   be one you registered, and it is matched exactly. Here it is the page the
   button sits on, which is why the button and the callback handling live in
   the same component.
2. `completeSignIn` resolves to `null` when there is no code in the URL, so it
   is safe to call on an ordinary visit. It also cleans the code out of the
   address bar for you.
3. `onReady` runs after the script has loaded and on every later mount, which
   is what you want in development where components mount twice.
4. There is no `model` field in the request body. The user picked a model on
   Frontier and that is what runs.

The token lives in React state, so a reload loses it. That is the right trade
for a page with no backend. If you have one, send the code there instead and
exchange it server side, which keeps the refresh token out of the browser.

### The long version, without the script

**Step 1. Make a PKCE pair.**

```
code_verifier  = 43 to 128 characters from [A-Za-z0-9-._~]
code_challenge = base64url(sha256(code_verifier)), no padding
```

Only S256 is accepted. The plain method is refused.

**Step 2. Send the user to /authorize.**

```
GET https://frontier-for-all.vercel.app/authorize
  ?response_type=code
  &client_id=YOUR_CLIENT_ID
  &redirect_uri=https%3A%2F%2Fexample.com%2Fauth%2Ffrontier
  &code_challenge=CHALLENGE
  &code_challenge_method=S256
  &state=RANDOM
  &scope=inference
```

`state` is optional as far as Frontier is concerned and mandatory as far as your
security is concerned. Generate it, store it, check it on the way back.

If the user is not signed in to Frontier, they sign in first and come back to
the consent screen automatically.

**Step 3. Handle the redirect.**

On approval:

```
https://example.com/auth/frontier?code=SHORT_LIVED_CODE&state=RANDOM
```

On refusal:

```
https://example.com/auth/frontier?error=access_denied&error_description=...&state=RANDOM
```

Two failures never redirect: an unknown `client_id`, and a `redirect_uri` you
did not register. Frontier shows the user a page instead, because sending an
error to an unverified address is how open redirectors are built.

**Step 4. Exchange the code.**

```
POST https://frontier-for-all.vercel.app/token
Content-Type: application/x-www-form-urlencoded

grant_type=authorization_code
&code=SHORT_LIVED_CODE
&code_verifier=VERIFIER
&client_id=YOUR_CLIENT_ID
&redirect_uri=https%3A%2F%2Fexample.com%2Fauth%2Ffrontier
```

Confidential clients may send `client_secret` in the body or use HTTP Basic.

Response:

```json
{
  "access_token": "frnt_at_...",
  "refresh_token": "frnt_rt_...",
  "token_type": "Bearer",
  "expires_in": 3600,
  "scope": "inference"
}
```

Codes live for 60 seconds and work once. Presenting a code twice revokes every
token that came from it, so do not retry a failed exchange with the same code.

**Step 5. Refresh before expiry.**

```
POST https://frontier-for-all.vercel.app/token

grant_type=refresh_token
&refresh_token=frnt_rt_...
&client_id=YOUR_CLIENT_ID
```

Refresh tokens rotate. Every refresh gives you a new access token and a new
refresh token, and retires the one you sent. Store the new one immediately.

Presenting a refresh token that has already been rotated revokes the whole
family: that user's access token, refresh token, and any descendant of the
original authorization. Frontier cannot tell a buggy retry from a stolen token,
so it assumes the worse case. Make refreshes serial, and persist the new token
before you make the next request.

## Flow two: device authorization grant, for CLIs and agents

Use this whenever there is no browser to redirect, which includes terminal
tools, editor plugins, and coding agents.

**Step 1. Ask for a code.**

```
POST https://frontier-for-all.vercel.app/device/code
Content-Type: application/x-www-form-urlencoded

client_id=YOUR_CLIENT_ID&scope=inference
```

JSON bodies are accepted here too, because plenty of CLI HTTP clients default to
JSON.

Response:

```json
{
  "device_code": "frnt_dc_...",
  "user_code": "ABCD-EFGH",
  "verification_uri": "https://frontier-for-all.vercel.app/device/verify",
  "verification_uri_complete": "https://frontier-for-all.vercel.app/device/verify?user_code=ABCD-EFGH",
  "expires_in": 600,
  "interval": 5
}
```

**Step 2. Tell the user.**

Print `verification_uri` and `user_code`. Keep it plain:

```
  Open this page and enter the code.

  https://frontier-for-all.vercel.app/device/verify
  ABCD-EFGH
```

The user code alphabet leaves out 0, O, 1, I, L, U and V, so it survives being
read aloud or retyped.

**Step 3. Poll.**

```
POST https://frontier-for-all.vercel.app/device/token

grant_type=urn:ietf:params:oauth:grant-type:device_code
&device_code=frnt_dc_...
&client_id=YOUR_CLIENT_ID
```

Wait `interval` seconds between polls. Answers:

| Response | Meaning |
| --- | --- |
| `authorization_pending` | Nobody has approved yet. Keep waiting. |
| `slow_down` | You polled too fast. Add 5 seconds and continue. |
| `access_denied` | The user declined. Stop. |
| `expired_token` | Ten minutes passed. Start again. |
| 200 with tokens | Approved. Store them and stop polling. |

The same grant also works at `/token`, if your OAuth library prefers a single
token endpoint.

**Step 4. Store the token properly.**

Not in a plaintext dotfile, and not in a shell profile. Use the OS keychain
where there is one, and a file at mode 0600 inside a directory at mode 0700
where there is not.

There are two reference implementations.

The short one is `public/chat.sh`, a single bash file with no install step. It
is the fastest way to see the device flow work:

```bash
curl -fsSL https://frontier-for-all.vercel.app/chat.sh | bash
```

It keeps its token in a 0600 file under the cache directory, which is right for
a testing tool and not right for a real one.

The proper one is the CLI in `packages/cli`, which uses the OS keychain where
there is one (`security` on macOS, `secret-tool` on Linux) and falls back to a
0600 file otherwise:

```bash
cd packages/cli && npm link
export FRONTIER_HOST="https://frontier-for-all.vercel.app"
export FRONTIER_CLIENT_ID="YOUR_CLIENT_ID"

frontier login
frontier status
frontier ask "say hello in six words"
frontier logout
```

## The proxy endpoint

```
POST https://frontier-for-all.vercel.app/api/v1/chat/completions
Authorization: Bearer frnt_at_...
Content-Type: application/json
```

OpenAI-compatible request and response. Most SDKs work by changing the base URL
and passing a Frontier token where the provider key would go.

### Request

```json
{
  "messages": [
    { "role": "system", "content": "You are terse." },
    { "role": "user", "content": "Explain PKCE in two sentences." }
  ],
  "stream": true,
  "temperature": 0.4,
  "max_tokens": 512
}
```

Fields forwarded upstream: `messages`, `temperature`, `top_p`, `max_tokens`,
`max_completion_tokens`, `stop`, `stream`, `presence_penalty`,
`frequency_penalty`, `seed`, `response_format`, `tools`, `tool_choice`,
`parallel_tool_calls`, `n`, `logprobs`, `top_logprobs`, `reasoning_effort`.

Anything else is dropped. This is an allow list, not a pass-through.

`model` is accepted in the body and ignored, unless the user enabled hints for
your app. Sending it is harmless. Relying on it is not.

### Response

Identical in shape to the provider's OpenAI-compatible response. With
`"stream": true` you get server-sent events, streamed straight through as they
arrive.

Frontier adds three headers so you can see what happened:

```
X-Frontier-Provider: groq
X-Frontier-Model: llama-3.3-70b-versatile
X-Frontier-Model-Source: user_default
X-Frontier-RateLimit-Limit: 20
X-Frontier-RateLimit-Remaining: 19
```

`X-Frontier-Model-Source` is one of `user_default`, `user_client_override`, or
`client_hint`. If you sent a model and the header does not say `client_hint`,
your model was ignored, which is the expected behaviour.

### Errors

Error bodies follow the OpenAI shape:

```json
{
  "error": {
    "message": "...",
    "type": "rate_limit_error",
    "code": null,
    "param": null
  }
}
```

| Status | When | What to do |
| --- | --- | --- |
| 401 | Missing, expired or revoked token | Refresh, then re-authorize if that fails |
| 402 | The user has no provider key connected | Tell them to connect one on their dashboard |
| 403 | Origin not registered, or missing scope | Register the origin as a redirect URI |
| 409 | Their model does not meet a capability you declared | Show them the message. It is addressed to them and links to the fix |
| 413 | Body over 1 MB | Send less |
| 429 | Frontier's per-token limit | Honour `Retry-After` |
| 4xx, 5xx | Passed through from the provider | The message says which provider refused |

Frontier's limit is 20 requests a minute and 300 an hour per token. It is
separate from the provider's own limit and exists so that one leaked token
cannot spend a user's whole free quota.

The 409 is worth handling like the 402 rather than like a bug. Both are cases
where nothing is wrong with your code and only the user can clear it, so both
message bodies are written to be shown to them verbatim:

```json
{
  "error": {
    "message": "Notebook needs tool calling, and llama-3.3-70b on Groq — the model set for Notebook on your Frontier dashboard — does not provide it. Choose a model that does at https://frontier-for-all.vercel.app/dashboard#app-... and this app will work straight away. Nothing was sent to your provider and none of your free quota was used.",
    "type": "model_capability_mismatch",
    "code": null,
    "param": "tools"
  }
}
```

`param` names the first capability that was not met. The 409 is returned before
any provider is called, so it costs the user no quota.

### Which model will I get

```
GET https://frontier-for-all.vercel.app/api/v1/models
Authorization: Bearer frnt_at_...
```

```json
{
  "object": "list",
  "data": [
    {
      "id": "llama-3.3-70b-versatile",
      "object": "model",
      "owned_by": "Groq",
      "frontier": {
        "provider": "groq",
        "chosen_by": "user",
        "source": "user_default",
        "capabilities": {
          "tools": true,
          "context_window": 131072,
          "streaming": true,
          "json_mode": true,
          "vision": false
        },
        "eligible": true,
        "missing": [],
        "resolve_url": "https://frontier-for-all.vercel.app/dashboard#app-..."
      }
    }
  ]
}
```

One entry, always: the user's choice for your app.

`capabilities` carries only what the provider publishes. **A missing key means
unknown, not false**, and unknown is never treated as a refusal anywhere in
Frontier. If the whole object is absent, Frontier has nothing confirmed to say
about that model. Do not use it to decide whether to send `tools`; send them and
let the provider answer.

`eligible`, `missing` and `resolve_url` appear only if you declared
requirements. When `eligible` is false, the next chat completion will be a 409,
and `resolve_url` is the page that fixes it — the same link the 409 body
contains. Checking this at sign-in is a good way to catch the problem before the
user has typed anything.

## Signing a user out

```
POST https://frontier-for-all.vercel.app/revoke

token=frnt_at_...  (or a refresh token)
&client_id=YOUR_CLIENT_ID
```

Revoking any token revokes its whole family. Always returns 200, including for
tokens that do not exist, as RFC 7009 requires.

This is your sign out. The user's own revoke button on their dashboard is
separate and does not need you.

## Discovery

```
GET https://frontier-for-all.vercel.app/.well-known/oauth-authorization-server
```

Standard RFC 8414 metadata, for libraries that can configure themselves.

## Checklist before you ship

- [ ] Every redirect URI you use in production is registered, exactly.
- [ ] `state` is generated, stored, and checked.
- [ ] The PKCE verifier is per attempt, never reused.
- [ ] Refresh is serial, and the new refresh token is persisted before the next
      request.
- [ ] No `client_secret` in browser or CLI code.
- [ ] Your interface does not promise a model choice you cannot make.
- [ ] You declared no requirement your app can actually live without.
- [ ] 402 tells the user to connect a provider key, in plain words.
- [ ] 409 is shown to the user as written, not swallowed as a server error.
- [ ] Your sign out calls `/revoke`.
