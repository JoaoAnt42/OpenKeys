import type { HandSelection, InputSource, NoteEvent, PracticeMode, Score, ScoreEvent, ScoreNote } from './types';
import type { Player } from './playback/player';
import type { Follower, FollowerFeedback } from './follow/types';
import { WaitFollower, type WaitOptions } from './follow/wait';
import { PlayAlongFollower } from './follow/playalong';
import { FollowMeFollower, FOLLOW_ME_WINDOW_TEMPO } from './follow/followme';
import { summarizeTake } from './judge/scoring';
import { createHoldRules, HoldTracker, type HoldMark, type HoldRule, type HoldRules } from './judge/hold';
import { HIT_VERDICTS, windowsFor } from './judge/windows';
import type { NoteResult, ExtraNote, PracticeReason, TakeResult } from './judge/types';
import type { TimingPreset } from './settings';
import { TempoMap, scoreEndBeat } from './score/tempo';
import { buildMoments, buildScoreEvents, notesForHands, otherHandNotes } from './score/events';
import { Emitter } from './emitter';

export interface SessionConfig {
  mode: PracticeMode;
  hands: HandSelection;
  tempoFactor: number;
  /** Measure range (inclusive) to practise / loop; null = whole piece. */
  range: { startMeasure: number; endMeasure: number } | null;
  /** Repeat the range (loop drill / looping in other modes). */
  loop: boolean;
  /** Loop drill tempo ramp. */
  ramp: { enabled: boolean; start: number; step: number; target: number };
  preset: TimingPreset;
  source: InputSource;
  /** App plays the hand the learner is not practising. */
  accompaniment: boolean;
  /** Mic mode: app audio is muted unless the learner allows speaker playback. */
  appAudioAllowed: boolean;
  metronome: boolean;
  subdivision: number;
  countInBars: number;
  chordWindow: number;
  confidenceThreshold: number;
  /** Rhythm drills: any key counts; only timing is judged. */
  anyPitch?: boolean;
}

export interface SessionStats {
  hits: number;
  misses: number;
  wrongs: number;
  streak: number;
  bestStreak: number;
  pass: number;
  cleanPasses: number;
  currentTempo: number;
}

export type SessionState = 'idle' | 'countIn' | 'running' | 'finished';

type Holds = NonNullable<WaitOptions['hold']>;

export interface PassSummary {
  pass: number;
  tempo: number;
  accuracy: number;
  clean: boolean;
}

/**
 * One practice take: wires the transport (Player), the follower for the selected mode, the
 * accompaniment and the loop/tempo-ramp logic, and turns follower verdicts into a TakeResult.
 * Framework-free: the UI subscribes to `feedback`, `stateChange` and `finished`.
 */
export class PracticeSession {
  readonly feedback = new Emitter<FollowerFeedback & { pass: number }>();
  readonly stateChange = new Emitter<SessionState>();
  readonly finished = new Emitter<TakeResult>();
  readonly passEnd = new Emitter<PassSummary>();
  state: SessionState = 'idle';
  stats: SessionStats = { hits: 0, misses: 0, wrongs: 0, streak: 0, bestStreak: 0, pass: 0, cleanPasses: 0, currentTempo: 1 };
  passes: PassSummary[] = [];

  private follower: Follower | null = null;
  private prevFollower: { f: Follower; until: number; wrapTime: number } | null = null;
  private judged: ScoreNote[] = [];
  private accompanimentNotes: ScoreNote[] = [];
  private unsubs: (() => void)[] = [];
  private startedAt = 0;
  private startPerf = 0;
  private firstPlayedAt = Infinity;
  private lastPlayedAt = -Infinity;
  private allResults: NoteResult[] = [];
  private allExtras: ExtraNote[] = [];
  private failedInRow = 0;
  private tempoFactor: number;
  private startBeat = 0;
  private endBeat = 0;
  private holds: HoldTracker | null = null;
  private readonly followerHolds = new WeakMap<Follower, Holds>();
  private readonly resultHolds = new WeakMap<NoteResult, Holds>();
  private readonly lastPress = new Map<string, { rule: HoldRule | null; pass: number }>();
  private noteBeats = new Map<string, number>();
  private struckPlayed = false;

  constructor(
    readonly score: Score,
    readonly config: SessionConfig,
    private readonly deps: {
      player: Player;
      now: () => number;
      onTick: (cb: () => void) => () => void;
      isHeld: (midi: number, now: number) => boolean;
      pedalDown: () => boolean;
      /** Plays notes right away (wait/follow-me accompaniment). */
      playNow: (notes: { midi: number; velocity?: number; durationSec: number }[]) => void;
    },
  ) {
    this.tempoFactor = config.mode === 'loop' && config.ramp.enabled ? config.ramp.start : config.tempoFactor;
    this.stats.currentTempo = this.tempoFactor;
  }

