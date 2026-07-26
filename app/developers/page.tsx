import Link from "next/link";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { Masthead, Colophon } from "@/components/Chrome";
import { CopyBlock } from "@/components/CopyBlock";
import { currentUser, serverClient } from "@/lib/supabase/server";
import {
  describeRequirements,
  formatTokens,
  maxContextWindow,
  storedRequirements,
} from "@/lib/capabilities";
import { disableClient, registerClient } from "@/app/developers/actions";
import {
  nextButtonFile,
  nextPageFile,
  SNIPPET_PLACEHOLDER,
} from "@/app/developers/snippets";

export const metadata: Metadata = { title: "Register an application" };
export const dynamic = "force-dynamic";

type ClientRow = {
  id: string;
  name: string;
  homepage_url: string | null;
  redirect_uris: string[];
  client_type: string;
  is_device_client: boolean;
  created_at: string;
  disabled_at: string | null;
  requires: unknown;
};

export default async function DevelopersPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await currentUser();
  if (!user) redirect("/login?next=/developers");

  const params = await searchParams;
  const said = typeof params.said === "string" ? params.said : "";
  const secret = typeof params.secret === "string" ? params.secret : "";

  const supabase = await serverClient();
  const { data } = await supabase
    .from("oauth_clients")
    .select("*")
    .eq("created_by", user.id)
    .order("created_at", { ascending: false });

  const clients = (data ?? []) as ClientRow[];
  const contextCeiling = maxContextWindow();

  // The snippet is worth more with the person's own values already in it, so
  // it uses their first live website client. Placeholders until they have one.
  const site = clients.find(
    (client) => !client.disabled_at && !client.is_device_client,
  );
  const snippetValues = {
    origin: SNIPPET_PLACEHOLDER.origin,
    clientId: site?.id ?? SNIPPET_PLACEHOLDER.clientId,
    redirectUri: site?.redirect_uris[0] ?? SNIPPET_PLACEHOLDER.redirectUri,
  };

  return (
    <>
      <div className="shell">
        <Masthead signedIn />
      </div>

      <main className="shell" style={{ paddingBottom: "2rem" }}>
        <section className="rise" style={{ padding: "2rem 0 2.5rem" }}>
          <div className="measure">
            <p className="label">For developers</p>
            <h1 style={{ fontSize: "clamp(1.9rem, 4vw, 2.6rem)" }}>
              Register an application
            </h1>
            <p className="lede">
              An application is a website or a command line tool that shows the
              Frontier button. Registering one gives you a client id. There is no
              approval queue.
            </p>
          </div>

          {said ? (
            <p className="notice" style={{ marginTop: "2rem" }}>
              {said}
            </p>
          ) : null}

          {secret ? (
            <div className="panel" style={{ marginTop: "1.5rem", maxWidth: "40rem" }}>
              <p className="label" style={{ marginBottom: "0.5rem" }}>
                Client secret, shown once
              </p>
              <p className="mono">{secret}</p>
              <p className="fine" style={{ margin: "0.6rem 0 0" }}>
                Copy it now. Frontier keeps only a hash and cannot show it again.
                Leave this page and it is gone.
              </p>
            </div>
          ) : null}
        </section>

        <section>
          <h2 style={{ marginBottom: "1.5rem" }}>Your applications</h2>

          {clients.length === 0 ? (
            <p className="empty">Nothing registered yet.</p>
          ) : (
            <ul className="rows bare">
              {clients.map((client) => (
                <li key={client.id} className="spread">
                  <div style={{ minWidth: "18rem" }}>
                    <p style={{ margin: 0 }}>
                      {client.name}{" "}
                      <span className="fine">
                        {client.is_device_client ? "command line" : "website"},{" "}
                        {client.client_type}
                      </span>
                    </p>
                    <p className="mono" style={{ margin: "0.25rem 0 0" }}>
                      {client.id}
                    </p>
                    {client.redirect_uris.length > 0 ? (
                      <p className="fine" style={{ margin: "0.25rem 0 0" }}>
                        returns to {client.redirect_uris.join(", ")}
                      </p>
                    ) : null}
                    {storedRequirements(client.requires) ? (
                      <p className="fine" style={{ margin: "0.25rem 0 0" }}>
                        declares it needs{" "}
                        {describeRequirements(storedRequirements(client.requires)!)}
                      </p>
                    ) : null}
                  </div>
                  <div className="row" style={{ gap: "1.25rem" }}>
                    <span className={client.disabled_at ? "mark mark-off" : "mark mark-ok"}>
                      {client.disabled_at ? "disabled" : "live"}
                    </span>
                    {client.disabled_at ? null : (
                      <form action={disableClient}>
                        <input type="hidden" name="client_id" value={client.id} />
                        <button className="btn-plain" type="submit">
                          Disable
                        </button>
                      </form>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section style={{ padding: "3.5rem 0 0" }}>
          <h2 style={{ marginBottom: "1.5rem" }}>New application</h2>

          <form action={registerClient} className="panel stack-tight" style={{ maxWidth: "38rem" }}>
            <label className="field">
              <span className="label">Name</span>
              <input type="text" name="name" required placeholder="Notebook" />
            </label>

            <label className="field">
              <span className="label">Homepage, optional</span>
              <input type="url" name="homepage_url" placeholder="https://example.com" />
            </label>

            <label className="field">
              <span className="label">Redirect URIs, one per line</span>
              <textarea
                name="redirect_uris"
                rows={3}
                spellCheck={false}
                placeholder={"https://example.com/auth/frontier/callback"}
                style={{ fontFamily: "var(--mono)", fontSize: "0.85rem" }}
              />
            </label>
            <p className="fine" style={{ margin: 0 }}>
              Matched exactly, with no wildcards. These also decide which origins may
              call Frontier from a browser.
            </p>

            <label className="row" style={{ gap: "0.6rem", paddingTop: "0.6rem" }}>
              <input type="checkbox" name="is_device_client" style={{ width: "auto" }} />
              <span className="fine">
                This is a command line tool. It uses the device flow and needs no
                redirect URI.
              </span>
            </label>

            <label className="row" style={{ gap: "0.6rem" }}>
              <input type="checkbox" name="confidential" style={{ width: "auto" }} />
              <span className="fine">
                Issue a client secret. Only for servers that can keep one. A browser
                app or a CLI should leave this off and rely on PKCE.
              </span>
            </label>

            <fieldset
              className="choices"
              style={{ marginTop: "1.4rem", paddingTop: "1.2rem" }}
            >
              <legend className="label">Requirements, optional</legend>

              <p className="fine" style={{ margin: "0 0 1rem" }}>
                What your application needs from a model, not which model you would
                like. Users see these in plain words on the consent screen before they
                approve anything, and Frontier only offers them models that qualify.
                Declaring more than you need narrows the set of people who can use
                your app, so leave both blank unless the app genuinely breaks without
                them.
              </p>

              <label className="row" style={{ gap: "0.6rem", alignItems: "flex-start" }}>
                <input
                  type="checkbox"
                  name="requires_tools"
                  style={{ width: "auto", marginTop: "0.35rem" }}
                />
                <span className="fine" style={{ flex: 1, minWidth: "16rem" }}>
                  Needs tool calling. Tick this only if your app sends{" "}
                  <span className="mono">tools</span> and cannot do anything useful
                  without them.
                </span>
              </label>

              <label className="field" style={{ paddingTop: "1rem" }}>
                <span className="label">Minimum context window, in tokens</span>
                <input
                  type="number"
                  name="requires_context_window"
                  min={1}
                  max={contextCeiling}
                  step={1024}
                  placeholder={`blank for no minimum, up to ${contextCeiling}`}
                />
              </label>
              <p className="fine" style={{ margin: 0 }}>
                {contextCeiling > 0
                  ? `The largest window any connectable model publishes is ${formatTokens(contextCeiling)} (${contextCeiling} tokens), so that is the ceiling.`
                  : "No model Frontier can reach publishes a context window, so a minimum cannot be promised yet."}
              </p>
            </fieldset>

            <div style={{ paddingTop: "0.8rem" }}>
              <button className="btn" type="submit">
                Register
              </button>
            </div>
          </form>

          <p className="fine" style={{ marginTop: "1.5rem" }}>
            Next step: the <Link href="/docs/partners">integration guide</Link>.
          </p>
        </section>

        <section style={{ padding: "4rem 0 0" }}>
          <div className="spread" style={{ marginBottom: "1.5rem" }}>
            <h2>Drop it into Next.js</h2>
            <p className="fine" style={{ margin: 0, maxWidth: "24rem" }}>
              Two files, no SDK, no server route.{" "}
              {site
                ? `Filled in with ${site.name} and its first redirect URI.`
                : "Register an application above and these fill themselves in with your client id."}
            </p>
          </div>

          <div className="stack" style={{ maxWidth: "44rem" }}>
            <CopyBlock filename="app/frontier.tsx" code={nextButtonFile(snippetValues)} />
            <CopyBlock
              filename="app/page.tsx"
              code={nextPageFile({ origin: snippetValues.origin })}
            />
          </div>

          <ul className="bare stack-tight fine" style={{ paddingTop: "1.5rem", maxWidth: "34rem" }}>
            <li>
              The redirect URI in the first file has to be one you registered
              above, matched exactly. That list is also the CORS allow list.
            </li>
            <li>
              The token is a Frontier token, not a provider key. It works for
              your app alone and the person can revoke it without touching
              anything else of theirs.
            </li>
            <li>
              There is no model field in the request. The person chose their
              model on Frontier, and that is the one your call runs on unless
              they let you suggest one.
            </li>
            <li>
              With a backend, send the code to it and exchange it server side
              instead. The <Link href="/docs/partners">integration guide</Link>{" "}
              has that version.
            </li>
          </ul>
        </section>
      </main>

      <div className="shell">
        <Colophon />
      </div>
    </>
  );
}
