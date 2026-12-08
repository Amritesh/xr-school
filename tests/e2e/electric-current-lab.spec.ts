import { expect, test, type Page } from '@playwright/test';

const ROUTE = '/simulations/c6-ch12-a01-electricity-and-circuits';
const BUDGET = { drawCalls: 120, triangles: 250_000 };

const lab = (page: Page) => page.getByTestId('electric-lab');

async function start(page: Page) {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(ROUTE);
  await page.getByRole('button', { name: /browser/i }).first().click();
  await expect(lab(page)).toHaveAttribute('data-ready', 'true', { timeout: 90_000 });
}

/** Keyboard only: focus a tray button and press Enter. */
async function press(page: Page, name: string) {
  const button = page.getByLabel('Electric lab actions').getByRole('button', { name, exact: true });
  await button.focus();
  await page.keyboard.press('Enter');
}
async function choose(page: Page, label: string) {
  const choice = page.getByTestId('interactive-choice').filter({ hasText: label }).first();
  await choice.focus();
  await page.keyboard.press('Enter');
}
async function nextStation(page: Page, scene: string) {
  const go = page.getByTestId('next-station');
  await expect(go).toBeVisible({ timeout: 30_000 });
  await go.focus();
  await page.keyboard.press('Enter');
  await expect(lab(page)).toHaveAttribute('data-scene', scene);
}
async function expectInsideBudget(page: Page) {
  await expect(lab(page)).toHaveAttribute('data-render-draw-calls', /^[1-9]\d*$/, { timeout: 30_000 });
  await page.waitForTimeout(2_200);
  const drawCalls = Number(await lab(page).getAttribute('data-render-draw-calls'));
  const triangles = Number(await lab(page).getAttribute('data-render-triangles'));
  console.log(`electric lab budget @ ${await lab(page).getAttribute('data-scene')}`, drawCalls, triangles);
  expect(drawCalls).toBeLessThanOrEqual(BUDGET.drawCalls);
  expect(triangles).toBeLessThanOrEqual(BUDGET.triangles);
}

