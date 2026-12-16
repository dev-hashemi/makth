import React from 'react';
import { useTranslation } from 'react-i18next';
import { FlaskConical, X } from 'lucide-react';
import { ModalPortal } from '@components/common/ModalPortal';

interface AlphaWarningModalProps {
  isOpen: boolean;
  onDismiss: () => void;
}

export const AlphaWarningModal: React.FC<AlphaWarningModalProps> = ({
  isOpen,
  onDismiss,
}) => {
  const { t } = useTranslation();

  if (!isOpen) return null;

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-50 flex items-center justify-center" role="dialog" aria-modal="true" aria-labelledby="alpha-modal-title">
        <div className="fixed inset-0 bg-scrim makth-scrim-in" onClick={onDismiss} />
        <div className="relative z-10 bg-paper border border-line p-6 rounded-sheet max-w-md w-full mx-4 makth-modal-in">
        <button
          type="button"
          onClick={onDismiss}
          className="absolute top-4 end-4 p-1.5 rounded-control hover:bg-panel text-muted-ink hover:text-ink transition-colors"
          aria-label={t('Close')}
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-3 mb-4">
          <div className="p-2 rounded-control bg-panel border border-line">
            <FlaskConical className="w-5 h-5 text-brand-text" />
          </div>
          <div>
            <h3 id="alpha-modal-title" className="text-lg font-semibold text-ink m-0">
              {t('Welcome to the Alpha')}
            </h3>
            <span className="text-[11px] font-medium text-brand-text bg-panel border border-line px-2 py-0.5 rounded-full uppercase tracking-wider inline-block mt-1">
              {t('Alpha')}
            </span>
          </div>
        </div>

        <div className="space-y-3 text-sm text-muted-ink leading-relaxed">
          <p className="m-0">
            {t("You're using an early version of makth. Things are still taking shape — you may run into bugs, rough edges, or missing features.")}
          </p>
          <p className="m-0">
            {t("Your feedback is incredibly valuable. If something doesn't work as expected, or if you have ideas for improvement, please let us know.")}
          </p>
        </div>

        <button
          type="button"
          onClick={onDismiss}
          className="btn-primary w-full mt-6 py-2.5 px-4 font-medium"
        >
          {t('Got it')}
        </button>
      </div>
    </div>
    </ModalPortal>
  );
};
