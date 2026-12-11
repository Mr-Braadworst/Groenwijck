import crypto from 'node:crypto';

const SCRYPT_PREFIX = 'scrypt';
const SCRYPT_KEY_LENGTH = 64;
const SCRYPT_OPTIONS: crypto.ScryptOptions = {
  N: 16384,
  r: 8,
  p: 1,
};

/**
 * Hashes a password/secret with Node's built-in scrypt and a 16-byte random salt.
 */
export function hashSecret(plain: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(
    plain,
    salt,
    SCRYPT_KEY_LENGTH,
    SCRYPT_OPTIONS
  );
  return `${SCRYPT_PREFIX}$${salt}$${derived.toString('hex')}`;
}

/**
 * Verifies a plaintext secret against an scrypt or pbkdf2 hash using constant-time comparison.
 */
export function verifySecret(plain: string, storedHash: string): boolean {
  if (typeof plain !== 'string' || typeof storedHash !== 'string') {
    return false;
  }
  const parts = storedHash.split('$');
  if (parts.length === 3 && parts[0] === SCRYPT_PREFIX) {
    const [, salt, hashHex] = parts;
    if (!salt || !hashHex || !/^[a-f0-9]+$/i.test(hashHex)) {
      return false;
    }

    const expected = Buffer.from(hashHex, 'hex');
    if (expected.length !== SCRYPT_KEY_LENGTH) {
      return false;
    }

    const actual = crypto.scryptSync(
      plain,
      salt,
      SCRYPT_KEY_LENGTH,
      SCRYPT_OPTIONS
    );
    return crypto.timingSafeEqual(actual, expected);
  }

  if (parts.length === 4 && parts[0] === 'pbkdf2') {
    const iterations = Number(parts[1]);
    const saltHex = parts[2];
    const hashHex = parts[3];
    if (
      !Number.isInteger(iterations) ||
      iterations < 10_000 ||
      iterations > 500_000 ||
      !saltHex ||
      !hashHex ||
      !/^[a-f0-9]+$/i.test(saltHex) ||
      !/^[a-f0-9]+$/i.test(hashHex)
    ) {
      return false;
    }
    const salt = Buffer.from(saltHex, 'hex');
    const expected = Buffer.from(hashHex, 'hex');
    if (expected.length !== 32) {
      return false;
    }
    const actual = crypto.pbkdf2Sync(plain, salt, iterations, 32, 'sha256');
    return crypto.timingSafeEqual(actual, expected);
  }

  return false;
}

/**
 * Constant-time string comparison via SHA-256 digests so string length differences
 * do not leak timing information.
 */
export function timingSafeStringEqual(a: string, b: string): boolean {
  if (typeof a !== 'string' || typeof b !== 'string') {
    return false;
  }
  const digestA = crypto.createHash('sha256').update(a, 'utf8').digest();
  const digestB = crypto.createHash('sha256').update(b, 'utf8').digest();
  return crypto.timingSafeEqual(digestA, digestB);
}

/**
 * Sliding-window in-memory rate limiter with a hard key cap to prevent memory exhaustion.
 */
export class SlidingWindowRateLimiter {
  private readonly maxRequests: number;
  private readonly windowMs: number;
  private readonly maxKeys: number;
  private readonly buckets = new Map<string, number[]>();

  constructor(options: {
    maxRequests: number;
    windowMs: number;
    maxKeys?: number;
  }) {
    this.maxRequests = options.maxRequests;
    this.windowMs = options.windowMs;
    this.maxKeys = options.maxKeys ?? 5000;
  }

  check(key: string, now: number = Date.now()): {
    allowed: boolean;
    retryAfterSeconds: number;
  } {
    const cutoff = now - this.windowMs;
    const existing = this.buckets.get(key) ?? [];
    const recent = existing.filter((ts) => ts > cutoff);

    if (recent.length >= this.maxRequests) {
      this.buckets.set(key, recent);
      const oldest = recent[0];
      const retryMs = Math.max(1000, oldest + this.windowMs - now);
      return {
        allowed: false,
        retryAfterSeconds: Math.ceil(retryMs / 1000),
      };
    }

    recent.push(now);
    this.buckets.set(key, recent);
    this.pruneIfNeeded(now);

    return {
      allowed: true,
      retryAfterSeconds: 0,
    };
  }

  reset(key: string): void {
    this.buckets.delete(key);
  }

