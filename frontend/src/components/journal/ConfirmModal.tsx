import React, { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { ModalPortal } from '@components/common/ModalPortal';

interface ConfirmModalProps {
  isOpen: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: 'danger' | 'default';
  onConfirm: () => void;
  onCancel?: () => void;
}

export const ConfirmModal: React.FC<ConfirmModalProps> = ({
  isOpen,
  title,
  message,
  confirmLabel,
  cancelLabel,
  variant = 'default',
  onConfirm,
  onCancel,
}) => {
  const { t } = useTranslation();
  const resolvedConfirmLabel = confirmLabel ?? t('Confirm');
  const resolvedCancelLabel = cancelLabel ?? t('Cancel');
  const dialogRef = useRef<HTMLDivElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (isOpen) {
      previousFocusRef.current = document.activeElement as HTMLElement;
    } else if (previousFocusRef.current) {
      previousFocusRef.current.focus();
      previousFocusRef.current = null;
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onCancel?.();
        return;
      }
      if (e.key === 'Tab') {
        const dialog = dialogRef.current;
        if (!dialog) return;
        const focusable = dialog.querySelectorAll<HTMLElement>(
          'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
        );
        if (focusable.length === 0) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onCancel]);

  if (!isOpen) return null;

  const confirmClass = variant === 'danger'
    ? 'min-h-[44px] px-5 rounded-control bg-danger text-paper font-medium hover:opacity-90 transition-opacity'
    : 'btn-primary min-h-[44px] px-5 font-medium';

  return (
    <ModalPortal>
      <div
        className="fixed inset-0 z-50 flex items-center justify-center p-5"
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirm-modal-title"
      >
        <div className="fixed inset-0 bg-scrim makth-scrim-in" onClick={() => onCancel?.()} />
        <div ref={dialogRef} className="relative z-10 bg-panel border border-line rounded-menu p-6 max-w-[360px] w-full flex flex-col gap-3.5 shadow-[0_8px_24px_rgba(0,0,0,0.18)] makth-modal-in">
          <h3 id="confirm-modal-title" className="text-[20px] font-medium text-ink m-0">{title}</h3>
          <p className="text-ink text-[15px] leading-[1.5] m-0">{message}</p>
          <div className="flex justify-end gap-5 pt-2">
            {onCancel && (
              <button
                type="button"
                onClick={onCancel}
                className="min-h-[44px] px-2 text-[15px] text-muted-ink hover:text-ink bg-transparent border-0 cursor-pointer transition-colors"
              >
                {resolvedCancelLabel}
              </button>
            )}
            <button
              type="button"
              onClick={onConfirm}
              className={`text-[15px] cursor-pointer ${confirmClass}`}
            >
              {resolvedConfirmLabel}
            </button>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
};
