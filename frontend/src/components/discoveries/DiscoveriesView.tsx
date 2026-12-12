import React, { useState, useEffect } from 'react';
import { api } from '@/utils/api';
import { features } from '@/config/features';
import { DiscoveriesPayload, PatternExcerpt } from '@/types/discoveries';
import { WaitMark } from '@components/common';
import { JourneySection } from './JourneySection';
import { EmergingSection } from './EmergingSection';
import { MomentsSection } from './MomentsSection';

interface DiscoveriesViewProps {
  onStartChat: (insight: string, excerpts?: PatternExcerpt[]) => void;
}

export const DiscoveriesView: React.FC<DiscoveriesViewProps> = ({ onStartChat }) => {
  const [data, setData] = useState<DiscoveriesPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let isMounted = true;

    async function fetchDiscoveries() {
      try {
        setLoading(true);
        setError(null);
        const res = await api.get<DiscoveriesPayload>('/discoveries');
        if (isMounted) {
          setData(res);
          if (res.journey && res.journey.modelVersion) {
            localStorage.setItem('innerpages_last_seen_model_version', String(res.journey.modelVersion));
            window.dispatchEvent(new Event('discoveries_viewed'));
          }
        }
      } catch (err) {
        if (isMounted) {
          console.error('Failed to fetch discoveries:', err);
          setError('Unable to load discoveries. Please try again later.');
        }
      } finally {
        if (isMounted) {
          setLoading(false);
        }
      }
    }

    fetchDiscoveries();

    return () => {
      isMounted = false;
    };
  }, []);

  if (loading) {
    return (
      <div className="max-w-[640px] w-full mx-auto px-6 md:px-10 py-10 md:py-12">
        <header className="mb-9">
          <h1 className="text-[24px] leading-[1.2] tracking-[-0.015em] font-semibold text-ink m-0">
            Patterns
          </h1>
        </header>
        <WaitMark size={24} label="Looking for threads in what you've written." />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="max-w-[640px] w-full mx-auto px-6 md:px-10 py-10 md:py-12">
        <header className="mb-9">
          <h1 className="text-[24px] leading-[1.2] tracking-[-0.015em] font-semibold text-ink m-0">
            Patterns
          </h1>
        </header>
        <div className="py-4">
          <p className="text-danger text-sm mb-4">{error || 'Something went wrong.'}</p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="btn min-h-[44px] px-4 text-sm font-medium border border-line bg-transparent text-ink hover:bg-panel transition-colors"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-[640px] w-full mx-auto px-6 md:px-10 py-10 md:py-12">
      <header className="mb-9">
        <h1 className="text-[24px] leading-[1.2] tracking-[-0.015em] font-semibold text-ink m-0">
          Patterns
        </h1>
      </header>
      <JourneySection journey={data.journey} />
      <EmergingSection
        patterns={data.patterns}
        activeThemes={data.activeThemes}
        onStartChat={onStartChat}
      />
      {features.moments && <MomentsSection moments={data.moments} />}
    </div>
  );
};
