import { useEffect, useRef } from 'react';

/** Keep the active prompt visible after starting from the bottom of a long settings form. */
export default function LocalProgress({ step, total, title, detail, seconds, urgent = 4 }: {
  step: number;
  total: number;
  title: string;
  detail: string;
  seconds?: number;
  urgent?: number;
}) {
  const bar = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (bar.current && bar.current.getBoundingClientRect().top < 0) bar.current.scrollIntoView({ block: 'start' });
  }, [step]);
  return (
    <div ref={bar} className="flex scroll-mt-20 items-center justify-between gap-4">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap justify-between gap-x-2 text-sm font-bold">
          <span className="text-white/70">{title} {step} of {total}</span>
          <span>{detail}</span>
        </div>
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-white/10" role="progressbar" aria-label={title}
          aria-valuenow={step} aria-valuemin={0} aria-valuemax={total}>
          <div className="progress-fill h-full w-full origin-left rounded-full bg-[var(--accent-cool)]"
            style={{ transform: `scaleX(${step / total})` }} />
        </div>
      </div>
      {seconds !== undefined && (
        <div role="timer" aria-label={`${seconds} seconds left`}
          className={`grid h-14 w-14 shrink-0 place-items-center rounded-full border-[3px] text-lg font-black tabular-nums ${seconds <= urgent ? 'border-red-400/80 text-red-300' : 'border-[var(--accent-cool)]'}`}>
          {seconds}s
        </div>
      )}
    </div>
  );
}
