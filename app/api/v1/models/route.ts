import { proxyError } from "@/lib/oauth/errors";
import { allowedOrigins } from "@/lib/oauth/clients";
import { corsHeadersFor, preflightAnyRegisteredOrigin } from "@/lib/oauth/cors";
import { authenticateAccessToken, bearerFromRequest } from "@/lib/oauth/tokens";
import { capabilitiesFor, resolveModelChoice } from "@/lib/models";
import { appSettingsUrl, storedRequirements } from "@/lib/capabilities";
import { env } from "@/lib/config";
import { getProvider } from "@/lib/providers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function OPTIONS(request: Request) {
  return preflightAnyRegisteredOrigin(request, "GET, OPTIONS");
}

/**
 * GET /api/v1/models
 *
 * OpenAI-compatible in shape, but it returns exactly one model: the one the
 * user chose for this app. Listing every model the provider offers would imply
 * the partner gets to pick from them, and it does not.
 */
export async function GET(request: Request) {
  const raw = bearerFromRequest(request);
  if (!raw) {
    return proxyError("Missing bearer token.", "invalid_request_error", 401);
  }

  const authenticated = await authenticateAccessToken(raw);
  if (!authenticated) {
    return proxyError("That access token is not valid.", "invalid_request_error", 401);
  }

  const { token, client } = authenticated;
  const origin = request.headers.get("origin");
  const origins = allowedOrigins(client);

  if (origin && !origins.includes(origin)) {
    return proxyError(
      "This origin is not registered for the client that owns this token.",
      "invalid_request_error",
      403,
    );
  }

  const cors = corsHeadersFor(origin, origins, "GET, OPTIONS");

  const requires = storedRequirements(client.requires);

  const choice = await resolveModelChoice({
    userId: token.user_id,
    clientId: client.id,
    requires,
  });

  if (!choice) {
    return Response.json({ object: "list", data: [] }, { headers: cors });
  }

  const adapter = getProvider(choice.provider);

  // Absent rather than empty when there is nothing confirmed to say. A partner
  // reading `capabilities` and finding no key learns "Frontier does not know",
  // which is true; an empty object would read as "it can do nothing", which is
  // not.
  const capabilities = capabilitiesFor(choice.provider, choice.model);

  // Only a client that declared requirements gets told about them. For everyone
  // else these keys would be three constants, and a partner reading `eligible:
  // true` on an app that requires nothing might reasonably think it meant
  // something.
  const eligibility = requires
    ? {
        eligible: choice.eligible,
        missing: choice.missing,
        resolve_url: appSettingsUrl(env.siteUrl, client.id),
      }
    : {};

  return Response.json(
    {
      object: "list",
      data: [
        {
          id: choice.model,
          object: "model",
          owned_by: adapter?.label ?? choice.provider,
          frontier: {
            provider: choice.provider,
            chosen_by: "user",
            source: choice.source,
            ...(capabilities ? { capabilities } : {}),
            ...eligibility,
            note: "The person who signed in picked this on their Frontier dashboard. A model named in a request body is ignored unless they turned hints on for this app.",
          },
        },
      ],
    },
    { headers: { ...cors, "Cache-Control": "no-store" } },
  );
}
