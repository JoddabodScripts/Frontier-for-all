"use client";

import { useState } from "react";
import { ModelPicker, type PickerProvider } from "@/components/ModelPicker";

export type ConsentMode = "default" | "pinned" | "app_choice";

/**
 * The model decision, made on the consent screen rather than after it.
 *
 * The same three states the dashboard offers, put in front of the person at
 * the moment they are already deciding what this app may do. A coding agent
 * that wants to pick its own model per task is a normal thing to want, and
 * burying that behind a settings page meant approving first and discovering
 * the restriction later.
 *
 * Whatever is chosen here is written as this app's own setting, so it is
 * visible and reversible on the dashboard afterwards.
 */
export function ConsentModelChoice({
  appName,
  providers,
  idPrefix,
  globalProvider,
  globalModel,
  globalLabel,
  overrideProvider,
  overrideModel,
  overrideAllowsHint,
  hasOverride,
}: {
  appName: string;
  providers: PickerProvider[];
  idPrefix: string;
  globalProvider: string | null;
  globalModel: string | null;
  globalLabel: string | null;
  overrideProvider: string | null;
  overrideModel: string | null;
  overrideAllowsHint: boolean;
  hasOverride: boolean;
}) {
  const hasGlobal = Boolean(globalModel);

  const [mode, setMode] = useState<ConsentMode>(
    hasOverride ? (overrideAllowsHint ? "app_choice" : "pinned") : hasGlobal ? "default" : "pinned",
  );

  const option = (value: ConsentMode, title: string, detail: string) => (
    <label className="choice" htmlFor={`${idPrefix}-mode-${value}`}>
      <input
        type="radio"
        id={`${idPrefix}-mode-${value}`}
        name="model_mode"
        value={value}
        checked={mode === value}
        onChange={() => setMode(value)}
      />
      <span>
        <span className="choice-title">{title}</span>
        <span className="fine choice-detail">{detail}</span>
      </span>
    </label>
  );

  return (
    <fieldset className="choices">
      <legend className="label">Which model {appName} runs on</legend>

      {hasGlobal
        ? option(
            "default",
            "Your default",
            globalLabel
              ? `${globalModel} on ${globalLabel}, and it follows your default if you change it later.`
              : `${globalModel}, and it follows your default if you change it later.`,
          )
        : null}

      {option(
        "pinned",
        "A model you set for this app",
        `Fixed here. ${appName} cannot move off it, and a model named in its requests is ignored.`,
      )}

      {option(
        "app_choice",
        `Let ${appName} choose`,
        "It names a model on each request, which is what coding agents usually want. It still cannot change your provider or see your key.",
      )}

      {mode === "default" ? null : (
        <div className="stack-tight choice-body">
          <ModelPicker
            idPrefix={idPrefix}
            providers={providers}
            selectedProvider={overrideProvider ?? globalProvider}
            selectedModel={overrideModel ?? globalModel}
          />
          {mode === "app_choice" ? (
            <p className="fine" style={{ margin: "0.1rem 0 0" }}>
              Used whenever {appName} does not name a model of its own.
            </p>
          ) : null}
        </div>
      )}
    </fieldset>
  );
}
