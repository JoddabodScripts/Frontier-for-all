import "server-only";
import { adminClient } from "@/lib/supabase/admin";
import { catalogueEntries, getProvider, groq } from "@/lib/providers";
import type { Capabilities } from "@/lib/providers/types";
import {
  eligibleFrom,
  missingCapabilities,
  type ModelEntry,
  type Requirements,
} from "@/lib/capabilities";

/**
 * Model selection belongs to the user.
 *
 * This file is the single place that decides which model a proxied request
 * runs on. Read it as the enforcement of the product rule: the partner site
 * does not choose the model. The user does, on their own dashboard.
 *
 * The only way a value from the request body reaches the upstream provider is
 * the client_hint branch below, and that branch is unreachable unless the user
 * has turned on allow_model_hint for that specific app.
 */

export type ModelSource = "user_default" | "user_client_override" | "client_hint";

export type ModelChoice = {
  provider: string;
  model: string;
  source: ModelSource;
  /**
   * Whether this model meets the requirements the client declared. True when
   * the client declared none, and true when the model's capabilities are simply
   * unknown.
   */
  eligible: boolean;
  /** The declared requirements this model is published as not meeting. */
  missing: string[];
};

export type PreferenceRow = {
  id: string;
  user_id: string;
  client_id: string | null;
  provider: string;
  model: string;
  allow_model_hint: boolean;
  updated_at: string;
};

export type ConnectedProvider = {
  provider: string;
  priority: number;
};

/**
 * What Frontier knows a model can do.
 *
 * `null` covers both of the ways there is nothing to say: a provider or model
 * that is not in a catalogue at all, and a catalogued model whose capabilities
 * were never confirmed. Neither is an error. A user can hold a preference for a
 * model that has since left its provider's catalogue, and that model still runs
 * — see `modelForProvider` — so this has to answer quietly rather than throw.
 *
 * Callers must read `null`, and any absent field on a returned object, as
 * unknown. Never as false.
 */
export function capabilitiesFor(
  provider: string,
  modelId: string,
): Capabilities | null {
  const adapter = getProvider(provider);
  if (!adapter) return null;

  const spec = adapter.models.find((model) => model.id === modelId);
  return spec?.capabilities ?? null;
}

export async function loadPreferences(userId: string): Promise<{
  global: PreferenceRow | null;
  perClient: PreferenceRow[];
}> {
  const { data } = await adminClient()
    .from("model_preferences")
    .select("*")
    .eq("user_id", userId);

  const rows = (data ?? []) as PreferenceRow[];
  return {
    global: rows.find((row) => row.client_id === null) ?? null,
    perClient: rows.filter((row) => row.client_id !== null),
  };
}

export async function connectedProviders(userId: string): Promise<ConnectedProvider[]> {
  const { data } = await adminClient()
    .from("provider_keys")
    .select("provider, priority")
    .eq("user_id", userId)
    .order("priority", { ascending: true });

  return (data ?? []) as ConnectedProvider[];
}

/**
 * Record the model decision made on a consent screen.
 *
 * Both consent screens, browser and device, offer the same three answers, so
 * both write through here. "default" means this app gets no setting of its own
 * and follows the user's default from then on, which is why it deletes rather
 * than writes. The other two pin a model, differing only in whether the app may
 * name its own model per request.
 *
 * A malformed or absent choice is left alone rather than treated as an error:
 * consent is the thing being granted, and a preference that failed to save is
 * recoverable on the dashboard in a way a lost approval is not.
 */
export async function saveConsentModelChoice(input: {
  userId: string;
  clientId: string;
  mode: string;
  provider: string;
  model: string;
}): Promise<void> {
  const { mode } = input;
  if (mode !== "default" && mode !== "pinned" && mode !== "app_choice") return;

  const db = adminClient();

  if (mode === "default") {
    await db
      .from("model_preferences")
      .delete()
      .eq("user_id", input.userId)
      .eq("client_id", input.clientId);
    return;
  }

  const model = input.model.trim();
  if (!getProvider(input.provider) || !model) return;

  const row = {
    provider: input.provider,
    model,
    allow_model_hint: mode === "app_choice",
  };

  const { data: existing } = await db
    .from("model_preferences")
    .select("id")
    .eq("user_id", input.userId)
    .eq("client_id", input.clientId)
    .maybeSingle();

  if (existing) {
    await db
      .from("model_preferences")
      .update({ ...row, updated_at: new Date().toISOString() })
      .eq("id", (existing as { id: string }).id);
  } else {
    await db
      .from("model_preferences")
      .insert({ user_id: input.userId, client_id: input.clientId, ...row });
  }
}

