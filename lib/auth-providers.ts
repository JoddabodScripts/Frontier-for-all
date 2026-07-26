/**
 * Social sign in, as a way around the email bottleneck.
 *
 * Supabase's built-in email sender allows 2 messages an hour and that number
 * cannot be raised. Custom SMTP lifts it, but every emailed link is still a
 * delivery that can be slow, filtered, or rate limited. A social provider sends
 * nothing and has no such ceiling, so it is the better default door for a tool
 * whose users are mostly developers.
 *
 * Which providers appear is configuration, not code. Set
 * NEXT_PUBLIC_AUTH_PROVIDERS to a comma separated list, and enable the matching
 * providers in Supabase under Authentication, Sign In / Providers. Leave it
 * unset and the login page is magic link only, exactly as before.
 */

export type SocialProvider = {
  id: "github" | "google";
  label: string;
};

const KNOWN: Record<string, SocialProvider> = {
  github: { id: "github", label: "Continue with GitHub" },
  google: { id: "google", label: "Continue with Google" },
};

export function enabledSocialProviders(): SocialProvider[] {
  const configured = process.env.NEXT_PUBLIC_AUTH_PROVIDERS ?? "";

  return configured
    .split(",")
    .map((name) => name.trim().toLowerCase())
    .filter(Boolean)
    .map((name) => KNOWN[name])
    .filter((provider): provider is SocialProvider => Boolean(provider));
}
