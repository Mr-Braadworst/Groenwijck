import QRCode from 'qrcode';
import {
  DEFAULT_SERVER_VAULTS,
  cloneDefaultVaults,
  toAdminVault,
  toPublicVault,
  type ServerVaultRecord,
} from '../shared/defaultVaults.ts';
import type {
  AdminAuthStatus,
  QrErrorCorrectionLevel,
  VaultAuthType,
  VaultColor,
  VaultUpdateInput,
} from '../src/types/vault.ts';
import {
  MAX_PASSWORD_LENGTH,
  MIN_ADMIN_PASSWORD_LENGTH,
  MIN_PASSWORD_LENGTH,
  PIN_LENGTH,
  formatWrongDigitsSummary,
  getWrongDigitIndices,
  isValidAuthType,
  isValidPassword,
  isValidPin,
  isValidQrErrorCorrection,
  isValidVaultColor,
} from '../src/utils/vaultLogic.ts';
import {
  EdgeRateLimiter,
  createSignedAdminToken,
  extractBearerToken,
  hasDangerousKeysEdge,
  hashSecretEdge,
  isAllowedEdgeOrigin,
  isSupportedEdgeHash,
  timingSafeStringEqualEdge,
  verifySecretEdge,
  verifySignedAdminToken,
} from './edgeCrypto.ts';
import type { CloudflareEnv } from './types.ts';

const KV_STATE_KEY = 'kluiswand:state:v1';
const MAX_JSON_BODY_BYTES = 32 * 1024;

interface PersistedEdgeState {
  version: number;
  adminPasswordHash: string | null;
  vaultsLocked: boolean;
  vaults: ServerVaultRecord[];
}

// In-isolate fallback state when VAULTS_KV is not configured
let isolateState: PersistedEdgeState | null = null;
const revokedTokens = new Set<string>();

const unlockLimiter = new EdgeRateLimiter({
  maxRequests: 12,
  windowMs: 20_000,
});
const adminLoginLimiter = new EdgeRateLimiter({
  maxRequests: 5,
  windowMs: 60_000,
});

function utf8ToBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

async function generateQrSvgDataUrl(
  qrValue: string,
  errorCorrectionLevel: QrErrorCorrectionLevel
): Promise<string> {
  const svg = await QRCode.toString(qrValue, {
    type: 'svg',
    width: 900,
    margin: 2,
    errorCorrectionLevel,
    color: {
      dark: '#14181F',
      light: '#FFFFFF',
    },
  });
  return `data:image/svg+xml;base64,${utf8ToBase64(svg)}`;
}