  get mode(): PracticeMode {
    return this.config.mode;
  }

  get currentFollower(): Follower | null {
    return this.follower;
  }

  /** Beats of the selected range. */
  private rangeBeats(): { start: number; end: number } {
    const r = this.config.range;
    const ms = this.score.measures;
    if (!r || !ms.length) return { start: ms[0]?.startBeat ?? 0, end: scoreEndBeat(this.score) };
    const a = ms[Math.max(0, Math.min(ms.length - 1, r.startMeasure))];
    const b = ms[Math.max(0, Math.min(ms.length - 1, r.endMeasure))];
    return { start: a.startBeat, end: b.startBeat + b.lengthBeats };
  }

  start(): void {
    const { start, end } = this.rangeBeats();
    this.startBeat = start;
    this.endBeat = end;
    const inRange = (n: ScoreNote) => n.startBeat >= start - 1e-6 && n.startBeat < end - 1e-6;
    this.judged = notesForHands(this.score, this.config.hands).filter(inRange);
    this.accompanimentNotes = this.config.accompaniment && this.config.appAudioAllowed ? otherHandNotes(this.score, this.config.hands).filter(inRange) : [];
    this.noteBeats = new Map(this.judged.map((n) => [n.id, n.startBeat]));
    this.startedAt = this.deps.now();
    this.startPerf = Date.now();
    const p = this.deps.player;
    const mode = this.config.mode;
    const mic = this.config.source === 'mic';
    if (mode !== 'listen' && !this.config.anyPitch && (!mic || mode === 'playalong' || mode === 'loop')) {
      this.holds = new HoldTracker({ pedalDown: this.deps.pedalDown(), judgeLong: !mic });
    }

    if (mode === 'listen' || mode === 'playalong' || mode === 'loop') {
      const loop = mode === 'loop' || this.config.loop;
      const audible: HandSelection | 'none' =
        mode === 'listen'
          ? this.config.appAudioAllowed
            ? this.config.hands
            : 'none'
          : this.config.accompaniment && this.config.appAudioAllowed && this.config.hands !== 'both'
            ? this.config.hands === 'L'
              ? 'R'
              : 'L'
            : 'none';
      p.configure({
        tempoFactor: this.tempoFactor,
        audibleHands: audible,
        metronome: this.config.metronome,
        subdivision: this.config.subdivision,
        countInBars: this.config.countInBars,
        loop: loop ? { startBeat: start, endBeat: end } : null,
      });
      p.onLoopFactor = mode === 'loop' && this.config.ramp.enabled ? () => this.rampDecision() : null;
      if (mode === 'listen') p.onLoopFactor = null;
      const startTime = p.start(start);
      this.setState(this.config.countInBars > 0 ? 'countIn' : 'running');
      if (mode !== 'listen') this.follower = this.makePlayAlong(startTime);
      this.unsubs.push(
        p.loopWrap.on(({ iteration, time }) => this.onWrap(iteration, time)),
        p.ended.on(() => this.finish(true)),
        p.stateChange.on((s) => {
          if (s === 'playing' && this.state === 'countIn') this.setState('running');
        }),
      );
    } else if (mode === 'wait') {
      const hold = this.holdsAt(this.tempoFactor);
      this.follower = new WaitFollower(this.judged, {
        chordWindow: this.config.chordWindow,
        isHeld: this.deps.isHeld,
        minConfidence: this.config.confidenceThreshold,
        loop: this.config.loop,
        hold: this.holds ? hold : undefined,
      });
      this.followerHolds.set(this.follower, hold);
      this.setState('running');
    } else if (mode === 'followme') {
      const tm = new TempoMap(this.score.tempoMap, this.config.tempoFactor);
      const follower = new FollowMeFollower(this.judged, {
        preset: this.config.preset,
        source: this.config.source,
        initialSecPerBeat: tm.secPerBeatAt(start),
        chordWindow: this.config.chordWindow,
        minConfidence: this.config.confidenceThreshold,
        relocateLookbackBeats: 16,
      });
      this.follower = follower;
      this.followerHolds.set(follower, { rules: this.holdRulesFor(FOLLOW_ME_WINDOW_TEMPO), durationSec: (_startBeat, beats) => beats * follower.localSecPerBeat });
      this.setState('running');
    }
    this.unsubs.push(this.deps.onTick(() => this.tick()));
  }

