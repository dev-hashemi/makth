import React from 'react';
import { JourneyState } from '@/types/discoveries';

interface JourneySectionProps {
  journey: JourneyState;
}

export const JourneySection: React.FC<JourneySectionProps> = ({ journey }) => {
  const isStateActive = journey.status === 'active';

  const formatSpan = () => {
    if (!journey.firstEntryDate) return null;
    if (journey.firstEntryDate === journey.lastEntryDate || !journey.lastEntryDate) {
      return `since ${journey.firstEntryDate}`;
    }
    return `between ${journey.firstEntryDate} and ${journey.lastEntryDate}`;
  };

  const spanText = formatSpan();

  if (!isStateActive) {
    return (
      <p className="text-[13px] leading-[1.4] text-muted-ink mb-8">
        As you write, the picture will start to form. There&apos;s no target — just your own pace.
      </p>
    );
  }

  return (
    <p className="text-[13px] leading-[1.4] text-muted-ink mb-8">
      Here is what your writing has shown so far{spanText ? ` ${spanText}` : ''}.
    </p>
  );
};
