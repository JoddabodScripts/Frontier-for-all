import { acknowledgeAlert } from "@/app/dashboard/actions";
import { whenPlainly, type AlertRow } from "@/app/dashboard/types";

const TITLES: Record<string, string> = {
  vault_access_spike: "Unusual pace of use",
};

/**
 * Security notices, written the way a person would say them.
 * No sirens, no red. Just the fact and the button that answers it.
 */
export function Alerts({ alerts }: { alerts: AlertRow[] }) {
  return (
    <section style={{ padding: "0 0 1rem" }}>
      <ul className="bare stack">
        {alerts.map((alert) => (
          <li key={alert.id} className="panel">
            <div className="spread" style={{ alignItems: "flex-start" }}>
              <div style={{ maxWidth: "40rem" }}>
                <p className="label" style={{ marginBottom: "0.4rem" }}>
                  {TITLES[alert.kind] ?? alert.kind} / {whenPlainly(alert.created_at)}
                </p>
                <p style={{ margin: 0 }}>{alert.detail}</p>
                <p className="fine" style={{ margin: "0.5rem 0 0" }}>
                  If that was you, nothing needs doing. If it was not, revoke the app
                  below and the key stays where it is.
                </p>
              </div>
              <form action={acknowledgeAlert}>
                <input type="hidden" name="alert_id" value={alert.id} />
                <button className="btn-plain" type="submit">
                  Dismiss
                </button>
              </form>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
