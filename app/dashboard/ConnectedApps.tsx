import { providerLabel } from "@/lib/providers";
import { ModelPicker, type PickerProvider } from "@/components/ModelPicker";
import {
  clearClientPreference,
  revokeApp,
  saveClientPreference,
} from "@/app/dashboard/actions";
import { whenPlainly, type AppSummary, type PreferenceRow } from "@/app/dashboard/types";

export function ConnectedApps({
  apps,
  preferences,
  providers,
  globalPreference,
}: {
  apps: AppSummary[];
  preferences: PreferenceRow[];
  providers: PickerProvider[];
  globalPreference: PreferenceRow | null;
}) {
  return (
    <section style={{ padding: "4rem 0 0" }}>
      <div className="spread" style={{ marginBottom: "1.5rem" }}>
        <h2>Apps and tools</h2>
        <p className="fine" style={{ margin: 0, maxWidth: "24rem" }}>
          Each of these can be withdrawn on its own. Revoking one has no effect on
          any of the others.
        </p>
      </div>

      {apps.length === 0 ? (
        <p className="empty">
          Nothing has asked for access yet. When a site or CLI does, it appears
          here.
        </p>
      ) : (
        <ul className="rows bare">
          {apps.map((app) => {
            const override =
              preferences.find((row) => row.client_id === app.clientId) ?? null;

            return (
              // The anchor a 409 from the proxy links to, so a user sent here by
              // an app they cannot run lands on that app's own row.
              <li key={app.clientId} id={`app-${app.clientId}`}>
                <div className="spread">
                  <div>
                    <p style={{ margin: 0 }}>
                      {app.name}{" "}
                      <span className="fine">
                        {app.kind === "cli" ? "command line tool" : "website"}
                      </span>
                    </p>
                    <p className="fine" style={{ margin: "0.15rem 0 0" }}>
                      approved {whenPlainly(app.firstAuthorized)}, last call{" "}
                      {whenPlainly(app.lastUsed)}
                      {override
                        ? `, runs ${override.model} on ${providerLabel(override.provider)}`
                        : globalPreference
                          ? `, runs your default (${globalPreference.model})`
                          : ""}
                    </p>
                  </div>

                  <div className="row" style={{ gap: "1.25rem" }}>
                    <span className={app.active ? "mark mark-ok" : "mark mark-off"}>
                      {app.active ? "active" : "revoked"}
                    </span>
                    {app.active ? (
                      <form action={revokeApp}>
                        <input type="hidden" name="client_id" value={app.clientId} />
                        <button className="btn-plain" type="submit">
                          Revoke this app
                        </button>
                      </form>
                    ) : null}
                  </div>
                </div>

                {providers.length > 0 ? (
                  <details style={{ marginTop: "0.9rem" }}>
                    <summary
                      className="label"
                      style={{ cursor: "pointer", listStyle: "none" }}
                    >
                      {override ? "Change this app's model" : "Give this app its own model"}
                    </summary>

                    <form
                      action={saveClientPreference}
                      className="panel stack-tight"
                      style={{ marginTop: "1rem", maxWidth: "38rem" }}
                    >
                      <input type="hidden" name="client_id" value={app.clientId} />

                      <ModelPicker
                        idPrefix={`app-${app.clientId}`}
                        providers={providers}
                        selectedProvider={override?.provider ?? globalPreference?.provider ?? null}
                        selectedModel={override?.model ?? globalPreference?.model ?? null}
                      />

                      <label
                        className="row"
                        style={{ gap: "0.6rem", alignItems: "flex-start", paddingTop: "0.4rem" }}
                      >
                        <input
                          type="checkbox"
                          name="allow_model_hint"
                          defaultChecked={override?.allow_model_hint ?? false}
                          style={{ width: "auto", marginTop: "0.35rem" }}
                        />
                        <span className="fine" style={{ flex: 1, minWidth: "16rem" }}>
                          Let {app.name} suggest a model. Off by default. With this on,
                          a model named in its request replaces the one above. It still
                          cannot change your provider or reach your key.
                        </span>
                      </label>

                      <div className="row" style={{ paddingTop: "0.8rem" }}>
                        <button className="btn" type="submit">
                          Save for this app
                        </button>
                        {override ? (
                          <button className="btn-plain" formAction={clearClientPreference}>
                            Back to my default
                          </button>
                        ) : null}
                      </div>
                    </form>
                  </details>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
