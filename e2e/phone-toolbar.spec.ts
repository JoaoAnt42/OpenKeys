import { expect as baseExpect, test, type Locator, type Page } from '@playwright/test';
import { openSong, playMoments, toolbar, toolbarButton as inToolbar, toolbarSelect as select, type OK } from './helpers';
import { LANDSCAPE, phoneLandscape, phonePortrait, PORTRAIT } from './phone';

type Watched = { touches: string[] };

const expect = baseExpect.configure({ timeout: 3000 });

const openMary = (page: Page) => openSong(page, 'Mary Had a Little Lamb', 'Easy');

const panel = (page: Page) => page.getByRole('dialog', { name: 'Options', exact: true });
const inPanel = (page: Page, name: string) => panel(page).getByRole('button', { name, exact: true });
const viewButton = (page: Page, name: string) => panel(page).getByRole('group', { name: 'View' }).getByRole('button', { name, exact: true });
const versus = (page: Page) => page.getByRole('dialog', { name: 'Versus' });
const loopHighlight = (page: Page) => page.locator('.sheet-wrap rect[opacity="0.08"]');
const bars = (from: number, to: number) => new RegExp(`bars\\s*${from}\\s*(to|–|—|-)\\s*${to}`, 'i');

async function openOptions(page: Page) {
  await expect(inToolbar(page, 'Options')).toBeVisible();
  await inToolbar(page, 'Options').click();
  await expect(panel(page)).toBeVisible();
}

async function chooseBarsThreeAndFour(page: Page) {
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  for (const key of ['ArrowRight', 'ArrowRight', 'Shift+L']) await page.keyboard.press(key);
  await expect(loopHighlight(page)).toHaveCount(2);
}

const lineFaults = (page: Page) =>
  toolbar(page).evaluate((bar) => {
    const controls = [...bar.querySelectorAll<HTMLElement>('button, select, input')].filter((el) => el.checkVisibility() && el.getBoundingClientRect().width > 1);
    const centre = (r: DOMRect) => r.top + r.height / 2;
    const line = centre(controls[0].getBoundingClientRect());
    const faults = controls.flatMap((el) => {
      const name = el.getAttribute('aria-label') ?? el.textContent!.trim();
      const r = el.getBoundingClientRect();
      const parent = el.parentElement!.getBoundingClientRect();
      return [
        Math.abs(centre(r) - line) > 2 && `${name}: off the line`,
        (r.left < -0.5 || r.right > window.innerWidth + 0.5) && `${name}: past the screen edge`,
        (r.left < parent.left - 0.5 || r.right > parent.right + 0.5 || r.top < parent.top - 0.5 || r.bottom > parent.bottom + 0.5) && `${name}: clipped by its parent`,
        el.tagName === 'BUTTON' && el.scrollWidth - el.clientWidth > 1 && `${name}: label cut`,
      ].filter(Boolean);
    });
    return bar.scrollWidth > bar.clientWidth ? [...faults, 'the toolbar scrolls sideways'] : faults;
  });

const smallControls = (page: Page) =>
  toolbar(page)
    .locator('button:visible, select:visible, input:visible')
    .evaluateAll((controls) =>
      controls.flatMap((el) => {
        const { width, height } = el.getBoundingClientRect();
        const name = el.getAttribute('aria-label') ?? el.textContent!.trim();
        return width < 43.5 || height < 43.5 ? [`${name}: ${Math.round(width)}x${Math.round(height)}`] : [];
      }),
    );

async function expectUsable(control: Locator) {
  await expect(control).toBeVisible();
  await control.click({ trial: true, timeout: 3000 });
  await expect(control).toBeInViewport({ ratio: 1 });
}

const watchSheetAndKeys = (page: Page) =>
  page.evaluate(() => {
    const watched = window as unknown as Watched;
    watched.touches = [];
    for (const [part, selector] of [['sheet', '.sheet-wrap'], ['keys', '.keyboard']]) {
      for (const type of ['pointerdown', 'pointerup']) document.querySelector(selector)!.addEventListener(type, () => watched.touches.push(`${part} ${type}`), true);
    }
    (globalThis as unknown as { __openkeys: OK }).__openkeys.runtime.bus.events.on((e) => {
      if (e.kind === 'noteOn') watched.touches.push('key pressed');
    });
  });

