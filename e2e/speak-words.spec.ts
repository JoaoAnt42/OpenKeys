import { expect, test, type Page } from '@playwright/test';
import { goTo, openApp, openVersion, playing, setSettings, toolbar, toolbarButton, type OK } from './helpers';

type Entry = { doc: number; kind: 'speak' | 'cancel'; text?: string; lang?: string; rate?: number; pitch?: number; at: number };

const SONG = 'builtin-ode-easy';
const VOICES = ['en-US', 'de-DE'];
const OPENING = ['Freude, schöner Götterfunken,', 'Tochter aus Elysium,', 'wir betreten feuertrunken,'];
const OPENING_BEATS = [0, 8, 16];
const CLOSING = ['alle Menschen werden Brüder,', 'wo dein sanfter Flügel weilt.'];
const CLOSING_BAR = 13;

const fakeSpeech = (voiceLangs: string[]) => {
  const doc = Number(sessionStorage.getItem('speechDocs') ?? 0);
  sessionStorage.setItem('speechDocs', String(doc + 1));
  const log: object[] = JSON.parse(sessionStorage.getItem('speechLog') ?? '[]');
  const record = (entry: object) => {
    log.push({ doc, at: performance.now(), ...entry });
    sessionStorage.setItem('speechLog', JSON.stringify(log));
  };

  class Utterance extends EventTarget {
    text: string;
    lang = '';
    rate = 1;
    pitch = 1;
    volume = 1;
    voice = null;
    onstart: ((e: Event) => void) | null = null;
    onend: ((e: Event) => void) | null = null;
    onerror = null;
    constructor(text = '') {
      super();
      this.text = text;
    }
  }

  let voices: object[] = [];
  let loading = false;
  let timers: number[] = [];
  const synth = Object.assign(new EventTarget(), {
    speaking: false,
    pending: false,
    paused: false,
    onvoiceschanged: null as ((e: Event) => void) | null,
    getVoices() {
      if (!loading) {
        loading = true;
        window.setTimeout(() => {
          voices = voiceLangs.map((lang) => ({ name: `Voice ${lang}`, voiceURI: lang, lang, localService: true, default: false }));
          const event = new Event('voiceschanged');
          synth.dispatchEvent(event);
          synth.onvoiceschanged?.(event);
        }, 50);
      }
      return voices;
    },
    speak(u: Utterance) {
      record({ kind: 'speak', text: u.text, lang: u.lang, rate: u.rate, pitch: u.pitch });
      synth.speaking = true;
      const start = window.setTimeout(() => {
        const event = new Event('start');
        u.dispatchEvent(event);
        u.onstart?.(event);
      }, 10);
      const end = window.setTimeout(() => {
        synth.speaking = false;
        const event = new Event('end');
        u.dispatchEvent(event);
        u.onend?.(event);
      }, 100);
      timers.push(start, end);
    },
    cancel() {
      record({ kind: 'cancel' });
      timers.forEach((id) => window.clearTimeout(id));
      timers = [];
      synth.speaking = false;
    },
    pause() {},
    resume() {},
  });
  Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: synth });
  Object.defineProperty(window, 'SpeechSynthesisUtterance', { configurable: true, writable: true, value: Utterance });
};

const speechLog = (page: Page) => page.evaluate(() => JSON.parse(sessionStorage.getItem('speechLog') ?? '[]') as Entry[]);
const isPhrase = (e: Entry) => e.kind === 'speak' && !!e.text?.trim();
const spoken = async (page: Page) => (await speechLog(page)).filter(isPhrase);
const spokenText = async (page: Page) => (await spoken(page)).map((e) => e.text);

const currentBeat = (page: Page) => page.evaluate(() => ((globalThis as unknown as { __openkeys: OK }).__openkeys.runtime.engine.player as unknown as { beat: number }).beat);

const msAfterNote = (page: Page, beat: number, at: number) =>
  page.evaluate(
    ({ beat, at }) => {
      const { engine } = (globalThis as unknown as { __openkeys: OK }).__openkeys.runtime;
      const { audioToPerf } = engine as unknown as { audioToPerf: (seconds: number) => number };
      return Math.round(at - audioToPerf.call(engine, engine.player.timeline.timeAt(beat)));
    },
    { beat, at },
  );

const speakSwitch = (page: Page) => page.getByRole('switch', { name: 'Speak the words' });
const listenMenu = (page: Page) => page.getByRole('group', { name: 'Listen options' });

async function openInListen(page: Page, scoreId: string) {
  await openVersion(page, scoreId);
  await toolbarButton(page, 'Listen').click();
}

async function openSung(page: Page, voices = VOICES) {
  await page.addInitScript(fakeSpeech, voices);
  await openApp(page);
  await openInListen(page, SONG);
}

async function openListenOptions(page: Page) {
  await page.getByRole('button', { name: 'Listen options' }).click();
  await expect(page.getByRole('switch', { name: 'Animate keys' })).toBeVisible();
}

async function turnSpeakingOn(page: Page) {
  await openListenOptions(page);
  await expect(speakSwitch(page)).toHaveAttribute('aria-checked', 'false');
  await expect(speakSwitch(page)).toBeEnabled();
  await speakSwitch(page).click();
  await expect(speakSwitch(page)).toHaveAttribute('aria-checked', 'true');
  await page.keyboard.press('Escape');
}

