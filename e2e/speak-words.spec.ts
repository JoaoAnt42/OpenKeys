import { expect, test, type Page } from '@playwright/test';
import { collectErrors, drop, file, goTo, openApp, openedScore, openVersion, playing, put, setSettings, summary, toolbar, toolbarButton, type OK } from './helpers';
import { phoneLandscape } from './phone';

type Entry = { doc: number; kind: 'speak' | 'cancel'; text?: string; lang?: string; rate?: number; at: number };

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

  class Utterance {
    text: string;
    lang = '';
    rate = 1;
    constructor(text = '') {
      this.text = text;
    }
  }

  let voices: object[] = [];
  let loading = false;
  const synth = Object.assign(new EventTarget(), {
    getVoices() {
      if (!loading) {
        loading = true;
        window.setTimeout(() => {
          voices = voiceLangs.map((lang) => ({ name: `Voice ${lang}`, voiceURI: lang, lang, localService: true, default: false }));
          synth.dispatchEvent(new Event('voiceschanged'));
        }, 50);
      }
      return voices;
    },
    speak(u: Utterance) {
      record({ kind: 'speak', text: u.text, lang: u.lang, rate: u.rate });
    },
    cancel() {
      record({ kind: 'cancel' });
    },
  });
  Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: synth });
  Object.defineProperty(window, 'SpeechSynthesisUtterance', { configurable: true, writable: true, value: Utterance });
};

const speechLog = (page: Page) => page.evaluate(() => JSON.parse(sessionStorage.getItem('speechLog') ?? '[]') as Entry[]);
const isPhrase = (e: Entry) => e.kind === 'speak' && !!e.text?.trim();
const spoken = async (page: Page) => (await speechLog(page)).filter(isPhrase);
const spokenText = async (page: Page) => (await spoken(page)).map((e) => e.text);
const utterances = async (page: Page) => (await speechLog(page)).filter((e) => e.kind === 'speak').map((e) => e.text);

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
  const modes = toolbar(page).getByRole('combobox', { name: 'Mode' });
  if (await modes.isVisible()) await modes.selectOption({ label: 'Listen' });
  else await toolbarButton(page, 'Listen').click();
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

test('the voice is slower at a slower tempo', async ({ page }) => {
  await openSung(page);
  await turnSpeakingOn(page);
  const rateAt = async (percent: number) => {
    const before = (await spoken(page)).length;
    await setTempo(page, percent);
    await start(page);
    await expect.poll(async () => (await spoken(page)).length).toBe(before + 1);
    await stop(page);
    return (await spoken(page))[before].rate!;
  };

  const faster = await rateAt(150);
  const slower = await rateAt(125);

  expect(faster).toBeLessThan(2);
  expect(slower).toBeGreaterThan(0.5);
  expect(slower).toBeLessThan(faster);
});

test('a blank utterance primes the voice on switching on and on Start, before any phrase', async ({ page }) => {
  await openSung(page);
  await turnSpeakingOn(page);
  await expect.poll(() => utterances(page)).toEqual([' ']);

  await setTempo(page, 150);
  await start(page);

  await expect.poll(() => utterances(page)).toEqual([' ', ' ', OPENING[0]]);
});

test('a device with no voices shows the disabled switch and says why', async ({ page }) => {
  await openSung(page, []);
  await openListenOptions(page);

  await expect(speakSwitch(page)).toBeDisabled();
  await expect(listenMenu(page).getByText('This device has no voice for German')).toBeVisible();
});

const fakeKeyboard = () => {
  const port = { id: 'keys', name: 'Keyboard', state: 'connected', onmidimessage: null, send() {} };
  const access = { inputs: new Map([['in', { ...port, type: 'input' }]]), outputs: new Map([['out', { ...port, type: 'output' }]]), onstatechange: null };
  Object.defineProperty(navigator, 'requestMIDIAccess', { configurable: true, value: async () => access });
};

test.describe('on a short phone held sideways', () => {
  test.use({ ...phoneLandscape, viewport: { width: 568, height: 320 } });

  test('the whole Listen options menu is on screen and the Options panel still scrolls', async ({ page }) => {
    await page.addInitScript(fakeKeyboard);
    await openSung(page, []);
    await setSettings(page, { inputSource: 'midi' });
    await page.evaluate(() => (globalThis as unknown as { __openkeys: { runtime: { startMidi: () => Promise<unknown> } } }).__openkeys.runtime.startMidi().then(() => {}));
    await toolbar(page).getByRole('button', { name: 'Options', exact: true }).click();
    await openListenOptions(page);
    await expect(page.getByRole('switch', { name: 'Keyboard speakers' })).toBeVisible();
    await expect(listenMenu(page).getByText('This device has no voice for German')).toBeVisible();

    await expect(listenMenu(page)).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole('dialog', { name: 'Options' }).locator('.options')).toHaveCSS('overflow', 'auto');
  });
});

const WRONG_LANG = 'not a language';

const BAD_LANGUAGES: [string, (page: Page) => Promise<unknown>][] = [
  [
    'a stored score',
    async (page) => {
      const score = { ...(await openedScore(page)), id: 'bad-lang', lang: WRONG_LANG };
      await put(page, 'scores', [{ id: score.id, title: score.title, builtIn: 0, addedAt: Date.now(), difficulty: 1, score }]);
      await openInListen(page, score.id);
    },
  ],
  [
    'an imported score',
    async (page) => {
      const score = { ...(await openedScore(page)), id: 'bad-lang', lang: WRONG_LANG };
      const path = file('bad-lang.openkeys.json', JSON.stringify({ format: 'openkeys-score', version: 1, score }));
      await drop(page, { path, type: 'application/json' });
      await summary(page).getByRole('button', { name: 'Save and practise' }).click();
      await expect(summary(page)).toHaveCount(0);
      await toolbarButton(page, 'Listen').click();
    },
  ],
];

for (const [kind, open] of BAD_LANGUAGES) {
  test(`${kind} with an invalid language is spoken in the browser's`, async ({ page }) => {
    const errors = collectErrors(page);
    await openSung(page);
    await open(page);
    await openListenOptions(page);

    await expect(speakSwitch(page)).toBeEnabled();
    await speakSwitch(page).click();
    await expect.poll(async () => (await speechLog(page)).map((e) => e.lang)).toContain('en-US');
    expect(errors).toEqual([]);
  });
}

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
