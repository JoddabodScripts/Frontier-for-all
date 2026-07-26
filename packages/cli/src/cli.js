#!/usr/bin/env node
import { stdout } from "node:process";
import {
  FrontierError,
  chat,
  currentAccessToken,
  pollForToken,
  startDeviceFlow,
  storeTokens,
  whichModel,
} from "./api.js";
import { clearCredentials, loadCredentials, storageDescription } from "./store.js";

/**
 * frontier: sign a terminal tool in to Frontier for All.
 *
 * The device authorization grant, and nothing clever on top of it. This tool
 * never sees a provider API key. It holds a Frontier token that the account
 * owner can revoke on its own from their dashboard.
 */

const DEFAULT_HOST = process.env.FRONTIER_HOST ?? "http://localhost:3000";

function flag(args, name, fallback) {
  const index = args.indexOf(`--${name}`);
  if (index >= 0 && args[index + 1]) return args[index + 1];
  return fallback;
}

// Colour only when stdout is a terminal, so piping the output stays clean.
const tty = stdout.isTTY === true;
const dim = (text) => (tty ? `[2m${text}[0m` : text);
const bold = (text) => (tty ? `[1m${text}[0m` : text);

function line(text = "") {
  stdout.write(`${text}\n`);
}

async function login(args) {
  const host = flag(args, "host", DEFAULT_HOST);
  const clientId = flag(args, "client-id", process.env.FRONTIER_CLIENT_ID);

  if (!clientId) {
    throw new FrontierError(
      "No client id. Pass --client-id, or set FRONTIER_CLIENT_ID.",
      "missing_client_id",
    );
  }

  const device = await startDeviceFlow(host, clientId, flag(args, "scope"));

  line();
  line("  Open this page and enter the code.");
  line();
  line(`  ${bold(device.verification_uri)}`);
  line(`  ${bold(device.user_code)}`);
  line();
  line(dim(`  Waiting. This code is good for ${Math.round(device.expires_in / 60)} minutes.`));

  const tokens = await pollForToken(
    host,
    clientId,
    device.device_code,
    device.interval ?? 5,
    device.expires_in ?? 600,
  );

  const where = storeTokens(host, clientId, tokens);

  line();
  line(`  Signed in. Token stored in ${where}.`);
  line();
}

async function status() {
  const stored = loadCredentials();
  if (!stored) {
    line();
    line("  Not signed in. Run: frontier login");
    line(dim(`  A token would be stored in ${storageDescription()}.`));
    line();
    return;
  }

  const credentials = await currentAccessToken();
  const model = await whichModel(credentials);

  line();
  line(`  Signed in to ${credentials.host}`);
  line(dim(`  Token stored in ${storageDescription()}`));
  line(dim(`  Access token expires ${new Date(credentials.expires_at).toLocaleString()}`));
  line();

  if (model) {
    line(`  Model: ${bold(model.id)}`);
    line(dim(`  Provider: ${model.owned_by}`));
    line(dim("  Chosen by the account owner on their Frontier dashboard, not by this tool."));
  } else {
    line("  No model available. The account owner has no provider key connected.");
  }
  line();
}

async function ask(args) {
  const prompt = args.filter((arg) => !arg.startsWith("--")).join(" ");
  if (!prompt) throw new FrontierError('Nothing to ask. Try: frontier ask "hello"', "no_prompt");

  const credentials = await currentAccessToken();
  const response = await chat(credentials, [{ role: "user", content: prompt }]);

  if (!response.ok) {
    const payload = await response.json().catch(() => ({}));
    throw new FrontierError(
      payload.error?.message ?? `Frontier answered ${response.status}.`,
      payload.error?.code,
    );
  }

  line();
  const reader = response.body.getReader();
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
      const payload = raw.slice(5).trim();
      if (payload === "" || payload === "[DONE]") continue;
      try {
        const chunk = JSON.parse(payload);
        const delta = chunk.choices?.[0]?.delta?.content;
        if (delta) stdout.write(delta);
      } catch {
        // Partial chunk. The next read completes it.
      }
    }
  }

  line();
  line();
}

function logout() {
  clearCredentials();
  line();
  line("  Signed out on this machine.");
  line(dim("  To withdraw access entirely, revoke this tool on your Frontier dashboard."));
  line();
}

function help() {
  line(`
  ${bold("frontier")}  Sign a terminal tool in to Frontier for All.

  ${bold("frontier login")}      Start the device flow and store a token
      --client-id <id>   The application id, or set FRONTIER_CLIENT_ID
      --host <url>       Frontier deployment, or set FRONTIER_HOST
      --scope <scope>    Defaults to inference

  ${bold("frontier status")}     Show whether you are signed in, and which model you get
  ${bold("frontier ask")} <text> Send one prompt, to check the whole path works
  ${bold("frontier logout")}     Remove the stored token from this machine

  This tool never handles an AI provider key. It holds a Frontier token,
  scoped to this application alone, revocable on its own at any time.
`);
}

const [command, ...args] = process.argv.slice(2);

try {
  switch (command) {
    case "login":
      await login(args);
      break;
    case "status":
      await status();
      break;
    case "ask":
      await ask(args);
      break;
    case "logout":
      logout();
      break;
    default:
      help();
  }
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  process.stderr.write(`\n  ${message}\n\n`);
  process.exit(1);
}
