import { useEffect, useRef, useState } from 'react';
import type { OpenSheetMusicDisplay as OSMDType, GraphicalNote, Cursor } from 'opensheetmusicdisplay';
import type { Score } from '../../core/types';
import { exportMusicXml } from '../../core/score/export-musicxml';
import { diatonicStep, midiToName } from '../../core/music';
import { mapMomentsToSteps, momentAt, type OsmdStep, type StepMapping } from './sheetmap';
import { HOLD_WORD, practiceLive, verdictHex } from './live';
import { OK } from '../design/palette';

interface Props {
  score: Score;
  showFingering: boolean;
  showLyrics: boolean;
  /** 0 = hidden, 1 = fully visible beginner note names */
  noteNameOpacity: number | null;
  dark: boolean;
  zoom?: number;
  fitHeight?: boolean;
  /** Performance measure clicked. */
  onMeasureClick?: (measure: number) => void;
  /** Performance measures dragged across (loop). */
  onLoopSelect?: (start: number, end: number) => void;
}

interface StepInfo extends OsmdStep {
  gnotes: GraphicalNote[];
  iter: unknown;
}

const EPS = 1e-4;

/** Note-name pills under each staff: height, gap between stacked pills and offset below the notes (px). */
const PILL_H = 15;
const PILL_GAP = 2;
const PILL_TOP = 6;
/** Half the widest pill (px), so the reserved space covers the pills on either side of a notehead. */
const PILL_HALF_W = 15;
const MIN_FIT_HEIGHT_ZOOM = 0.5;
const WORD_HEIGHT = 2;
const SMALL_WORD_HEIGHT = 1.5;
const MAX_WORD_SHRINK_STEPS = 8;
const LYRIC_ELEMENTS = /<lyric(?=[\s/>])(?:[^>]*\/>|[\s\S]*?<\/lyric>)/g;

// The parts of OSMD's (untyped, internal) layout calculator that the pill spacing touches.
type SkyBottom = { SkyLine: number[]; BottomLine: number[]; SamplingUnit: number };
type CalcNote = { sourceNote: { isRest: () => boolean; NoteTie?: { StartNote: unknown } } };
type CalcEntry = {
  PositionAndShape: { RelativePosition: { x: number }; BorderLeft: number; BorderRight: number };
  graphicalVoiceEntries: { notes: CalcNote[] }[];
};
type CalcMeasure = { PositionAndShape: { RelativePosition: { x: number }; BorderRight: number }; staffEntries: CalcEntry[]; IsExtraGraphicalMeasure?: boolean };
type CalcStaffLine = { Measures: CalcMeasure[]; LyricsDashes: Pick<CalcMeasure, 'PositionAndShape'>[]; SkyBottomLineCalculator: SkyBottom };
type Calc = { musicSystems: { StaffLines: CalcStaffLine[] }[]; calculateSkyBottomLines: () => void; calculateLyricsPosition: () => void };
type StaffLines = OSMDType['GraphicSheet']['MusicPages'][number]['MusicSystems'][number]['StaffLines'];

function staffDepth(line: CalcStaffLine): number {
  return line.SkyBottomLineCalculator.BottomLine.reduce((a, b) => Math.max(a, b), 4);
}

/** Notes that get a name pill in a staff entry (rests and tied continuations get none). */
function pillCount(e: CalcEntry): number {
  let n = 0;
  for (const ve of e.graphicalVoiceEntries) {
    for (const g of ve.notes) {
      const src = g.sourceNote;
      if (!src.isRest() && (!src.NoteTie || src.NoteTie.StartNote === src)) n++;
    }
  }
  return n;
}

/**
 * Makes OSMD leave room for the note-name pills only where they are drawn. Once the notes are
 * engraved, each staff line remembers how low its notes reach (where the pills start); after the
 * fingerings, dynamics and pedal marks are placed, and before the words are, its bottom line is
 * lowered under every chord by that chord's stack of pills. The words then go below the pills, and
 * the gap below a staff grows with the chords in that system, not with the biggest chord anywhere
 * in the piece.
 */