/**
 * Every model the user could run right now, across the providers they have
 * connected, that meets the requirements a client declared.
 *
 * A model with unknown capabilities is eligible. That is not a leniency to be
 * tightened later: unknown means Frontier's curated catalogue has nothing to say
 * about a model the user has connected and can perfectly well run, and the
 * provider is the right thing to answer for it.
 */
export async function eligibleModels(
  userId: string,
  requires: Requirements | null,
): Promise<ModelEntry[]> {
  const connected = await connectedProviders(userId);
  return eligibleFrom(
    catalogueEntries(connected.map((row) => row.provider)),
    requires,
  );
}

/**
 * Decide provider and model for one proxied call.
 *
 * `requestedModel` is whatever the partner put in the request body. It is
 * accepted only when the user has explicitly enabled hints for that app, and
 * even then it names a model, never a provider. Nothing a partner sends can
 * move a user's traffic to a different provider or a different key.
 *
 * `requires` is what the client declared at registration. It cannot change any
 * of the above: it is read after the model has already been chosen, and its only
 * effect is to report whether that model qualifies. A partner narrowing the set
 * of acceptable models is still not a partner picking from it.
 */
export async function resolveModelChoice(input: {
  userId: string;
  clientId: string;
  requestedModel?: unknown;
  requires?: Requirements | null;
}): Promise<ModelChoice | null> {
  const [{ global, perClient }, connected] = await Promise.all([
    loadPreferences(input.userId),
    connectedProviders(input.userId),
  ]);

  return chooseModel({
    clientId: input.clientId,
    global,
    perClient,
    connected,
    requestedModel: input.requestedModel,
    requires: input.requires,
  });
}

/**
 * The decision itself, with the database left outside.
 *
 * Split out from `resolveModelChoice` so the rule can be asserted directly
 * rather than inferred: given preferences and a request body, this is the only
 * function that decides what runs, and a test can hand it a partner's `model`
 * and watch it be ignored.
 */
export function chooseModel(input: {
  clientId: string;
  global: PreferenceRow | null;
  perClient: PreferenceRow[];
  connected: ConnectedProvider[];
  requestedModel?: unknown;
  requires?: Requirements | null;
}): ModelChoice | null {
  const { global, perClient, connected } = input;
  const override = perClient.find((row) => row.client_id === input.clientId) ?? null;
  const effective = override ?? global;

  if (connected.length === 0) return null;

  const preferredProvider =
    effective && connected.some((row) => row.provider === effective.provider)
      ? effective.provider
      : connected[0].provider;

  const adapter = getProvider(preferredProvider) ?? groq;

  const requires = input.requires ?? null;

  // Eligibility is a report on the resolved choice, never an input to it, which
  // is why it is computed last and applied to whichever model won.
  const withEligibility = (choice: Omit<ModelChoice, "eligible" | "missing">): ModelChoice => {
    const missing = missingCapabilities(
      requires,
      capabilitiesFor(choice.provider, choice.model),
    );
    return { ...choice, eligible: missing.length === 0, missing };
  };

  const choice = withEligibility({
    provider: preferredProvider,
    model: effective?.model ?? adapter.defaultModel,
    source: override ? "user_client_override" : "user_default",
  });

  const hintsAllowed = effective?.allow_model_hint === true;
  const requested =
    typeof input.requestedModel === "string" ? input.requestedModel.trim() : "";

  if (hintsAllowed && requested.length > 0 && requested !== choice.model) {
    return withEligibility({
      provider: choice.provider,
      model: requested,
      source: "client_hint",
    });
  }

  return choice;
}

/**
 * Failover order for one call. The user's chosen provider is tried first, then
 * anything else they have connected, in the priority order they set.
 */
export async function providerChain(
  userId: string,
  preferred: string,
): Promise<string[]> {
  const connected = await connectedProviders(userId);
  const rest = connected
    .map((row) => row.provider)
    .filter((provider) => provider !== preferred && getProvider(provider) !== null);

  return [preferred, ...rest];
}

/**
 * For failover only.
 *
 * When a call moves to a different provider than the one the user chose, the
 * model they picked may not exist there, so that provider's default is used
 * instead. This must never be applied to the user's own provider: Frontier's
 * catalogue is a convenience list, not the set of models Groq serves, and
 * quietly swapping a model the user asked for would be worse than letting the
 * provider return a clear error about it.
 */
export function modelForProvider(providerId: string, preferredModel: string): string {
  const adapter = getProvider(providerId);
  if (!adapter) return preferredModel;
  const known = adapter.models.some((model) => model.id === preferredModel);
  return known ? preferredModel : adapter.defaultModel;
}
