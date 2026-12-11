import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  Check,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  LockOpen,
  Maximize2,
  PauseCircle,
  PlayCircle,
  RotateCcw,
  ShieldCheck,
  X,
} from 'lucide-react';
import type {
  AdminAuthStatus,
  AdminVaultItem,
  QrErrorCorrectionLevel,
  VaultAuthType,
  VaultColor,
  VaultUpdateInput,
} from '../types/vault';
import {
  MIN_ADMIN_PASSWORD_LENGTH,
  QR_ERROR_CORRECTION_OPTIONS,
  VAULT_COLOR_OPTIONS,
  getQrErrorCorrectionMeta,
  parseQuestionsText,
  validateAdminPassword,
  validateVaultUpdate,
} from '../utils/vaultLogic';

interface VaultSettingsModalProps {
  vaults: AdminVaultItem[];
  adminStatus: AdminAuthStatus;
  vaultsLocked: boolean;
  onToggleVaultsLocked: (nextLocked: boolean) => Promise<void>;
  onSaveVault: (vaultId: string, update: VaultUpdateInput) => Promise<void>;
  onApplyQrErrorCorrectionAll: (level: QrErrorCorrectionLevel) => Promise<void>;
  onChangeAdminPassword: (
    currentPassword: string,
    newPassword: string
  ) => Promise<void>;
  onFetchAdminPasswordHash: () => Promise<string>;
  onResetDefaults: () => Promise<void>;
  onClose: () => void;
}

type SettingsTab = 'vaults' | 'security';

