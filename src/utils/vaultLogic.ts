import type {
  PublicVaultItem,
  QrErrorCorrectionLevel,
  ValidationResult,
  VaultAuthType,
  VaultColor,
  VaultUpdateInput,
} from '../types/vault.ts';

export const PIN_LENGTH = 4;
export const MIN_PASSWORD_LENGTH = 4;
export const MIN_ADMIN_PASSWORD_LENGTH = 6;
export const MAX_PASSWORD_LENGTH = 64;

export const LEGACY_STORAGE_KEYS = [
  'kluiswand.vaults.v1',
  'kluiswand.vaults.v2',
  'kluiswand.adminPassword.v1',
  'kluiswand.migratedMaxEc.v1',
] as const;

export const VAULT_COLOR_OPTIONS: {
  id: VaultColor;
  label: string;
  badgeClasses: string;
  dotClasses: string;
}[] = [
  {
    id: 'blauw',
    label: 'Blauw',
    badgeClasses: 'border-[#BFDBFE] bg-[#EFF6FF] text-[#1D4ED8]',
    dotClasses: 'bg-[#2563EB]',
  },
  {
    id: 'geel',
    label: 'Geel',
    badgeClasses: 'border-[#FDE68A] bg-[#FEFCE8] text-[#A16207]',
    dotClasses: 'bg-[#D97706]',
  },
  {
    id: 'paars',
    label: 'Paars',
    badgeClasses: 'border-[#DDD6FE] bg-[#F5F3FF] text-[#6D28D9]',
    dotClasses: 'bg-[#7C3AED]',
  },
  {
    id: 'groen',
    label: 'Groen',
    badgeClasses: 'border-[#BBF7D0] bg-[#F0FDF4] text-[#15803D]',
    dotClasses: 'bg-[#16A34A]',
  },
];

export const QR_ERROR_CORRECTION_OPTIONS: {
  level: QrErrorCorrectionLevel;
  label: string;
  percent: string;
  description: string;
}[] = [
  {
    level: 'L',
    label: 'Laag',
    percent: '7%',
    description: 'Compacte QR-code, laagste foutmarge (~7%)',
  },
  {
    level: 'M',
    label: 'Standaard',
    percent: '15%',
    description: 'Gebalanceerd voor normaal gebruik (~15%)',
  },
  {
    level: 'Q',
    label: 'Hoog',
    percent: '25%',
    description: 'Goed scanbaar bij reflectie of krassen (~25%)',
  },
  {
    level: 'H',
    label: 'Maximaal',
    percent: '30%',
    description: 'Hoogst mogelijke foutmarge binnen de QR-standaard (~30%)',
  },
];

export function isValidPin(pin: string): boolean {
  return /^\d{4}$/.test(pin);
}

export function isValidPassword(password: string): boolean {
  const trimmed = password.trim();
  return (
    trimmed.length >= MIN_PASSWORD_LENGTH &&
    trimmed.length <= MAX_PASSWORD_LENGTH
  );
}

export function isValidQrErrorCorrection(
  level: unknown
): level is QrErrorCorrectionLevel {
  return level === 'L' || level === 'M' || level === 'Q' || level === 'H';
}

export function isValidAuthType(value: unknown): value is VaultAuthType {
  return value === 'pin' || value === 'password';
}

export function isValidVaultColor(value: unknown): value is VaultColor {
  return (
    value === 'blauw' ||
    value === 'geel' ||
    value === 'paars' ||
    value === 'groen'
  );
}

export function isSingleDigit(value: string): boolean {
  return /^\d$/.test(value);
}

export function getVaultColorMeta(color: VaultColor) {
  return (
    VAULT_COLOR_OPTIONS.find((opt) => opt.id === color) ??
    VAULT_COLOR_OPTIONS[0]
  );
}

export function getQrErrorCorrectionMeta(level: QrErrorCorrectionLevel) {
  return (
    QR_ERROR_CORRECTION_OPTIONS.find((opt) => opt.level === level) ??
    QR_ERROR_CORRECTION_OPTIONS[3]
  );
}

export function parseQuestionsText(text: string): string[] {
  return text
    .split('\n')
    .map((line) => line.replace(/^[\s•\-*]+/, '').trim())
    .filter((line) => line.length > 0);
}

/**
 * Returns a 4-element array mapping each PIN digit position (0..3) to its
 * corresponding 0-based question index, or -1 if the vault has no questions.
 */
export function resolveDigitQuestionMap(
  vault: Pick<PublicVaultItem, 'questions' | 'digitQuestionMap'>
): [number, number, number, number] {
  const count = vault.questions.length;
  if (count === 0) return [-1, -1, -1, -1];

  if (
    vault.digitQuestionMap &&
    vault.digitQuestionMap.length === 4 &&
    vault.digitQuestionMap.every((idx) => idx >= 0 && idx < count)
  ) {
    return vault.digitQuestionMap;
  }

  if (count === 1) return [0, 0, 0, 0];
  if (count === 2) return [0, 0, 1, 1];
  if (count === 3) return [0, 1, 2, 2];
  return [0, 1, 2, 3];
}

export function getWrongDigitIndices(
  expectedPin: string,
  enteredPin: string
): number[] {
  const wrong: number[] = [];
  for (let i = 0; i < PIN_LENGTH; i++) {
    if (enteredPin[i] !== expectedPin[i]) {
      wrong.push(i);
    }
  }
  return wrong;
}

