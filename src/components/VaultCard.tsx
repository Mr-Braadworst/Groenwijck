import { KeyRound, Lock, LockOpen } from 'lucide-react';
import type { PublicVaultItem } from '../types/vault';
import { getVaultColorMeta } from '../utils/vaultLogic';

interface VaultCardProps {
  vault: PublicVaultItem;
  isUnlocked: boolean;
  onSelect: (vaultId: string) => void;
}

export function VaultCard({ vault, isUnlocked, onSelect }: VaultCardProps) {
  const isLeft = vault.side === 'left';
  const colorMeta = getVaultColorMeta(vault.color);
  const authLabel = vault.authType === 'password' ? 'Wachtwoord' : 'Pincode';
  const subtitleText = [vault.role, vault.location].filter(Boolean).join(' · ');

  return (
    <button
      type="button"
      onClick={() => onSelect(vault.id)}
      data-testid={`vault-card-${vault.number}`}
      data-locked={isUnlocked ? 'false' : 'true'}
      data-auth-type={vault.authType}
      aria-label={`Kluis ${vault.number} van ${vault.ownerName}${
        vault.role ? `, ${vault.role}` : ''
      }, stip ${colorMeta.label.toLowerCase()}, ${
        isUnlocked
          ? 'ontgrendeld'
          : `vergrendeld met ${authLabel.toLowerCase()}, tik om vragen en invoer te openen`
      }`}
      className={`group relative flex w-full min-h-[108px] lg:min-h-[124px] items-center justify-between gap-3 lg:gap-4 rounded-2xl border px-4 py-4 lg:px-6 lg:py-5 text-left transition-all duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14181F] focus-visible:ring-offset-2 focus-visible:ring-offset-[#F4F5F7] active:scale-[0.988] cursor-pointer ${
        isUnlocked
          ? 'border-[#15803D]/35 bg-[#F4FBF6] shadow-sm'
          : 'border-[#DFE3EA] bg-white shadow-[0_1px_2px_rgba(20,24,31,0.04)] hover:border-[#B8C0CC] hover:bg-[#FAFBFD]'
      }`}
    >
      {/* Subtle architectural hinge marks on outer door edge */}
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute top-5 bottom-5 flex flex-col justify-between ${
          isLeft ? 'left-1.5' : 'right-1.5'
        }`}
      >
        <span className="block h-3.5 w-[3px] rounded-full bg-[#E2E6EC] group-hover:bg-[#CBD2DC] transition-colors" />
        <span className="block h-3.5 w-[3px] rounded-full bg-[#E2E6EC] group-hover:bg-[#CBD2DC] transition-colors" />
      </span>

      <div
        className={`flex min-w-0 items-center gap-3.5 lg:gap-5 ${
          isLeft ? 'pl-1.5 lg:pl-2' : ''
        }`}
      >
        {/* Machined recessed locker number tinted by Groenwijck room color */}
        <div
          className={`flex h-11 w-11 lg:h-14 lg:w-14 shrink-0 items-center justify-center rounded-xl border font-mono text-sm lg:text-lg font-semibold tabular-nums transition-colors ${
            isUnlocked
              ? 'border-[#15803D]/25 bg-[#15803D] text-white'
              : `${colorMeta.badgeClasses} group-hover:border-[#14181F] group-hover:bg-[#14181F] group-hover:text-white`
          }`}
        >
          {vault.number}
        </div>

        {/* Owner & clean unboxed metadata */}
        <div className="min-w-0">
          <div className="flex items-baseline gap-2 min-w-0">
            <span className="font-display text-base md:text-lg lg:text-[20px] font-semibold tracking-[-0.015em] text-[#14181F] truncate">
              {vault.ownerName}
            </span>
            <span className="hidden lg:inline text-xs font-medium text-[#6B7482] whitespace-nowrap shrink-0">
              {colorMeta.label}
            </span>
          </div>
          <div className="mt-1 flex items-center gap-1.5 text-xs lg:text-[13px] text-[#5C6675] min-w-0">
            {isUnlocked ? (
              <span className="font-medium text-[#15803D] whitespace-nowrap">
                Ontgrendeld · QR actief
              </span>
            ) : (
              <span className="truncate">
                {subtitleText || `Kluis ${vault.number} · ${authLabel}`}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Tactile circular lock dial */}
      <div
        className={`flex h-11 w-11 lg:h-[52px] lg:w-[52px] shrink-0 items-center justify-center rounded-full border transition-colors ${
          !isLeft ? 'mr-1.5 lg:mr-2' : ''
        } ${
          isUnlocked
            ? 'border-[#15803D]/30 bg-[#15803D]/10 text-[#15803D]'
            : 'border-[#E2E6EC] bg-[#F7F8FA] text-[#4A5362] group-hover:border-[#CBD2DC] group-hover:text-[#14181F]'
        }`}
      >
        {isUnlocked ? (
          <LockOpen
            className="h-[18px] w-[18px] lg:h-5 lg:w-5"
            strokeWidth={2}
            aria-hidden="true"
          />
        ) : vault.authType === 'password' ? (
          <KeyRound
            className="h-[18px] w-[18px] lg:h-5 lg:w-5"
            strokeWidth={2}
            aria-hidden="true"
          />
        ) : (
          <Lock
            className="h-[18px] w-[18px] lg:h-5 lg:w-5"
            strokeWidth={2}
            aria-hidden="true"
          />
        )}
      </div>
    </button>
  );
}
