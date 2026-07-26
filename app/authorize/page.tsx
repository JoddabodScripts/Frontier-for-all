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
import {
  describeRequirements,
  storedRequirements,
  type ModelEntry,
} from "@/lib/capabilities";
import { pickerProvidersFor, providerLabel } from "@/lib/providers";
import type { PickerProvider } from "@/components/ModelPicker";
import { ModelPicker } from "@/components/ModelPicker";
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

  /**
   * Exactly three states, and which one applies is decided here rather than in
   * the markup:
   *
   *  - "qualifies": the model already meets what the app asked for. One line,
   *    no input, approve as normal.
   *  - "choose": it does not, but something else the person has connected does.
   *    A picker of only those, saved as this app's own model, which is the same
   *    per-app override the dashboard writes.
   *  - "blocked": nothing they have connected qualifies. Not approvable, and the
   *    honest thing to offer is the page where they connect another provider.
   */
  const requirementState: "none" | "qualifies" | "choose" | "blocked" = !requires
    ? "none"
    : choice?.eligible
      ? "qualifies"
      : eligible.length > 0
        ? "choose"
        : "blocked";

  const eligiblePicker = pickerFromEligible(eligible);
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

            {requires && requirementState === "qualifies" && choice ? (
              <div className="panel">
                <p className="label" style={{ marginBottom: "0.35rem" }}>
                  Your model for this app
                </p>
                <p className="fine" style={{ margin: 0 }}>
                  {client.name} needs {describeRequirements(requires)}, and{" "}
                  {choice.model} on {providerLabel(choice.provider)} — the model you
                  already use{override ? " for this app" : " by default"} — provides it.
                  Nothing to change.
                </p>
              </div>
            ) : null}

            {requires && requirementState === "choose" ? (
              <div className="panel stack-tight">
                <p className="label" style={{ marginBottom: "0.35rem" }}>
                  This app needs a different model
                </p>
                <p className="fine" style={{ margin: "0 0 0.9rem" }}>
                  {client.name} needs {describeRequirements(requires)}
                  {choice
                    ? `, which ${choice.model} on ${providerLabel(choice.provider)} does not provide`
                    : ""}
                  . These are the models you have connected that do. This becomes this
                  app&apos;s own setting and changes nothing else.
                </p>

                {/*
                  The same per-app override the dashboard writes, so this takes the
                  existing code path and shows up as user_client_override on every
                  call. No new kind of preference exists.
                */}
                <input type="hidden" name="model_mode" value="pinned" />

                <ModelPicker
                  idPrefix="consent-eligible"
                  providers={eligiblePicker}
                  selectedProvider={eligible[0]?.provider ?? null}
                  selectedModel={eligible[0]?.model ?? null}
                />
              </div>
            ) : null}

            {requires && requirementState === "blocked" ? (
              <div className="panel">
                <div className="spread" style={{ alignItems: "flex-start" }}>
                  <div>
                    <p className="label" style={{ marginBottom: "0.35rem" }}>
                      Nothing you have connected can run this app
                    </p>
                    <p className="fine" style={{ margin: 0 }}>
                      {client.name} needs {describeRequirements(requires)}.{" "}
                      {connected.length === 0
                        ? "You have not connected a provider key yet, so there is no model to run it on."
                        : `None of the models on ${connectedNames} provide that.`}{" "}
                      Connect a provider that does and this app works on its first
                      call. Approving it now would only produce failed ones.
                    </p>
                  </div>
                  <HorizonGlyph
                    className="glyph"
                    // A quiet reminder of whose horizon this is.
                  />
                </div>
                <p className="fine" style={{ margin: "1rem 0 0" }}>
                  <Link href="/dashboard">Connect a provider key</Link>, then come back
                  to this page.
                </p>
              </div>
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

/**
 * The eligible models, in the shape the picker wants.
 *
 * Deliberately not `pickerProvidersFor`, which offers a provider's whole
 * catalogue. When an app has declared requirements, an option that does not
 * qualify has no business being selectable: choosing it would produce a 409 on
 * the app's first call, which is a worse experience than a shorter list. The
 * provider's own default model is replaced by the first model of theirs that
 * qualifies, for the same reason.
 */
function pickerFromEligible(entries: ModelEntry[]): PickerProvider[] {
  const byProvider = new Map<string, PickerProvider>();

  for (const entry of entries) {
    const model = { id: entry.model, label: entry.label, note: entry.note };
    const existing = byProvider.get(entry.provider);

    if (existing) {
      existing.models.push(model);
      continue;
    }

    byProvider.set(entry.provider, {
      id: entry.provider,
      label: entry.providerLabel,
      defaultModel: entry.model,
      models: [model],
    });
  }

  return [...byProvider.values()];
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
