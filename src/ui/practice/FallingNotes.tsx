import { useEffect, useRef } from 'react';
import type { HandSelection, Score } from '../../core/types';
import { keyboardLayout } from '../components/PianoKeyboard';
import { drawLaneWord, drawLanes, drawNoteBar, fitCanvas } from '../components/noteLanes';
import { midiToName } from '../../core/music';
import { HOLD_WORD, practiceLive, verdictHex } from './live';
import { liveKeys } from '../live';
import { OK, canvasColors } from '../design/palette';

interface Props {
  score: Score;
  low: number;
  high: number;
  hands: HandSelection;
  lookAheadSec: number;
  dark: boolean;
  showNames: boolean;
}

/**
 * Falling notes on a 2D canvas at display rate, decoupled from React. The view sits directly on
 * the keyboard and shares its geometry, so every note runs straight into the key that plays it.
 * Bar length = duration; the hands have their own colours; the lane of a struck key lights up.
 */
export function FallingNotes({ score, low, high, hands, lookAheadSec, dark, showNames }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current!;
    const ctx = canvas.getContext('2d')!;
    const lanes = new Map(keyboardLayout(low, high).map((k) => [k.midi, k]));
    const notes = [...score.notes].sort((a, b) => a.startBeat - b.startBeat);
    const byId = new Map(notes.map((n) => [n.id, n]));
    const maxDur = Math.max(4, ...notes.map((n) => n.durationBeats));
    const col = canvasColors(dark);
    const practised = (h: string) => hands === 'both' || h === hands || (h === 'unknown' && hands === 'R');
    let raf = 0;
    let { w, h } = fitCanvas(canvas, ctx);
    const ro = new ResizeObserver(() => ({ w, h } = fitCanvas(canvas, ctx)));
    ro.observe(canvas);

    const lowerBound = (beat: number) => {
      let lo = 0;
      let hi = notes.length;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (notes[mid].startBeat < beat) lo = mid + 1;
        else hi = mid;
      }
      return lo;
    };

    const lightLane = (midi: number, fill: string, alpha: number) => {
      const k = lanes.get(midi);
      if (!k) return;
      ctx.globalAlpha = alpha;
      ctx.fillStyle = fill;
      ctx.fillRect((k.left / 100) * w, 0, (k.width / 100) * w, h);
      ctx.globalAlpha = 1;
    };

    const draw = () => {
      raf = requestAnimationFrame(draw);
      if (!w || !h) return;
      const beat = practiceLive.getBeat();
      const spb = practiceLive.secPerBeat || 0.5;
      const visBeats = Math.max(0.5, lookAheadSec / spb);
      const pxPerBeat = h / visBeats;
      const yOf = (b: number) => h - (b - beat) * pxPerBeat;
      drawLanes(ctx, lanes, w, h, col);
      // Loop range shading.
      const loop = practiceLive.loop;
      if (loop) {
        ctx.fillStyle = OK.blue;
        ctx.globalAlpha = 0.07;
        const y0 = Math.max(0, yOf(loop.endBeat));
        ctx.fillRect(0, y0, w, Math.min(h, yOf(loop.startBeat)) - y0);
        ctx.globalAlpha = 1;
      }
      // Bar lines.
      ctx.font = '500 11px Inter, system-ui, sans-serif';
      for (const m of score.measures) {
        const y = Math.round(yOf(m.startBeat));
        if (y < -2 || y > h) continue;
        ctx.fillStyle = col.line;
        ctx.fillRect(0, y, w, 1);
        ctx.fillStyle = col.text;
        ctx.fillText(String(m.number ?? m.index + 1), 6, y - 4);
      }
      // Lanes light up under the learner's hands: held keys, then a short verdict flash.
      for (const [midi, mark] of liveKeys.pressed) lightLane(midi, mark === 'down' ? col.head : verdictHex(mark === 'hit' ? 'perfect' : 'wrong', dark), 0.08);
      for (const midi of liveKeys.playing.keys()) if (!liveKeys.pressed.has(midi)) lightLane(midi, col.head, 0.08);
      const now = performance.now();
      for (const [midi, f] of practiceLive.flashes) {
        if (f.until < now) {
          practiceLive.flashes.delete(midi);
          continue;
        }
        const fill = f.kind === 'hit' ? verdictHex('perfect', dark) : f.kind === 'wrong' ? verdictHex('wrong', dark) : OK.stone;
        lightLane(midi, fill, 0.22 * Math.min(1, (f.until - now) / 200));
      }
      // Notes in view.
      const end = beat + visBeats + 0.1;
      for (let i = lowerBound(beat - maxDur - 1); i < notes.length; i++) {
        const n = notes[i];
        if (n.startBeat > end) break;
        const k = lanes.get(n.midi);
        if (!k) continue;
        const top = yOf(n.startBeat + n.durationBeats);
        const bottom = yOf(n.startBeat);
        if (bottom < 0 || top > h) continue;
        const mark = practiceLive.marks.get(n.id);
        const fill = mark ? verdictHex(mark, dark) : n.hand === 'L' ? col.L : col.R;
        // The other hand is context, not a cue: faint and unnamed.
        const cue = !!mark || practised(n.hand);
        const alpha = mark === 'missed' ? 0.45 : cue ? 1 : 0.28;
        const hold = practiceLive.holds.get(n.id);
        drawNoteBar(ctx, k, w, { top, bottom, floor: h, fill, alpha, label: showNames && cue ? midiToName(n.midi, false, false) : undefined, word: hold && HOLD_WORD[hold] });
      }
      // A note held too long has already run into its key, or was pressed before the loop restarted.
      for (const [midi, id] of practiceLive.overheld) {
        const n = byId.get(id);
        const k = lanes.get(midi);
        if (n && k && (!practiceLive.holds.has(id) || yOf(n.startBeat + n.durationBeats) >= h)) drawLaneWord(ctx, k, w, HOLD_WORD.long, col.head, 0, h);
      }
    };
    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [score, low, high, hands, lookAheadSec, dark, showNames]);

  return (
    <div className="falling-wrap">
      <canvas ref={canvasRef} aria-label="Falling notes" role="img" />
    </div>
  );
}
