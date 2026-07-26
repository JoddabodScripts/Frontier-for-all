/**
 * The provider adapter layer.
 *
 * Every provider Frontier supports speaks the OpenAI-compatible shape, so an
 * adapter is a base URL, a curated model list, and the published shape of the
 * free tier. Adding another one is an entry in the registry, not a change to
 * the proxy.
 */

/**
 * What a model can do, as the provider publishes it.
 *
 * **An absent field means UNKNOWN, and unknown must never be treated as
 * false.** Every consumer of this type in the codebase depends on that reading,
 * so it is worth saying why rather than only that.
 *
 * These catalogues are curated by hand and lag the providers, which means a
 * missing key is the normal state of affairs rather than an oversight. Reading
 * a missing key as `false` would quietly hide a model a user has connected and
 * can legitimately run, and the user would have no way to tell why. Reading it
 * as `true` would promise a partner something the provider may refuse
 * mid-request. So a value that could not be confirmed against the provider's
 * own documentation is left out entirely, and "unknown" is carried all the way
 * through eligibility rather than collapsed into a boolean at the edges.
 *
 * The practical consequence, stated once here and enforced in
 * `lib/capabilities.ts`: a model with no capability data satisfies every
 * requirement a partner can declare.
 */
export type Capabilities = {
  tools?: boolean;
  context_window?: number;
  streaming?: boolean;
  json_mode?: boolean;
  vision?: boolean;
};

export type ModelSpec = {
  id: string;
  label: string;
  note: string;
  /** Absent, or any absent field within it, means unknown. Never false. */
  capabilities?: Capabilities;
};

/** One catalogued model, carrying the provider it belongs to. */
export type ModelEntry = {
  provider: string;
  providerLabel: string;
  model: string;
  label: string;
  note: string;
  capabilities: Capabilities | null;
};

export function toModelEntry(
  provider: { id: string; label: string },
  model: ModelSpec,
): ModelEntry {
  return {
    provider: provider.id,
    providerLabel: provider.label,
    model: model.id,
    label: model.label,
    note: model.note,
    capabilities: model.capabilities ?? null,
  };
}

/**
 * What the provider gives away for free, as published.
 *
 * Used only to put the usage view in proportion. It is Frontier's reading of a
 * provider's documentation, not a promise, and providers change these without
 * telling anyone.
 */
export type FreeTier = {
  unit: "requests" | "tokens";
  amount: number;
  period: "day" | "month";
  note: string;
};

export type ProviderAdapter = {
  /** Stable identifier stored in model_preferences and provider_keys. */
  id: string;
  label: string;
  /** Shown on the dashboard next to the "connect a key" field. */
  keyHelpUrl: string;
  keyHelpText: string;
  /** A loose sanity check, not authentication. */
  looksLikeKey(value: string): boolean;
  models: ModelSpec[];
  defaultModel: string;
  freeTier: FreeTier;
  /**
   * Send an OpenAI-compatible chat completion upstream and hand back the raw
   * Response so the proxy can stream it through untouched.
   */
  chatCompletion(input: {
    apiKey: string;
    body: Record<string, unknown>;
    signal?: AbortSignal;
  }): Promise<Response>;
};

export function openAiCompatibleAdapter(config: {
  id: string;
  label: string;
  baseUrl: string;
  keyHelpUrl: string;
  keyHelpText: string;
  keyPrefix?: string;
  models: ModelSpec[];
  defaultModel: string;
  freeTier: FreeTier;
  /** Anything the provider wants on top of Authorization. */
  extraHeaders?: Record<string, string>;
}): ProviderAdapter {
  return {
    id: config.id,
    label: config.label,
    keyHelpUrl: config.keyHelpUrl,
    keyHelpText: config.keyHelpText,
    models: config.models,
    defaultModel: config.defaultModel,
    freeTier: config.freeTier,
    looksLikeKey(value: string) {
      const trimmed = value.trim();
      if (trimmed.length < 16) return false;
      if (config.keyPrefix) return trimmed.startsWith(config.keyPrefix);
      return true;
    },
    async chatCompletion({ apiKey, body, signal }) {
      return fetch(`${config.baseUrl}/chat/completions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
          ...config.extraHeaders,
        },
        body: JSON.stringify(body),
        signal,
      });
    },
  };
}
