/**
 * Where Frontier thinks it lives, from the browser's point of view.
 *
 * NEXT_PUBLIC_SITE_URL wins when it is set, so a production build always sends
 * people back to the canonical address rather than whatever host happened to
 * serve the page. Falls back to the current origin, which is what makes local
 * development and one-off preview deployments work without configuration.
 *
 * Whatever this returns still has to appear in Supabase's Redirect URLs allow
 * list (Authentication, URL Configuration). If it does not, Supabase silently
 * ignores it and uses the project's Site URL instead, which is how a
 * production magic link ends up pointing at localhost.
 */
export function siteUrlFromBrowser(): string {
  const configured = process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "");
  const origin = typeof window !== "undefined" ? window.location.origin : null;

  const isLocal = (value: string) =>
    /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:|\/|$)/.test(value);

  // Same guard as the server side. A build that went out with a localhost
  // value would otherwise mail people a link to their own machine, and the
  // page they are reading right now is better evidence of where the site is.
  if (configured && origin && isLocal(configured) && !isLocal(origin)) {
    return origin;
  }

  return configured ?? origin ?? "http://localhost:3000";
}
