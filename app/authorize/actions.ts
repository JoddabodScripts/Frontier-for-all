"use server";

import { redirect } from "next/navigation";
import { adminClient } from "@/lib/supabase/admin";
import { currentUser } from "@/lib/supabase/server";
import { randomToken, sha256Hex } from "@/lib/crypto";
import { policy } from "@/lib/config";
import { getClient, isRegisteredRedirectUri } from "@/lib/oauth/clients";
import { saveConsentModelChoice } from "@/lib/models";

/**
 * Approving consent mints one short-lived authorization code.
 *
 * Everything the form carries is re-checked here. The client id and redirect
 * URI in particular are validated against the database again, so a tampered
 * form cannot send a code to an address the partner never registered.
 */
export async function approveAuthorization(formData: FormData) {
  const user = await currentUser();
  if (!user) redirect("/login");

  const clientId = String(formData.get("client_id") ?? "");
  const redirectUri = String(formData.get("redirect_uri") ?? "");
  const state = String(formData.get("state") ?? "");
  const codeChallenge = String(formData.get("code_challenge") ?? "");
  const scopes = String(formData.get("scope") ?? policy.defaultScopes.join(" "))
    .split(/\s+/)
    .filter(Boolean);

  const client = await getClient(clientId);
  if (!client || !isRegisteredRedirectUri(client, redirectUri) || !codeChallenge) {
    redirect("/authorize/error?reason=invalid_request");
  }

  // The model answer given on the consent screen, saved before the code is
  // minted so the very first call the app makes already runs the way the
  // person just said it should.
  await saveConsentModelChoice({
    userId: user.id,
    clientId,
    mode: String(formData.get("model_mode") ?? ""),
    provider: String(formData.get("provider") ?? ""),
    model: String(formData.get("model") ?? ""),
  });

  const code = randomToken(32);

  const { error } = await adminClient().from("oauth_auth_codes").insert({
    code_hash: sha256Hex(code),
    client_id: clientId,
    user_id: user.id,
    redirect_uri: redirectUri,
    code_challenge: codeChallenge,
    code_challenge_method: "S256",
    scopes,
    expires_at: new Date(Date.now() + policy.authCodeTtlSeconds * 1000).toISOString(),
  });

  if (error) {
    redirect("/authorize/error?reason=server_error");
  }

  const target = new URL(redirectUri);
  target.searchParams.set("code", code);
  if (state) target.searchParams.set("state", state);

  redirect(target.toString());
}

/** Declining is a normal answer, and it goes back to the partner as one. */
export async function denyAuthorization(formData: FormData) {
  const clientId = String(formData.get("client_id") ?? "");
  const redirectUri = String(formData.get("redirect_uri") ?? "");
  const state = String(formData.get("state") ?? "");

  const client = await getClient(clientId);
  if (!client || !isRegisteredRedirectUri(client, redirectUri)) {
    redirect("/authorize/error?reason=access_denied");
  }

  const target = new URL(redirectUri);
  target.searchParams.set("error", "access_denied");
  target.searchParams.set(
    "error_description",
    "The person declined the request at Frontier.",
  );
  if (state) target.searchParams.set("state", state);

  redirect(target.toString());
}
