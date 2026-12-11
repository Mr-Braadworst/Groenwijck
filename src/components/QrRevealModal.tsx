import { useEffect } from 'react';
import { Lock, LockOpen, X } from 'lucide-react';
import type { PublicVaultItem, QrErrorCorrectionLevel } from '../types/vault';

interface QrRevealModalProps {
  vault: PublicVaultItem;
  qrDataUrl: string;
  qrErrorCorrection: QrErrorCorrectionLevel;
  onCloseAndLock: () => void;
}

function isSafeQrDataUrl(url: string): boolean {
  return /^data:image\/(png|svg\+xml);base64,[A-Za-z0-9+/=]+$/.test(url);
}

export function QrRevealModal({
  vault,
  qrDataUrl,
  qrErrorCorrection,
  onCloseAndLock,
}: QrRevealModalProps) {
  const safeQrUrl = isSafeQrDataUrl(qrDataUrl) ? qrDataUrl : null;

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCloseAndLock();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onCloseAndLock]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#14181F]/55 backdrop-blur-xs p-3 sm:p-5"
      role="presentation"
      data-testid="qr-modal-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onCloseAndLock();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="qr-modal-title"
        data-testid="qr-reveal-modal"
        className="flex max-h-[96dvh] w-full max-w-[640px] flex-col rounded-3xl border border-[#DFE3EA] bg-white p-5 sm:p-6 shadow-2xl shadow-[#14181F]/25"
      >
        {/* Compact header so maximum height goes to the QR code */}
        <div className="flex items-center justify-between gap-4">
          <div className="min-w-0 flex items-baseline gap-3">
            <h2
              id="qr-modal-title"
              className="font-display text-xl sm:text-2xl font-semibold tracking-[-0.02em] text-[#14181F] truncate"
            >
              {vault.ownerName}
            </h2>
            <div className="flex items-center gap-1.5 text-xs font-medium text-[#15803D] whitespace-nowrap shrink-0">
              <LockOpen className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Ontgrendeld</span>
              <span aria-hidden="true" className="text-[#9AA3B0]">
                ·
              </span>
              <span className="font-mono tabular-nums text-[#5C6675]">
                Kluis {vault.number}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={onCloseAndLock}
            aria-label="Sluit QR-code en vergrendel kluis"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#E5E8EE] bg-[#F7F8FA] text-[#4A5362] transition-colors hover:bg-[#ECEFF4] hover:text-[#14181F] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14181F] cursor-pointer"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Extra-large, high-contrast server-generated QR code plate */}
        <div className="mt-4 flex flex-col items-center">
          <div className="flex h-[min(82vw,60dvh,500px)] w-[min(82vw,60dvh,500px)] items-center justify-center rounded-2xl border border-[#E2E6EC] bg-white p-3 sm:p-4 shadow-[0_1px_3px_rgba(20,24,31,0.04)]">
            {safeQrUrl ? (
              <img
                src={safeQrUrl}
                alt={`QR-code voor kluis ${vault.number} van ${vault.ownerName}`}
                data-testid="vault-qr-image"
                data-error-correction={qrErrorCorrection}
                className="h-full w-full object-contain"
              />
            ) : (
              <p className="text-center text-sm text-[#DC2626]">
                QR-code kon niet veilig worden weergegeven.
              </p>
            )}
          </div>
        </div>

        {/* Primary close/lock CTA */}
        <div className="mt-4 border-t border-[#ECEFF4] pt-4">
          <button
            type="button"
            onClick={onCloseAndLock}
            className="flex min-h-[52px] w-full items-center justify-center gap-2.5 rounded-2xl bg-[#14181F] px-6 py-3.5 text-sm font-semibold text-white transition-all duration-150 hover:bg-[#232A36] active:scale-[0.985] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14181F] focus-visible:ring-offset-2 cursor-pointer whitespace-nowrap"
          >
            <Lock className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Sluiten en vergrendelen</span>
          </button>
        </div>
      </div>
    </div>
  );
}
