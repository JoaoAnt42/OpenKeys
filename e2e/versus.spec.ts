import { test, expect, type Page } from '@playwright/test';
import { openApp, openSong, type OK } from './helpers';

const toolbar = (page: Page) => page.getByRole('toolbar', { name: 'Practice controls' });
const control = (page: Page, name: string) => toolbar(page).getByRole('button', { name, exact: true });
const bothHands = (page: Page) => toolbar(page).getByRole('group', { name: 'Hands' }).getByRole('button', { name: 'Both' });
const tempo = (page: Page) => toolbar(page).getByRole('slider', { name: 'Tempo percent' });
const versus = (page: Page) => page.getByRole('dialog', { name: 'Versus' });
const inVersus = (page: Page, name: string) => versus(page).getByRole('button', { name, exact: true });
const takeResults = (page: Page) => page.getByRole('dialog', { name: 'Take results' });

const openMary = (page: Page) => openSong(page, 'Mary Had a Little Lamb', 'Easy');

async function leftHandNotes(page: Page) {
  const notes = await page.evaluate(() =>
    (globalThis as unknown as { __openkeys: OK }).__openkeys.useApp.getState().score.notes.filter((n) => n.hand === 'L').map((n) => n.midi),
  );
  expect(notes).toHaveLength(8);
  return notes;
}

async function play(page: Page, ...midis: number[]) {
  for (const midi of midis) {
    await page.evaluate(async (midi) => {
      const { runtime } = (globalThis as unknown as { __openkeys: OK }).__openkeys;
      const send = (kind: string, velocity: number) => runtime.bus.push({ kind, midi, time: runtime.engine.now(), velocity, confidence: 1, source: 'virtual' });
      send('noteOn', 0.6);
      await new Promise((r) => setTimeout(r, 30));
      send('noteOff', 0);
    }, midi);
  }
}

const openVersus = (page: Page) => control(page, 'Versus').click({ timeout: 2000 });

async function enterNames(page: Page, ...names: string[]) {
  for (const [i, name] of names.entries()) {
    if (i >= 2) await inVersus(page, 'Add player').click();
    await versus(page).getByRole('textbox', { name: `Player ${i + 1}` }).fill(name);
  }
  await inVersus(page, 'Start game').click();
}

async function startTurn(page: Page, name: string) {
  await expect(versus(page)).toContainText(`${name}'s turn`);
  await inVersus(page, 'Start turn').click();
  await expect(control(page, 'Stop')).toBeVisible();
  await expect(versus(page)).toBeHidden();
}

const blur = (page: Page) => page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());

async function clickFirstNoteOnSheet(page: Page) {
  const box = await page.locator('.osmd-host svg .vf-stavenote').first().boundingBox();
  await page.mouse.click(box!.x + box!.width / 2, box!.y + box!.height / 2);
}