  private makePlayAlong(segStart: number): PlayAlongFollower {
    const tl = this.deps.player.timeline;
    const follower = new PlayAlongFollower(this.judged, {
      preset: this.config.preset,
      tempoFactor: this.tempoFactor,
      source: this.config.source,
      timeAt: (b) => tl.timeInSegment(segStart, b),
      beatAt: (t) => tl.beatAt(t),
      confidenceThreshold: this.config.source === 'mic' ? this.config.confidenceThreshold : 0,
      measures: this.score.measures,
    });
    this.followerHolds.set(follower, this.holdsAt(this.tempoFactor));
    return follower;
  }

  private holdsAt(tempoFactor: number): Holds {
    const tm = new TempoMap(this.score.tempoMap, tempoFactor);
    return { rules: this.holdRulesFor(tempoFactor), durationSec: (startBeat, beats) => tm.durationSec(startBeat, beats) };
  }

  private holdRulesFor(tempoFactor: number): HoldRules {
    const windows = windowsFor({ preset: this.config.preset, tempoFactor, source: this.config.source });
    const loops = this.config.mode === 'loop' || this.config.loop;
    return createHoldRules(this.judged, windows, loops ? this.endBeat : undefined);
  }

  private setState(s: SessionState) {
    if (s === this.state) return;
    this.state = s;
    this.stateChange.emit(s);
  }

  handleNote(e: NoteEvent): void {
    if (this.state === 'idle' || this.state === 'finished') return;
    if (this.config.anyPitch && e.kind !== 'pedal' && this.score.notes.length) e = { ...e, midi: this.score.notes[0].midi };
    if (e.kind === 'noteOn' && e.confidence >= this.config.confidenceThreshold) {
      this.firstPlayedAt = Math.min(this.firstPlayedAt, e.time);
      this.lastPlayedAt = Math.max(this.lastPlayedAt, e.time);
    }
    const f = this.routeByTime(e.time);
    if (this.holds && !(e.kind === 'noteOff' && e.source === 'mic' && !e.abrupt)) this.dispatchHolds(this.holds.event(e));
    if (!f) return;
    this.dispatch(f.onNote(e), f);
  }

  /** Expected notes near now, so the mic detector knows what to listen for. */
  expectedNear(now: number) {
    const a = this.follower?.expectedNear(now) ?? [];
    const b = this.prevFollower ? this.prevFollower.f.expectedNear(now) : [];
    return [...a, ...b];
  }

  private routeByTime(t: number): Follower | null {
    if (this.prevFollower && t < this.prevFollower.wrapTime - 0.05) return this.prevFollower.f;
    return this.follower;
  }

  private dispatchHolds(marks: HoldMark[]) {
    for (const m of marks) this.feedback.emit({ type: 'hold', ...m, pass: this.lastPress.get(m.noteId)!.pass });
  }

  private attachHold(press: Extract<FollowerFeedback, { type: 'pressed' }>, f: Follower) {
    const holds = this.followerHolds.get(f);
    if (!this.holds || !holds) return;
    this.holds.reached(this.noteBeats.get(press.noteId)!, press.from);
    const rule = holds.rules(press.noteId, holds.durationSec);
    if (f.kind !== 'followme' || !this.lastPress.has(press.noteId)) {
      this.lastPress.set(press.noteId, { rule, pass: this.stats.pass - (f === this.prevFollower?.f ? 1 : 0) });
    }
    if (rule) this.holds.attach({ noteId: press.noteId, midi: press.midi, time: press.time, from: press.from, rule, timed: f.kind === 'playalong' });
  }

  private dispatch(fbs: FollowerFeedback[], f: Follower) {
    for (const fb of fbs) {
      switch (fb.type) {
        case 'pressed':
          this.attachHold(fb, f);
          continue;
        case 'struck':
          this.struckPlayed = true;
          this.playOtherHand(fb.eventIndex);
          break;
        case 'hit':
          if (fb.replay) break;
          if (fb.verdict === 'early' || fb.verdict === 'late') this.stats.streak = 0;
          else this.stats.bestStreak = Math.max(this.stats.bestStreak, ++this.stats.streak);
          this.stats.hits++;
          break;
        case 'miss':
          this.stats.misses++;
          this.stats.streak = 0;
          break;
        case 'wrong':
          this.stats.wrongs++;
          this.stats.streak = 0;
          break;
        case 'advance':
          if (!this.struckPlayed) this.playOtherHand(fb.eventIndex - 1);
          this.struckPlayed = false;
          break;
        case 'done':
          if (this.config.mode === 'wait' || this.config.mode === 'followme') queueMicrotask(() => this.finish(true));
          break;
        default:
          break;
      }
      this.feedback.emit({ ...fb, pass: this.stats.pass });
    }
  }