function sanitizePersistedState(
  raw: Partial<PersistedEdgeState> | null | undefined
): PersistedEdgeState {
  const adminPasswordHash =
    typeof raw?.adminPasswordHash === 'string' &&
    isSupportedEdgeHash(raw.adminPasswordHash)
      ? raw.adminPasswordHash
      : null;

  const vaultsLocked = Boolean(raw?.vaultsLocked);

  if (!Array.isArray(raw?.vaults) || raw.vaults.length !== 8) {
    return {
      version: 1,
      adminPasswordHash,
      vaultsLocked,
      vaults: cloneDefaultVaults(),
    };
  }

  const vaults = DEFAULT_SERVER_VAULTS.map((fallback, idx) => {
    const item = raw.vaults?.[idx] as Partial<ServerVaultRecord> | undefined;
    if (
      !item ||
      typeof item.ownerName !== 'string' ||
      typeof item.qrValue !== 'string'
    ) {
      return {
        ...fallback,
        questions: [...fallback.questions],
        digitQuestionMap: fallback.digitQuestionMap
          ? ([...fallback.digitQuestionMap] as [number, number, number, number])
          : undefined,
      };
    }

    const passwordHash =
      typeof item.passwordHash === 'string' &&
      isSupportedEdgeHash(item.passwordHash)
        ? item.passwordHash
        : '';
    const authType: VaultAuthType =
      item.authType === 'password' && passwordHash ? 'password' : 'pin';
    const questions = Array.isArray(item.questions)
      ? item.questions
          .filter(
            (q): q is string => typeof q === 'string' && q.trim().length > 0
          )
          .map((q) => q.trim())
      : [...fallback.questions];
    const digitQuestionMap =
      Array.isArray(item.digitQuestionMap) &&
      item.digitQuestionMap.length === 4 &&
      item.digitQuestionMap.every(
        (n) => typeof n === 'number' && n >= 0 && n < questions.length
      )
        ? (item.digitQuestionMap as [number, number, number, number])
        : questions.length === fallback.questions.length &&
            fallback.digitQuestionMap
          ? ([...fallback.digitQuestionMap] as [number, number, number, number])
          : undefined;

    return {
      id: fallback.id,
      number: fallback.number,
      side: fallback.side,
      ownerName: item.ownerName.trim() || fallback.ownerName,
      role: typeof item.role === 'string' ? item.role.trim() : fallback.role,
      location:
        typeof item.location === 'string'
          ? item.location.trim()
          : fallback.location,
      color: isValidVaultColor(item.color) ? item.color : fallback.color,
      questions,
      digitQuestionMap,
      authType,
      pin:
        typeof item.pin === 'string' && isValidPin(item.pin)
          ? item.pin
          : fallback.pin,
      passwordHash,
      qrValue: item.qrValue.trim() || fallback.qrValue,
      qrLabel:
        typeof item.qrLabel === 'string' && item.qrLabel.trim()
          ? item.qrLabel.trim()
          : fallback.qrLabel,
      qrErrorCorrection: isValidQrErrorCorrection(item.qrErrorCorrection)
        ? item.qrErrorCorrection
        : fallback.qrErrorCorrection,
    };
  });

  return {
    version: 1,
    adminPasswordHash,
    vaultsLocked,
    vaults,
  };
}

async function loadState(env: CloudflareEnv): Promise<PersistedEdgeState> {
  if (env.VAULTS_KV) {
    try {
      const raw = await env.VAULTS_KV.get(KV_STATE_KEY);
      if (raw) {
        const parsed = sanitizePersistedState(
          JSON.parse(raw) as Partial<PersistedEdgeState>
        );
        isolateState = parsed;
        return parsed;
      }
    } catch {
      // Fallback cleanly to in-isolate state or defaults
    }
    if (isolateState) {
      return isolateState;
    }
    return {
      version: 1,
      adminPasswordHash: null,
      vaultsLocked: false,
      vaults: cloneDefaultVaults(),
    };
  }

  if (!isolateState) {
    isolateState = {
      version: 1,
      adminPasswordHash: null,
      vaultsLocked: false,
      vaults: cloneDefaultVaults(),
    };
  }
  return isolateState;
}

async function saveState(
  env: CloudflareEnv,
  state: PersistedEdgeState
): Promise<void> {
  isolateState = state;
  if (env.VAULTS_KV) {
    await env.VAULTS_KV.put(KV_STATE_KEY, JSON.stringify(state));
  }
}

function getEnvAdminPassword(env: CloudflareEnv): string {
  return (env.ADMIN_PASSWORD ?? '').trim();
}

function getEnvAdminPasswordHash(env: CloudflareEnv): string {
  const raw = (env.ADMIN_PASSWORD_HASH ?? '').trim();
  return isSupportedEdgeHash(raw) ? raw : '';
}

function hasEnvAdminConfig(env: CloudflareEnv): boolean {
  return (
    getEnvAdminPasswordHash(env).length > 0 ||
    getEnvAdminPassword(env).length > 0
  );
}

function getAdminStatus(
  env: CloudflareEnv,
  state: PersistedEdgeState
): AdminAuthStatus {
  if (hasEnvAdminConfig(env)) {
    return { configured: true, source: 'env' };
  }
  if (state.adminPasswordHash) {
    return { configured: true, source: 'claimed' };
  }
  return { configured: false, source: 'none' };
}

function getCredentialSeed(
  env: CloudflareEnv,
  state: PersistedEdgeState
): string {
  const envHash = getEnvAdminPasswordHash(env);
  if (envHash) return `envhash:${envHash}`;
  const envPwd = getEnvAdminPassword(env);
  if (envPwd) return `envpwd:${envPwd}`;
  return `claimed:${state.adminPasswordHash ?? 'none'}`;
}

