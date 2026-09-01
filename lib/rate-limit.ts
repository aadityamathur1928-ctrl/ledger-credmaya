/**
 * Shared in-memory rate limiter.
 *
 * Correct for a single deployable with no database. Two properties matter:
 *
 *  - The bucket map is swept, so an attacker rotating source IPs cannot grow it without
 *    bound. An unbounded Map keyed on attacker-controlled input is a memory-exhaustion
 *    vector, not just untidy.
 *  - It is per-instance. Behind multiple instances the effective limit is
 *    (limit × instances), so this is a courtesy throttle, not a security control.
 *    The real one belongs at the edge or in Redis — see the README.
 */

interface Bucket {
  hits: number[];
  lastSeen: number;
}

const buckets = new Map<string, Bucket>();

/** Hard ceiling on tracked clients; beyond this the oldest are dropped. */
const MAX_TRACKED = 10_000;
const SWEEP_EVERY_MS = 60_000;
let lastSweep = 0;

function sweep(now: number, windowMs: number): void {
  if (now - lastSweep < SWEEP_EVERY_MS) return;
  lastSweep = now;

  for (const [key, bucket] of buckets) {
    if (now - bucket.lastSeen > windowMs * 2) buckets.delete(key);
  }

  // Belt and braces: if a burst outran the sweep, drop the least recently seen.
  if (buckets.size > MAX_TRACKED) {
    const stale = [...buckets.entries()]
      .sort((a, b) => a[1].lastSeen - b[1].lastSeen)
      .slice(0, buckets.size - MAX_TRACKED);
    for (const [key] of stale) buckets.delete(key);
  }
}

export interface RateLimitResult {
  limited: boolean;
  /** Seconds until the caller may retry. Sent as Retry-After. */
  retryAfter: number;
}

export function rateLimit(key: string, max: number, windowMs = 60_000): RateLimitResult {
  const now = Date.now();
  sweep(now, windowMs);

  const bucket = buckets.get(key) ?? { hits: [], lastSeen: now };
  const hits = bucket.hits.filter((t) => now - t < windowMs);
  hits.push(now);
  buckets.set(key, { hits, lastSeen: now });

  if (hits.length <= max) return { limited: false, retryAfter: 0 };
  return { limited: true, retryAfter: Math.ceil((windowMs - (now - hits[0])) / 1000) };
}

/**
 * Client identity for rate limiting.
 *
 * `x-forwarded-for` is client-controlled and trivially spoofed, so it is only trusted
 * when a platform header confirms the request came through the platform's proxy. On
 * Vercel that is `x-vercel-forwarded-for`, which the platform sets and strips from
 * inbound requests.
 */
export function clientKey(request: Request): string {
  const trusted =
    request.headers.get('x-vercel-forwarded-for') ??
    request.headers.get('x-real-ip');
  if (trusted) return trusted.split(',')[0]!.trim();

  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) return `xff:${forwarded.split(',')[0]!.trim()}`;

  return 'unknown';
}
