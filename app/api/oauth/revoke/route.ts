import { adminClient } from "@/lib/supabase/admin";
import { sha256Hex } from "@/lib/crypto";
import { oauthError } from "@/lib/oauth/errors";
import { getClient, readClientCredentials, verifyClientSecret } from "@/lib/oauth/clients";
import { corsHeadersForClient, preflightForClientId } from "@/lib/oauth/cors";
import { revokeFamily } from "@/lib/oauth/tokens";
import type { TokenRow } from "@/lib/oauth/tokens";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function OPTIONS(request: Request) {
  const url = new URL(request.url);
  return preflightForClientId(request, url.searchParams.get("client_id"));
}

/**
 * POST /revoke, per RFC 7009.
 *
 * Partner-initiated sign out. Revoking any token in a family revokes the whole
 * family, so a partner cannot hold on to a refresh token after the user leaves.
 * As the RFC requires, an unknown token is still a 200: an attacker learns
 * nothing about which strings are real.
 */
export async function POST(request: Request) {
  let body: URLSearchParams;
  try {
    body = new URLSearchParams(await request.text());
  } catch {
    return oauthError("invalid_request", "The body could not be read as a form.");
  }

  const { clientId, clientSecret } = readClientCredentials(request, body);
  if (!clientId) return oauthError("invalid_client", "client_id is required.", 401);

  const client = await getClient(clientId);
  if (!client) return oauthError("invalid_client", "That client is not registered.", 401);

  const cors = await corsHeadersForClient(request.headers.get("origin"), client);

  if (!verifyClientSecret(client, clientSecret)) {
    return oauthError("invalid_client", "The client secret did not match.", 401, cors);
  }

  const token = body.get("token");
  const done = new Response(null, {
    status: 200,
    headers: { "Cache-Control": "no-store", ...cors },
  });

  if (!token) return done;

  const hash = sha256Hex(token);
  const db = adminClient();

  const { data } = await db
    .from("oauth_tokens")
    .select("*")
    .or(`token_hash.eq.${hash},refresh_token_hash.eq.${hash}`)
    .maybeSingle();

  const row = data as TokenRow | null;

  // Silently ignore a token belonging to somebody else's client.
  if (row && row.client_id === client.id) {
    await revokeFamily(row.family_id, "revoked by the client");
  }

  return done;
}