export interface QuestionFeedback {
  questionIndex: number;
  questionText: string;
  digitNumbers: number[];
  wrongDigitNumbers: number[];
  status: 'neutral' | 'correct' | 'wrong';
}

export function buildQuestionFeedbackList(
  vault: Pick<PublicVaultItem, 'questions' | 'digitQuestionMap'>,
  wrongDigitIndices: number[],
  hasEvaluatedAttempt: boolean
): QuestionFeedback[] {
  const map = resolveDigitQuestionMap(vault);
  const wrongSet = new Set(wrongDigitIndices);

  return vault.questions.map((questionText, questionIndex) => {
    const digitNumbers: number[] = [];
    const wrongDigitNumbers: number[] = [];

    for (let d = 0; d < PIN_LENGTH; d++) {
      if (map[d] === questionIndex) {
        digitNumbers.push(d + 1);
        if (wrongSet.has(d)) {
          wrongDigitNumbers.push(d + 1);
        }
      }
    }

    let status: QuestionFeedback['status'] = 'neutral';
    if (hasEvaluatedAttempt && digitNumbers.length > 0) {
      status = wrongDigitNumbers.length > 0 ? 'wrong' : 'correct';
    }

    return {
      questionIndex,
      questionText,
      digitNumbers,
      wrongDigitNumbers,
      status,
    };
  });
}

export function formatDigitNumberList(digitNumbers: number[]): string {
  if (digitNumbers.length === 0) return '';
  if (digitNumbers.length === 1) return `${digitNumbers[0]}`;
  if (digitNumbers.length === 2) {
    return `${digitNumbers[0]} en ${digitNumbers[1]}`;
  }
  return `${digitNumbers.slice(0, -1).join(', ')} en ${
    digitNumbers[digitNumbers.length - 1]
  }`;
}

export function formatWrongDigitsSummary(wrongDigitIndices: number[]): string {
  if (wrongDigitIndices.length === 0) return '';
  if (wrongDigitIndices.length === PIN_LENGTH) {
    return 'Alle 4 cijfers zijn fout. Bekijk de vragen links.';
  }
  const oneBased = wrongDigitIndices.map((idx) => idx + 1);
  if (oneBased.length === 1) {
    return `Cijfer ${oneBased[0]} is fout. Controleer de gemarkeerde vraag.`;
  }
  return `Cijfer ${formatDigitNumberList(oneBased)} zijn fout. Controleer de gemarkeerde vragen.`;
}

export function splitVaultColumns<T extends { side: 'left' | 'right' }>(
  vaults: T[]
): { left: T[]; right: T[] } {
  const left = vaults.filter((v) => v.side === 'left');
  const right = vaults.filter((v) => v.side === 'right');
  return { left, right };
}

export function validateVaultUpdate(input: VaultUpdateInput): ValidationResult {
  const errors: ValidationResult['errors'] = {};
  const trimmedName = input.ownerName.trim();
  const trimmedQr = input.qrValue.trim();

  if (!trimmedName) {
    errors.ownerName = 'Vul een naam in.';
  } else if (trimmedName.length > 48) {
    errors.ownerName = 'Naam mag maximaal 48 tekens bevatten.';
  }

  if (input.authType === 'pin') {
    if (!isValidPin(input.pin)) {
      errors.pin = 'Pincode moet uit precies 4 cijfers bestaan.';
    }
  } else {
    const trimmedPwd = input.password.trim();
    if (trimmedPwd.length > 0) {
      if (!isValidPassword(trimmedPwd)) {
        errors.password = `Wachtwoord moet tussen ${MIN_PASSWORD_LENGTH} en ${MAX_PASSWORD_LENGTH} tekens zijn.`;
      }
    } else if (!input.hasExistingPassword) {
      errors.password = `Wachtwoord moet tussen ${MIN_PASSWORD_LENGTH} en ${MAX_PASSWORD_LENGTH} tekens zijn.`;
    }
  }

  if (!trimmedQr) {
    errors.qrValue = 'Vul de inhoud voor de QR-code in.';
  } else if (trimmedQr.length > 500) {
    errors.qrValue = 'QR-inhoud mag maximaal 500 tekens bevatten.';
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

export function validateAdminPassword(password: string): string | null {
  const trimmed = password.trim();
  if (trimmed.length < MIN_ADMIN_PASSWORD_LENGTH) {
    return `Beheerwachtwoord moet minimaal ${MIN_ADMIN_PASSWORD_LENGTH} tekens bevatten.`;
  }
  if (trimmed.length > MAX_PASSWORD_LENGTH) {
    return `Beheerwachtwoord mag maximaal ${MAX_PASSWORD_LENGTH} tekens bevatten.`;
  }
  return null;
}

/**
 * Purges any legacy client-side localStorage keys so old plaintext PINs, QR values,
 * or admin passwords cannot linger in browser storage.
 */
export function purgeLegacyClientSecrets(): void {
  if (typeof window === 'undefined') return;
  try {
    for (const key of LEGACY_STORAGE_KEYS) {
      window.localStorage.removeItem(key);
    }
  } catch {
    // Ignore storage access errors in private browsing modes
  }
}
