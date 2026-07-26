import Link from "next/link";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { Masthead, Colophon } from "@/components/Chrome";
import { currentUser, serverClient } from "@/lib/supabase/server";
import { getProvider, pickerProvidersFor, providerList } from "@/lib/providers";
import type { PickerProvider } from "@/components/ModelPicker";
import type { ConnectableProvider } from "@/app/dashboard/ConnectProviderForm";
import { signOut } from "@/app/auth/actions";
import { ProviderKeys } from "@/app/dashboard/ProviderKeys";
import { ModelChoice } from "@/app/dashboard/ModelChoice";
import { ConnectedApps } from "@/app/dashboard/ConnectedApps";
import { AuditLog } from "@/app/dashboard/AuditLog";
import { Usage, type UsageRow } from "@/app/dashboard/Usage";
import { Alerts } from "@/app/dashboard/Alerts";
import type {
  AppSummary,
  AuditRow,
  KeyRow,
  PreferenceRow,
  AlertRow,
} from "@/app/dashboard/types";

export const metadata: Metadata = { title: "Dashboard" };
export const dynamic = "force-dynamic";

type UsageSummaryRow = {
  provider: string;
  requests_today: number;
  tokens_today: number;
  requests_month: number;
  tokens_month: number;
};

type TokenRow = {
  client_id: string;
  created_at: string;
  last_used_at: string | null;
  revoked_at: string | null;
  grant_type: string;
  oauth_clients: { id: string; name: string; homepage_url: string | null } | null;
};

