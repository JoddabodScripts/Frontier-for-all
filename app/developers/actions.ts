"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { adminClient } from "@/lib/supabase/admin";
import { currentUser } from "@/lib/supabase/server";
import { randomToken, sha256Hex } from "@/lib/crypto";
import { parseRequirements, type Requirements } from "@/lib/capabilities";

/** Registering an application. The secret, if any, is shown once and then only ever stored hashed. */

function back(message?: string, secret?: string): never {
  revalidatePath("/developers");
  const params = new URLSearchParams();
  if (message) params.set("said", message);
  if (secret) params.set("secret", secret);
  redirect(params.size > 0 ? `/developers?${params}` : "/developers");
}

function validRedirectUri(value: string): boolean {
  try {
    const url = new URL(value);
    if (url.hash) return false;
    // http is allowed on loopback only, which is what a CLI or a dev server needs.
    if (url.protocol === "https:") return true;
    return url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  } catch {
    return false;
  }
}

export async function registerClient(formData: FormData) {
  const user = await currentUser();
  if (!user) redirect("/login?next=/developers");

  const name = String(formData.get("name") ?? "").trim();
  const homepage = String(formData.get("homepage_url") ?? "").trim();
  const isDevice = formData.get("is_device_client") === "on";
  const confidential = formData.get("confidential") === "on";

  const redirectUris = String(formData.get("redirect_uris") ?? "")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

  if (name.length < 2) back("Give the application a name people will recognise.");

  const bad = redirectUris.find((uri) => !validRedirectUri(uri));
  if (bad) {
    back(`${bad} is not a usable redirect URI. Use https, or http on localhost.`);
  }

  if (!isDevice && redirectUris.length === 0) {
    back("A website needs at least one redirect URI. A CLI can register with none.");
  }

  // Requirements go through the same validation as anything read back out of the
  // column, so the closed allow list and the context ceiling are enforced in one
  // place rather than trusted from the form.
  const declared: Record<string, unknown> = {};
  if (formData.get("requires_tools") === "on") declared.tools = true;

  const contextWanted = String(formData.get("requires_context_window") ?? "").trim();
  if (contextWanted) {
    const tokens = Number(contextWanted);
    if (!Number.isFinite(tokens)) {
      back("A minimum context window has to be a number of tokens, or blank.");
    }
    declared.context_window = tokens;
  }

  const parsed = parseRequirements(
    Object.keys(declared).length > 0 ? declared : null,
  );
  if (!parsed.ok) back(parsed.message);
  const requires: Requirements | null = parsed.requires;

  const secret = confidential ? "frnt_cs_" + randomToken(32) : null;

  const { data, error } = await adminClient()
    .from("oauth_clients")
    .insert({
      name,
      homepage_url: homepage || null,
      redirect_uris: redirectUris,
      is_device_client: isDevice,
      client_type: confidential ? "confidential" : "public",
      client_secret_hash: secret ? sha256Hex(secret) : null,
      // Only named when there is something to store. The column default is
      // already null, so writing it explicitly buys nothing, and leaving it out
      // means registering an application still works against a database where
      // 0001_oauth_clients_requires.sql has not been applied yet. Declaring a
      // requirement on such a database fails loudly, which is the right way
      // round: the common path keeps working and the missing migration surfaces
      // to whoever is actually using the new feature.
      ...(requires ? { requires } : {}),
      created_by: user.id,
    })
    .select("id")
    .single();

  if (error || !data) back("Frontier could not register that application.");

  back(
    `Registered. The client id is ${data.id}.`,
    secret ?? undefined,
  );
}

export async function disableClient(formData: FormData) {
  const user = await currentUser();
  if (!user) redirect("/login?next=/developers");

  const clientId = String(formData.get("client_id") ?? "");

  await adminClient()
    .from("oauth_clients")
    .update({ disabled_at: new Date().toISOString() })
    .eq("id", clientId)
    .eq("created_by", user.id);

  back("That application is disabled. Its tokens no longer work.");
}
