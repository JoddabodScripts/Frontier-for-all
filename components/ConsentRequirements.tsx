import Link from "next/link";
import { ModelPicker } from "@/components/ModelPicker";
import { HorizonGlyph } from "@/components/Wordmark";
import { describeRequirements, type ModelEntry, type Requirements } from "@/lib/capabilities";
import { pickerFromEligible, type RequirementState } from "@/lib/consent";
import type { ModelChoice } from "@/lib/models";
import { providerLabel } from "@/lib/providers";

/**
 * What a declared capability requirement looks like at the moment of consent.
 *
 * Shared by both consent screens, browser and device, because a CLI that
 * declares it needs tool calling is making exactly the same claim as a website
 * that does, and the person approving it deserves the same three answers. Which
 * of the three applies is decided by `requirementStateFor` in lib/consent.ts;
 * this file only renders the answer.
 */
export function ConsentRequirements({
  state,
  appName,
  requires,
  choice,
  eligible,
  connectedCount,
  connectedNames,
  idPrefix,
  hasOverride,
}: {
  state: Exclude<RequirementState, "none">;
  appName: string;
  requires: Requirements;
  choice: ModelChoice | null;
  eligible: ModelEntry[];
  connectedCount: number;
  connectedNames: string;
  idPrefix: string;
  hasOverride: boolean;
}) {
  if (state === "qualifies") {
    return (
      <div className="panel">
        <p className="label" style={{ marginBottom: "0.35rem" }}>
          Your model for this app
        </p>
        <p className="fine" style={{ margin: 0 }}>
          {appName} needs {describeRequirements(requires)}
          {choice ? (
            <>
              , and {choice.model} on {providerLabel(choice.provider)} — the model you
              already use{hasOverride ? " for this app" : " by default"} — provides it
            </>
          ) : null}
          . Nothing to change.
        </p>
      </div>
    );
  }

  if (state === "choose") {
    return (
      <div className="panel stack-tight">
        <p className="label" style={{ marginBottom: "0.35rem" }}>
          This app needs a different model
        </p>
        <p className="fine" style={{ margin: "0 0 0.9rem" }}>
          {appName} needs {describeRequirements(requires)}
          {choice
            ? `, which ${choice.model} on ${providerLabel(choice.provider)} does not provide`
            : ""}
          . These are the models you have connected that do. This becomes this
          app&apos;s own setting and changes nothing else.
        </p>

        {/*
          The same per-app override the dashboard writes, so this takes the
          existing code path and shows up as user_client_override on every call.
          No new kind of preference exists.
        */}
        <input type="hidden" name="model_mode" value="pinned" />

        <ModelPicker
          idPrefix={idPrefix}
          providers={pickerFromEligible(eligible)}
          selectedProvider={eligible[0]?.provider ?? null}
          selectedModel={eligible[0]?.model ?? null}
        />
      </div>
    );
  }

  return (
    <div className="panel">
      <div className="spread" style={{ alignItems: "flex-start" }}>
        <div>
          <p className="label" style={{ marginBottom: "0.35rem" }}>
            Nothing you have connected can run this app
          </p>
          <p className="fine" style={{ margin: 0 }}>
            {appName} needs {describeRequirements(requires)}.{" "}
            {connectedCount === 0
              ? "You have not connected a provider key yet, so there is no model to run it on."
              : `None of the models on ${connectedNames} provide that.`}{" "}
            Connect a provider that does and this app works on its first call.
            Approving it now would only produce failed ones.
          </p>
        </div>
        <HorizonGlyph
          className="glyph"
          // A quiet reminder of whose horizon this is.
        />
      </div>
      <p className="fine" style={{ margin: "1rem 0 0" }}>
        <Link href="/dashboard">Connect a provider key</Link>, then come back to
        this page.
      </p>
    </div>
  );
}
