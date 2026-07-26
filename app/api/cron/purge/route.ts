import { adminClient } from "@/lib/supabase/admin";
import { safeEqual } from "@/lib/crypto";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Housekeeping. Deletes expired authorization codes and device codes, stale
 * rate limit windows, and vault access rows older than thirty days.
 *
 * Wired to a daily Vercel cron in vercel.json. Vercel signs its own cron
 * requests with CRON_SECRET; anything else has to present it as a bearer token.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;

  if (secret) {
    const header = request.headers.get("authorization") ?? "";
    const presented = header.toLowerCase().startsWith("bearer ")
      ? header.slice(7).trim()
      : "";
    if (!presented || !safeEqual(presented, secret)) {
      return new Response("Not authorised.", { status: 401 });
    }
  }

  const { error } = await adminClient().rpc("purge_expired_frontier_state");

  if (error) {
    return Response.json({ ok: false, error: error.message }, { status: 500 });
  }

  return Response.json({ ok: true, ran_at: new Date().toISOString() });
}