export function VaultSettingsModal({
  vaults,
  adminStatus,
  vaultsLocked,
  onToggleVaultsLocked,
  onSaveVault,
  onApplyQrErrorCorrectionAll,
  onChangeAdminPassword,
  onFetchAdminPasswordHash,
  onResetDefaults,
  onClose,
}: VaultSettingsModalProps) {
  const [activeTab, setActiveTab] = useState<SettingsTab>('vaults');
  const [activeId, setActiveId] = useState<string>(vaults[0]?.id ?? 'kluis-01');
  const activeVault = vaults.find((v) => v.id === activeId) ?? vaults[0];

  const [ownerName, setOwnerName] = useState(activeVault.ownerName);
  const [role, setRole] = useState(activeVault.role);
  const [location, setLocation] = useState(activeVault.location);
  const [color, setColor] = useState<VaultColor>(activeVault.color);
  const [questionsText, setQuestionsText] = useState(
    activeVault.questions.join('\n')
  );
  const [authType, setAuthType] = useState<VaultAuthType>(activeVault.authType);
  const [pin, setPin] = useState(activeVault.pin);
  const [password, setPassword] = useState('');
  const [qrValue, setQrValue] = useState(activeVault.qrValue);
  const [qrLabel, setQrLabel] = useState(activeVault.qrLabel);
  const [qrErrorCorrection, setQrErrorCorrection] =
    useState<QrErrorCorrectionLevel>(activeVault.qrErrorCorrection);
  // Show PIN codes directly by default (can still be hidden via toggle)
  const [showSecrets, setShowSecrets] = useState(true);
  const [errors, setErrors] = useState<{
    ownerName?: string;
    pin?: string;
    password?: string;
    qrValue?: string;
    general?: string;
  }>({});
  const [isSaving, setIsSaving] = useState(false);
  const [savedBanner, setSavedBanner] = useState(false);
  const [appliedAllBanner, setAppliedAllBanner] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [resetNonce, setResetNonce] = useState(0);
  const [previewQrUrl, setPreviewQrUrl] = useState<string | null>(null);
  const [qrPreviewOpen, setQrPreviewOpen] = useState(false);

  // Admin password tab state
  const [currentAdminPwd, setCurrentAdminPwd] = useState('');
  const [newAdminPwd, setNewAdminPwd] = useState('');
  const [confirmAdminPwd, setConfirmAdminPwd] = useState('');
  const [showAdminPwd, setShowAdminPwd] = useState(false);
  const [adminPwdError, setAdminPwdError] = useState<string | null>(null);
  const [adminSavedNotice, setAdminSavedNotice] = useState<string | null>(null);
  const [isUpdatingAdminPwd, setIsUpdatingAdminPwd] = useState(false);
  const [copiedHash, setCopiedHash] = useState(false);
  const [copyHashError, setCopyHashError] = useState<string | null>(null);
  const [isTogglingLockAll, setIsTogglingLockAll] = useState(false);
  const [lockAllError, setLockAllError] = useState<string | null>(null);

  useEffect(() => {
    const selected = vaults.find((v) => v.id === activeId) ?? vaults[0];
    if (!selected) return;
    setOwnerName(selected.ownerName);
    setRole(selected.role);
    setLocation(selected.location);
    setColor(selected.color);
    setQuestionsText(selected.questions.join('\n'));
    setAuthType(selected.authType);
    setPin(selected.pin);
    setPassword('');
    setQrValue(selected.qrValue);
    setQrLabel(selected.qrLabel);
    setQrErrorCorrection(selected.qrErrorCorrection);
    setErrors({});
    setSavedBanner(false);
    setAppliedAllBanner(false);
    setQrPreviewOpen(false);
    // Intentionally sync only when switching selected vault or after resetting defaults
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeId, resetNonce]);

  useEffect(() => {
    const trimmed = qrValue.trim();
    if (!trimmed) {
      setPreviewQrUrl(null);
      return;
    }
    let active = true;
    QRCode.toDataURL(trimmed, {
      width: 900,
      margin: 2,
      errorCorrectionLevel: qrErrorCorrection,
      color: { dark: '#14181F', light: '#FFFFFF' },
    })
      .then((url) => {
        if (active) setPreviewQrUrl(url);
      })
      .catch(() => {
        if (active) setPreviewQrUrl(null);
      });
    return () => {
      active = false;
    };
  }, [qrValue, qrErrorCorrection]);

  const buildCurrentInput = (): VaultUpdateInput => ({
    ownerName,
    role,
    location,
    color,
    questions: parseQuestionsText(questionsText),
    authType,
    pin,
    password,
    hasExistingPassword: activeVault.hasPassword,
    qrValue,
    qrLabel,
    qrErrorCorrection,
  });

  const isDirty =
    ownerName.trim() !== activeVault.ownerName ||
    role.trim() !== activeVault.role ||
    location.trim() !== activeVault.location ||
    color !== activeVault.color ||
    parseQuestionsText(questionsText).join('\n') !==
      activeVault.questions.join('\n') ||
    authType !== activeVault.authType ||
    (authType === 'pin' && pin !== activeVault.pin) ||
    (authType === 'password' && password.trim().length > 0) ||
    qrValue.trim() !== activeVault.qrValue ||
    qrLabel.trim() !== activeVault.qrLabel ||
    qrErrorCorrection !== activeVault.qrErrorCorrection;

  const persistCurrentVault = async (): Promise<boolean> => {
    if (isSaving) return false;

    const input = buildCurrentInput();
    const result = validateVaultUpdate(input);
    if (!result.valid) {
      setErrors(result.errors);
      setSavedBanner(false);
      return false;
    }

    setErrors({});
    setIsSaving(true);
    try {
      await onSaveVault(activeVault.id, input);
      setPassword('');
      setSavedBanner(true);
      setAppliedAllBanner(false);
      return true;
    } catch (err) {
      setErrors({
        general:
          err instanceof Error
            ? err.message
            : 'Opslaan mislukt. Probeer opnieuw.',
      });
      return false;
    } finally {
      setIsSaving(false);
    }
  };

  const handleSelectVaultId = async (nextId: string) => {
    if (nextId === activeId) return;
    if (activeTab === 'vaults' && isDirty) {
      const saved = await persistCurrentVault();
      if (!saved) return;
    }
    setActiveId(nextId);
  };

  const handleSafeClose = async () => {
    if (activeTab === 'vaults' && isDirty) {
      const input = buildCurrentInput();
      if (validateVaultUpdate(input).valid) {
        await persistCurrentVault();
      }
    }
    onClose();
  };

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        if (qrPreviewOpen) {
          setQrPreviewOpen(false);
          return;
        }
        void handleSafeClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  });

  const handleSubmitVault = async (event: React.FormEvent) => {
    event.preventDefault();
    await persistCurrentVault();
  };

  const handleApplyEcToAll = async () => {
    if (isSaving) return;
    setIsSaving(true);
    setErrors({});
    try {
      await onApplyQrErrorCorrectionAll(qrErrorCorrection);
      setAppliedAllBanner(true);
      setSavedBanner(false);
    } catch (err) {
      setErrors({
        general:
          err instanceof Error
            ? err.message
            : 'Foutmarge toepassen mislukt.',
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleReset = async () => {
    if (isSaving) return;
    setIsSaving(true);
    setErrors({});
    try {
      await onResetDefaults();
      setConfirmReset(false);
      setResetNonce((n) => n + 1);
    } catch (err) {
      setErrors({
        general:
          err instanceof Error ? err.message : 'Herstellen mislukt.',
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleSubmitAdminPassword = async (event: React.FormEvent) => {
    event.preventDefault();
    if (isUpdatingAdminPwd) return;

    if (!currentAdminPwd.trim()) {
      setAdminPwdError('Vul je huidige beheerwachtwoord in.');
      setAdminSavedNotice(null);
      return;
    }

    const err = validateAdminPassword(newAdminPwd);
    if (err) {
      setAdminPwdError(err);
      setAdminSavedNotice(null);
      return;
    }

    if (newAdminPwd.trim() !== confirmAdminPwd.trim()) {
      setAdminPwdError('De nieuwe wachtwoorden komen niet overeen.');
      setAdminSavedNotice(null);
      return;
    }

    setIsUpdatingAdminPwd(true);
    setAdminPwdError(null);
    setAdminSavedNotice(null);

    try {
      await onChangeAdminPassword(currentAdminPwd, newAdminPwd);
      setCurrentAdminPwd('');
      setNewAdminPwd('');
      setConfirmAdminPwd('');
      setAdminSavedNotice('Beheerwachtwoord veilig bijgewerkt.');
    } catch (error) {
      setAdminPwdError(
        error instanceof Error
          ? error.message
          : 'Beheerwachtwoord wijzigen mislukt.'
      );
    } finally {
      setIsUpdatingAdminPwd(false);
    }
  };

  const handleCopyAdminHash = async () => {
    setCopyHashError(null);
    setCopiedHash(false);
    try {
      const hash = await onFetchAdminPasswordHash();
      await navigator.clipboard.writeText(hash);
      setCopiedHash(true);
      window.setTimeout(() => setCopiedHash(false), 3000);
    } catch (error) {
      setCopyHashError(
        error instanceof Error
          ? error.message
          : 'Kon hash niet naar het klembord kopiëren.'
      );
    }
  };

  const handleToggleLockAllClick = async () => {
    if (isTogglingLockAll) return;
    setIsTogglingLockAll(true);
    setLockAllError(null);
    try {
      await onToggleVaultsLocked(!vaultsLocked);
    } catch (error) {
      setLockAllError(
        error instanceof Error
          ? error.message
          : 'Status van kluizen wijzigen mislukt.'
      );
    } finally {
      setIsTogglingLockAll(false);
    }
  };

  const leftVaults = vaults.filter((v) => v.side === 'left');
  const rightVaults = vaults.filter((v) => v.side === 'right');
  const ecMeta = getQrErrorCorrectionMeta(qrErrorCorrection);

  const renderVaultOption = (v: AdminVaultItem) => {
    const selected = v.id === activeVault.id;
    return (
      <button
        key={v.id}
        type="button"
        onClick={() => void handleSelectVaultId(v.id)}
        aria-pressed={selected}
        aria-label={`Bewerk kluis ${v.number} van ${v.ownerName}`}
        className={`flex min-h-[44px] items-center justify-between gap-2 rounded-xl px-3 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14181F] cursor-pointer ${
          selected
            ? 'bg-[#14181F] text-white'
            : 'bg-transparent text-[#2B323E] hover:bg-[#ECEFF4]'
        }`}
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <span
            className={`font-mono text-xs font-semibold tabular-nums ${
              selected ? 'text-white/80' : 'text-[#6B7482]'
            }`}
          >
            {v.number}
          </span>
          <span className="truncate text-sm font-medium">{v.ownerName}</span>
        </div>
        <span
          className={`hidden sm:inline-flex items-center gap-1 font-mono text-xs tabular-nums shrink-0 ${
            selected ? 'text-white/75' : 'text-[#8C96A6]'
          }`}
        >
          {v.authType === 'password' ? (
            <KeyRound className="h-3 w-3" aria-hidden="true" />
          ) : showSecrets ? (
            v.pin
          ) : (
            '••••'
          )}
        </span>
      </button>
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#14181F]/45 backdrop-blur-xs p-4 sm:p-6"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          void handleSafeClose();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-modal-title"
        data-testid="vault-settings-modal"
        className="flex max-h-[92dvh] w-full max-w-[920px] flex-col overflow-hidden rounded-3xl border border-[#DFE3EA] bg-white shadow-2xl shadow-[#14181F]/20"
      >
        {/* Top bar */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#ECEFF4] px-6 py-4">
          <div className="flex flex-wrap items-center gap-5">
            <div>
              <h2
                id="settings-modal-title"
                className="font-display text-xl font-semibold tracking-[-0.02em] text-[#14181F]"
              >
                Kluizen beheren
              </h2>
              <p className="mt-0.5 text-xs text-[#5C6675]">
                Beheer wordt automatisch vergrendeld zodra je dit venster sluit.
              </p>
            </div>

            <div
              role="tablist"
              aria-label="Beheeronderdelen"
              className="flex items-center gap-1 rounded-xl bg-[#F2F4F7] p-1"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'vaults'}
                onClick={() => setActiveTab('vaults')}
                className={`min-h-[36px] rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  activeTab === 'vaults'
                    ? 'bg-white text-[#14181F] shadow-xs'
                    : 'text-[#5C6675] hover:text-[#14181F]'
                }`}
              >
                Kluizen (8)
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'security'}
                onClick={() => {
                  setActiveTab('security');
                  setAdminSavedNotice(null);
                  setAdminPwdError(null);
                }}
                className={`min-h-[36px] rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  activeTab === 'security'
                    ? 'bg-white text-[#14181F] shadow-xs'
                    : 'text-[#5C6675] hover:text-[#14181F]'
                }`}
              >
                Beheerwachtwoord
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void handleSafeClose()}
            aria-label="Sluit en vergrendel beheer"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#E5E8EE] bg-[#F7F8FA] text-[#4A5362] transition-colors hover:bg-[#ECEFF4] hover:text-[#14181F] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14181F] cursor-pointer"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* One-click classroom pause / resume bar */}
        <div
          className={`flex flex-wrap items-center justify-between gap-3 border-b px-6 py-3.5 transition-colors ${
            vaultsLocked
              ? 'border-[#FDE68A] bg-[#FFFBEB]'
              : 'border-[#ECEFF4] bg-[#FAFBFD]'
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border ${
                vaultsLocked
                  ? 'border-[#FCD34D] bg-white text-[#B45309]'
                  : 'border-[#E2E6EC] bg-white text-[#4A5362]'
              }`}
            >
              {vaultsLocked ? (
                <Lock className="h-4 w-4" aria-hidden="true" />
              ) : (
                <LockOpen className="h-4 w-4" aria-hidden="true" />
              )}
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-[#14181F]">
                {vaultsLocked
                  ? 'Alle kluizen staan momenteel uit'
                  : 'Kluizen zijn actief voor leerlingen'}
              </p>
              <p className="text-xs text-[#5C6675]">
                {lockAllError ? (
                  <span className="text-[#DC2626] font-medium">{lockAllError}</span>
                ) : vaultsLocked ? (
                  'Leerlingen zien nu het pauzescherm en kunnen geen codes invoeren of QR-codes bekijken.'
                ) : (
                  'Zet alle kluizen met 1 klik uit om geopende QR-codes direct te sluiten en aandacht te vragen.'
                )}
              </p>
            </div>
          </div>

          <button
            type="button"
            data-testid="toggle-lock-all-btn"
            disabled={isTogglingLockAll}
            onClick={() => void handleToggleLockAllClick()}
            className={`inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-xl px-4 py-2 text-xs sm:text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:opacity-50 cursor-pointer whitespace-nowrap ${
              vaultsLocked
                ? 'bg-[#15803D] text-white hover:bg-[#166534] focus-visible:ring-[#15803D]'
                : 'bg-[#B45309] text-white hover:bg-[#92400E] focus-visible:ring-[#B45309]'
            }`}
          >
            {vaultsLocked ? (
              <>
                <PlayCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>
                  {isTogglingLockAll
                    ? 'Bezig...'
                    : 'Alle kluizen weer aanzetten'}
                </span>
              </>
            ) : (
              <>
                <PauseCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>
                  {isTogglingLockAll ? 'Bezig...' : 'Alle kluizen uitzetten'}
                </span>
              </>
            )}
          </button>
        </div>

        {activeTab === 'vaults' ? (
          <div className="grid min-h-0 flex-1 grid-cols-1 md:grid-cols-[248px_1fr] overflow-hidden">
            {/* Vault list selector */}
            <div className="border-b md:border-b-0 md:border-r border-[#ECEFF4] bg-[#F8F9FB] p-4 space-y-3 overflow-y-auto">
              <div>
                <div className="mb-1.5 flex items-center justify-between px-2 text-[11px] font-medium text-[#6B7482]">
                  <span>Linkerkolom</span>
                  <span className="font-mono tabular-nums">01–04</span>
                </div>
                <div className="grid grid-cols-2 md:grid-cols-1 gap-1">
                  {leftVaults.map(renderVaultOption)}
                </div>
              </div>

              <div className="border-t border-[#E6E9EF] pt-3">
                <div className="mb-1.5 flex items-center justify-between px-2 text-[11px] font-medium text-[#6B7482]">
                  <span>Rechterkolom</span>
                  <span className="font-mono tabular-nums">05–08</span>
                </div>
                <div className="grid grid-cols-2 md:grid-cols-1 gap-1">
                  {rightVaults.map(renderVaultOption)}
                </div>
              </div>
            </div>

            {/* Edit form with pinned footer */}
            <form
              onSubmit={handleSubmitVault}
              className="flex min-h-0 flex-col overflow-hidden"
            >
              <div className="flex-1 min-h-0 overflow-y-auto p-6 space-y-4">
                <div className="flex items-center justify-between border-b border-[#F0F2F6] pb-3">
                  <div className="text-sm font-semibold text-[#14181F]">
                    Kluis {activeVault.number}{' '}
                    <span className="font-normal text-[#6B7482]">
                      ·{' '}
                      {activeVault.side === 'left'
                        ? 'Linkerkolom'
                        : 'Rechterkolom'}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowSecrets((prev) => !prev)}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-[#4A5362] hover:bg-[#F4F5F7] hover:text-[#14181F] cursor-pointer whitespace-nowrap"
                  >
                    {showSecrets ? (
                      <>
                        <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Verberg codes</span>
                      </>
                    ) : (
                      <>
                        <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Toon codes</span>
                      </>
                    )}
                  </button>
                </div>

                {/* Owner name, Role, Location */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                  <div>
                    <label
                      htmlFor="vault-owner-name"
                      className="block text-xs font-medium text-[#333B48]"
                    >
                      Naam
                    </label>
                    <input
                      id="vault-owner-name"
                      type="text"
                      autoComplete="off"
                      value={ownerName}
                      onChange={(e) => {
                        setOwnerName(e.target.value);
                        setSavedBanner(false);
                      }}
                      maxLength={48}
                      className="mt-1.5 h-10 w-full rounded-xl border border-[#D8DEE7] bg-white px-3 text-sm text-[#14181F] focus:border-[#14181F] focus:outline-none focus:ring-2 focus:ring-[#14181F]/15"
                    />
                    {errors.ownerName && (
                      <p className="mt-1 text-xs text-[#DC2626]">
                        {errors.ownerName}
                      </p>
                    )}
                  </div>

                  <div>
                    <label
                      htmlFor="vault-role"
                      className="block text-xs font-medium text-[#333B48]"
                    >
                      Beroep / rol
                    </label>
                    <input
                      id="vault-role"
                      type="text"
                      autoComplete="off"
                      value={role}
                      onChange={(e) => {
                        setRole(e.target.value);
                        setSavedBanner(false);
                      }}
                      maxLength={48}
                      className="mt-1.5 h-10 w-full rounded-xl border border-[#D8DEE7] bg-white px-3 text-sm text-[#14181F] focus:border-[#14181F] focus:outline-none focus:ring-2 focus:ring-[#14181F]/15"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="vault-location"
                      className="block text-xs font-medium text-[#333B48]"
                    >
                      Locatie / lokaal
                    </label>
                    <input
                      id="vault-location"
                      type="text"
                      autoComplete="off"
                      value={location}
                      onChange={(e) => {
                        setLocation(e.target.value);
                        setSavedBanner(false);
                      }}
                      maxLength={48}
                      className="mt-1.5 h-10 w-full rounded-xl border border-[#D8DEE7] bg-white px-3 text-sm text-[#14181F] focus:border-[#14181F] focus:outline-none focus:ring-2 focus:ring-[#14181F]/15"
                    />
                  </div>
                </div>

                {/* Room color + Auth method + PIN/Password */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 items-start">
                  <div>
                    <span className="block text-xs font-medium text-[#333B48]">
                      Kleur stip
                    </span>
                    <div className="mt-1.5 grid grid-cols-2 gap-1 rounded-xl bg-[#F2F4F7] p-1">
                      {VAULT_COLOR_OPTIONS.map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            setColor(opt.id);
                            setSavedBanner(false);
                          }}
                          aria-pressed={color === opt.id}
                          className={`h-8 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                            color === opt.id
                              ? 'bg-white text-[#14181F] shadow-xs'
                              : 'text-[#5C6675] hover:text-[#14181F]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <span className="block text-xs font-medium text-[#333B48]">
                      Toegangsmethode
                    </span>
                    <div className="mt-1.5 grid grid-cols-2 gap-1 rounded-xl bg-[#F2F4F7] p-1">
                      <button
                        type="button"
                        onClick={() => {
                          setAuthType('pin');
                          setErrors((prev) => ({
                            ...prev,
                            password: undefined,
                          }));
                          setSavedBanner(false);
                        }}
                        aria-pressed={authType === 'pin'}
                        className={`flex h-9 items-center justify-center gap-1 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                          authType === 'pin'
                            ? 'bg-white text-[#14181F] shadow-xs'
                            : 'text-[#5C6675] hover:text-[#14181F]'
                        }`}
                      >
                        <Lock className="h-3 w-3" aria-hidden="true" />
                        <span>Pincode</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setAuthType('password');
                          setErrors((prev) => ({ ...prev, pin: undefined }));
                          setSavedBanner(false);
                        }}
                        aria-pressed={authType === 'password'}
                        className={`flex h-9 items-center justify-center gap-1 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                          authType === 'password'
                            ? 'bg-white text-[#14181F] shadow-xs'
                            : 'text-[#5C6675] hover:text-[#14181F]'
                        }`}
                      >
                        <KeyRound className="h-3 w-3" aria-hidden="true" />
                        <span>Wachtwoord</span>
                      </button>
                    </div>
                  </div>

                  {authType === 'pin' ? (
                    <div>
                      <label
                        htmlFor="vault-pin"
                        className="block text-xs font-medium text-[#333B48]"
                      >
                        Pincode (4 cijfers)
                      </label>
                      <input
                        id="vault-pin"
                        type={showSecrets ? 'text' : 'password'}
                        autoComplete="off"
                        inputMode="numeric"
                        value={pin}
                        onChange={(e) => {
                          const digitsOnly = e.target.value
                            .replace(/\D/g, '')
                            .slice(0, 4);
                          setPin(digitsOnly);
                          setSavedBanner(false);
                        }}
                        maxLength={4}
                        placeholder="1234"
                        className="mt-1.5 h-11 w-full rounded-xl border border-[#D8DEE7] bg-white px-3.5 font-mono text-sm tracking-[0.2em] text-[#14181F] tabular-nums focus:border-[#14181F] focus:outline-none focus:ring-2 focus:ring-[#14181F]/15"
                      />
                      {errors.pin && (
                        <p className="mt-1 text-xs text-[#DC2626]">
                          {errors.pin}
                        </p>
                      )}
                    </div>
                  ) : (
                    <div>
                      <label
                        htmlFor="vault-password"
                        className="block text-xs font-medium text-[#333B48]"
                      >
                        {activeVault.hasPassword
                          ? 'Nieuw wachtwoord (leeg = behouden)'
                          : 'Wachtwoord (min. 4 tekens)'}
                      </label>
                      <input
                        id="vault-password"
                        type={showSecrets ? 'text' : 'password'}
                        autoComplete="new-password"
                        value={password}
                        onChange={(e) => {
                          setPassword(e.target.value);
                          setSavedBanner(false);
                        }}
                        maxLength={64}
                        placeholder={
                          activeVault.hasPassword
                            ? '••••••••'
                            : 'Wachtwoord'
                        }
                        className="mt-1.5 h-11 w-full rounded-xl border border-[#D8DEE7] bg-white px-3.5 text-sm text-[#14181F] focus:border-[#14181F] focus:outline-none focus:ring-2 focus:ring-[#14181F]/15"
                      />
                      {errors.password && (
                        <p className="mt-1 text-xs text-[#DC2626]">
                          {errors.password}
                        </p>
                      )}
                    </div>
                  )}
                </div>

                {/* Code-cracking questions textarea */}
                <div>
                  <label
                    htmlFor="vault-questions"
                    className="block text-xs font-medium text-[#333B48]"
                  >
                    Vragen om de code te kraken (1 vraag per regel)
                  </label>
                  <textarea
                    id="vault-questions"
                    rows={4}
                    value={questionsText}
                    onChange={(e) => {
                      setQuestionsText(e.target.value);
                      setSavedBanner(false);
                    }}
                    placeholder="Voer elke vraag op een nieuwe regel in..."
                    className="mt-1.5 w-full rounded-xl border border-[#D8DEE7] bg-white px-3.5 py-2.5 text-sm leading-relaxed text-[#14181F] focus:border-[#14181F] focus:outline-none focus:ring-2 focus:ring-[#14181F]/15"
                  />
                </div>

                {/* QR content, label, and live preview */}
                <div className="grid grid-cols-1 sm:grid-cols-[1fr_124px] gap-4 items-start border-t border-[#F0F2F6] pt-4">
                  <div className="space-y-3">
                    <div>
                      <label
                        htmlFor="vault-qr-value"
                        className="block text-xs font-medium text-[#333B48]"
                      >
                        QR-code inhoud (link of tekst)
                      </label>
                      <input
                        id="vault-qr-value"
                        type="text"
                        autoComplete="off"
                        value={qrValue}
                        onChange={(e) => {
                          setQrValue(e.target.value);
                          setSavedBanner(false);
                        }}
                        maxLength={500}
                        className="mt-1.5 h-10 w-full rounded-xl border border-[#D8DEE7] bg-white px-3 font-mono text-xs text-[#14181F] focus:border-[#14181F] focus:outline-none focus:ring-2 focus:ring-[#14181F]/15"
                      />
                      {errors.qrValue && (
                        <p className="mt-1 text-xs text-[#DC2626]">
                          {errors.qrValue}
                        </p>
                      )}
                    </div>

                    <div>
                      <label
                        htmlFor="vault-qr-label"
                        className="block text-xs font-medium text-[#333B48]"
                      >
                        Interne omschrijving
                      </label>
                      <input
                        id="vault-qr-label"
                        type="text"
                        autoComplete="off"
                        value={qrLabel}
                        onChange={(e) => {
                          setQrLabel(e.target.value);
                          setSavedBanner(false);
                        }}
                        maxLength={80}
                        className="mt-1.5 h-10 w-full rounded-xl border border-[#D8DEE7] bg-white px-3 text-sm text-[#14181F] focus:border-[#14181F] focus:outline-none focus:ring-2 focus:ring-[#14181F]/15"
                      />
                    </div>
                  </div>

                  {/* Live clickable QR Preview (opens large scan test view) */}
                  <div className="flex flex-col items-center">
                    <span className="text-xs font-medium text-[#5C6675]">
                      Voorbeeld ({qrErrorCorrection})
                    </span>
                    <button
                      type="button"
                      disabled={!previewQrUrl}
                      onClick={() => setQrPreviewOpen(true)}
                      data-testid="settings-qr-preview-btn"
                      aria-label={`Vergroot QR-code voorbeeld voor kluis ${activeVault.number} om te testen`}
                      className="group relative mt-1.5 flex h-[112px] w-[112px] items-center justify-center rounded-xl border border-[#E2E6EC] bg-white p-2 transition-all hover:border-[#14181F] hover:shadow-sm active:scale-[0.97] disabled:pointer-events-none disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14181F] cursor-pointer"
                    >
                      {previewQrUrl ? (
                        <>
                          <img
                            src={previewQrUrl}
                            alt={`Voorbeeld QR-code kluis ${activeVault.number}`}
                            data-testid="settings-qr-preview"
                            data-error-correction={qrErrorCorrection}
                            className="h-full w-full object-contain"
                          />
                          <span
                            aria-hidden="true"
                            className="absolute right-1.5 bottom-1.5 flex h-6 w-6 items-center justify-center rounded-lg bg-[#14181F]/85 text-white opacity-0 shadow-xs transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
                          >
                            <Maximize2 className="h-3.5 w-3.5" />
                          </span>
                        </>
                      ) : (
                        <span className="text-[11px] text-[#8C96A6]">
                          Geen QR
                        </span>
                      )}
                    </button>
                    {previewQrUrl && (
                      <span className="mt-1 text-[11px] text-[#6B7482]">
                        Tik om te testen
                      </span>
                    )}
                  </div>
                </div>

                {/* QR Error Correction Level selector */}
                <div className="border-t border-[#F0F2F6] pt-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-medium text-[#333B48]">
                      QR-code foutmarge (herstelcapaciteit)
                    </span>
                    <button
                      type="button"
                      disabled={isSaving}
                      onClick={handleApplyEcToAll}
                      className="min-h-[32px] rounded-lg px-2 py-1 text-xs font-medium text-[#4A5362] hover:bg-[#F2F4F7] hover:text-[#14181F] disabled:opacity-45 cursor-pointer whitespace-nowrap"
                    >
                      Pas {qrErrorCorrection} ({ecMeta.percent}) toe op alle 8
                    </button>
                  </div>

                  <div
                    role="group"
                    aria-label="QR-code foutmarge"
                    className="mt-2 grid grid-cols-4 gap-1.5 rounded-xl bg-[#F2F4F7] p-1"
                  >
                    {QR_ERROR_CORRECTION_OPTIONS.map((option) => {
                      const isSelected = qrErrorCorrection === option.level;
                      return (
                        <button
                          key={option.level}
                          type="button"
                          onClick={() => {
                            setQrErrorCorrection(option.level);
                            setSavedBanner(false);
                            setAppliedAllBanner(false);
                          }}
                          aria-pressed={isSelected}
                          aria-label={`Foutmarge ${option.level}, ${option.label}, ${option.percent}`}
                          className={`flex min-h-[42px] flex-col items-center justify-center rounded-lg px-2 py-1.5 text-center transition-colors cursor-pointer ${
                            isSelected
                              ? 'bg-white text-[#14181F] shadow-xs'
                              : 'text-[#5C6675] hover:text-[#14181F]'
                          }`}
                        >
                          <span className="font-mono text-xs font-semibold tabular-nums">
                            {option.level} · {option.percent}
                          </span>
                          <span className="text-[10px] leading-tight opacity-80">
                            {option.label}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  <p className="mt-1.5 text-xs text-[#6B7482]">
                    {ecMeta.description}
                  </p>
                </div>

                {errors.general && (
                  <p className="text-xs font-medium text-[#DC2626]">
                    {errors.general}
                  </p>
                )}
              </div>

              {/* Pinned Footer Actions — always visible on iPad without scrolling */}
              <div className="shrink-0 flex flex-wrap items-center justify-between gap-3 border-t border-[#ECEFF4] bg-white px-6 py-3.5">
                {confirmReset ? (
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-[#5C6675]">
                      Alle 8 kluizen resetten?
                    </span>
                    <button
                      type="button"
                      disabled={isSaving}
                      onClick={handleReset}
                      className="min-h-[40px] rounded-xl bg-[#DC2626] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#B91C1C] disabled:opacity-45 cursor-pointer whitespace-nowrap"
                    >
                      Ja, herstel
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmReset(false)}
                      className="min-h-[40px] rounded-xl border border-[#DFE3EA] bg-white px-3 py-2 text-xs font-medium text-[#4A5362] hover:bg-[#F4F5F7] cursor-pointer whitespace-nowrap"
                    >
                      Annuleer
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmReset(true)}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium text-[#5C6675] hover:bg-[#F4F5F7] hover:text-[#14181F] cursor-pointer whitespace-nowrap"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Standaard herstellen</span>
                  </button>
                )}

                <div className="flex items-center gap-3">
                  {isDirty && !savedBanner && (
                    <span className="text-xs font-medium text-[#B45309]">
                      Niet opgeslagen
                    </span>
                  )}
                  {savedBanner && (
                    <span
                      data-testid="settings-saved-notice"
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-[#15803D]"
                    >
                      <Check className="h-4 w-4" aria-hidden="true" />
                      Opgeslagen
                    </span>
                  )}
                  {appliedAllBanner && (
                    <span
                      data-testid="settings-applied-all-notice"
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-[#15803D]"
                    >
                      <Check className="h-4 w-4" aria-hidden="true" />
                      Toegepast op alle 8
                    </span>
                  )}
                  <button
                    type="submit"
                    disabled={isSaving}
                    className="min-h-[44px] rounded-xl bg-[#14181F] px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#232A36] disabled:opacity-45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14181F] focus-visible:ring-offset-2 cursor-pointer whitespace-nowrap"
                  >
                    {isSaving ? 'Opslaan...' : 'Wijzigingen opslaan'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        ) : (
          /* Beheerwachtwoord tab */
          <form
            onSubmit={handleSubmitAdminPassword}
            className="mx-auto flex min-h-0 w-full max-w-[560px] flex-1 flex-col justify-between overflow-y-auto p-6 sm:p-8"
          >
            <div className="space-y-5">
              <div className="flex items-start gap-3.5">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#E5E8EE] bg-[#F7F8FA] text-[#14181F]">
                  <ShieldCheck className="h-5 w-5" aria-hidden="true" />
                </div>
                <div>
                  <h3 className="font-display text-base font-semibold text-[#14181F]">
                    Serverbeveiliging voor kluisbeheer
                  </h3>
                  <p className="mt-1 text-sm text-[#5C6675]">
                    Het beheerwachtwoord wordt versleuteld op de server
                    gecontroleerd en nooit in de browser opgeslagen.
                  </p>
                </div>
              </div>

              <div className="border-t border-[#F0F2F6] pt-4 space-y-3.5">
                <div className="flex items-center justify-between gap-3 text-xs text-[#5C6675]">
                  <span>Huidige status</span>
                  <span
                    data-testid="admin-password-status"
                    className={`font-medium ${
                      adminStatus.source === 'env'
                        ? 'text-[#15803D]'
                        : 'text-[#B45309]'
                    }`}
                  >
                    {adminStatus.source === 'env'
                      ? 'Vast ingesteld (blijft behouden bij updates)'
                      : 'Tijdelijk opgeslagen (vervalt bij site-update)'}
                  </span>
                </div>

                {adminStatus.source === 'env' ? (
                  <p className="rounded-2xl border border-[#BBF7D0] bg-[#F0FDF4] p-4 text-sm text-[#166534]">
                    Je beheerwachtwoord is vast ingesteld via de
                    server-variabele{' '}
                    <span className="font-mono text-xs font-semibold">
                      ADMIN_PASSWORD
                    </span>{' '}
                    of{' '}
                    <span className="font-mono text-xs font-semibold">
                      ADMIN_PASSWORD_HASH
                    </span>
                    . Het blijft automatisch bewaard bij elke update van de
                    site.
                  </p>
                ) : (
                  <>
                    <div
                      data-testid="permanent-password-guide"
                      className="rounded-2xl border border-[#E5E8EE] bg-[#F8F9FB] p-4 space-y-2.5"
                    >
                      <p className="text-xs font-semibold text-[#14181F]">
                        Nooit meer opnieuw instellen bij updates (zonder database)
                      </p>
                      <p className="text-xs leading-relaxed text-[#4A5362]">
                        Zonder database begint de server na elke update leeg.
                        Stel éénmalig{' '}
                        <span className="font-mono font-semibold text-[#14181F]">
                          ADMIN_PASSWORD
                        </span>{' '}
                        in bij <strong>Variables &amp; Secrets</strong>{' '}
                        (Cloudflare Workers/Pages, Cloud Run of AI Studio) met
                        jouw wachtwoord — of gebruik de versleutelde variant{' '}
                        <span className="font-mono font-semibold text-[#14181F]">
                          ADMIN_PASSWORD_HASH
                        </span>
                        .
                      </p>
                      <div className="flex flex-wrap items-center gap-2.5 pt-1">
                        <button
                          type="button"
                          data-testid="copy-admin-hash-btn"
                          onClick={() => void handleCopyAdminHash()}
                          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[#D8DEE7] bg-white px-3 py-1.5 text-xs font-medium text-[#14181F] transition-colors hover:border-[#B8C0CC] hover:bg-[#F4F5F7] cursor-pointer"
                        >
                          {copiedHash ? (
                            <>
                              <Check
                                className="h-3.5 w-3.5 text-[#15803D]"
                                aria-hidden="true"
                              />
                              <span className="text-[#15803D]">
                                Hash gekopieerd
                              </span>
                            </>
                          ) : (
                            <>
                              <Copy
                                className="h-3.5 w-3.5 text-[#4A5362]"
                                aria-hidden="true"
                              />
                              <span>Kopieer ADMIN_PASSWORD_HASH</span>
                            </>
                          )}
                        </button>
                        {copyHashError && (
                          <span className="text-xs text-[#DC2626]">
                            {copyHashError}
                          </span>
                        )}
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="current-admin-password"
                        className="block text-xs font-medium text-[#333B48]"
                      >
                        Huidig beheerwachtwoord
                      </label>
                      <div className="relative mt-1.5">
                        <input
                          id="current-admin-password"
                          type={showAdminPwd ? 'text' : 'password'}
                          autoComplete="current-password"
                          value={currentAdminPwd}
                          onChange={(e) => {
                            setCurrentAdminPwd(e.target.value);
                            setAdminPwdError(null);
                            setAdminSavedNotice(null);
                          }}
                          maxLength={64}
                          placeholder="Huidig wachtwoord"
                          className="h-11 w-full rounded-xl border border-[#D8DEE7] bg-white pl-3.5 pr-11 text-sm text-[#14181F] focus:border-[#14181F] focus:outline-none focus:ring-2 focus:ring-[#14181F]/15"
                        />
                        <button
                          type="button"
                          onClick={() => setShowAdminPwd((prev) => !prev)}
                          aria-label={
                            showAdminPwd
                              ? 'Verberg wachtwoorden'
                              : 'Toon wachtwoorden'
                          }
                          className="absolute right-1.5 top-1/2 -translate-y-1/2 flex h-8 w-8 items-center justify-center rounded-lg text-[#5C6675] hover:bg-[#F2F4F7] hover:text-[#14181F] cursor-pointer"
                        >
                          {showAdminPwd ? (
                            <EyeOff className="h-4 w-4" aria-hidden="true" />
                          ) : (
                            <Eye className="h-4 w-4" aria-hidden="true" />
                          )}
                        </button>
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="new-admin-password"
                        className="block text-xs font-medium text-[#333B48]"
                      >
                        Nieuw beheerwachtwoord (minimaal{' '}
                        {MIN_ADMIN_PASSWORD_LENGTH} tekens)
                      </label>
                      <input
                        id="new-admin-password"
                        type={showAdminPwd ? 'text' : 'password'}
                        autoComplete="new-password"
                        value={newAdminPwd}
                        onChange={(e) => {
                          setNewAdminPwd(e.target.value);
                          setAdminPwdError(null);
                          setAdminSavedNotice(null);
                        }}
                        maxLength={64}
                        placeholder="Nieuw wachtwoord"
                        className="mt-1.5 h-11 w-full rounded-xl border border-[#D8DEE7] bg-white px-3.5 text-sm text-[#14181F] focus:border-[#14181F] focus:outline-none focus:ring-2 focus:ring-[#14181F]/15"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="confirm-admin-password"
                        className="block text-xs font-medium text-[#333B48]"
                      >
                        Herhaal nieuw beheerwachtwoord
                      </label>
                      <input
                        id="confirm-admin-password"
                        type={showAdminPwd ? 'text' : 'password'}
                        autoComplete="new-password"
                        value={confirmAdminPwd}
                        onChange={(e) => {
                          setConfirmAdminPwd(e.target.value);
                          setAdminPwdError(null);
                          setAdminSavedNotice(null);
                        }}
                        maxLength={64}
                        placeholder="Herhaal nieuw wachtwoord"
                        className="mt-1.5 h-11 w-full rounded-xl border border-[#D8DEE7] bg-white px-3.5 text-sm text-[#14181F] focus:border-[#14181F] focus:outline-none focus:ring-2 focus:ring-[#14181F]/15"
                      />
                    </div>
                  </>
                )}

                {adminPwdError && (
                  <p className="text-xs font-medium text-[#DC2626]">
                    {adminPwdError}
                  </p>
                )}
              </div>
            </div>

            {adminStatus.source !== 'env' && (
              <div className="mt-8 flex flex-wrap items-center justify-end gap-3 border-t border-[#ECEFF4] pt-4">
                {adminSavedNotice && (
                  <span
                    data-testid="admin-saved-notice"
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-[#15803D]"
                  >
                    <Check className="h-4 w-4" aria-hidden="true" />
                    {adminSavedNotice}
                  </span>
                )}
                <button
                  type="submit"
                  disabled={
                    isUpdatingAdminPwd ||
                    !currentAdminPwd ||
                    !newAdminPwd ||
                    !confirmAdminPwd
                  }
                  className="min-h-[44px] rounded-xl bg-[#14181F] px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#232A36] disabled:opacity-45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14181F] focus-visible:ring-offset-2 cursor-pointer whitespace-nowrap"
                >
                  {isUpdatingAdminPwd
                    ? 'Opslaan...'
                    : 'Beheerwachtwoord wijzigen'}
                </button>
              </div>
            )}
          </form>
        )}
      </div>

      {/* Enlarged QR scan test lightbox */}
      {qrPreviewOpen && previewQrUrl && (
        <div
          className="fixed inset-0 z-60 flex items-center justify-center bg-[#14181F]/65 backdrop-blur-xs p-3 sm:p-5"
          role="presentation"
          data-testid="settings-qr-test-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setQrPreviewOpen(false);
            }
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="settings-qr-test-title"
            data-testid="settings-qr-test-modal"
            className="flex max-h-[96dvh] w-full max-w-[640px] flex-col rounded-3xl border border-[#DFE3EA] bg-white p-5 sm:p-6 shadow-2xl shadow-[#14181F]/30"
          >
            <div className="flex items-center justify-between gap-4">
              <div className="min-w-0 flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                <h3
                  id="settings-qr-test-title"
                  className="font-display text-xl sm:text-2xl font-semibold tracking-[-0.02em] text-[#14181F] truncate"
                >
                  {ownerName.trim() || activeVault.ownerName}
                </h3>
                <span className="font-mono text-xs text-[#5C6675] tabular-nums whitespace-nowrap">
                  Kluis {activeVault.number} · Foutmarge {qrErrorCorrection} (
                  {ecMeta.percent})
                </span>
              </div>

              <button
                type="button"
                onClick={() => setQrPreviewOpen(false)}
                aria-label="Sluit QR-testweergave"
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#E5E8EE] bg-[#F7F8FA] text-[#4A5362] transition-colors hover:bg-[#ECEFF4] hover:text-[#14181F] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14181F] cursor-pointer"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <div className="mt-4 flex flex-col items-center">
              <div className="flex h-[min(82vw,60dvh,500px)] w-[min(82vw,60dvh,500px)] items-center justify-center rounded-2xl border border-[#E2E6EC] bg-white p-3 sm:p-4 shadow-[0_1px_3px_rgba(20,24,31,0.04)]">
                <img
                  src={previewQrUrl}
                  alt={`Vergrote test QR-code voor kluis ${activeVault.number}`}
                  data-testid="settings-qr-test-image"
                  data-error-correction={qrErrorCorrection}
                  className="h-full w-full object-contain"
                />
              </div>
            </div>

            <div className="mt-4 border-t border-[#ECEFF4] pt-4">
              <button
                type="button"
                onClick={() => setQrPreviewOpen(false)}
                className="flex min-h-[52px] w-full items-center justify-center rounded-2xl bg-[#14181F] px-6 py-3.5 text-sm font-semibold text-white transition-all duration-150 hover:bg-[#232A36] active:scale-[0.985] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14181F] focus-visible:ring-offset-2 cursor-pointer whitespace-nowrap"
              >
                Terug naar beheer
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
