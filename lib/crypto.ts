import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

/**
 * Token material and the hashing used before anything touches the database.
 *
 * Frontier stores hashes, never the tokens themselves. A stolen database dump
 * cannot be replayed against the proxy, and a support engineer reading a row
 * cannot impersonate a user.
 */

/** URL-safe random string. 32 bytes of entropy by default. */
export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString("base64url");
}

export function sha256Hex(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

export function sha256Base64Url(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("base64url");
}

/** Constant time comparison for anything secret. */
export function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a, "utf8");
  const right = Buffer.from(b, "utf8");
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

/**
 * PKCE S256 check, per RFC 7636.
 * Frontier only accepts S256. The plain method is not supported on purpose.
 */
export function verifyPkceS256(verifier: string, challenge: string): boolean {
  if (verifier.length < 43 || verifier.length > 128) return false;
  if (!/^[A-Za-z0-9\-._~]+$/.test(verifier)) return false;
  return safeEqual(sha256Base64Url(verifier), challenge);
}

/**
 * Human-readable device code, in the shape XXXX-XXXX.
 * The alphabet leaves out characters that are easy to misread out loud
 * or to mistype: 0, O, 1, I, L, U, and V.
 */
const USER_CODE_ALPHABET = "ABCDEFGHJKMNPQRSTWXYZ23456789";

export function generateUserCode(): string {
  const bytes = randomBytes(8);
  let code = "";
  for (let i = 0; i < 8; i += 1) {
    code += USER_CODE_ALPHABET[bytes[i] % USER_CODE_ALPHABET.length];
    if (i === 3) code += "-";
  }
  return code;
}

/** Accepts a user code with or without its dash, in any case. */
export function normalizeUserCode(input: string): string {
  const stripped = input.toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (stripped.length !== 8) return "";
  return `${stripped.slice(0, 4)}-${stripped.slice(4)}`;
}