function reservePillSpace(osmd: OSMDType, pillBase: WeakMap<object, number>, pillScale: () => number) {
  const calc = osmd.GraphicSheet.GetCalculator as unknown as Calc;
  const skyLines = calc.calculateSkyBottomLines.bind(calc);
  calc.calculateSkyBottomLines = () => {
    skyLines();
    for (const sys of calc.musicSystems) {
      for (const line of sys.StaffLines) pillBase.set(line, staffDepth(line));
    }
  };
  const lyrics = calc.calculateLyricsPosition.bind(calc);
  calc.calculateLyricsPosition = () => {
    const unit = (10 * osmd.zoom) / pillScale();
    for (const sys of calc.musicSystems) {
      for (const line of sys.StaffLines) {
        const top = (pillBase.get(line) ?? 4) + PILL_TOP / unit;
        const { BottomLine: bottom, SamplingUnit: per } = line.SkyBottomLineCalculator;
        for (const m of line.Measures) {
          for (const e of m.staffEntries) {
            const rows = pillCount(e);
            if (!rows) continue;
            const x = m.PositionAndShape.RelativePosition.x + e.PositionAndShape.RelativePosition.x;
            const half = PILL_HALF_W / unit;
            const from = Math.max(0, Math.floor((x + e.PositionAndShape.BorderLeft - half) * per));
            const to = Math.min(bottom.length - 1, Math.ceil((x + e.PositionAndShape.BorderRight + half) * per));
            const reach = top + (rows * (PILL_H + PILL_GAP)) / unit;
            for (let i = from; i <= to; i++) bottom[i] = Math.max(bottom[i], reach);
          }
        }
      }
    }
    lyrics();
  };
}

/** Top and bottom (px from the top of the engraving) of a system: all it draws, name pills included. */
function systemSpan(osmd: OSMDType, lines: StaffLines): { top: number; bottom: number } {
  const first = lines[0];
  const last = lines[lines.length - 1];
  const height = (first as unknown as CalcStaffLine).SkyBottomLineCalculator.SkyLine.reduce((a, b) => Math.min(a, b), 0);
  return {
    top: (first.PositionAndShape.AbsolutePosition.y + height) * 10 * osmd.zoom,
    bottom: (last.PositionAndShape.AbsolutePosition.y + staffDepth(last as unknown as CalcStaffLine)) * 10 * osmd.zoom,
  };
}

function dropLineEndHyphens(osmd: OSMDType) {
  const calc = osmd.GraphicSheet.GetCalculator as unknown as Calc;
  const lyrics = calc.calculateLyricsPosition.bind(calc);
  calc.calculateLyricsPosition = () => {
    lyrics();
    const onePx = 1 / (10 * osmd.zoom);
    for (const line of calc.musicSystems.flatMap((system) => system.StaffLines)) {
      const last = line.Measures.findLast((m) => !m.IsExtraGraphicalMeasure)!.PositionAndShape;
      const end = last.RelativePosition.x + last.BorderRight - onePx;
      line.LyricsDashes = line.LyricsDashes.filter(({ PositionAndShape: dash }) => dash.RelativePosition.x + dash.BorderRight < end);
    }
  };
}

function wordsTouch(host: HTMLElement | null): boolean {
  const words = Array.from(host?.querySelectorAll('svg .lyrics text') ?? [], (word) => word.getBoundingClientRect()).sort((a, b) => a.top - b.top);
  return words.some((a, i) => {
    for (let j = i + 1; j < words.length && words[j].top - a.top < a.height / 2; j++) {
      const b = words[j];
      if (b.left !== a.left && b.left <= a.right && a.left <= b.right) return true;
    }
    return false;
  });
}

function noteheads(g: GraphicalNote | null | undefined): HTMLElement[] {
  return (g as unknown as { getNoteheadSVGs?: () => HTMLElement[] } | null | undefined)?.getNoteheadSVGs?.() ?? [];
}

function firstSystemBottom(osmd: OSMDType): number {
  const lines = osmd.GraphicSheet.MusicPages[0]?.MusicSystems[0]?.StaffLines;
  return lines?.length ? systemSpan(osmd, lines).bottom : 0;
}

/**
 * Sheet music view (OpenSheetMusicDisplay / VexFlow). The cursor follows the current score
 * event, the page auto-scrolls a line ahead, played notes are coloured in place (plus an icon
 * so colour is never the only signal), and wrong pitches show a small red ghost notehead.
 */
