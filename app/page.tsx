import Link from "next/link";
import { Masthead, Colophon } from "@/components/Chrome";
import { SignInWithFrontier } from "@/components/SignInWithFrontier";
import { currentUser } from "@/lib/supabase/server";

export default async function Landing() {
  const user = await currentUser();

  return (
    <>
      <div className="shell">
        <Masthead signedIn={Boolean(user)} />
      </div>

      <main className="shell">
        <section className="rise" style={{ padding: "5rem 0 3rem" }}>
          <div className="measure stack">
            <p className="label">An OAuth broker for free AI</p>
            <h1>One key. Once. Everywhere.</h1>
            <p className="lede">
              Connect a free provider key to your Frontier account a single time.
              After that, any site or coding agent with the Frontier button simply
              asks for access. You never paste a key into a third party again, and
              the sites you use never see one.
            </p>
            <div className="row" style={{ marginTop: "0.5rem" }}>
              <Link className="btn" href={user ? "/dashboard" : "/login"}>
                {user ? "Open your dashboard" : "Create an account"}
              </Link>
              <Link className="btn btn-quiet" href="/docs/partners">
                Add the button to your site
              </Link>
            </div>
          </div>
        </section>

        <div className="sky rise rise-2" role="presentation" />

        <section className="rise rise-3" style={{ padding: "4.5rem 0 0" }}>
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
                <strong style={{ fontWeight: 500 }}>Sign in anywhere.</strong>{" "}
                <span className="fine">
                  Any partner site or CLI shows the Frontier button. You approve it
                  once, and it works. Revoke it whenever you like.
                </span>
              </span>
              <span className="label">03</span>
            </li>
          </ol>
        </section>

        <section style={{ padding: "4.5rem 0 0" }}>
          <div className="spread" style={{ marginBottom: "2rem" }}>
            <h2>You choose the model</h2>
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
          </div>
        </section>

        <section style={{ padding: "4.5rem 0 0" }}>
          <hr className="horizon" />
          <div
            className="spread"
            style={{ alignItems: "center", padding: "3rem 0 0" }}
          >
            <div className="measure" style={{ maxWidth: "28rem" }}>
              <h3 style={{ marginBottom: "0.6rem" }}>For partner sites</h3>
              <p className="fine" style={{ margin: 0 }}>
                Standard authorization code with PKCE, and a device flow for CLI
                tools. One button, no SDK, no key handling on your side. There is
                a <Link href="/demo">working example</Link> you can try.
              </p>
            </div>
            <SignInWithFrontier href="/demo" />
          </div>
        </section>
      </main>

      <div className="shell">
        <Colophon />
      </div>
    </>
  );
}
