import { spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir, platform, userInfo } from "node:os";
import { dirname, join } from "node:path";

/**
 * Where the Frontier token lives on disk.
 *
 * The OS keychain first, because that is the only place a secret is protected
 * by something other than file permissions. When there is no keychain, a file
 * at 0600 inside a 0700 directory. Never a plain dotfile in the home folder,
 * and never an environment variable written into a shell profile.
 */

const SERVICE = "frontier-for-all";
const ACCOUNT = userInfo().username;

function configHome() {
  if (platform() === "win32") {
    return join(process.env.APPDATA ?? join(homedir(), "AppData", "Roaming"), "frontier");
  }
  return join(process.env.XDG_CONFIG_HOME ?? join(homedir(), ".config"), "frontier");
}

const FILE_PATH = join(configHome(), "credentials.json");

function run(command, args, input) {
  try {
    const result = spawnSync(command, args, {
      input,
      encoding: "utf8",
      stdio: ["pipe", "pipe", "pipe"],
    });
    if (result.error || result.status !== 0) return null;
    return result.stdout;
  } catch {
    return null;
  }
}

function keychain() {
  if (platform() === "darwin") {
    return {
      name: "the macOS keychain",
      read() {
        const out = run("security", [
          "find-generic-password",
          "-a",
          ACCOUNT,
          "-s",
          SERVICE,
          "-w",
        ]);
        return out ? out.trim() : null;
      },
      write(value) {
        return (
          run("security", [
            "add-generic-password",
            "-U",
            "-a",
            ACCOUNT,
            "-s",
            SERVICE,
            "-w",
            value,
          ]) !== null
        );
      },
      clear() {
        run("security", ["delete-generic-password", "-a", ACCOUNT, "-s", SERVICE]);
        return true;
      },
    };
  }

  if (platform() === "linux" && run("sh", ["-c", "command -v secret-tool"])) {
    return {
      name: "the system keyring",
      read() {
        const out = run("secret-tool", ["lookup", "service", SERVICE, "account", ACCOUNT]);
        return out ? out.trim() : null;
      },
      write(value) {
        return (
          run(
            "secret-tool",
            ["store", "--label=Frontier for All", "service", SERVICE, "account", ACCOUNT],
            value,
          ) !== null
        );
      },
      clear() {
        run("secret-tool", ["clear", "service", SERVICE, "account", ACCOUNT]);
        return true;
      },
    };
  }

  return null;
}

function writeFileStore(payload) {
  const directory = dirname(FILE_PATH);
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  chmodSync(directory, 0o700);
  writeFileSync(FILE_PATH, payload, { mode: 0o600 });
  chmodSync(FILE_PATH, 0o600);
}

export function saveCredentials(credentials) {
  const payload = JSON.stringify(credentials, null, 2);
  const ring = keychain();

  if (ring && ring.write(payload)) {
    return ring.name;
  }

  writeFileStore(payload);
  return `${FILE_PATH} (readable only by you)`;
}

export function loadCredentials() {
  const ring = keychain();
  if (ring) {
    const stored = ring.read();
    if (stored) {
      try {
        return JSON.parse(stored);
      } catch {
        return null;
      }
    }
  }

  try {
    return JSON.parse(readFileSync(FILE_PATH, "utf8"));
  } catch {
    return null;
  }
}

export function clearCredentials() {
  const ring = keychain();
  if (ring) ring.clear();
  try {
    rmSync(FILE_PATH);
  } catch {
    // Nothing stored in a file. That is a fine outcome for a logout.
  }
}

export function storageDescription() {
  const ring = keychain();
  return ring ? ring.name : `${FILE_PATH}, mode 0600`;
}
