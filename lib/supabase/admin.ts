import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { env } from "@/lib/config";

/**
 * Service role client. Bypasses row level security, so every caller in this
 * codebase must establish who the user is before it touches anything.
 *
 * The "server-only" import above makes the build fail if this file is ever
 * pulled into a client component.
 */

let cached: SupabaseClient | null = null;

export function adminClient(): SupabaseClient {
  if (cached) return cached;
  cached = createClient(env.supabaseUrl, env.supabaseServiceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { "x-frontier-role": "broker" } },
  });
  return cached;
}
