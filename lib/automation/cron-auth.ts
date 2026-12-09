/**
 * Cron authentication — shared by GET /api/cron/daily and by the
 * automation run route (so an external scheduler holding the secret can
 * trigger a run without a browser session).
 *
 * Vercel sends the secret as `Authorization: Bearer <CRON_SECRET>`.
 * `x-cron-secret: <CRON_SECRET>` is also accepted for manual curl
 * testing. Missing CRON_SECRET env (misconfigured deploy) or a
 * missing/wrong secret -> not authorized. Comparison is
 * timing-safe-ish (length-checked, char-by-char) so a wrong secret
 * does not leak its length via timing.
 */

export function secretsEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** True when the request carries the configured CRON_SECRET. */
export function isCronAuthorized(req: Request, secret = process.env.CRON_SECRET ?? ""): boolean {
  if (!secret) return false;
  const auth = req.headers.get("authorization") ?? "";
  if (auth.startsWith("Bearer ")) {
    const token = auth.slice("Bearer ".length).trim();
    if (token && secretsEqual(token, secret)) return true;
  }
  const headerSecret = req.headers.get("x-cron-secret") ?? "";
  if (headerSecret && secretsEqual(headerSecret, secret)) return true;
  return false;
}
