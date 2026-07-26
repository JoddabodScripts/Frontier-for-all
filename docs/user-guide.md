# Using Frontier for All

This is the guide for people with a Frontier account. If you are building a site
or a tool that wants to use Frontier, read the partner integration guide instead.

## What Frontier is

Frontier holds one AI provider key for you and lends access to it, carefully, to
the sites and tools you approve. Those sites never see the key. They get a
Frontier token instead, which works only for them, only through Frontier, and
only until you withdraw it.

The point is that you connect a key once and never handle one again.

## Signing up

1. Go to the Frontier home page and choose "Create an account".
2. Either continue with an account you already have, if the deployment offers
   any, or enter your email address and Frontier sends a link.
3. Open the link on the same device. You land on your dashboard.

There is no password either way. If a link expires before you open it, ask for
another one.

If you ask for several links in a row you may be told to wait. Emailed links are
rate limited, quite tightly on a deployment that has not configured its own mail
sending. Signing in with an existing account instead avoids that entirely.

This account is your identity into Frontier itself. It is separate from the AI
provider key you connect next.

## Connecting a provider key

Frontier supports four providers. All four have a free tier you can get without
a card, and none of them offers a sign in button of its own, which is why
Frontier exists.

| Provider | Free tier, as published | Good for |
| --- | --- | --- |
| Groq | around 14,400 requests a day | A first choice. The most generous allowance |
| Cerebras | around 1M tokens a day | The fastest replies |
| Mistral | around 1B tokens a month | Heavy months, and code with Codestral |
| OpenRouter | around 50 requests a day | A last resort behind the others |

These numbers are what each provider publishes. They change without notice, and
Frontier has no way to know your real remaining balance.

To connect one:

1. Get a key from the provider. On your dashboard, "Add a provider" links
   straight to the right page for whichever you pick.
2. Copy the key.
3. On your Frontier dashboard, choose "Add a provider", pick it from the
   dropdown, and paste the key in. Add a label if you like.
4. Choose "Connect".

You can connect all four. See "Failover between providers" below for what
happens when you do.

The key goes straight into Supabase Vault, which encrypts it with a root key
that is not stored in the database. Frontier shows you the last four characters
afterwards so you can recognise it, and nothing else. There is no page anywhere
in Frontier that displays the key again, for you or for anyone.

If you want it back, get it from the provider's own console. Frontier is not a
place to store a key you do not have another copy of.

### Removing a key

"Remove" on the dashboard deletes the pointer and the vault entry together.
Calls stop working immediately. Deleting it in Frontier does not delete it at
the provider, so revoke it there too if the key itself is the problem.

## Choosing your model

This is the part that makes Frontier different from putting your key into a
site directly. The model is your choice, not the site's.

### Your default

Under "Your model" on the dashboard, pick a provider and a model from the two
dropdowns. Save it. Every app you have approved now uses that model, unless you
have given one of them its own setting.

Changing the provider swaps the model list, so you cannot end up with a model
the chosen provider does not serve. A short note under the model explains what
each one is good for.

### A different model for one app

Each app in the "Apps and tools" section has a small expander labelled "Give
this app its own model". Open it, choose a provider and a model, and save. That
app now uses that model and the rest keep using your default.

For example: a coding tool on a big model, and a notes site on a fast small one.

To undo it, open the same expander and choose "Back to my default".

### Letting an app suggest a model

Inside the same expander there is a checkbox: "Let this app suggest a model".

It is off, for every app, always, until you turn it on.

With it off, a partner site can put whatever model it likes in its request and
Frontier ignores it. Your setting is what runs.

With it on, a model named in that app's request replaces the one you picked.
Even then, the app cannot change which provider is used, and it cannot reach
your key. Turn this on for tools that genuinely need to pick a model for a
particular job, and leave it off otherwise.

The audit log records which of the three happened for every call, so you can
always tell.

## Approving a site

When a site shows the "Sign in with Frontier" button, choosing it brings you to
Frontier. The consent screen names the site, tells you what it can do, and shows
which model your account will use for it.

Approve, and you return to the site signed in. Nothing else is needed.

If you want to see the whole thing happen before trusting it to a real site,
there is a working example at `/demo`. It behaves exactly like a partner site,
including asking for a model it is not allowed to have, so you can watch
Frontier ignore it.

## Trying it from a terminal

The quickest way to see the whole thing work is the one-file chat script:

```bash
curl -fsSL https://frontier-for-all.vercel.app/chat.sh | bash
```

Nothing is installed. It prints a code, you approve it in a browser, and then
you are talking to the model you chose. It shows up on your dashboard as
"Frontier Chat (bash)" with its own revoke button, like anything else.

