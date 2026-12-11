import fs from 'node:fs';
import path from 'node:path';
import type {
  AdminVaultItem,
  PublicVaultItem,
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
  hashSecret,
  timingSafeStringEqual,
  verifySecret,
} from './security.ts';

export interface ServerVaultRecord {
  id: string;
  number: string;
  side: 'left' | 'right';
  ownerName: string;
  role: string;
  location: string;
  color: VaultColor;
  questions: string[];
  digitQuestionMap?: [number, number, number, number];
  authType: VaultAuthType;
  pin: string;
  passwordHash: string;
  qrValue: string;
  qrLabel: string;
  qrErrorCorrection: QrErrorCorrectionLevel;
}

interface PersistedServerState {
  version: number;
  adminPasswordHash: string | null;
  vaults: ServerVaultRecord[];
}

export type AdminAuthSource = 'env' | 'claimed' | 'none';

export const DEFAULT_SERVER_VAULTS: ServerVaultRecord[] = [
  {
    id: 'kluis-01',
    number: '01',
    side: 'left',
    ownerName: 'Harold',
    role: 'Automonteur',
    location: 'Blauwe lokaal',
    color: 'blauw',
    questions: [
      'Aantal kolombruggen',
      'Aantal afzuigingen',
      'Aantal landkaarten',
      'Aantal kolomboren',
    ],
    digitQuestionMap: [0, 1, 2, 3],
    authType: 'pin',
    pin: '3321',
    passwordHash: '',
    qrValue: 'Harold_Groenwijk_V2',
    qrLabel: 'Harold · Automonteur',
    qrErrorCorrection: 'H',
  },
  {
    id: 'kluis-02',
    number: '02',
    side: 'left',
    ownerName: 'Albert',
    role: 'Autospuiter',
    location: 'Bij de VR-ruimte',
    color: 'blauw',
    questions: [
      'Aantal hangende tv-schermen',
      'Aantal patchkasten',
      'Hoe oud is Han Gerritse geworden? (antwoord bestaat uit 2 getallen)',
    ],
    digitQuestionMap: [0, 1, 2, 2],
    authType: 'pin',
    pin: '4181',
    passwordHash: '',
    qrValue: 'Albert_Groenwijk_V2',
    qrLabel: 'Albert · Autospuiter',
    qrErrorCorrection: 'H',
  },
  {
    id: 'kluis-03',
    number: '03',
    side: 'left',
    ownerName: 'Elly',
    role: 'Warmtepompen installateur',
    location: 'Gele lokaal',
    color: 'geel',
    questions: [
      'Aantal cv-ketels',
      'Aantal zonnepanelen',
      'Aantal regenpijpen',
      'Aantal buffervaten van de warmtepomp (tip: ze hebben een jas aan)',
    ],
    digitQuestionMap: [0, 1, 2, 3],
    authType: 'pin',
    pin: '2312',
    passwordHash: '',
    qrValue: 'Elly_Groenwijk_V2',
    qrLabel: 'Elly · Warmtepompen installateur',
    qrErrorCorrection: 'H',
  },
  {
    id: 'kluis-04',
    number: '04',
    side: 'left',
    ownerName: 'Ton',
    role: 'Elektricien',
    location: 'Gele lokaal · Zonnepanelen',
    color: 'geel',
    questions: [
      'Hoeveel zwarte hoofdschakelaars heeft de stoppenkast?',
      'Hoeveel 40A (ampère) groepen zijn er?',
      'Hoeveel 32A (ampère) groepen zijn er?',
      'Hoeveel 25A (ampère) groepen zijn er?',
    ],
    digitQuestionMap: [0, 1, 2, 3],
    authType: 'pin',
    pin: '1328',
    passwordHash: '',
    qrValue: 'Ton_Groenwijk_V2',
    qrLabel: 'Ton · Elektricien',
    qrErrorCorrection: 'H',
  },
  {
    id: 'kluis-05',
    number: '05',
    side: 'right',
    ownerName: 'Paul',
    role: 'Isolatie-expert',
    location: 'Paarse lokaal',
    color: 'paars',
    questions: [
      'Aantal lasboxen',
      'Aantal kolomboren',
      'Aantal metaalknippers',
      'Aantal aambeelden',
    ],
    digitQuestionMap: [0, 1, 2, 3],
    authType: 'pin',
    pin: '4232',
    passwordHash: '',
    qrValue: 'Paul_Groenwijk_V2',
    qrLabel: 'Paul · Isolatie-expert',
    qrErrorCorrection: 'H',
  },
  {
    id: 'kluis-06',
    number: '06',
    side: 'right',
    ownerName: 'Danique',
    role: 'Werktuigbouwkundige',
    location: 'HUB-lokaal / bij de ingang',
    color: 'paars',
    questions: [
      'Neem de drie kleinste getallen op de wand links van dit plankje. Zet ze van klein naar groot (antwoord bestaat in totaal uit 4 getallen).',
    ],
    digitQuestionMap: [0, 0, 0, 0],
    authType: 'pin',
    pin: '2210',
    passwordHash: '',
    qrValue: 'Danique_Groenwijk_V2',
    qrLabel: 'Danique · Werktuigbouwkundige',
    qrErrorCorrection: 'H',
  },
  {
    id: 'kluis-07',
    number: '07',
    side: 'right',
    ownerName: 'Annekoos',
    role: 'Architect',
    location: 'Groene lokaal',
    color: 'groen',
    questions: [
      'Aantal hangende stroompunten',
      '1e en 2e getal van het serienummer van de Junior... afkortzaag',
      'Aantal kleurencirkels',
    ],
    digitQuestionMap: [0, 1, 1, 2],
    authType: 'pin',
    pin: '5643',
    passwordHash: '',
    qrValue: 'Annekoos_Groenwijk_V2',
    qrLabel: 'Annekoos · Architect',
    qrErrorCorrection: 'H',
  },
  {
    id: 'kluis-08',
    number: '08',
    side: 'right',
    ownerName: 'Jan',
    role: 'Bouwvakker',
    location: "Logo's bord",
    color: 'groen',
    questions: [
      "Hoeveel logo's kunnen op dit bord? (antwoord bestaat in totaal uit 2 getallen)",
      'Zet dat getal 2x achter elkaar.',
    ],
    digitQuestionMap: [0, 0, 1, 1],
    authType: 'pin',
    pin: '9191',
    passwordHash: '',
    qrValue: 'Jan_Groenwijk_V2',
    qrLabel: 'Jan · Bouwvakker',
    qrErrorCorrection: 'H',
  },
];

