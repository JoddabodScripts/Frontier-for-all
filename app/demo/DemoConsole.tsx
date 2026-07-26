"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/**
 * The partner side of the integration, in one component.
 *
 * It uses the real /frontier-button.js widget rather than reimplementing the
 * flow, so what you see here is exactly what a partner site gets.
 *
 * The access token is kept in React state and mirrored into sessionStorage, so
 * that consent given once is not asked for again on every reload: the button
 * goes away when you approve and stays away for the rest of the tab. Only the
 * access token is kept, never the refresh token, and closing the tab discards
 * it. A real site with a server would send the authorization code there instead
 * and keep both out of the browser entirely.
 */

type FrontierWidget = {
  completeSignIn(options: {
    clientId: string;
    redirectUri: string;
  }): Promise<{ access_token: string; expires_in: number } | null>;
  createButton(options: {
    clientId: string;
    redirectUri: string;
    label?: string;
  }): HTMLButtonElement;
};

declare global {
  interface Window {
    Frontier?: FrontierWidget;
  }
}

/* A model this site has no business choosing. Frontier ignores it, which is the
   point of showing it. */
const CHEEKY_MODEL = "gpt-9-turbo-partner-choice";

type Meta = { model: string; provider: string; source: string };

const SOURCE_WORDS: Record<string, string> = {
  user_default: "your default",
  user_client_override: "your setting for this app",
  client_hint: "this site's suggestion, which you allowed",
};

/* Where this pretend partner site keeps the token it was lent. */
const TOKEN_KEY = "frontier.demo.token";

function rememberToken(access: string, expiresIn: number) {
  try {
    sessionStorage.setItem(
      TOKEN_KEY,
      JSON.stringify({ access, expiresAt: Date.now() + expiresIn * 1000 }),
    );
  } catch {
    // A browser with storage switched off still works, one page load at a time.
  }
}

function recallToken(): string | null {
  try {
    const raw = sessionStorage.getItem(TOKEN_KEY);
    if (!raw) return null;
    const saved = JSON.parse(raw) as { access?: string; expiresAt?: number };
    if (!saved.access || !saved.expiresAt || saved.expiresAt < Date.now()) {
      sessionStorage.removeItem(TOKEN_KEY);
      return null;
    }
    return saved.access;
  } catch {
    return null;
  }
}

