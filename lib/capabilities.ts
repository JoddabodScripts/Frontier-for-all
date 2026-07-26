import { proxyError } from "@/lib/oauth/errors";
import { providerLabel, providerList } from "@/lib/providers";
import type { Capabilities, ModelEntry } from "@/lib/providers/types";

export type { ModelEntry };

/**
 * Capability requirements, and what they are careful not to be.
 *
 * A partner declares what its application needs from a model. It does not
 * declare which model, and there is no requirement it can write that names one.
 * That property is not a convention to be remembered; it is the reason this file
 * has a closed allow list instead of accepting a free-form object.
 *
 * Every requirement key is also a key of `Capabilities`, checked at compile time
 * below. A capability is a published fact about a model, so a requirement can
 * only ever be a statement about what a model must be able to do. There is no
 * spelling of "run on Groq" or "use llama-3.3-70b" in this vocabulary, which is
 * what keeps requirements from quietly becoming the model picker that
 * `resolveModelChoice` exists to deny.
 *
 * Requirements are also not preferences. A requirement that cannot be met stops
 * a call with a 409 the user can act on. Preferring a model is what the user's
 * own dashboard is for, and suggesting one per request is what the separate,
 * off-by-default `allow_model_hint` flag is for. The three are deliberately
 * different mechanisms and conflating any two of them is how a partner ends up
 * choosing.
 */

export const REQUIREMENT_KEYS = [
  "tools",
  "context_window",
  "streaming",
  "json_mode",
  "vision",
] as const;

export type RequirementKey = (typeof REQUIREMENT_KEYS)[number];

export type Requirements = {
  tools?: boolean;
  context_window?: number;
  streaming?: boolean;
  json_mode?: boolean;
  vision?: boolean;
};

/**
 * The compile-time half of the rule above. If someone adds a requirement key
 * that is not a model capability, this line stops the build rather than letting
 * a provider or model name in through the side door.
 */
const REQUIREMENTS_ARE_CAPABILITIES: readonly (keyof Capabilities)[] = REQUIREMENT_KEYS;
void REQUIREMENTS_ARE_CAPABILITIES;

/**
 * The largest context window Frontier can actually serve, read off the
 * catalogues rather than written down.
 *
 * A requirement above this could never be satisfied by any model any user could
 * connect, so accepting it at registration would only produce partners whose
 * apps refuse to run for everybody. Computed on each validation so that adding a
 * model with a bigger window raises the ceiling on its own.
 *
 * Zero means no catalogue publishes a context window at all, in which case
 * Frontier cannot honour a context requirement and does not pretend to.
 */
export function maxContextWindow(): number {
  let largest = 0;

  for (const adapter of providerList) {
    for (const model of adapter.models) {
      const window = model.capabilities?.context_window;
      if (typeof window === "number" && window > largest) largest = window;
    }
  }

  return largest;
}

export function isRequirementKey(value: string): value is RequirementKey {
  return (REQUIREMENT_KEYS as readonly string[]).includes(value);
}

export type ParsedRequirements =
  | { ok: true; requires: Requirements | null }
  | { ok: false; message: string };

/**
 * Validate a declared requirements object.
 *
 * An unrecognised key is an error rather than something quietly dropped: a
 * partner that wrote `min_context` or `model` deserves to be told, not to
 * discover months later that the requirement never applied. `false` is dropped
 * instead, because "must not support tool calling" is not a thing anyone needs
 * and a negative requirement would be a way to exclude models by capability
 * rather than by need.
 *
 * An empty result is `null`, not `{}`. A client either declares requirements or
 * does not.
 */
export function parseRequirements(input: unknown): ParsedRequirements {
  if (input === null || input === undefined || input === "") {
    return { ok: true, requires: null };
  }

  if (typeof input !== "object" || Array.isArray(input)) {
    return { ok: false, message: "Requirements must be a JSON object." };
  }

  const source = input as Record<string, unknown>;
  const requires: Requirements = {};

  for (const [rawKey, value] of Object.entries(source)) {
    if (value === undefined || value === null) continue;

    if (!isRequirementKey(rawKey)) {
      return {
        ok: false,
        message: `${rawKey} is not a capability Frontier knows about. Requirements may name only: ${REQUIREMENT_KEYS.join(", ")}.`,
      };
    }

    const key = rawKey;

    if (key === "context_window") {
      const ceiling = maxContextWindow();

      if (typeof value !== "number" || !Number.isInteger(value) || value <= 0) {
        return {
          ok: false,
          message: "context_window must be a whole number of tokens.",
        };
      }

      if (value > ceiling) {
        return {
          ok: false,
          message:
            ceiling === 0
              ? "Frontier does not publish a context window for any model it can reach, so it cannot promise one."
              : `The largest context window any connectable model publishes is ${ceiling} tokens, so a requirement above that could never be met.`,
        };
      }

      requires.context_window = value;
      continue;
    }

    if (typeof value !== "boolean") {
      return { ok: false, message: `${key} must be true or false.` };
    }

    // Only a positive requirement means anything. `false` is the same as not
    // asking.
    if (value) requires[key] = true;
  }

  return { ok: true, requires: Object.keys(requires).length > 0 ? requires : null };
}