export function SheetView({ score, showFingering, showLyrics, noteNameOpacity, dark, zoom = 1, fitHeight = false, onMeasureClick, onLoopSelect }: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const overlayRef = useRef<SVGSVGElement>(null);
  const marksRef = useRef<SVGGElement>(null);
  const namesRef = useRef<SVGGElement>(null);
  const osmdRef = useRef<OSMDType | null>(null);
  const stepsRef = useRef<StepInfo[]>([]);
  const mapRef = useRef<StepMapping>({ beats: [], steps: [] });
  const curStep = useRef(-1);
  const colored = useRef(new Set<Element>());
  const noteStep = useRef(new Map<string, number>());
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [error, setError] = useState('');
  const [renderGen, setRenderGen] = useState(0);
  const dragStart = useRef<number | null>(null);
  /** How low each OSMD staff line's notes reach (staff units); the name pills hang below it. */
  const pillBase = useRef(new WeakMap<object, number>());
  const namesShown = noteNameOpacity === null ? null : noteNameOpacity > 0.02;
  const fitHeightRef = useRef(fitHeight);
  fitHeightRef.current = fitHeight;
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;
  const pillScale = () => (fitHeightRef.current && osmdRef.current ? osmdRef.current.zoom / zoomRef.current : 1);
  const engraved = useRef({ width: 0, height: 0 });

  // Load + render.
  useEffect(() => {
    if (namesShown === null) return;
    let cancelled = false;
    setStatus('loading');
    (async () => {
      try {
        const { OpenSheetMusicDisplay } = await import('opensheetmusicdisplay');
        if (cancelled || !hostRef.current) return;
        hostRef.current.innerHTML = '';
        const osmd = new OpenSheetMusicDisplay(hostRef.current, {
          autoResize: false,
          backend: 'svg',
          drawTitle: false,
          drawSubtitle: false,
          drawComposer: false,
          drawCredits: false,
          drawPartNames: false,
          drawFingerings: showFingering,
          drawMeasureNumbers: true,
          followCursor: false,
          cursorsOptions: [{ type: 0, color: OK.blue, alpha: 0.3, follow: false }],
        });
        osmdRef.current = osmd;
        const xml = score.musicxml ?? exportMusicXml(score);
        await osmd.load(showLyrics ? xml : xml.replace(LYRIC_ELEMENTS, ''));
        if (cancelled) return;
        adjustLayout(osmd);
        renderFit(osmd);
        buildSteps(osmd);
        setStatus('ready');
        setRenderGen((g) => g + 1);
      } catch (e) {
        console.error(e);
        if (!cancelled) {
          setError((e as Error).message);
          setStatus('error');
        }
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [score, showFingering, showLyrics, namesShown]);

  const adjustLayout = (osmd: OSMDType) => {
    if (namesShown) reservePillSpace(osmd, pillBase.current, pillScale);
    dropLineEndHyphens(osmd);
  };

  /**
   * Engraves at the requested zoom, then shrinks it if a bar is still too wide for the view, so the
   * sheet always fits the screen's width and never scrolls sideways.
   */
  const renderFit = (osmd: OSMDType) => {
    const avail = wrapRef.current?.clientWidth ?? 0;
    const height = wrapRef.current?.clientHeight ?? 0;
    engraved.current = { width: avail, height };
    const fit = (wordHeight: number) => {
      if (osmd.EngravingRules.LyricsHeight !== wordHeight) {
        osmd.EngravingRules.LyricsHeight = wordHeight;
        // render() keeps the old word size: the labels are built here, with a new calculator.
        osmd.updateGraphic();
        adjustLayout(osmd);
      }
      osmd.zoom = zoom;
      osmd.render();
      for (let i = 0; i < 4; i++) {
        const drawn = hostRef.current?.querySelector('svg')?.getBoundingClientRect().width ?? 0;
        const tooWide = avail && drawn > avail + 0.5 ? drawn / avail : 1;
        const tooTall = fitHeightRef.current && height ? firstSystemBottom(osmd) / height : 1;
        const forWidth = tooWide > 1 ? (osmd.zoom / tooWide) * 0.98 : osmd.zoom;
        const forHeight = tooTall > 1 ? Math.max(MIN_FIT_HEIGHT_ZOOM, (osmd.zoom / tooTall) * 0.98) : osmd.zoom;
        const next = Math.max(0.3, Math.min(forWidth, forHeight));
        if (next >= osmd.zoom) return;
        osmd.zoom = next;
        osmd.render();
      }
    };
    fit(WORD_HEIGHT);
    if (!wordsTouch(hostRef.current)) return;
    fit(SMALL_WORD_HEIGHT);
    if (!wordsTouch(hostRef.current)) return;
    const fitted = osmd.zoom;
    const touchAfter = (steps: number) => {
      osmd.zoom = fitted * 0.95 ** steps;
      osmd.render();
      return wordsTouch(hostRef.current);
    };
    let touching = 0;
    let apart = MAX_WORD_SHRINK_STEPS;
    if (touchAfter(apart)) {
      touchAfter(0);
      return;
    }
    while (apart - touching > 1) {
      const middle = Math.floor((touching + apart) / 2);
      if (touchAfter(middle)) touching = middle;
      else apart = middle;
    }
    touchAfter(apart);
  };

  const buildSteps = (osmd: OSMDType) => {
    const cursor = osmd.cursor as Cursor;
    cursor.show();
    cursor.reset();
    const steps: StepInfo[] = [];
    let guard = 0;
    while (!cursor.Iterator.EndReached && guard++ < 20000) {
      const it = cursor.Iterator;
      const m = it.CurrentMeasure;
      const abs = it.currentTimeStamp.RealValue * 4;
      const mStart = m ? m.AbsoluteTimestamp.RealValue * 4 : 0;
      steps.push({ measureIndex: it.CurrentMeasureIndex, relBeat: abs - mStart, gnotes: cursor.GNotesUnderCursor(), iter: it.clone() });
      cursor.next();
    }
    stepsRef.current = steps;
    mapRef.current = mapMomentsToSteps(score, steps);
    noteStep.current.clear();
    for (const n of score.notes) {
      const k = momentAt(mapRef.current, n.startBeat);
      if (k >= 0) noteStep.current.set(n.id, mapRef.current.steps[k]);
    }
    cursor.reset();
    curStep.current = 0;
    colored.current.clear();
  };

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    let timer: number | undefined;
    const ro = new ResizeObserver(() => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        const osmd = osmdRef.current;
        if (!osmd || status !== 'ready') return;
        const { width, height } = engraved.current;
        if (el.clientWidth === width && (!fitHeightRef.current || el.clientHeight === height)) return;
        renderFit(osmd);
        buildSteps(osmd);
        setRenderGen((g) => g + 1);
      }, 250);
    });
    ro.observe(el);
    return () => {
      ro.disconnect();
      window.clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status]);

  useEffect(() => {
    const osmd = osmdRef.current;
    if (!osmd || status !== 'ready') return;
    renderFit(osmd);
    buildSteps(osmd);
    setRenderGen((g) => g + 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [zoom, fitHeight]);

  // Cursor follow + autoscroll at display rate.
  useEffect(() => {
    if (status !== 'ready') return;
    let raf = 0;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const osmd = osmdRef.current;
      if (!osmd) return;
      const k = momentAt(mapRef.current, practiceLive.getBeat());
      const step = k < 0 ? 0 : mapRef.current.steps[k];
      if (step === curStep.current || step === undefined) return;
      const cursor = osmd.cursor;
      if (step === curStep.current + 1) cursor.next();
      else {
        const info = stepsRef.current[step];
        if (!info) return;
        (cursor as unknown as { iterator: unknown }).iterator = (info.iter as { clone: () => unknown }).clone();
        cursor.update();
      }
      curStep.current = step;
      scrollToCursor();
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [status, renderGen]);

  const scrollToCursor = () => {
    const wrap = wrapRef.current;
    const osmd = osmdRef.current;
    const el = osmd?.cursor?.cursorElement;
    if (!wrap || !osmd || !el) return;
    let want: number;
    if (fitHeight) {
      const measure = stepsRef.current[curStep.current]?.measureIndex;
      const lines = osmd.GraphicSheet.MeasureList[measure ?? -1]?.find(Boolean)?.ParentStaffLine.ParentMusicSystem.StaffLines;
      const svg = hostRef.current?.querySelector('svg');
      if (!lines || !svg) return;
      const { top, bottom } = systemSpan(osmd, lines);
      const svgTop = svg.getBoundingClientRect().top - wrap.getBoundingClientRect().top + wrap.scrollTop;
      want = svgTop + top - Math.max(0, wrap.clientHeight - (bottom - top)) * 0.4;
    } else {
      const top = el.offsetTop;
      if (top >= wrap.scrollTop + 10 && top + el.offsetHeight <= wrap.scrollTop + wrap.clientHeight * 0.7) return;
      // Keep the cursor's line in the upper third so the next line is visible ahead.
      want = top - wrap.clientHeight * 0.18;
    }
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    wrap.scrollTo({ top: Math.max(0, want), behavior: reduce ? 'auto' : 'smooth' });
  };

  // Verdict colouring + overlay.
  useEffect(() => {
    if (status !== 'ready') return;
    drawNoteNames();
    const apply = () => drawMarks();
    apply();
    return practiceLive.subscribe(apply);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, renderGen, dark, noteNameOpacity]);

  const findGNote = (noteId: string, midi: number): GraphicalNote | null => {
    const s = noteStep.current.get(noteId);
    if (s === undefined) return null;
    const info = stepsRef.current[s];
    return info?.gnotes.find((g) => (g.sourceNote as unknown as { halfTone: number }).halfTone + 12 === midi) ?? null;
  };

  // Beginner note names: a row of hand-coloured pills under each staff line (blue = right hand,
  // soft purple = left, as on the keyboard and falling notes), so they never read as part of the
  // black engraving. Chords stack top to bottom in pitch order.
  const drawNoteNames = () => {
    const layer = namesRef.current;
    const host = hostRef.current;
    if (!layer || !host) return;
    layer.innerHTML = '';
    const sheetSvg = host.querySelector('.osmd-host svg');
    const osmd = osmdRef.current;
    if (!namesShown || !sheetSvg || !osmd) return;
    const hostRect = host.getBoundingClientRect();
    const flats = (score.keySignatures[0]?.fifths ?? 0) < 0;
    const svgTop = sheetSvg.getBoundingClientRect().top - hostRect.top;
    const unit = 10 * osmd.zoom;
    type Label = { midi: number; left: boolean; name: string };
    const rows = new Map<unknown, number>();
    const chords = new Map<unknown, { x: number; row: unknown; labels: Label[] }>();
    // Keyed by graphical note: chord notes share one notehead group, repeats share one note.
    const seen = new Set<GraphicalNote>();
    for (const n of score.notes) {
      const g = findGNote(n.id, n.midi);
      const head = noteheads(g)[0];
      if (!g || !head || seen.has(g)) continue;
      seen.add(g);
      const r = head.getBoundingClientRect();
      if (!r.width) continue;
      const entry = g.parentVoiceEntry?.parentStaffEntry;
      const measure = entry?.parentMeasure;
      const row = measure?.ParentStaffLine ?? head;
      // Below the staff line's lowest note or stem (the depth OSMD left room under, see
      // reservePillSpace), or below this note when that is unknown.
      const base = measure && pillBase.current.get(measure.ParentStaffLine);
      const staffBottom = measure ? svgTop + (measure.PositionAndShape.AbsolutePosition.y + (base ?? 4)) * unit : 0;
      const body = (g as unknown as { getSVGGElement?: () => SVGGElement | null }).getSVGGElement?.()?.getBoundingClientRect();
      const below = base ? staffBottom : Math.max(staffBottom, (body && body.height ? body.bottom : r.bottom) - hostRect.top);
      rows.set(row, Math.max(rows.get(row) ?? 0, below));
      const key = entry ?? head;
      const chord = chords.get(key) ?? { x: r.left - hostRect.left + r.width / 2, row, labels: [] };
      chord.labels.push({ midi: n.midi, left: n.hand === 'L', name: midiToName(n.midi, flats, false) });
      chords.set(key, chord);
    }
    const scale = pillScale();
    const H = PILL_H * scale;
    const names: string[] = [];
    for (const chord of chords.values()) {
      const top = (rows.get(chord.row) ?? 0) + PILL_TOP * scale;
      chord.labels.sort((a, b) => b.midi - a.midi);
      chord.labels.forEach((l, i) => {
        const w = Math.max(H, (7 * l.name.length + 8) * scale);
        const y = top + i * (H + PILL_GAP * scale);
        names.push(
          `<rect x="${chord.x - w / 2}" y="${y}" width="${w}" height="${H}" rx="${H / 2}" fill="${l.left ? OK.purpleSoft : OK.blue}"/>` +
            `<text x="${chord.x}" y="${y + H / 2}" dy="0.35em" text-anchor="middle" font-family="Inter, system-ui, sans-serif" font-size="${11 * scale}" font-weight="500" fill="${l.left ? OK.ink : OK.white}">${l.name}</text>`,
        );
      });
    }
    layer.setAttribute('opacity', String(noteNameOpacity));
    layer.innerHTML = names.join('');
  };

  const drawMarks = () => {
    const overlay = overlayRef.current;
    const marks = marksRef.current;
    const host = hostRef.current;
    if (!overlay || !marks || !host) return;
    const hostRect = host.getBoundingClientRect();
    // Reset previously coloured noteheads.
    for (const el of colored.current) {
      el.removeAttribute('fill');
      el.removeAttribute('stroke');
      (el as SVGElement).style.removeProperty('fill');
    }
    colored.current.clear();
    const parts: string[] = [];
    const flats = (score.keySignatures[0]?.fifths ?? 0) < 0;
    const byId = new Map(score.notes.map((n) => [n.id, n]));
    for (const [id, v] of practiceLive.marks) {
      const n = byId.get(id);
      if (!n) continue;
      const g = findGNote(id, n.midi);
      if (!g) continue;
      const hex = verdictHex(v, false); // sheet is drawn light and inverted in dark mode
      const heads = noteheads(g);
      for (const h of heads) {
        for (const p of [h, ...Array.from(h.querySelectorAll('path'))]) {
          p.setAttribute('fill', hex);
          (p as unknown as SVGElement).style.fill = hex;
          colored.current.add(p);
        }
      }
      const r = heads[0]?.getBoundingClientRect();
      if (r && r.width) {
        const x = r.left - hostRect.left + r.width / 2;
        const y = r.top - hostRect.top;
        const icon = v === 'perfect' || v === 'good' || v === 'ok' ? '' : v === 'early' ? '←' : v === 'late' ? '→' : v === 'missed' ? '○' : v === 'uncertain' ? '?' : '';
        if (icon) parts.push(`<text x="${x}" y="${y - 4}" text-anchor="middle" font-size="13" font-weight="500" fill="${verdictHex(v, dark)}">${icon}</text>`);
      }
    }
    const holdWords = new Map<Element, Set<string>>();
    for (const [id, hold] of practiceLive.holds) {
      const n = byId.get(id);
      const g = n && findGNote(id, n.midi);
      const head = noteheads(g)[0];
      const r = head?.getBoundingClientRect();
      if (!head || !r || !r.width) continue;
      const words = holdWords.get(head) ?? new Set<string>();
      holdWords.set(head, words);
      if (words.has(hold)) continue;
      const mark = practiceLive.marks.get(id);
      const row = words.size + (mark === 'early' || mark === 'late' ? 1 : 0);
      words.add(hold);
      const x = r.left - hostRect.left + r.width / 2;
      const y = r.top - hostRect.top - 4 - row * 13;
      parts.push(`<text data-hold="${hold}" x="${x}" y="${y}" text-anchor="middle" font-size="11" font-weight="500" fill="${verdictHex('early', dark)}" stroke="${dark ? OK.ink : OK.white}" stroke-width="3" paint-order="stroke">${HOLD_WORD[hold]}</text>`);
    }
    // Ghost noteheads for wrong pitches.
    for (const w of practiceLive.wrongs) {
      if (!w.nearNoteId) continue;
      const n = byId.get(w.nearNoteId);
      if (!n) continue;
      const g = findGNote(n.id, n.midi);
      const head = noteheads(g)[0];
      const r = head?.getBoundingClientRect();
      if (!r || !r.width) continue;
      const steps = diatonicStep(w.midi, flats) - diatonicStep(n.midi, flats);
      const x = r.left - hostRect.left + r.width / 2 + r.width * 0.9;
      const y = r.top - hostRect.top + r.height / 2 - steps * (r.height / 2);
      const col = verdictHex('wrong', dark);
      parts.push(`<ellipse cx="${x}" cy="${y}" rx="${r.width / 2}" ry="${r.height / 2.3}" fill="none" stroke="${col}" stroke-width="2" opacity="0.85" transform="rotate(-20 ${x} ${y})"/>`);
      parts.push(`<text x="${x + r.width}" y="${y + 4}" font-size="11" font-weight="500" fill="${col}">${midiToName(w.midi, flats, false)}</text>`);
    }
    // Loop range highlight.
    const osmd = osmdRef.current;
    const loop = practiceLive.loop;
    const svg = host.querySelector('.osmd-host svg');
    if (osmd && loop && svg) {
      const svgRect = svg.getBoundingClientRect();
      const ox = svgRect.left - hostRect.left;
      const oy = svgRect.top - hostRect.top;
      const unit = 10 * osmd.zoom;
      const written = new Set(score.measures.filter((m) => m.startBeat >= loop.startBeat - EPS && m.startBeat < loop.endBeat - EPS).map((m) => m.sourceIndex ?? m.index));
      for (const mi of written) {
        const staves = (osmd.GraphicSheet.MeasureList[mi] ?? []).filter(Boolean);
        if (!staves.length) continue;
        const a = staves[0].PositionAndShape;
        const b = staves[staves.length - 1].PositionAndShape;
        const x = ox + (a.AbsolutePosition.x + a.BorderLeft) * unit;
        const y = oy + (a.AbsolutePosition.y + a.BorderTop - 1) * unit;
        const w = (a.BorderRight - a.BorderLeft) * unit;
        const h = (b.AbsolutePosition.y + b.BorderBottom - a.AbsolutePosition.y - a.BorderTop + 2) * unit;
        parts.unshift(`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${OK.blue}" opacity="0.08"/>`);
      }
    }
    overlay.setAttribute('width', String(host.scrollWidth));
    overlay.setAttribute('height', String(host.scrollHeight));
    marks.innerHTML = parts.join('');
  };

  // Measure hit-testing (click to jump, drag to loop).
  const measureAt = (clientX: number, clientY: number): number | null => {
    const osmd = osmdRef.current;
    const host = hostRef.current;
    if (!osmd || !host) return null;
    const svg = host.querySelector('svg');
    if (!svg) return null;
    const rect = svg.getBoundingClientRect();
    const unit = 10 * osmd.zoom;
    const x = (clientX - rect.left) / unit;
    const y = (clientY - rect.top) / unit;
    const list = osmd.GraphicSheet.MeasureList;
    for (let mi = 0; mi < list.length; mi++) {
      const staves = list[mi].filter(Boolean);
      if (!staves.length) continue;
      const ps0 = staves[0].PositionAndShape;
      const psN = staves[staves.length - 1].PositionAndShape;
      const x0 = ps0.AbsolutePosition.x + ps0.BorderLeft;
      const x1 = ps0.AbsolutePosition.x + ps0.BorderRight;
      const y0 = ps0.AbsolutePosition.y + ps0.BorderTop - 2;
      const y1 = psN.AbsolutePosition.y + psN.BorderBottom + 2;
      if (x >= x0 && x <= x1 && y >= y0 && y <= y1) {
        // Written measure -> first performance measure at or after the current position.
        const perf = score.measures.filter((m) => (m.sourceIndex ?? m.index) === mi);
        if (!perf.length) return null;
        const beat = practiceLive.getBeat();
        const after = perf.find((m) => m.startBeat >= beat - EPS);
        return (after ?? perf[0]).index;
      }
    }
    return null;
  };

  return (
    <div
      className={`sheet-wrap${dark ? ' dark-invert' : ''}`}
      ref={wrapRef}
      onPointerDown={(e) => {
        dragStart.current = measureAt(e.clientX, e.clientY);
      }}
      onPointerUp={(e) => {
        const a = dragStart.current;
        dragStart.current = null;
        const b = measureAt(e.clientX, e.clientY);
        if (a === null || b === null) return;
        if (a === b) onMeasureClick?.(a);
        else onLoopSelect?.(Math.min(a, b), Math.max(a, b));
      }}
      aria-label="Sheet music"
    >
      {status === 'loading' && <div className="muted small" style={{ padding: 16 }}>Engraving the score…</div>}
      {status === 'error' && <div className="notice bad" style={{ margin: 16 }}>Could not render this score: {error}. The falling-notes view still works.</div>}
      <div style={{ position: 'relative' }}>
        <div ref={hostRef} className="osmd-host" />
        <svg ref={overlayRef} style={{ position: 'absolute', left: 0, top: 0, pointerEvents: 'none', overflow: 'visible' }} aria-hidden="true">
          <g ref={marksRef} />
          <g ref={namesRef} />
        </svg>
      </div>
    </div>
  );
}
