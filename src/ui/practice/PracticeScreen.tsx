import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { HandSelection, PracticeMode, Score } from '../../core/types';
import type { TakeResult } from '../../core/judge/types';
import { measureAtBeat, scoreEndBeat } from '../../core/score/tempo';
import { noteRange } from '../../core/score/validate';
import { fitKeyRange } from '../../core/score/keyRange';
import { useApp } from '../store';
import { openSoundCheck, runtime } from '../runtime';
import { PHONE_LANDSCAPE, PHONE_PORTRAIT, useDark, useMedia, useWindowWidth } from '../hooks';
import { PianoKeyboard } from '../components/PianoKeyboard';
import { InputMeter } from '../components/InputMeter';
import { InputStatus } from '../components/InputStatus';
import { SheetView } from './SheetView';
import { FallingNotes } from './FallingNotes';
import { CountIn, PlayProgress } from './Overlays';
import { ResultsPanel } from './ResultsPanel';
import { practice } from './controller';
import { practiceLive } from './live';
import { feedbackText } from './feedbackCopy';
import { measureMastery, pieceMastery } from '../../core/progress/progress';
import { TakeReplay } from './TakeReplay';
import { ShortcutsHelp } from '../components/ShortcutsHelp';
import { kvSet } from '../../core/progress/db';
import { Icon } from '../components/Icon';
import { ListenOptions } from './ListenOptions';
import { PracticeOptions } from './PracticeOptions';
import { SourceSwitch } from '../components/SourceSwitch';
import { recordTurn, type Game } from '../../core/versus';
import { VersusDialog } from './VersusDialog';

const MODES: { id: PracticeMode; label: string; hint: string }[] = [
  { id: 'listen', label: 'Listen', hint: 'Hear the piece; the cursor follows.' },
  { id: 'wait', label: 'Wait', hint: 'The music waits for the right notes. Best for learning.' },
  { id: 'playalong', label: 'Play along', hint: 'Keep up with the music at your chosen tempo.' },
  { id: 'followme', label: 'Follow me', hint: 'Play at your own pace; the app follows you.' },
  { id: 'loop', label: 'Loop drill', hint: 'Repeat a passage; tempo rises with each clean pass.' },
];

const HANDS: { id: HandSelection; label: string }[] = [
  { id: 'L', label: 'Left' },
  { id: 'R', label: 'Right' },
  { id: 'both', label: 'Both' },
];

export function PracticeScreen() {
  const score = useApp((s) => s.score);
  if (!score) return <NoScore />;
  return <Practice key={score.id} score={score} />;
}

function NoScore() {
  const go = useApp((s) => s.go);
  return (
    <div className="page">
      <h1>Practice</h1>
      <p className="muted">Choose a piece from the library or a lesson from the course to start practising.</p>
      <div className="row">
        <button className="btn primary big" onClick={() => go('library')}>
          Open the library
        </button>
        <button className="btn big" onClick={() => go('course')}>
          Go to the course
        </button>
      </div>
    </div>
  );
}

