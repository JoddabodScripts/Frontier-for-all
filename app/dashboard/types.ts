export type KeyRow = {
  id: string;
  provider: string;
  label: string | null;
  key_hint: string | null;
  priority: number;
  created_at: string;
  last_used_at: string | null;
};

export type PreferenceRow = {
  id: string;
  client_id: string | null;
  provider: string;
  model: string;
  allow_model_hint: boolean;
  updated_at: string;
};

export type AppSummary = {
  clientId: string;
  name: string;
  homepageUrl: string | null;
  firstAuthorized: string;
  lastUsed: string | null;
  active: boolean;
  kind: "site" | "cli";
};

export type AuditRow = {
  id: number;
  created_at: string;
  provider: string | null;
  model: string | null;
  model_source: string | null;
  status: string;
  status_code: number | null;
  latency_ms: number | null;
  token_count: number | null;
  client_id: string | null;
  client_name?: string | null;
};

export type AlertRow = {
  id: number;
  kind: string;
  detail: string;
  created_at: string;
};

/** Dates read as prose here, not as timestamps. The log is the place for precision. */
export function whenPlainly(value: string | null): string {
  if (!value) return "not yet";

  const then = new Date(value).getTime();
  const minutes = Math.round((Date.now() - then) / 60000);

  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? "" : "s"} ago`;

  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? "" : "s"} ago`;

  const days = Math.round(hours / 24);
  if (days < 30) return `${days} day${days === 1 ? "" : "s"} ago`;

  return new Date(value).toLocaleDateString(undefined, {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}
