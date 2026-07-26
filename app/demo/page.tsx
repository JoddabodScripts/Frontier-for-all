import Link from "next/link";
import type { Metadata } from "next";
import { Masthead, Colophon } from "@/components/Chrome";
import { currentUser } from "@/lib/supabase/server";
import { ensureDemoClient } from "@/lib/demo";
import { DemoConsole } from "@/app/demo/DemoConsole";

export const metadata: Metadata = { title: "Example partner site" };
export const dynamic = "force-dynamic";

/**
 * A partner site, pretending. Everything below the heading behaves exactly as
 * somebody else's website would: it holds a client id, it shows the button, it
 * gets a Frontier token, and it has no idea which provider key is behind it.
 */
export default async function DemoPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [params, user, demo] = await Promise.all([
    searchParams,
    currentUser(),
    ensureDemoClient(),
  ]);

  // Frontier redirects back here with a code. Knowing that on the server means
  // the sign in button is never rendered after consent, not even for a moment.
  const returning = typeof params.code === "string";

  return (
    <>
      <div className="shell">
        <Masthead signedIn={Boolean(user)} />
      </div>

      <main className="shell" style={{ padding: "2.5rem 0 0" }}>
        <div className="measure stack rise" style={{ maxWidth: "34rem" }}>
          <p className="label">Example partner site</p>
          <h1 style={{ fontSize: "clamp(1.9rem, 4vw, 2.6rem)" }}>
            Somebody else&apos;s website
          </h1>
          <p className="lede">
            This page is a stand-in for a site that wants AI without asking you
            for a key. It holds nothing but a client id. Sign in and it can talk
            to a model on your quota, on the model you chose.
          </p>
        </div>

        <div className="rise rise-2" style={{ paddingTop: "2.5rem" }}>
          <DemoConsole
            clientId={demo.clientId}
            redirectUri={demo.redirectUri}
            returning={returning}
          />
        </div>

        <section style={{ padding: "4rem 0 0" }}>
          <hr className="horizon" />
          <div className="measure" style={{ maxWidth: "34rem", paddingTop: "2.5rem" }}>
            <h3 style={{ marginBottom: "0.8rem" }}>What this page can and cannot do</h3>
            <ul className="bare stack-tight fine">
              <li>
                It never sees your provider key. It holds a Frontier access token
                that works only for this one site.
              </li>
              <li>
                It sends a deliberately wrong model in every request, to show you
                that Frontier ignores it. Watch the model line above the reply.
              </li>
              <li>
                It appears on your{" "}
                <Link href="/dashboard">dashboard</Link> as "Frontier Demo", with
                its own revoke button. Revoke it and this page stops working while
                everything else keeps going.
              </li>
              <li>
                The button is the real widget from{" "}
                <code>/frontier-button.js</code>, not a copy.
              </li>
            </ul>
            <p className="fine" style={{ marginTop: "1.5rem" }}>
              The code behind this page is the shortest honest integration:{" "}
              <Link href="/docs/partners">the partner guide</Link> walks through it.
            </p>
          </div>
        </section>
      </main>

      <div className="shell">
        <Colophon />
      </div>
    </>
  );
}
