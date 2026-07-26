import "server-only";
import { adminClient } from "@/lib/supabase/admin";
import { allowedOrigins, getClient, type OAuthClient } from "@/lib/oauth/clients";

/**
 * CORS for Frontier is an allow list built from registered redirect URIs.
 * There is no wildcard anywhere in this file, and there is no code path that
 * echoes an unknown Origin back to the caller.
 */

const BASE_HEADERS: Record<string, string> = {
  Vary: "Origin",
};

export function corsHeadersFor(
  origin: string | null,
  origins: string[],
  methods = "POST, OPTIONS",
): Record<string, string> {
  if (!origin || !origins.includes(origin)) return { ...BASE_HEADERS };

  return {
    ...BASE_HEADERS,
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": methods,
    "Access-Control-Allow-Headers": "Authorization, Content-Type",
    "Access-Control-Max-Age": "600",
  };
}

export async function corsHeadersForClient(
  origin: string | null,
  client: OAuthClient | null,
  methods = "POST, OPTIONS",
): Promise<Record<string, string>> {
  if (!client) return { ...BASE_HEADERS };
  return corsHeadersFor(origin, allowedOrigins(client), methods);
}

/**
 * Preflight for endpoints where the client is named in the request, such as
 * /token. An unregistered origin gets a 204 with no allow header, which the
 * browser treats as a refusal.
 */
export async function preflightForClientId(
  request: Request,
  clientId: string | null,
  methods = "POST, OPTIONS",
) {
  const origin = request.headers.get("origin");
  const client = clientId ? await getClient(clientId) : null;
  const headers = await corsHeadersForClient(origin, client, methods);
  return new Response(null, { status: 204, headers });
}

/**
 * Preflight for the proxy, where the browser sends no Authorization header and
 * therefore no client id. The origin is checked against every registered
 * redirect URI in the system. A cross-origin caller still needs a valid access
 * token, and that token is bound to one client.
 */
export async function preflightAnyRegisteredOrigin(
  request: Request,
  methods = "POST, OPTIONS",
) {
  const origin = request.headers.get("origin");
  if (!origin) return new Response(null, { status: 204, headers: BASE_HEADERS });

  const allowed = await isRegisteredOrigin(origin);
  if (!allowed) return new Response(null, { status: 204, headers: BASE_HEADERS });

  return new Response(null, {
    status: 204,
    headers: corsHeadersFor(origin, [origin], methods),
  });
}

export async function isRegisteredOrigin(origin: string): Promise<boolean> {
  const { data } = await adminClient()
    .from("oauth_clients")
    .select("redirect_uris, homepage_url")
    .is("disabled_at", null);

  if (!data) return false;

  for (const row of data as { redirect_uris: string[]; homepage_url: string | null }[]) {
    for (const uri of [...row.redirect_uris, row.homepage_url ?? ""]) {
      if (!uri) continue;
      try {
        if (new URL(uri).origin === origin) return true;
      } catch {
        continue;
      }
    }
  }

  return false;
}
