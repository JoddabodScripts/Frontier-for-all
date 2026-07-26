/**
 * Environment and tunable policy for Frontier for All.
 *
 * Nothing here reads a provider API key. Provider keys belong to users and live
 * in Supabase Vault. The only secrets in this file are Frontier's own.
 */

/**
 * Where Frontier lives when it is not running on somebody's laptop.
 *
 * Distinct from env.siteUrl, which is whatever address this particular process
 * answers on. This one is the address to print for other people: the script src
 * in the integration snippets, and the demo application's homepage on the
 * consent screen. Those are read by someone deciding whether to trust the thing
 * asking, so a development server's localhost address is no use to them.
 */
export const PRODUCTION_ORIGIN = "https://frontier-for-all.vercel.app";

function required(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(
      `Missing environment variable ${name}. Copy .env.example to .env.local and fill it in.`,
    );
  }
  return value;
}

export const env = {
  get supabaseUrl() {
    return required("NEXT_PUBLIC_SUPABASE_URL");
  },
  get supabaseAnonKey() {
    return required("NEXT_PUBLIC_SUPABASE_ANON_KEY");
  },
  /** Service role. Server only. Never import this into a client component. */
  get supabaseServiceRoleKey() {
    return required("SUPABASE_SERVICE_ROLE_KEY");
  },
  /**
   * The public address of this deployment.
   *
   * Everything outward facing is built from this: the verification URI a CLI
   * prints, the issuer in the discovery document, the demo client's redirect
   * URI. Getting it wrong is quiet and confusing rather than loud.
   *
   * The localhost guard exists because copying .env.local into a hosting
   * provider's environment settings is an easy and very common mistake, and a
   * deployed site telling people to open localhost is useless. When the
   * configured value points at localhost but the process is plainly running on
   * Vercel, Vercel's own address wins.
   */
  get siteUrl() {
    const configured = process.env.NEXT_PUBLIC_SITE_URL;
    const vercelUrl = process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
      : null;

    const isLocal = (value: string) =>
      /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:|\/|$)/.test(value);

    if (configured && !(isLocal(configured) && vercelUrl)) {
      return configured.replace(/\/$/, "");
    }

    if (configured && vercelUrl) {
      console.warn(
        `[frontier] NEXT_PUBLIC_SITE_URL is ${configured} on a deployed build. Using ${vercelUrl} instead. Set it properly to silence this.`,
      );
    }

    return (vercelUrl ?? "http://localhost:3000").replace(/\/$/, "");
  },
};

/** Lifetimes and limits. Short enough to matter, long enough to be usable. */
export const policy = {
  authCodeTtlSeconds: 60,
  accessTokenTtlSeconds: 60 * 60,
  refreshTokenTtlSeconds: 60 * 60 * 24 * 30,
  deviceCodeTtlSeconds: 60 * 10,
  devicePollIntervalSeconds: 5,

  /**
   * Frontier's own per-token cap on the proxy, separate from whatever the
   * upstream provider allows. This is what limits the damage when a single
   * partner site leaks one of its users' tokens.
   */
  proxyRateLimit: {
    perMinute: 20,
    perHour: 300,
  },

  /** Scopes Frontier understands today. */
  supportedScopes: ["inference"] as const,
  defaultScopes: ["inference"] as const,
};

export type Scope = (typeof policy.supportedScopes)[number];
