import { NextResponse, type NextRequest } from "next/server";
import { serverClient } from "@/lib/supabase/server";

/**
 * Where the magic link lands. Exchanges the one-time code for a session cookie
 * and sends the user on to wherever they were heading, which is often a consent
 * screen or a device approval page.
 */
export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const nextParam = url.searchParams.get("next") ?? "/dashboard";

  // Same-origin paths only. An open redirect here would undo the point of consent.
  const next =
    nextParam.startsWith("/") && !nextParam.startsWith("//") ? nextParam : "/dashboard";

  if (!code) {
    return NextResponse.redirect(new URL("/login?error=missing_code", url.origin));
  }

  const supabase = await serverClient();
  const { error } = await supabase.auth.exchangeCodeForSession(code);

  if (error) {
    /*
      The exchange needs the verifier cookie that was set when the link was
      requested. If the link was asked for on one address and opened on
      another, that cookie is on the other origin and this fails, which looks
      exactly like an expired link but is not. The usual cause is Supabase
      falling back to its Site URL because the redirect address was not on the
      allow list.
    */
    const reason = error.message.toLowerCase().includes("verifier")
      ? "wrong_origin"
      : "link_expired";
    return NextResponse.redirect(new URL(`/login?error=${reason}`, url.origin));
  }

  return NextResponse.redirect(new URL(next, url.origin));
}