export default async function Dashboard({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await currentUser();
  if (!user) redirect("/login?next=/dashboard");

  const params = await searchParams;
  const said = typeof params.said === "string" ? params.said : "";

  // Reads go through the signed in user, so row level security is doing real
  // work here rather than sitting behind a service role that ignores it.
  const supabase = await serverClient();

  const [keysResult, prefsResult, tokensResult, auditResult, alertsResult, usageResult] =
    await Promise.all([
      supabase
        .from("provider_keys")
        .select("id, provider, label, key_hint, priority, created_at, last_used_at")
        .order("priority", { ascending: true }),
      supabase.from("model_preferences").select("*"),
      supabase
        .from("oauth_tokens")
        .select(
          "client_id, created_at, last_used_at, revoked_at, grant_type, oauth_clients(id, name, homepage_url)",
        )
        .order("created_at", { ascending: false }),
      supabase
        .from("audit_log")
        .select(
          "id, created_at, provider, model, model_source, status, status_code, latency_ms, token_count, client_id, oauth_clients(name)",
        )
        .order("created_at", { ascending: false })
        .limit(30),
      supabase
        .from("security_alerts")
        .select("id, kind, detail, created_at")
        .is("acknowledged_at", null)
        .order("created_at", { ascending: false }),
      supabase.rpc("frontier_usage_summary"),
    ]);

  const keys = (keysResult.data ?? []) as KeyRow[];
  const preferences = (prefsResult.data ?? []) as PreferenceRow[];
  const alerts = (alertsResult.data ?? []) as AlertRow[];

  const audit = ((auditResult.data ?? []) as unknown[]).map((row) => {
    const record = row as AuditRow & { oauth_clients: { name: string } | null };
    return { ...record, client_name: record.oauth_clients?.name ?? null };
  });

  const apps = summarizeApps((tokensResult.data ?? []) as unknown as TokenRow[]);
  const globalPreference = preferences.find((row) => row.client_id === null) ?? null;

  // Only providers this person has actually connected can be chosen from.
  const pickerProviders: PickerProvider[] = pickerProvidersFor(
    keys.map((key) => key.provider),
  );

  // Usage is only meaningful for providers this person has actually connected.
  const usageByProvider = new Map(
    ((usageResult.data ?? []) as UsageSummaryRow[]).map((row) => [row.provider, row]),
  );

  const usageRows: UsageRow[] = keys.flatMap((key) => {
    const adapter = getProvider(key.provider);
    if (!adapter) return [];
    const counted = usageByProvider.get(key.provider);
    return [
      {
        provider: adapter.id,
        label: adapter.label,
        freeTier: adapter.freeTier,
        requestsToday: Number(counted?.requests_today ?? 0),
        tokensToday: Number(counted?.tokens_today ?? 0),
        requestsMonth: Number(counted?.requests_month ?? 0),
        tokensMonth: Number(counted?.tokens_month ?? 0),
      },
    ];
  });

  // Providers with no key yet are the ones worth offering to add.
  const connectedIds = new Set(keys.map((key) => key.provider));
  const connectable: ConnectableProvider[] = providerList
    .filter((adapter) => !connectedIds.has(adapter.id))
    .map((adapter) => ({
      id: adapter.id,
      label: adapter.label,
      keyHelpText: adapter.keyHelpText,
      keyHelpUrl: adapter.keyHelpUrl,
      freeTierNote: adapter.freeTier.note,
    }));

  return (
    <>
      <div className="shell shell-wide">
        <Masthead signedIn />
      </div>

      <main className="shell shell-wide" style={{ paddingBottom: "2rem" }}>
        <section className="rise" style={{ padding: "2rem 0 3rem" }}>
          <div className="spread">
            <div className="measure">
              <p className="label">Your account</p>
              <h1 style={{ fontSize: "clamp(1.9rem, 4vw, 2.6rem)" }}>
                Everything in one place
              </h1>
            </div>
            <form action={signOut}>
              <button className="btn-plain" type="submit">
                Sign out of {user.email}
              </button>
            </form>
          </div>

          {said ? (
            <p className="notice" style={{ marginTop: "2rem" }}>
              {said}
            </p>
          ) : null}
        </section>

        {alerts.length > 0 ? <Alerts alerts={alerts} /> : null}

        <ProviderKeys keys={keys} connectable={connectable} />

        <ModelChoice providers={pickerProviders} globalPreference={globalPreference} />

        <ConnectedApps
          apps={apps}
          preferences={preferences}
          providers={pickerProviders}
          globalPreference={globalPreference}
        />

        <Usage rows={usageRows} />

        <AuditLog rows={audit} />

        <section style={{ padding: "4rem 0 0" }}>
          <hr className="horizon" />
          <p className="fine" style={{ paddingTop: "2rem", maxWidth: "34rem" }}>
            Building something that should have a Frontier button?{" "}
            <Link href="/developers">Register an application</Link> or read the{" "}
            <Link href="/docs/partners">integration guide</Link>.
          </p>
        </section>
      </main>

      <div className="shell shell-wide">
        <Colophon />
      </div>
    </>
  );
}

/** One row per app, built from that app's tokens. */
function summarizeApps(rows: TokenRow[]): AppSummary[] {
  const byClient = new Map<string, AppSummary>();

  for (const row of rows) {
    const client = row.oauth_clients;
    if (!client) continue;

    const existing = byClient.get(row.client_id);
    const live = row.revoked_at === null;

    if (!existing) {
      byClient.set(row.client_id, {
        clientId: row.client_id,
        name: client.name,
        homepageUrl: client.homepage_url,
        firstAuthorized: row.created_at,
        lastUsed: row.last_used_at,
        active: live,
        kind: row.grant_type === "device_code" ? "cli" : "site",
      });
      continue;
    }

    existing.active = existing.active || live;
    if (row.created_at < existing.firstAuthorized) {
      existing.firstAuthorized = row.created_at;
    }
    if (row.last_used_at && (!existing.lastUsed || row.last_used_at > existing.lastUsed)) {
      existing.lastUsed = row.last_used_at;
    }
    if (row.grant_type === "device_code") existing.kind = "cli";
  }

  return [...byClient.values()].sort((a, b) => {
    if (a.active !== b.active) return a.active ? -1 : 1;
    return b.firstAuthorized.localeCompare(a.firstAuthorized);
  });
}
