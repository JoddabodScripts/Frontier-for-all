import {
  openAiCompatibleAdapter,
  toModelEntry,
  type ModelEntry,
  type ProviderAdapter,
} from "@/lib/providers/types";

/**
 * Provider registry.
 *
 * All four have a free tier a person can get without a card, and all four are
 * API key only, which is the whole reason Frontier exists: none of them offer
 * OAuth delegation, so Frontier provides that layer and keeps the key.
 *
 * The model lists are curated rather than complete. Providers add models faster
 * than any hardcoded list keeps up, and Frontier deliberately does not call a
 * provider's model endpoint from the dashboard, because that would mean
 * decrypting a user's key somewhere other than the proxy.
 *
 * The same lag governs the `capabilities` blocks below. Each value is copied
 * from the provider's own published documentation, and anything that could not
 * be confirmed there is left out rather than guessed: an absent field means
 * unknown, never false. Several models in these lists have since dropped out of
 * their provider's published catalogue entirely, and those carry no capability
 * data at all, because a claim about a model the provider no longer documents is
 * not a claim Frontier can stand behind. They stay selectable regardless, for
 * the reason described in `modelForProvider`.
 */

export const groq: ProviderAdapter = openAiCompatibleAdapter({
  id: "groq",
  label: "Groq",
  baseUrl: "https://api.groq.com/openai/v1",
  keyHelpUrl: "https://console.groq.com/keys",
  keyHelpText:
    "Create a free Groq account, open the API keys page, and make a key. Groq does not ask for a card.",
  keyPrefix: "gsk_",
  defaultModel: "llama-3.3-70b-versatile",
  freeTier: {
    unit: "requests",
    amount: 14400,
    period: "day",
    note: "Roughly 14,400 requests a day on Llama 3.3 70B. The most generous recurring free tier of the four.",
  },
  // Context windows and tool use from console.groq.com/docs/models and
  // /docs/tool-use. JSON object mode is documented as available on every model
  // Groq hosts, which is why json_mode is set without a per-model source.
  models: [
    {
      id: "llama-3.3-70b-versatile",
      label: "Llama 3.3 70B",
      note: "A good general default. Strong reasoning, generous free quota.",
      capabilities: {
        tools: true,
        context_window: 131_072,
        streaming: true,
        json_mode: true,
        vision: false,
      },
    },
    {
      id: "llama-3.1-8b-instant",
      label: "Llama 3.1 8B",
      note: "Fastest and cheapest. Good for short, simple work.",
      capabilities: {
        tools: true,
        context_window: 131_072,
        streaming: true,
        json_mode: true,
        vision: false,
      },
    },
    {
      id: "openai/gpt-oss-120b",
      label: "GPT OSS 120B",
      note: "Large open-weight model. Slower, more capable.",
      capabilities: {
        tools: true,
        context_window: 131_072,
        streaming: true,
        json_mode: true,
        vision: false,
      },
    },
    {
      id: "openai/gpt-oss-20b",
      label: "GPT OSS 20B",
      note: "Smaller sibling of the above. A balance of speed and quality.",
      capabilities: {
        tools: true,
        context_window: 131_072,
        streaming: true,
        json_mode: true,
        vision: false,
      },
    },
    {
      // Groq no longer lists this model in its published catalogue, so nothing
      // about it is confirmable and everything is left unknown.
      id: "moonshotai/kimi-k2-instruct",
      label: "Kimi K2",
      note: "Long context. Useful for reading large files.",
    },
    {
      // Same: absent from Groq's current model and tool-use documentation.
      id: "qwen/qwen3-32b",
      label: "Qwen 3 32B",
      note: "Solid at code and multilingual text.",
    },
  ],
});

