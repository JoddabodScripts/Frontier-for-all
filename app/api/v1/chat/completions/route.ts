import { adminClient } from "@/lib/supabase/admin";
import { recordCall } from "@/lib/audit";
import { modelForProvider, providerChain, resolveModelChoice } from "@/lib/models";
import { getProvider } from "@/lib/providers";
import {
  appSettingsUrl,
  capabilityMismatchError,
  storedRequirements,
  type RequirementKey,
} from "@/lib/capabilities";
import { env } from "@/lib/config";
import { proxyError } from "@/lib/oauth/errors";
import { allowedOrigins } from "@/lib/oauth/clients";
import { corsHeadersFor, preflightAnyRegisteredOrigin } from "@/lib/oauth/cors";
import {
  authenticateAccessToken,
  bearerFromRequest,
  touchToken,
} from "@/lib/oauth/tokens";
import { consumeProxyBudget, rateLimitHeaders } from "@/lib/ratelimit";
import { sanitizeChatBody } from "@/lib/proxy/body";
import { usageFromJson, usageWatcher } from "@/lib/proxy/usage";
import type { ModelSource } from "@/lib/models";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MAX_BODY_BYTES = 1_000_000;

export async function OPTIONS(request: Request) {
  return preflightAnyRegisteredOrigin(request);
}

/**
 * POST /api/v1/chat/completions
 *
 * The proxy. OpenAI-compatible in and out, so existing SDKs work by changing
 * the base URL and passing a Frontier token instead of a provider key.
 *
 * The order of operations matters and is worth stating plainly:
 *
 *   1. Resolve the bearer token to a user and a client. A token is bound to one
 *      client, so a token that leaks from site A is useless to site B.
 *   2. Check the request origin against that client's registered addresses.
 *   3. Spend one unit of Frontier's own per-token rate limit.
 *   4. Ask the user's preferences which model to run. Not the request body.
 *   5. If the client declared capability requirements and that model does not
 *      meet them, stop with a 409 addressed to the user, before any key is
 *      decrypted and before any quota is spent.
 *   6. Decrypt the user's provider key from Vault, in this process, for this
 *      call only. It is never written to a log or returned in a response.
 *   7. Stream the provider's answer straight through, failing over to another
 *      connected provider if the first one is out of quota.
 *   8. Write one line of metadata to the audit log. No prompt, no completion.
 */
