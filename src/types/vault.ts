export type VaultSide = 'left' | 'right';

export type VaultAuthType = 'pin' | 'password';

export type QrErrorCorrectionLevel = 'L' | 'M' | 'Q' | 'H';

export type VaultColor = 'blauw' | 'geel' | 'paars' | 'groen';

/**
 * Public vault data sent to the browser.
 * Never contains PINs, passwords, password hashes, or QR secret payloads.
 */
export interface PublicVaultItem {
  id: string;
  number: string;
  side: VaultSide;
  ownerName: string;
  role: string;
  location: string;
  color: VaultColor;
  questions: string[];
  digitQuestionMap?: [number, number, number, number];
  authType: VaultAuthType;
  qrErrorCorrection: QrErrorCorrectionLevel;
}

/**
 * Extended vault data returned ONLY to an authenticated admin session.
 * Still never exposes password hashes — only whether a password is set.
 */
export interface AdminVaultItem extends PublicVaultItem {
  pin: string;
  hasPassword: boolean;
  qrValue: string;
  qrLabel: string;
}

export interface UnlockedQrSession {
  vaultId: string;
  qrDataUrl: string;
  qrErrorCorrection: QrErrorCorrectionLevel;
}

export interface AdminAuthStatus {
  configured: boolean;
  source: 'env' | 'claimed' | 'none';
}

export interface VaultUpdateInput {
  ownerName: string;
  role: string;
  location: string;
  color: VaultColor;
  questions: string[];
  authType: VaultAuthType;
  pin: string;
  password: string;
  hasExistingPassword?: boolean;
  qrValue: string;
  qrLabel: string;
  qrErrorCorrection: QrErrorCorrectionLevel;
}

export interface ValidationResult {
  valid: boolean;
  errors: {
    ownerName?: string;
    pin?: string;
    password?: string;
    qrValue?: string;
  };
}
