import type { ModelEntry, Requirements } from "@/lib/capabilities";
import type { ModelChoice } from "@/lib/models";
import type { PickerProvider } from "@/components/ModelPicker";

/**
 * Which of the three answers a consent screen owes the person in front of it.
 *
 * The decision lives here rather than in the component so it can be asserted
 * directly, and so both consent screens - browser and device - are provably
 * deciding the same way rather than similarly. Every import above is type-only,
 * so this module pulls in no server code and no React.
 *
 *  - "none": the app declared nothing. The ordinary screen, unchanged.
 *  - "qualifies": the model the person already uses meets what the app asked
 *    for. One line, no input. This is the common case and it must not prompt.
 *  - "choose": it does not, but something else they have connected does.
 *  - "blocked": nothing they have connected qualifies, including the case where
 *    they have connected nothing at all.
 */
export type RequirementState = "none" | "qualifies" | "choose" | "blocked";

export function requirementStateFor(input: {
  requires: Requirements | null;
  choice: ModelChoice | null;
  eligible: ModelEntry[];
}): RequirementState {
  if (!input.requires) return "none";
  if (input.choice?.eligible) return "qualifies";
  return input.eligible.length > 0 ? "choose" : "blocked";
}

/**
 * The eligible models, in the shape the picker wants.
 *
 * Deliberately not `pickerProvidersFor`, which offers a provider's whole
 * catalogue. Once an app has declared requirements, an option that does not
 * qualify has no business being selectable: choosing it would produce a 409 on
 * the app's first call, which is worse than a shorter list. A provider's own
 * default model is replaced by the first of theirs that qualifies, for the same
 * reason.
 */
export function pickerFromEligible(entries: ModelEntry[]): PickerProvider[] {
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