export function DemoConsole({
  clientId,
  redirectUri,
  returning,
}: {
  clientId: string;
  redirectUri: string;
  /** True when Frontier has just sent the visitor back with a code. */
  returning: boolean;
}) {
  const [ready, setReady] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [prompt, setPrompt] = useState("Explain PKCE to me in two sentences.");
  const [reply, setReply] = useState("");
  const [meta, setMeta] = useState<Meta | null>(null);
  const [busy, setBusy] = useState(false);

  /* True from the moment Frontier redirects back until the code has been
     exchanged, one way or the other. Consent is already given in that window,
     so the button stays away. It is state rather than a plain read of the prop
     because the widget cleans the code out of the address bar as it goes, and
     forgetting the token afterwards has to bring the button back. */
  const [exchanging, setExchanging] = useState(returning);

  const slot = useRef<HTMLDivElement | null>(null);

  // A token from earlier in this tab. Consent already given means no button.
  useEffect(() => {
    const saved = recallToken();
    if (saved) setToken(saved);
  }, []);

  useEffect(() => {
    let cancelled = false;

    function begin() {
      const widget = window.Frontier;
      if (!widget || cancelled) return;
      setReady(true);

      const hasCode = new URLSearchParams(window.location.search).has("code");
      if (!hasCode) {
        setExchanging(false);
        return;
      }

      widget
        .completeSignIn({ clientId, redirectUri })
        .then((tokens) => {
          if (cancelled || !tokens) return;
          rememberToken(tokens.access_token, tokens.expires_in);
          setToken(tokens.access_token);
        })
        .catch((error: Error) => {
          if (!cancelled) setProblem(error.message);
        })
        .finally(() => {
          if (!cancelled) setExchanging(false);
        });
    }

    if (window.Frontier) {
      begin();
      return () => {
        cancelled = true;
      };
    }

    const script = document.createElement("script");
    script.src = "/frontier-button.js";
    script.async = true;
    script.addEventListener("load", begin);
    script.addEventListener("error", () => {
      if (cancelled) return;
      setProblem("The Frontier button script did not load.");
      setExchanging(false);
    });
    document.head.append(script);

    return () => {
      cancelled = true;
      script.removeEventListener("load", begin);
    };
  }, [clientId, redirectUri]);

  const finishing = exchanging && !token;

  // Mount the real widget button once the script is in and we are signed out.
  useEffect(() => {
    if (!ready || token || finishing) return;
    if (!slot.current || slot.current.childElementCount > 0) return;
    const widget = window.Frontier;
    if (!widget) return;
    slot.current.append(widget.createButton({ clientId, redirectUri }));
  }, [ready, token, finishing, clientId, redirectUri]);

  const send = useCallback(async () => {
    if (!token || busy || prompt.trim().length === 0) return;

    setBusy(true);
    setReply("");
    setMeta(null);
    setProblem(null);

    try {
      const response = await fetch("/api/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          // Deliberately wrong, to demonstrate that Frontier does not care.
          model: CHEEKY_MODEL,
          stream: true,
          messages: [{ role: "user", content: prompt }],
        }),
      });

      if (!response.ok) {
        const payload = await response.json().catch(() => null);
        setProblem(
          payload?.error?.message ?? `Frontier answered ${response.status}.`,
        );
        return;
      }

      setMeta({
        model: response.headers.get("X-Frontier-Model") ?? "unknown",
        provider: response.headers.get("X-Frontier-Provider") ?? "unknown",
        source: response.headers.get("X-Frontier-Model-Source") ?? "unknown",
      });

      const reader = response.body?.getReader();
      if (!reader) return;

      const decoder = new TextDecoder();
      let carry = "";

      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;

        carry += decoder.decode(value, { stream: true });
        const lines = carry.split("\n");
        carry = lines.pop() ?? "";

        for (const raw of lines) {
          if (!raw.startsWith("data:")) continue;
          const chunk = raw.slice(5).trim();
          if (chunk === "" || chunk === "[DONE]") continue;
          try {
            const parsed = JSON.parse(chunk);
            const delta = parsed.choices?.[0]?.delta?.content;
            if (delta) setReply((current) => current + delta);
          } catch {
            // Partial chunk. The next read finishes it.
          }
        }
      }
    } catch (error) {
      setProblem(error instanceof Error ? error.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  }, [token, busy, prompt]);

  if (!token) {
    return (
      <div className="panel" style={{ maxWidth: "34rem" }}>
        <p className="label" style={{ marginBottom: "0.5rem" }}>
          {finishing ? "Approved" : "Not connected"}
        </p>
        <p className="fine" style={{ marginBottom: "1.5rem" }}>
          {finishing
            ? "Swapping the authorization code for a token."
            : "This site has no AI access of its own. Lend it some."}
        </p>

        <div ref={slot} hidden={finishing} />

        {!ready && !finishing ? <p className="fine">Loading the button.</p> : null}
        {problem ? (
          <p className="fine" style={{ color: "var(--status-off)", marginTop: "1rem" }}>
            {problem}
          </p>
        ) : null}
      </div>
    );
  }

  return (
    <div className="panel" style={{ maxWidth: "38rem" }}>
      <div className="spread" style={{ marginBottom: "1.25rem" }}>
        <span className="mark mark-ok">connected through Frontier</span>
        <button
          className="btn-plain"
          type="button"
          onClick={() => {
            try {
              sessionStorage.removeItem(TOKEN_KEY);
            } catch {
              // Nothing was stored, so nothing to forget.
            }
            setToken(null);
            setReply("");
            setMeta(null);
          }}
        >
          Forget the token
        </button>
      </div>

      <label className="field">
        <span className="label">Ask something</span>
        <textarea
          rows={3}
          value={prompt}
          onChange={(event) => setPrompt(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) void send();
          }}
        />
      </label>

      <div className="row" style={{ paddingTop: "0.9rem" }}>
        <button className="btn" type="button" onClick={() => void send()} disabled={busy}>
          {busy ? "Thinking" : "Send"}
        </button>
        <span className="fine">
          This site asks for <code>{CHEEKY_MODEL}</code> every time.
        </span>
      </div>

      {meta ? (
        <p className="fine" style={{ marginTop: "1.5rem" }}>
          Frontier ran{" "}
          <span className="mono" style={{ color: "var(--ink)" }}>
            {meta.model}
          </span>{" "}
          on {meta.provider}, chosen by {SOURCE_WORDS[meta.source] ?? meta.source}.
        </p>
      ) : null}

      {reply ? (
        <div
          style={{
            marginTop: "0.75rem",
            paddingTop: "1.25rem",
            borderTop: "1px solid var(--rule-soft)",
            whiteSpace: "pre-wrap",
            color: "var(--ink-soft)",
          }}
        >
          {reply}
        </div>
      ) : null}

      {problem ? (
        <p className="fine" style={{ color: "var(--status-off)", marginTop: "1.25rem" }}>
          {problem}
        </p>
      ) : null}
    </div>
  );
}
