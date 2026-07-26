import assert from "node:assert/strict";
import { test } from "node:test";
import { capabilitiesFor } from "@/lib/models";
import { providerList } from "@/lib/providers";

test("capabilitiesFor returns the published capabilities of a known model", () => {
  const caps = capabilitiesFor("groq", "llama-3.3-70b-versatile");

  assert.deepEqual(caps, {
    tools: true,
    context_window: 131_072,
    streaming: true,
    json_mode: true,
    vision: false,
  });
});

test("capabilitiesFor returns null for a model that is not in any catalogue", () => {
  // A user can hold a preference for a model a provider has since retired, and
  // that model still runs. This has to answer rather than throw.
  assert.equal(capabilitiesFor("groq", "llama-2-70b-chat-that-groq-retired"), null);
  assert.equal(capabilitiesFor("cerebras", ""), null);
});

test("capabilitiesFor returns null for a provider that is not in the registry", () => {
  assert.equal(capabilitiesFor("not-a-provider", "llama-3.3-70b-versatile"), null);
});

test("capabilitiesFor returns only the confirmed fields for a partially documented model", () => {
  // Mistral publishes tool use per model family but not a context window per
  // alias, so this entry is deliberately incomplete.
  const caps = capabilitiesFor("mistral", "mistral-small-latest");

  assert.equal(caps?.tools, true);
  assert.equal(caps?.context_window, undefined);
  assert.equal(caps?.vision, undefined);

  // Absent, not false. The distinction is the whole point of the type.
  assert.ok(!("context_window" in (caps ?? {})), "an unconfirmed field is left out");
  assert.ok(!("vision" in (caps ?? {})), "an unconfirmed field is left out");
  assert.deepEqual(caps, { tools: true, streaming: true });
});

test("a catalogued model with no capability data at all reads as unknown", () => {
  // Groq no longer documents this model, so Frontier claims nothing about it.
  assert.equal(capabilitiesFor("groq", "moonshotai/kimi-k2-instruct"), null);
});

test("no capability block claims a value that is not a boolean or a token count", () => {
  for (const adapter of providerList) {
    for (const model of adapter.models) {
      const caps = model.capabilities;
      if (!caps) continue;

      for (const [key, value] of Object.entries(caps)) {
        if (key === "context_window") {
          assert.equal(typeof value, "number", `${adapter.id}/${model.id}.${key}`);
          assert.ok((value as number) > 0, `${adapter.id}/${model.id}.${key} is positive`);
        } else {
          assert.equal(typeof value, "boolean", `${adapter.id}/${model.id}.${key}`);
        }
      }
    }
  }
});