function cloneDefaultVaults(): ServerVaultRecord[] {
  return DEFAULT_SERVER_VAULTS.map((v) => ({
    ...v,
    questions: [...v.questions],
    digitQuestionMap: v.digitQuestionMap
      ? ([...v.digitQuestionMap] as [number, number, number, number])
      : undefined,
  }));
}

/**
 * Strips all private secrets (PIN, password hash, QR payload) before sending to clients.
 */
export function toPublicVault(vault: ServerVaultRecord): PublicVaultItem {
  return {
    id: vault.id,
    number: vault.number,
    side: vault.side,
    ownerName: vault.ownerName,
    role: vault.role,
    location: vault.location,
    color: vault.color,
    questions: [...vault.questions],
    digitQuestionMap: vault.digitQuestionMap
      ? ([...vault.digitQuestionMap] as [number, number, number, number])
      : undefined,
    authType: vault.authType,
    qrErrorCorrection: vault.qrErrorCorrection,
  };
}

/**
 * Serializes vault configuration for authenticated admin management (never exposes passwordHash).
 */
export function toAdminVault(vault: ServerVaultRecord): AdminVaultItem {
  return {
    ...toPublicVault(vault),
    pin: vault.pin,
    hasPassword: Boolean(vault.passwordHash),
    qrValue: vault.qrValue,
    qrLabel: vault.qrLabel,
  };
}

export class ServerVaultStore {
  private readonly storePath: string | null;
  private vaults: ServerVaultRecord[];
  private adminPasswordHash: string | null = null;