function getSigningSecret(
  env: CloudflareEnv,
  state: PersistedEdgeState
): string | undefined {
  const explicit = (env.SESSION_SECRET ?? '').trim();
  if (explicit) return explicit;
  const envHash = getEnvAdminPasswordHash(env);
  if (envHash) return `session:${envHash}`;
  const envPwd = getEnvAdminPassword(env);
  if (envPwd) return `session:${envPwd}`;
  if (state.adminPasswordHash) return `session-claimed:${state.adminPasswordHash}`;
  return undefined;
}

async function verifyAdminPassword(
  env: CloudflareEnv,
  state: PersistedEdgeState,
  candidate: string
): Promise<boolean> {
  if (typeof candidate !== 'string' || candidate.length === 0) return false;
  const trimmed = candidate.trim();
  const envHash = getEnvAdminPasswordHash(env);
  if (envHash) {
    return verifySecretEdge(trimmed, envHash);
  }
  const envPwd = getEnvAdminPassword(env);
  if (envPwd) {
    return timingSafeStringEqualEdge(trimmed, envPwd);
  }
  if (!state.adminPasswordHash) return false;
  return verifySecretEdge(trimmed, state.adminPasswordHash);
}

function jsonResponse(
  body: unknown,
  status: number = 200,
  extraHeaders?: Record<string, string>
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store, no-cache, must-revalidate',
      Pragma: 'no-cache',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'Permissions-Policy':
        'camera=(), microphone=(), geolocation=(), payment=()',
      'Cross-Origin-Resource-Policy': 'same-origin',
      ...extraHeaders,
    },
  });
}

function getClientIp(request: Request): string {
  return (
    request.headers.get('cf-connecting-ip') ||
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    'unknown'
  );
}

async function readJsonBody(
  request: Request
): Promise<
  { ok: true; data: Record<string, unknown> } | { ok: false; response: Response }
> {
  const contentLength = request.headers.get('content-length');
  if (contentLength && Number(contentLength) > MAX_JSON_BODY_BYTES) {
    return {
      ok: false,
      response: jsonResponse({ error: 'Verzoek is te groot.' }, 413),
    };
  }

  let text: string;
  try {
    text = await request.text();
  } catch {
    return {
      ok: false,
      response: jsonResponse({ error: 'Ongeldig verzoek.' }, 400),
    };
  }

  if (new TextEncoder().encode(text).byteLength > MAX_JSON_BODY_BYTES) {
    return {
      ok: false,
      response: jsonResponse({ error: 'Verzoek is te groot.' }, 413),
    };
  }

  if (!text.trim()) {
    return { ok: true, data: {} };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return {
      ok: false,
      response: jsonResponse({ error: 'Ongeldig verzoek.' }, 400),
    };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return {
      ok: false,
      response: jsonResponse({ error: 'Ongeldige invoerstructuur.' }, 400),
    };
  }

  if (hasDangerousKeysEdge(parsed)) {
    return {
      ok: false,
      response: jsonResponse({ error: 'Ongeldige invoerstructuur.' }, 400),
    };
  }

  return { ok: true, data: parsed as Record<string, unknown> };
}

async function requireAdmin(
  request: Request,
  env: CloudflareEnv,
  state: PersistedEdgeState
): Promise<Response | null> {
  const ok = await verifySignedAdminToken({
    authHeader: request.headers.get('authorization'),
    signingSecret: getSigningSecret(env, state),
    credentialSeed: getCredentialSeed(env, state),
    revokedTokens,
  });
  if (!ok) {
    return jsonResponse({ error: 'Beheertoegang vereist.' }, 401);
  }
  return null;
}

