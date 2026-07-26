import Link from "next/link";
import { Masthead, Colophon } from "@/components/Chrome";
import { CopyBlock } from "@/components/CopyBlock";
import { SignInWithFrontier } from "@/components/SignInWithFrontier";
import { currentUser } from "@/lib/supabase/server";
import { adminClient } from "@/lib/supabase/admin";
import { PRODUCTION_ORIGIN } from "@/lib/config";
import { providerList } from "@/lib/providers";

/**
 * The landing page, ordered for a developer who has not heard of this before.
 *
 * The base URL swap comes before the word PKCE, because most people arriving
 * here need one line of configuration and nothing else. The OAuth story, which
 * is the larger part of the product, is what they read second.
 */

const SDK_SNIPPET = `const client = new OpenAI({
  apiKey: frontierUserToken,
  baseURL: "${PRODUCTION_ORIGIN}/api/v1",
});`;

/**
 * Numbers for the proof strip, counted rather than claimed.
 *
 * The service role is used because these are aggregates over every user's rows,
 * which is exactly what row level security stops the anon key from seeing. Only
 * two integers leave this function, so nothing about any individual user does.
 *
 * A count that fails to come back is zero, and a zero is not rendered. A
 * homepage that 500s because a counter was unavailable would be a poor trade for
 * a statistic.
 */
async function proof(): Promise<{ apps: number; calls: number }> {
  try {
    const db = adminClient();

    const [apps, calls] = await Promise.all([
      db
        .from("oauth_clients")
        .select("id", { count: "exact", head: true })
        .is("disabled_at", null),
      // Only calls that actually reached a provider and came back. Refused and
      // rate limited attempts are in this table too, and counting them would
      // flatter the number.
      db.from("audit_log").select("id", { count: "exact", head: true }).eq("status", "ok"),
    ]);

    return { apps: apps.count ?? 0, calls: calls.count ?? 0 };
  } catch {
    return { apps: 0, calls: 0 };
  }
}

