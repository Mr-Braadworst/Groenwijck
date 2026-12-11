import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Download, PlusSquare, Share, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export function PWAInstallButton() {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  useEffect(() => {
    if (!showIOSGuide) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setShowIOSGuide(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [showIOSGuide]);

  // Hide automatically when already launched as an installed standalone Home Screen app
  if (isInstalled) {
    return null;
  }

  // Chromium / Android / Desktop direct install prompt
  if (isInstallable) {
    return (
      <button
        type="button"
        data-testid="pwa-install-btn"
        onClick={() => {
          void install();
        }}
        className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#14181F] bg-[#14181F] px-4 py-2 text-xs sm:text-sm font-medium text-white transition-colors hover:bg-[#232A36] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14181F] focus-visible:ring-offset-2 cursor-pointer whitespace-nowrap shrink-0"
      >
        <Download className="h-4 w-4" aria-hidden="true" />
        <span>Zet op startscherm</span>
      </button>
    );
  }

  // iPadOS / iOS Safari guided "Zet op beginscherm" instructions
  if (isIOS) {
    return (
      <>
        <button
          type="button"
          data-testid="pwa-ios-install-btn"
          onClick={() => setShowIOSGuide(true)}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#DFE3EA] bg-white px-4 py-2 text-xs sm:text-sm font-medium text-[#14181F] transition-colors hover:border-[#B8C0CC] hover:bg-[#F7F8FA] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14181F] cursor-pointer whitespace-nowrap shrink-0"
        >
          <PlusSquare className="h-4 w-4 text-[#4A5362]" aria-hidden="true" />
          <span>Zet op startscherm</span>
        </button>

        {showIOSGuide &&
          createPortal(
            <div
              className="fixed inset-0 z-50 flex items-center justify-center bg-[#14181F]/45 backdrop-blur-xs p-4 sm:p-6"
              role="presentation"
              onClick={(e) => {
                if (e.target === e.currentTarget) {
                  setShowIOSGuide(false);
                }
              }}
            >
              <div
                role="dialog"
                aria-modal="true"
                aria-labelledby="ios-install-title"
                data-testid="pwa-ios-guide-modal"
                className="w-full max-w-[440px] rounded-3xl border border-[#DFE3EA] bg-white p-6 shadow-2xl shadow-[#14181F]/20"
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="flex items-center gap-3.5">
                    <img
                      src="/apple-touch-icon.png"
                      alt="Groenwijck app-icoon"
                      className="h-14 w-14 rounded-2xl border border-[#E2E6EC] shadow-xs shrink-0"
                    />
                    <div>
                      <h2
                        id="ios-install-title"
                        className="font-display text-lg font-semibold tracking-[-0.02em] text-[#14181F]"
                      >
                        Als app op je iPad zetten
                      </h2>
                      <p className="mt-0.5 text-xs text-[#5C6675]">
                        Opent schermvullend zonder adresbalk in Safari.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowIOSGuide(false)}
                    aria-label="Sluit instructies"
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#E5E8EE] bg-[#F7F8FA] text-[#4A5362] transition-colors hover:bg-[#ECEFF4] hover:text-[#14181F] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14181F] cursor-pointer"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>

                <ol className="mt-5 space-y-3 text-sm text-[#2B323E]">
                  <li className="flex items-start gap-3 rounded-2xl border border-[#ECEFF4] bg-[#FAFBFD] p-3.5">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-[#14181F] font-mono text-xs font-semibold text-white">
                      1
                    </span>
                    <span className="leading-snug">
                      Tik rechtsboven in Safari op de{' '}
                      <strong className="font-semibold text-[#14181F]">
                        Deel-knop
                      </strong>{' '}
                      <Share
                        className="inline-block h-4 w-4 -mt-0.5 text-[#14181F]"
                        aria-hidden="true"
                      />
                      .
                    </span>
                  </li>
                  <li className="flex items-start gap-3 rounded-2xl border border-[#ECEFF4] bg-[#FAFBFD] p-3.5">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-[#14181F] font-mono text-xs font-semibold text-white">
                      2
                    </span>
                    <span className="leading-snug">
                      Scroll in het menu omlaag en tik op{' '}
                      <strong className="font-semibold text-[#14181F]">
                        Zet op beginscherm
                      </strong>
                      .
                    </span>
                  </li>
                  <li className="flex items-start gap-3 rounded-2xl border border-[#ECEFF4] bg-[#FAFBFD] p-3.5">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-[#14181F] font-mono text-xs font-semibold text-white">
                      3
                    </span>
                    <span className="leading-snug">
                      Tik rechtsboven op{' '}
                      <strong className="font-semibold text-[#14181F]">
                        Voeg toe
                      </strong>{' '}
                      — <strong className="font-semibold">Groenwijck</strong>{' '}
                      staat nu als app op je startscherm.
                    </span>
                  </li>
                </ol>

                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="mt-5 flex min-h-[46px] w-full items-center justify-center rounded-2xl bg-[#14181F] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#232A36] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14181F] focus-visible:ring-offset-2 cursor-pointer"
                >
                  Begrepen
                </button>
              </div>
            </div>,
            document.body
          )}
      </>
    );
  }

  return null;
}