export const cerebras: ProviderAdapter = openAiCompatibleAdapter({
  id: "cerebras",
  label: "Cerebras",
  baseUrl: "https://api.cerebras.ai/v1",
  keyHelpUrl: "https://cloud.cerebras.ai",
  keyHelpText:
    "Sign up for Cerebras Cloud and create an API key. The free tier is measured in tokens a day rather than requests.",
  keyPrefix: "csk-",
  defaultModel: "llama-3.3-70b",
  freeTier: {
    unit: "tokens",
    amount: 1_000_000,
    period: "day",
    note: "Roughly 1M tokens a day. Very fast inference, so a good first choice for interactive work.",
  },
  // Cerebras publishes a machine-readable catalogue at
  // api.cerebras.ai/public/v1/models, with a per-model `capabilities` block and
  // `limits.max_context_length`. Only gpt-oss-120b of the four below still
  // appears in it; the other three are left unknown.
  models: [
    {
      id: "llama-3.3-70b",
      label: "Llama 3.3 70B",
      note: "The same model as on Groq, served considerably faster.",
    },
    {
      id: "llama3.1-8b",
      label: "Llama 3.1 8B",
      note: "Small and quick. Light on the token budget.",
    },
    {
      id: "qwen-3-32b",
      label: "Qwen 3 32B",
      note: "Good at code. A reasonable middle option.",
    },
    {
      id: "gpt-oss-120b",
      label: "GPT OSS 120B",
      note: "The largest option here. Spends tokens fastest.",
      capabilities: {
        tools: true,
        context_window: 131_072,
        streaming: true,
        json_mode: true,
        vision: false,
      },
    },
  ],
});

export const mistral: ProviderAdapter = openAiCompatibleAdapter({
  id: "mistral",
  label: "Mistral",
  baseUrl: "https://api.mistral.ai/v1",
  keyHelpUrl: "https://console.mistral.ai/api-keys",
  keyHelpText:
    "Create a Mistral account and make an API key on the console. Choose the free experiment plan when asked.",
  defaultModel: "mistral-small-latest",
  freeTier: {
    unit: "tokens",
    amount: 1_000_000_000,
    period: "month",
    note: "Roughly 1B tokens a month on the free experiment plan. The largest monthly allowance of the four.",
  },
  // Every id here except the Nemo one is a `-latest` alias, and Mistral does not
  // publish which version an alias currently resolves to. Context windows are
  // therefore left unknown: they are stated per version on the model cards, and
  // attaching one version's figure to a moving alias would make this file wrong
  // the next time Mistral advances it. Tool use is taken from the model list on
  // docs.mistral.ai function calling, which names families rather than
  // versions, so it survives the alias moving. Streaming is documented for the
  // chat completions endpoint as a whole.
  models: [
    {
      id: "mistral-small-latest",
      label: "Mistral Small",
      note: "The sensible default here. Quick and capable enough for most work.",
      capabilities: { tools: true, streaming: true },
    },
    {
      id: "mistral-large-latest",
      label: "Mistral Large",
      note: "Their strongest general model. Slower.",
      capabilities: { tools: true, streaming: true },
    },
    {
      // Nemo is on Mistral's legacy list and absent from the function calling
      // model list, so tool use is unknown rather than assumed either way.
      id: "open-mistral-nemo",
      label: "Mistral Nemo",
      note: "Small and open weight. Cheap on the token budget.",
      capabilities: { streaming: true },
    },
    {
      id: "codestral-latest",
      label: "Codestral",
      note: "Tuned for code. A good choice for a coding agent.",
      capabilities: { tools: true, streaming: true },
    },
    {
      id: "magistral-small-latest",
      label: "Magistral Small",
      note: "Reasoning tuned. Thinks before answering.",
      capabilities: { tools: true, streaming: true },
    },
  ],
});

