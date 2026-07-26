import { adminClient } from "@/lib/supabase/admin";
import { sha256Hex, verifyPkceS256 } from "@/lib/crypto";
import { oauthError } from "@/lib/oauth/errors";
import {
  getClient,
  isRegisteredRedirectUri,
  readClientCredentials,
  verifyClientSecret,
  type OAuthClient,
} from "@/lib/oauth/clients";
import { corsHeadersForClient, preflightForClientId } from "@/lib/oauth/cors";
import { issueTokenPair, revokeFamily, rotateRefreshToken } from "@/lib/oauth/tokens";
import { redeemDeviceCode } from "@/lib/oauth/device";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const DEVICE_GRANT = "urn:ietf:params:oauth:grant-type:device_code";

export async function OPTIONS(request: Request) {
  const url = new URL(request.url);
  return preflightForClientId(request, url.searchParams.get("client_id"));
}

/**
 * POST /token
 *
 * Three grants: authorization_code, refresh_token, and the device code grant
 * (which also has its own endpoint at /device/token for CLI tools that expect
 * one). Every response is no-store, and every error follows RFC 6749.
 */
export async function POST(request: Request) {
  let body: URLSearchParams;
  try {
    body = new URLSearchParams(await request.text());
  } catch {
    return oauthError("invalid_request", "The body could not be read as a form.");
  }

  const origin = request.headers.get("origin");
  const { clientId, clientSecret } = readClientCredentials(request, body);

  if (!clientId) {
    return oauthError("invalid_client", "client_id is required.", 401);
  }

  const client = await getClient(clientId);
  if (!client) {
    return oauthError("invalid_client", "That client is not registered.", 401);
  }

  const cors = await corsHeadersForClient(origin, client);

  if (!verifyClientSecret(client, clientSecret)) {
    return oauthError("invalid_client", "The client secret did not match.", 401, cors);
  }

  const grantType = body.get("grant_type");

  switch (grantType) {
    case "authorization_code":
      return exchangeAuthorizationCode(body, client, cors);
    case "refresh_token":
      return exchangeRefreshToken(body, client, cors);
    case DEVICE_GRANT:
      return redeemDeviceCode(body.get("device_code"), client, cors);
    default:
      return oauthError(
        "unsupported_grant_type",
        "Frontier supports authorization_code, refresh_token, and the device code grant.",
        400,
        cors,
      );
  }
}

async function exchangeAuthorizationCode(
  body: URLSearchParams,
  client: OAuthClient,
  cors: Record<string, string>,
) {
  const code = body.get("code");
  const verifier = body.get("code_verifier");
  const redirectUri = body.get("redirect_uri");

  if (!code || !verifier || !redirectUri) {
    return oauthError(
      "invalid_request",
      "code, code_verifier and redirect_uri are all required.",
      400,
      cors,
    );
  }

  const db = adminClient();
  const { data } = await db
    .from("oauth_auth_codes")
    .select("*")
    .eq("code_hash", sha256Hex(code))
    .maybeSingle();

  if (!data) {
    return oauthError("invalid_grant", "That code is not valid.", 400, cors);
  }

  const row = data as {
    id: string;
    client_id: string;
    user_id: string;
    redirect_uri: string;
    code_challenge: string;
    scopes: string[];
    expires_at: string;
    consumed_at: string | null;
    token_family_id: string | null;
  };

  // A code presented twice means one of the two presentations is not the
  // partner. Frontier cannot tell which, so it withdraws what the first one got.
  if (row.consumed_at) {
    if (row.token_family_id) {
      await revokeFamily(row.token_family_id, "authorization code replayed");
    }
    return oauthError(
      "invalid_grant",
      "That code was already used. Any tokens it produced have been revoked.",
      400,
      cors,
    );
  }

  if (row.client_id !== client.id) {
    return oauthError("invalid_grant", "That code belongs to another client.", 400, cors);
  }

  if (new Date(row.expires_at) < new Date()) {
    return oauthError("invalid_grant", "That code has expired.", 400, cors);
  }

  if (row.redirect_uri !== redirectUri || !isRegisteredRedirectUri(client, redirectUri)) {
    return oauthError(
      "invalid_grant",
      "redirect_uri does not match the one used to get this code.",
      400,
      cors,
    );
  }

  if (!verifyPkceS256(verifier, row.code_challenge)) {
    return oauthError("invalid_grant", "The PKCE verifier did not match.", 400, cors);
  }

  // Claim the code before issuing anything. The conditional update is what makes
  // two simultaneous redemptions resolve to one winner.
  const { data: claimed } = await db
    .from("oauth_auth_codes")
    .update({ consumed_at: new Date().toISOString() })
    .eq("id", row.id)
    .is("consumed_at", null)
    .select("id")
    .maybeSingle();

  if (!claimed) {
    return oauthError("invalid_grant", "That code was already used.", 400, cors);
  }

  const issued = await issueTokenPair({
    clientId: client.id,
    userId: row.user_id,
    scopes: row.scopes,
    grantType: "authorization_code",
  });

  await db
    .from("oauth_auth_codes")
    .update({ token_family_id: issued.familyId })
    .eq("id", row.id);

  return Response.json(issued.tokens, {
    headers: { "Cache-Control": "no-store", Pragma: "no-cache", ...cors },
  });
}

async function exchangeRefreshToken(
  body: URLSearchParams,
  client: OAuthClient,
  cors: Record<string, string>,
) {
  const presented = body.get("refresh_token");
  if (!presented) {
    return oauthError("invalid_request", "refresh_token is required.", 400, cors);
  }

  const result = await rotateRefreshToken(presented, client.id);

  if (!result.ok) {
    const description =
      result.reason === "reused"
        ? "That refresh token was already exchanged. Every token in its family has been revoked. Sign in again."
        : result.reason === "expired"
          ? "That refresh token has expired. Sign in again."
          : result.reason === "client_mismatch"
            ? "That refresh token was issued to a different client."
            : "That refresh token is not valid.";

    return oauthError("invalid_grant", description, 400, cors);
  }

  return Response.json(result.tokens, {
    headers: { "Cache-Control": "no-store", Pragma: "no-cache", ...cors },
  });
}
