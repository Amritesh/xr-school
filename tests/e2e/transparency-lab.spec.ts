import { expect, test, type Page } from '@playwright/test';

const ROUTE = '/simulations/c6-ch11-a01-transparency-translucency-and-opacity';
const BUDGET = { drawCalls: 120, triangles: 250_000 };

const lab = (page: Page) => page.getByTestId('transparency-lab');

// Strictly silent: Chrome muted, and speech, media playback and Web Audio stubbed before page scripts run
// (a missing narration clip falls back to speechSynthesis, which --mute-audio does not silence on Windows).
test.use({ launchOptions: { args: ['--mute-audio'] } });
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const noop = () => {};
    try { window.speechSynthesis.speak = noop; window.speechSynthesis.cancel = noop; } catch {}
    HTMLMediaElement.prototype.play = function play() { return Promise.resolve(); };
    const Silent = class { constructor() { return new Proxy({}, { get: () => noop }); } };
    (window as unknown as Record<string, unknown>).AudioContext = Silent;
    (window as unknown as Record<string, unknown>).webkitAudioContext = Silent;
  });
});

async function start(page: Page) {
  await page.goto(ROUTE);
  await page.getByRole('button', { name: /browser/i }).first().click();
  await expect(lab(page)).toHaveAttribute('data-ready', 'true', { timeout: 90_000 });
}

async function expectInsideBudget(page: Page) {
  await expect(lab(page)).toHaveAttribute('data-render-draw-calls', /^[1-9]\d*$/, { timeout: 30_000 });
  await page.waitForTimeout(1_500);
  expect(Number(await lab(page).getAttribute('data-render-draw-calls'))).toBeLessThanOrEqual(BUDGET.drawCalls);
  expect(Number(await lab(page).getAttribute('data-render-triangles'))).toBeLessThanOrEqual(BUDGET.triangles);
}

/** Keyboard only: focus a control and press Enter. */
async function press(page: Page, name: string) {
  const button = page.getByLabel('Light lab actions').getByRole('button', { name, exact: true });
  await button.focus();
  await page.keyboard.press('Enter');
}
async function choose(page: Page, label: string) {
  const choice = page.getByTestId('interactive-choice').filter({ hasText: label }).first();
  await choice.focus();
  await page.keyboard.press('Enter');
}
async function next(page: Page, stage: string) {
  const button = page.getByRole('button', { name: 'Continue' });
  await expect(button).toBeVisible({ timeout: 30_000 });
  await button.focus();
  await page.keyboard.press('Enter');
  await expect(lab(page)).toHaveAttribute('data-stage', stage);
}

