import { useEffect, useRef } from 'react';
import { useDark } from '../hooks';
import { canvasColors } from '../design/palette';
import { keyboardLayout } from './PianoKeyboard';
import { drawLanes, drawNoteBar, fitCanvas } from './noteLanes';
import type { RollNote } from './PianoRoll';

interface Props {
  low: number;
  high: number;
  height: number;
  /** Notes played so far, in seconds on the same clock as `now` (read every frame, may be mutated). */
  notes: readonly RollNote[];
  /** Notes still held down: they keep growing out of their key. */
  held: ReadonlySet<number>;
  now: () => number;
  /** Seconds a note stays in view. */
  windowSec?: number;
}

/** Free play: every note rises out of the key that played it. Sits directly on the keyboard. */
export function RisingNotes({ low, high, height, notes, held, now, windowSec = 5 }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const dark = useDark();
  useEffect(() => {
    const canvas = ref.current!;
    const ctx = canvas.getContext('2d')!;
    const lanes = new Map(keyboardLayout(low, high).map((k) => [k.midi, k]));
    const col = canvasColors(dark);
    let { w, h } = fitCanvas(canvas, ctx);
    const ro = new ResizeObserver(() => ({ w, h } = fitCanvas(canvas, ctx)));
    ro.observe(canvas);
    let raf = requestAnimationFrame(function draw() {
      raf = requestAnimationFrame(draw);
      if (!w || !h) return;
      drawLanes(ctx, lanes, w, h, col);
      const t = now();
      const px = h / windowSec;
      const latest = new Set<number>();
      for (let i = notes.length - 1; i >= 0; i--) {
        const n = notes[i];
        const growing = held.has(n.midi) && !latest.has(n.midi);
        latest.add(n.midi);
        const end = growing ? t : n.start + n.duration;
        const k = lanes.get(n.midi);
        if (!k || t - end > windowSec) continue;
        const bottom = h - (t - end) * px;
        drawNoteBar(ctx, k, w, { top: Math.min(h - (t - n.start) * px, bottom - 6), bottom, floor: h, fill: n.hand === 'L' ? col.L : col.R, alpha: 1 });
      }
    });
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [low, high, notes, held, now, dark, windowSec]);
  return <canvas ref={ref} style={{ width: '100%', height, display: 'block' }} role="img" aria-label="Notes you played" />;
}