test.describe('electric current lab', () => {
  test.setTimeout(300_000);

  test('the old preview link opens the lab at its Class 6 Chapter 12 address', async ({ page }) => {
    await page.goto('/labs/electric-current-lab');
    await expect(page).toHaveURL(new RegExp(`${ROUTE}$`), { timeout: 60_000 });
    await expect(page.getByRole('button', { name: /browser/i }).first()).toBeVisible();
  });

  test('launches, shows Pixi caption for station 1', async ({ page }) => {
    await start(page);
    await expect(lab(page)).toHaveAttribute('data-scene', 'current');
    await expect(page.locator('.simulation-experience__caption')).toContainText('Welcome to the electricity lab');
    const path = page.getByRole('navigation', { name: 'Chapter steps' });
    await expect(path).toContainText('station 1 of 7');
    await expect(path.getByRole('status')).toContainText('Switch on the big cell');
  });

  test('station 2: the coach names one step at a time, with a reason, until the bulb lights and goes out', async ({ page }) => {
    await start(page);
    await press(page, 'Show me');
    await nextStation(page, 'build');
    await expect(lab(page)).toHaveAttribute('data-bulb-lit', 'off');
    const coach = page.getByTestId('build-coach');
    // No list of every wire/post combination: one step, its reason, and the button that does it.
    await expect(coach.getByRole('button', { name: /^Pick up wire|^Join to/ })).toHaveCount(0);
    await expect(coach.locator('strong')).toHaveText('Put the battery on the board');
    await expect(coach).toContainText('push');
    for (const part of ['battery', 'switch', 'bulb']) await press(page, `Put the ${part} on the board`);
    const wiring = [
      ['red', 1, 'A0', 'the + post on the battery'], ['red', 2, 'A1', 'post A on the switch'],
      ['blue', 1, 'B0', 'post B on the switch'], ['blue', 2, 'B1', 'post A on the bulb'],
      ['black', 1, 'C0', 'post B on the bulb'], ['black', 2, 'C1', 'the − post on the battery'],
    ] as const;
    for (const [colour, end, held, post] of wiring) {
      await press(page, `Pick up the ${colour} wire at end ${end}`);
      await expect(lab(page)).toHaveAttribute('data-held', held);
      await expect(coach.getByRole('button', { name: 'Put it back' })).toBeVisible();
      await press(page, `Join it to ${post}`);
      await expect(lab(page)).toHaveAttribute('data-held', '');
    }
    await expect(lab(page)).toHaveAttribute('data-flow', 'stopped');
    await press(page, 'Close the switch');
    await expect(lab(page)).toHaveAttribute('data-bulb-lit', 'on');
    await expect(lab(page)).toHaveAttribute('data-flow', 'moving');
    await press(page, 'Now open the switch');
    await expect(lab(page)).toHaveAttribute('data-bulb-lit', 'off');
    await expect(lab(page)).toHaveAttribute('data-flow', 'stopped');
    await expect(page.getByTestId('next-station')).toContainText('Go to station 3');
  });

  test('Show me completes station 3', async ({ page }) => {
    await start(page);
    await press(page, 'Show me');
    await nextStation(page, 'build');
    await press(page, 'Show me');
    await nextStation(page, 'materials');
    // Every tray button says something different (the tester and the sample in it once shared a label).
    const labels = await page.getByLabel('Electric lab actions').getByRole('button').allTextContents();
    expect(new Set(labels).size).toBe(labels.length);
    await expect(page.getByLabel('Electric lab actions').getByRole('button', { name: 'Empty the tester' })).toBeVisible();
    await press(page, 'Show me');
    await expect(page.getByTestId('next-station')).toContainText('Go to station 4');
  });

  test('station 4: fix the torch, one fault at a time, with a reason for each', async ({ page }) => {
    await start(page);
    for (const scene of ['build', 'materials', 'torch']) {
      await press(page, 'Show me');
      await nextStation(page, scene);
    }
    const coach = page.getByTestId('torch-coach');
    const step = coach.getByTestId('coach-step');
    const rounds = [
      { wrong: 'look-bulb', right: 'look-cells', fix: 'Put in a fresh cell' },
      { wrong: 'look-cells', right: 'look-strip', fix: 'Press the strip back' },
      { wrong: 'look-button', right: 'look-bulb', fix: 'Fit a new bulb' },
    ] as const;
    for (const [i, round] of rounds.entries()) {
      await expect(step).toHaveText('Press the torch button');
      await step.click();
      await expect(lab(page)).toHaveAttribute('data-bulb-lit', 'off');
      await coach.getByTestId(round.wrong).click();
      await expect(page.getByTestId('feedback').first()).toContainText(i === 0 ? 'No beads move at all' : 'Look where the beads stop.');
      await coach.getByTestId(round.right).click();
      await expect(step).toHaveText(round.fix);
      await expect(coach.locator('.electric-lab-coach__why')).not.toBeEmpty();
      await step.click();
      await expect(step).toHaveText('Press the button again');
      await step.click();
      await expect(lab(page)).toHaveAttribute('data-bulb-lit', 'on');
      await expect(lab(page)).toHaveAttribute('data-flow', 'moving');
      if (i < rounds.length - 1) {
        await expect(step).toHaveText('Next torch');
        await step.click();
      }
    }
    await expect(page.getByTestId('next-station')).toContainText('Go to station 5');
  });

  test('restart returns to station 1', async ({ page }) => {
    await start(page);
    await press(page, 'Show me');
    await nextStation(page, 'build');
    await page.getByRole('button', { name: 'Restart', exact: true }).click();
    await expect(lab(page)).toHaveAttribute('data-scene', 'current');
    await expect(lab(page)).toHaveAttribute('data-guide-step', '0');
  });

  test('finishing reaches the chapter link', async ({ page }) => {
    await start(page);
    for (const scene of ['build', 'materials', 'torch', 'uses', 'safety', 'quiz']) {
      await press(page, 'Show me');
      await nextStation(page, scene);
    }
    for (const answer of ['The flow of electric charge', 'There must be a complete path', 'Conductors: copper, steel',
      'The cell is flat or a contact is loose', 'Stay away and tell a trusted adult']) {
      await choose(page, answer);
    }
    const finish = page.getByRole('button', { name: 'Finish chapter' });
    await expect(finish).toBeVisible();
    await finish.focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/simulations#chapter-cbse-c6-electricity-and-circuits$/, { timeout: 60_000 });
    await expect(page.locator('#chapter-cbse-c6-electricity-and-circuits')).toContainText('Electricity and Circuits');
  });

  test('render stats stay at or under 120 draws and 250000 triangles with every station loaded', async ({ page }) => {
    await start(page);
    await expectInsideBudget(page);
    await press(page, 'Show me');
    await nextStation(page, 'build');
    await press(page, 'Show me');
    await expect(page.getByTestId('next-station')).toBeVisible();
    await press(page, 'Flip the switch');
    await expect(lab(page)).toHaveAttribute('data-flow', 'moving');
    await expectInsideBudget(page);
  });
});
