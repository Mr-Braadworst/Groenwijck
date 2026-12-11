import type {
  AdminAuthStatus,
  AdminVaultItem,
  PublicVaultItem,
  QrErrorCorrectionLevel,
  VaultUpdateInput,
} from '../types/vault';

export interface UnlockVaultResponse {
  unlocked: boolean;
  vaultId?: string;
  qrDataUrl?: string;
  qrErrorCorrection?: QrErrorCorrectionLevel;
  wrongDigitIndices?: number[];
  error?: string;
  rateLimited?: boolean;
  vaultsLocked?: boolean;
}

async function parseJsonSafe<T>(response: Response): Promise<T | null> {
  try {
    return (await response.json()) as T;
  } catch {
    return null;
  }
}

export async function fetchPublicVaults(): Promise<{
  vaults: PublicVaultItem[];
  vaultsLocked: boolean;
}> {
  const res = await fetch('/api/vaults', {
    method: 'GET',
    cache: 'no-store',
  });
  const data = await parseJsonSafe<{
    vaults?: PublicVaultItem[];
    vaultsLocked?: boolean;
    error?: string;
  }>(res);
  if (!res.ok || !data?.vaults) {
    throw new Error(data?.error || 'Kluizen konden niet worden geladen.');
  }
  return {
    vaults: data.vaults,
    vaultsLocked: Boolean(data.vaultsLocked),
  };
}

export async function unlockVaultRequest(
  vaultId: string,
  payload: { pin?: string; password?: string }
): Promise<UnlockVaultResponse> {
  const res = await fetch(`/api/vaults/${encodeURIComponent(vaultId)}/unlock`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    cache: 'no-store',
    body: JSON.stringify(payload),
  });

  const data = await parseJsonSafe<UnlockVaultResponse>(res);
  if (res.status === 423) {
    return {
      unlocked: false,
      vaultsLocked: true,
      error: data?.error || 'De kluizen zijn tijdelijk uitgezet door de docent.',
      wrongDigitIndices: [],
    };
  }
  if (res.status === 429) {
    return {
      unlocked: false,
      rateLimited: true,
      error: data?.error || 'Even wachten voordat je het opnieuw probeert.',
      wrongDigitIndices: [],
    };
  }

  if (!data) {
    return {
      unlocked: false,
      error: 'Kon code niet controleren. Probeer opnieuw.',
      wrongDigitIndices: [],
    };
  }

  return data;
}

export async function fetchAdminStatus(): Promise<AdminAuthStatus> {
  const res = await fetch('/api/admin/status', {
    method: 'GET',
    cache: 'no-store',
  });
  const data = await parseJsonSafe<AdminAuthStatus>(res);
  if (!res.ok || !data) {
    throw new Error('Beheerstatus kon niet worden opgehaald.');
  }
  return data;
}

export async function setupAdminPasswordRequest(
  password: string
): Promise<{ token: string; status: AdminAuthStatus }> {
  const res = await fetch('/api/admin/setup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    cache: 'no-store',
    body: JSON.stringify({ password }),
  });
  const data = await parseJsonSafe<{
    token?: string;
    status?: AdminAuthStatus;
    error?: string;
  }>(res);
  if (!res.ok || !data?.token || !data?.status) {
    throw new Error(data?.error || 'Beheerwachtwoord instellen mislukt.');
  }
  return { token: data.token, status: data.status };
}

export async function loginAdminRequest(
  password: string
): Promise<{ token: string; status: AdminAuthStatus }> {
  const res = await fetch('/api/admin/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    cache: 'no-store',
    body: JSON.stringify({ password }),
  });
  const data = await parseJsonSafe<{
    token?: string;
    status?: AdminAuthStatus;
    error?: string;
  }>(res);
  if (!res.ok || !data?.token || !data?.status) {
    throw new Error(data?.error || 'Onjuist beheerwachtwoord.');
  }
  return { token: data.token, status: data.status };
}

export async function logoutAdminRequest(token: string): Promise<void> {
  try {
    await fetch('/api/admin/logout', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
    });
  } catch {
    // Best-effort token revocation
  }
}

