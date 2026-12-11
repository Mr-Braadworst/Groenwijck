const PBKDF2_PREFIX = 'pbkdf2';
const PBKDF2_ITERATIONS = 100_000;
const PBKDF2_KEY_BYTES = 32;
const TOKEN_TTL_MS = 30 * 60 * 1000;

const encoder = new TextEncoder();

function bytesToHex(bytes: Uint8Array): string {
  let hex = '';
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return hex;
}

function hexToBytes(hex: string): Uint8Array | null {
  if (!hex || hex.length % 2 !== 0 || !/^[a-f0-9]+$/i.test(hex)) {
    return null;
  }
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function base64UrlToBytes(str: string): Uint8Array | null {
  if (!str || !/^[A-Za-z0-9_-]+$/.test(str)) return null;
  const padded = str.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  try {
    const binary = atob(padded + '='.repeat(padLen));
    const out = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      out[i] = binary.charCodeAt(i);
    }
    return out;
  } catch {
    return null;
  }
}

export function constantTimeBytesEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

export async function sha256Bytes(value: string): Promise<Uint8Array> {
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(value));
  return new Uint8Array(digest);
}

export async function timingSafeStringEqualEdge(
  a: string,
  b: string
): Promise<boolean> {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const [digestA, digestB] = await Promise.all([
    sha256Bytes(a),
    sha256Bytes(b),
  ]);
  return constantTimeBytesEqual(digestA, digestB);
}

async function derivePbkdf2(
  plain: string,
  salt: Uint8Array,
  iterations: number
): Promise<Uint8Array> {
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    encoder.encode(plain),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const derived = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: salt as BufferSource,
      iterations,
      hash: 'SHA-256',
    },
    keyMaterial,
    PBKDF2_KEY_BYTES * 8
  );
  return new Uint8Array(derived);
}

/**
 * Hashes a secret using Web Crypto PBKDF2-HMAC-SHA256 (100,000 iterations, 16-byte random salt).
 * Format: pbkdf2$100000$<saltHex>$<hashHex>
 */
export async function hashSecretEdge(plain: string): Promise<string> {
  const salt = new Uint8Array(16);
  crypto.getRandomValues(salt);
  const derived = await derivePbkdf2(plain, salt, PBKDF2_ITERATIONS);
  return `${PBKDF2_PREFIX}$${PBKDF2_ITERATIONS}$${bytesToHex(salt)}$${bytesToHex(derived)}`;
}

/**
 * Verifies a plaintext secret against a PBKDF2 hash in constant time.
 */
export async function verifySecretEdge(
  plain: string,
  storedHash: string
): Promise<boolean> {
  if (typeof plain !== 'string' || typeof storedHash !== 'string') {
    return false;
  }
  const parts = storedHash.split('$');
  if (parts.length !== 4 || parts[0] !== PBKDF2_PREFIX) {
    return false;
  }
  const iterations = Number(parts[1]);
  if (
    !Number.isInteger(iterations) ||
    iterations < 10_000 ||
    iterations > 500_000
  ) {
    return false;
  }
  const salt = hexToBytes(parts[2]);
  const expected = hexToBytes(parts[3]);
  if (!salt || !expected || expected.length !== PBKDF2_KEY_BYTES) {
    return false;
  }
  const actual = await derivePbkdf2(plain, salt, iterations);
  return constantTimeBytesEqual(actual, expected);
}

export function isSupportedEdgeHash(value: string): boolean {
  return value.startsWith(`${PBKDF2_PREFIX}$`);
}

// Per-isolate CSPRNG fallback signing secret when no env secret is configured
let isolateFallbackSecret: string | null = null;
function getIsolateFallbackSecret(): string {
  if (!isolateFallbackSecret) {
    const bytes = new Uint8Array(32);
    crypto.getRandomValues(bytes);
    isolateFallbackSecret = bytesToHex(bytes);
  }
  return isolateFallbackSecret;
}

async function importHmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify']
  );
}

async function computeCredentialVersion(credentialSeed: string): Promise<string> {
  const digest = await sha256Bytes(`pv:${credentialSeed}`);
  return bytesToHex(digest).slice(0, 16);
}

/**
 * Stateless HMAC-SHA-256 signed Bearer token compatible across Cloudflare edge isolates.
 * Automatically invalidates if the admin password/hash changes or token expires.
 */
