import fs from 'node:fs';
import path from 'node:path';
import {
  DEFAULT_SERVER_VAULTS,
  cloneDefaultVaults,
  toAdminVault,
  toPublicVault,
  type ServerVaultRecord,
} from '../shared/defaultVaults.ts';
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

export { DEFAULT_SERVER_VAULTS, toAdminVault, toPublicVault };
export type { ServerVaultRecord };

interface PersistedServerState {
  version: number;
  adminPasswordHash: string | null;
  vaultsLocked?: boolean;
  vaults: ServerVaultRecord[];
}

export type AdminAuthSource = 'env' | 'claimed' | 'none';

export class ServerVaultStore {
  private readonly storePath: string | null;
  private vaults: ServerVaultRecord[];
  private adminPasswordHash: string | null = null;
  private vaultsLocked = false;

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

  private getEnvAdminPasswordHash(): string {
    const raw = (process.env.ADMIN_PASSWORD_HASH ?? '').trim();
    return raw.startsWith('scrypt$') || raw.startsWith('pbkdf2$') ? raw : '';
  }

  private hasEnvAdminConfig(): boolean {
    return (
      this.getEnvAdminPasswordHash().length > 0 ||
      this.getEnvAdminPassword().length > 0
    );
  }

  getAdminStatus(): { configured: boolean; source: AdminAuthSource } {
    if (this.hasEnvAdminConfig()) {
      return { configured: true, source: 'env' };
    }
    if (this.adminPasswordHash) {
      return { configured: true, source: 'claimed' };
    }
    return { configured: false, source: 'none' };
  }

  getClaimedAdminPasswordHash(): string | null {
    if (this.hasEnvAdminConfig()) return null;
    return this.adminPasswordHash;
  }

  /**
   * One-time first-run admin setup when ADMIN_PASSWORD / ADMIN_PASSWORD_HASH is unset
   * and no admin password has been claimed yet. Locks permanently once claimed.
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
    const envHash = this.getEnvAdminPasswordHash();
    if (envHash.length > 0) {
      return verifySecret(candidate.trim(), envHash);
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
    if (this.hasEnvAdminConfig()) {
      return {
        ok: false,
        status: 409,
        error:
          'Het beheerwachtwoord wordt beheerd via de serveromgeving (ADMIN_PASSWORD / ADMIN_PASSWORD_HASH).',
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

  getVaultsLocked(): boolean {
    return this.vaultsLocked;
  }

  setVaultsLocked(locked: boolean): boolean {
    this.vaultsLocked = Boolean(locked);
    this.saveToDisk();
    return this.vaultsLocked;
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
        vaultsLocked?: boolean;
      } {
    if (this.vaultsLocked) {
      return {
        ok: false,
        status: 423,
        vaultsLocked: true,
        error: 'De kluizen zijn tijdelijk uitgezet door de docent.',
      };
    }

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

      if (typeof parsed.vaultsLocked === 'boolean') {
        this.vaultsLocked = parsed.vaultsLocked;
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
        vaultsLocked: this.vaultsLocked,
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