export async function fetchAdminVaults(token: string): Promise<{
  vaults: AdminVaultItem[];
  adminStatus: AdminAuthStatus;
  vaultsLocked: boolean;
}> {
  const res = await fetch('/api/admin/vaults', {
    method: 'GET',
    headers: { Authorization: `Bearer ${token}` },
    cache: 'no-store',
  });
  const data = await parseJsonSafe<{
    vaults?: AdminVaultItem[];
    adminStatus?: AdminAuthStatus;
    vaultsLocked?: boolean;
    error?: string;
  }>(res);
  if (!res.ok || !data?.vaults || !data?.adminStatus) {
    throw new Error(data?.error || 'Beheergegevens konden niet worden geladen.');
  }
  return {
    vaults: data.vaults,
    adminStatus: data.adminStatus,
    vaultsLocked: Boolean(data.vaultsLocked),
  };
}

export async function setVaultsLockedRequest(
  token: string,
  locked: boolean
): Promise<{ vaultsLocked: boolean }> {
  const res = await fetch('/api/admin/lock-all', {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    cache: 'no-store',
    body: JSON.stringify({ locked }),
  });
  const data = await parseJsonSafe<{
    vaultsLocked?: boolean;
    error?: string;
  }>(res);
  if (!res.ok || typeof data?.vaultsLocked !== 'boolean') {
    throw new Error(data?.error || 'Status van kluizen wijzigen mislukt.');
  }
  return { vaultsLocked: data.vaultsLocked };
}

export async function updateAdminVaultRequest(
  token: string,
  vaultId: string,
  update: VaultUpdateInput
): Promise<{
  vaults: AdminVaultItem[];
  publicVaults: PublicVaultItem[];
}> {
  const res = await fetch(`/api/admin/vaults/${encodeURIComponent(vaultId)}`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    cache: 'no-store',
    body: JSON.stringify(update),
  });
  const data = await parseJsonSafe<{
    vaults?: AdminVaultItem[];
    publicVaults?: PublicVaultItem[];
    error?: string;
  }>(res);
  if (!res.ok || !data?.vaults || !data?.publicVaults) {
    throw new Error(data?.error || 'Opslaan mislukt.');
  }
  return { vaults: data.vaults, publicVaults: data.publicVaults };
}

export async function applyQrErrorCorrectionAllRequest(
  token: string,
  level: QrErrorCorrectionLevel
): Promise<{
  vaults: AdminVaultItem[];
  publicVaults: PublicVaultItem[];
}> {
  const res = await fetch('/api/admin/qr-error-correction', {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    cache: 'no-store',
    body: JSON.stringify({ level }),
  });
  const data = await parseJsonSafe<{
    vaults?: AdminVaultItem[];
    publicVaults?: PublicVaultItem[];
    error?: string;
  }>(res);
  if (!res.ok || !data?.vaults || !data?.publicVaults) {
    throw new Error(data?.error || 'Foutmarge bijwerken mislukt.');
  }
  return { vaults: data.vaults, publicVaults: data.publicVaults };
}

export async function changeAdminPasswordRequest(
  token: string,
  currentPassword: string,
  newPassword: string
): Promise<{ token: string; status: AdminAuthStatus }> {
  const res = await fetch('/api/admin/password', {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    cache: 'no-store',
    body: JSON.stringify({ currentPassword, newPassword }),
  });
  const data = await parseJsonSafe<{
    token?: string;
    status?: AdminAuthStatus;
    error?: string;
  }>(res);
  if (!res.ok || !data?.token || !data?.status) {
    throw new Error(data?.error || 'Beheerwachtwoord wijzigen mislukt.');
  }
  return { token: data.token, status: data.status };
}

export async function fetchAdminPasswordHashRequest(
  token: string
): Promise<string> {
  const res = await fetch('/api/admin/password-hash', {
    method: 'GET',
    headers: { Authorization: `Bearer ${token}` },
    cache: 'no-store',
  });
  const data = await parseJsonSafe<{ hash?: string; error?: string }>(res);
  if (!res.ok || !data?.hash) {
    throw new Error(data?.error || 'Hash kon niet worden opgehaald.');
  }
  return data.hash;
}

export async function resetAdminVaultsRequest(token: string): Promise<{
  vaults: AdminVaultItem[];
  publicVaults: PublicVaultItem[];
}> {
  const res = await fetch('/api/admin/reset', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    cache: 'no-store',
  });
  const data = await parseJsonSafe<{
    vaults?: AdminVaultItem[];
    publicVaults?: PublicVaultItem[];
    error?: string;
  }>(res);
  if (!res.ok || !data?.vaults || !data?.publicVaults) {
    throw new Error(data?.error || 'Herstellen mislukt.');
  }
  return { vaults: data.vaults, publicVaults: data.publicVaults };
}
