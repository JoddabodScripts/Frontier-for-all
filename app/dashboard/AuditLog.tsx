import type { AuditRow } from "@/app/dashboard/types";

const SOURCE_WORDS: Record<string, string> = {
  user_default: "your default",
  user_client_override: "your setting for this app",
  client_hint: "the app's suggestion, which you allowed",
};

function statusClass(status: string): string {
  if (status === "ok") return "mark mark-ok";
  if (status === "rate_limited") return "mark mark-wait";
  return "mark mark-off";
}

function statusWord(row: AuditRow): string {
  if (row.status === "ok") return "ok";
  if (row.status === "rate_limited") return "held back";
  if (row.status === "upstream_error") return `provider ${row.status_code ?? "error"}`;
  return "error";
}

/**
 * The log reads as a record, not an incident board. Muted marks, monospace for
 * the machine-shaped columns, and one line per call.
 */
export function AuditLog({ rows }: { rows: AuditRow[] }) {
  return (
    <section style={{ padding: "4rem 0 0" }}>
      <div className="spread" style={{ marginBottom: "1.5rem" }}>
        <h2>Recent calls</h2>
        <p className="fine" style={{ margin: 0, maxWidth: "24rem" }}>
          What ran, where, and how much it cost you in tokens. Frontier does not
          keep what you asked or what came back.
        </p>
      </div>

      {rows.length === 0 ? (
        <p className="empty">No calls yet.</p>
      ) : (
        <div className="scroll-x">
          <table className="log">
            <thead>
              <tr>
                <th>When</th>
                <th>App</th>
                <th>Model</th>
                <th>Chosen by</th>
                <th>Tokens</th>
                <th>Took</th>
                <th>Result</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  <td>
                    {new Date(row.created_at).toLocaleString(undefined, {
                      month: "short",
                      day: "numeric",
                      hour: "2-digit",
                      minute: "2-digit",
                      second: "2-digit",
                    })}
                  </td>
                  <td>{row.client_name ?? "unknown"}</td>
                  <td>{row.model ?? "not reached"}</td>
                  <td style={{ whiteSpace: "normal" }}>
                    {row.model_source ? SOURCE_WORDS[row.model_source] ?? row.model_source : "-"}
                  </td>
                  <td>{row.token_count ?? "-"}</td>
                  <td>{row.latency_ms ? `${row.latency_ms} ms` : "-"}</td>
                  <td>
                    <span className={statusClass(row.status)}>{statusWord(row)}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
