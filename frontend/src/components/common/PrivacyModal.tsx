import React from 'react';
import { ShieldCheck, X } from 'lucide-react';

interface PrivacyModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const PrivacyModal: React.FC<PrivacyModalProps> = ({ isOpen, onClose }) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-scrim animate-fadeIn" role="dialog" aria-modal="true" aria-labelledby="privacy-modal-title">
      <div className="bg-paper text-ink rounded-sheet max-w-2xl w-full max-h-[85vh] overflow-y-auto p-6 sm:p-8 border border-line relative">
        <button
          type="button"
          onClick={onClose}
          className="absolute top-5 right-5 p-2 rounded-control hover:bg-panel text-muted-ink hover:text-ink transition-colors"
          aria-label="Close modal"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-3 mb-6">
          <div className="w-10 h-10 rounded-control bg-panel border border-line flex items-center justify-center">
            <ShieldCheck className="w-5 h-5 text-brand-text" />
          </div>
          <div>
            <h3 id="privacy-modal-title" className="text-xl font-semibold text-ink m-0">Privacy &amp; Data Policy</h3>
            <p className="text-xs text-muted-ink m-0 mt-0.5">Data Handling &amp; Confidentiality Details</p>
          </div>
        </div>

        <div className="space-y-4 text-sm text-muted-ink leading-relaxed">
          <div className="p-4 rounded-control bg-panel border border-line">
            <h4 className="text-sm font-semibold text-ink mb-1 mt-0">1. Zero AI Model Training</h4>
            <p className="text-xs m-0 leading-relaxed">
              We use third-party AI inference providers (via OpenRouter) that enforce zero-data-retention and zero-training policies. Your journals are processed strictly in-memory to generate reflections and insights, and are never used to train public AI models.
            </p>
          </div>

          <div className="p-4 rounded-control bg-panel border border-line">
            <h4 className="text-sm font-semibold text-ink mb-1 mt-0">Optional Echo</h4>
            <p className="text-xs m-0 leading-relaxed">
              Turning on Echo sends your existing and future entries to an embedding service
              (Voyage AI, Perplexity or OpenRouter) to create a private search index.
              Selected passages go to an AI model through OpenRouter to check for connections.
              Turning Echo off removes the index and suggestions. Entries and conversations
              you chose to create remain in your account.
            </p>
          </div>
          <div className="p-4 rounded-control bg-panel border border-line">
            <h4 className="text-sm font-semibold text-ink mb-1 mt-0">2. Private Data Access</h4>
            <p className="text-xs m-0 leading-relaxed">
              All user entries are stored on our application server with strict account-level access controls. We do not read, mine, sell, or monetize your journal data.
            </p>
          </div>

          <div className="p-4 rounded-control bg-panel border border-line">
            <h4 className="text-sm font-semibold text-ink mb-1 mt-0">3. Server Storage Transparency</h4>
            <p className="text-xs m-0 leading-relaxed">
              Data is stored centrally on our application server to provide cross-device synchronization and fast search/synthesis. It is protected by standard authentication and database access controls. (Note: server processing requires plaintext evaluation by AI models; we do not claim end-to-end encryption).
            </p>
          </div>

          <div className="p-4 rounded-control bg-panel border border-line">
            <h4 className="text-sm font-semibold text-ink mb-1 mt-0">4. Open Source Transparency</h4>
            <p className="text-xs m-0 leading-relaxed">
              makth is open source software. You can inspect the full backend and frontend codebase directly on{' '}
              <a
                href="https://github.com/sali72/my-inner-pages"
                target="_blank"
                rel="noopener noreferrer"
                className="underline font-medium text-brand-text"
              >
                GitHub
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
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
