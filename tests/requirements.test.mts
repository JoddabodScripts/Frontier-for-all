import assert from "node:assert/strict";
import { test } from "node:test";
import {
  appSettingsUrl,
  capabilityMismatchError,
  describeRequirements,
  eligibleFrom,
  maxContextWindow,
  missingCapabilities,
  parseRequirements,
  REQUIREMENT_KEYS,
  storedRequirements,
  type Requirements,
} from "@/lib/capabilities";
import { pickerFromEligible, requirementStateFor } from "@/lib/consent";
import {
  chooseModel,
  type ConnectedProvider,
  type ModelChoice,
  type PreferenceRow,
} from "@/lib/models";
import { catalogueEntries, providerList } from "@/lib/providers";
import { sanitizeChatBody } from "@/lib/proxy/body";

/* ------------------------------------------------------------------ *
 * A requirement can never name a model or a provider
 * ------------------------------------------------------------------ */

test("no requirement key names a model id or a provider", () => {
  const providerIds = providerList.map((adapter) => adapter.id);
  const modelIds = providerList.flatMap((adapter) => adapter.models.map((m) => m.id));

  for (const key of REQUIREMENT_KEYS) {
    assert.ok(!providerIds.includes(key), `${key} is not a provider id`);
    assert.ok(!modelIds.includes(key), `${key} is not a model id`);

    // Nor anything that reads like a way to name one.
    for (const banned of ["model", "provider", "key", "id", "url", "endpoint"]) {
      assert.notEqual(key, banned);
      assert.ok(
        !key.includes(banned),
        `${key} must not contain "${banned}": requirements describe capabilities, not targets`,
      );
    }
  }
});

test("a requirement naming a model or a provider is rejected, not ignored", () => {
  for (const key of ["model", "provider", "model_id", "min_context"]) {
    const parsed = parseRequirements({ [key]: true });
    assert.equal(parsed.ok, false, `${key} must be refused`);
    if (!parsed.ok) assert.match(parsed.message, /not a capability/);
  }
});

/* ------------------------------------------------------------------ *
 * Validation
 * ------------------------------------------------------------------ */

test("an empty or absent declaration is null rather than an empty object", () => {
  for (const input of [null, undefined, "", {}, { tools: false }]) {
    const parsed = parseRequirements(input);
    assert.equal(parsed.ok, true);
    if (parsed.ok) assert.equal(parsed.requires, null);
  }
});

test("context_window is capped at the largest window in the catalogues", () => {
  const ceiling = maxContextWindow();
  assert.ok(ceiling > 0, "some catalogued model publishes a context window");

  // The ceiling is read off the catalogue, not written down anywhere.
  const largest = Math.max(
    ...providerList.flatMap((adapter) =>
      adapter.models.map((model) => model.capabilities?.context_window ?? 0),
    ),
  );
  assert.equal(ceiling, largest);

  const atCeiling = parseRequirements({ context_window: ceiling });
  assert.equal(atCeiling.ok, true);

  const overCeiling = parseRequirements({ context_window: ceiling + 1 });
  assert.equal(overCeiling.ok, false);
  if (!overCeiling.ok) assert.match(overCeiling.message, /could never be met/);
});

test("context_window must be a whole positive number of tokens", () => {
  for (const value of ["32768", 32.5, 0, -1, true]) {
    assert.equal(parseRequirements({ context_window: value }).ok, false);
  }
});

test("a malformed stored value reads as no requirements rather than throwing", () => {
  assert.equal(storedRequirements("nonsense"), null);
  assert.equal(storedRequirements({ made_up_key: true }), null);
  assert.equal(storedRequirements([1, 2, 3]), null);
  assert.deepEqual(storedRequirements({ tools: true }), { tools: true });
});

/* ------------------------------------------------------------------ *
 * Unknown capabilities are eligible
 * ------------------------------------------------------------------ */

test("a model with no capability data at all satisfies every requirement", () => {
  const requires: Requirements = { tools: true, context_window: 32_768, vision: true };

  assert.deepEqual(missingCapabilities(requires, null), []);
  assert.deepEqual(missingCapabilities(requires, {}), []);
});

test("a partially documented model fails only on what it publishes", () => {
  const requires: Requirements = { tools: true, context_window: 32_768 };

  // Publishes no context window: unknown, so not a failure.
  assert.deepEqual(missingCapabilities(requires, { tools: true }), []);

  // Publishes a window that is too small: a real, stated shortfall.
  assert.deepEqual(missingCapabilities(requires, { tools: true, context_window: 8_192 }), [
    "context_window",
  ]);

  // Publishes no tool support at all: unknown again.
  assert.deepEqual(missingCapabilities(requires, { context_window: 131_072 }), []);

  // Publishes that it cannot do tools: a failure.
  assert.deepEqual(missingCapabilities(requires, { tools: false }), ["tools"]);
});

