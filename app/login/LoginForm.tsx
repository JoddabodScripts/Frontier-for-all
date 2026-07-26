"use client";

import { useState } from "react";
import { browserClient } from "@/lib/supabase/client";
import { siteUrlFromBrowser } from "@/lib/site-url";
import { enabledSocialProviders, type SocialProvider } from "@/lib/auth-providers";
import { GitHubMark, GoogleMark } from "@/components/ProviderMarks";

type State = "idle" | "sending" | "sent" | "error";

export function LoginForm({ next }: { next: string }) {
  const [email, setEmail] = useState("");
  const [state, setState] = useState<State>("idle");
  const [message, setMessage] = useState("");

  const social = enabledSocialProviders();
  const callback = () =>
    `${siteUrlFromBrowser()}/auth/callback?next=${encodeURIComponent(next)}`;

  async function continueWith(provider: SocialProvider) {
    setMessage("");
    const supabase = browserClient();
    const { error } = await supabase.auth.signInWithOAuth({
      provider: provider.id,
      options: { redirectTo: callback() },
    });

    // Success navigates away, so anything that returns here is a failure.
    if (error) {
      setState("error");
      setMessage(error.message);
    }
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setState("sending");
    setMessage("");

    const supabase = browserClient();
    const { error } = await supabase.auth.signInWithOtp({
      email: email.trim(),
      options: { emailRedirectTo: callback() },
    });

    if (error) {
      setState("error");
      // The built-in email sender allows two messages an hour, which people hit
      // long before they work out why. Say so plainly instead of passing the
      // raw message through.
      const tooMany =
        error.status === 429 || /rate limit|too many|only request this after/i.test(error.message);
      setMessage(
        tooMany
          ? "Too many sign in emails for now. Supabase's built-in sender allows very few per hour. Wait a few minutes, or use another way in above if one is offered."
          : error.message,
      );
      return;
    }

    setState("sent");
  }

  if (state === "sent") {
    return (
      <div className="notice rise">
        <p style={{ margin: 0 }}>
          A link is on its way to {email}. Open it on this device and you will land
          back where you were.
        </p>
      </div>
    );
  }

  return (
    <div className="stack-tight">
      {social.length > 0 ? (
        <>
          <div className="stack-tight">
            {social.map((provider) => (
              <button
                key={provider.id}
                type="button"
                className="btn btn-quiet"
                style={{ width: "100%" }}
                onClick={() => void continueWith(provider)}
              >
                {provider.id === "github" ? <GitHubMark /> : <GoogleMark />}
                {provider.label}
              </button>
            ))}
          </div>

          <p
            className="label"
            style={{ textAlign: "center", padding: "1.1rem 0 0.4rem" }}
          >
            or by email
          </p>
        </>
      ) : null}

      <form onSubmit={submit} className="stack-tight">
        <label className="field">
          <span className="label">Email</span>
          <input
            type="email"
            name="email"
            required
            autoComplete="email"
            placeholder="you@example.com"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </label>

        <div style={{ paddingTop: "0.6rem" }}>
          <button className="btn" type="submit" disabled={state === "sending"}>
            {state === "sending" ? "Sending" : "Send the link"}
          </button>
        </div>

        {state === "error" ? (
          <p className="fine" style={{ color: "var(--status-off)" }}>
            {message}
          </p>
        ) : null}
      </form>
    </div>
  );
}