  /** Wait / follow-me: the app plays the other hand along with an event. */
  private playOtherHand(index: number) {
    if (!this.accompanimentNotes.length) return;
    const f = this.follower as WaitFollower | FollowMeFollower | null;
    if (!f || !('moments' in f)) return;
    const moment = f.moments[index];
    if (!moment) return;
    const tm = new TempoMap(this.score.tempoMap, this.config.tempoFactor);
    const next = f.moments[index + 1];
    const toPlay = this.accompanimentNotes.filter((n) => n.startBeat >= moment.startBeat - 1e-6 && n.startBeat < (next?.startBeat ?? Infinity) - 1e-6);
    this.deps.playNow(toPlay.map((n) => ({ midi: n.midi, velocity: n.velocity, durationSec: Math.min(3, tm.durationSec(n.startBeat, n.durationBeats)) })));
  }

  private tick() {
    const now = this.deps.now();
    if (this.prevFollower) {
      this.dispatch(this.prevFollower.f.tick(now).filter((x) => x.type !== 'done'), this.prevFollower.f);
      if (now > this.prevFollower.until) {
        this.collect(this.prevFollower.f, now);
        this.prevFollower = null;
      }
    }
    if (this.follower) this.dispatch(this.follower.tick(now).filter((x) => x.type !== 'done' || this.config.mode !== 'playalong'), this.follower);
    if (this.holds) this.dispatchHolds(this.holds.tick(now));
  }

  /** Loop drill: decide the tempo for the next pass (called just before the wrap). */
  private rampDecision(): number {
    const f = this.follower;
    if (!f) return this.tempoFactor;
    const { results } = f.finish(this.deps.now() + 1);
    const judged = results.filter((r) => r.verdict !== 'uncertain');
    const hits = judged.filter((r) => ['perfect', 'good', 'ok', 'early', 'late'].includes(r.verdict)).length;
    const acc = judged.length ? hits / judged.length : 0;
    const clean = acc >= 0.95 && !results.some((r) => r.verdict === 'missed');
    const r = this.config.ramp;
    let next = this.tempoFactor;
    if (clean) {
      this.failedInRow = 0;
      next = Math.min(r.target, this.tempoFactor + r.step);
    } else if (++this.failedInRow >= 2) {
      this.failedInRow = 0;
      next = Math.max(0.25, this.tempoFactor - r.step);
    }
    next = Math.round(next * 100) / 100;
    this.pendingPass = { pass: this.stats.pass + 1, tempo: this.tempoFactor, accuracy: acc, clean };
    this.tempoFactor = next;
    return next;
  }

  private pendingPass: PassSummary | null = null;

  private onWrap(iteration: number, wrapTime: number) {
    const old = this.follower;
    if (this.config.mode === 'listen' || !old) return;
    if (this.prevFollower) this.collect(this.prevFollower.f, wrapTime);
    // Keep the old pass alive for late notes, then collect its verdicts.
    this.prevFollower = { f: old, until: wrapTime + 0.35, wrapTime };
    this.follower = this.makePlayAlong(wrapTime);
    this.stats.pass = iteration;
    this.stats.currentTempo = this.tempoFactor;
    const summary = this.pendingPass ?? this.quickPassSummary(old, wrapTime);
    this.pendingPass = null;
    if (summary.clean) this.stats.cleanPasses++;
    this.passes.push(summary);
    this.passEnd.emit(summary);
  }

  private quickPassSummary(f: Follower, now: number): PassSummary {
    const { results } = f.finish(now);
    const judged = results.filter((r) => r.verdict !== 'uncertain');
    const hits = judged.filter((r) => ['perfect', 'good', 'ok', 'early', 'late'].includes(r.verdict)).length;
    const acc = judged.length ? hits / judged.length : 0;
    return { pass: this.stats.pass + 1, tempo: this.tempoFactor, accuracy: acc, clean: acc >= 0.95 && !results.some((r) => r.verdict === 'missed') };
  }

  private lastCollected: NoteResult[] = [];

  private collect(f: Follower, now: number) {
    const { results, extras } = f.finish(now);
    const holds = this.followerHolds.get(f);
    if (holds) for (const r of results) this.resultHolds.set(r, holds);
    this.lastCollected = results;
    this.allResults.push(...results);
    this.allExtras.push(...extras);
  }

  /** Learner skips the current wait-mode event. */
  skip(): void {
    const f = this.follower;
    if (!(f instanceof WaitFollower)) return;
    this.holds?.dropSounding();
    this.dispatch(f.skip(this.deps.now()), f);
  }

