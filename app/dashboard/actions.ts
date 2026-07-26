"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { adminClient } from "@/lib/supabase/admin";
import { currentUser } from "@/lib/supabase/server";
import { getProvider } from "@/lib/providers";
import { isUuid } from "@/lib/oauth/clients";
import { revokeClientForUser } from "@/lib/oauth/tokens";

/**
 * Dashboard mutations.
 *
 * Every action re-establishes who the caller is from the session cookie before
 * touching anything, because the service role client below ignores row level
 * security. The user id never comes from the form.
 */

async function requireUser() {
  const user = await currentUser();
  if (!user) redirect("/login?next=/dashboard");
  return user;
}

/**
 * Every action ends here. The explicit `never` return matters: it tells the
 * compiler that nothing after a `done()` call runs, so the early exits below
 * really are exits.
 */
function done(message?: string): never {
  revalidatePath("/dashboard");
  redirect(message ? `/dashboard?said=${encodeURIComponent(message)}` : "/dashboard");
}

export async function connectProviderKey(formData: FormData) {
  const user = await requireUser();
  const provider = String(formData.get("provider") ?? "");
  const secret = String(formData.get("api_key") ?? "").trim();
  const label = String(formData.get("label") ?? "").trim() || null;

  const adapter = getProvider(provider);
  if (!adapter) done("That provider is not one Frontier supports yet.");

  if (!adapter.looksLikeKey(secret)) {
    done(`That does not look like a ${adapter.label} key. Check you copied the whole thing.`);
  }

  const { error } = await adminClient().rpc("store_provider_key", {
    p_user_id: user.id,
    p_provider: provider,
    p_secret: secret,
    p_label: label,
    p_priority: 100,
  });

  if (error) done("Frontier could not store that key. Nothing was saved.");

  // A first key with no preference yet gets a sensible default, so the account
  // is usable the moment it is connected.
  const { data: existing } = await adminClient()
    .from("model_preferences")
    .select("id")
    .eq("user_id", user.id)
    .is("client_id", null)
    .maybeSingle();

  if (!existing) {
    await adminClient().from("model_preferences").insert({
      user_id: user.id,
      client_id: null,
      provider,
      model: adapter.defaultModel,
      allow_model_hint: false,
    });
  }

  done(`${adapter.label} connected. The key is in the vault and will not be shown again.`);
}

export async function removeProviderKey(formData: FormData) {
  const user = await requireUser();
  const provider = String(formData.get("provider") ?? "");

  await adminClient().rpc("delete_provider_key", {
    p_user_id: user.id,
    p_provider: provider,
  });

  done("That key is deleted, from the vault as well as from Frontier's records.");
}

/** Ascending priority is the failover order. Lower is tried first. */
export async function promoteProvider(formData: FormData) {
  const user = await requireUser();
  const provider = String(formData.get("provider") ?? "");
  const db = adminClient();

  const { data } = await db
    .from("provider_keys")
    .select("id, provider, priority")
    .eq("user_id", user.id)
    .order("priority", { ascending: true });

  const rows = (data ?? []) as { id: string; provider: string; priority: number }[];
  const index = rows.findIndex((row) => row.provider === provider);
  if (index <= 0) done();

  // Swap with the one above, then renumber the whole list from zero. Keys added
  // at the same default priority would otherwise order unpredictably.
  const ordered = [...rows];
  [ordered[index - 1], ordered[index]] = [ordered[index], ordered[index - 1]];

  for (const [position, row] of ordered.entries()) {
    await db.from("provider_keys").update({ priority: position }).eq("id", row.id);
  }

  done();
}

export async function saveGlobalPreference(formData: FormData) {
  const user = await requireUser();
  const provider = String(formData.get("provider") ?? "");
  const model = String(formData.get("model") ?? "").trim();

  if (!getProvider(provider) || !model) {
    done("Pick a provider and a model.");
  }

  // The uniqueness of the global row comes from a partial index
  // (one row per user where client_id is null), which ON CONFLICT cannot infer.
  // Read then write, the same way the per-app override below does.
  const db = adminClient();
  const { data: existing } = await db
    .from("model_preferences")
    .select("id")
    .eq("user_id", user.id)
    .is("client_id", null)
    .maybeSingle();

  if (existing) {
    await db
      .from("model_preferences")
      .update({ provider, model, updated_at: new Date().toISOString() })
      .eq("id", (existing as { id: string }).id);
  } else {
    await db.from("model_preferences").insert({
      user_id: user.id,
      client_id: null,
      provider,
      model,
      allow_model_hint: false,
    });
  }

  done("Default model saved. Every app without its own setting uses it from now on.");
}

export async function saveClientPreference(formData: FormData) {
  const user = await requireUser();
  const clientId = String(formData.get("client_id") ?? "");
  const provider = String(formData.get("provider") ?? "");
  const model = String(formData.get("model") ?? "").trim();
  const allowHint = formData.get("allow_model_hint") === "on";

  if (!isUuid(clientId) || !getProvider(provider) || !model) {
    done("That override could not be saved.");
  }

  const db = adminClient();
  const { data: existing } = await db
    .from("model_preferences")
    .select("id")
    .eq("user_id", user.id)
    .eq("client_id", clientId)
    .maybeSingle();

  if (existing) {
    await db
      .from("model_preferences")
      .update({
        provider,
        model,
        allow_model_hint: allowHint,
        updated_at: new Date().toISOString(),
      })
      .eq("id", (existing as { id: string }).id);
  } else {
    await db.from("model_preferences").insert({
      user_id: user.id,
      client_id: clientId,
      provider,
      model,
      allow_model_hint: allowHint,
    });
  }

  done("Saved. This app now has its own setting.");
}

export async function clearClientPreference(formData: FormData) {
  const user = await requireUser();
  const clientId = String(formData.get("client_id") ?? "");
  if (!isUuid(clientId)) done();

  await adminClient()
    .from("model_preferences")
    .delete()
    .eq("user_id", user.id)
    .eq("client_id", clientId);

  done("Override removed. That app is back on your default.");
}

/**
 * Per-app revoke. There is no revoke-everything button anywhere in this app,
 * on purpose: losing one integration should never mean losing all of them.
 */
export async function revokeApp(formData: FormData) {
  const user = await requireUser();
  const clientId = String(formData.get("client_id") ?? "");
  if (!isUuid(clientId)) done();

  await revokeClientForUser(user.id, clientId);
  done("Access withdrawn. That app's tokens stopped working immediately.");
}

export async function acknowledgeAlert(formData: FormData) {
  const user = await requireUser();
  const alertId = String(formData.get("alert_id") ?? "");

  await adminClient()
    .from("security_alerts")
    .update({ acknowledged_at: new Date().toISOString() })
    .eq("user_id", user.id)
    .eq("id", alertId);

  done();
}