test.describe('transparency lab', () => {
  test.setTimeout(420_000);

  test('can be finished with only a keyboard and reduced motion, inside the budget at every stage', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await start(page);

    await expectInsideBudget(page);
    await expect(page.getByRole('button', { name: 'Continue' })).toHaveCount(0);
    await choose(page, 'Clearly');
    await expect(page.getByTestId('feedback')).toContainText('Your guess for the clear sheet: clearly');
    await choose(page, 'Hazy');
    await choose(page, 'Not at all');
    // The caption names the button that is on screen.
    await expect(page.locator('.simulation-experience__caption')).toContainText('press Continue');
    await expect(page.locator('.simulation-experience__caption')).not.toContainText('Next');
    await next(page, 'look');

    await expectInsideBudget(page);
    await press(page, 'Look through the clear sheet');
    await expect(page.getByTestId('feedback')).toContainText('clearly');
    await press(page, 'Look through the frosted sheet');
    await expect(page.getByTestId('feedback')).toContainText('hazy');
    await press(page, 'Look through the red sheet');
    await expect(page.getByTestId('feedback')).toContainText('not at all');
    await next(page, 'torch');

    await expectInsideBudget(page);
    await press(page, 'Switch the torch on');
    await expect(lab(page)).toHaveAttribute('data-torch', 'on');
    await expect(page.getByTestId('feedback')).toContainText('90%');
    await expectInsideBudget(page);
    await press(page, 'Move the torch to the frosted sheet');
    await expect(page.getByTestId('feedback')).toContainText('45%');
    await expectInsideBudget(page);
    await press(page, 'Move the torch to the red sheet');
    await expect(page.getByTestId('feedback')).toContainText('0%');
    await expectInsideBudget(page);
    await press(page, 'Switch the torch off');
    await expect(lab(page)).toHaveAttribute('data-torch', 'off');
    await next(page, 'learn');

    // The three words are taught before the naming stage asks for them.
    await choose(page, 'Transparent');
    await expect(page.getByTestId('feedback')).toContainText('almost all light passes straight through');
    await choose(page, 'Translucent');
    await choose(page, 'Opaque');
    await next(page, 'name');

    await choose(page, 'Translucent');
    await expect(page.getByTestId('feedback')).toContainText('Try again');
    await choose(page, 'Transparent');
    await choose(page, 'Translucent');
    await choose(page, 'Opaque');
    await next(page, 'sort');

    await expectInsideBudget(page);
    for (const tray of ['Transparent tray', 'Translucent tray', 'Opaque tray', 'Opaque tray', 'Transparent tray']) {
      await choose(page, tray);
    }
    await next(page, 'quiz');

    await expectInsideBudget(page);
    await choose(page, 'Opaque');
    await expect(page.getByTestId('feedback')).toContainText('see through it clearly');
    await choose(page, 'Transparent');
    await choose(page, 'Translucent');
    await choose(page, 'A wooden block');
    await expect(page.getByTestId('completion')).toBeVisible({ timeout: 15_000 });

    // "Review final observation" clears the box so the finished lab can be seen; Continue brings it back.
    const review = page.getByRole('button', { name: 'Review final observation' });
    await review.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('completion')).toHaveCount(0);
    await expect(lab(page)).toHaveAttribute('data-stage', 'quiz');
    const back = page.getByRole('button', { name: 'Continue' });
    await back.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('completion')).toBeVisible();
  });

  test('records a look when the clear sheet is clicked', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await start(page);
    for (const label of ['Clearly', 'Hazy', 'Not at all']) {
      await page.getByTestId('interactive-choice').filter({ hasText: label }).first().click();
    }
    await page.getByRole('button', { name: 'Continue' }).click();
    await expect(lab(page)).toHaveAttribute('data-stage', 'look');
    await page.waitForTimeout(1_500);
    // The start view frames the clear sheet at the left of the three, over the toy car.
    await page.mouse.click(460, 420);
    await expect(page.getByTestId('feedback')).toContainText('Through the clear sheet');
  });

  test('keeps a wrongly sorted item out of the tray and gives a hint', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await start(page);
    const step = async (labels: string[], stage: string) => {
      for (const label of labels) await page.getByTestId('interactive-choice').filter({ hasText: label }).first().click();
      if (stage) {
        await page.getByRole('button', { name: 'Continue' }).click();
        await expect(lab(page)).toHaveAttribute('data-stage', stage);
      }
    };
    await step(['Clearly', 'Hazy', 'Not at all'], 'look');
    for (const sheet of ['clear', 'frosted', 'red']) {
      await page.getByRole('button', { name: `Look through the ${sheet} sheet`, exact: true }).click();
    }
    await page.getByRole('button', { name: 'Continue' }).click();
    await page.getByRole('button', { name: 'Switch the torch on', exact: true }).click();
    await page.getByRole('button', { name: 'Move the torch to the frosted sheet', exact: true }).click();
    await page.getByRole('button', { name: 'Move the torch to the red sheet', exact: true }).click();
    await page.getByRole('button', { name: 'Continue' }).click();
    await step(['Transparent', 'Translucent', 'Opaque'], 'name');
    await step(['Transparent', 'Translucent', 'Opaque'], 'sort');
    await page.getByTestId('interactive-choice').filter({ hasText: 'Opaque tray' }).first().click();
    await expect(page.getByTestId('feedback')).toContainText('Not that tray');
    await expect(page.getByRole('button', { name: 'Continue' })).toHaveCount(0);
  });
});

test('sends the old preview link to the chapter route', async ({ page }) => {
  await page.goto('/labs/transparency-lab');
  await expect(page).toHaveURL(/\/simulations\/c6-ch11-a01-transparency-translucency-and-opacity$/);
  await expect(page.getByRole('button', { name: /browser/i }).first()).toBeVisible({ timeout: 30_000 });
});
