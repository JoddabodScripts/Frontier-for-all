import "server-only";
import { adminClient } from "@/lib/supabase/admin";
import { safeEqual, sha256Hex } from "@/lib/crypto";

export type OAuthClient = {
  id: string;
  name: string;
  description: string | null;
  homepage_url: string | null;
  redirect_uris: string[];
  client_type: "public" | "confidential";
  client_secret_hash: string | null;
  is_device_client: boolean;
  created_by: string | null;
  created_at: string;
  disabled_at: string | null;
  /**
   * Declared capability requirements, as stored: arbitrary jsonb until
   * `storedRequirements` in lib/capabilities.ts has read it. Null for the great
   * majority of clients, which need nothing in particular.
   */
  requires: unknown;
};

export async function getClient(clientId: string): Promise<OAuthClient | null> {
  if (!isUuid(clientId)) return null;

  const { data } = await adminClient()
    .from("oauth_clients")
    .select("*")
    .eq("id", clientId)
    .is("disabled_at", null)
    .maybeSingle();

  return (data as OAuthClient | null) ?? null;
}

export function isUuid(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)
  );
}

/**
 * Redirect URIs match exactly, per the OAuth 2.0 security best practice.
 * No prefix matching, no wildcards. A partner that wants a second callback
 * registers a second URI.
 */
export function isRegisteredRedirectUri(
  client: OAuthClient,
  redirectUri: string,
): boolean {
  return client.redirect_uris.some((uri) => uri === redirectUri);
}

/**
 * The origins allowed to call Frontier's browser-facing endpoints for this
 * client. Derived from the registered redirect URIs, so there is exactly one
 * place a partner declares where it lives.
 */
export function allowedOrigins(client: OAuthClient): string[] {
  const origins = new Set<string>();
  for (const uri of client.redirect_uris) {
    try {
      origins.add(new URL(uri).origin);
    } catch {
      // A malformed stored URI contributes no origin rather than a wildcard.
    }
  }
  if (client.homepage_url) {
    try {
      origins.add(new URL(client.homepage_url).origin);
    } catch {
      // Same.
    }
  }
  return [...origins];
}

export function verifyClientSecret(
  client: OAuthClient,
  presented: string | null,
): boolean {
  if (client.client_type === "public") return true;
  if (!presented || !client.client_secret_hash) return false;
  return safeEqual(sha256Hex(presented), client.client_secret_hash);
}

/**
 * Client credentials may arrive as HTTP Basic or in the form body.
 * Basic wins when both are present, as RFC 6749 section 2.3.1 prefers.
 */
export function readClientCredentials(
  request: Request,
  body: URLSearchParams,
): { clientId: string | null; clientSecret: string | null } {
  const header = request.headers.get("authorization");
  if (header?.toLowerCase().startsWith("basic ")) {
    try {
      const decoded = Buffer.from(header.slice(6).trim(), "base64").toString("utf8");
      const separator = decoded.indexOf(":");
      if (separator > 0) {
        return {
          clientId: decodeURIComponent(decoded.slice(0, separator)),
          clientSecret: decodeURIComponent(decoded.slice(separator + 1)),
        };
      }
    } catch {
      // Fall through to the body.
    }
  }

  return {
    clientId: body.get("client_id"),
    clientSecret: body.get("client_secret"),
  };
}
