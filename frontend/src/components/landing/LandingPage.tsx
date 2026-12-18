import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { BrandColophon, Lockup, Mark, PrivacyModal } from '@components/common';
import { useTheme } from '@/contexts/ThemeContext';
import { LandingWriter } from './LandingWriter';

interface LandingPageProps {
  onStartWriting: () => void;
  onSignIn: () => void;
}

export const LandingPage: React.FC<LandingPageProps> = ({
  onStartWriting,
  onSignIn,
}) => {
  const { t } = useTranslation();
  const { resolvedMode, setMode } = useTheme();
  const [showPrivacyModal, setShowPrivacyModal] = useState(false);

  const toggleTheme = () => {
    setMode(resolvedMode === 'dark' ? 'light' : 'dark');
  };

  return (
    <div className="min-h-screen bg-paper text-ink">
      <div className="max-w-[640px] mx-auto px-6 md:px-10">
        <header className="pt-8 pb-6 flex items-center justify-between gap-4">
          <h1 className="m-0">
            <Lockup size={26} />
          </h1>

          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={toggleTheme}
              className="bg-transparent border-0 p-2 min-h-[44px] text-[13px] text-muted-ink hover:text-ink transition-colors cursor-pointer"
            >
              {t('Light / dark')}
            </button>
            <button
              type="button"
              onClick={onSignIn}
              className="bg-transparent border-0 p-2 min-h-[44px] text-[15px] font-medium text-ink hover:text-brand-text transition-colors cursor-pointer"
            >
              {t('Sign In')}
            </button>
          </div>
        </header>

        <main>
          <div className="flex flex-col gap-7 pt-4 pb-14 min-h-[min(70vh,560px)]">
            <LandingWriter />

            <div className="flex items-center gap-4 flex-wrap">
              <button
                type="button"
                onClick={onStartWriting}
                className="btn-primary makth-write-btn inline-flex items-center justify-center gap-2.5 min-h-[44px] px-5 text-[15px] font-medium cursor-pointer"
              >
                <span>{t('Start writing')}</span>
                <Mark
                  size={14}
                  bar1Color="var(--paper)"
                  bar2Color="var(--accent)"
                  animate="hover-drop"
                />
              </button>
              <span className="text-[13px] text-muted-ink">
                {t('A private place to think on paper.')}
              </span>
            </div>
          </div>

          <section className="py-9 border-t border-line">
            <h2 className="text-[18px] font-semibold text-ink mb-3 mt-0 leading-[var(--lh-title,1.3)]">
              {t('Quiet by design')}
            </h2>
            <p className="text-[15px] leading-[var(--lh-ui,1.65)] text-muted-ink mb-3 mt-0">
              {t('makth is a private journaling app with optional AI reflection, built for revisiting your own words without clinical labels or advice.')}
            </p>
            <p className="text-[15px] leading-[var(--lh-ui,1.65)] text-muted-ink mb-3 mt-0">
              {t('No streaks, scores or notifications. A single sentence is enough.')}
            </p>
            <p className="text-[15px] leading-[var(--lh-ui,1.65)] text-muted-ink m-0">
              {t('As your journal grows, Patterns can show you passages where you return to the same idea.')}
            </p>
          </section>

          <section className="py-9 border-t border-line">
            <h2 className="text-[18px] font-semibold text-ink mb-3 mt-0 leading-[var(--lh-title,1.3)]">
              {t('Where your writing goes')}
            </h2>
            <p className="text-[15px] leading-[var(--lh-ui,1.65)] text-muted-ink mb-3 mt-0">
              {t('Your browser keeps a local copy as you write. Saved entries sync to our server across devices. AI features send relevant text to third-party providers. Your writing is not end-to-end encrypted.')}
            </p>
            <div className="flex items-center gap-5 flex-wrap">
              <button
                type="button"
                onClick={() => setShowPrivacyModal(true)}
                className="bg-transparent border-0 p-0 min-h-[44px] inline-flex items-center text-[14px] text-brand-text hover:underline cursor-pointer"
              >
                {t('Read the privacy policy')}
              </button>
              <a
                href="/privacy/"
                className="min-h-[44px] inline-flex items-center text-[14px] text-muted-ink hover:text-ink hover:underline"
              >
                {t('Open privacy page')}
              </a>
            </div>
          </section>

          <section className="py-9 border-t border-line pb-16">
            <BrandColophon />
          </section>
        </main>
      </div>

      <PrivacyModal
        isOpen={showPrivacyModal}
        onClose={() => setShowPrivacyModal(false)}
      />
    </div>
  );
};
