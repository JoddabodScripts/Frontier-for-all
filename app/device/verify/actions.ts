"use server";

import { redirect } from "next/navigation";
import { adminClient } from "@/lib/supabase/admin";
import { currentUser } from "@/lib/supabase/server";
import { normalizeUserCode } from "@/lib/crypto";
import { saveConsentModelChoice } from "@/lib/models";

/** Step one: the user types the code the CLI printed. */
export async function submitUserCode(formData: FormData) {
  const code = normalizeUserCode(String(formData.get("user_code") ?? ""));
  if (!code) redirect("/device/verify?status=malformed");
  redirect(`/device/verify?user_code=${encodeURIComponent(code)}`);
}

export async function approveDevice(formData: FormData) {
  const user = await currentUser();
  const code = normalizeUserCode(String(formData.get("user_code") ?? ""));

  if (!user) redirect(`/login?next=${encodeURIComponent(`/device/verify?user_code=${code}`)}`);
  if (!code) redirect("/device/verify?status=malformed");

  const { data } = await adminClient()
    .from("device_codes")
    .update({
      status: "approved",
      user_id: user.id,
      approved_at: new Date().toISOString(),
    })
    .eq("user_code", code)
    .eq("status", "pending")
    .gt("expires_at", new Date().toISOString())
    .select("id, client_id")
    .maybeSingle();

  const approved = data as { id: string; client_id: string } | null;

  // Only once the code really was approved. A stale code grants nothing, and it
  // should not leave a model setting behind either.
  if (approved) {
    await saveConsentModelChoice({
      userId: user.id,
      clientId: approved.client_id,
      mode: String(formData.get("model_mode") ?? ""),
      provider: String(formData.get("provider") ?? ""),
      model: String(formData.get("model") ?? ""),
    });
  }

  redirect(`/device/verify?status=${approved ? "approved" : "unavailable"}`);
}

export async function denyDevice(formData: FormData) {
  const user = await currentUser();
  const code = normalizeUserCode(String(formData.get("user_code") ?? ""));

  if (!user) redirect("/login?next=/device/verify");
  if (!code) redirect("/device/verify?status=malformed");

  await adminClient()
    .from("device_codes")
    .update({ status: "denied", user_id: user.id })
    .eq("user_code", code)
    .eq("status", "pending");

  redirect("/device/verify?status=denied");
}
