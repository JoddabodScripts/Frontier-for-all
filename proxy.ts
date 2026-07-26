import type { NextRequest } from "next/server";
import { refreshSession } from "@/lib/supabase/middleware";

/**
 * Keeps the Supabase session cookie fresh as people move around the site.
 * Next 16 calls this file convention "proxy". It has nothing to do with
 * Frontier's AI proxy, which lives at /api/v1/chat/completions.
 */
export default async function proxy(request: NextRequest) {
  return refreshSession(request);
}

export const config = {
  matcher: [
    /*
      Everything except static assets and the machine-facing endpoints.
      The OAuth and inference routes authenticate with their own tokens and must
      never be handed a browser session cookie.
    */
    "/((?!_next/static|_next/image|favicon.ico|icon.svg|apple-icon.png|mark.svg|frontier-button.js|api/|token|revoke|device/code|device/token).*)",
  ],
};
