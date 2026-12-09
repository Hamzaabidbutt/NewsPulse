import { compare, hash } from "bcryptjs";

/** bcrypt with a cost factor of 12 — slow enough to resist offline guessing, fast enough for login. */
const SALT_ROUNDS = 12;

export async function hashPassword(plaintext: string): Promise<string> {
  return hash(plaintext, SALT_ROUNDS);
}

export async function verifyPassword(plaintext: string, hashed: string): Promise<boolean> {
  if (!hashed) return false;
  return compare(plaintext, hashed);
}

/** Minimum password policy for new accounts (enforced at creation, not login). */
export function passwordPolicyError(password: string): string | null {
  if (password.length < 10) return "Password must be at least 10 characters.";
  if (!/[A-Z]/.test(password)) return "Password must contain an uppercase letter.";
  if (!/[a-z]/.test(password)) return "Password must contain a lowercase letter.";
  if (!/[0-9]/.test(password)) return "Password must contain a number.";
  return null;
}