  private pruneIfNeeded(now: number): void {
    if (this.buckets.size <= this.maxKeys) return;
    const cutoff = now - this.windowMs;
    for (const [key, timestamps] of this.buckets.entries()) {
      const recent = timestamps.filter((ts) => ts > cutoff);
      if (recent.length === 0) {
        this.buckets.delete(key);
      } else {
        this.buckets.set(key, recent);
      }
      if (this.buckets.size <= this.maxKeys) break;
    }
    // If still over cap, evict oldest entries
    while (this.buckets.size > this.maxKeys) {
      const oldestKey = this.buckets.keys().next().value;
      if (oldestKey === undefined) break;
      this.buckets.delete(oldestKey);
    }
  }
}

/**
 * High-entropy in-memory Bearer token session store.
 * Tokens are stored hashed (SHA-256) so raw tokens are never kept in memory tables.
 */
export class AdminSessionManager {
  private readonly ttlMs: number;
  private readonly maxSessions: number;
  private readonly sessions = new Map<string, { expiresAt: number }>();

  constructor(options?: { ttlMs?: number; maxSessions?: number }) {
    this.ttlMs = options?.ttlMs ?? 30 * 60 * 1000;
    this.maxSessions = options?.maxSessions ?? 25;
  }

  private static hashToken(token: string): string {
    return crypto.createHash('sha256').update(token, 'utf8').digest('hex');
  }

  private static extractBearer(authHeader: string | undefined): string | null {
    if (!authHeader || typeof authHeader !== 'string') return null;
    const match = /^Bearer\s+([a-f0-9]{64})$/i.exec(authHeader.trim());
    return match ? match[1] : null;
  }

  createSession(now: number = Date.now()): string {
    this.pruneExpired(now);
    while (this.sessions.size >= this.maxSessions) {
      const oldestKey = this.sessions.keys().next().value;
      if (oldestKey === undefined) break;
      this.sessions.delete(oldestKey);
    }
    const token = crypto.randomBytes(32).toString('hex');
    const tokenHash = AdminSessionManager.hashToken(token);
    this.sessions.set(tokenHash, { expiresAt: now + this.ttlMs });
    return token;
  }

  verifyAuthHeader(
    authHeader: string | undefined,
    now: number = Date.now()
  ): boolean {
    const token = AdminSessionManager.extractBearer(authHeader);
    if (!token) return false;
    const tokenHash = AdminSessionManager.hashToken(token);
    const session = this.sessions.get(tokenHash);
    if (!session) return false;
    if (session.expiresAt <= now) {
      this.sessions.delete(tokenHash);
      return false;
    }
    // Sliding expiration
    session.expiresAt = now + this.ttlMs;
    return true;
  }

  revokeAuthHeader(authHeader: string | undefined): void {
    const token = AdminSessionManager.extractBearer(authHeader);
    if (!token) return;
    this.sessions.delete(AdminSessionManager.hashToken(token));
  }

  revokeAll(): void {
    this.sessions.clear();
  }

  private pruneExpired(now: number): void {
    for (const [hash, session] of this.sessions.entries()) {
      if (session.expiresAt <= now) {
        this.sessions.delete(hash);
      }
    }
  }
}

/**
 * Checks that cross-origin state-changing requests are blocked while allowing
 * normal same-origin browser requests (including inside AI Studio proxy/iframe).
 */
export function isAllowedRequestOrigin(params: {
  origin?: string;
  host?: string;
  forwardedHost?: string;
  secFetchSite?: string;
}): boolean {
  const { origin, host, forwardedHost, secFetchSite } = params;

  if (secFetchSite && secFetchSite.toLowerCase() === 'cross-site') {
    return false;
  }

  if (!origin) {
    return true;
  }

  let parsedOriginHost: string;
  try {
    parsedOriginHost = new URL(origin).host.toLowerCase();
  } catch {
    return false;
  }

  const allowedHosts = new Set<string>();
  if (host) allowedHosts.add(host.toLowerCase());
  if (forwardedHost) {
    for (const part of forwardedHost.split(',')) {
      const cleaned = part.trim().toLowerCase();
      if (cleaned) allowedHosts.add(cleaned);
    }
  }

  return allowedHosts.has(parsedOriginHost);
}

/**
 * Rejects plain objects containing dangerous prototype-pollution keys.
 */
export function hasDangerousKeys(value: unknown): boolean {
  if (!value || typeof value !== 'object') return false;
  if (Array.isArray(value)) {
    return value.some((item) => hasDangerousKeys(item));
  }
  const obj = value as Record<string, unknown>;
  for (const key of Object.keys(obj)) {
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') {
      return true;
    }
    if (hasDangerousKeys(obj[key])) {
      return true;
    }
  }
  return false;
}
