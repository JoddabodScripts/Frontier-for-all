export type Usage = {
  promptTokens: number | null;
  completionTokens: number | null;
  totalTokens: number | null;
};

export const EMPTY_USAGE: Usage = {
  promptTokens: null,
  completionTokens: null,
  totalTokens: null,
};

function readUsage(value: unknown): Usage | null {
  if (typeof value !== "object" || value === null) return null;
  const usage = (value as Record<string, unknown>).usage;
  if (typeof usage !== "object" || usage === null) return null;

  const record = usage as Record<string, unknown>;
  const num = (key: string) =>
    typeof record[key] === "number" ? (record[key] as number) : null;

  return {
    promptTokens: num("prompt_tokens"),
    completionTokens: num("completion_tokens"),
    totalTokens: num("total_tokens"),
  };
}

export function usageFromJson(value: unknown): Usage {
  return readUsage(value) ?? EMPTY_USAGE;
}

/**
 * Watch a server-sent event stream go past and pick out the usage block.
 *
 * This reads the token counts and nothing else. Content deltas are copied
 * through byte for byte and never inspected, stored or logged.
 */
export function usageWatcher(onFinish: (usage: Usage) => Promise<void> | void) {
  const decoder = new TextDecoder();
  let carry = "";
  let seen: Usage = EMPTY_USAGE;

  return new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      controller.enqueue(chunk);

      carry += decoder.decode(chunk, { stream: true });
      const lines = carry.split("\n");
      carry = lines.pop() ?? "";

      for (const line of lines) {
        if (!line.startsWith("data:")) continue;
        const payload = line.slice(5).trim();
        if (payload === "" || payload === "[DONE]") continue;
        // Cheap guard so the parse only runs on the one chunk that matters.
        if (!payload.includes('"usage"')) continue;
        try {
          const usage = readUsage(JSON.parse(payload));
          if (usage) seen = usage;
        } catch {
          // A partial or unexpected chunk simply means no usage this time.
        }
      }
    },

    /** The end of the stream is the first moment the token counts are known. */
    async flush() {
      await onFinish(seen);
    },
  });
}