function Practice({ score }: { score: Score }) {
  const settings = useApp((s) => s.settings);
  const update = useApp((s) => s.updateSettings);
  const go = useApp((s) => s.go);
  const navOpen = useApp((s) => s.navOpen);
  const dark = useDark();
  const compact = useMedia('(max-height: 560px)');
  const portrait = useMedia(PHONE_PORTRAIT);
  const landscape = useMedia(PHONE_LANDSCAPE);
  const phone = portrait || landscape;
  const [options, setOptions] = useState(false);
  const optionsOpen = phone && options;
  const hasL = score.notes.some((n) => n.hand === 'L');
  const hasR = score.notes.some((n) => n.hand !== 'L');
  const [mode, setMode] = useState<PracticeMode>('wait');
  const [hands, setHands] = useState<HandSelection>(hasL && hasR ? 'both' : hasL ? 'L' : 'R');
  const [tempo, setTempo] = useState(1);
  const [range, setRange] = useState<{ startMeasure: number; endMeasure: number } | null>(null);
  const [loopOn, setLoopOn] = useState(false);
  const [state, setState] = useState<string>('idle');
  const [result, setResult] = useState<TakeResult | null>(null);
  const [line, setLine] = useState<string>('');
  const [streak, setStreak] = useState(0);
  const [rampTempo, setRampTempo] = useState<number | null>(null);
  const [masteryOpacity, setNameOpacity] = useState<number | null>(settings.noteNames === 'auto' ? null : settings.noteNames === 'on' ? 1 : 0);
  const nameOpacity = masteryOpacity ?? 0;
  const [baseC, setBaseC] = useState(runtime.virtual.baseC);
  const pulseRef = useRef<HTMLDivElement>(null);
  const [reviewId, setReviewId] = useState<string | null>(null);
  const [anyPitch, setAnyPitch] = useState(false);
  const [replay, setReplay] = useState(false);
  const [help, setHelp] = useState(false);
  const [game, setGameState] = useState<Game | 'setup' | null>(null);
  const gameRef = useRef(game);
  const versusTake = useRef(false);
  const [startingTurn, setStartingTurn] = useState(false);

  const running = state !== 'idle' && state !== 'finished';
  const locked = running || game !== null;
  const playingTurn = running && game !== null && game !== 'setup' ? game : null;
  const setGame = useCallback((next: Game | 'setup' | null) => {
    gameRef.current = next;
    setGameState(next);
    useApp.getState().set({ versusOpen: next !== null });
  }, []);
  useEffect(() => () => useApp.getState().set({ versusOpen: false }), []);
  useEffect(() => {
    if (locked && !phone) useApp.getState().set({ navOpen: false });
  }, [locked, phone]);
  const micMode = settings.inputSource === 'mic';
  const r = noteRange(score.notes);
  const width = useWindowWidth();
  const keysWidth = landscape && settings.view === 'both' ? width / 2 : width;
  // Phones can't fit 61 keys, so they show the octaves this piece (or the practised hand) uses.
  const { low, high } = useMemo(() => {
    const full = { low: Math.min(settings.range.low, r.low), high: Math.max(settings.range.high, r.high) };
    const mine = score.notes.filter((n) => hands === 'both' || (n.hand === 'L') === (hands === 'L'));
    return fitKeyRange(full, keysWidth, score.notes.map((n) => n.midi), mine.map((n) => n.midi));
  }, [settings.range.low, settings.range.high, r.low, r.high, keysWidth, score, hands]);

  useEffect(() => {
    practice.setScore(score);
    return () => practice.setScore(null);
  }, [score]);

  // Presets from lessons and drills.
  useEffect(() => {
    const p = useApp.getState().practicePreset;
    if (!p) return;
    useApp.getState().set({ practicePreset: null });
    if (p.mode) setMode(p.mode);
    if (p.hands) setHands(p.hands);
    if (p.tempo) setTempo(p.tempo);
    setAnyPitch(!!p.anyPitch);
  }, [score]);

  // Pending "practise this" requests from Today / Library (review items).
  useEffect(() => {
    const pending = useApp.getState().pendingDrill;
    if (pending) {
      useApp.getState().set({ pendingDrill: null });
      setRange({ startMeasure: pending.start, endMeasure: pending.end });
      setLoopOn(true);
      setMode('loop');
      setTempo(pending.tempo);
      setReviewId(pending.reviewId ?? null);
      practice.setIdleBeat(score.measures[pending.start]?.startBeat ?? 0);
    }
  }, [score]);

  // Note names fade out as mastery grows (auto mode).
  useEffect(() => {
    if (settings.noteNames !== 'auto') {
      setNameOpacity(settings.noteNames === 'on' ? 1 : 0);
      return;
    }
    void measureMastery(score.id).then(
      (m) => setNameOpacity(Math.max(0, 1 - pieceMastery(m, score.measures.length) / 0.7)),
      () => setNameOpacity(0),
    );
  }, [score, settings.noteNames, result]);

  useEffect(() => runtime.virtual.octaveChange.on(setBaseC), []);

  useEffect(() => {
    const offs = [
      practice.stateChange.on(setState),
      practice.takeEnded.on((res) => {
        setRampTempo(null);
        if (res) setLine('');
        const open = gameRef.current;
        if (versusTake.current) {
          if (open && open !== 'setup') setGame(recordTurn(open, res));
          return;
        }
        if (open) return;
        setResult(res);
        // Many unclear notes in mic mode: offer the sound check.
        if (res && res.source === 'mic' && res.notes.length >= 8 && res.uncertainCount / res.notes.length > 0.2) {
          useApp.getState().toast('Many notes were unclear to the microphone.', 'warn', { label: 'Sound check', run: openSoundCheck });
        }
      }),
      practice.feedback.on((fb) => {
        const st = practice.session?.stats.streak ?? 0;
        setStreak(st);
        const t = feedbackText(fb, score, st);
        if (t) setLine(t);
        if (practice.session?.mode === 'loop') setRampTempo(practice.session.stats.currentTempo);
      }),
    ];
    return () => offs.forEach((o) => o());
  }, [score]);

  // Visual metronome pulse.
  useEffect(() => {
    return practice.pulse.on((p) => {
      const delay = Math.max(0, (p.time - (runtime.engine?.now() ?? p.time)) * 1000);
      window.setTimeout(() => {
        const el = pulseRef.current;
        if (!el) return;
        el.classList.add(p.accent ? 'accent' : 'on');
        window.setTimeout(() => el.classList.remove('accent', 'on'), 110);
      }, delay);
    });
  }, []);

  const start = useCallback(
    (over?: Partial<{ mode: PracticeMode; range: typeof range; tempo: number; loop: boolean }>) => {
      setOptions(false);
      setResult(null);
      setLine('');
      setStreak(0);
      versusTake.current = gameRef.current !== null;
      if (versusTake.current) {
        const wholePiece = { startMeasure: 0, endMeasure: score.measures.length - 1 };
        return practice.start({ mode, hands, tempoFactor: tempo, range: wholePiece, loop: false, reviewId: null, record: false });
      }
      const m = over?.mode ?? mode;
      const rg = over?.range !== undefined ? over.range : range;
      const startM = rg?.startMeasure ?? measureAtBeat(score, practice.idle);
      const effRange = rg ?? (startM > 0 ? { startMeasure: startM, endMeasure: score.measures.length - 1 } : null);
      return practice.start({ mode: m, hands, tempoFactor: over?.tempo ?? tempo, range: effRange, loop: over?.loop ?? (loopOn && !!rg), reviewId, anyPitch, onResult: (r) => onResultRef.current?.(r) });
    },
    [mode, range, score, hands, tempo, loopOn, reviewId, anyPitch],
  );

  const stop = useCallback(() => practice.stop(), []);
  // Adaptive drills: sight-reading level follows the result.
  const onResultRef = useRef<((r: TakeResult) => void) | null>(null);
  onResultRef.current = (r) => {
    if (score.tags?.includes('sight-reading')) {
      const lvl = Number(/level (\d+)/.exec(score.title)?.[1] ?? 1);
      const next = r.accuracy >= 0.9 && r.timing >= 0.6 ? lvl + 1 : r.accuracy < 0.6 ? lvl - 1 : lvl;
      void kvSet('sightLevel', Math.max(1, Math.min(10, next)));
    }
  };

  const toggle = useCallback(() => (practice.running ? stop() : start()), [start, stop]);

  const setLoopRange = (a: number, b: number) => {
    setRange({ startMeasure: a, endMeasure: b });
    setLoopOn(true);
    practice.setIdleBeat(score.measures[a].startBeat);
    practiceLive.loop = { startBeat: score.measures[a].startBeat, endBeat: score.measures[b].startBeat + score.measures[b].lengthBeats };
    practiceLive.changed();
  };

  const clearLoop = () => {
    setRange(null);
    setLoopOn(false);
    practiceLive.loop = null;
    practiceLive.changed();
  };

  const openGame = () => {
    setOptions(false);
    setResult(null);
    setReplay(false);
    setGame('setup');
  };

  const endGame = () => {
    setGame(null);
    practice.stop(false);
    if (range) setLoopRange(range.startMeasure, range.endMeasure);
  };

  const startTurn = async () => {
    const opened = gameRef.current;
    setStartingTurn(true);
    try {
      await start();
      if (gameRef.current !== opened) practice.stop(false);
    } finally {
      setStartingTurn(false);
    }
  };

  const jumpMeasure = (m: number) => {
    if (gameRef.current) return;
    const mm = Math.max(0, Math.min(score.measures.length - 1, m));
    if (practice.running) practice.stop(false);
    practice.setIdleBeat(score.measures[mm].startBeat);
    if (range && (mm < range.startMeasure || mm > range.endMeasure)) clearLoop();
  };

  // Keyboard shortcuts (letters need Shift while the computer keyboard plays notes).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (optionsOpen) return;
      const t = e.target as HTMLElement;
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName) || t.closest?.('.sidebar') || e.metaKey || e.ctrlKey || e.altKey) return;
      const letterOk = e.shiftKey || settings.inputSource !== 'virtual';
      if (gameRef.current) {
        if (e.key === '?') setHelp(true);
        else if (e.code === 'Space' && practice.running) {
          e.preventDefault();
          stop();
        }
        return;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        toggle();
      } else if (e.code === 'ArrowRight' || e.code === 'ArrowLeft') {
        e.preventDefault();
        const cur = measureAtBeat(score, practice.idle);
        jumpMeasure(cur + (e.code === 'ArrowRight' ? 1 : -1));
      } else if (e.code === 'Equal' || e.code === 'NumpadAdd') {
        setTempo((x) => Math.min(1.5, Math.round((x + 0.05) * 100) / 100));
      } else if (e.code === 'Minus' || e.code === 'NumpadSubtract') {
        setTempo((x) => Math.max(0.25, Math.round((x - 0.05) * 100) / 100));
      } else if (e.code === 'KeyL' && letterOk) {
        e.preventDefault();
        if (range) clearLoop();
        else {
          const cur = measureAtBeat(score, practice.idle);
          setLoopRange(cur, Math.min(score.measures.length - 1, cur + 1));
        }
      } else if (e.code === 'KeyH' && letterOk) {
        e.preventDefault();
        if (hasL && hasR) setHands((h) => (h === 'R' ? 'L' : h === 'L' ? 'both' : 'R'));
      } else if (e.key === '?') {
        setHelp(true);
      } else if (e.code === 'Enter' && practice.session?.mode === 'wait') {
        practice.skip();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [toggle, range, score, hasL, hasR, settings.inputSource, optionsOpen]);

  // MIDI "restart loop" key.
  useEffect(() => {
    if (settings.restartKey === null) return;
    return runtime.bus.events.on((e) => {
      if (gameRef.current) return;
      if (e.kind === 'noteOn' && e.source === 'midi' && e.midi === settings.restartKey) {
        practice.stop(false);
        window.setTimeout(() => start(), 50);
      }
    });
  }, [settings.restartKey, start]);

  const showSheet = settings.view !== 'falling';
  const showFalling = settings.view !== 'sheet';
  const modeHint = MODES.find((m) => m.id === mode)?.hint;
  const endBeat = useMemo(() => scoreEndBeat(score), [score]);
  const startBeatOf = (m: number) => score.measures[m]?.startBeat ?? 0;
  const twoHandsInMic = micMode && hands === 'both' && hasL && hasR;
  const measureNo = (i: number) => score.measures[i]?.number ?? i + 1;

  const progressRange = game ? null : range;
  const handMissing = (h: HandSelection) => (h === 'L' && !hasL) || (h === 'R' && !hasR) || (h === 'both' && !(hasL && hasR));

  const versusButton = !running && (
    <button className="btn small" onClick={openGame} disabled={locked || anyPitch || (mode !== 'wait' && mode !== 'playalong')}>
      Versus
    </button>
  );
  const beatDot = <div ref={pulseRef} className="pulse-dot" aria-hidden="true" title="Beat" />;
  const tempoGroup = (
    <div className="group tempo" role="group" aria-label="Tempo and metronome">
      <label title="Tempo (+/−)">
        <span className="sr-only">Tempo</span>
        <input type="range" min={25} max={150} step={5} value={Math.round(tempo * 100)} disabled={locked} onChange={(e) => setTempo(Number(e.target.value) / 100)} aria-label="Tempo percent" />
        <span className="tempo-value">{Math.round((rampTempo ?? tempo) * 100)}%</span>
      </label>
      <button
        className="metronome"
        onClick={() => update({ metronome: !settings.metronome })}
        disabled={locked}
        aria-pressed={settings.metronome}
        aria-label="Metronome"
        title="Metronome"
      >
        <Icon name="timer" size={16} />
      </button>
      {beatDot}
    </div>
  );
  const loopBars = range && !game && (
    <span className="pill">
      Loop bars {measureNo(range.startMeasure)}–{measureNo(range.endMeasure)}
      <button className="btn ghost small" onClick={clearLoop} disabled={running} aria-label="Clear loop">
        <Icon name="x" size={14} />
      </button>
    </span>
  );
  const viewGroup = (
    <div className="seg group view" role="group" aria-label="View">
      {(['sheet', 'both', 'falling'] as const).map((v) => (
        <button key={v} aria-pressed={settings.view === v} onClick={() => update({ view: v })}>
          {v === 'sheet' ? 'Sheet' : v === 'falling' ? 'Notes' : 'Both'}
        </button>
      ))}
    </div>
  );
  const sourceSwitch = <SourceSwitch disabled={locked} />;
  const listenOptions = mode === 'listen' && <ListenOptions />;
  const micNotes = (
    <>
      {twoHandsInMic && <div className="notice info small">Chord detection is approximate in mic mode; unclear notes are marked unsure and never count against you.</div>}
      {micMode && !settings.micAllowSpeakerPlayback && mode !== 'listen' && hands !== 'both' && settings.accompaniment && (
        <div className="notice small">
          App accompaniment is muted in mic mode so the microphone only hears you. Use headphones and enable “speaker playback” in Settings to hear it.
        </div>
      )}
    </>
  );

  return (
    <div className={`practice${running ? ' playing' : ''}`} data-view={settings.view} data-input={settings.inputSource}>
      <div className="toolbar" role="toolbar" aria-label="Practice controls">
        <button
          className="icon-btn soft nav-handle"
          onClick={() => useApp.getState().set({ navOpen: phone || !navOpen })}
          disabled={!phone && locked}
          aria-expanded={navOpen}
          aria-label="Menu"
          title="Menu"
        >
          <Icon name="menu" size={18} />
        </button>
        <button className={`btn small start${running ? '' : ' primary'}`} onClick={toggle} aria-keyshortcuts="Space" disabled={game !== null && !running}>
          <Icon name={running ? 'square' : 'play'} size={16} />
          <span className={portrait ? 'sr-only' : undefined}>{running ? 'Stop' : 'Start'}</span>
        </button>
        {playingTurn ? (
          <>
            <span className="pill">{playingTurn.names[playingTurn.turn]}'s turn</span>
            <button className="btn small" onClick={endGame}>
              Quit game
            </button>
          </>
        ) : (
          !phone && versusButton
        )}
        {!phone ? (
          <>
            <div className="seg group" role="radiogroup" aria-label="Mode">
              {MODES.map((m) => (
                <button key={m.id} aria-pressed={mode === m.id} disabled={locked} onClick={() => setMode(m.id)} title={m.hint}>
                  {m.label}
                </button>
              ))}
            </div>
            <div className="seg group" role="group" aria-label="Hands">
              {HANDS.map((h) => (
                <button key={h.id} aria-pressed={hands === h.id} disabled={locked || handMissing(h.id)} onClick={() => setHands(h.id)} aria-keyshortcuts="Shift+H">
                  {h.label}
                </button>
              ))}
            </div>
            {tempoGroup}
            {loopBars}
          </>
        ) : (
          !running && (
            <>
              <select
                aria-label="Mode"
                value={mode}
                disabled={locked}
                onChange={(e) => {
                  setMode(e.target.value as PracticeMode);
                  e.target.blur();
                }}
              >
                {MODES.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>
              <select
                aria-label="Hands"
                value={hands}
                disabled={locked}
                onChange={(e) => {
                  setHands(e.target.value as HandSelection);
                  e.target.blur();
                }}
              >
                {HANDS.map((h) => (
                  <option key={h.id} value={h.id} disabled={handMissing(h.id)}>
                    {h.label}
                  </option>
                ))}
              </select>
            </>
          )
        )}
        {phone && running && (
          <>
            {beatDot}
            {mode === 'loop' && <span className="tempo-value">{Math.round((practice.session?.stats.currentTempo ?? tempo) * 100)}%</span>}
          </>
        )}
        <div className="grow" />
        {!phone ? (
          <>
            <button className="icon-btn shortcuts" onClick={() => setHelp(true)} aria-label="Keyboard shortcuts" title="Keyboard shortcuts (?)">
              <Icon name="keyboard" size={18} />
            </button>
            {viewGroup}
          </>
        ) : (
          !running && (
            <PracticeOptions open={optionsOpen} onOpen={() => setOptions(true)} onClose={() => setOptions(false)}>
              {versusButton}
              {tempoGroup}
              {viewGroup}
              {sourceSwitch}
              {loopBars}
              {listenOptions}
              {micNotes}
            </PracticeOptions>
          )
        )}
      </div>

      <PlayProgress start={progressRange ? startBeatOf(progressRange.startMeasure) : 0} end={progressRange && progressRange.endMeasure + 1 < score.measures.length ? startBeatOf(progressRange.endMeasure + 1) : endBeat} />

      <div className="stage">
        {showSheet && (
          <SheetView
            score={score}
            showFingering={settings.showFingering}
            showLyrics={settings.showLyrics}
            noteNameOpacity={masteryOpacity}
            dark={dark}
            onMeasureClick={(m) => jumpMeasure(m)}
            onLoopSelect={(a, b) => !locked && setLoopRange(a, b)}
            fitHeight={landscape}
          />
        )}
        {showFalling && <FallingNotes score={score} low={low} high={high} hands={hands} lookAheadSec={settings.lookAheadSec} dark={dark} showNames={nameOpacity > 0.3} />}
        <CountIn score={score} />
        {result && (
          <ResultsPanel
            score={score}
            result={result}
            micMode={micMode}
            onClose={() => setResult(null)}
            onRetry={() => start()}
            onChooseSong={() => go('library')}
            onReplay={practice.lastTakePlayed.length ? () => setReplay(true) : undefined}
            onPractise={(a, b, t) => {
              setLoopRange(a, b);
              setMode('loop');
              setTempo(t);
              setResult(null);
            }}
          />
        )}
      </div>

      {game && !running && <VersusDialog game={game} mode={mode} starting={startingTurn} onGame={setGame} onStartTurn={() => void startTurn()} onClose={endGame} />}
      {help && <ShortcutsHelp virtual={settings.inputSource === 'virtual'} onClose={() => setHelp(false)} />}
      {replay && result && <TakeReplay score={score} result={result} onClose={() => setReplay(false)} />}
      <div className="bottom">
        {/* The keys come first, touching the notes above them; everything else sits below. */}
        <PianoKeyboard
          low={low}
          high={high}
          height={compact ? 64 : 124}
          labels={compact ? 'none' : nameOpacity > 0.5 ? 'all' : 'c'}
          keyHintsBase={settings.inputSource === 'virtual' ? baseC : null}
          onPress={(m, v, t) => {
            void runtime.ensureAudio();
            runtime.virtual.press(m, t, v);
          }}
          onRelease={(m, t) => runtime.virtual.release(m, t)}
        />
        <div className="status">
          <div className="row status-line">
            {!compact && <InputMeter />}
            {!phone && sourceSwitch}
            <div className="grow feedback-line" aria-live="polite">
              {line || (running ? '' : mode === 'loop' && !range ? `${modeHint} Drag across bars to choose it.` : modeHint)}
            </div>
            {streak >= 3 && <span className="streak" title="Hit streak">
                <Icon name="flame" size={18} /> {streak}
              </span>}
            {!phone && listenOptions}
            <span className="small muted piece-name">
              {score.title}
              {score.variant ? ` · ${score.variant}` : ''}
            </span>
            {!phone && (
              <button className="btn small" onClick={() => go('library')} disabled={locked}>
                Library
              </button>
            )}
          </div>
          <div className="status-notes">
            <InputStatus setupDisabled={game !== null} />
            {anyPitch && <div className="notice info small">Rhythm drill: any key counts; only your timing is judged.</div>}
            {!phone && micNotes}
          </div>
        </div>
      </div>
    </div>
  );
}
