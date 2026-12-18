import React from 'react';
import { useTranslation } from 'react-i18next';
import { ShieldCheck, X } from 'lucide-react';
import { ModalPortal } from './ModalPortal';

interface PrivacyModalProps {
  isOpen: boolean;
  onClose: () => void;
}

/** Keep policy disclosures aligned with seo/privacyPage.ts (standalone /privacy/ page). */
export const PrivacyModal: React.FC<PrivacyModalProps> = ({ isOpen, onClose }) => {
  const { t } = useTranslation();

  if (!isOpen) return null;

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="privacy-modal-title">
        <div className="fixed inset-0 bg-scrim makth-scrim-in" onClick={onClose} />
        <div className="bg-paper text-ink rounded-sheet max-w-2xl w-full max-h-[85vh] overflow-y-auto p-6 sm:p-8 border border-line relative z-10 makth-modal-in">
        <button
          type="button"
          onClick={onClose}
          className="absolute top-5 end-5 p-2 rounded-control hover:bg-panel text-muted-ink hover:text-ink transition-colors"
          aria-label={t('Close modal')}
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-3 mb-6">
          <div className="w-10 h-10 rounded-control bg-panel border border-line flex items-center justify-center">
            <ShieldCheck className="w-5 h-5 text-brand-text" />
          </div>
          <div>
            <h3 id="privacy-modal-title" className="text-xl font-semibold text-ink m-0">{t('Privacy & Data Policy')}</h3>
            <p className="text-xs text-muted-ink m-0 mt-0.5">{t('Data Handling & Confidentiality Details')}</p>
          </div>
        </div>

        <div className="space-y-4 text-sm text-muted-ink leading-relaxed">
          <div className="p-4 rounded-control bg-panel border border-line">
            <h4 className="text-sm font-semibold text-ink mb-1 mt-0">{t('1. AI processing')}</h4>
            <p className="text-xs m-0 leading-relaxed">
              {t('We send relevant journal text and chat messages to third-party AI providers for conversations and pattern analysis. This can include background processing after you save an entry.')}
            </p>
          </div>

          <div className="p-4 rounded-control bg-panel border border-line">
            <h4 className="text-sm font-semibold text-ink mb-1 mt-0">{t('Optional Echo')}</h4>
            <p className="text-xs m-0 leading-relaxed">
              {t('When available, turning on Echo sends your existing and future entries to an embedding service (Voyage AI, Perplexity or OpenRouter) to create a private search index. Groq or a provider reached through OpenRouter receives selected passages to check for connections. Turning Echo off removes the index and suggestions. Entries and conversations you chose to create remain in your account.')}
            </p>
          </div>

          <div className="p-4 rounded-control bg-panel border border-line">
            <h4 className="text-sm font-semibold text-ink mb-1 mt-0">{t('2. Private Data Access')}</h4>
            <p className="text-xs m-0 leading-relaxed">
              {t('All user entries are stored on our application server with strict account-level access controls. We do not read, mine, sell, or monetize your journal data.')}
            </p>
          </div>

          <div className="p-4 rounded-control bg-panel border border-line">
            <h4 className="text-sm font-semibold text-ink mb-1 mt-0">{t('3. Browser and server storage')}</h4>
            <p className="text-xs m-0 leading-relaxed">
              {t('Your browser stores entries and pending edits so you can write offline. Changes sync to our server when you reconnect. Clearing browser data before syncing can erase unsaved changes. Your writing is not end-to-end encrypted.')}
            </p>
          </div>

          <div className="p-4 rounded-control bg-panel border border-line">
            <h4 className="text-sm font-semibold text-ink mb-1 mt-0">{t('4. Open Source Transparency')}</h4>
            <p className="text-xs m-0 leading-relaxed">
              {t('makth is open source software. You can inspect the full backend and frontend codebase directly on')}{' '}
              <a
                href="https://github.com/sali72/my-inner-pages"
                target="_blank"
                rel="noopener noreferrer"
                className="underline font-medium text-brand-text"
              >
                <bdi>{t('GitHub')}</bdi>
              </a>.
            </p>
          </div>
        </div>

        <div className="mt-6 pt-4 border-t border-line flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="btn-primary px-6 py-2.5 text-sm font-medium"
          >
            {t('Close')}
          </button>
        </div>
      </div>
    </div>
    </ModalPortal>
  );
};
