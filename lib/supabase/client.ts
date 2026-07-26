"use client";

import { createBrowserClient } from "@supabase/ssr";
import { publicSupabaseConfig } from "@/lib/supabase/env";

/**
 * Browser client. Only ever sees the publishable anon key, which is safe to
 * ship because row level security decides what it can read.
 */
export function browserClient() {
  const { url, anonKey } = publicSupabaseConfig();
  return createBrowserClient(url, anonKey);
}