export default async function Landing() {
  const [user, counted] = await Promise.all([currentUser(), proof()]);

  return (
    <>
      <div className="shell">
        <Masthead signedIn={Boolean(user)} />
      </div>

      <main className="shell">
        <section className="rise" style={{ padding: "5rem 0 2.5rem" }}>
          <div className="measure stack">
            <p className="label">An OAuth broker for free AI</p>
            <h1>Change one URL. Ship AI for free.</h1>
            <p className="lede">
              An OpenAI-compatible endpoint backed by your users&apos; own free
              provider keys, so you never handle an API key and never see an
              inference bill.
            </p>
            <div className="row" style={{ marginTop: "0.5rem" }}>
              <Link className="btn" href="/demo">
                Try it in 30 seconds
              </Link>
              <Link className="btn btn-quiet" href="/docs/partners">
                Read the integration guide
              </Link>
            </div>
          </div>
        </section>

        <section className="rise rise-2" style={{ paddingBottom: "3rem" }}>
          <div style={{ maxWidth: "44rem" }}>
            <CopyBlock filename="the whole diff" code={SDK_SNIPPET} />
            <p className="fine" style={{ margin: "0.9rem 0 0" }}>
              That&apos;s the whole integration. Same request shape, same response
              shape, same SDK. The token comes from your user, not from you.
            </p>
          </div>
        </section>

        <div className="sky rise rise-3" role="presentation" />

        <section style={{ padding: "4.5rem 0 0" }}>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(15rem, 1fr))",
              gap: "1.25rem",
            }}
          >
            <div className="panel stack-tight">
              <h3 style={{ margin: 0, fontSize: "1.05rem" }}>
                You never pay for inference
              </h3>
              <p className="fine" style={{ margin: 0 }}>
                Every request runs on the free quota of the person who made it, on
                their own provider account. No metering on your side, no bill that
                grows with your users.
              </p>
            </div>

            <div className="panel stack-tight">
              <h3 style={{ margin: 0, fontSize: "1.05rem" }}>
                Your users never paste a key into your site
              </h3>
              <p className="fine" style={{ margin: 0 }}>
                One button, standard OAuth, and what you get back is a Frontier
                token scoped to your app alone. The real key stays in Frontier&apos;s
                vault, where your code cannot reach it even by accident.
              </p>
            </div>

            <div className="panel stack-tight">
              <h3 style={{ margin: 0, fontSize: "1.05rem" }}>
                Their free tier doesn&apos;t run out
              </h3>
              <p className="fine" style={{ margin: 0 }}>
                If a provider answers that it is out of quota, Frontier moves to the
                next provider that user has connected and finishes the same request.
                Nothing to catch, nothing to retry.
              </p>
              <p className="fine" style={{ margin: 0, opacity: 0.75 }}>
                It needs them to have connected more than one, and a model that only
                exists on the first is swapped for the next provider&apos;s default.
              </p>
            </div>
          </div>
        </section>

        <section style={{ padding: "4.5rem 0 0" }}>
          <div className="spread" style={{ marginBottom: "2rem" }}>
            <h2>Two ways in</h2>
            <p className="fine measure" style={{ margin: 0, maxWidth: "22rem" }}>
              Pick the one that matches what you already have.
            </p>
          </div>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(17rem, 1fr))",
              gap: "2.5rem",
            }}
          >
            <div className="stack-tight">
              <p className="label">You already have an app</p>
              <p className="fine" style={{ margin: 0 }}>
                Change the base URL, pass a Frontier token where the provider key
                used to go, and delete the key from your environment. Your model
                calls carry on working. This is the BYOK arrangement most teams
                improvise badly: the key belongs to the user and never reaches you.
              </p>
              <p className="fine" style={{ marginBottom: 0 }}>
                <Link href="/docs/partners">The base URL and a token by hand</Link>
              </p>
            </div>

            <div className="stack-tight">
              <p className="label">You have users to sign in</p>
              <p className="fine" style={{ margin: 0 }}>
                Drop in the button. Authorization code with PKCE for websites, the
                device grant for CLIs and coding agents. No SDK, no server route, no
                key handling on your side.
              </p>
              <div className="row" style={{ paddingTop: "0.35rem" }}>
                <SignInWithFrontier href="/demo" />
              </div>
            </div>
          </div>
        </section>

        <section style={{ padding: "4.5rem 0 0" }}>
          <div className="spread" style={{ marginBottom: "2rem" }}>
            <h2>How it works</h2>
            <p className="fine measure" style={{ margin: 0, maxWidth: "22rem" }}>
              Three steps, and only the first one happens more than never.
            </p>
          </div>

          <ol className="rows bare">
            <li className="spread">
              <span className="measure" style={{ maxWidth: "30rem" }}>
                <strong style={{ fontWeight: 500 }}>Connect a provider once.</strong>{" "}
                <span className="fine">
                  Groq, Cerebras, Mistral or OpenRouter. Make a free key, paste it
                  into Frontier, and it goes straight into an encrypted vault.
                  That is the last time you handle it.
                </span>
              </span>
              <span className="label">01</span>
            </li>
            <li className="spread">
              <span className="measure" style={{ maxWidth: "30rem" }}>
                <strong style={{ fontWeight: 500 }}>Pick your model.</strong>{" "}
                <span className="fine">
                  Choose a default on your dashboard. Override it for a specific app
                  if you want to. Sites cannot change it.
                </span>
              </span>
              <span className="label">02</span>
            </li>
            <li className="spread">
              <span className="measure" style={{ maxWidth: "30rem" }}>
                <strong style={{ fontWeight: 500 }}>
                  Use it anywhere — your own projects included.
                </strong>{" "}
                <span className="fine">
                  Any site or CLI that shows the Frontier button, and anything you
                  build yourself. You approve it once, and it works. Revoke it
                  whenever you like.
                </span>
              </span>
              <span className="label">03</span>
            </li>
          </ol>
        </section>

        <section style={{ padding: "4.5rem 0 0" }}>
          <div className="spread" style={{ marginBottom: "2rem" }}>
            <h2>The model is the user&apos;s call, not the app&apos;s</h2>
          </div>
          <div className="measure stack">
            <p>
              This is the part most integrations get backwards. A partner site does
              not get to decide which model runs your request. That choice lives on
              your dashboard and travels with you.
            </p>
            <p className="fine">
              A partner can suggest a model in its request. Frontier ignores the
              suggestion unless you have specifically turned hints on for that app.
              The default, for every app, is that your setting wins.
            </p>
            <p className="fine">
              An app may also declare what it needs from a model — tool calling, a
              minimum context window — and Frontier tells you so in plain words
              before you approve it. A declaration narrows the models that qualify;
              it never picks one. If your usual model already qualifies, and it
              usually does, there is nothing to decide.
            </p>
          </div>
        </section>

        <section style={{ padding: "4.5rem 0 0" }}>
          <div className="spread" style={{ marginBottom: "2rem" }}>
            <h2>What Frontier holds</h2>
          </div>
          <div className="measure stack">
            <p>
              Your provider key sits in Supabase Vault, encrypted with a root key
              that is not present in the database or in any backup of it. Only the
              proxy decrypts it, only to make your call, and never in a response
              body.
            </p>
            <p className="fine">
              Partner sites get a Frontier token instead. It is scoped to that one
              app, rate limited on its own, revocable on its own, and worth nothing
              anywhere else. Frontier records that a call happened, on which model,
              and how many tokens it used. It does not record what you asked.
            </p>
            <p>
              <Link href="/docs/architecture">Read the security model</Link>
            </p>
            <p className="fine">
              All of it is open source:{" "}
              <a href="https://github.com/JoddabodScripts/Frontier-for-all">
                the repository
              </a>
              , maintained by{" "}
              <a href="https://github.com/JoddabodScripts">JoddabodScripts</a>.
            </p>
          </div>
        </section>

        <section style={{ padding: "4.5rem 0 0" }}>
          <hr className="horizon" />
          <div
            className="row"
            style={{
              gap: "3rem",
              flexWrap: "wrap",
              alignItems: "flex-start",
              padding: "2.5rem 0 0",
            }}
          >
            {counted.apps > 0 ? (
              <span>
                <span
                  style={{ display: "block", fontSize: "1.6rem", lineHeight: 1.1 }}
                >
                  {counted.apps.toLocaleString("en-US")}
                </span>
                <span className="label">
                  registered {counted.apps === 1 ? "app" : "apps"}
                </span>
              </span>
            ) : null}

            {counted.calls > 0 ? (
              <span>
                <span
                  style={{ display: "block", fontSize: "1.6rem", lineHeight: 1.1 }}
                >
                  {counted.calls.toLocaleString("en-US")}
                </span>
                <span className="label">
                  {counted.calls === 1 ? "request proxied" : "requests proxied"}
                </span>
              </span>
            ) : null}

            <span>
              <span style={{ display: "block", fontSize: "1.6rem", lineHeight: 1.1 }}>
                {providerList.length}
              </span>
              <span className="label">
                providers: {providerList.map((adapter) => adapter.label).join(", ")}
              </span>
            </span>
          </div>
        </section>
      </main>

      <div className="shell">
        <Colophon />
      </div>
    </>
  );
}