test("eligibility keeps uncatalogued and undocumented models in the list", () => {
  const entries = catalogueEntries(["groq", "cerebras", "mistral", "openrouter"]);
  const eligible = eligibleFrom(entries, { tools: true });

  // Kimi has no capability data, so it stays eligible.
  assert.ok(
    eligible.some((entry) => entry.model === "moonshotai/kimi-k2-instruct"),
    "a model with unknown capabilities is eligible",
  );

  // Nothing in the catalogues publishes tools: false, so nothing is excluded on
  // this requirement. If that ever changes, this asserts the reason rather than
  // the count.
  for (const entry of entries) {
    if (entry.capabilities?.tools === false) {
      assert.ok(!eligible.includes(entry), `${entry.model} publishes no tool support`);
    } else {
      assert.ok(eligible.includes(entry), `${entry.model} is not excluded on unknown`);
    }
  }
});

test("a context requirement excludes only models that publish a smaller window", () => {
  const entries = catalogueEntries(["groq"]);
  const eligible = eligibleFrom(entries, { context_window: 131_072 });

  assert.ok(eligible.some((entry) => entry.model === "llama-3.3-70b-versatile"));
  assert.equal(eligible.length, entries.length, "131k is met or unknown across Groq");

  const impossible = eligibleFrom(entries, { context_window: 131_071 });
  assert.equal(impossible.length, entries.length);
});

test("eligibleFrom returns everything when nothing is required", () => {
  const entries = catalogueEntries(["groq"]);
  assert.equal(eligibleFrom(entries, null).length, entries.length);
});

/* ------------------------------------------------------------------ *
 * The three consent states
 * ------------------------------------------------------------------ */

function choiceOf(eligible: boolean, missing: string[] = []): ModelChoice {
  return {
    provider: "groq",
    model: "llama-3.3-70b-versatile",
    source: "user_default",
    eligible,
    missing,
  };
}

test("a client that declared nothing gets the ordinary consent screen", () => {
  assert.equal(
    requirementStateFor({ requires: null, choice: choiceOf(true), eligible: [] }),
    "none",
  );
});

test("the qualifying case wins even when other models would also qualify", () => {
  // The common case, and the one that must not prompt.
  assert.equal(
    requirementStateFor({
      requires: { tools: true },
      choice: choiceOf(true),
      eligible: catalogueEntries(["groq"]),
    }),
    "qualifies",
  );
});

test("a picker is offered only when the default fails and something else qualifies", () => {
  assert.equal(
    requirementStateFor({
      requires: { vision: true },
      choice: choiceOf(false, ["vision"]),
      eligible: catalogueEntries(["groq"]).slice(0, 2),
    }),
    "choose",
  );
});

test("nothing eligible blocks approval, including when no provider is connected", () => {
  assert.equal(
    requirementStateFor({
      requires: { vision: true },
      choice: choiceOf(false, ["vision"]),
      eligible: [],
    }),
    "blocked",
  );

  // No connected provider means resolveModelChoice returns null. Still blocked,
  // and the copy points at connecting one.
  assert.equal(
    requirementStateFor({ requires: { tools: true }, choice: null, eligible: [] }),
    "blocked",
  );
});

test("the picker offers only eligible models, grouped by provider", () => {
  const eligible = eligibleFrom(catalogueEntries(["groq", "mistral"]), {
    context_window: 131_072,
  });
  const picker = pickerFromEligible(eligible);

  const offered = picker.flatMap((provider) => provider.models.map((m) => m.id));
  assert.deepEqual(
    offered.sort(),
    eligible.map((entry) => entry.model).sort(),
    "nothing is offered that was not eligible",
  );

  for (const provider of picker) {
    // A provider's real default may be one of the models that did not qualify,
    // so the stand-in default has to be one that did.
    assert.ok(
      provider.models.some((model) => model.id === provider.defaultModel),
      `${provider.id} defaults to a model it actually offers`,
    );
  }
});

/* ------------------------------------------------------------------ *
 * The 409
 * ------------------------------------------------------------------ */