const touches = (page: Page) => page.evaluate(() => (window as unknown as Watched).touches);
const forgetTouches = (page: Page) => page.evaluate(() => void ((window as unknown as Watched).touches.length = 0));

async function edgePoints(page: Page) {
  const sheet = (await page.locator('.sheet-wrap').boundingBox())!;
  const keys = (await page.locator('.keyboard .keys').boundingBox())!;
  return [
    { x: sheet.x + 5, y: sheet.y + sheet.height / 2 },
    { x: keys.x + keys.width - 5, y: keys.y + keys.height / 2 },
  ];
}

async function expectOutsidePanel(page: Page, { x, y }: { x: number; y: number }) {
  const box = (await page.locator('.modal').boundingBox())!;
  expect(x < box.x || x > box.x + box.width || y < box.y || y > box.y + box.height, `${x},${y} is outside the panel`).toBe(true);
}

for (const [viewport, phone] of [
  [PORTRAIT, phonePortrait],
  [LANDSCAPE, phoneLandscape],
] as const) {
  const size = `${viewport.width}x${viewport.height}`;

  test.describe(size, () => {
    test.use(phone);

    test(`AC8 at ${size}: the practice toolbar is one uncut line of menu, Start, mode, hands and Options, each 44 px or more`, async ({ page }) => {
      await openMary(page);
      await expect.poll(() => lineFaults(page)).toEqual([]);
      for (const control of [inToolbar(page, 'Menu'), inToolbar(page, 'Start'), select(page, 'Mode'), select(page, 'Hands'), inToolbar(page, 'Options')]) {
        await expect(control).toBeVisible();
        await expect(control).toBeInViewport({ ratio: 1 });
      }
      await expect(toolbar(page).locator('button:visible, select:visible, input:visible')).toHaveCount(5);
      await expect.poll(() => smallControls(page)).toEqual([]);
      await expect(page.getByRole('main').getByRole('button', { name: 'Library' })).toHaveCount(0);
    });

    test(`AC9 at ${size}: Options holds usable controls, closes three ways without touching the sheet or keys, and Versus closes it`, async ({ page }) => {
      await openMary(page);
      await watchSheetAndKeys(page);
      const points = await edgePoints(page);
      for (const { x, y } of points) await page.touchscreen.tap(x, y);
      await expect.poll(() => touches(page)).toEqual(expect.arrayContaining(['sheet pointerdown', 'keys pointerdown', 'key pressed']));
      await chooseBarsThreeAndFour(page);

      await openOptions(page);
      await panel(page).getByRole('heading', { name: 'Options' }).click();
      await page.keyboard.press('Space');
      await expect(panel(page)).toBeVisible();
      await expect(inToolbar(page, 'Stop')).toHaveCount(0);
      const tempo = panel(page).getByRole('slider', { name: 'Tempo percent' });
      const metronome = inPanel(page, 'Metronome');
      for (const control of [
        inPanel(page, 'Versus'),
        tempo,
        metronome,
        ...['Sheet', 'Both', 'Notes'].map((name) => viewButton(page, name)),
        ...['Computer keys', 'MIDI keyboard', 'Microphone'].map((name) => panel(page).getByRole('radio', { name })),
        inPanel(page, 'Close'),
      ]) {
        await expectUsable(control);
      }
      await tempo.fill('80');
      await expect(panel(page)).toContainText('80%');
      await expect(metronome).toHaveAttribute('aria-pressed', 'false');
      await metronome.click();
      await expect(metronome).toHaveAttribute('aria-pressed', 'true');
      await viewButton(page, 'Sheet').click();
      await expect(viewButton(page, 'Sheet')).toHaveAttribute('aria-pressed', 'true');
      await viewButton(page, 'Both').click();

      await inPanel(page, 'Close').click();
      await expect(panel(page)).toBeHidden();
      await openOptions(page);
      await page.keyboard.press('Escape');
      await expect(panel(page)).toBeHidden();

      for (const point of await edgePoints(page)) {
        await openOptions(page);
        await expectOutsidePanel(page, point);
        await forgetTouches(page);
        await page.touchscreen.tap(point.x, point.y);
        await expect(panel(page)).toBeHidden();
        expect(await touches(page)).toEqual([]);
        await expect(loopHighlight(page)).toHaveCount(2);
      }
      await openOptions(page);
      await expect(panel(page)).toContainText(bars(3, 4));

      await inPanel(page, 'Versus').click();
      await expect(panel(page)).toBeHidden();
      await expect(versus(page)).toBeVisible();
      await versus(page).getByRole('button', { name: 'Quit game' }).click();

      await select(page, 'Mode').selectOption({ label: 'Listen' });
      await openOptions(page);
      await expectUsable(inPanel(page, 'Listen options'));
      await inPanel(page, 'Listen options').click();
      for (const name of ['Animate keys', 'Hand colours']) await expectUsable(panel(page).getByRole('switch', { name }));
      const animate = panel(page).getByRole('switch', { name: 'Animate keys' });
      const animated = await animate.getAttribute('aria-checked');
      await animate.click();
      await expect(animate).not.toHaveAttribute('aria-checked', animated!);
    });

    test(`AC8 at ${size}: after choosing a mode in the select, Space starts the take`, async ({ page }) => {
      await openMary(page);
      await select(page, 'Mode').focus();
      await select(page, 'Mode').selectOption({ label: 'Play along' });
      await page.keyboard.press('Space');
      await expect(inToolbar(page, 'Stop')).toBeVisible();
    });

    test(`AC9 at ${size}: with Options open over the take results, one Escape closes only Options`, async ({ page }) => {
      await openMary(page);
      await inToolbar(page, 'Start').click();
      await expect(inToolbar(page, 'Stop')).toBeVisible();
      await playMoments(page, [[64]]);
      await inToolbar(page, 'Stop').click();
      const results = page.getByRole('dialog', { name: 'Take results' });
      await expect(results).toBeVisible();
      await openOptions(page);
      await page.keyboard.press('Escape');
      await expect(panel(page)).toBeHidden();
      await expect(results).toBeVisible();
    });

    test(`AC10 at ${size}: Options shows the bars chosen for a loop and clears them`, async ({ page }) => {
      await openMary(page);
      await chooseBarsThreeAndFour(page);

      await openOptions(page);
      await expect(panel(page)).toContainText(bars(3, 4));
      await panel(page).getByRole('button', { name: 'Clear' }).click();
      await expect(loopHighlight(page)).toHaveCount(0);
      await expect(panel(page)).not.toContainText(/bars\s*\d/i);
    });

    test(`AC12 at ${size}: a versus turn shows the player and Quit game on the same one line`, async ({ page }) => {
      await openMary(page);
      await openOptions(page);
      await inPanel(page, 'Versus').click();
      for (const [i, name] of ['Ana', 'Bo'].entries()) await versus(page).getByRole('textbox', { name: `Player ${i + 1}` }).fill(name);
      await versus(page).getByRole('button', { name: 'Start game' }).click();
      await versus(page).getByRole('button', { name: 'Start turn' }).click();
      await expect(versus(page)).toBeHidden();

      const player = toolbar(page).getByText("Ana's turn");
      const quit = inToolbar(page, 'Quit game');
      await expect(player).toBeInViewport({ ratio: 1 });
      await expectUsable(quit);
      await expect.poll(() => lineFaults(page)).toEqual([]);
      const centre = async (item: Locator) => {
        const box = (await item.boundingBox())!;
        return box.y + box.height / 2;
      };
      expect(Math.abs((await centre(player)) - (await centre(quit)))).toBeLessThanOrEqual(2);
      expect(await player.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
    });
  });
}