async function setTempo(page: Page, percent: number) {
  await page.getByRole('slider', { name: 'Tempo percent' }).fill(String(percent));
}

async function start(page: Page) {
  await toolbar(page).getByRole('button', { name: /Start/ }).click();
  await expect(toolbar(page).getByRole('button', { name: /Stop/ })).toBeVisible();
}

const stop = (page: Page) => toolbar(page).getByRole('button', { name: /Stop/ }).click();

for (const hands of ['Both', 'Left']) {
  test(`each phrase is spoken once, in order, as its first note plays, with hands: ${hands}`, async ({ page }) => {
    await openSung(page);
    await turnSpeakingOn(page);
    const button = toolbar(page).getByRole('group', { name: 'Hands' }).getByRole('button', { name: hands, exact: true });
    await button.click();
    await expect(button).toHaveAttribute('aria-pressed', 'true');
    await setTempo(page, 150);
    await start(page);

    await expect.poll(() => spokenText(page), { timeout: 12_000 }).toEqual(OPENING);
    const phrases = await spoken(page);
    const offsets = await Promise.all(phrases.map((phrase, i) => msAfterNote(page, OPENING_BEATS[i], phrase.at)));
    expect(offsets.filter((ms) => Math.abs(ms) > 150)).toEqual([]);
    expect(phrases.map((phrase) => phrase.lang)).toEqual(['de-DE', 'de-DE', 'de-DE']);
  });
}

test('"Speak the words" is off by default and stays on after a reload', async ({ page }) => {
  await openSung(page);
  await turnSpeakingOn(page);

  await page.reload();
  await page.waitForFunction(() => (globalThis as unknown as { __openkeys: OK }).__openkeys.useApp.getState().settingsLoaded);
  await openInListen(page, SONG);
  await openListenOptions(page);

  await expect(speakSwitch(page)).toHaveAttribute('aria-checked', 'true');
});

test('only a song with words shows "Speak the words"', async ({ page }) => {
  await openSung(page);
  await turnSpeakingOn(page);

  await openInListen(page, 'builtin-minuetG-easy');
  await openListenOptions(page);

  await expect(speakSwitch(page)).toHaveCount(0);
});

test('with no voice for the language the switch is disabled, says why, and the piece still plays', async ({ page }) => {
  await openSung(page, ['en-US']);
  await setSettings(page, { speakWords: true });
  await openListenOptions(page);

  await expect(speakSwitch(page)).toBeVisible();
  await expect(speakSwitch(page)).toBeDisabled();
  await expect(listenMenu(page).getByText(/\bno\b.*\bvoice\b/i)).toBeVisible();

  await page.keyboard.press('Escape');
  await start(page);
  await expect(page.locator('.keyboard .key.play-R').first()).toBeVisible();
  await expect.poll(() => currentBeat(page)).toBeGreaterThan(2);
  expect(await playing(page)).toBe(true);
  expect(await spokenText(page)).toEqual([]);
});

const SILENCERS: [string, (page: Page) => Promise<unknown>][] = [
  ['Stop', stop],
  ['leaving the screen', (page) => goTo(page, 'today')],
  ['reloading', (page) => page.reload()],
  [
    'turning the switch off',
    async (page) => {
      await openListenOptions(page);
      await expect(speakSwitch(page)).toHaveAttribute('aria-checked', 'true');
      await speakSwitch(page).click();
      await expect(speakSwitch(page)).toHaveAttribute('aria-checked', 'false');
    },
  ],
];

for (const [action, silence] of SILENCERS) {
  test(`${action} silences the voice`, async ({ page }) => {
    await openSung(page);
    await turnSpeakingOn(page);
    await setTempo(page, 150);
    await start(page);
    await expect.poll(() => spokenText(page)).toEqual(OPENING.slice(0, 1));
    const before = (await speechLog(page)).length;

    await silence(page);
    await page.waitForTimeout(3500);

    const after = (await speechLog(page)).slice(before).filter((e) => e.doc === 0);
    expect(after.map((e) => e.kind)).toContain('cancel');
    expect(after.filter(isPhrase)).toEqual([]);
  });
}

test('the last phrase is left to finish when the piece ends', async ({ page }) => {
  await openSung(page);
  await turnSpeakingOn(page);
  for (let bar = 1; bar < CLOSING_BAR; bar++) await page.keyboard.press('ArrowRight');
  await setTempo(page, 150);
  await start(page);
  await expect(toolbar(page).getByRole('button', { name: /Start/ })).toBeVisible({ timeout: 15_000 });
  await page.waitForTimeout(500);

  const log = await speechLog(page);
  expect(log.filter(isPhrase).map((e) => e.text)).toEqual(CLOSING);
  expect(log.slice(log.findLastIndex(isPhrase) + 1)).toEqual([]);
});

test('nothing is spoken while playing along', async ({ page }) => {
  await openSung(page);
  await turnSpeakingOn(page);
  await setTempo(page, 150);
  await start(page);
  await expect.poll(() => spokenText(page)).toEqual(OPENING.slice(0, 1));
  await stop(page);

  await toolbarButton(page, 'Play along').click();
  await expect(toolbarButton(page, 'Play along')).toHaveAttribute('aria-pressed', 'true');
  await start(page);
  await expect.poll(() => currentBeat(page), { timeout: 15_000 }).toBeGreaterThan(9);

  expect(await playing(page)).toBe(true);
  expect(await spokenText(page)).toEqual(OPENING.slice(0, 1));
});