export const openrouter: ProviderAdapter = openAiCompatibleAdapter({
  id: "openrouter",
  label: "OpenRouter",
  baseUrl: "https://openrouter.ai/api/v1",
  keyHelpUrl: "https://openrouter.ai/keys",
  keyHelpText:
    "Create an OpenRouter key. The free tier is thin, so this works best as a fallback behind one of the others.",
  keyPrefix: "sk-or-",
  defaultModel: "meta-llama/llama-3.3-70b-instruct:free",
  freeTier: {
    unit: "requests",
    amount: 50,
    period: "day",
    note: "Around 50 requests a day for an account that has never paid. Useful as a last resort rather than a main provider.",
  },
  extraHeaders: {
    // OpenRouter attributes traffic with these. Naming Frontier is honest about
    // what is making the call.
    "HTTP-Referer": "https://github.com/frontier-for-all",
    "X-Title": "Frontier for All",
  },
  // A `:free` id on OpenRouter is a routing of a model, not the model itself,
  // and none of the four below is still listed at openrouter.ai/api/v1/models.
  // Context window, tool use and JSON mode are properties of the endpoint doing
  // the serving, so they are unknown here. Whether a model can read an image is
  // a property of its weights, which OpenRouter still publishes for the
  // underlying model, so vision is filled in from that. Streaming is documented
  // for every model OpenRouter routes.
  models: [
    {
      id: "meta-llama/llama-3.3-70b-instruct:free",
      label: "Llama 3.3 70B (free)",
      note: "The free routing of Llama 3.3. Subject to the daily request cap.",
      capabilities: { streaming: true, vision: false },
    },
    {
      id: "deepseek/deepseek-chat-v3-0324:free",
      label: "DeepSeek V3 (free)",
      note: "Strong at reasoning and code for a free route.",
      capabilities: { streaming: true, vision: false },
    },
    {
      id: "qwen/qwen3-235b-a22b:free",
      label: "Qwen 3 235B (free)",
      note: "Very large. Slower, and it uses a request either way.",
      capabilities: { streaming: true, vision: false },
    },
    {
      id: "google/gemma-3-27b-it:free",
      label: "Gemma 3 27B (free)",
      note: "Small and general. A quiet fallback.",
      capabilities: { streaming: true, vision: true },
    },
  ],
});

export const providers: Record<string, ProviderAdapter> = {
  [groq.id]: groq,
  [cerebras.id]: cerebras,
  [mistral.id]: mistral,
  [openrouter.id]: openrouter,
};

export const providerList: ProviderAdapter[] = Object.values(providers);

export function getProvider(id: string | null | undefined): ProviderAdapter | null {
  if (!id) return null;
  return providers[id] ?? null;
}

/**
 * The shape the model dropdowns want, for the providers a person has actually
 * connected. Anything they have not connected is not offered, on the dashboard
 * or on either consent screen.
 */
export function pickerProvidersFor(connected: string[]): {
  id: string;
  label: string;
  defaultModel: string;
  models: { id: string; label: string; note: string }[];
}[] {
  return connected
    .map((id) => getProvider(id))
    .filter((adapter): adapter is ProviderAdapter => adapter !== null)
    .map((adapter) => ({
      id: adapter.id,
      label: adapter.label,
      defaultModel: adapter.defaultModel,
      models: adapter.models.map((model) => ({
        id: model.id,
        label: model.label,
        note: model.note,
      })),
    }));
}

/**
 * Every catalogued model across a set of providers, flattened, each carrying
 * the provider it belongs to and whatever is known about what it can do.
 *
 * Order follows the provider ids given, which the callers pass in the user's own
 * stored priority order.
 */
export function catalogueEntries(providerIds: string[]): ModelEntry[] {
  return providerIds
    .map((id) => getProvider(id))
    .filter((adapter): adapter is ProviderAdapter => adapter !== null)
    .flatMap((adapter) => adapter.models.map((model) => toModelEntry(adapter, model)));
}

/** Providers the user has not connected yet still need a readable name. */
export function providerLabel(id: string | null | undefined): string {
  if (!id) return "none";
  return providers[id]?.label ?? id;
}
