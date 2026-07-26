import { providerLabel } from "@/lib/providers";
import { whenPlainly, type KeyRow } from "@/app/dashboard/types";
import { promoteProvider, removeProviderKey } from "@/app/dashboard/actions";
import {
  ConnectProviderForm,
  type ConnectableProvider,
} from "@/app/dashboard/ConnectProviderForm";

export function ProviderKeys({
  keys,
  connectable,
}: {
  keys: KeyRow[];
  connectable: ConnectableProvider[];
}) {
  return (
    <section style={{ padding: "3rem 0 0" }}>
      <div className="spread" style={{ marginBottom: "1.5rem" }}>
        <h2>Provider keys</h2>
        <p className="fine" style={{ margin: 0, maxWidth: "24rem" }}>
          Stored encrypted in Supabase Vault. Frontier decrypts one only to make
          your call, and never shows it to a site or a tool. Connect more than
          one and calls fail over when a provider runs out.
        </p>
      </div>

      {keys.length === 0 ? (
        <p className="empty">
          No provider connected yet. Add one and everything else starts working.
        </p>
      ) : (
        <ul className="rows bare">
          {keys.map((key, index) => (
            <li key={key.id} className="spread">
              <div>
                <p style={{ margin: 0 }}>
                  {providerLabel(key.provider)}
                  {key.label ? <span className="fine"> ({key.label})</span> : null}
                </p>
                <p className="fine" style={{ margin: "0.15rem 0 0" }}>
                  ends in {key.key_hint ?? "unknown"}, added {whenPlainly(key.created_at)},
                  last used {whenPlainly(key.last_used_at)}
                  {keys.length > 1
                    ? index === 0
                      ? ", tried first"
                      : `, fallback ${index}`
                    : ""}
                </p>
              </div>
              <div className="row" style={{ gap: "1.25rem" }}>
                {keys.length > 1 && index > 0 ? (
                  <form action={promoteProvider}>
                    <input type="hidden" name="provider" value={key.provider} />
                    <button className="btn-plain" type="submit">
                      Try earlier
                    </button>
                  </form>
                ) : null}
                <form action={removeProviderKey}>
                  <input type="hidden" name="provider" value={key.provider} />
                  <button className="btn-plain" type="submit">
                    Remove
                  </button>
                </form>
              </div>
            </li>
          ))}
        </ul>
      )}

      {connectable.length > 0 ? (
        <ConnectProviderForm providers={connectable} />
      ) : (
        <p className="fine" style={{ marginTop: "1.75rem" }}>
          Every provider Frontier supports is connected.
        </p>
      )}
    </section>
  );
}
