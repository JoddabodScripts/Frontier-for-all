import "server-only";
import { adminClient } from "@/lib/supabase/admin";
import { policy } from "@/lib/config";

/**
 * Frontier's own per-token limit on the proxy.
 *
 * This is deliberately separate from whatever the upstream provider enforces.
 * If one partner site leaks a user's access token, this is the ceiling on how
 * much of that user's free quota the leak can burn before they revoke it.
 */

export type RateLimitVerdict = {
  allowed: boolean;
  retryAfterSeconds: number;
  remaining: number;
  limit: number;
  window: "minute" | "hour";
};

export async function consumeProxyBudget(tokenId: string): Promise<RateLimitVerdict> {
  const db = adminClient();

  const minute = await db.rpc("consume_rate_limit", {
    p_token_id: tokenId,
    p_limit: policy.proxyRateLimit.perMinute,
    p_window_seconds: 60,
  });

  if (minute.error) {
    throw new Error(`Rate limit check failed: ${minute.error.message}`);
  }

  if ((minute.data as number) < 0) {
    return {
      allowed: false,
      retryAfterSeconds: 60 - (Math.floor(Date.now() / 1000) % 60),
      remaining: 0,
      limit: policy.proxyRateLimit.perMinute,
      window: "minute",
    };
  }

  const hour = await db.rpc("consume_rate_limit", {
    p_token_id: tokenId,
    p_limit: policy.proxyRateLimit.perHour,
    p_window_seconds: 3600,
  });

  if (hour.error) {
    throw new Error(`Rate limit check failed: ${hour.error.message}`);
  }

  if ((hour.data as number) < 0) {
    return {
      allowed: false,
      retryAfterSeconds: 3600 - (Math.floor(Date.now() / 1000) % 3600),
      remaining: 0,
      limit: policy.proxyRateLimit.perHour,
      window: "hour",
    };
  }

  return {
    allowed: true,
    retryAfterSeconds: 0,
    remaining: minute.data as number,
    limit: policy.proxyRateLimit.perMinute,
    window: "minute",
  };
}

export function rateLimitHeaders(verdict: RateLimitVerdict): Record<string, string> {
  const headers: Record<string, string> = {
    "X-Frontier-RateLimit-Limit": String(verdict.limit),
    "X-Frontier-RateLimit-Remaining": String(Math.max(verdict.remaining, 0)),
  };
  if (!verdict.allowed) {
    headers["Retry-After"] = String(verdict.retryAfterSeconds);
  }
  return headers;
}