export async function POST(request: Request) {
  const startedAt = Date.now();
  const origin = request.headers.get("origin");

  const raw = bearerFromRequest(request);
  if (!raw) {
    return proxyError(
      "Missing bearer token. Send your Frontier access token in the Authorization header.",
      "invalid_request_error",
      401,
      { "WWW-Authenticate": 'Bearer realm="frontier"' },
    );
  }

  const authenticated = await authenticateAccessToken(raw);
  if (!authenticated) {
    return proxyError(
      "That access token is not valid, has expired, or has been revoked.",
      "invalid_request_error",
      401,
      { "WWW-Authenticate": 'Bearer error="invalid_token"' },
    );
  }

  const { token, client } = authenticated;
  const origins = allowedOrigins(client);
  const cors = corsHeadersFor(origin, origins);

  // A browser request from an address this client never registered is refused
  // outright, not merely left without a CORS header.
  if (origin && !origins.includes(origin)) {
    return proxyError(
      "This origin is not registered for the client that owns this token.",
      "invalid_request_error",
      403,
    );
  }

  if (!token.scopes.includes("inference")) {
    return proxyError(
      "This token does not carry the inference scope.",
      "insufficient_scope",
      403,
      cors,
    );
  }

  const bodyText = await request.text();
  if (bodyText.length > MAX_BODY_BYTES) {
    return proxyError("That request body is too large.", "invalid_request_error", 413, cors);
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(bodyText);
  } catch {
    return proxyError("The request body is not valid JSON.", "invalid_request_error", 400, cors);
  }

  const sanitized = sanitizeChatBody(parsed);
  if (!sanitized.ok) {
    return proxyError(sanitized.message, "invalid_request_error", 400, cors);
  }

  const budget = await consumeProxyBudget(token.id);
  if (!budget.allowed) {
    await recordCall({
      userId: token.user_id,
      clientId: client.id,
      tokenId: token.id,
      provider: null,
      model: null,
      modelSource: null,
      status: "rate_limited",
      statusCode: 429,
      errorCode: `frontier_rate_limit_${budget.window}`,
      latencyMs: Date.now() - startedAt,
    });

    return proxyError(
      `This app has reached Frontier's own limit of ${budget.limit} requests per ${budget.window}. This cap is separate from your provider quota and exists so one leaked token cannot spend all of it.`,
      "rate_limit_error",
      429,
      { ...cors, ...rateLimitHeaders(budget) },
    );
  }

  // Step four. The user's choice, resolved from their dashboard settings. The
  // client's declared requirements are read here too, but only so the choice can
  // report whether it qualifies. They never influence which model wins.
  const requires = storedRequirements(client.requires);

  const choice = await resolveModelChoice({
    userId: token.user_id,
    clientId: client.id,
    requestedModel: sanitized.requestedModel,
    requires,
  });

  if (!choice) {
    return proxyError(
      "This Frontier account has no provider key connected. The person who signed in needs to add one on their dashboard.",
      "invalid_request_error",
      402,
      cors,
    );
  }

  // Refused before any upstream call, so no quota is spent proving a model
  // cannot do what the app needs.
  if (requires && !choice.eligible) {
    await recordCall({
      userId: token.user_id,
      clientId: client.id,
      tokenId: token.id,
      provider: choice.provider,
      model: choice.model,
      modelSource: choice.source,
      status: "error",
      statusCode: 409,
      errorCode: "model_capability_mismatch",
      latencyMs: Date.now() - startedAt,
    });

    return capabilityMismatchError({
      appName: client.name,
      requires,
      missing: choice.missing as RequirementKey[],
      provider: choice.provider,
      model: choice.model,
      resolveUrl: appSettingsUrl(env.siteUrl, client.id),
      headers: { ...cors, ...rateLimitHeaders(budget) },
    });
  }

  const chain = await providerChain(token.user_id, choice.provider);
  let lastFailure: { status: number; message: string; provider: string } | null = null;

  for (const providerId of chain) {
    const adapter = getProvider(providerId);
    if (!adapter) continue;

    // The chosen provider gets the model exactly as resolved. Only a failover
    // to a different provider may substitute, and only because the model might
    // not exist there.
    const model =
      providerId === choice.provider
        ? choice.model
        : modelForProvider(providerId, choice.model);
    const apiKey = await revealKey({
      userId: token.user_id,
      provider: providerId,
      tokenId: token.id,
      clientId: client.id,
    });

    if (!apiKey) {
      lastFailure = {
        status: 402,
        message: `No usable key is stored for ${adapter.label}.`,
        provider: providerId,
      };
      continue;
    }

    let upstream: Response;
    try {
      upstream = await adapter.chatCompletion({
        apiKey,
        body: { ...sanitized.body, model },
        signal: request.signal,
      });
    } catch (error) {
      lastFailure = {
        status: 502,
        message: error instanceof Error ? error.message : "The provider could not be reached.",
        provider: providerId,
      };
      continue;
    }

    // Out of quota upstream. Try the next connected provider before giving up.
    if (upstream.status === 429 && chain.indexOf(providerId) < chain.length - 1) {
      lastFailure = {
        status: 429,
        message: `${adapter.label} is out of quota for now.`,
        provider: providerId,
      };
      continue;
    }

    void touchToken(token.id);

    const auditBase = {
      userId: token.user_id,
      clientId: client.id,
      tokenId: token.id,
      provider: providerId,
      model,
      modelSource: choice.source as ModelSource,
    };

    if (!upstream.ok) {
      const detail = await readUpstreamError(upstream);
      await recordCall({
        ...auditBase,
        status: "upstream_error",
        statusCode: upstream.status,
        errorCode: detail.code,
        latencyMs: Date.now() - startedAt,
      });

      return proxyError(
        `${adapter.label} refused the request: ${detail.message}`,
        "upstream_error",
        upstream.status,
        { ...cors, ...rateLimitHeaders(budget) },
        detail.code ?? undefined,
      );
    }

    const passthroughHeaders: Record<string, string> = {
      ...cors,
      ...rateLimitHeaders(budget),
      "X-Frontier-Provider": providerId,
      "X-Frontier-Model": model,
      "X-Frontier-Model-Source": choice.source,
      "Cache-Control": "no-store",
    };

    if (sanitized.stream) {
      // The watcher copies every byte through untouched and reads only the
      // usage block, then writes the audit line once the stream closes.
      const audited =
        upstream.body?.pipeThrough(
          usageWatcher(async (usage) => {
            await recordCall({
              ...auditBase,
              status: "ok",
              statusCode: 200,
              latencyMs: Date.now() - startedAt,
              promptTokens: usage.promptTokens,
              completionTokens: usage.completionTokens,
              totalTokens: usage.totalTokens,
            });
          }),
        ) ?? null;

      return new Response(audited, {
        status: 200,
        headers: {
          ...passthroughHeaders,
          "Content-Type": "text/event-stream; charset=utf-8",
          Connection: "keep-alive",
        },
      });
    }

    const json = (await upstream.json()) as Record<string, unknown>;
    const usage = usageFromJson(json);

    await recordCall({
      ...auditBase,
      status: "ok",
      statusCode: 200,
      latencyMs: Date.now() - startedAt,
      promptTokens: usage.promptTokens,
      completionTokens: usage.completionTokens,
      totalTokens: usage.totalTokens,
    });

    return Response.json(json, { status: 200, headers: passthroughHeaders });
  }

  await recordCall({
    userId: token.user_id,
    clientId: client.id,
    tokenId: token.id,
    provider: lastFailure?.provider ?? choice.provider,
    model: choice.model,
    modelSource: choice.source,
    status: "upstream_error",
    statusCode: lastFailure?.status ?? 502,
    errorCode: "all_providers_failed",
    latencyMs: Date.now() - startedAt,
  });

  return proxyError(
    lastFailure?.message ?? "No connected provider could serve this request.",
    "upstream_error",
    lastFailure?.status ?? 502,
    { ...cors, ...rateLimitHeaders(budget) },
  );
}

/**
 * The only decrypt in the codebase.
 *
 * The database function records the access and checks it against this token's
 * own history, so an unusual spike raises an alert on the user's dashboard.
 */
async function revealKey(input: {
  userId: string;
  provider: string;
  tokenId: string;
  clientId: string;
}): Promise<string | null> {
  const { data, error } = await adminClient().rpc("reveal_provider_key", {
    p_user_id: input.userId,
    p_provider: input.provider,
    p_token_id: input.tokenId,
    p_client_id: input.clientId,
  });

  if (error) {
    // Deliberately terse. Nothing about the key, not even its length.
    console.error("[frontier] vault read failed for provider", input.provider);
    return null;
  }

  return (data as string | null) ?? null;
}

async function readUpstreamError(
  response: Response,
): Promise<{ message: string; code: string | null }> {
  try {
    const payload = (await response.json()) as Record<string, unknown>;
    const error = payload.error;
    if (typeof error === "object" && error !== null) {
      const record = error as Record<string, unknown>;
      return {
        message: typeof record.message === "string" ? record.message : response.statusText,
        code: typeof record.code === "string" ? record.code : null,
      };
    }
  } catch {
    // Fall through to the status line.
  }
  return { message: response.statusText || "no detail given", code: null };
}
