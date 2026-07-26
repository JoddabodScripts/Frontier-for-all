import { redirect } from "next/navigation";
import Link from "next/link";
import type { Metadata } from "next";
import { Masthead, Colophon } from "@/components/Chrome";
import { ConsentModelChoice } from "@/components/ConsentModelChoice";
import { HorizonGlyph } from "@/components/Wordmark";
import { currentUser } from "@/lib/supabase/server";
import { getClient, isRegisteredRedirectUri } from "@/lib/oauth/clients";
import {
  connectedProviders,
  eligibleModels,
  loadPreferences,
  resolveModelChoice,
} from "@/lib/models";
import { storedRequirements } from "@/lib/capabilities";
import { ConsentRequirements } from "@/components/ConsentRequirements";
import { requirementStateFor } from "@/lib/consent";
import { pickerProvidersFor, providerLabel } from "@/lib/providers";
import { policy } from "@/lib/config";
import { approveAuthorization, denyAuthorization } from "@/app/authorize/actions";

export const metadata: Metadata = { title: "Approve access" };

type Params = Record<string, string | string[] | undefined>;

function one(params: Params, key: string): string {
  const value = params[key];
  return typeof value === "string" ? value : "";
}

/**
 * GET /authorize
 *
 * Two kinds of failure are handled differently, as RFC 6749 section 4.1.2.1
 * requires. An unknown client or an unregistered redirect URI is shown here,
 * because sending the error onward would mean trusting an address the partner
 * never proved it owns. Everything else redirects back with an error code.
 */
