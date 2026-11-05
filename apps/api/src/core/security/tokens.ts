import { createHash, createHmac, randomBytes } from "node:crypto";

/** 256-bit random token for cookies. Only its hash is stored, so a database leak can't be replayed. */
export function newToken(): string {
  return randomBytes(32).toString("base64url");
}

/**
 * Keyed hash of a token (HMAC-SHA256 with the server secret). Even with a copy of the database,
 * an attacker can't check guessed tokens without the secret.
 */
export function hashToken(token: string, secret: string): string {
  return createHmac("sha256", secret).update(token).digest("base64url");
}

export function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}