  constructor(options?: { persistPath?: string | null }) {
    if (options?.persistPath === null) {
      this.storePath = null;
    } else {
      const baseDir = path.resolve(process.cwd(), '.data');
      const target = options?.persistPath
        ? path.resolve(options.persistPath)
        : path.resolve(baseDir, 'vaults-store.json');
      if (
        !options?.persistPath &&
        !target.startsWith(baseDir + path.sep)
      ) {
        throw new Error('Invalid store path outside private data directory');
      }
      this.storePath = target;
    }

    this.vaults = cloneDefaultVaults();
    this.loadFromDisk();
  }

  private getEnvAdminPassword(): string {
    return (process.env.ADMIN_PASSWORD ?? '').trim();
  }

  getAdminStatus(): { configured: boolean; source: AdminAuthSource } {
    if (this.getEnvAdminPassword().length > 0) {
      return { configured: true, source: 'env' };
    }
    if (this.adminPasswordHash) {
      return { configured: true, source: 'claimed' };
    }
    return { configured: false, source: 'none' };
  }

  /**
   * One-time first-run admin setup when ADMIN_PASSWORD env var is unset and no
   * admin password has been claimed yet. Locks permanently once claimed.
   */
  claimInitialAdminPassword(password: string): { ok: true } | { ok: false; status: number; error: string } {
    const status = this.getAdminStatus();
    if (status.configured) {
      return {
        ok: false,
        status: 409,
        error: 'Beheerwachtwoord is al ingesteld.',
      };
    }

    const trimmed = typeof password === 'string' ? password.trim() : '';
    if (
      trimmed.length < MIN_ADMIN_PASSWORD_LENGTH ||
      trimmed.length > MAX_PASSWORD_LENGTH
    ) {
      return {
        ok: false,
        status: 400,
        error: `Beheerwachtwoord moet tussen ${MIN_ADMIN_PASSWORD_LENGTH} en ${MAX_PASSWORD_LENGTH} tekens zijn.`,
      };
    }

    this.adminPasswordHash = hashSecret(trimmed);
    this.saveToDisk();
    return { ok: true };
  }

  verifyAdminPassword(candidate: string): boolean {
    if (typeof candidate !== 'string' || candidate.length === 0) {
      return false;
    }
    const envPwd = this.getEnvAdminPassword();
    if (envPwd.length > 0) {
      // Configured env var always overrides any claimed hash
      return timingSafeStringEqual(candidate.trim(), envPwd);
    }
    if (!this.adminPasswordHash) {
      return false;
    }
    return verifySecret(candidate.trim(), this.adminPasswordHash);
  }

  changeAdminPassword(
    currentPassword: string,
    newPassword: string
  ): { ok: true } | { ok: false; status: number; error: string } {
    if (this.getEnvAdminPassword().length > 0) {
      return {
        ok: false,
        status: 409,
        error:
          'Het beheerwachtwoord wordt beheerd via de serveromgeving (ADMIN_PASSWORD).',
      };
    }

    if (!this.verifyAdminPassword(currentPassword)) {
      return {
        ok: false,
        status: 401,
        error: 'Huidig beheerwachtwoord is onjuist.',
      };
    }

    const trimmedNew = typeof newPassword === 'string' ? newPassword.trim() : '';
    if (
      trimmedNew.length < MIN_ADMIN_PASSWORD_LENGTH ||
      trimmedNew.length > MAX_PASSWORD_LENGTH
    ) {
      return {
        ok: false,
        status: 400,
        error: `Nieuw beheerwachtwoord moet tussen ${MIN_ADMIN_PASSWORD_LENGTH} en ${MAX_PASSWORD_LENGTH} tekens zijn.`,
      };
    }

    this.adminPasswordHash = hashSecret(trimmedNew);
    this.saveToDisk();
    return { ok: true };
  }

  getPublicVaults(): PublicVaultItem[] {
    return this.vaults.map(toPublicVault);
  }

  getAdminVaults(): AdminVaultItem[] {
    return this.vaults.map(toAdminVault);
  }

