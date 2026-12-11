import { useEffect, useRef, useState } from 'react';
import { Eye, EyeOff, KeyRound, LockOpen, MapPin, X } from 'lucide-react';
import type { PublicVaultItem } from '../types/vault';
import { getVaultColorMeta } from '../utils/vaultLogic';

interface PasswordUnlockModalProps {
  vault: PublicVaultItem;
  error: string | null;
  shakeNonce: number;
  isSubmitting?: boolean;
  onSubmitPassword: (password: string) => void;
  onCancel: () => void;
}

export function PasswordUnlockModal({
  vault,
  error,
  shakeNonce,
  isSubmitting = false,
  onSubmitPassword,
  onCancel,
}: PasswordUnlockModalProps) {
  const [value, setValue] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const colorMeta = getVaultColorMeta(vault.color);
  const hasQuestions = vault.questions.length > 0;

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    if (shakeNonce > 0) {
      setValue('');
      inputRef.current?.focus();
    }
  }, [shakeNonce]);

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

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!value || isSubmitting) return;
    onSubmitPassword(value);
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
        aria-labelledby="password-modal-title"
        data-testid="password-unlock-modal"
        className={`w-full max-h-[92dvh] overflow-y-auto rounded-3xl border border-[#DFE3EA] bg-white shadow-2xl shadow-[#14181F]/15 ${
          hasQuestions ? 'max-w-[780px]' : 'max-w-[420px]'
        }`}
      >
        <div
          className={
            hasQuestions
              ? 'grid grid-cols-1 md:grid-cols-[1fr_340px]'
              : 'block'
          }
        >
          {hasQuestions && (
            <div className="flex flex-col justify-between border-b md:border-b-0 md:border-r border-[#ECEFF4] bg-[#F8F9FB] p-6 sm:p-7">
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div
                      className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border font-mono text-base font-semibold tabular-nums ${colorMeta.badgeClasses}`}
                    >
                      {vault.number}
                    </div>
                    <div className="min-w-0">
                      <h2
                        id="password-modal-title"
                        className="font-display text-2xl font-semibold tracking-[-0.02em] text-[#14181F] truncate"
                      >
                        {vault.ownerName}
                      </h2>
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#5C6675]">
                        {vault.role && <span>{vault.role}</span>}
                        {vault.role && <span aria-hidden="true">·</span>}
                        <span>Stip {colorMeta.label}</span>
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={onCancel}
                    aria-label="Sluit wachtwoord-invoer"
                    className="flex md:hidden h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#E5E8EE] bg-white text-[#4A5362] hover:bg-[#ECEFF4] hover:text-[#14181F] cursor-pointer"
                  >
                    <X className="h-5 w-5" aria-hidden="true" />
                  </button>
                </div>

                {vault.location && (
                  <div className="mt-4 flex items-center gap-2 text-xs font-medium text-[#4A5362]">
                    <MapPin className="h-3.5 w-3.5 shrink-0 text-[#6B7482]" aria-hidden="true" />
                    <span>{vault.location}</span>
                  </div>
                )}

                <div className="mt-6 border-t border-[#E6E9EF] pt-5">
                  <h3 className="font-display text-sm font-semibold text-[#14181F]">
                    Zo kraak je de code
                  </h3>
                  <ol className="mt-3.5 space-y-3">
                    {vault.questions.map((question, idx) => (
                      <li
                        key={idx}
                        className="flex items-start gap-3 text-sm leading-relaxed text-[#242B35]"
                      >
                        <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border border-[#DFE3EA] bg-white font-mono text-xs font-semibold text-[#4A5362] tabular-nums">
                          {idx + 1}
                        </span>
                        <span>{question}</span>
                      </li>
                    ))}
                  </ol>
                </div>
              </div>
            </div>
          )}

          <div className="flex flex-col justify-between p-6 sm:p-7">
            <div className="flex items-start justify-between gap-4">
              {hasQuestions ? (
                <div>
                  <div className="flex items-center gap-2 text-xs font-medium text-[#5C6675]">
                    <KeyRound className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>Wachtwoord</span>
                  </div>
                  <p className="mt-0.5 text-sm font-medium text-[#14181F]">
                    Voer het wachtwoord in
                  </p>
                </div>
              ) : (
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-xs font-medium text-[#5C6675]">
                    <KeyRound className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span className="font-mono tabular-nums">
                      Kluis {vault.number}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>Wachtwoord</span>
                  </div>
                  <h2
                    id="password-modal-title"
                    className="mt-1 font-display text-2xl font-semibold tracking-[-0.02em] text-[#14181F] truncate"
                  >
                    {vault.ownerName}
                  </h2>
                </div>
              )}

              <button
                type="button"
                onClick={onCancel}
                aria-label="Sluit wachtwoord-invoer"
                className={`${
                  hasQuestions ? 'hidden md:flex' : 'flex'
                } h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#E5E8EE] bg-[#F7F8FA] text-[#4A5362] transition-colors hover:bg-[#ECEFF4] hover:text-[#14181F] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14181F] cursor-pointer`}
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="mt-6">
              <label
                htmlFor="vault-unlock-password"
                className="block text-xs font-medium text-[#333B48]"
              >
                Voer het wachtwoord in om de QR-code te openen
              </label>

              <div
                key={shakeNonce}
                className={`relative mt-2 ${
                  shakeNonce > 0 && error ? 'animate-pin-shake' : ''
                }`}
              >
                <input
                  ref={inputRef}
                  id="vault-unlock-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="off"
                  value={value}
                  onChange={(e) => setValue(e.target.value)}
                  placeholder="Wachtwoord"
                  className={`h-13 w-full rounded-2xl border-2 bg-[#FAFBFD] pl-4 pr-12 text-base text-[#14181F] transition-colors focus:bg-white focus:outline-none ${
                    error
                      ? 'border-[#DC2626]/60 focus:border-[#DC2626]'
                      : 'border-[#DCE1EA] focus:border-[#14181F]'
                  }`}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={
                    showPassword ? 'Verberg wachtwoord' : 'Toon wachtwoord'
                  }
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 flex h-10 w-10 items-center justify-center rounded-xl text-[#5C6675] hover:bg-[#ECEFF4] hover:text-[#14181F] cursor-pointer"
                >
                  {showPassword ? (
                    <EyeOff className="h-4.5 w-4.5" aria-hidden="true" />
                  ) : (
                    <Eye className="h-4.5 w-4.5" aria-hidden="true" />
                  )}
                </button>
              </div>

              <div className="mt-3 min-h-[40px]" aria-live="polite">
                {error ? (
                  <div data-testid="password-error-message">
                    <p className="text-sm font-medium text-[#DC2626]">
                      {error}
                    </p>
                    <p className="mt-0.5 text-xs text-[#6B7482]">
                      Controleer het wachtwoord en probeer het opnieuw.
                    </p>
                  </div>
                ) : (
                  <p className="text-xs text-[#6B7482]">
                    De kluis vergrendelt weer automatisch na het sluiten van de
                    QR-code.
                  </p>
                )}
              </div>

              <button
                type="submit"
                disabled={!value || isSubmitting}
                className="mt-4 flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl bg-[#14181F] px-6 py-3.5 text-sm font-semibold text-white transition-all duration-150 hover:bg-[#232A36] active:scale-[0.985] disabled:opacity-45 disabled:pointer-events-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14181F] focus-visible:ring-offset-2 cursor-pointer whitespace-nowrap"
              >
                <LockOpen className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{isSubmitting ? 'Controleren...' : 'Kluis openen'}</span>
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
