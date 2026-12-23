import { useEffect, useRef } from 'react';
import type { Score } from '../../core/types';
import { countInNumber } from '../../core/playback/countIn';
import { timeSignatureAt } from '../../core/score/tempo';
import { practiceLive } from './live';

/** Runs `update` every frame while mounted, outside React. */
function useFrame(update: () => void) {
  const fn = useRef(update);
  fn.current = update;
  useEffect(() => {
    let raf = requestAnimationFrame(function tick() {
      fn.current();
      raf = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(raf);
  }, []);
}

/** How far through the piece (or the chosen bars) the cursor is: a thin line under the toolbar. */
export function PlayProgress({ start, end }: { start: number; end: number }) {
  const ref = useRef<HTMLDivElement>(null);
  useFrame(() => {
    const x = Math.max(0, Math.min(1, (practiceLive.getBeat() - start) / Math.max(1e-6, end - start)));
    ref.current!.style.transform = `scaleX(${x.toFixed(4)})`;
  });
  return (
    <div className="play-progress" aria-hidden="true">
      <div ref={ref} />
    </div>
  );
}

/** Counts the learner in, on screen, for as long as the count-in lasts. */
export function CountIn({ score }: { score: Score }) {
  const ref = useRef<HTMLDivElement>(null);
  useFrame(() => {
    const el = ref.current!;
    const c = practiceLive.running ? practiceLive.countIn : null;
    let text = '';
    if (c) {
      const n = countInNumber(c.startBeat - practiceLive.getBeat(), c.beats, timeSignatureAt(score.timeSignatures, c.startBeat));
      if (n !== null) text = String(n);
    }
    if (el.textContent !== text) el.textContent = text;
  });
  // The metronome clicks are the audible version, so screen readers are not interrupted.
  return <div className="count-in" ref={ref} aria-hidden="true" />;
}
