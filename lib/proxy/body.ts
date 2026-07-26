/**
 * What Frontier is willing to forward upstream.
 *
 * An allow list rather than a pass-through. Anything a partner sends that is
 * not on this list is dropped, which keeps provider-specific escape hatches and
 * future surprises out of the path. `model` is absent on purpose: it is set by
 * Frontier from the user's own preference, never copied from the request.
 */
const FORWARDED_FIELDS = [
  "messages",
  "temperature",
  "top_p",
  "max_tokens",
  "max_completion_tokens",
  "stop",
  "stream",
  "presence_penalty",
  "frequency_penalty",
  "seed",
  "response_format",
  "tools",
  "tool_choice",
  "parallel_tool_calls",
  "n",
  "logprobs",
  "top_logprobs",
  "reasoning_effort",
] as const;

export type SanitizedBody = {
  ok: true;
  body: Record<string, unknown>;
  stream: boolean;
  requestedModel: unknown;
};

export type SanitizeFailure = { ok: false; message: string };

export function sanitizeChatBody(input: unknown): SanitizedBody | SanitizeFailure {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    return { ok: false, message: "The request body must be a JSON object." };
  }

  const source = input as Record<string, unknown>;
  const messages = source.messages;

  if (!Array.isArray(messages) || messages.length === 0) {
    return { ok: false, message: "messages must be a non-empty array." };
  }

  for (const message of messages) {
    if (typeof message !== "object" || message === null) {
      return { ok: false, message: "Every message must be an object." };
    }
    const role = (message as Record<string, unknown>).role;
    if (typeof role !== "string") {
      return { ok: false, message: "Every message needs a role." };
    }
  }

  const body: Record<string, unknown> = {};
  for (const field of FORWARDED_FIELDS) {
    if (field in source && source[field] !== undefined) {
      body[field] = source[field];
    }
  }

  const stream = source.stream === true;
  body.stream = stream;

  if (stream) {
    // Ask the provider for a usage block on the final chunk, so the audit log
    // can record token counts without Frontier reading any of the content.
    body.stream_options = { include_usage: true };
  }

  return { ok: true, body, stream, requestedModel: source.model };
}
