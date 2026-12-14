import React, { useState } from 'react';
import { Lockup, Mark, PrivacyModal } from '@components/common';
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
              Light / dark
            </button>
            <button
              type="button"
              onClick={onSignIn}
              className="bg-transparent border-0 p-2 min-h-[44px] text-[15px] font-medium text-ink hover:text-brand-text transition-colors cursor-pointer"
            >
              Sign In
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
                <span>Start writing</span>
                <Mark
                  size={14}
                  bar1Color="var(--paper)"
                  bar2Color="var(--accent)"
                  animate="hover-drop"
                />
              </button>
              <span className="text-[13px] text-muted-ink">
                A private place to think on paper.
              </span>
            </div>
          </div>

          <section className="py-9 border-t border-line">
            <h2 className="text-[18px] font-semibold text-ink mb-3 mt-0">
              Quiet by design
            </h2>
            <p className="text-[15px] leading-[1.65] text-muted-ink mb-3 mt-0">
              No streaks, scores or notifications. A single sentence is enough.
            </p>
            <p className="text-[15px] leading-[1.65] text-muted-ink m-0">
              As your journal grows, Patterns can show you passages where you return to the same idea.
            </p>
          </section>

          <section className="py-9 border-t border-line">
            <h2 className="text-[18px] font-semibold text-ink mb-3 mt-0">
              Where your writing goes
            </h2>
            <p className="text-[15px] leading-[1.65] text-muted-ink mb-3 mt-0">
              Your browser keeps a local copy as you write. Saved entries sync to our server across devices. AI features send relevant text to third-party providers. Your writing is not end-to-end encrypted.
            </p>
            <button
              type="button"
              onClick={() => setShowPrivacyModal(true)}
              className="bg-transparent border-0 p-0 min-h-[44px] inline-flex items-center text-[14px] text-brand-text hover:underline cursor-pointer"
            >
              Read the privacy policy
            </button>
          </section>

          <section className="py-9 border-t border-line pb-16">
            <p className="text-[13px] text-muted-ink m-0">
              <strong className="font-semibold text-ink">makth</strong> (<span lang="fa">مکث</span>): Persian for <em>pause</em>.
            </p>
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
