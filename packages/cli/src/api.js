import { loadCredentials, saveCredentials } from "./store.js";

/** Talking to Frontier. Form bodies for OAuth, JSON for the proxy. */

export class FrontierError extends Error {
  constructor(message, code) {
    super(message);
    this.name = "FrontierError";
    this.code = code ?? null;
  }
}

async function form(host, path, fields) {
  const response = await fetch(new URL(path, host), {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(fields).toString(),
  });

  const payload = await response.json().catch(() => ({}));
  return { ok: response.ok, status: response.status, payload };
}

export async function startDeviceFlow(host, clientId, scope) {
  const { ok, payload } = await form(host, "/device/code", {
    client_id: clientId,
    ...(scope ? { scope } : {}),
  });

  if (!ok) {
    throw new FrontierError(
      payload.error_description ?? "Frontier would not start the device flow.",
      payload.error,
    );
  }

  return payload;
}

export async function pollForToken(host, clientId, deviceCode, intervalSeconds, expiresIn) {
  const deadline = Date.now() + expiresIn * 1000;
  let interval = intervalSeconds;

  while (Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, interval * 1000));

    const { ok, payload } = await form(host, "/device/token", {
      grant_type: "urn:ietf:params:oauth:grant-type:device_code",
      device_code: deviceCode,
      client_id: clientId,
    });

    if (ok) return payload;

    if (payload.error === "authorization_pending") continue;
    // The server asks for a slower pace rather than refusing outright.
    if (payload.error === "slow_down") {
      interval += 5;
      continue;
    }

    throw new FrontierError(
      payload.error_description ?? "Sign in did not complete.",
      payload.error,
    );
  }

  throw new FrontierError("That code expired before anyone approved it.", "expired_token");
}

async function refresh(host, clientId, refreshToken) {
  const { ok, payload } = await form(host, "/token", {
    grant_type: "refresh_token",
    refresh_token: refreshToken,
    client_id: clientId,
  });

  if (!ok) {
    throw new FrontierError(
      payload.error_description ?? "Could not refresh. Run frontier login again.",
      payload.error,
    );
  }

  return payload;
}

export function storeTokens(host, clientId, tokens) {
  return saveCredentials({
    host,
    client_id: clientId,
    access_token: tokens.access_token,
    refresh_token: tokens.refresh_token,
    scope: tokens.scope,
    expires_at: new Date(Date.now() + (tokens.expires_in ?? 3600) * 1000).toISOString(),
  });
}

/**
 * A live access token, refreshing first if the stored one is close to expiry.
 * Refresh tokens rotate on every use, so the new pair is written back at once.
 */
export async function currentAccessToken() {
  const credentials = loadCredentials();
  if (!credentials) {
    throw new FrontierError("Not signed in. Run: frontier login", "not_signed_in");
  }

  const expiresAt = new Date(credentials.expires_at ?? 0).getTime();
  if (Date.now() < expiresAt - 60_000) return credentials;

  const tokens = await refresh(credentials.host, credentials.client_id, credentials.refresh_token);
  storeTokens(credentials.host, credentials.client_id, tokens);

  return {
    ...credentials,
    access_token: tokens.access_token,
    refresh_token: tokens.refresh_token,
    expires_at: new Date(Date.now() + (tokens.expires_in ?? 3600) * 1000).toISOString(),
  };
}

export async function chat(credentials, messages, { stream = true } = {}) {
  return fetch(new URL("/api/v1/chat/completions", credentials.host), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${credentials.access_token}`,
    },
    // No model field. Frontier uses the one the account owner chose, and
    // sending one here would be ignored anyway unless they allowed hints.
    body: JSON.stringify({ messages, stream }),
  });
}

export async function whichModel(credentials) {
  const response = await fetch(new URL("/api/v1/models", credentials.host), {
    headers: { Authorization: `Bearer ${credentials.access_token}` },
  });

  if (!response.ok) return null;
  const payload = await response.json();
  return payload.data?.[0] ?? null;
}
