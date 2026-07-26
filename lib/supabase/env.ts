/**
 * The two public Supabase values, read in one place.
 *
 * This file deliberately mentions no secret, because it is imported by browser
 * code as well as by the proxy that runs on every request.
 *
 * The message matters. When these are missing on a deployment, the Supabase
 * client throws "Your project's URL and Key are required", which says nothing
 * about which variable is missing or where to put it, and it throws inside the
 * request proxy, so every route returns 500 at once. That is a confusing half
 * hour. This says the useful thing instead.
 */
export function publicSupabaseConfig(): { url: string; anonKey: string } {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !anonKey) {
    const missing = [
      url ? null : "NEXT_PUBLIC_SUPABASE_URL",
      anonKey ? null : "NEXT_PUBLIC_SUPABASE_ANON_KEY",
    ]
      .filter(Boolean)
      .join(" and ");

    throw new Error(
      `Frontier is missing ${missing}. Locally, copy .env.example to .env.local and fill it in. ` +
        "On Vercel, set it under Project Settings, Environment Variables, then redeploy. " +
        "Note that NEXT_PUBLIC_ values are baked in at build time, so a redeploy is required.",
    );
  }

  return { url, anonKey };
}
