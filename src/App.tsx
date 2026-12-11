import { useCallback, useEffect, useState } from 'react';
import { Lock, PauseCircle, Settings2 } from 'lucide-react';
import { AdminPasswordGateModal } from './components/AdminPasswordGateModal';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PasswordUnlockModal } from './components/PasswordUnlockModal';
import { PinPadModal } from './components/PinPadModal';
import { PWAInstallButton } from './components/PWAInstallButton';
import { QrRevealModal } from './components/QrRevealModal';
import { VaultCard } from './components/VaultCard';
import { VaultSettingsModal } from './components/VaultSettingsModal';
import {
  applyQrErrorCorrectionAllRequest,
  changeAdminPasswordRequest,
  fetchAdminPasswordHashRequest,
  fetchAdminStatus,
  fetchAdminVaults,
  fetchPublicVaults,
  loginAdminRequest,
  logoutAdminRequest,
  resetAdminVaultsRequest,
  setVaultsLockedRequest,
  setupAdminPasswordRequest,
  unlockVaultRequest,
  updateAdminVaultRequest,
} from './services/vaultApi';
import type {
  AdminAuthStatus,
  AdminVaultItem,
  PublicVaultItem,
  QrErrorCorrectionLevel,
  UnlockedQrSession,
  VaultUpdateInput,
} from './types/vault';
import {
  PIN_LENGTH,
  isSingleDigit,
  purgeLegacyClientSecrets,
  splitVaultColumns,
} from './utils/vaultLogic';