test("a mismatch is a 409 in the OpenAI error shape, addressed to the user", async () => {
  const requires: Requirements = { tools: true, context_window: 32_768 };

  const response = capabilityMismatchError({
    appName: "Notebook",
    requires,
    missing: ["tools", "context_window"],
    provider: "groq",
    model: "llama-3.1-8b-instant",
    resolveUrl: appSettingsUrl("https://frontier.example", "abc-123"),
  });

  assert.equal(response.status, 409);

  const payload = (await response.json()) as {
    error: { message: string; type: string; code: string | null; param: string | null };
  };

  assert.equal(payload.error.type, "model_capability_mismatch");
  assert.equal(payload.error.param, "tools", "param is the first missing capability");
  assert.equal(payload.error.code, null);

  const { message } = payload.error;

  // Written for the person who can fix it, which means it names their model and
  // where to change it, and says the attempt cost them nothing.
  assert.match(message, /Notebook/);
  assert.match(message, /llama-3\.1-8b-instant/);
  assert.match(message, /Groq/);
  assert.match(message, /tool calling/);
  assert.match(message, /at least 32k of context/);
  assert.match(message, /https:\/\/frontier\.example\/dashboard#app-abc-123/);
  assert.match(message, /none of your free quota was used/);

  // No raw JSON anywhere in it.
  assert.ok(!message.includes("{"), "requirements are rendered in words, not JSON");
  assert.ok(!message.includes("context_window"), "no key names leak into the copy");
});

test("requirements read as plain language, never as JSON", () => {
  assert.equal(describeRequirements({ tools: true }), "tool calling");
  assert.equal(
    describeRequirements({ tools: true, context_window: 32_768 }),
    "tool calling and at least 32k of context",
  );
  assert.equal(
    describeRequirements({ tools: true, context_window: 131_072, json_mode: true }),
    "tool calling, at least 128k of context and JSON mode",
  );
});

/* ------------------------------------------------------------------ *
 * A partner still cannot choose the model
 * ------------------------------------------------------------------ */

const groqOnly: ConnectedProvider[] = [{ provider: "groq", priority: 1 }];

function preference(overrides: Partial<PreferenceRow> = {}): PreferenceRow {
  return {
    id: "pref-1",
    user_id: "user-1",
    client_id: null,
    provider: "groq",
    model: "llama-3.3-70b-versatile",
    allow_model_hint: false,
    updated_at: new Date().toISOString(),
    ...overrides,
  };
}

test("model in the request body is dropped from what is forwarded upstream", () => {
  const sanitized = sanitizeChatBody({
    model: "openai/gpt-oss-120b",
    messages: [{ role: "user", content: "hello" }],
    tools: [{ type: "function", function: { name: "noop" } }],
    temperature: 0.4,
  });

  assert.equal(sanitized.ok, true);
  if (!sanitized.ok) return;

  assert.ok(!("model" in sanitized.body), "model is not on the forwarded-field list");
  assert.ok("tools" in sanitized.body, "an allow-listed field still gets through");
  assert.equal(sanitized.requestedModel, "openai/gpt-oss-120b");
});

test("a requested model is ignored unless the user turned hints on for that app", () => {
  const choice = chooseModel({
    clientId: "client-1",
    global: preference(),
    perClient: [],
    connected: groqOnly,
    requestedModel: "openai/gpt-oss-120b",
  });

  assert.equal(choice?.model, "llama-3.3-70b-versatile");
  assert.equal(choice?.source, "user_default");
});

test("a requested model is honoured only through the existing hint branch", () => {
  const choice = chooseModel({
    clientId: "client-1",
    global: preference(),
    perClient: [preference({ id: "pref-2", client_id: "client-1", allow_model_hint: true })],
    connected: groqOnly,
    requestedModel: "openai/gpt-oss-120b",
  });

  assert.equal(choice?.model, "openai/gpt-oss-120b");
  assert.equal(choice?.source, "client_hint");
});

test("declared requirements cannot move the provider or the model", () => {
  // The strongest form of the rule: whatever a client declares, and whatever it
  // sends, the provider and model that come back are the user's.
  const cases: (Requirements | null)[] = [
    null,
    { tools: true },
    { context_window: 131_072 },
    { tools: true, vision: true, json_mode: true, streaming: true },
  ];

  for (const requires of cases) {
    const choice = chooseModel({
      clientId: "client-1",
      global: preference(),
      perClient: [],
      connected: groqOnly,
      requestedModel: "openai/gpt-oss-120b",
      requires,
    });

    assert.equal(choice?.provider, "groq", "the provider is never a partner's to move");
    assert.equal(choice?.model, "llama-3.3-70b-versatile");
    assert.equal(choice?.source, "user_default");
  }
});

test("a hinted model is still checked against the declared requirements", () => {
  // A hint chooses among models; it does not exempt the call from what the app
  // said it needs. gpt-oss-120b publishes no vision support.
  const choice = chooseModel({
    clientId: "client-1",
    global: preference(),
    perClient: [preference({ id: "pref-2", client_id: "client-1", allow_model_hint: true })],
    connected: groqOnly,
    requestedModel: "openai/gpt-oss-120b",
    requires: { vision: true },
  });

  assert.equal(choice?.source, "client_hint");
  assert.equal(choice?.eligible, false);
  assert.deepEqual(choice?.missing, ["vision"]);
});

test("eligibility is reported on the resolved choice, requirements never pick it", () => {
  const eligible = chooseModel({
    clientId: "client-1",
    global: preference(),
    perClient: [],
    connected: groqOnly,
    requires: { tools: true },
  });

  assert.equal(eligible?.eligible, true);
  assert.deepEqual(eligible?.missing, []);

  const notEligible = chooseModel({
    clientId: "client-1",
    global: preference(),
    perClient: [],
    connected: groqOnly,
    requires: { vision: true },
  });

  // The choice is unchanged. Only the verdict differs, and the proxy turns that
  // into a 409 rather than quietly substituting a model that qualifies.
  assert.equal(notEligible?.model, "llama-3.3-70b-versatile");
  assert.equal(notEligible?.eligible, false);
  assert.deepEqual(notEligible?.missing, ["vision"]);
});

test("with no requirements a choice is always eligible", () => {
  const choice = chooseModel({
    clientId: "client-1",
    global: preference(),
    perClient: [],
    connected: groqOnly,
  });

  assert.equal(choice?.eligible, true);
  assert.deepEqual(choice?.missing, []);
});