  getVaultById(vaultId: string): ServerVaultRecord | undefined {
    if (typeof vaultId !== 'string') return undefined;
    return this.vaults.find((v) => v.id === vaultId);
  }

  verifyVaultUnlock(
    vaultId: string,
    payload: { pin?: unknown; password?: unknown }
  ):
    | { ok: true; vault: ServerVaultRecord }
    | {
        ok: false;
        status: number;
        error: string;
        wrongDigitIndices?: number[];
      } {
    const vault = this.getVaultById(vaultId);
    if (!vault) {
      return { ok: false, status: 404, error: 'Kluis niet gevonden.' };
    }

    if (vault.authType === 'password') {
      if (typeof payload.password !== 'string' || payload.password.length === 0) {
        return {
          ok: false,
          status: 400,
          error: 'Voer een wachtwoord in.',
        };
      }
      if (payload.password.length > MAX_PASSWORD_LENGTH) {
        return {
          ok: false,
          status: 400,
          error: 'Onjuist wachtwoord. Probeer opnieuw.',
        };
      }
      if (vault.passwordHash && verifySecret(payload.password, vault.passwordHash)) {
        return { ok: true, vault };
      }
      return {
        ok: false,
        status: 200,
        error: 'Onjuist wachtwoord. Probeer opnieuw.',
      };
    }

    // PIN vault
    if (typeof payload.pin !== 'string' || !isValidPin(payload.pin)) {
      return {
        ok: false,
        status: 400,
        error: `Voer precies ${PIN_LENGTH} cijfers in.`,
      };
    }

    if (timingSafeStringEqual(payload.pin, vault.pin)) {
      return { ok: true, vault };
    }

    const wrongIndices = getWrongDigitIndices(vault.pin, payload.pin);
    return {
      ok: false,
      status: 200,
      wrongDigitIndices: wrongIndices,
      error: formatWrongDigitsSummary(wrongIndices),
    };
  }

  updateVault(
    vaultId: string,
    input: Partial<VaultUpdateInput>
  ):
    | { ok: true; vault: AdminVaultItem }
    | { ok: false; status: number; error: string } {
    const existing = this.getVaultById(vaultId);
    if (!existing) {
      return { ok: false, status: 404, error: 'Kluis niet gevonden.' };
    }

    const ownerName =
      typeof input.ownerName === 'string' ? input.ownerName.trim() : '';
    const role = typeof input.role === 'string' ? input.role.trim().slice(0, 48) : '';
    const location =
      typeof input.location === 'string' ? input.location.trim().slice(0, 48) : '';
    const qrValue =
      typeof input.qrValue === 'string' ? input.qrValue.trim() : '';
    const qrLabel =
      typeof input.qrLabel === 'string' ? input.qrLabel.trim().slice(0, 80) : '';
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
      return {
        ok: false,
        status: 400,
        error: 'Vul een geldige naam in (1–48 tekens).',
      };
    }

    if (!qrValue || qrValue.length > 500) {
      return {
        ok: false,
        status: 400,
        error: 'Vul een geldige QR-inhoud in (1–500 tekens).',
      };
    }

    let nextPin = existing.pin;
    let nextPasswordHash = existing.passwordHash;

