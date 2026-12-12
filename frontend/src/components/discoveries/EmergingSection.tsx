import React from 'react';
import { PatternCard, PatternExcerpt } from '@/types/discoveries';
import { detectRTL } from '@utils/textDirection';

interface EmergingSectionProps {
  patterns: PatternCard[];
  activeThemes: string[];
  onStartChat: (insight: string, excerpts?: PatternExcerpt[]) => void;
}

export const EmergingSection: React.FC<EmergingSectionProps> = ({
  patterns,
  activeThemes: _activeThemes,
  onStartChat,
}) => {
  if (patterns.length === 0) {
    return (
      <p className="text-[15px] leading-[1.6] text-muted-ink py-4">
        As you write, patterns will begin to appear here.
      </p>
    );
  }

  return (
    <div>
      {patterns.map((pattern) => (
        <section
          key={pattern.id}
          className="border-t border-line py-7"
        >
          <p className="m-0 text-[18px] leading-[1.55] text-ink">
            {pattern.description}
          </p>

          {pattern.excerpts && pattern.excerpts.length > 0 && (
            <div className="mt-4 space-y-4">
              {pattern.excerpts.map((exc, idx) => (
                <div
                  key={idx}
                  className="border-s-2 border-line ps-4"
                >
                  <span className="block text-[12px] leading-[1.4] font-medium text-brand-text mb-1">
                    {exc.entryDate ? `You wrote, ${exc.entryDate}` : 'You wrote'}
                  </span>
                  <p
                    className="m-0 text-ink leading-[1.7]"
                    style={{
                      fontFamily: 'var(--font-write)',
                      direction: detectRTL(exc.quote) ? 'rtl' : 'ltr',
                    }}
                  >
                    {exc.quote}
                  </p>
                </div>
              ))}
            </div>
          )}

          {pattern.evidence && (
            <p className="mt-4 mb-0 text-[13px] leading-[1.4] text-muted-ink">
              {pattern.evidence}
            </p>
          )}

          <div className="mt-4">
            <button
              type="button"
              onClick={() => onStartChat(pattern.description, pattern.excerpts)}
              className="inline-flex items-center min-h-[44px] bg-transparent border-0 p-0 text-[14px] font-medium text-brand-text hover:underline cursor-pointer"
            >
              Explore in chat
            </button>
          </div>
        </section>
      ))}
    </div>
  );
};

