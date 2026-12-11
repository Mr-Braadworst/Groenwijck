import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import QRCode from 'qrcode';
import {
  AdminSessionManager,
  SlidingWindowRateLimiter,
  hasDangerousKeys,
  isAllowedRequestOrigin,
} from './server/security.ts';
import { ServerVaultStore } from './server/vaultStore.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export function createApp(options?: {
  store?: ServerVaultStore;
  unlockLimiter?: SlidingWindowRateLimiter;
  adminLoginLimiter?: SlidingWindowRateLimiter;
  sessions?: AdminSessionManager;
}) {
  const app = express();
  const store = options?.store ?? new ServerVaultStore();
  const sessions = options?.sessions ?? new AdminSessionManager();
  const unlockLimiter =
    options?.unlockLimiter ??
    new SlidingWindowRateLimiter({
      // Allows natural iPad tapping with unlimited total attempts while stopping automated rapid-fire scripts
      maxRequests: 12,
      windowMs: 20_000,
    });
  const adminLoginLimiter =
    options?.adminLoginLimiter ??
    new SlidingWindowRateLimiter({
      maxRequests: 5,
      windowMs: 60_000,
    });

  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  // Security headers (no X-Frame-Options so AI Studio iframe preview continues to work)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader(
      'Permissions-Policy',
      'camera=(), microphone=(), geolocation=(), payment=()'
    );
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    next();
  });

  // Defense-in-depth: never serve uploaded answer keys or private data directories
  app.use((req, res, next) => {
    const normalized = req.path.toLowerCase();
    if (
      normalized.startsWith('/assets/aistudio') ||
      normalized.startsWith('/.data') ||
      normalized.includes('antwoorden_groenwijck')
    ) {
      res.status(404).end();
      return;
    }
    next();
  });

  // Strict JSON parser with small body limit
  app.use(express.json({ limit: '32kb', strict: true }));

  // Clean JSON syntax error handling (never leak parser stack traces)
  app.use(
    (err: unknown, _req: Request, res: Response, next: NextFunction) => {
      if (err && typeof err === 'object' && 'status' in err) {
        res.status(400).json({ error: 'Ongeldig verzoek.' });
        return;
      }
      next(err);
    }
  );

  // Protect all /api/* responses from caching & validate origin / prototype pollution on mutations
  app.use('/api', (req, res, next) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.setHeader('Pragma', 'no-cache');

    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
      const originOk = isAllowedRequestOrigin({
        origin: req.headers.origin,
        host: req.headers.host,
        forwardedHost:
          typeof req.headers['x-forwarded-host'] === 'string'
            ? req.headers['x-forwarded-host']
            : undefined,
        secFetchSite:
          typeof req.headers['sec-fetch-site'] === 'string'
            ? req.headers['sec-fetch-site']
            : undefined,
      });

      if (!originOk) {
        res.status(403).json({ error: 'Verzoek vanaf deze herkomst geweigerd.' });
        return;
      }

      if (hasDangerousKeys(req.body)) {
        res.status(400).json({ error: 'Ongeldige invoerstructuur.' });
        return;
      }
    }

    next();
  });

  const getClientIp = (req: Request): string => {
    return req.ip || req.socket.remoteAddress || 'unknown';
  };

  const requireAdmin = (req: Request, res: Response, next: NextFunction) => {
    const authHeader = req.headers.authorization;
    if (!sessions.verifyAuthHeader(authHeader)) {
      res.status(401).json({ error: 'Beheertoegang vereist.' });
      return;
    }
    next();
  };

  // --- Public Vault API (never exposes PINs, passwords, or QR payloads) ---
  app.get('/api/vaults', (_req, res) => {
    res.json({
      vaults: store.getPublicVaults(),
      vaultsLocked: store.getVaultsLocked(),
    });
  });

  app.post('/api/vaults/:id/unlock', async (req, res) => {
    const vaultId = req.params.id;
    if (!/^kluis-0[1-8]$/.test(vaultId)) {
      res.status(404).json({ error: 'Kluis niet gevonden.' });
      return;
    }

    const rateKey = `${getClientIp(req)}:${vaultId}`;
    const rateCheck = unlockLimiter.check(rateKey);
    if (!rateCheck.allowed) {
      res.setHeader('Retry-After', String(rateCheck.retryAfterSeconds));
      res.status(429).json({
        unlocked: false,
        error: `Even wachten (${rateCheck.retryAfterSeconds}s) voordat je het opnieuw probeert.`,
      });
      return;
    }

    const body =
      req.body && typeof req.body === 'object'
        ? (req.body as { pin?: unknown; password?: unknown })
        : {};
    const result = store.verifyVaultUnlock(vaultId, body);

    if (!result.ok) {
      res.status(result.status).json({
        unlocked: false,
        vaultsLocked: result.vaultsLocked ?? false,
        error: result.error,
        wrongDigitIndices: result.wrongDigitIndices ?? [],
      });
      return;
    }

    // Generate QR image exclusively on the server after valid authentication
    try {
      const qrDataUrl = await QRCode.toDataURL(result.vault.qrValue, {
        width: 900,
        margin: 2,
        errorCorrectionLevel: result.vault.qrErrorCorrection,
        color: {
          dark: '#14181F',
          light: '#FFFFFF',
        },
      });

      unlockLimiter.reset(rateKey);
      res.json({
        unlocked: true,
        vaultId: result.vault.id,
        qrDataUrl,
        qrErrorCorrection: result.vault.qrErrorCorrection,
      });
    } catch {
      res.status(500).json({
        unlocked: false,
        error: 'QR-code kon niet worden aangemaakt.',
      });
    }
  });

  // --- Admin Auth API ---
  app.get('/api/admin/status', (_req, res) => {
    res.json(store.getAdminStatus());
  });

  app.post('/api/admin/setup', (req, res) => {
    const rateKey = `setup:${getClientIp(req)}`;
    const rateCheck = adminLoginLimiter.check(rateKey);
    if (!rateCheck.allowed) {
      res.setHeader('Retry-After', String(rateCheck.retryAfterSeconds));
      res.status(429).json({
        error: `Te veel pogingen. Wacht ${rateCheck.retryAfterSeconds} seconden.`,
      });
      return;
    }

    const password =
      req.body && typeof req.body === 'object'
        ? (req.body as { password?: unknown }).password
        : '';

    const claimed = store.claimInitialAdminPassword(
      typeof password === 'string' ? password : ''
    );
    if (!claimed.ok) {
      res.status(claimed.status).json({ error: claimed.error });
      return;
    }

    const token = sessions.createSession();
    res.status(201).json({ token, status: store.getAdminStatus() });
  });

  app.post('/api/admin/login', (req, res) => {
    const rateKey = `login:${getClientIp(req)}`;
    const rateCheck = adminLoginLimiter.check(rateKey);
    if (!rateCheck.allowed) {
      res.setHeader('Retry-After', String(rateCheck.retryAfterSeconds));
      res.status(429).json({
        error: `Te veel inlogpogingen. Wacht ${rateCheck.retryAfterSeconds} seconden.`,
      });
      return;
    }

    const status = store.getAdminStatus();
    if (!status.configured) {
      res.status(409).json({
        error: 'Stel eerst een beheerwachtwoord in.',
      });
      return;
    }

    const password =
      req.body && typeof req.body === 'object'
        ? (req.body as { password?: unknown }).password
        : '';

    if (typeof password !== 'string' || !store.verifyAdminPassword(password)) {
      res.status(401).json({
        error: 'Onjuist beheerwachtwoord. Probeer opnieuw.',
      });
      return;
    }

    adminLoginLimiter.reset(rateKey);
    const token = sessions.createSession();
    res.json({ token, status });
  });

  app.post('/api/admin/logout', (req, res) => {
    sessions.revokeAuthHeader(req.headers.authorization);
    res.json({ ok: true });
  });

  // --- Protected Admin Vault Management API ---
  app.get('/api/admin/vaults', requireAdmin, (_req, res) => {
    res.json({
      vaults: store.getAdminVaults(),
      adminStatus: store.getAdminStatus(),
      vaultsLocked: store.getVaultsLocked(),
    });
  });

  app.put('/api/admin/lock-all', requireAdmin, (req, res) => {
    const locked =
      req.body && typeof req.body === 'object'
        ? (req.body as { locked?: unknown }).locked
        : undefined;
    if (typeof locked !== 'boolean') {
      res.status(400).json({ error: 'Ongeldige vergrendelingsstatus.' });
      return;
    }
    const nextLocked = store.setVaultsLocked(locked);
    res.json({ vaultsLocked: nextLocked });
  });

  app.put('/api/admin/vaults/:id', requireAdmin, (req, res) => {
    const vaultId = req.params.id;
    if (!/^kluis-0[1-8]$/.test(vaultId)) {
      res.status(404).json({ error: 'Kluis niet gevonden.' });
      return;
    }

    const body =
      req.body && typeof req.body === 'object' ? req.body : {};
    const result = store.updateVault(vaultId, body);
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }

    res.json({
      vault: result.vault,
      vaults: store.getAdminVaults(),
      publicVaults: store.getPublicVaults(),
    });
  });

  app.put('/api/admin/qr-error-correction', requireAdmin, (req, res) => {
    const level =
      req.body && typeof req.body === 'object'
        ? (req.body as { level?: unknown }).level
        : undefined;
    if (!store.applyQrErrorCorrectionAll(level)) {
      res.status(400).json({ error: 'Ongeldige foutmarge.' });
      return;
    }

    res.json({
      vaults: store.getAdminVaults(),
      publicVaults: store.getPublicVaults(),
    });
  });

  app.put('/api/admin/password', requireAdmin, (req, res) => {
    const body =
      req.body && typeof req.body === 'object'
        ? (req.body as { currentPassword?: unknown; newPassword?: unknown })
        : {};
    const result = store.changeAdminPassword(
      typeof body.currentPassword === 'string' ? body.currentPassword : '',
      typeof body.newPassword === 'string' ? body.newPassword : ''
    );

    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }

    // Revoke all older sessions and issue a fresh token for this admin
    sessions.revokeAll();
    const token = sessions.createSession();
    res.json({ token, status: store.getAdminStatus() });
  });

  app.get('/api/admin/password-hash', requireAdmin, (_req, res) => {
    const hash = store.getClaimedAdminPasswordHash();
    if (!hash) {
      res.status(404).json({ error: 'Geen lokale wachtwoord-hash beschikbaar.' });
      return;
    }
    res.json({ hash });
  });

  app.post('/api/admin/reset', requireAdmin, (_req, res) => {
    store.resetVaultDefaults();
    res.json({
      vaults: store.getAdminVaults(),
      publicVaults: store.getPublicVaults(),
    });
  });

  // Catch-all for unknown /api routes
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Eindpunt niet gevonden.' });
  });

  return app;
}

async function startServer() {
  const app = createApp();
  const httpServer = http.createServer(app);
  const port = Number(process.env.PORT) || 3000;
  const distDir = path.resolve(__dirname, 'dist');
  const hasBuiltDist = fs.existsSync(path.join(distDir, 'index.html'));
  const useDevVite =
    process.env.NODE_ENV === 'development' ||
    (process.env.NODE_ENV !== 'production' && !hasBuiltDist);

  if (useDevVite) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(port, '0.0.0.0', () => {
    console.log(`Kluiswand server actief op http://0.0.0.0:${port}`);
  });
}

function isExecutedDirectly(): boolean {
  if (!process.argv[1]) return false;
  try {
    return fs.realpathSync(process.argv[1]) === fs.realpathSync(__filename);
  } catch {
    return path.resolve(process.argv[1]) === path.resolve(__filename);
  }
}

if (isExecutedDirectly()) {
  startServer().catch((err) => {
    console.error('Server kon niet starten:', err);
    process.exit(1);
  });
}
