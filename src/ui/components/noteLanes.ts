import type { keyboardLayout } from './PianoKeyboard';
import { OK, type canvasColors } from '../design/palette';

export type KeyLanes = Map<number, ReturnType<typeof keyboardLayout>[number]>;

/** The keyboard's keys carried up into a note view: black-key lanes and a line at every C and F. */
export function drawLanes(ctx: CanvasRenderingContext2D, lanes: KeyLanes, w: number, h: number, col: ReturnType<typeof canvasColors>) {
  ctx.fillStyle = col.bg;
  ctx.fillRect(0, 0, w, h);
  for (const k of lanes.values()) {
    const x = (k.left / 100) * w;
    if (k.black) {
      ctx.globalAlpha = col.laneAlpha;
      ctx.fillStyle = col.lane;
      ctx.fillRect(x, 0, (k.width / 100) * w, h);
    } else if (k.midi % 12 === 0 || k.midi % 12 === 5) {
      ctx.globalAlpha = k.midi % 12 === 0 ? 1 : 0.5;
      ctx.fillStyle = col.line;
      ctx.fillRect(Math.round(x), 0, 1, h);
    }
  }
  ctx.globalAlpha = 1;
}

export interface NoteBar {
  /** Top and bottom edge (px). The bar is clipped at `floor`, where the keys begin. */
  top: number;
  bottom: number;
  floor: number;
  fill: string;
  alpha: number;
  label?: string;
}

/** A note as a flat bar exactly as wide as its key. Black-key notes are a shade darker. */
export function drawNoteBar(ctx: CanvasRenderingContext2D, key: { left: number; width: number; black: boolean }, w: number, n: NoteBar) {
  const x = Math.round((key.left / 100) * w) + 1;
  const bw = Math.max(3, Math.round((key.width / 100) * w) - 2);
  // A gap at the top keeps repeated notes apart.
  const top = Math.min(n.top + 3, n.bottom - 4);
  const bottom = Math.min(n.bottom, n.floor);
  if (bottom <= top) return;
  ctx.globalAlpha = n.alpha;
  ctx.fillStyle = n.fill;
  ctx.fillRect(x, top, bw, bottom - top);
  if (key.black) {
    ctx.globalAlpha = n.alpha * 0.3;
    ctx.fillStyle = OK.ink;
    ctx.fillRect(x, top, bw, bottom - top);
  }
  const size = bw >= 26 ? 13 : 10;
  if (n.label && bottom - top > size + 6 && bw > 12) {
    ctx.globalAlpha = 1;
    ctx.fillStyle = n.fill === OK.purpleSoft && !key.black ? OK.ink : OK.white;
    ctx.font = `500 ${size}px Inter, system-ui, sans-serif`;
    ctx.textAlign = 'center';
    // The name rides at the bottom edge and stays readable while the note runs into its key.
    ctx.fillText(n.label, x + bw / 2, bottom - 6);
    ctx.textAlign = 'start';
  }
  ctx.globalAlpha = 1;
}

/** Sizes a canvas to its box at the screen's resolution; returns the box in CSS pixels. */
export function fitCanvas(canvas: HTMLCanvasElement, ctx: CanvasRenderingContext2D): { w: number; h: number } {
  const dpr = window.devicePixelRatio || 1;
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { w, h };
}
