import React, { useEffect, useState, useRef } from 'react';

export interface LandingSampleEntry {
  t: string;
  o: string;
  r: string;
}

export const LANDING_SAMPLE_ENTRIES: LandingSampleEntry[] = [
  {
    t: "I keep saying I'll slow down| after this week. It's been three weeks of after this week. Today I sat down without my phone. It felt strange, and then it felt quiet.",
    o: 'You wrote this in October, too: “I’ll rest once the launch is done.”',
    r: "A thread that's shown up before.",
  },
  {
    t: 'Called my sister today.| We talked for an hour and I never checked the time. I forgot how much I miss her laugh. I should do this more than twice a year.',
    o: 'You wrote, in June: “I owe her a call.”',
    r: 'You have come back to this before.',
  },
  {
    t: "Didn't get the job.| I thought I'd be more upset. Mostly I feel relieved, and that surprises me. Maybe I wanted the idea of it more than the work.",
    o: 'You wrote, in March: “I’m not sure I even want this.”',
    r: 'Relief has come up around decisions before.',
  },
  {
    t: "The garden is finally doing something.| Three tomatoes, small and green, but still. I water them before I make coffee now. It's the calmest ten minutes of my day.",
    o: 'You wrote, in May: “Mornings are the only time I feel steady.”',
    r: 'Mornings come up when you feel steady.',
  },
  {
    t: "I snapped at him over nothing.| I knew it while I was doing it. I haven't slept properly in days. I'll say sorry tonight, and mean it.",
    o: 'You wrote, in August: “I’m always sorry the next day.”',
    r: 'This has happened on tired weeks before.',
  },
];

interface ScriptStage {
  key: 't0' | 't1' | 't2';
  parts: [string, number][];
  gaps: number[];
}

function toScript(entry: LandingSampleEntry): ScriptStage[] {
  const parts: [string, number][] = [];
  const gaps: number[] = [];
  const sentences = entry.t.match(/[^.?!]+[.?!]+\s*/g) || [entry.t];
  sentences.forEach((sentence, sIdx) => {
    sentence.split('|').forEach((half, hIdx) => {
      if (!half) return;
      parts.push([half, 55 + Math.random() * 20]);
      gaps.push(
        sIdx === 0 && hIdx === 0
          ? 0
          : hIdx > 0
            ? 900
            : 700 + Math.random() * 900
      );
    });
  });

  return [
    { key: 't0', parts, gaps },
    { key: 't1', parts: [[entry.o, 45]], gaps: [1600] },
    { key: 't2', parts: [[entry.r, 40]], gaps: [1200] },
  ];
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export const LandingWriter: React.FC = () => {
  const reducedMotion = prefersReducedMotion();
  const [lines, setLines] = useState<{ t0: string; t1: string; t2: string }>(() =>
    reducedMotion
      ? {
          t0: LANDING_SAMPLE_ENTRIES[0].t.replace('|', ''),
          t1: LANDING_SAMPLE_ENTRIES[0].o,
          t2: LANDING_SAMPLE_ENTRIES[0].r,
        }
      : { t0: '', t1: '', t2: '' }
  );
  const [activeStage, setActiveStage] = useState<'t0' | 't1' | 't2' | null>(
    reducedMotion ? null : 't0'
  );
  const [fadingOut, setFadingOut] = useState(false);

  const movingUntilRef = useRef(0);
  const orderRef = useRef<number[]>([]);
  const lastIndexRef = useRef(-1);

  useEffect(() => {
    if (reducedMotion) return;

    let cancelled = false;
    const timers = new Set<ReturnType<typeof setTimeout>>();

    const sleep = (ms: number) =>
      new Promise<void>((resolve) => {
        if (cancelled) {
          resolve();
          return;
        }
        const id = setTimeout(() => {
          timers.delete(id);
          resolve();
        }, ms);
        timers.add(id);
      });

    const waitWhilePaused = async () => {
      while (!cancelled && (document.hidden || performance.now() < movingUntilRef.current)) {
        await sleep(120);
      }
    };

    const nextEntry = (): LandingSampleEntry => {
      if (orderRef.current.length === 0) {
        const nextOrder = LANDING_SAMPLE_ENTRIES.map((_, idx) => idx);
        for (let i = nextOrder.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [nextOrder[i], nextOrder[j]] = [nextOrder[j], nextOrder[i]];
        }
        if (nextOrder.length > 1 && nextOrder[0] === lastIndexRef.current) {
          nextOrder.push(nextOrder.shift()!);
        }
        orderRef.current = nextOrder;
      }
      const nextIdx = orderRef.current.shift()!;
      lastIndexRef.current = nextIdx;
      return LANDING_SAMPLE_ENTRIES[nextIdx];
    };

    const handlePointerMove = (e: PointerEvent) => {
      if (e.pointerType !== 'touch') {
        movingUntilRef.current = performance.now() + 800;
      }
    };

    const handlePointerDown = () => {
      movingUntilRef.current = performance.now() + 1500;
    };

    document.addEventListener('pointermove', handlePointerMove);
    document.addEventListener('pointerdown', handlePointerDown);

    (async () => {
      while (!cancelled) {
        setFadingOut(false);
        setLines({ t0: '', t1: '', t2: '' });
        const script = toScript(nextEntry());

        for (const stage of script) {
          if (cancelled) return;
          setActiveStage(stage.key);
          let typed = '';

          for (let p = 0; p < stage.parts.length; p++) {
            await sleep(stage.gaps[p]);
            if (cancelled) return;
            const [txt, speed] = stage.parts[p];
            for (const ch of txt) {
              await waitWhilePaused();
              if (cancelled) return;
              typed += ch;
              setLines((prev) => ({ ...prev, [stage.key]: typed }));
              await sleep(speed + Math.random() * 50);
            }
          }
        }

        await sleep(5200);
        if (cancelled) return;
        setFadingOut(true);
        await sleep(900);
        if (cancelled) return;
        setFadingOut(false);
      }
    })();

    return () => {
      cancelled = true;
      timers.forEach((id) => clearTimeout(id));
      timers.clear();
      document.removeEventListener('pointermove', handlePointerMove);
      document.removeEventListener('pointerdown', handlePointerDown);
    };
  }, [reducedMotion]);

  const first = LANDING_SAMPLE_ENTRIES[0];

  return (
    <div className="relative">
      <div className="sr-only">
        <p>{first.t.replace('|', '')}</p>
        <p>{first.o}</p>
        <p>{first.r}</p>
      </div>

      <div
        aria-live="off"
        aria-hidden="true"
        className={`flex flex-col gap-6 min-h-[330px] pt-6 transition-opacity duration-[800ms] ease-out ${
          fadingOut ? 'opacity-0' : 'opacity-100'
        }`}
      >
        <div
          className="text-[clamp(22px,5.4vw,32px)] leading-[1.4] tracking-[-0.01em] font-medium text-ink min-h-[1.4em]"
          style={{ fontFamily: 'var(--font-write)' }}
        >
          {lines.t0}
          {activeStage === 't0' && <span className="makth-caret" />}
        </div>

        <div className="ms-[20px] text-[clamp(16px,3.4vw,20px)] leading-[1.5] font-normal text-muted-ink min-h-[1.4em]">
          {lines.t1}
          {activeStage === 't1' && <span className="makth-caret" />}
        </div>

        <div className="ms-[40px] text-[clamp(15px,3vw,17px)] leading-[1.5] font-normal text-brand-text min-h-[1.4em]">
          {lines.t2}
          {activeStage === 't2' && <span className="makth-caret" />}
        </div>
      </div>
    </div>
  );
};
