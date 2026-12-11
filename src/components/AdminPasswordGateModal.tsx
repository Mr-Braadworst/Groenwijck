import { useEffect, useRef, useState } from 'react';
import { Eye, EyeOff, ShieldCheck, X } from 'lucide-react';
import {
  MIN_ADMIN_PASSWORD_LENGTH,
  validateAdminPassword,
} from '../utils/vaultLogic';

interface AdminPasswordGateModalProps {
  mode: 'setup' | 'login';
  onAuthenticate: (password: string) => Promise<void>;
  onCancel: () => void;
}

export function AdminPasswordGateModal({
  mode,
  onAuthenticate,
  onCancel,
}: AdminPasswordGateModalProps) {
  const [value, setValue] = useState('');
  const [confirmValue, setConfirmValue] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [shakeNonce, setShakeNonce] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const isSetup = mode === 'setup';

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCancel();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onCancel]);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (isSubmitting) return;

    if (isSetup) {
      const validationError = validateAdminPassword(value);
      if (validationError) {
        setError(validationError);
        setShakeNonce((n) => n + 1);
        return;
      }
      if (value.trim() !== confirmValue.trim()) {
        setError('De twee wachtwoorden komen niet overeen.');
        setShakeNonce((n) => n + 1);
        return;
      }
    } else if (!value) {
      return;
    }

    setIsSubmitting(true);
    setError(null);
    try {
      await onAuthenticate(value);
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Onjuist beheerwachtwoord. Probeer opnieuw.';
      setError(message);
      setShakeNonce((n) => n + 1);
      if (!isSetup) {
        setValue('');
      }
      inputRef.current?.focus();
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#14181F]/45 backdrop-blur-xs p-4 sm:p-6"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onCancel();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="admin-gate-title"
        data-testid="admin-gate-modal"
        data-mode={mode}
        className="w-full max-w-[420px] rounded-3xl border border-[#DFE3EA] bg-white p-6 sm:p-7 shadow-2xl shadow-[#14181F]/15"
      >
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs font-medium text-[#5C6675]">
              <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Beheerbeveiliging</span>
            </div>
            <h2
              id="admin-gate-title"
              className="mt-1 font-display text-xl font-semibold tracking-[-0.02em] text-[#14181F]"
            >
              {isSetup ? 'Stel beheerwachtwoord in' : 'Kluizen beheren'}
            </h2>
          </div>

          <button
            type="button"
            onClick={onCancel}
            aria-label="Sluit beheerwachtwoord"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#E5E8EE] bg-[#F7F8FA] text-[#4A5362] transition-colors hover:bg-[#ECEFF4] hover:text-[#14181F] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14181F] cursor-pointer"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5">
          <label
            htmlFor="admin-gate-password"
            className="block text-xs font-medium text-[#333B48]"
          >
            {isSetup
              ? `Kies een wachtwoord (minimaal ${MIN_ADMIN_PASSWORD_LENGTH} tekens) zodat alleen de beheerder de kluizen kan aanpassen`
              : 'Voer het beheerwachtwoord in om instellingen aan te passen'}
          </label>

          <div
            key={shakeNonce}
            className={`relative mt-2 ${
              shakeNonce > 0 && error ? 'animate-pin-shake' : ''
            }`}
          >
            <input
              ref={inputRef}
              id="admin-gate-password"
              type={showPassword ? 'text' : 'password'}
              autoComplete={isSetup ? 'new-password' : 'current-password'}
              value={value}
              onChange={(e) => {
                setValue(e.target.value);
                setError(null);
              }}
              placeholder={
                isSetup ? 'Nieuw beheerwachtwoord' : 'Beheerwachtwoord'
              }
              className={`h-12 w-full rounded-2xl border-2 bg-[#FAFBFD] pl-4 pr-12 text-sm text-[#14181F] transition-colors focus:bg-white focus:outline-none ${
                error
                  ? 'border-[#DC2626]/60 focus:border-[#DC2626]'
                  : 'border-[#DCE1EA] focus:border-[#14181F]'
              }`}
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={
                showPassword
                  ? 'Verberg beheerwachtwoord'
                  : 'Toon beheerwachtwoord'
              }
              className="absolute right-1.5 top-1/2 -translate-y-1/2 flex h-9 w-9 items-center justify-center rounded-xl text-[#5C6675] hover:bg-[#ECEFF4] hover:text-[#14181F] cursor-pointer"
            >
              {showPassword ? (
                <EyeOff className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Eye className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          </div>

          {isSetup && (
            <div className="mt-3">
              <label
                htmlFor="admin-gate-password-confirm"
                className="block text-xs font-medium text-[#333B48]"
              >
                Herhaal beheerwachtwoord
              </label>
              <input
                id="admin-gate-password-confirm"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                value={confirmValue}
                onChange={(e) => {
                  setConfirmValue(e.target.value);
                  setError(null);
                }}
                placeholder="Herhaal wachtwoord"
                className="mt-1.5 h-12 w-full rounded-2xl border-2 border-[#DCE1EA] bg-[#FAFBFD] px-4 text-sm text-[#14181F] transition-colors focus:border-[#14181F] focus:bg-white focus:outline-none"
              />
            </div>
          )}

          <div className="mt-2.5 min-h-[24px]" aria-live="polite">
            {error && (
              <p
                data-testid="admin-gate-error"
                className="text-xs font-medium text-[#DC2626]"
              >
                {error}
              </p>
            )}
          </div>

          <button
            type="submit"
            disabled={!value || (isSetup && !confirmValue) || isSubmitting}
            className="mt-3 flex min-h-[48px] w-full items-center justify-center rounded-2xl bg-[#14181F] px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#232A36] disabled:opacity-45 disabled:pointer-events-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14181F] focus-visible:ring-offset-2 cursor-pointer whitespace-nowrap"
          >
            {isSubmitting
              ? 'Bezig...'
              : isSetup
                ? 'Wachtwoord instellen en openen'
                : 'Beheer openen'}
          </button>

          {isSetup && (
            <p className="mt-3 text-center text-[11px] leading-relaxed text-[#6B7482]">
              Tip: zet{' '}
              <span className="font-mono font-medium text-[#333B48]">
                ADMIN_PASSWORD
              </span>{' '}
              éénmalig in Cloudflare / Cloud Run / AI Studio Secrets zodat dit
              wachtwoord bij elke update behouden blijft.
            </p>
          )}
        </form>
      </div>
    </div>
  );
}