export default async function AuthorizePage({
  searchParams,
}: {
  searchParams: Promise<Params>;
}) {
  const params = await searchParams;

  const clientId = one(params, "client_id");
  const redirectUri = one(params, "redirect_uri");
  const state = one(params, "state");
  const codeChallenge = one(params, "code_challenge");
  const method = one(params, "code_challenge_method");
  const responseType = one(params, "response_type") || "code";
  const scope = one(params, "scope") || policy.defaultScopes.join(" ");

  const client = clientId ? await getClient(clientId) : null;

  if (!client) return <Refusal reason="That application is not registered with Frontier." />;
  if (!redirectUri || !isRegisteredRedirectUri(client, redirectUri)) {
    return (
      <Refusal reason="That return address is not one this application registered. Frontier will not send a code there." />
    );
  }

  const bounce = (error: string, description: string) => {
    const target = new URL(redirectUri);
    target.searchParams.set("error", error);
    target.searchParams.set("error_description", description);
    if (state) target.searchParams.set("state", state);
    redirect(target.toString());
  };

  if (responseType !== "code") {
    bounce("unsupported_response_type", "Frontier only issues authorization codes.");
  }
  if (!codeChallenge || method !== "S256") {
    bounce(
      "invalid_request",
      "PKCE with code_challenge_method=S256 is required on every authorization request.",
    );
  }

  const requestedScopes = scope.split(/\s+/).filter(Boolean);
  const unknown = requestedScopes.filter(
    (item) => !(policy.supportedScopes as readonly string[]).includes(item),
  );
  if (unknown.length > 0) {
    bounce("invalid_scope", `Frontier does not know the scope ${unknown[0]}.`);
  }

  const user = await currentUser();
  if (!user) {
    const back = new URL("/authorize", "http://local");
    for (const [key, value] of Object.entries(params)) {
      if (typeof value === "string") back.searchParams.set(key, value);
    }
    redirect(`/login?next=${encodeURIComponent(back.pathname + back.search)}`);
  }

  const requires = storedRequirements(client.requires);

  const [{ global, perClient }, connected, choice, eligible] = await Promise.all([
    loadPreferences(user.id),
    connectedProviders(user.id),
    // What this app would run on if the person simply approved. Computing it is
    // the whole reason a declared requirement is usually invisible: most of the
    // time the answer already qualifies and there is nothing to ask.
    requires
      ? resolveModelChoice({ userId: user.id, clientId: client.id, requires })
      : Promise.resolve(null),
    requires ? eligibleModels(user.id, requires) : Promise.resolve([]),
  ]);

  const override = perClient.find((row) => row.client_id === client.id) ?? null;
  const pickerProviders = pickerProvidersFor(connected.map((row) => row.provider));
  const globalProvider = global?.provider ?? connected[0]?.provider ?? null;

  const requirementState = requirementStateFor({ requires, choice, eligible });
  const connectedNames = connected.map((row) => providerLabel(row.provider)).join(", ");

  return (
    <>
      <div className="shell">
        <Masthead signedIn />
      </div>

      <main className="shell" style={{ padding: "3.5rem 0 0" }}>
        <div className="measure stack rise" style={{ maxWidth: "30rem" }}>
          <p className="label">Approve access</p>

          <h1 style={{ fontSize: "clamp(1.8rem, 4vw, 2.4rem)" }}>{client.name}</h1>

          <p className="lede">
            {client.name} is asking to make AI calls through your Frontier account.
          </p>

          {client.homepage_url ? (
            <p className="fine" style={{ marginTop: "-0.6rem" }}>
              {new URL(client.homepage_url).host}
            </p>
          ) : null}

          <hr className="horizon" />

          <div>
            <p className="label" style={{ marginBottom: "0.8rem" }}>
              What this allows
            </p>
            <ul className="bare stack-tight fine">
              <li>Send AI requests that draw on your connected provider quota.</li>
              <li>See nothing about your provider key, not even its name.</li>
              <li>Run on the model shown below, and no other.</li>
            </ul>
          </div>

          <form className="stack">
            <input type="hidden" name="client_id" value={client.id} />
            <input type="hidden" name="redirect_uri" value={redirectUri} />
            <input type="hidden" name="state" value={state} />
            <input type="hidden" name="code_challenge" value={codeChallenge} />
            <input type="hidden" name="scope" value={requestedScopes.join(" ")} />

            {requires && requirementState !== "none" ? (
              <ConsentRequirements
                state={requirementState}
                appName={client.name}
                requires={requires}
                choice={choice}
                eligible={eligible}
                connectedCount={connected.length}
                connectedNames={connectedNames}
                idPrefix="consent-eligible"
                hasOverride={Boolean(override)}
              />
            ) : null}

            {requirementState === "none" ? (
              <div className="panel">
                {pickerProviders.length > 0 ? (
                  <ConsentModelChoice
                    idPrefix="consent"
                    appName={client.name}
                    providers={pickerProviders}
                    globalProvider={globalProvider}
                    globalModel={global?.model ?? null}
                    globalLabel={global ? providerLabel(global.provider) : null}
                    overrideProvider={override?.provider ?? null}
                    overrideModel={override?.model ?? null}
                    overrideAllowsHint={override?.allow_model_hint === true}
                    hasOverride={Boolean(override)}
                  />
                ) : (
                  <div className="spread" style={{ alignItems: "flex-start" }}>
                    <div>
                      <p className="label" style={{ marginBottom: "0.35rem" }}>
                        Your model for this app
                      </p>
                      <p className="fine" style={{ margin: 0 }}>
                        You have not connected a provider key yet, so there is nothing
                        to choose between. You can approve now and connect one after,
                        but calls will fail until you do.
                      </p>
                    </div>
                    <HorizonGlyph
                      className="glyph"
                      // A quiet reminder of whose horizon this is.
                    />
                  </div>
                )}
              </div>
            ) : null}

            {connected.length === 0 && requirementState !== "blocked" ? (
              <p className="notice">
                <Link href="/dashboard">Connect a provider key first</Link> if you would
                rather have this working the moment you return.
              </p>
            ) : null}

            <div className="row" style={{ paddingTop: "0.5rem" }}>
              {requirementState === "blocked" ? null : (
                <button className="btn" formAction={approveAuthorization}>
                  Approve
                </button>
              )}
              <button className="btn btn-quiet" formAction={denyAuthorization}>
                {requirementState === "blocked" ? "Go back" : "Not now"}
              </button>
            </div>
          </form>

          {requirementState === "qualifies" || requirementState === "blocked" ? null : (
            <p className="fine" style={{ marginTop: "-0.4rem" }}>
              Whatever you choose here becomes this app&apos;s own setting, and you can
              change it later without touching any other app.
            </p>
          )}

          <p className="fine">
            Signed in as {user.email}. You can withdraw this at any time from your{" "}
            <Link href="/dashboard">dashboard</Link>, and this app alone loses access.
          </p>
        </div>
      </main>

      <div className="shell">
        <Colophon />
      </div>
    </>
  );
}

function Refusal({ reason }: { reason: string }) {
  return (
    <>
      <div className="shell">
        <Masthead signedIn={false} />
      </div>
      <main className="shell" style={{ padding: "5rem 0" }}>
        <div className="measure stack rise" style={{ maxWidth: "28rem" }}>
          <p className="label">Request stopped</p>
          <h1 style={{ fontSize: "clamp(1.7rem, 4vw, 2.2rem)" }}>
            Frontier did not continue
          </h1>
          <p className="lede">{reason}</p>
          <p className="fine">
            Nothing was shared and nothing was signed in. If you arrived here from a
            site you trust, its integration needs fixing rather than your account.
          </p>
          <p>
            <Link href="/">Back to Frontier</Link>
          </p>
        </div>
      </main>
      <div className="shell">
        <Colophon />
      </div>
    </>
  );
}