export async function createSignedAdminToken(params: {
  signingSecret?: string;
  credentialSeed: string;
  now?: number;
}): Promise<string> {
  const now = params.now ?? Date.now();
  const nonceBytes = new Uint8Array(16);
  crypto.getRandomValues(nonceBytes);
  const pv = await computeCredentialVersion(params.credentialSeed);
  const payload = JSON.stringify({
    exp: now + TOKEN_TTL_MS,
    n: bytesToHex(nonceBytes),
    pv,
  });
  const payloadB64 = bytesToBase64Url(encoder.encode(payload));
  const key = await importHmacKey(
    params.signingSecret || getIsolateFallbackSecret()
  );
  const sigBuf = await crypto.subtle.sign(
    'HMAC',
    key,
    encoder.encode(payloadB64)
  );
  const sigB64 = bytesToBase64Url(new Uint8Array(sigBuf));
  return `${payloadB64}.${sigB64}`;
}

export function extractBearerToken(authHeader: string | null): string | null {
  if (!authHeader || typeof authHeader !== 'string') return null;
  const match = /^Bearer\s+([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/i.exec(
    authHeader.trim()
  );
  return match ? match[1] : null;
}

export async function verifySignedAdminToken(params: {
  authHeader: string | null;
  signingSecret?: string;
  credentialSeed: string;
  revokedTokens?: Set<string>;
  now?: number;
}): Promise<boolean> {
  const token = extractBearerToken(params.authHeader);
  if (!token) return false;
  if (params.revokedTokens?.has(token)) return false;

  const dotIdx = token.indexOf('.');
  if (dotIdx <= 0) return false;
  const payloadB64 = token.slice(0, dotIdx);
  const sigB64 = token.slice(dotIdx + 1);
  const sigBytes = base64UrlToBytes(sigB64);
  if (!sigBytes) return false;

  const key = await importHmacKey(
    params.signingSecret || getIsolateFallbackSecret()
  );
  const validSig = await crypto.subtle.verify(
    'HMAC',
    key,
    sigBytes as BufferSource,
    encoder.encode(payloadB64)
  );
  if (!validSig) return false;

  const payloadBytes = base64UrlToBytes(payloadB64);
  if (!payloadBytes) return false;

  let parsed: { exp?: unknown; pv?: unknown };
  try {
    parsed = JSON.parse(new TextDecoder().decode(payloadBytes)) as {
      exp?: unknown;
      pv?: unknown;
    };
  } catch {
    return false;
  }

  const now = params.now ?? Date.now();
  if (typeof parsed.exp !== 'number' || parsed.exp <= now) {
    return false;
  }

  const expectedPv = await computeCredentialVersion(params.credentialSeed);
  return typeof parsed.pv === 'string' && parsed.pv === expectedPv;
}

/**
 * In-isolate sliding-window rate limiter with key cap.
 */
export class EdgeRateLimiter {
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
    this.maxKeys = options.maxKeys ?? 2000;
  }

  check(
    key: string,
    now: number = Date.now()
  ): { allowed: boolean; retryAfterSeconds: number } {
    const cutoff = now - this.windowMs;
    const recent = (this.buckets.get(key) ?? []).filter((ts) => ts > cutoff);

    if (recent.length >= this.maxRequests) {
      this.buckets.set(key, recent);
      const retryMs = Math.max(1000, recent[0] + this.windowMs - now);
      return {
        allowed: false,
        retryAfterSeconds: Math.ceil(retryMs / 1000),
      };
    }

    recent.push(now);
    this.buckets.set(key, recent);
    if (this.buckets.size > this.maxKeys) {
      const oldestKey = this.buckets.keys().next().value;
      if (oldestKey !== undefined) {
        this.buckets.delete(oldestKey);
      }
    }
    return { allowed: true, retryAfterSeconds: 0 };
  }

  reset(key: string): void {
    this.buckets.delete(key);
  }
}

export function isAllowedEdgeOrigin(request: Request): boolean {
  const secFetchSite = request.headers.get('sec-fetch-site');
  if (secFetchSite && secFetchSite.toLowerCase() === 'cross-site') {
    return false;
  }

  const origin = request.headers.get('origin');
  if (!origin) {
    return true;
  }

  let originHost: string;
  try {
    originHost = new URL(origin).host.toLowerCase();
  } catch {
    return false;
  }

  const allowedHosts = new Set<string>();
  const urlHost = new URL(request.url).host.toLowerCase();
  if (urlHost) allowedHosts.add(urlHost);

  const hostHeader = request.headers.get('host');
  if (hostHeader) allowedHosts.add(hostHeader.toLowerCase());

  return allowedHosts.has(originHost);
}

export function hasDangerousKeysEdge(value: unknown): boolean {
  if (!value || typeof value !== 'object') return false;
  if (Array.isArray(value)) {
    return value.some((item) => hasDangerousKeysEdge(item));
  }
  const obj = value as Record<string, unknown>;
  for (const key of Object.keys(obj)) {
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') {
      return true;
    }
    if (hasDangerousKeysEdge(obj[key])) {
      return true;
    }
  }
  return false;
}
