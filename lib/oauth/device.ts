import "server-only";
import { adminClient } from "@/lib/supabase/admin";
import { generateUserCode, randomToken, sha256Hex } from "@/lib/crypto";
import { env, policy } from "@/lib/config";
import { oauthError } from "@/lib/oauth/errors";
import { issueTokenPair } from "@/lib/oauth/tokens";
import type { OAuthClient } from "@/lib/oauth/clients";

/** RFC 8628, the device authorization grant. What CLI tools and agents use. */

export type DeviceCodeRow = {
  id: string;
  device_code_hash: string;
  user_code: string;
  client_id: string;
  user_id: string | null;
  scopes: string[];
  status: "pending" | "approved" | "denied" | "claimed";
  poll_interval_seconds: number;
  last_polled_at: string | null;
  approved_at: string | null;
  expires_at: string;
};

export async function createDeviceCode(client: OAuthClient, scopes: string[]) {
  const deviceCode = "frnt_dc_" + randomToken(32);
  const db = adminClient();

  // User codes are short enough to read aloud, so a collision is possible.
  // A handful of attempts is plenty at this length.
  let userCode = "";
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const candidate = generateUserCode();
    const { data } = await db
      .from("device_codes")
      .select("id")
      .eq("user_code", candidate)
      .gt("expires_at", new Date().toISOString())
      .maybeSingle();
    if (!data) {
      userCode = candidate;
      break;
    }
  }

  if (!userCode) {
    throw new Error("Could not allocate a user code.");
  }

  const { error } = await db.from("device_codes").insert({
    device_code_hash: sha256Hex(deviceCode),
    user_code: userCode,
    client_id: client.id,
    scopes,
    poll_interval_seconds: policy.devicePollIntervalSeconds,
    expires_at: new Date(Date.now() + policy.deviceCodeTtlSeconds * 1000).toISOString(),
  });

  if (error) throw new Error(`Could not start the device flow: ${error.message}`);

  const verificationUri = `${env.siteUrl}/device/verify`;

  return {
    device_code: deviceCode,
    user_code: userCode,
    verification_uri: verificationUri,
    verification_uri_complete: `${verificationUri}?user_code=${encodeURIComponent(userCode)}`,
    expires_in: policy.deviceCodeTtlSeconds,
    interval: policy.devicePollIntervalSeconds,
  };
}

/**
 * One poll from the waiting device.
 *
 * Polling faster than the advertised interval gets slow_down rather than a
 * token, which is both the spec's answer and a cheap brake on brute force.
 */
export async function redeemDeviceCode(
  deviceCode: string | null,
  client: OAuthClient,
  cors: Record<string, string>,
) {
  if (!deviceCode) {
    return oauthError("invalid_request", "device_code is required.", 400, cors);
  }

  const db = adminClient();
  const { data } = await db
    .from("device_codes")
    .select("*")
    .eq("device_code_hash", sha256Hex(deviceCode))
    .maybeSingle();

  const row = data as DeviceCodeRow | null;

  if (!row || row.client_id !== client.id) {
    return oauthError("invalid_grant", "That device code is not valid.", 400, cors);
  }

  if (new Date(row.expires_at) < new Date()) {
    return oauthError(
      "expired_token",
      "That device code expired. Start the sign in again.",
      400,
      cors,
    );
  }

  const now = Date.now();
  const tooSoon =
    row.last_polled_at !== null &&
    now - new Date(row.last_polled_at).getTime() < row.poll_interval_seconds * 1000;

  await db
    .from("device_codes")
    .update({ last_polled_at: new Date(now).toISOString() })
    .eq("id", row.id);

  if (tooSoon) {
    return oauthError(
      "slow_down",
      `Wait at least ${row.poll_interval_seconds} seconds between polls.`,
      400,
      cors,
    );
  }

  if (row.status === "denied") {
    return oauthError("access_denied", "The request was declined.", 400, cors);
  }

  if (row.status === "claimed") {
    return oauthError(
      "invalid_grant",
      "That device code was already exchanged for a token.",
      400,
      cors,
    );
  }

  if (row.status === "pending" || !row.user_id) {
    return oauthError(
      "authorization_pending",
      "Nobody has approved this yet.",
      400,
      cors,
    );
  }

  // Claim before issuing, so two racing polls cannot both get a token.
  const { data: claimed } = await db
    .from("device_codes")
    .update({ status: "claimed" })
    .eq("id", row.id)
    .eq("status", "approved")
    .select("id")
    .maybeSingle();

  if (!claimed) {
    return oauthError(
      "invalid_grant",
      "That device code was already exchanged for a token.",
      400,
      cors,
    );
  }

  const issued = await issueTokenPair({
    clientId: row.client_id,
    userId: row.user_id,
    scopes: row.scopes,
    grantType: "device_code",
  });

  return Response.json(issued.tokens, {
    headers: { "Cache-Control": "no-store", Pragma: "no-cache", ...cors },
  });
}