/**
 * Requirements as stored in the database, which is arbitrary jsonb.
 *
 * A row that fails validation reads as no requirements rather than throwing.
 * Requirements exist to narrow which models run, so the failure that matters is
 * a partner's app not working; taking a whole account's proxy down over a
 * malformed column would be the worse outcome by a distance.
 */
export function storedRequirements(value: unknown): Requirements | null {
  const parsed = parseRequirements(value);
  return parsed.ok ? parsed.requires : null;
}

/**
 * Which requirements a model's published capabilities fail to meet.
 *
 * Unknown is not a failure. A model whose capabilities Frontier could not
 * confirm satisfies everything, for the reasons set out on the `Capabilities`
 * type: the catalogues lag, and hiding a model the user connected and can
 * legitimately run would be a worse error than letting the provider answer for
 * itself.
 *
 * Returned in the order of REQUIREMENT_KEYS so that the first element is stable,
 * which matters because the proxy puts it in the `param` field of a 409.
 */
export function missingCapabilities(
  requires: Requirements | null,
  capabilities: Capabilities | null,
): RequirementKey[] {
  if (!requires) return [];

  const missing: RequirementKey[] = [];

  for (const key of REQUIREMENT_KEYS) {
    if (key === "context_window") {
      const needed = requires.context_window;
      const published = capabilities?.context_window;
      if (typeof needed === "number" && typeof published === "number" && published < needed) {
        missing.push(key);
      }
      continue;
    }

    // Only a published `false` is a failure. `undefined` is unknown.
    if (requires[key] === true && capabilities?.[key] === false) missing.push(key);
  }

  return missing;
}

export function satisfiesRequirements(
  requires: Requirements | null,
  capabilities: Capabilities | null,
): boolean {
  return missingCapabilities(requires, capabilities).length === 0;
}

/** The eligible subset of a set of catalogue entries. */
export function eligibleFrom(
  entries: ModelEntry[],
  requires: Requirements | null,
): ModelEntry[] {
  if (!requires) return entries;
  return entries.filter((entry) => satisfiesRequirements(requires, entry.capabilities));
}

/**
 * A requirement in words a person can act on.
 *
 * Users read these on the consent screen and in the body of a 409, so no key
 * ever reaches either place as raw JSON.
 */
export function describeCapability(key: RequirementKey, requires?: Requirements): string {
  switch (key) {
    case "tools":
      return "tool calling";
    case "streaming":
      return "streamed replies";
    case "json_mode":
      return "JSON mode";
    case "vision":
      return "image input";
    case "context_window": {
      const needed = requires?.context_window;
      return needed ? `at least ${formatTokens(needed)} of context` : "a larger context window";
    }
  }
}

/** 131072 reads as 128k, because that is what everyone calls it. */
export function formatTokens(tokens: number): string {
  if (tokens % 1024 === 0) return `${tokens / 1024}k`;
  if (tokens >= 1000) return `${Math.round(tokens / 1000)}k`;
  return String(tokens);
}

/**
 * The whole declaration in one phrase: "tool calling and at least 32k of
 * context". Callers supply their own lead-in.
 */
export function describeRequirements(requires: Requirements): string {
  const parts = REQUIREMENT_KEYS.filter((key) =>
    key === "context_window" ? typeof requires.context_window === "number" : requires[key] === true,
  ).map((key) => describeCapability(key, requires));

  if (parts.length === 0) return "nothing in particular";
  if (parts.length === 1) return parts[0];

  return `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
}

/**
 * Where a user changes the model for one app. The anchor is the `<li>` id that
 * app's row carries on the dashboard, so the link lands on the right one.
 */
export function appSettingsUrl(siteUrl: string, clientId: string): string {
  return `${siteUrl}/dashboard#app-${clientId}`;
}

/**
 * The 409 a call gets when the user's model does not meet what the app declared.
 *
 * Written to the person who signed in, not to the developer. Partners print 4xx
 * bodies verbatim, and the developer cannot fix this one from their side: the
 * model is the user's setting, on the user's dashboard, and only the user can
 * change it. So the body says which capability is missing, which model is
 * currently set, and gives the address that fixes it. It also says no quota was
 * spent, because the natural fear on being refused is that the attempt cost
 * something.
 */
export function capabilityMismatchError(input: {
  appName: string;
  requires: Requirements;
  missing: RequirementKey[];
  provider: string;
  model: string;
  resolveUrl: string;
  headers?: Record<string, string>;
}): Response {
  const { missing, requires } = input;
  const needed = missing.map((key) => describeCapability(key, requires));

  const shortfall =
    needed.length === 1
      ? needed[0]
      : `${needed.slice(0, -1).join(", ")} and ${needed[needed.length - 1]}`;

  const message =
    `${input.appName} needs ${shortfall}, and ${input.model} on ` +
    `${providerLabel(input.provider)} - the model set for ${input.appName} on your ` +
    `Frontier dashboard - does not provide it. Choose a model that does at ` +
    `${input.resolveUrl} and this app will work straight away. Nothing was sent to ` +
    `your provider and none of your free quota was used.`;

  return proxyError(
    message,
    "model_capability_mismatch",
    409,
    input.headers ?? {},
    undefined,
    missing[0],
  );
}
