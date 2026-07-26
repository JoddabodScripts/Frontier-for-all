import { env, policy } from "@/lib/config";

export const runtime = "nodejs";

/**
 * RFC 8414 discovery. Lets a client library find the endpoints without the
 * integrator hardcoding them, and states plainly that S256 is the only PKCE
 * method Frontier accepts.
 */
export async function GET() {
  const base = env.siteUrl;

  return Response.json(
    {
      issuer: base,
      authorization_endpoint: `${base}/authorize`,
      token_endpoint: `${base}/token`,
      revocation_endpoint: `${base}/revoke`,
      device_authorization_endpoint: `${base}/device/code`,
      grant_types_supported: [
        "authorization_code",
        "refresh_token",
        "urn:ietf:params:oauth:grant-type:device_code",
      ],
      response_types_supported: ["code"],
      code_challenge_methods_supported: ["S256"],
      token_endpoint_auth_methods_supported: ["none", "client_secret_basic", "client_secret_post"],
      scopes_supported: [...policy.supportedScopes],
      service_documentation: `${base}/docs/partners`,
    },
    { headers: { "Cache-Control": "public, max-age=600" } },
  );
}
