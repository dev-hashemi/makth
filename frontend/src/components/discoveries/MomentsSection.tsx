import React from 'react';
import { MomentItem } from '@/types/discoveries';

interface MomentsSectionProps {
  moments: MomentItem[];
}

export const MomentsSection: React.FC<MomentsSectionProps> = ({ moments }) => {
  if (moments.length === 0) {
    return null;
  }

  return (
    <section className="mt-8 pt-7 border-t border-line">
      <h2 className="text-[13px] font-medium text-muted-ink mb-6 m-0">Moments</h2>

      <div className="relative ps-6 border-s border-line space-y-6">
        {moments.map((moment) => (
          <div key={moment.id} className="relative group">
            <div className="flex flex-col">
              <span className="text-[12px] text-muted-ink">{moment.date}</span>
              <h3 className="text-[15px] font-medium text-ink mt-0.5 mb-0">{moment.title}</h3>
              {moment.description && (
                <p className="text-[14px] text-muted-ink mt-1 max-w-lg leading-relaxed mb-0">
                  {moment.description}
                </p>
              )}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
};