export default function App() {
  const [vaults, setVaults] = useState<PublicVaultItem[]>([]);
  const [vaultsLocked, setVaultsLocked] = useState(false);
  const [loadingError, setLoadingError] = useState<string | null>(null);

  // Unlock modal state (zero secrets stored in browser)
  const [selectedVaultId, setSelectedVaultId] = useState<string | null>(null);
  const [enteredPin, setEnteredPin] = useState('');
  const [lastFailedPin, setLastFailedPin] = useState<string | null>(null);
  const [wrongDigitIndices, setWrongDigitIndices] = useState<number[]>([]);
  const [unlockError, setUnlockError] = useState<string | null>(null);
  const [shakeNonce, setShakeNonce] = useState(0);
  const [isVerifyingUnlock, setIsVerifyingUnlock] = useState(false);

  // Server-verified unlocked QR session (cleared immediately on dismiss -> auto-lock)
  const [unlockedQr, setUnlockedQr] = useState<UnlockedQrSession | null>(null);
  const [lastLockedNotice, setLastLockedNotice] = useState<string | null>(null);

  // Admin session state — Bearer token lives strictly in React memory, never in localStorage
  const [adminGateMode, setAdminGateMode] = useState<'setup' | 'login' | null>(
    null
  );
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [adminVaults, setAdminVaults] = useState<AdminVaultItem[] | null>(null);
  const [adminStatus, setAdminStatus] = useState<AdminAuthStatus>({
    configured: true,
    source: 'claimed',
  });

  const applyVaultsLocked = useCallback((locked: boolean) => {
    setVaultsLocked(locked);
    if (locked) {
      setSelectedVaultId(null);
      setUnlockedQr(null);
      setEnteredPin('');
      setLastFailedPin(null);
      setWrongDigitIndices([]);
      setUnlockError(null);
      setLastLockedNotice(null);
    }
  }, []);

  // Load public vault list from server, purge legacy secrets, and keep iPads in sync with teacher pause mode
  useEffect(() => {
    purgeLegacyClientSecrets();
    let active = true;

    const syncPublicState = async (isInitial: boolean) => {
      try {
        const data = await fetchPublicVaults();
        if (!active) return;
        setVaults(data.vaults);
        applyVaultsLocked(data.vaultsLocked);
        setLoadingError(null);
      } catch (err) {
        if (active && isInitial) {
          setLoadingError(
            err instanceof Error
              ? err.message
              : 'Kluizen konden niet worden geladen.'
          );
        }
      }
    };

    void syncPublicState(true);

    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void syncPublicState(false);
      }
    }, 5000);

    const handleResumeSync = () => {
      if (document.visibilityState === 'visible') {
        void syncPublicState(false);
      }
    };

    window.addEventListener('focus', handleResumeSync);
    document.addEventListener('visibilitychange', handleResumeSync);

    return () => {
      active = false;
      window.clearInterval(intervalId);
      window.removeEventListener('focus', handleResumeSync);
      document.removeEventListener('visibilitychange', handleResumeSync);
    };
  }, [applyVaultsLocked]);

  // Auto-dismiss subtle re-lock confirmation notice after 4 seconds
  useEffect(() => {
    if (!lastLockedNotice) return;
    const timer = window.setTimeout(() => {
      setLastLockedNotice(null);
    }, 4000);
    return () => window.clearTimeout(timer);
  }, [lastLockedNotice]);

  const { left: leftVaults, right: rightVaults } = splitVaultColumns(vaults);

  const selectedVault = selectedVaultId
    ? vaults.find((v) => v.id === selectedVaultId) ?? null
    : null;

  const unlockedVault = unlockedQr
    ? vaults.find((v) => v.id === unlockedQr.vaultId) ?? null
    : null;

  const handleSelectVault = useCallback(
    (vaultId: string) => {
      if (vaultsLocked) return;
      setSelectedVaultId(vaultId);
      setUnlockedQr(null);
      setEnteredPin('');
      setLastFailedPin(null);
      setWrongDigitIndices([]);
      setUnlockError(null);
      setLastLockedNotice(null);
    },
    [vaultsLocked]
  );

  const handleCancelUnlock = useCallback(() => {
    setSelectedVaultId(null);
    setEnteredPin('');
    setLastFailedPin(null);
    setWrongDigitIndices([]);
    setUnlockError(null);
    setIsVerifyingUnlock(false);
  }, []);

  const verifyPinAttempt = useCallback(
    async (vaultId: string, pinAttempt: string) => {
      setIsVerifyingUnlock(true);
      try {
        const result = await unlockVaultRequest(vaultId, { pin: pinAttempt });
        if (result.vaultsLocked) {
          applyVaultsLocked(true);
          return;
        }
        if (result.unlocked && result.qrDataUrl && result.qrErrorCorrection) {
          setSelectedVaultId(null);
          setEnteredPin('');
          setLastFailedPin(null);
          setWrongDigitIndices([]);
          setUnlockError(null);
          setUnlockedQr({
            vaultId,
            qrDataUrl: result.qrDataUrl,
            qrErrorCorrection: result.qrErrorCorrection,
          });
          return;
        }

        setEnteredPin('');
        if (result.rateLimited) {
          setUnlockError(
            result.error || 'Even wachten voor de volgende poging.'
          );
          setShakeNonce((n) => n + 1);
          return;
        }

        setLastFailedPin(pinAttempt);
        setWrongDigitIndices(result.wrongDigitIndices ?? []);
        setUnlockError(result.error || 'Onjuiste pincode.');
        setShakeNonce((n) => n + 1);
      } finally {
        setIsVerifyingUnlock(false);
      }
    },
    [applyVaultsLocked]
  );

  const handleDigit = useCallback(
    (digit: string) => {
      if (!selectedVaultId || isVerifyingUnlock || !isSingleDigit(digit)) {
        return;
      }
      setEnteredPin((prev) => {
        if (prev.length >= PIN_LENGTH) return prev;
        const next = prev + digit;
        if (next.length === PIN_LENGTH) {
          void verifyPinAttempt(selectedVaultId, next);
        }
        return next;
      });
    },
    [isVerifyingUnlock, selectedVaultId, verifyPinAttempt]
  );

  const handleBackspace = useCallback(() => {
    if (isVerifyingUnlock) return;
    setEnteredPin((prev) => {
      if (prev.length > 0) {
        return prev.slice(0, -1);
      }
      setLastFailedPin(null);
      setWrongDigitIndices([]);
      setUnlockError(null);
      return prev;
    });
  }, [isVerifyingUnlock]);

  const handleClearPin = useCallback(() => {
    if (isVerifyingUnlock) return;
    setEnteredPin('');
    setLastFailedPin(null);
    setWrongDigitIndices([]);
    setUnlockError(null);
  }, [isVerifyingUnlock]);

  const handleSubmitPassword = useCallback(
    async (password: string) => {
      if (!selectedVaultId || isVerifyingUnlock) return;
      setIsVerifyingUnlock(true);
      try {
        const result = await unlockVaultRequest(selectedVaultId, { password });
        if (result.vaultsLocked) {
          applyVaultsLocked(true);
          return;
        }
        if (result.unlocked && result.qrDataUrl && result.qrErrorCorrection) {
          setSelectedVaultId(null);
          setUnlockError(null);
          setUnlockedQr({
            vaultId: selectedVaultId,
            qrDataUrl: result.qrDataUrl,
            qrErrorCorrection: result.qrErrorCorrection,
          });
          return;
        }
        setUnlockError(result.error || 'Onjuist wachtwoord. Probeer opnieuw.');
        setShakeNonce((n) => n + 1);
      } finally {
        setIsVerifyingUnlock(false);
      }
    },
    [applyVaultsLocked, isVerifyingUnlock, selectedVaultId]
  );

  const handleCloseQrAndLock = useCallback(() => {
    const closingVault = unlockedQr
      ? vaults.find((v) => v.id === unlockedQr.vaultId)
      : null;
    setUnlockedQr(null);
    setSelectedVaultId(null);
    setEnteredPin('');
    setLastFailedPin(null);
    setWrongDigitIndices([]);
    setUnlockError(null);
    if (closingVault) {
      setLastLockedNotice(
        `Kluis ${closingVault.number} (${closingVault.ownerName}) is automatisch vergrendeld.`
      );
    }
  }, [unlockedQr, vaults]);

  const handleOpenSettings = async () => {
    try {
      const status = await fetchAdminStatus();
      setAdminStatus(status);
      setAdminGateMode(status.configured ? 'login' : 'setup');
    } catch {
      setAdminGateMode('login');
    }
  };

  const handleAdminAuthenticate = async (password: string) => {
    const authResult =
      adminGateMode === 'setup'
        ? await setupAdminPasswordRequest(password)
        : await loginAdminRequest(password);

    const adminData = await fetchAdminVaults(authResult.token);
    setAdminToken(authResult.token);
    setAdminStatus(adminData.adminStatus);
    setAdminVaults(adminData.vaults);
    applyVaultsLocked(adminData.vaultsLocked);
    setAdminGateMode(null);
  };

  const handleCloseSettings = () => {
    if (adminToken) {
      void logoutAdminRequest(adminToken);
    }
    setAdminToken(null);
    setAdminVaults(null);
  };

  const handleSaveVault = async (vaultId: string, update: VaultUpdateInput) => {
    if (!adminToken) throw new Error('Beheersessie verlopen.');
    const result = await updateAdminVaultRequest(adminToken, vaultId, update);
    setAdminVaults(result.vaults);
    setVaults(result.publicVaults);
  };

  const handleApplyQrErrorCorrectionAll = async (
    level: QrErrorCorrectionLevel
  ) => {
    if (!adminToken) throw new Error('Beheersessie verlopen.');
    const result = await applyQrErrorCorrectionAllRequest(adminToken, level);
    setAdminVaults(result.vaults);
    setVaults(result.publicVaults);
  };

  const handleChangeAdminPassword = async (
    currentPassword: string,
    newPassword: string
  ) => {
    if (!adminToken) throw new Error('Beheersessie verlopen.');
    const result = await changeAdminPasswordRequest(
      adminToken,
      currentPassword,
      newPassword
    );
    setAdminToken(result.token);
    setAdminStatus(result.status);
  };

  const handleResetDefaults = async () => {
    if (!adminToken) throw new Error('Beheersessie verlopen.');
    const result = await resetAdminVaultsRequest(adminToken);
    setAdminVaults(result.vaults);
    setVaults(result.publicVaults);
  };

  const handleFetchAdminPasswordHash = async () => {
    if (!adminToken) throw new Error('Beheersessie verlopen.');
    return fetchAdminPasswordHashRequest(adminToken);
  };

  const handleToggleVaultsLocked = async (nextLocked: boolean) => {
    if (!adminToken) throw new Error('Beheersessie verlopen.');
    const result = await setVaultsLockedRequest(adminToken, nextLocked);
    applyVaultsLocked(result.vaultsLocked);
  };

  return (
    <div className="flex min-h-dvh flex-col bg-[#F4F5F7] text-[#14181F] pb-[env(safe-area-inset-bottom)]">
      {/* Clean top bar */}
      <header className="border-b border-[#E2E6EC] bg-white/90 pt-[env(safe-area-inset-top)] backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:px-8">
          <div className="flex items-center gap-2 min-w-0">
            {vaultsLocked && (
              <span
                data-testid="header-paused-indicator"
                className="inline-flex items-center gap-2 text-xs sm:text-sm font-medium text-[#B45309]"
              >
                <span
                  aria-hidden="true"
                  className="h-2 w-2 rounded-full bg-[#D97706] shrink-0"
                />
                <span>Kluizen staan uit</span>
              </span>
            )}
          </div>
          <div className="flex items-center gap-3">
            <PWAInstallButton />
            <button
              type="button"
              onClick={handleOpenSettings}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#DFE3EA] bg-white px-4 py-2 text-xs sm:text-sm font-medium text-[#14181F] transition-colors hover:border-[#B8C0CC] hover:bg-[#F7F8FA] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14181F] cursor-pointer whitespace-nowrap shrink-0"
            >
              <Settings2 className="h-4 w-4 text-[#4A5362]" aria-hidden="true" />
              <span>Kluizen beheren</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main iPad-centered 8-vault wall (4 left, 4 right) */}
      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col justify-center px-4 py-6 sm:px-6 lg:px-8 sm:py-8">
        {lastLockedNotice && !vaultsLocked && (
          <div className="mb-4 flex justify-end">
            <div
              role="status"
              aria-live="polite"
              data-testid="auto-lock-notice"
              className="flex items-center gap-2 text-xs sm:text-sm font-medium text-[#333B48]"
            >
              <Lock
                className="h-4 w-4 text-[#15803D] shrink-0"
                aria-hidden="true"
              />
              <span>{lastLockedNotice}</span>
            </div>
          </div>
        )}

        {loadingError ? (
          <div className="mx-auto max-w-md rounded-2xl border border-[#FCA5A5] bg-[#FEF2F2] p-6 text-center text-sm text-[#B91C1C]">
            {loadingError}
          </div>
        ) : vaultsLocked ? (
          <section
            aria-label="Kluizen tijdelijk uitgezet"
            data-testid="vaults-paused-screen"
            className="mx-auto flex w-full max-w-lg flex-col items-center rounded-3xl border border-[#DFE3EA] bg-white px-7 py-10 sm:px-10 sm:py-12 text-center shadow-[0_1px_3px_rgba(20,24,31,0.05)]"
          >
            <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-[#FDE68A] bg-[#FFFBEB] text-[#B45309]">
              <PauseCircle className="h-8 w-8" strokeWidth={1.9} aria-hidden="true" />
            </div>
            <h1 className="mt-5 font-display text-2xl sm:text-3xl font-semibold tracking-[-0.02em] text-[#14181F]">
              Luister even naar de docent
            </h1>
            <p className="mt-2.5 max-w-sm text-sm sm:text-base leading-relaxed text-[#5C6675]">
              De kluizen staan tijdelijk uit. Zodra de docent ze weer aanzet kun
              je direct verder met codes invoeren en QR-codes scannen.
            </p>
          </section>
        ) : (
          /* Symmetrical 2-column locker wall: 4 left (01-04), 4 right (05-08) */
          <section
            aria-label="Overzicht van 8 persoonlijke kluizen"
            className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_1px_minmax(0,1fr)] gap-6 sm:gap-5 lg:gap-10 items-stretch"
          >
            {/* Left bank: 4 vaults */}
            <div
              data-testid="vault-column-left"
              className="flex min-w-0 flex-col gap-3.5 sm:gap-4"
            >
              {leftVaults.map((vault) => (
                <VaultCard
                  key={vault.id}
                  vault={vault}
                  isUnlocked={unlockedQr?.vaultId === vault.id}
                  onSelect={handleSelectVault}
                />
              ))}
            </div>

            {/* Subtle architectural vertical spine separating left 4 and right 4 */}
            <div
              aria-hidden="true"
              className="hidden sm:block w-px bg-[#DFE3EA] my-2"
            />

            {/* Right bank: 4 vaults */}
            <div
              data-testid="vault-column-right"
              className="flex min-w-0 flex-col gap-3.5 sm:gap-4"
            >
              {rightVaults.map((vault) => (
                <VaultCard
                  key={vault.id}
                  vault={vault}
                  isUnlocked={unlockedQr?.vaultId === vault.id}
                  onSelect={handleSelectVault}
                />
              ))}
            </div>
          </section>
        )}
      </main>

      {/* PIN pad or Password unlock overlay verified on server */}
      {selectedVault &&
        !unlockedQr &&
        (selectedVault.authType === 'password' ? (
          <PasswordUnlockModal
            vault={selectedVault}
            error={unlockError}
            shakeNonce={shakeNonce}
            isSubmitting={isVerifyingUnlock}
            onSubmitPassword={handleSubmitPassword}
            onCancel={handleCancelUnlock}
          />
        ) : (
          <PinPadModal
            vault={selectedVault}
            enteredPin={enteredPin}
            lastFailedPin={lastFailedPin}
            wrongDigitIndices={wrongDigitIndices}
            pinError={unlockError}
            shakeNonce={shakeNonce}
            isSubmitting={isVerifyingUnlock}
            onDigit={handleDigit}
            onBackspace={handleBackspace}
            onClear={handleClearPin}
            onCancel={handleCancelUnlock}
          />
        ))}

      {/* Server-generated QR reveal overlay — closing automatically locks the vault */}
      {unlockedQr && unlockedVault && (
        <QrRevealModal
          vault={unlockedVault}
          qrDataUrl={unlockedQr.qrDataUrl}
          qrErrorCorrection={unlockedQr.qrErrorCorrection}
          onCloseAndLock={handleCloseQrAndLock}
        />
      )}

      {/* Server-backed Admin setup / login gate */}
      {adminGateMode && (
        <AdminPasswordGateModal
          mode={adminGateMode}
          onAuthenticate={handleAdminAuthenticate}
          onCancel={() => setAdminGateMode(null)}
        />
      )}

      {/* Authenticated settings / Vault management modal */}
      {adminToken && adminVaults && (
        <VaultSettingsModal
          vaults={adminVaults}
          adminStatus={adminStatus}
          vaultsLocked={vaultsLocked}
          onToggleVaultsLocked={handleToggleVaultsLocked}
          onSaveVault={handleSaveVault}
          onApplyQrErrorCorrectionAll={handleApplyQrErrorCorrectionAll}
          onChangeAdminPassword={handleChangeAdminPassword}
          onFetchAdminPasswordHash={handleFetchAdminPasswordHash}
          onResetDefaults={handleResetDefaults}
          onClose={handleCloseSettings}
        />
      )}
      <OfflineIndicator />
    </div>
  );
}
