import type { FreeTier } from "@/lib/providers/types";

export type UsageRow = {
  provider: string;
  label: string;
  freeTier: FreeTier;
  requestsToday: number;
  tokensToday: number;
  requestsMonth: number;
  tokensMonth: number;
};

function plural(count: number, word: string): string {
  return `${compact(count)} ${word}${count === 1 ? "" : "s"}`;
}

function compact(value: number): string {
  if (value >= 1_000_000_000) return `${(value / 1_000_000_000).toFixed(1)}B`;
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(1)}k`;
  return String(value);
}

/**
 * How much of each provider's free tier this month and today has used.
 *
 * Read from Frontier's own audit log, so it counts what went through Frontier
 * and nothing else. Anything you send to a provider directly, outside Frontier,
 * is invisible here and still counts against the same allowance.
 */
export function Usage({ rows }: { rows: UsageRow[] }) {
  if (rows.length === 0) return null;

  return (
    <section style={{ padding: "4rem 0 0" }}>
      <div className="spread" style={{ marginBottom: "1.5rem" }}>
        <h2>Usage</h2>
        <p className="fine" style={{ margin: 0, maxWidth: "24rem" }}>
          Measured against each provider's published free tier. Frontier counts
          only what it proxied, and provider quotas reset on their own clocks, so
          treat this as a sense of proportion rather than a meter.
        </p>
      </div>

      <ul className="rows bare">
        {rows.map((row) => {
          const perDay = row.freeTier.period === "day";
          const used =
            row.freeTier.unit === "requests"
              ? perDay
                ? row.requestsToday
                : row.requestsMonth
              : perDay
                ? row.tokensToday
                : row.tokensMonth;

          const share = Math.min(used / row.freeTier.amount, 1);
          const percent = share * 100;

          return (
            <li key={row.provider}>
              <div className="spread" style={{ marginBottom: "0.7rem" }}>
                <div>
                  <p style={{ margin: 0 }}>{row.label}</p>
                  <p className="fine" style={{ margin: "0.15rem 0 0" }}>
                    {compact(used)} of about {compact(row.freeTier.amount)}{" "}
                    {row.freeTier.unit} {perDay ? "today" : "this month"}
                  </p>
                </div>
                <span className="mono" style={{ whiteSpace: "nowrap" }}>
                  {percent < 0.1 && used > 0 ? "under 0.1" : percent.toFixed(1)} percent
                </span>
              </div>

              <div
                aria-hidden
                style={{
                  height: "2px",
                  background: "var(--rule-soft)",
                  borderRadius: "1px",
                  overflow: "hidden",
                }}
              >
                <div
                  style={{
                    width: `${Math.max(share * 100, used > 0 ? 0.6 : 0)}%`,
                    height: "100%",
                    background: "var(--accent-soft)",
                  }}
                />
              </div>

              <p className="fine" style={{ margin: "0.7rem 0 0" }}>
                {perDay
                  ? `${plural(row.requestsMonth, "request")} and ${plural(row.tokensMonth, "token")} through Frontier this month.`
                  : `${plural(row.requestsToday, "request")} and ${plural(row.tokensToday, "token")} today.`}
              </p>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
