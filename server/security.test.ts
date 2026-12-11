import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { createApp } from '../server';
import {
  AdminSessionManager,
  SlidingWindowRateLimiter,
  hasDangerousKeys,
  hashSecret,
  isAllowedRequestOrigin,
  timingSafeStringEqual,
  verifySecret,
} from './security';
import { ServerVaultStore } from './vaultStore';

async function withTestServer(
  run: (baseUrl: string) => Promise<void>,
  options?: { unlockMax?: number }
) {
  const store = new ServerVaultStore({ persistPath: null });
  const app = createApp({
    store,
    unlockLimiter: new SlidingWindowRateLimiter({
      maxRequests: options?.unlockMax ?? 12,
      windowMs: 20_000,
    }),
    adminLoginLimiter: new SlidingWindowRateLimiter({
      maxRequests: 5,
      windowMs: 60_000,
    }),
    sessions: new AdminSessionManager(),
  });

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    await run(baseUrl);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

test('security primitives: scrypt hashing, timing-safe equal, origin checks, and prototype-pollution guard', () => {
  const hashed = hashSecret('SterkWachtwoord!99');
  assert.ok(hashed.startsWith('scrypt$'));
  assert.equal(verifySecret('SterkWachtwoord!99', hashed), true);
  assert.equal(verifySecret('FoutWachtwoord', hashed), false);
  assert.equal(verifySecret('SterkWachtwoord!99', 'not-a-hash'), false);

  assert.equal(timingSafeStringEqual('3321', '3321'), true);
  assert.equal(timingSafeStringEqual('3321', '332'), false);

  assert.equal(
    isAllowedRequestOrigin({
      origin: 'https://evil.example',
      host: 'localhost:3000',
    }),
    false
  );
  assert.equal(
    isAllowedRequestOrigin({
      origin: 'http://localhost:3000',
      host: 'localhost:3000',
    }),
    true
  );
  assert.equal(
    isAllowedRequestOrigin({
      secFetchSite: 'cross-site',
      host: 'localhost:3000',
    }),
    false
  );

  assert.equal(hasDangerousKeys(JSON.parse('{"__proto__":{"admin":true}}')), true);
  assert.equal(hasDangerousKeys({ pin: '3321' }), false);
});

test('public API never exposes PINs, passwords, or QR payloads, and blocks exposed answer PDF path', async () => {
  await withTestServer(async (baseUrl) => {
    const res = await fetch(`${baseUrl}/api/vaults`);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    assert.match(res.headers.get('cache-control') ?? '', /no-store/);
    const rawText = await res.text();
    assert.equal(rawText.includes('3321'), false);
    assert.equal(rawText.includes('Harold_Groenwijk_V2'), false);
    assert.equal(rawText.includes('passwordHash'), false);

    // Defense-in-depth check against answer PDF path
    const pdfRes = await fetch(
      `${baseUrl}/assets/aistudio/Antwoorden_Groenwijck_v3_887bf423.pdf`
    );
    assert.equal(pdfRes.status, 404);
  });
});

test('unlock endpoint verifies PIN server-side, returns per-digit feedback, rate-limits bursts, and generates QR only on valid PIN', async () => {
  await withTestServer(
    async (baseUrl) => {
      // Wrong PIN returns per-digit indices without QR
      const wrongRes = await fetch(`${baseUrl}/api/vaults/kluis-01/unlock`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin: '3524' }),
      });
      assert.equal(wrongRes.status, 200);
      const wrongData = (await wrongRes.json()) as {
        unlocked: boolean;
        wrongDigitIndices: number[];
        qrDataUrl?: string;
      };
      assert.equal(wrongData.unlocked, false);
      assert.deepEqual(wrongData.wrongDigitIndices, [1, 3]);
      assert.equal(wrongData.qrDataUrl, undefined);

      // Burst attempts trigger 429 rate limit
      await fetch(`${baseUrl}/api/vaults/kluis-01/unlock`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin: '0000' }),
      });
      await fetch(`${baseUrl}/api/vaults/kluis-01/unlock`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin: '1111' }),
      });
      const limitedRes = await fetch(`${baseUrl}/api/vaults/kluis-01/unlock`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin: '2222' }),
      });
      assert.equal(limitedRes.status, 429);

      // Different vault with correct PIN succeeds and returns PNG data URL
      const okRes = await fetch(`${baseUrl}/api/vaults/kluis-02/unlock`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin: '4181' }),
      });
      assert.equal(okRes.status, 200);
      const okData = (await okRes.json()) as {
        unlocked: boolean;
        qrDataUrl: string;
        qrErrorCorrection: string;
      };
      assert.equal(okData.unlocked, true);
      assert.match(okData.qrDataUrl, /^data:image\/png;base64,/);
      assert.equal(okData.qrErrorCorrection, 'H');
    },
    { unlockMax: 3 }
  );
});

test('admin routes reject unauthenticated access, lock one-time setup, enforce CSRF origin checks, and revoke tokens on logout', async () => {
  const prevEnvPwd = process.env.ADMIN_PASSWORD;
  delete process.env.ADMIN_PASSWORD;

  try {
    await withTestServer(async (baseUrl) => {
      // Unauthenticated requests to protected admin routes must fail with 401
      const unauthGet = await fetch(`${baseUrl}/api/admin/vaults`);
      assert.equal(unauthGet.status, 401);

      const unauthPut = await fetch(`${baseUrl}/api/admin/vaults/kluis-01`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ownerName: 'Hacked', pin: '0000', qrValue: 'x' }),
      });
      assert.equal(unauthPut.status, 401);

      // Cross-origin POST must be blocked with 403
      const csrfRes = await fetch(`${baseUrl}/api/admin/setup`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'https://attacker.example',
        },
        body: JSON.stringify({ password: 'DocentPassword123' }),
      });
      assert.equal(csrfRes.status, 403);

      // First-run setup claims admin password once
      const setupRes = await fetch(`${baseUrl}/api/admin/setup`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: 'DocentPassword123' }),
      });
      assert.equal(setupRes.status, 201);
      const { token } = (await setupRes.json()) as { token: string };
      assert.match(token, /^[a-f0-9]{64}$/);

      // Second setup attempt must be locked with 409
      const secondSetup = await fetch(`${baseUrl}/api/admin/setup`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: 'Overgenomen123' }),
      });
      assert.equal(secondSetup.status, 409);

      // Authenticated admin can load & update a password-protected vault
      const authGet = await fetch(`${baseUrl}/api/admin/vaults`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      assert.equal(authGet.status, 200);

      // Prototype-pollution payload must be rejected with 400
      const protoRes = await fetch(`${baseUrl}/api/admin/vaults/kluis-01`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: '{"__proto__":{"polluted":true},"ownerName":"Harold"}',
      });
      assert.equal(protoRes.status, 400);

      // Logout revokes token immediately
      const logoutRes = await fetch(`${baseUrl}/api/admin/logout`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      assert.equal(logoutRes.status, 200);

      const afterLogout = await fetch(`${baseUrl}/api/admin/vaults`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      assert.equal(afterLogout.status, 401);
    });
  } finally {
    if (prevEnvPwd !== undefined) {
      process.env.ADMIN_PASSWORD = prevEnvPwd;
    }
  }
});
