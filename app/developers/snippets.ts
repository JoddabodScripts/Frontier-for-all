/**
 * The copy and paste Next.js integration.
 *
 * Two files, no SDK, no server route. They are built as strings rather than
 * kept as example files so the person's own client id, redirect URI and this
 * deployment's host are already filled in when they copy them.
 *
 * The snippets avoid template literals on purpose. Plain concatenation reads
 * the same on the page as it does in an editor, and nothing here has to be
 * escaped twice.
 */

import { PRODUCTION_ORIGIN } from "@/lib/config";

export const SNIPPET_PLACEHOLDER = {
  // The deployed Frontier rather than NEXT_PUBLIC_SITE_URL. These files get
  // copied into somebody else's project, where an address picked up from a
  // development server would be no use to them.
  origin: PRODUCTION_ORIGIN,
  clientId: "YOUR_CLIENT_ID",
  // Their site, not this one. Replaced by a registered redirect URI as soon as
  // they have an application.
  redirectUri: "http://localhost:3000/",
};

export function nextButtonFile(input: {
  origin: string;
  clientId: string;
  redirectUri: string;
}): string {
  return `"use client";

import Script from "next/script";
import { useRef, useState } from "react";

// Frontier itself. You do not host this.
const FRONTIER = "${input.origin}";
// Yours, from the developers page.
const CLIENT_ID = "${input.clientId}";
// Your own page, and it has to be one you registered, matched exactly.
const REDIRECT_URI = "${input.redirectUri}";

type Widget = {
  createButton(options: {
    clientId: string;
    redirectUri: string;
    label?: string;
  }): HTMLButtonElement;
  completeSignIn(options: {
    clientId: string;
    redirectUri: string;
  }): Promise<{ access_token: string; expires_in: number } | null>;
};

declare global {
  interface Window {
    Frontier?: Widget;
  }
}

/**
 * Shows the Frontier button, and hands you an access token once the person
 * approves. The button takes itself away at that point.
 */
export function SignInWithFrontier({
  onToken,
}: {
  onToken: (token: string) => void;
}) {
  const slot = useRef<HTMLDivElement>(null);
  const [signedIn, setSignedIn] = useState(false);

  function ready() {
    const widget = window.Frontier;
    if (!widget || !slot.current) return;

    // Back from the consent screen with a code in the URL. Resolves to null
    // when there is no code, which is the ordinary first visit.
    widget
      .completeSignIn({ clientId: CLIENT_ID, redirectUri: REDIRECT_URI })
      .then((tokens) => {
        if (!tokens) return;
        setSignedIn(true);
        onToken(tokens.access_token);
      })
      .catch((error: Error) => console.error(error));

    if (slot.current.childElementCount === 0) {
      slot.current.append(
        widget.createButton({ clientId: CLIENT_ID, redirectUri: REDIRECT_URI }),
      );
    }
  }

  return (
    <>
      <Script src={FRONTIER + "/frontier-button.js"} onReady={ready} />
      <div ref={slot} hidden={signedIn} />
    </>
  );
}
`;
}

export function nextPageFile(input: { origin: string }): string {
  return `"use client";

import { useState } from "react";
import { SignInWithFrontier } from "./frontier";

export default function Page() {
  const [token, setToken] = useState("");
  const [reply, setReply] = useState("");

  async function ask() {
    const response = await fetch(
      "${input.origin}/api/v1/chat/completions",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + token,
        },
        // No model field. The person picked one on Frontier, and that is
        // the one you get. Sending a model is ignored unless they allowed it.
        body: JSON.stringify({
          messages: [{ role: "user", content: "Say hello in five words." }],
        }),
      },
    );

    const payload = await response.json();
    setReply(payload.choices?.[0]?.message?.content ?? "no answer");
  }

  return (
    <main>
      <SignInWithFrontier onToken={setToken} />
      {token ? <button onClick={() => void ask()}>Ask</button> : null}
      <p>{reply}</p>
    </main>
  );
}
`;
}
