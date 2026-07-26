import { ModelPicker, type PickerProvider } from "@/components/ModelPicker";
import { saveGlobalPreference } from "@/app/dashboard/actions";
import type { PreferenceRow } from "@/app/dashboard/types";

/**
 * The global default. Per-app overrides live next to each app further down the
 * page, because that is where a person is already thinking about that app.
 */
export function ModelChoice({
  providers,
  globalPreference,
}: {
  providers: PickerProvider[];
  globalPreference: PreferenceRow | null;
}) {
  return (
    <section style={{ padding: "4rem 0 0" }}>
      <div className="spread" style={{ marginBottom: "1.5rem" }}>
        <h2>Your model</h2>
        <p className="fine" style={{ margin: 0, maxWidth: "24rem" }}>
          This is yours to set. A partner site can suggest a model in its request,
          and Frontier ignores the suggestion unless you turn hints on for that
          app one at a time.
        </p>
      </div>

      {providers.length === 0 ? (
        <p className="empty">Connect a provider key and this section fills in.</p>
      ) : (
        <form action={saveGlobalPreference} className="panel" style={{ maxWidth: "38rem" }}>
          <div className="stack-tight">
            <ModelPicker
              idPrefix="global"
              providers={providers}
              selectedProvider={globalPreference?.provider ?? null}
              selectedModel={globalPreference?.model ?? null}
            />

            <div style={{ paddingTop: "0.8rem" }}>
              <button className="btn" type="submit">
                Save default
              </button>
            </div>
          </div>
        </form>
      )}
    </section>
  );
}
