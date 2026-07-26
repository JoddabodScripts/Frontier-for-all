import { oauthError } from "@/lib/oauth/errors";
import { getClient, readClientCredentials, verifyClientSecret } from "@/lib/oauth/clients";
import { redeemDeviceCode } from "@/lib/oauth/device";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const DEVICE_GRANT = "urn:ietf:params:oauth:grant-type:device_code";

/**
 * POST /device/token
 *
 * What the waiting CLI polls. Answers authorization_pending until somebody has
 * approved the user code in a browser, then hands over the token pair once.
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

  const grantType = body.get("grant_type");
  if (grantType && grantType !== DEVICE_GRANT) {
    return oauthError(
      "unsupported_grant_type",
      `This endpoint only serves ${DEVICE_GRANT}.`,
    );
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

  return redeemDeviceCode(body.get("device_code"), client, {});
}
