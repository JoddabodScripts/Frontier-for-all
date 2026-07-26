import "server-only";
import { adminClient } from "@/lib/supabase/admin";
import { randomToken, sha256Hex } from "@/lib/crypto";
import { policy } from "@/lib/config";
import type { OAuthClient } from "@/lib/oauth/clients";

export type TokenRow = {
  id: string;
  token_hash: string;
  refresh_token_hash: string | null;
  family_id: string;
  client_id: string;
  user_id: string;
  scopes: string[];
  grant_type: string;
  expires_at: string;
  refresh_expires_at: string | null;
  refresh_used_at: string | null;
  replaced_by: string | null;
  revoked_at: string | null;
  revoked_reason: string | null;
  last_used_at: string | null;
  created_at: string;
};

export type IssuedTokens = {
  access_token: string;
  refresh_token: string;
  token_type: "Bearer";
  expires_in: number;
  scope: string;
};

/** Access tokens carry a prefix so a leaked string is recognisable in a log. */
const ACCESS_PREFIX = "frnt_at_";
const REFRESH_PREFIX = "frnt_rt_";

export async function issueTokenPair(input: {
  clientId: string;
  userId: string;
  scopes: string[];
  grantType: "authorization_code" | "device_code" | "refresh_token";
  familyId?: string;
}): Promise<{ tokens: IssuedTokens; tokenId: string; familyId: string }> {
  const accessToken = ACCESS_PREFIX + randomToken();
  const refreshToken = REFRESH_PREFIX + randomToken();

  const now = Date.now();
  const expiresAt = new Date(now + policy.accessTokenTtlSeconds * 1000);
  const refreshExpiresAt = new Date(now + policy.refreshTokenTtlSeconds * 1000);

  const insert: Record<string, unknown> = {
    token_hash: sha256Hex(accessToken),
    refresh_token_hash: sha256Hex(refreshToken),
    client_id: input.clientId,
    user_id: input.userId,
    scopes: input.scopes,
    grant_type: input.grantType,
    expires_at: expiresAt.toISOString(),
    refresh_expires_at: refreshExpiresAt.toISOString(),
  };
  if (input.familyId) insert.family_id = input.familyId;

  const { data, error } = await adminClient()
    .from("oauth_tokens")
    .insert(insert)
    .select("id, family_id")
    .single();

  if (error || !data) {
    throw new Error(`Could not issue tokens: ${error?.message ?? "unknown error"}`);
  }

  return {
    tokenId: data.id as string,
    familyId: data.family_id as string,
    tokens: {
      access_token: accessToken,
      refresh_token: refreshToken,
      token_type: "Bearer",
      expires_in: policy.accessTokenTtlSeconds,
      scope: input.scopes.join(" "),
    },
  };
}

/**
 * Rotate a refresh token.
 *
 * Every use produces a new pair and retires the old one. Presenting a refresh
 * token that has already been rotated means either the client replayed it or
 * someone else has a copy. Frontier cannot tell those apart, so it assumes the
 * worse case and revokes the entire family.
 */
export async function rotateRefreshToken(
  presented: string,
  clientId: string,
): Promise<
  | { ok: true; tokens: IssuedTokens }
  | { ok: false; reason: "invalid" | "reused" | "expired" | "client_mismatch" }
> {
  const db = adminClient();
  const hash = sha256Hex(presented);

  const { data } = await db
    .from("oauth_tokens")
    .select("*")
    .eq("refresh_token_hash", hash)
    .maybeSingle();

  const row = data as TokenRow | null;
  if (!row) return { ok: false, reason: "invalid" };

  // A token issued to one client is never usable by another.
  if (row.client_id !== clientId) {
    await revokeFamily(row.family_id, "refresh token presented by the wrong client");
    return { ok: false, reason: "client_mismatch" };
  }

  if (row.refresh_used_at || row.revoked_at) {
    await revokeFamily(row.family_id, "refresh token reuse detected");
    return { ok: false, reason: "reused" };
  }

  if (row.refresh_expires_at && new Date(row.refresh_expires_at) < new Date()) {
    return { ok: false, reason: "expired" };
  }

  const issued = await issueTokenPair({
    clientId: row.client_id,
    userId: row.user_id,
    scopes: row.scopes,
    grantType: "refresh_token",
    familyId: row.family_id,
  });

  await db
    .from("oauth_tokens")
    .update({
      refresh_used_at: new Date().toISOString(),
      revoked_at: new Date().toISOString(),
      revoked_reason: "rotated",
      replaced_by: issued.tokenId,
    })
    .eq("id", row.id);

  return { ok: true, tokens: issued.tokens };
}

export type AuthenticatedToken = {
  token: TokenRow;
  client: OAuthClient;
};

/**
 * Resolve a bearer access token. Returns null for anything that is not a live,
 * unrevoked token belonging to an enabled client.
 */
export async function authenticateAccessToken(
  raw: string,
): Promise<AuthenticatedToken | null> {
  const db = adminClient();

  const { data } = await db
    .from("oauth_tokens")
    .select("*, oauth_clients!inner(*)")
    .eq("token_hash", sha256Hex(raw))
    .is("revoked_at", null)
    .maybeSingle();

  if (!data) return null;

  const { oauth_clients: client, ...token } = data as TokenRow & {
    oauth_clients: OAuthClient;
  };

  if (!client || client.disabled_at) return null;
  if (new Date(token.expires_at) < new Date()) return null;

  return { token: token as TokenRow, client };
}

export function bearerFromRequest(request: Request): string | null {
  const header = request.headers.get("authorization");
  if (!header) return null;
  const [scheme, ...rest] = header.split(" ");
  if (scheme.toLowerCase() !== "bearer") return null;
  const value = rest.join(" ").trim();
  return value.length > 0 ? value : null;
}

export async function touchToken(tokenId: string) {
  await adminClient()
    .from("oauth_tokens")
    .update({ last_used_at: new Date().toISOString() })
    .eq("id", tokenId);
}

export async function revokeFamily(familyId: string, reason: string) {
  await adminClient()
    .from("oauth_tokens")
    .update({ revoked_at: new Date().toISOString(), revoked_reason: reason })
    .eq("family_id", familyId)
    .is("revoked_at", null);
}

export async function revokeToken(tokenId: string, reason: string) {
  await adminClient()
    .from("oauth_tokens")
    .update({ revoked_at: new Date().toISOString(), revoked_reason: reason })
    .eq("id", tokenId)
    .is("revoked_at", null);
}

/** Per-app revoke. This is what the dashboard button calls. */
export async function revokeClientForUser(
  userId: string,
  clientId: string,
  reason = "revoked by the user",
) {
  const db = adminClient();

  await db
    .from("oauth_tokens")
    .update({ revoked_at: new Date().toISOString(), revoked_reason: reason })
    .eq("user_id", userId)
    .eq("client_id", clientId)
    .is("revoked_at", null);

  // Any authorization code or device code still in flight for that pairing
  // would hand out a fresh token a moment later, so those go too.
  await db
    .from("oauth_auth_codes")
    .update({ consumed_at: new Date().toISOString() })
    .eq("user_id", userId)
    .eq("client_id", clientId)
    .is("consumed_at", null);

  await db
    .from("device_codes")
    .update({ status: "denied" })
    .eq("user_id", userId)
    .eq("client_id", clientId)
    .eq("status", "approved");
}