It needs bash, curl and python3, and it keeps its token in a file only you can
read. If you would rather read a script before piping it into a shell, which is
a reasonable habit:

```bash
curl -fsSL https://frontier-for-all.vercel.app/chat.sh -o chat.sh
less chat.sh
bash chat.sh
```

## Approving a command line tool

Terminal tools use a different flow, because a terminal cannot open a consent
screen for you.

1. The tool prints an address and an eight character code, for example ABCD-EFGH.
2. Open the address in a browser. It is on the Frontier site.
3. Type the code. Frontier shows you which tool is asking and which model it
   will use.
4. Approve. Go back to your terminal, which has already picked up its token.

Codes last ten minutes and work once.

If a code appears that you did not ask for, decline it. Nothing is granted.

## Seeing and withdrawing access

The "Apps and tools" section lists everything you have ever approved, when you
approved it, when it last made a call, and which model it uses.

Each one has its own "Revoke this app". Choosing it:

- Kills every access token and refresh token that app holds, immediately.
- Cancels any authorization or device code for it still in flight.
- Leaves every other app exactly as it was.

There is deliberately no button that revokes everything at once. Withdrawing
from one integration should never cost you all the others.

Revoked apps stay in the list, marked as revoked, so the record of what happened
survives. If that app asks again later, you get a fresh consent screen.

## Reading the audit log

"Recent calls" shows the last thirty proxied calls:

- **When**: the time the call started.
- **App**: which site or tool made it.
- **Model**: what actually ran.
- **Chosen by**: "your default", "your setting for this app", or "the app's
  suggestion, which you allowed". This column is how you check that the model
  rule is doing what you expect.
- **Tokens**: total tokens the provider reported, which is what draws down your
  free quota.
- **Took**: round trip time in milliseconds.
- **Result**: "ok", "held back" when Frontier's own rate limit stopped it, or
  the provider's error status.

What is not there, and never will be: your prompts, the model's replies, system
messages, and tool call contents. Frontier does not record them. There is no
setting that turns that on. If an operator wanted to read your conversations,
they would have to change the code and deploy it, and the change would be
visible in the repository.

## Rate limits

Frontier applies its own per-token limit on the proxy: 20 requests a minute and
300 an hour, per app. This is separate from Groq's limits and sits below them
deliberately.

The reason is damage control. If one site's copy of your token leaks, that is
the ceiling on how much of your free quota the leak can burn before you notice
it in the log and revoke the app.

A call stopped by this limit shows as "held back" and returns HTTP 429 to the
app.

## Unusual activity

Frontier watches how often each app decrypts your key and compares it with what
that same app normally does. A sudden jump raises a quiet notice at the top of
your dashboard, with the numbers.

It is a notice, not an alarm. Most of the time the explanation is that you
started using a tool more. If it was not you, revoke that app. Your key stays
where it is, and everything else keeps working.

## Failover between providers

Once you have more than one provider connected, Frontier tries them in order.
When the first says it is out of quota, the call goes to the next one
automatically, in the same request. You do not see an error and you do not have
to do anything.

The order is shown next to each key ("tried first", "fallback 1", and so on) and
you change it with "Try earlier".

A sensible arrangement is Groq or Cerebras first, Mistral behind them for the
big monthly allowance, and OpenRouter last because its free tier is thin.

Your chosen provider always gets exactly the model you picked. If a call falls
over to a different provider that does not have that model, Frontier uses that
provider's own default rather than sending an unknown model id upstream. The
audit log shows which provider and model actually ran, every time.

## Usage

The "Usage" section shows how much of each provider's published free tier you
have used, today or this month depending on how that provider measures.

Two things it cannot know. Quotas reset on each provider's own clock, and
Frontier counts in UTC, so the boundaries will not line up exactly. And Frontier
can only count what went through Frontier: if you also use the same key directly
somewhere else, that draws on the same allowance and does not appear here.

Treat it as a sense of proportion rather than a meter.

## Common problems

**An app says it has no AI access.**
Check that you have a provider key connected, and that the app is not marked
revoked in the list.

**Calls fail with an authentication error at Groq.**
Your Groq key was probably deleted or rotated in the Groq console. Remove it in
Frontier and connect the new one.

**A tool keeps asking me to sign in.**
Its refresh token may have been revoked. That happens on purpose if a refresh
token is ever used twice, which means either a bug in the tool or a copy of it
somewhere it should not be. Signing in again is the right response, and it is
worth checking the audit log for calls you do not recognise.

**I approved something by mistake.**
Revoke it. Access stops at once, and nothing it did can be undone from your key
because it never had your key.