export async function handleApiRequest(
  request: Request,
  env: CloudflareEnv = {}
): Promise<Response> {
  const url = new URL(request.url);
  const pathname = url.pathname;
  const method = request.method.toUpperCase();

  // Origin / CSRF validation on all state-changing API calls
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
    if (!isAllowedEdgeOrigin(request)) {
      return jsonResponse(
        { error: 'Verzoek vanaf deze herkomst geweigerd.' },
        403
      );
    }
  }

  const state = await loadState(env);

  // GET /api/vaults
  if (method === 'GET' && pathname === '/api/vaults') {
    return jsonResponse({
      vaults: state.vaults.map(toPublicVault),
      vaultsLocked: state.vaultsLocked,
    });
  }

  // POST /api/vaults/:id/unlock
  const unlockMatch = /^\/api\/vaults\/([^/]+)\/unlock$/.exec(pathname);
  if (method === 'POST' && unlockMatch) {
    const vaultId = decodeURIComponent(unlockMatch[1]);
    if (!/^kluis-0[1-8]$/.test(vaultId)) {
      return jsonResponse({ error: 'Kluis niet gevonden.' }, 404);
    }

    if (state.vaultsLocked) {
      return jsonResponse(
        {
          unlocked: false,
          vaultsLocked: true,
          error: 'De kluizen zijn tijdelijk uitgezet door de docent.',
          wrongDigitIndices: [],
        },
        423
      );
    }

    const rateKey = `${getClientIp(request)}:${vaultId}`;
    const rateCheck = unlockLimiter.check(rateKey);
    if (!rateCheck.allowed) {
      return jsonResponse(
        {
          unlocked: false,
          error: `Even wachten (${rateCheck.retryAfterSeconds}s) voordat je het opnieuw probeert.`,
        },
        429,
        { 'Retry-After': String(rateCheck.retryAfterSeconds) }
      );
    }

    const bodyResult = await readJsonBody(request);
    if (!bodyResult.ok) return bodyResult.response;
    const body = bodyResult.data;

    const vault = state.vaults.find((v) => v.id === vaultId);
    if (!vault) {
      return jsonResponse({ error: 'Kluis niet gevonden.' }, 404);
    }

    if (vault.authType === 'password') {
      const candidatePwd = body.password;
      if (typeof candidatePwd !== 'string' || candidatePwd.length === 0) {
        return jsonResponse(
          { unlocked: false, error: 'Voer een wachtwoord in.' },
          400
        );
      }
      if (candidatePwd.length > MAX_PASSWORD_LENGTH) {
        return jsonResponse(
          { unlocked: false, error: 'Onjuist wachtwoord. Probeer opnieuw.' },
          400
        );
      }
      const pwdOk =
        Boolean(vault.passwordHash) &&
        (await verifySecretEdge(candidatePwd, vault.passwordHash));
      if (!pwdOk) {
        return jsonResponse(
          {
            unlocked: false,
            error: 'Onjuist wachtwoord. Probeer opnieuw.',
            wrongDigitIndices: [],
          },
          200
        );
      }
    } else {
      const candidatePin = body.pin;
      if (typeof candidatePin !== 'string' || !isValidPin(candidatePin)) {
        return jsonResponse(
          {
            unlocked: false,
            error: `Voer precies ${PIN_LENGTH} cijfers in.`,
            wrongDigitIndices: [],
          },
          400
        );
      }

      const pinOk = await timingSafeStringEqualEdge(candidatePin, vault.pin);
      if (!pinOk) {
        const wrongIndices = getWrongDigitIndices(vault.pin, candidatePin);
        return jsonResponse(
          {
            unlocked: false,
            wrongDigitIndices: wrongIndices,
            error: formatWrongDigitsSummary(wrongIndices),
          },
          200
        );
      }
    }

    try {
      const qrDataUrl = await generateQrSvgDataUrl(
        vault.qrValue,
        vault.qrErrorCorrection
      );
      unlockLimiter.reset(rateKey);
      return jsonResponse({
        unlocked: true,
        vaultId: vault.id,
        qrDataUrl,
        qrErrorCorrection: vault.qrErrorCorrection,
      });
    } catch {
      return jsonResponse(
        { unlocked: false, error: 'QR-code kon niet worden aangemaakt.' },
        500
      );
    }
  }

  // GET /api/admin/status
  if (method === 'GET' && pathname === '/api/admin/status') {
    return jsonResponse(getAdminStatus(env, state));
  }

  // POST /api/admin/setup
  if (method === 'POST' && pathname === '/api/admin/setup') {
    const rateKey = `setup:${getClientIp(request)}`;
    const rateCheck = adminLoginLimiter.check(rateKey);
    if (!rateCheck.allowed) {
      return jsonResponse(
        {
          error: `Te veel pogingen. Wacht ${rateCheck.retryAfterSeconds} seconden.`,
        },
        429,
        { 'Retry-After': String(rateCheck.retryAfterSeconds) }
      );
    }

    const status = getAdminStatus(env, state);
    if (status.configured) {
      return jsonResponse({ error: 'Beheerwachtwoord is al ingesteld.' }, 409);
    }

    const bodyResult = await readJsonBody(request);
    if (!bodyResult.ok) return bodyResult.response;
    const rawPassword = bodyResult.data.password;
    const trimmed = typeof rawPassword === 'string' ? rawPassword.trim() : '';

    if (
      trimmed.length < MIN_ADMIN_PASSWORD_LENGTH ||
      trimmed.length > MAX_PASSWORD_LENGTH
    ) {
      return jsonResponse(
        {
          error: `Beheerwachtwoord moet tussen ${MIN_ADMIN_PASSWORD_LENGTH} en ${MAX_PASSWORD_LENGTH} tekens zijn.`,
        },
        400
      );
    }

    state.adminPasswordHash = await hashSecretEdge(trimmed);
    await saveState(env, state);

    const token = await createSignedAdminToken({
      signingSecret: getSigningSecret(env, state),
      credentialSeed: getCredentialSeed(env, state),
    });
    return jsonResponse(
      { token, status: getAdminStatus(env, state) },
      201
    );
  }

  // POST /api/admin/login
  if (method === 'POST' && pathname === '/api/admin/login') {
    const rateKey = `login:${getClientIp(request)}`;
    const rateCheck = adminLoginLimiter.check(rateKey);
    if (!rateCheck.allowed) {
      return jsonResponse(
        {
          error: `Te veel inlogpogingen. Wacht ${rateCheck.retryAfterSeconds} seconden.`,
        },
        429,
        { 'Retry-After': String(rateCheck.retryAfterSeconds) }
      );
    }

    const status = getAdminStatus(env, state);
    if (!status.configured) {
      return jsonResponse(
        { error: 'Stel eerst een beheerwachtwoord in.' },
        409
      );
    }

    const bodyResult = await readJsonBody(request);
    if (!bodyResult.ok) return bodyResult.response;
    const rawPassword = bodyResult.data.password;

    const valid =
      typeof rawPassword === 'string' &&
      (await verifyAdminPassword(env, state, rawPassword));
    if (!valid) {
      return jsonResponse(
        { error: 'Onjuist beheerwachtwoord. Probeer opnieuw.' },
        401
      );
    }

    adminLoginLimiter.reset(rateKey);
    const token = await createSignedAdminToken({
      signingSecret: getSigningSecret(env, state),
      credentialSeed: getCredentialSeed(env, state),
    });
    return jsonResponse({ token, status });
  }

  // POST /api/admin/logout
  if (method === 'POST' && pathname === '/api/admin/logout') {
    const token = extractBearerToken(request.headers.get('authorization'));
    if (token) {
      revokedTokens.add(token);
      if (revokedTokens.size > 500) {
        const first = revokedTokens.values().next().value;
        if (first !== undefined) revokedTokens.delete(first);
      }
    }
    return jsonResponse({ ok: true });
  }

  // GET /api/admin/vaults
  if (method === 'GET' && pathname === '/api/admin/vaults') {
    const denied = await requireAdmin(request, env, state);
    if (denied) return denied;
    return jsonResponse({
      vaults: state.vaults.map(toAdminVault),
      adminStatus: getAdminStatus(env, state),
      vaultsLocked: state.vaultsLocked,
    });
  }

  // PUT /api/admin/lock-all
  if (method === 'PUT' && pathname === '/api/admin/lock-all') {
    const denied = await requireAdmin(request, env, state);
    if (denied) return denied;

    const bodyResult = await readJsonBody(request);
    if (!bodyResult.ok) return bodyResult.response;
    const locked = bodyResult.data.locked;
    if (typeof locked !== 'boolean') {
      return jsonResponse({ error: 'Ongeldige vergrendelingsstatus.' }, 400);
    }

    state.vaultsLocked = locked;
    await saveState(env, state);
    return jsonResponse({ vaultsLocked: state.vaultsLocked });
  }

  // PUT /api/admin/vaults/:id
  const updateMatch = /^\/api\/admin\/vaults\/([^/]+)$/.exec(pathname);
  if (method === 'PUT' && updateMatch) {
    const denied = await requireAdmin(request, env, state);
    if (denied) return denied;

    const vaultId = decodeURIComponent(updateMatch[1]);
    if (!/^kluis-0[1-8]$/.test(vaultId)) {
      return jsonResponse({ error: 'Kluis niet gevonden.' }, 404);
    }

    const existing = state.vaults.find((v) => v.id === vaultId);
    if (!existing) {
      return jsonResponse({ error: 'Kluis niet gevonden.' }, 404);
    }

    const bodyResult = await readJsonBody(request);
    if (!bodyResult.ok) return bodyResult.response;
    const input = bodyResult.data as Partial<VaultUpdateInput>;

    const ownerName =
      typeof input.ownerName === 'string' ? input.ownerName.trim() : '';
    const role =
      typeof input.role === 'string' ? input.role.trim().slice(0, 48) : '';
    const location =
      typeof input.location === 'string'
        ? input.location.trim().slice(0, 48)
        : '';
    const qrValue =
      typeof input.qrValue === 'string' ? input.qrValue.trim() : '';
    const qrLabel =
      typeof input.qrLabel === 'string'
        ? input.qrLabel.trim().slice(0, 80)
        : '';
    const authType: VaultAuthType = isValidAuthType(input.authType)
      ? input.authType
      : existing.authType;
    const color: VaultColor = isValidVaultColor(input.color)
      ? input.color
      : existing.color;
    const qrErrorCorrection: QrErrorCorrectionLevel = isValidQrErrorCorrection(
      input.qrErrorCorrection
    )
      ? input.qrErrorCorrection
      : existing.qrErrorCorrection;

    if (!ownerName || ownerName.length > 48) {
      return jsonResponse(
        { error: 'Vul een geldige naam in (1–48 tekens).' },
        400
      );
    }
    if (!qrValue || qrValue.length > 500) {
      return jsonResponse(
        { error: 'Vul een geldige QR-inhoud in (1–500 tekens).' },
        400
      );
    }

    let nextPin = existing.pin;
    let nextPasswordHash = existing.passwordHash;

    if (authType === 'pin') {
      if (typeof input.pin !== 'string' || !isValidPin(input.pin)) {
        return jsonResponse(
          { error: 'Pincode moet uit precies 4 cijfers bestaan.' },
          400
        );
      }
      nextPin = input.pin;
    } else {
      const providedPwd =
        typeof input.password === 'string' ? input.password.trim() : '';
      if (providedPwd.length > 0) {
        if (!isValidPassword(providedPwd)) {
          return jsonResponse(
            {
              error: `Wachtwoord moet tussen ${MIN_PASSWORD_LENGTH} en ${MAX_PASSWORD_LENGTH} tekens zijn.`,
            },
            400
          );
        }
        nextPasswordHash = await hashSecretEdge(providedPwd);
      } else if (!existing.passwordHash) {
        return jsonResponse(
          {
            error: `Stel een wachtwoord in van minimaal ${MIN_PASSWORD_LENGTH} tekens.`,
          },
          400
        );
      }
    }

    const cleanedQuestions = Array.isArray(input.questions)
      ? input.questions
          .filter((q): q is string => typeof q === 'string')
          .map((q) => q.trim().slice(0, 240))
          .filter((q) => q.length > 0)
          .slice(0, 8)
      : [...existing.questions];

    const nextDigitMap =
      existing.digitQuestionMap &&
      cleanedQuestions.length === existing.questions.length
        ? existing.digitQuestionMap
        : undefined;

    const updated: ServerVaultRecord = {
      ...existing,
      ownerName,
      role,
      location,
      color,
      questions: cleanedQuestions,
      digitQuestionMap: nextDigitMap,
      authType,
      pin: nextPin,
      passwordHash: nextPasswordHash,
      qrValue,
      qrLabel: qrLabel || `${ownerName}${role ? ` · ${role}` : ''}`,
      qrErrorCorrection,
    };

    state.vaults = state.vaults.map((v) => (v.id === vaultId ? updated : v));
    await saveState(env, state);

    return jsonResponse({
      vault: toAdminVault(updated),
      vaults: state.vaults.map(toAdminVault),
      publicVaults: state.vaults.map(toPublicVault),
    });
  }

  // PUT /api/admin/qr-error-correction
  if (method === 'PUT' && pathname === '/api/admin/qr-error-correction') {
    const denied = await requireAdmin(request, env, state);
    if (denied) return denied;

    const bodyResult = await readJsonBody(request);
    if (!bodyResult.ok) return bodyResult.response;
    const level = bodyResult.data.level;
    if (!isValidQrErrorCorrection(level)) {
      return jsonResponse({ error: 'Ongeldige foutmarge.' }, 400);
    }

    state.vaults = state.vaults.map((v) => ({
      ...v,
      qrErrorCorrection: level,
    }));
    await saveState(env, state);

    return jsonResponse({
      vaults: state.vaults.map(toAdminVault),
      publicVaults: state.vaults.map(toPublicVault),
    });
  }

  // PUT /api/admin/password
  if (method === 'PUT' && pathname === '/api/admin/password') {
    const denied = await requireAdmin(request, env, state);
    if (denied) return denied;

    if (hasEnvAdminConfig(env)) {
      return jsonResponse(
        {
          error:
            'Het beheerwachtwoord wordt beheerd via de serveromgeving (ADMIN_PASSWORD / ADMIN_PASSWORD_HASH).',
        },
        409
      );
    }

    const bodyResult = await readJsonBody(request);
    if (!bodyResult.ok) return bodyResult.response;
    const currentPassword =
      typeof bodyResult.data.currentPassword === 'string'
        ? bodyResult.data.currentPassword
        : '';
    const newPassword =
      typeof bodyResult.data.newPassword === 'string'
        ? bodyResult.data.newPassword.trim()
        : '';

    const currentValid = await verifyAdminPassword(env, state, currentPassword);
    if (!currentValid) {
      return jsonResponse(
        { error: 'Huidig beheerwachtwoord is onjuist.' },
        401
      );
    }

    if (
      newPassword.length < MIN_ADMIN_PASSWORD_LENGTH ||
      newPassword.length > MAX_PASSWORD_LENGTH
    ) {
      return jsonResponse(
        {
          error: `Nieuw beheerwachtwoord moet tussen ${MIN_ADMIN_PASSWORD_LENGTH} en ${MAX_PASSWORD_LENGTH} tekens zijn.`,
        },
        400
      );
    }

    state.adminPasswordHash = await hashSecretEdge(newPassword);
    await saveState(env, state);

    const token = await createSignedAdminToken({
      signingSecret: getSigningSecret(env, state),
      credentialSeed: getCredentialSeed(env, state),
    });
    return jsonResponse({ token, status: getAdminStatus(env, state) });
  }

  // GET /api/admin/password-hash
  if (method === 'GET' && pathname === '/api/admin/password-hash') {
    const denied = await requireAdmin(request, env, state);
    if (denied) return denied;

    if (hasEnvAdminConfig(env) || !state.adminPasswordHash) {
      return jsonResponse(
        { error: 'Geen lokale wachtwoord-hash beschikbaar.' },
        404
      );
    }
    return jsonResponse({ hash: state.adminPasswordHash });
  }

  // POST /api/admin/reset
  if (method === 'POST' && pathname === '/api/admin/reset') {
    const denied = await requireAdmin(request, env, state);
    if (denied) return denied;

    state.vaults = cloneDefaultVaults();
    await saveState(env, state);

    return jsonResponse({
      vaults: state.vaults.map(toAdminVault),
      publicVaults: state.vaults.map(toPublicVault),
    });
  }

  return jsonResponse({ error: 'Eindpunt niet gevonden.' }, 404);
}