    if (authType === 'pin') {
      if (typeof input.pin !== 'string' || !isValidPin(input.pin)) {
        return {
          ok: false,
          status: 400,
          error: 'Pincode moet uit precies 4 cijfers bestaan.',
        };
      }
      nextPin = input.pin;
    } else {
      const providedPwd =
        typeof input.password === 'string' ? input.password.trim() : '';
      if (providedPwd.length > 0) {
        if (!isValidPassword(providedPwd)) {
          return {
            ok: false,
            status: 400,
            error: `Wachtwoord moet tussen ${MIN_PASSWORD_LENGTH} en ${MAX_PASSWORD_LENGTH} tekens zijn.`,
          };
        }
        nextPasswordHash = hashSecret(providedPwd);
      } else if (!existing.passwordHash) {
        return {
          ok: false,
          status: 400,
          error: `Stel een wachtwoord in van minimaal ${MIN_PASSWORD_LENGTH} tekens.`,
        };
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

    this.vaults = this.vaults.map((v) => (v.id === vaultId ? updated : v));
    this.saveToDisk();
    return { ok: true, vault: toAdminVault(updated) };
  }

  applyQrErrorCorrectionAll(level: unknown): boolean {
    if (!isValidQrErrorCorrection(level)) return false;
    this.vaults = this.vaults.map((v) => ({
      ...v,
      qrErrorCorrection: level,
    }));
    this.saveToDisk();
    return true;
  }

  resetVaultDefaults(): void {
    // Preserve adminPasswordHash so resetting vaults never disables admin security
    this.vaults = cloneDefaultVaults();
    this.saveToDisk();
  }

  private loadFromDisk(): void {
    if (!this.storePath) return;
    try {
      if (!fs.existsSync(this.storePath)) return;
      const raw = fs.readFileSync(this.storePath, 'utf8');
      const parsed = JSON.parse(raw) as Partial<PersistedServerState>;

      if (typeof parsed.adminPasswordHash === 'string' && parsed.adminPasswordHash.startsWith('scrypt$')) {
        this.adminPasswordHash = parsed.adminPasswordHash;
      }

      if (Array.isArray(parsed.vaults) && parsed.vaults.length === 8) {
        this.vaults = DEFAULT_SERVER_VAULTS.map((fallback, idx) => {
          const item = parsed.vaults?.[idx] as Partial<ServerVaultRecord> | undefined;
          if (!item || typeof item.ownerName !== 'string' || typeof item.qrValue !== 'string') {
            return {
              ...fallback,
              questions: [...fallback.questions],
              digitQuestionMap: fallback.digitQuestionMap
                ? ([...fallback.digitQuestionMap] as [number, number, number, number])
                : undefined,
            };
          }
          const passwordHash =
            typeof item.passwordHash === 'string' && item.passwordHash.startsWith('scrypt$')
              ? item.passwordHash
              : '';
          const authType: VaultAuthType =
            item.authType === 'password' && passwordHash ? 'password' : 'pin';
          const questions = Array.isArray(item.questions)
            ? item.questions
                .filter((q): q is string => typeof q === 'string' && q.trim().length > 0)
                .map((q) => q.trim())
            : [...fallback.questions];
          const digitQuestionMap =
            Array.isArray(item.digitQuestionMap) &&
            item.digitQuestionMap.length === 4 &&
            item.digitQuestionMap.every(
              (n) => typeof n === 'number' && n >= 0 && n < questions.length
            )
              ? (item.digitQuestionMap as [number, number, number, number])
              : questions.length === fallback.questions.length && fallback.digitQuestionMap
                ? ([...fallback.digitQuestionMap] as [number, number, number, number])
                : undefined;

          return {
            id: fallback.id,
            number: fallback.number,
            side: fallback.side,
            ownerName: item.ownerName.trim() || fallback.ownerName,
            role: typeof item.role === 'string' ? item.role.trim() : fallback.role,
            location: typeof item.location === 'string' ? item.location.trim() : fallback.location,
            color: isValidVaultColor(item.color) ? item.color : fallback.color,
            questions,
            digitQuestionMap,
            authType,
            pin: typeof item.pin === 'string' && isValidPin(item.pin) ? item.pin : fallback.pin,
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
      }
    } catch {
      // Fallback cleanly to defaults if persisted file is corrupted
      this.vaults = cloneDefaultVaults();
    }
  }

  private saveToDisk(): void {
    if (!this.storePath) return;
    try {
      const dir = path.dirname(this.storePath);
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
      const data: PersistedServerState = {
        version: 1,
        adminPasswordHash: this.adminPasswordHash,
        vaults: this.vaults,
      };
      const tmpPath = `${this.storePath}.tmp`;
      fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), {
        encoding: 'utf8',
        mode: 0o600,
      });
      fs.renameSync(tmpPath, this.storePath);
    } catch {
      // Keep running in-memory if filesystem is read-only
    }
  }
}
