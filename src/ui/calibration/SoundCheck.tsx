import { useEffect, useRef, useState } from 'react';
import { runtime } from '../runtime';
import { useApp } from '../store';
import { InputMeter } from '../components/InputMeter';
import { computeNoiseFloor, type NoiseResult } from '../../core/calibration/compute';
import { computeSound, STRIKES_NEEDED, StrikeListener, type SoundResult, type Strike } from '../../core/calibration/strikes';
import { saveCalibration } from '../../core/calibration/store';
import { midiToName } from '../../core/music';
import { Result } from './Result';

const QUIET_MS = 3000;
const PLAY_MS = 25000;
/** Middle C this close (dB) to the room noise is too quiet for soft playing to be heard. */
const QUIET_SNR_DB = 22;

type Phase = 'idle' | 'quiet' | 'play' | 'done';

/**
 * The microphone calibration: three quiet seconds, then middle C five times. Measures the room
 * noise and the keyboard's tuning, transpose and loudness in one go, and saves them.
 */
export function SoundCheck({ onDone }: { onDone?: () => void }) {
  const [phase, setPhase] = useState<Phase>('idle');
  const [count, setCount] = useState(0);
  const [noise, setNoise] = useState<NoiseResult | null>(null);
  const [sound, setSound] = useState<SoundResult | null>(null);
  const [shiftSaved, setShiftSaved] = useState(false);
  const [blocked, setBlocked] = useState<string | null>(null);
  const open = useRef(true);
  const stop = useRef<(() => void) | null>(null);
  useEffect(() => {
    open.current = true;
    return () => {
      open.current = false;
      stop.current?.();
    };
  }, []);

  const save = async (n: NoiseResult, s: SoundResult, shift: number) => {
    await saveCalibration(runtime.profile, { noiseFloorDb: n.floorDb, sound: { tuningCents: s.tuningCents, shiftSemitones: shift, levelDb: s.levelDb } });
    // The measured shift covers the keyboard's octave button too.
    if (useApp.getState().settings.octaveOffset !== 0) useApp.getState().updateSettings({ octaveOffset: 0 });
    await runtime.reloadCalibration();
  };

  const run = async () => {
    const mic = runtime.mic?.status === 'running' ? runtime.mic : await runtime.startMic();
    // Closed while the browser was asking for permission.
    if (!open.current) return;
    if (!mic || mic.status !== 'running') {
      setBlocked(mic?.status === 'denied' ? 'The microphone is blocked. Allow it in the site settings, then try again.' : (mic?.statusMessage ?? 'The microphone could not start.'));
      return;
    }
    setBlocked(null);
    stop.current?.();
    setSound(null);
    setNoise(null);
    setCount(0);
    setShiftSaved(false);
    setPhase('quiet');
    const levels: number[] = [];
    const strikes: Strike[] = [];
    const listener = new StrikeListener();
    let quiet: NoiseResult | null = null;
    const finish = () => {
      stop.current?.();
      const result = computeSound(strikes);
      setSound(result);
      setPhase('done');
      if (result.ok && quiet && result.shiftSemitones === 0) void save(quiet, result, 0);
    };
    const offFrames = mic.frames.on((f) => {
      if (!quiet) {
        levels.push(f.levelDb);
        return;
      }
      const s = listener.push(f);
      if (!s) return;
      strikes.push(s);
      setCount(strikes.length);
      if (strikes.length >= STRIKES_NEEDED && computeSound(strikes).ok) finish();
    });
    const toPlay = window.setTimeout(() => {
      quiet = computeNoiseFloor(levels);
      setNoise(quiet);
      setPhase('play');
    }, QUIET_MS);
    const giveUp = window.setTimeout(finish, QUIET_MS + PLAY_MS);
    stop.current = () => {
      offFrames();
      window.clearTimeout(toPlay);
      window.clearTimeout(giveUp);
      stop.current = null;
    };
  };

  const shifted = phase === 'done' && !!sound?.ok && sound.shiftSemitones !== 0 && !shiftSaved;
  const good = phase === 'done' && !!sound?.ok && !shifted;
  const listening = phase === 'quiet' || phase === 'play';
  const n = sound?.shiftSemitones ?? 0;

  return (
    <div>
      <p>
        {phase === 'quiet'
          ? 'Stay quiet for three seconds.'
          : phase === 'play'
            ? 'Play middle C five times. Let each note ring for a second.'
            : 'Stay quiet for three seconds, then play middle C five times. OpenKeys learns your room noise and how your keyboard sounds.'}
      </p>
      {listening && (
        <p className="big-number" aria-live="polite">
          {phase === 'quiet' ? 'Quiet' : `${Math.min(count, STRIKES_NEEDED)} of ${STRIKES_NEEDED}`}
        </p>
      )}
      <InputMeter />
      {blocked && <Result kind="warn">{blocked}</Result>}

      {phase === 'done' && !sound?.ok && (
        <Result kind="warn">
          {count === 0
            ? 'No clear notes came through. Turn the keyboard up, check that its speakers are on, and check that the right microphone is selected.'
            : `Only ${count} clear ${count === 1 ? 'note' : 'notes'} came through. Turn the keyboard up or move the microphone closer, then try again.`}
        </Result>
      )}
      {shifted && (
        <Result kind="warn">
          That sounded like {midiToName(60 + n)}, {Math.abs(n)} {Math.abs(n) === 1 ? 'semitone' : 'semitones'} {n > 0 ? 'above' : 'below'} middle C. If you played another key, try again. If transpose or octave shift is on, turn
          it off or keep the offset.
        </Result>
      )}
      {good && (
        <Result kind="good">
          Saved. {Math.abs(sound!.tuningCents) <= 3 ? 'Your keyboard is in tune' : `Your keyboard is ${Math.abs(sound!.tuningCents)} cents ${sound!.tuningCents > 0 ? 'sharp' : 'flat'}, and OpenKeys allows for that`}.
        </Result>
      )}
      {phase === 'done' && noise?.unsteady && <Result kind="warn">There was a sound during the quiet part. Run the check again if you can.</Result>}
      {phase === 'done' && noise && !noise.unsteady && noise.tooNoisy && (
        <Result kind="warn">The room is noisy ({Math.round(noise.floorDb)} dB). Turn off fans or move the microphone closer to the keyboard.</Result>
      )}
      {phase === 'done' && sound?.ok && sound.snrDb < QUIET_SNR_DB && (
        <Result kind="warn">Your keyboard is quiet for this microphone. Turn it up or move the microphone closer, then run the check again.</Result>
      )}

      <div className="row" style={{ marginTop: 16 }}>
        {good && onDone && (
          <button className="btn primary big" onClick={onDone}>
            Continue
          </button>
        )}
        <button className={`btn big ${good && onDone ? '' : 'primary'}`} onClick={() => void run()} disabled={listening}>
          {listening ? 'Listening' : phase === 'done' ? 'Try again' : 'Start'}
        </button>
        {shifted && (
          <button
            className="btn big"
            onClick={() => {
              setShiftSaved(true);
              if (noise && sound) void save(noise, sound, sound.shiftSemitones);
            }}
          >
            Keep the offset
          </button>
        )}
      </div>
    </div>
  );
}