  viewBeat(now: number): number {
    if (this.config.mode === 'listen' || !this.follower) {
      const p = this.deps.player;
      return p.timeline.isEmpty ? this.startBeat : p.timeline.beatAt(now);
    }
    if (this.prevFollower && now < this.prevFollower.wrapTime) return this.prevFollower.f.viewBeat(now);
    return this.follower.viewBeat(now);
  }

  upcoming(now: number): ScoreEvent[] {
    return this.follower?.upcoming(now) ?? [];
  }

  get rangeStartBeat(): number {
    return this.startBeat;
  }

  get rangeEndBeat(): number {
    return this.endBeat;
  }

  /** Stops the take and produces the result (null for listen mode or if nothing was judged). */
  stop(): TakeResult | null {
    return this.finish();
  }

  private stampHolds(results: NoteResult[]) {
    if (!this.holds) return;
    for (const r of results) {
      if (r.playedTime === undefined || !(HIT_VERDICTS.has(r.verdict) || r.verdict === 'wrong')) continue;
      const holds = this.resultHolds.get(r);
      const rule = this.config.mode === 'followme' ? this.lastPress.get(r.noteId)?.rule : holds?.rules(r.noteId, holds.durationSec);
      if (rule) r.hold = this.holds.verdictAt(r.midi, r.playedTime, rule);
    }
  }

  private reachedShare(results: NoteResult[]): number {
    const total = buildMoments(buildScoreEvents(this.judged)).reduce((sum, m) => sum + m.notes.length, 0);
    return total ? new Set(results.map((r) => r.noteId)).size / total : 0;
  }

  private surplusWrongs(results: NoteResult[], looping: boolean): number {
    const { mode } = this.config;
    if (mode !== 'followme' && (mode !== 'wait' || looping)) return 0;
    const wrongBeats = new Set(results.filter((r) => r.verdict === 'wrong').map((r) => r.startBeat));
    return Math.max(0, this.stats.wrongs - wrongBeats.size);
  }

  private practiceReasons(reached: number, completed: boolean, looping: boolean): PracticeReason[] {
    const { mode, range, hands, anyPitch } = this.config;
    const passage = !!range && (range.startMeasure > 0 || range.endMeasure < this.score.measures.length - 1);
    const reasons: PracticeReason[] = [];
    if (reached < 1 || (!completed && !looping)) reasons.push('stopped');
    if (mode === 'wait' || looping || anyPitch) reasons.push('mode');
    if (passage || otherHandNotes(this.score, hands).length) reasons.push('part');
    if (mode === 'playalong' && this.tempoFactor < 1) reasons.push('slow');
    return reasons;
  }

  private finished_ = false;
  private result: TakeResult | null = null;

  private finish(completed = false): TakeResult | null {
    if (this.finished_) return this.result;
    this.finished_ = true;
    const now = this.deps.now();
    this.deps.player.stop();
    for (const u of this.unsubs) u();
    this.unsubs = [];
    if (this.prevFollower) this.collect(this.prevFollower.f, now);
    this.prevFollower = null;
    // For loops, the take is judged on the last complete pass if there was one (plus the partial current pass otherwise).
    if (this.follower) {
      const isLoop = this.config.mode === 'loop' || this.config.loop;
      if (isLoop && this.passes.length > 0 && this.lastCollected.length) {
        // discard the partial pass
      } else this.collect(this.follower, now);
    }
    this.setState('finished');
    if (this.config.mode === 'listen') return null;
    const isLoop = this.config.mode === 'loop' || this.config.loop;
    const results = isLoop && this.lastCollected.length ? this.lastCollected : this.allResults;
    const extras = isLoop ? this.allExtras.filter((x) => results.length && x.time >= Math.min(...results.map((r) => r.playedTime ?? Infinity)) - 1) : this.allExtras;
    if (results.length === 0 && this.stats.wrongs === 0) return null;
    this.stampHolds(results);
    const reached = this.reachedShare(results);
    this.result = summarizeTake(this.score, results, extras, {
      scoreId: this.score.id,
      mode: this.config.mode,
      hands: this.config.hands,
      tempoFactor: this.tempoFactor,
      source: this.config.source,
      startedAt: this.startPerf,
      durationSec: now - this.startedAt,
      completed,
      playedSec: Math.max(0, this.lastPlayedAt - this.firstPlayedAt),
      timingJudged: this.follower?.timingJudged ?? true,
      preset: this.config.preset,
      reached,
      surplus: this.surplusWrongs(results, isLoop),
      practice: this.practiceReasons(reached, completed, isLoop),
    });
    this.finished.emit(this.result);
    return this.result;
  }
}
