import "server-only";
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import { env } from "@/lib/config";

/**
 * Supabase client bound to the signed in Frontier user.
 * Reads made through this client are filtered by row level security, which is
 * the second line of defence behind the checks in the application code.
 */
export async function serverClient() {
  const cookieStore = await cookies();

  return createServerClient(env.supabaseUrl, env.supabaseAnonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(items) {
        try {
          for (const { name, value, options } of items) {
            cookieStore.set(name, value, options);
          }
        } catch {
          // Called from a server component, where cookies are read only.
          // The middleware refreshes the session instead.
        }
      },
    },
  });
}

/** The signed in user, or null. */
export async function currentUser() {
  const supabase = await serverClient();
  const { data } = await supabase.auth.getUser();
  return data.user ?? null;
}
