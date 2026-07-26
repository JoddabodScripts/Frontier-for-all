import "server-only";
import { adminClient } from "@/lib/supabase/admin";
import type { ModelSource } from "@/lib/models";

/**
 * What Frontier records about a proxied call.
 *
 * Metadata only. There is no field on this type that can hold a prompt, a
 * completion, a system message or a tool result, and there is no debug switch
 * that turns one on. If you need to see what a model was asked, ask the model
 * yourself. That data is the user's, not the operator's.
 */

export type AuditEntry = {
  userId: string;
  clientId: string | null;
  tokenId: string | null;
  provider: string | null;
  model: string | null;
  modelSource: ModelSource | null;
  status: "ok" | "error" | "rate_limited" | "upstream_error";
  statusCode?: number | null;
  errorCode?: string | null;
  latencyMs?: number | null;
  promptTokens?: number | null;
  completionTokens?: number | null;
  totalTokens?: number | null;
};

export async function recordCall(entry: AuditEntry): Promise<void> {
  const { error } = await adminClient().from("audit_log").insert({
    user_id: entry.userId,
    client_id: entry.clientId,
    token_id: entry.tokenId,
    provider: entry.provider,
    model: entry.model,
    model_source: entry.modelSource,
    status: entry.status,
    status_code: entry.statusCode ?? null,
    error_code: entry.errorCode ?? null,
    latency_ms: entry.latencyMs ?? null,
    prompt_tokens: entry.promptTokens ?? null,
    completion_tokens: entry.completionTokens ?? null,
    token_count: entry.totalTokens ?? null,
  });

  if (error) {
    // A failed audit write must never take down a user's request, but it should
    // be visible to the operator. The message carries no user content.
    console.error("[frontier] audit write failed:", error.message);
  }
}
