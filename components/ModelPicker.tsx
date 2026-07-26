"use client";

import { useMemo, useState } from "react";

export type PickerProvider = {
  id: string;
  label: string;
  defaultModel: string;
  models: { id: string; label: string; note: string }[];
};

/**
 * Provider and model, as two dropdowns.
 *
 * Changing the provider swaps the model list, so it is never possible to save
 * a model that the chosen provider does not serve. A model that is already
 * saved but missing from the catalogue (an older choice, or one added by the
 * provider since) is kept as an option rather than quietly dropped.
 */
export function ModelPicker({
  providers,
  selectedProvider,
  selectedModel,
  idPrefix,
}: {
  providers: PickerProvider[];
  selectedProvider: string | null;
  selectedModel: string | null;
  idPrefix: string;
}) {
  const first = providers[0];
  const [provider, setProvider] = useState(
    selectedProvider && providers.some((item) => item.id === selectedProvider)
      ? selectedProvider
      : (first?.id ?? ""),
  );
  const [model, setModel] = useState(selectedModel ?? "");

  const active = providers.find((item) => item.id === provider) ?? first;

  const options = useMemo(() => {
    if (!active) return [];
    const known = active.models;
    const savedIsKnown = known.some((item) => item.id === model);

    if (!model || savedIsKnown) return known;

    // Keep a saved model that is not in the catalogue, clearly marked.
    return [{ id: model, label: `${model} (saved earlier)`, note: "" }, ...known];
  }, [active, model]);

  const chosen = options.find((item) => item.id === model) ?? options[0];

  if (!active) return null;

  return (
    <>
      <label className="field">
        <span className="label">Provider</span>
        <select
          id={`${idPrefix}-provider`}
          name="provider"
          value={provider}
          onChange={(event) => {
            const next = event.target.value;
            setProvider(next);
            const catalog = providers.find((item) => item.id === next);
            setModel(catalog?.defaultModel ?? "");
          }}
        >
          {providers.map((item) => (
            <option key={item.id} value={item.id}>
              {item.label}
            </option>
          ))}
        </select>
      </label>

      <label className="field">
        <span className="label">Model</span>
        <select
          id={`${idPrefix}-model`}
          name="model"
          value={chosen?.id ?? ""}
          onChange={(event) => setModel(event.target.value)}
        >
          {options.map((item) => (
            <option key={item.id} value={item.id}>
              {item.label}
            </option>
          ))}
        </select>
      </label>

      {chosen?.note ? (
        <p className="fine" style={{ margin: "0.1rem 0 0" }}>
          {chosen.note}
        </p>
      ) : null}
    </>
  );
}
