/**
 * AES-256-GCM encryption for stored Google OAuth refresh tokens at rest.
 *
 * Pattern taken from the Website Operations Center (lib/crypto.ts), written
 * fresh for NewsPulse — same format, `iv:ciphertext:authTag` (all base64),
 * fresh random 12-byte IV per value.
 *
 * Key format: ENCRYPTION_KEY is a base64-encoded 32-byte key. Generate one
 * with `openssl rand -base64 32`. (A 64-hex-char key is also accepted, for
 * compatibility with the WOC convention.) If the key is missing or
 * malformed, encryption refuses loudly instead of storing plaintext.
 * Rotating the key makes previously stored values unreadable by design.
 */
import { createCipheriv, createDecipheriv, randomBytes } from "crypto";

function getKey(): Buffer {
  const raw = process.env.ENCRYPTION_KEY;
  if (!raw) {
    throw new Error(
      "ENCRYPTION_KEY is not set. Generate one with `openssl rand -base64 32` and add it to .env.local. Refusing to store credentials unencrypted.",
    );
  }
  if (/^[0-9a-fA-F]{64}$/.test(raw)) return Buffer.from(raw, "hex");
  const decoded = Buffer.from(raw, "base64");
  if (decoded.length !== 32) {
    throw new Error("ENCRYPTION_KEY must decode to 32 bytes (base64 from `openssl rand -base64 32`, or 64 hex chars).");
  }
  return decoded;
}

export function encryptSecret(plaintext: string): string {
  const key = getKey();
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString("base64")}:${ciphertext.toString("base64")}:${tag.toString("base64")}`;
}

export function decryptSecret(payload: string): string {
  const key = getKey();
  const parts = payload.split(":");
  if (parts.length !== 3) throw new Error("Malformed encrypted value.");
  const [ivB64, ctB64, tagB64] = parts;
  const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(ivB64, "base64"));
  decipher.setAuthTag(Buffer.from(tagB64, "base64"));
  const plaintext = Buffer.concat([
    decipher.update(Buffer.from(ctB64, "base64")),
    decipher.final(),
  ]);
  return plaintext.toString("utf8");
}

/** True when the encryption key is present and well-formed. */
export function encryptionReady(): boolean {
  try {
    getKey();
    return true;
  } catch {
    return false;
  }
}
