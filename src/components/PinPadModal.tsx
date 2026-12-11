import { useEffect } from 'react';
import { AlertCircle, Check, Delete, Lock, MapPin, X } from 'lucide-react';
import type { PublicVaultItem } from '../types/vault';
import {
  PIN_LENGTH,
  buildQuestionFeedbackList,
  formatDigitNumberList,
  getVaultColorMeta,
} from '../utils/vaultLogic';

interface PinPadModalProps {
  vault: PublicVaultItem;
  enteredPin: string;
  lastFailedPin: string | null;
  wrongDigitIndices: number[];
  pinError: string | null;
  shakeNonce: number;
  isSubmitting?: boolean;
  onDigit: (digit: string) => void;
  onBackspace: () => void;
  onClear: () => void;
  onCancel: () => void;
}

const KEYPAD_ROWS = [
  ['1', '2', '3'],
  ['4', '5', '6'],
  ['7', '8', '9'],
] as const;

export function PinPadModal({
  vault,
  enteredPin,
  lastFailedPin,
  wrongDigitIndices,
  pinError,
  shakeNonce,
  isSubmitting = false,
  onDigit,
  onBackspace,
  onClear,
  onCancel,
}: PinPadModalProps) {
  const colorMeta = getVaultColorMeta(vault.color);
  const hasQuestions = vault.questions.length > 0;
  const hasEvaluatedAttempt = Boolean(lastFailedPin);
  const showingEvaluatedSlots = hasEvaluatedAttempt && enteredPin.length === 0;
  const wrongSet = new Set(wrongDigitIndices);

  const questionFeedbackList = buildQuestionFeedbackList(
    vault,
    wrongDigitIndices,
    hasEvaluatedAttempt
  );

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCancel();
      } else if (isSubmitting) {
        return;
      } else if (event.key === 'Backspace') {
        event.preventDefault();
        onBackspace();
      } else if (/^\d$/.test(event.key)) {
        event.preventDefault();
        onDigit(event.key);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isSubmitting, onBackspace, onCancel, onDigit]);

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
        aria-labelledby="pin-modal-title"
        data-testid="pin-pad-modal"
        className={`w-full max-h-[92dvh] overflow-y-auto rounded-3xl border border-[#DFE3EA] bg-white shadow-2xl shadow-[#14181F]/15 ${
          hasQuestions ? 'max-w-[860px]' : 'max-w-[400px]'
        }`}
      >
        <div
          className={
            hasQuestions
              ? 'grid grid-cols-1 md:grid-cols-[1fr_368px]'
              : 'block'
          }
        >
          {/* Left panel: Vault identity + Code-cracking questions with per-digit mistake highlights */}
          {hasQuestions && (
            <div
              data-testid="vault-questions-panel"
              className="flex flex-col justify-between border-b md:border-b-0 md:border-r border-[#ECEFF4] bg-[#F8F9FB] p-6 sm:p-7"
            >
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
                        id="pin-modal-title"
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

                  {/* Mobile-only close button when stacked */}
                  <button
                    type="button"
                    onClick={onCancel}
                    aria-label="Sluit pincode-invoer"
                    className="flex md:hidden h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#E5E8EE] bg-white text-[#4A5362] hover:bg-[#ECEFF4] hover:text-[#14181F] cursor-pointer"
                  >
                    <X className="h-5 w-5" aria-hidden="true" />
                  </button>
                </div>

                {vault.location && (
                  <div className="mt-4 flex items-center gap-2 text-xs font-medium text-[#4A5362]">
                    <MapPin
                      className="h-3.5 w-3.5 shrink-0 text-[#6B7482]"
                      aria-hidden="true"
                    />
                    <span>{vault.location}</span>
                  </div>
                )}

                <div className="mt-5 border-t border-[#E6E9EF] pt-5">
                  <h3 className="font-display text-sm font-semibold text-[#14181F]">
                    Zo kraak je de code
                  </h3>
                  <ol
                    data-testid="vault-questions-list"
                    className="mt-3.5 space-y-2.5"
                  >
                    {questionFeedbackList.map((item) => {
                      const isWrong = item.status === 'wrong';
                      const isCorrect = item.status === 'correct';
                      const wrongDigitsLabel =
                        item.wrongDigitNumbers.length > 0
                          ? `Cijfer ${formatDigitNumberList(item.wrongDigitNumbers)} fout`
                          : '';
                      const allDigitsLabel =
                        item.digitNumbers.length > 0
                          ? `Cijfer ${formatDigitNumberList(item.digitNumbers)} goed`
                          : '';

                      return (
                        <li
                          key={item.questionIndex}
                          data-testid={`vault-question-${item.questionIndex}`}
                          data-status={item.status}
                          className={`flex items-start gap-3 rounded-2xl border p-3 text-sm leading-relaxed transition-colors ${
                            isWrong
                              ? 'border-[#FCA5A5] bg-[#FEF2F2] text-[#14181F]'
                              : isCorrect
                                ? 'border-[#BBF7D0] bg-[#F0FDF4] text-[#242B35]'
                                : 'border-transparent bg-transparent px-1 py-1.5 text-[#242B35]'
                          }`}
                        >
                          <span
                            className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border font-mono text-xs font-semibold tabular-nums ${
                              isWrong
                                ? 'border-[#DC2626] bg-[#DC2626] text-white'
                                : isCorrect
                                  ? 'border-[#15803D] bg-[#15803D] text-white'
                                  : 'border-[#DFE3EA] bg-white text-[#4A5362]'
                            }`}
                          >
                            {isWrong ? (
                              <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
                            ) : isCorrect ? (
                              <Check className="h-3.5 w-3.5" aria-hidden="true" />
                            ) : (
                              item.questionIndex + 1
                            )}
                          </span>

                          <div className="min-w-0 flex-1">
                            <div>{item.questionText}</div>
                            {isWrong && wrongDigitsLabel && (
                              <div className="mt-1 text-xs font-semibold text-[#DC2626] tabular-nums">
                                {wrongDigitsLabel}
                              </div>
                            )}
                            {isCorrect && allDigitsLabel && (
                              <div className="mt-1 text-xs font-medium text-[#15803D] tabular-nums">
                                {allDigitsLabel}
                              </div>
                            )}
                          </div>
                        </li>
                      );
                    })}
                  </ol>
                </div>
              </div>

              <p className="mt-5 border-t border-[#E6E9EF] pt-4 text-xs text-[#5C6675]">
                De antwoorden op volgorde vormen de 4-cijferige code om de
                QR-code te openen.
              </p>
            </div>
          )}

          {/* Right panel: 4-digit PIN entry & keypad */}
          <div className="p-6 sm:p-7">
            <div className="flex items-start justify-between gap-4">
              {hasQuestions ? (
                <div>
                  <div className="flex items-center gap-2 text-xs font-medium text-[#5C6675]">
                    <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>4-cijferige pincode</span>
                  </div>
                  <p className="mt-0.5 text-sm font-medium text-[#14181F]">
                    Voer de gekraakte code in
                  </p>
                </div>
              ) : (
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-xs font-medium text-[#5C6675]">
                    <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span className="font-mono tabular-nums">
                      Kluis {vault.number}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>4-cijferige pincode</span>
                  </div>
                  <h2
                    id="pin-modal-title"
                    className="mt-1 font-display text-2xl font-semibold tracking-[-0.02em] text-[#14181F] truncate"
                  >
                    {vault.ownerName}
                  </h2>
                </div>
              )}

              <button
                type="button"
                onClick={onCancel}
                aria-label="Sluit pincode-invoer"
                className={`${
                  hasQuestions ? 'hidden md:flex' : 'flex'
                } h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#E5E8EE] bg-[#F7F8FA] text-[#4A5362] transition-colors hover:bg-[#ECEFF4] hover:text-[#14181F] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14181F] cursor-pointer`}
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            {/* 4 PIN digit slots with per-digit Goed / Fout feedback */}
            <div
              key={shakeNonce}
              className={`mt-5 grid grid-cols-4 gap-2.5 ${
                shakeNonce > 0 && showingEvaluatedSlots
                  ? 'animate-pin-shake'
                  : ''
              }`}
              aria-label={`${enteredPin.length} van ${PIN_LENGTH} cijfers ingevoerd`}
            >
              {Array.from({ length: PIN_LENGTH }).map((_, index) => {
                const isFilled = index < enteredPin.length;
                const isActive =
                  !showingEvaluatedSlots && index === enteredPin.length;
                const isSlotWrong =
                  showingEvaluatedSlots && wrongSet.has(index);
                const isSlotCorrect =
                  showingEvaluatedSlots && !wrongSet.has(index);

                return (
                  <div key={index} className="flex flex-col items-center">
                    <div
                      data-testid={`pin-dot-${index}`}
                      data-filled={isFilled ? 'true' : 'false'}
                      data-digit-status={
                        isSlotWrong
                          ? 'wrong'
                          : isSlotCorrect
                            ? 'correct'
                            : 'pending'
                      }
                      className={`flex h-14 w-full items-center justify-center rounded-2xl border-2 transition-all duration-150 ${
                        isSlotWrong
                          ? 'border-[#DC2626] bg-[#FEF2F2] text-[#DC2626]'
                          : isSlotCorrect
                            ? 'border-[#15803D] bg-[#F0FDF4] text-[#15803D]'
                            : isFilled
                              ? 'border-[#14181F] bg-[#14181F]/5'
                              : isActive
                                ? 'border-[#8C96A6] bg-[#FAFBFD]'
                                : 'border-[#E2E6EC] bg-[#F7F8FA]'
                      }`}
                    >
                      {showingEvaluatedSlots && lastFailedPin ? (
                        <span className="font-mono text-xl font-semibold tabular-nums">
                          {lastFailedPin[index]}
                        </span>
                      ) : isFilled ? (
                        <span className="font-mono text-xl font-semibold tabular-nums text-[#14181F]">
                          {enteredPin[index]}
                        </span>
                      ) : null}
                    </div>
                    <span
                      className={`mt-1 text-[11px] font-medium tabular-nums ${
                        isSlotWrong
                          ? 'text-[#DC2626]'
                          : isSlotCorrect
                            ? 'text-[#15803D]'
                            : 'text-[#8C96A6]'
                      }`}
                    >
                      {isSlotWrong
                        ? 'Fout'
                        : isSlotCorrect
                          ? 'Goed'
                          : `Cijfer ${index + 1}`}
                    </span>
                  </div>
                );
              })}
            </div>

            {/* Feedback area (no attempt counter shown) */}
            <div className="mt-3 min-h-[40px] text-center" aria-live="polite">
              {pinError ? (
                <p
                  data-testid="pin-error-message"
                  className="text-xs sm:text-sm font-medium text-[#DC2626]"
                >
                  {pinError}
                </p>
              ) : (
                <p className="pt-1.5 text-xs text-[#6B7482]">
                  Tik op de cijfers om de kluis te openen.
                </p>
              )}
            </div>

            {/* iPad-ergonomic numeric keypad */}
            <div className="mt-2.5 grid grid-cols-3 gap-2.5">
              {KEYPAD_ROWS.flat().map((digit) => (
                <button
                  key={digit}
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => onDigit(digit)}
                  aria-label={`Cijfer ${digit}`}
                  className="flex h-15 sm:h-16 items-center justify-center rounded-2xl border border-[#E2E6EC] bg-[#FAFBFD] font-mono text-2xl font-medium text-[#14181F] tabular-nums transition-all duration-100 hover:border-[#C5CDD8] hover:bg-[#F0F2F6] active:scale-[0.96] active:bg-[#14181F] active:text-white disabled:opacity-50 disabled:pointer-events-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14181F] cursor-pointer"
                >
                  {digit}
                </button>
              ))}

              <button
                type="button"
                onClick={onClear}
                disabled={isSubmitting || (enteredPin.length === 0 && !lastFailedPin)}
                aria-label="Wis invoer"
                className="flex h-15 sm:h-16 items-center justify-center rounded-2xl border border-[#E5E8EE] bg-white text-sm font-medium text-[#4A5362] transition-all duration-100 hover:bg-[#F4F5F7] hover:text-[#14181F] active:scale-[0.96] disabled:opacity-40 disabled:pointer-events-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14181F] cursor-pointer whitespace-nowrap"
              >
                Wis
              </button>

              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => onDigit('0')}
                aria-label="Cijfer 0"
                className="flex h-15 sm:h-16 items-center justify-center rounded-2xl border border-[#E2E6EC] bg-[#FAFBFD] font-mono text-2xl font-medium text-[#14181F] tabular-nums transition-all duration-100 hover:border-[#C5CDD8] hover:bg-[#F0F2F6] active:scale-[0.96] active:bg-[#14181F] active:text-white disabled:opacity-50 disabled:pointer-events-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14181F] cursor-pointer"
              >
                0
              </button>

              <button
                type="button"
                onClick={onBackspace}
                disabled={isSubmitting || (enteredPin.length === 0 && !lastFailedPin)}
                aria-label="Verwijder laatste cijfer"
                className="flex h-15 sm:h-16 items-center justify-center rounded-2xl border border-[#E5E8EE] bg-white text-[#4A5362] transition-all duration-100 hover:bg-[#F4F5F7] hover:text-[#14181F] active:scale-[0.96] disabled:opacity-40 disabled:pointer-events-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14181F] cursor-pointer"
              >
                <Delete className="h-6 w-6" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
