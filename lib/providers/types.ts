/**
 * The provider adapter layer.
 *
 * Every provider Frontier supports speaks the OpenAI-compatible shape, so an
 * adapter is a base URL, a curated model list, and the published shape of the
 * free tier. Adding another one is an entry in the registry, not a change to
 * the proxy.
 */

export type ModelSpec = {
  id: string;
  label: string;
  note: string;
};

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
