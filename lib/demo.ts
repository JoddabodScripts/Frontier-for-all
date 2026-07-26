import "server-only";
import { adminClient } from "@/lib/supabase/admin";
import { env, PRODUCTION_ORIGIN } from "@/lib/config";

/**
 * The demo at /demo pretends to be a partner site. It needs a registered
 * client like any other partner, so this makes sure one exists.
 *
 * The redirect URI comes from NEXT_PUBLIC_SITE_URL, never from a request
 * header, so no visitor can point this client somewhere else by sending an
 * unexpected Host. It is one fixed row that can only ever return to this
 * deployment's own /demo page.
 */
export const DEMO_CLIENT_ID = "d3f0a1c2-1111-4a00-8b00-000000000001";

export async function ensureDemoClient(): Promise<{
  clientId: string;
  redirectUri: string;
}> {
  const redirectUri = `${env.siteUrl}/demo`;
  const db = adminClient();

  const { data } = await db
    .from("oauth_clients")
    .select("id, redirect_uris, homepage_url")
    .eq("id", DEMO_CLIENT_ID)
    .maybeSingle();

  const row = data as
    | { id: string; redirect_uris: string[]; homepage_url: string | null }
    | null;

  if (!row) {
    await db.from("oauth_clients").insert({
      id: DEMO_CLIENT_ID,
      name: "Frontier Demo",
      description: "The example partner site that ships with Frontier.",
      // The deployed address, not this process's. The consent screen shows
      // this host to the person deciding, and whichever machine happened to
      // create the row first is not what they want to read.
      homepage_url: PRODUCTION_ORIGIN,
      redirect_uris: [redirectUri],
      client_type: "public",
      is_device_client: false,
    });

    return { clientId: DEMO_CLIENT_ID, redirectUri };
  }

  const patch: { redirect_uris?: string[]; homepage_url?: string } = {};

  // Add this deployment's address rather than replacing what is there. Running
  // locally against the same database would otherwise keep taking the
  // production demo offline and vice versa. The set only ever grows by
  // NEXT_PUBLIC_SITE_URL, which is configuration, not anything a visitor can
  // influence.
  if (!row.redirect_uris.includes(redirectUri)) {
    patch.redirect_uris = [...row.redirect_uris, redirectUri];
  }

  // Rows created before this was pinned still carry whatever address made
  // them, so put them right.
  if (row.homepage_url !== PRODUCTION_ORIGIN) {
    patch.homepage_url = PRODUCTION_ORIGIN;
  }

  if (Object.keys(patch).length > 0) {
    await db.from("oauth_clients").update(patch).eq("id", DEMO_CLIENT_ID);
  }

  return { clientId: DEMO_CLIENT_ID, redirectUri };
}