const storedProgress = (page: Page) =>
  page.evaluate(async () => {
    const done = <T>(req: IDBRequest<T>) =>
      new Promise<T>((resolve, reject) => {
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
    const db = await done(indexedDB.open('openkeys'));
    const tables = ['sessions', 'daily', 'measureStats', 'reviews', 'lessons'];
    const tx = db.transaction([...tables, 'kv'], 'readonly');
    const [sessions, daily, measureStats, reviews, lessons, lastPiece, sightLevel] = await Promise.all([
      ...tables.map((t) => done(tx.objectStore(t).getAll())),
      done(tx.objectStore('kv').get('lastPiece')),
      done(tx.objectStore('kv').get('sightLevel')),
    ]);
    db.close();
    return { sessions, daily, measureStats, reviews, lessons, lastPiece, sightLevel };
  });

async function expectLocked(page: Page, shown: { hands: string; tempo: string }, playing = false) {
  await blur(page);
  for (const key of ['Shift+H', 'Equal', 'Minus', 'Minus', 'ArrowRight', 'Shift+L']) await page.keyboard.press(key);
  for (const name of ['Wait', shown.hands]) await expect(control(page, name)).toBeDisabled();
  for (const option of [...['Listen', 'Play along', 'Follow me', 'Loop drill', 'Right'].map((name) => control(page, name)), bothHands(page)]) {
    if (playing) await expect(option).toBeHidden();
    else await expect(option).toBeDisabled();
  }
  await expect(tempo(page)).toBeDisabled();
  for (const name of ['Computer keys', 'MIDI keyboard', 'Microphone']) await expect(page.getByRole('radio', { name })).toBeDisabled();
  await expect(control(page, 'Wait')).toHaveAttribute('aria-pressed', 'true');
  await expect(control(page, shown.hands)).toHaveAttribute('aria-pressed', 'true');
  await expect(toolbar(page).locator('.tempo-value')).toHaveText(shown.tempo);
  await expect(toolbar(page)).not.toContainText('Loop bars');
}

async function expectSpaceStartsNothing(page: Page, stillShown: string) {
  await blur(page);
  await page.keyboard.press('Space');
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  await expect(control(page, 'Stop')).toHaveCount(0);
  await expect(inVersus(page, stillShown)).toBeVisible();
}

async function expectNormalControls(page: Page) {
  await expect(versus(page)).toBeHidden();
  await expect(page.getByRole('button', { name: 'Quit game' })).toHaveCount(0);
  await expect(takeResults(page)).toHaveCount(0);
  for (const name of ['Start', 'Versus', 'Wait', 'Right']) await expect(control(page, name)).toBeEnabled();
  await expect(tempo(page)).toBeEnabled();
  await expect(page.getByRole('radio', { name: 'MIDI keyboard' })).toBeEnabled();
}

test('versus: players take turns and are ranked by notes, a stopped turn cannot win, no progress is saved', async ({ page }) => {
  await openMary(page);
  await control(page, 'Left').click();
  const notes = await leftHandNotes(page);
  const before = await storedProgress(page);

  await openVersus(page);
  await enterNames(page, 'Ana', 'Bo', 'Cy');

  await startTurn(page, 'Ana');
  await play(page, notes[0] + 2, ...notes);
  await expect(versus(page)).toContainText('88%');
  await expect(takeResults(page)).toHaveCount(0);
  await inVersus(page, 'Next player').click();

  await expect(versus(page)).toContainText("Bo's turn");
  await play(page, notes[0] + 2);
  await expect(control(page, 'Stop')).toHaveCount(0);
  await startTurn(page, 'Bo');
  await play(page, ...notes);
  await expect(versus(page)).toContainText('100%');
  await inVersus(page, 'Next player').click();

  await startTurn(page, 'Cy');
  await control(page, 'Stop').click();
  await expect(versus(page)).toContainText('Unfinished');
  await inVersus(page, 'Try again').click();
  await startTurn(page, 'Cy');
  await play(page, ...notes.slice(0, 3));
  await control(page, 'Stop').click();
  await expect(versus(page)).toContainText('Unfinished');
  await expect(inVersus(page, 'Try again')).toHaveCount(0);
  await expect(takeResults(page)).toHaveCount(0);
  await inVersus(page, 'See ranking').click();

  const rows = versus(page).getByRole('row');
  await expect(rows).toHaveCount(4);
  await expect(rows.nth(0)).toContainText('Notes');
  await expect(rows.nth(0)).toContainText('Time');
  await expect(rows.nth(1).locator('th, td')).toHaveText(['1', 'Bo', '100%', /^\d+\.\d s$/]);
  await expect(rows.nth(2).locator('th, td')).toHaveText(['2', 'Ana', '88%', /^\d+\.\d s$/]);
  await expect(rows.nth(3)).toContainText('Cy');
  await expect(rows.nth(3)).toContainText('Unfinished');
  await inVersus(page, 'Done').click();
  await expect(versus(page)).toBeHidden();
  await expect(takeResults(page)).toHaveCount(0);
  expect(await storedProgress(page)).toEqual(before);
});

test('versus: every turn covers the whole piece with the settings chosen before, and Enter skips nothing', async ({ page }) => {
  await openMary(page);
  await control(page, 'Left').click();
  await tempo(page).fill('80');
  await blur(page);
  for (const key of ['ArrowRight', 'ArrowRight', 'ArrowRight', 'Shift+L']) await page.keyboard.press(key);
  await expect(toolbar(page)).toContainText('Loop bars 4–5');
  const notes = await leftHandNotes(page);
  const expectChosenSettings = async () => {
    await expect(control(page, 'Wait')).toHaveAttribute('aria-pressed', 'true');
    await expect(control(page, 'Left')).toHaveAttribute('aria-pressed', 'true');
    await expect(toolbar(page).locator('.tempo-value')).toHaveText('80%');
    await expect(page.locator('.piece-name')).toContainText('Mary Had a Little Lamb · Easy');
    await expect(toolbar(page)).not.toContainText('Loop bars');
  };

  await openVersus(page);
  await enterNames(page, 'Ana', 'Bo');
  for (const [name, next] of [
    ['Ana', 'Next player'],
    ['Bo', 'See ranking'],
  ]) {
    await startTurn(page, name);
    await expectChosenSettings();
    await blur(page);
    await page.keyboard.press('Enter');
    await play(page, ...notes.slice(0, 7));
    await expect(control(page, 'Stop')).toBeVisible();
    await play(page, notes[7]);
    await expect(versus(page)).toContainText('100%');
    await expectChosenSettings();
    await inVersus(page, next).click();
  }
  await inVersus(page, 'Done').click();
  await expect(toolbar(page)).toContainText('Loop bars 4–5');
});

test('versus: mode, hands, tempo, bars and input stay locked until the ranking closes, and Space starts nothing', async ({ page }) => {
  await openMary(page);
  await control(page, 'Left').click();
  const notes = await leftHandNotes(page);
  await control(page, 'Start').click();
  await expect(control(page, 'Stop')).toBeVisible();
  await clickFirstNoteOnSheet(page);
  await expect(control(page, 'Start')).toBeVisible();
  const before = await storedProgress(page);
  const shown = { hands: 'Left', tempo: '100%' };

  await openVersus(page);
  await expectLocked(page, shown);
  await expectSpaceStartsNothing(page, 'Start game');
  await enterNames(page, 'Ana', 'Bo');

  await expectLocked(page, shown);
  await startTurn(page, 'Ana');
  await expectLocked(page, shown, true);
  await clickFirstNoteOnSheet(page);
  await page.evaluate(() => {
    const { runtime, useApp } = (globalThis as unknown as { __openkeys: OK }).__openkeys;
    useApp.getState().updateSettings({ restartKey: 21 });
    runtime.bus.push({ kind: 'noteOn', midi: 21, time: runtime.engine.now(), velocity: 0.6, confidence: 1, source: 'midi' });
  });
  await page.waitForTimeout(150);
  await expect(control(page, 'Stop')).toBeVisible();
  await play(page, ...notes);
  await expect(inVersus(page, 'Next player')).toBeVisible();
  await expectLocked(page, shown);
  await expectSpaceStartsNothing(page, 'Next player');
  await inVersus(page, 'Next player').click();

  await expectSpaceStartsNothing(page, 'Start turn');
  await startTurn(page, 'Bo');
  await play(page, ...notes);
  await inVersus(page, 'See ranking').click();
  await expectLocked(page, shown);
  await expectSpaceStartsNothing(page, 'Done');
  await inVersus(page, 'Done').click();

  await expectNormalControls(page);
  expect(await storedProgress(page)).toEqual(before);
});

test('versus: quitting at any point brings the normal controls back', async ({ page }) => {
  await openMary(page);
  const notes = await leftHandNotes(page);
  await control(page, 'Left').click();
  const before = await storedProgress(page);

  await openVersus(page);
  await inVersus(page, 'Add player').click();
  await versus(page).getByRole('textbox', { name: 'Player 1' }).fill('Ana');
  await versus(page).getByRole('textbox', { name: 'Player 2' }).fill('Bo');
  await expect(inVersus(page, 'Start game')).toBeDisabled();
  await inVersus(page, 'Remove player 3').click();
  await expect(inVersus(page, 'Start game')).toBeEnabled();
  await inVersus(page, 'Quit game').click();
  await expectNormalControls(page);

  await openVersus(page);
  await enterNames(page, 'Ana', 'Bo');
  await inVersus(page, 'Quit game').click();
  await expectNormalControls(page);

  await openVersus(page);
  await enterNames(page, 'Ana', 'Bo');
  await startTurn(page, 'Ana');
  await play(page, ...notes.slice(0, 3));
  await control(page, 'Quit game').click();
  await expectNormalControls(page);

  await openVersus(page);
  await enterNames(page, 'Ana', 'Bo');
  await startTurn(page, 'Ana');
  await play(page, ...notes);
  await inVersus(page, 'Quit game').click();
  await expectNormalControls(page);
  expect(await storedProgress(page)).toEqual(before);

  await blur(page);
  await page.keyboard.press('Space');
  await expect(control(page, 'Stop')).toBeVisible();
  await expect(control(page, 'Versus')).toHaveCount(0);
  await page.keyboard.press('Space');
  await expect(control(page, 'Start')).toBeVisible();
});

test('versus: a turn on a sight-reading piece keeps the saved sight-reading level', async ({ page }) => {
  await openApp(page);
  await page.getByRole('button', { name: 'Drills' }).first().click();
  await page.getByRole('button', { name: 'Sight-reading', exact: true }).click();
  await page.getByRole('button', { name: 'New melody' }).click();
  await expect(control(page, 'Play along')).toHaveAttribute('aria-pressed', 'true');
  await tempo(page).fill('150');
  const { sightLevel } = await storedProgress(page);

  await openVersus(page);
  await enterNames(page, 'Ana', 'Bo');
  await startTurn(page, 'Ana');
  const speed = await page.evaluate(() => {
    const { runtime, useApp } = (globalThis as unknown as { __openkeys: OK }).__openkeys;
    const { timeline } = runtime.engine.player;
    return 60 / useApp.getState().score.tempoMap[0].bpm / (timeline.timeAt(1) - timeline.timeAt(0));
  });
  expect(speed).toBeCloseTo(1.5, 3);
  await expect(inVersus(page, 'Next player')).toBeVisible({ timeout: 30_000 });
  await expect(versus(page)).toContainText('0%');
  expect((await storedProgress(page)).sightLevel).toEqual(sightLevel);
  await inVersus(page, 'Next player').click();
  await startTurn(page, 'Bo');
  await inVersus(page, 'See ranking').click({ timeout: 30_000 });
  const rows = versus(page).getByRole('row');
  await expect(rows.nth(0)).toContainText('Timing');
  await expect(rows.nth(1).locator('td')).toHaveText(['1', 'Ana', '0%', /^\d+%$/]);
  await expect(rows.nth(2).locator('td')).toHaveText(['1', 'Bo', '0%', /^\d+%$/]);
});

test('versus: the button is off where a game makes no sense, and the toolbar fits around it', async ({ page }) => {
  await openMary(page);
  for (const mode of ['Listen', 'Follow me', 'Loop drill']) {
    await control(page, mode).click();
    await expect(control(page, 'Versus')).toBeDisabled();
  }
  await control(page, 'Wait').click();
  for (const width of [1440, 1366, 1365, 1206, 1205, 1120, 1119, 412]) {
    await page.setViewportSize({ width, height: 800 });
    await expect(control(page, 'Versus')).toBeVisible();
    expect(await toolbar(page).evaluate((el) => el.scrollWidth - el.clientWidth), `${width} px`).toBeLessThanOrEqual(0);
  }
  await page.setViewportSize({ width: 1440, height: 800 });
  await openApp(page);
  await page.getByRole('button', { name: 'Drills' }).first().click();
  await page.getByRole('button', { name: 'Rhythm', exact: true }).click();
  await page.locator('.btn.primary').last().click();
  await expect(page.getByText('Rhythm drill: any key counts')).toBeVisible();
  await expect(control(page, 'Versus')).toBeDisabled();
});

test('versus: the sound check and the microphone set-up stay closed during a turn', async ({ page }) => {
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => new AudioContext().createMediaStreamDestination().stream;
  });
  await openMary(page);
  await page.evaluate(() => (globalThis as unknown as { __openkeys: OK }).__openkeys.useApp.getState().updateSettings({ inputSource: 'mic' }));
  await expect(page.getByRole('button', { name: 'Set up' })).toBeEnabled();
  await openVersus(page);
  await enterNames(page, 'Ana', 'Bo');
  await startTurn(page, 'Ana');
  await expect(page.getByRole('button', { name: 'Set up' })).toBeDisabled();
  await page.getByRole('button', { name: 'Turn on the microphone' }).click();
  await page.locator('.toast').getByRole('button', { name: 'Sound check' }).click();
  await expect(page.locator('.toast', { hasText: 'No sound check yet' })).toHaveCount(0);
  await expect(page.getByRole('dialog', { name: 'Sound check' })).toHaveCount(0);
  await expect(control(page, 'Stop')).toBeVisible();
});
