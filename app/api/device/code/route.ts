import { policy } from "@/lib/config";
import { oauthError } from "@/lib/oauth/errors";
import { getClient, readClientCredentials, verifyClientSecret } from "@/lib/oauth/clients";
import { createDeviceCode } from "@/lib/oauth/device";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /device/code
 *
 * Start of the device authorization grant. The CLI prints the verification URI
 * and the user code, then polls /device/token.
 *
 * Accepts a form body, as RFC 8628 specifies, or JSON, because a lot of CLI
 * HTTP clients reach for JSON by default.
 */
export async function POST(request: Request) {
  const contentType = request.headers.get("content-type") ?? "";
  let body: URLSearchParams;

  try {
    if (contentType.includes("application/json")) {
      const json = (await request.json()) as Record<string, unknown>;
      body = new URLSearchParams(
        Object.entries(json).map(([key, value]) => [key, String(value)]),
      );
    } else {
      body = new URLSearchParams(await request.text());
    }
  } catch {
    return oauthError("invalid_request", "The body could not be read.");
  }

  const { clientId, clientSecret } = readClientCredentials(request, body);
  if (!clientId) {
    return oauthError("invalid_client", "client_id is required.", 401);
  }

  const client = await getClient(clientId);
  if (!client) {
    return oauthError("invalid_client", "That client is not registered.", 401);
  }

  if (!verifyClientSecret(client, clientSecret)) {
    return oauthError("invalid_client", "The client secret did not match.", 401);
  }

  const requested = (body.get("scope") ?? policy.defaultScopes.join(" "))
    .split(/\s+/)
    .filter(Boolean);

  const unknown = requested.filter(
    (scope) => !(policy.supportedScopes as readonly string[]).includes(scope),
  );
  if (unknown.length > 0) {
    return oauthError("invalid_scope", `Frontier does not know the scope ${unknown[0]}.`);
  }

  try {
    const result = await createDeviceCode(client, requested);
    return Response.json(result, {
      headers: { "Cache-Control": "no-store", Pragma: "no-cache" },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    return oauthError("server_error", message, 500);
  }
}
