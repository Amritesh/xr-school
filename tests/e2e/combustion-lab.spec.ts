import { expect, test, type Page } from '@playwright/test';

const ROUTE = '/simulations/c8-ch06-a01-combustion-and-ignition-temperature';
const BUDGET = { drawCalls: 120, triangles: 250_000 };

const lab = (page: Page) => page.getByTestId('combustion-lab');

async function start(page: Page) {
  await page.goto(ROUTE);
  await page.getByRole('button', { name: /browser/i }).first().click();
  await expect(lab(page)).toHaveAttribute('data-ready', 'true', { timeout: 90_000 });
}

const measured: Record<string, { drawCalls: number; triangles: number }> = {};
async function expectInsideBudget(page: Page) {
  await expect(lab(page)).toHaveAttribute('data-render-draw-calls', /^[1-9]\d*$/, { timeout: 30_000 });
  await page.waitForTimeout(2_200);
  const drawCalls = Number(await lab(page).getAttribute('data-render-draw-calls'));
  const triangles = Number(await lab(page).getAttribute('data-render-triangles'));
  measured[(await lab(page).getAttribute('data-scene')) ?? '?'] = { drawCalls, triangles };
  expect(drawCalls).toBeLessThanOrEqual(BUDGET.drawCalls);
  expect(triangles).toBeLessThanOrEqual(BUDGET.triangles);
}

/** Keyboard only: focus a control and press Enter. */
async function press(page: Page, name: string) {
  const button = page.getByLabel('Combustion lab actions').getByRole('button', { name, exact: true });
  await button.focus();
  await page.keyboard.press('Enter');
}
async function choose(page: Page, label: string) {
  const choice = page.getByTestId('interactive-choice').filter({ hasText: label }).first();
  await choice.focus();
  await page.keyboard.press('Enter');
}
async function next(page: Page, scene: string) {
  const button = page.getByRole('button', { name: 'Continue' });
  await expect(button).toBeVisible({ timeout: 30_000 });
  await button.focus();
  await page.keyboard.press('Enter');
  await expect(lab(page)).toHaveAttribute('data-scene', scene);
}

test.describe('combustion lab', () => {
  test.setTimeout(480_000);

  test('the old preview link opens the lab at its Class 8 Chapter 6 address', async ({ page }) => {
    await page.goto('/labs/combustion-lab');
    await expect(page).toHaveURL(new RegExp(`${ROUTE}$`));
    await expect(page.getByRole('button', { name: /browser/i }).first()).toBeVisible();
  });

  test('removes a fire-triangle token with the pointer and the flame goes out', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await start(page);
    await press(page, 'Show me');
    await next(page, 'triangle');
    await expect(lab(page)).toHaveAttribute('data-triangle-flame', 'on');
    await page.waitForTimeout(1_500);
    // Fixed camera and viewport: the fuel token, dragged down and towards the learner, out of the triangle.
    const box = (await page.locator('.combustion-lab-world-mount canvas').boundingBox())!;
    const fuel = { x: box.x + box.width * FUEL_TOKEN.x, y: box.y + box.height * FUEL_TOKEN.y };
    await page.mouse.move(fuel.x, fuel.y);
    await page.mouse.down();
    await page.mouse.move(fuel.x + box.width * 0.12, fuel.y + box.height * 0.25, { steps: 14 });
    await page.mouse.up();
    await expect(lab(page)).toHaveAttribute('data-triangle-flame', 'off');
    await expect(page.locator('.simulation-experience__caption')).toContainText('went out');
  });

  test('can be finished with only a keyboard and reduced motion, inside the budget', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await start(page);

    await expectInsideBudget(page);
    await expect(page.getByRole('button', { name: 'Continue' })).toHaveCount(0);
    // The path panel says where the learner is and what to do first.
    const path = page.getByRole('navigation', { name: 'Chapter steps' });
    await expect(path).toContainText('station 1 of 7');
    await expect(path.getByRole('status')).toContainText('Find the fuel');
    await press(page, 'Select the wax (fuel)');
    await expect(lab(page)).toHaveAttribute('data-guide-step', '1');
    await press(page, 'Select the air vents (oxygen)');
    await press(page, 'Select the flame (heat)');
    // A finished station names the next one, with one button to go there.
    const go = page.getByTestId('next-station');
    await expect(go).toContainText('Go to station 2: Fire triangle');
    await go.focus();
    await page.keyboard.press('Enter');
    await expect(lab(page)).toHaveAttribute('data-scene', 'triangle');
    await expect(path).toContainText('station 2 of 7');
    // The next thing to press is marked in the tray.
    await expect(page.locator('.combustion-lab-action-tray button.is-next')).toHaveText('Remove the fuel token');

    await expectInsideBudget(page);
    await press(page, 'Remove the fuel token');
    await expect(lab(page)).toHaveAttribute('data-triangle-flame', 'off');
    await press(page, 'Put the tokens back');
    await expect(lab(page)).toHaveAttribute('data-triangle-flame', 'on');
    await press(page, 'Show me');
    await next(page, 'zones');

    await expectInsideBudget(page);
    await press(page, 'Look at the inner zone');
    await press(page, 'Look at the middle zone');
    await press(page, 'Look at the outer zone');
    await choose(page, 'Inner zone');
    await expect(page.getByTestId('feedback')).toContainText('oxygen');
    await choose(page, 'Outer zone');
    await choose(page, 'Middle zone');
    await next(page, 'types');

    await expectInsideBudget(page);
    await choose(page, 'Yellow flame display');
    await expect(page.getByTestId('feedback')).toContainText('air holes');
    await choose(page, 'Blue flame display');
    await choose(page, 'Show what each flame makes');
    await next(page, 'uses');

    await expectInsideBudget(page);
    for (const [exhibit, purpose] of [
      ['Select the gas stove', 'Cook food'],
      ['Select the engine', 'Move vehicles'],
      ['Select the boiler', 'Keep rooms warm'],
      ['Select the power station', 'Make electricity'],
    ] as const) {
      await press(page, exhibit);
      await choose(page, purpose);
    }
    await next(page, 'safety');

    await expectInsideBudget(page);
    await choose(page, 'Try to put it out yourself');
    await expect(page.getByTestId('feedback')).toContainText('Do not fight a fire yourself');
    await choose(page, 'Move away and tell an adult');
    await choose(page, 'Walk calmly to the exit with your class');
    await choose(page, 'Get to a safe place and call emergency services');
    await next(page, 'quiz');

    await expectInsideBudget(page);
    for (const answer of ['Fuel, oxygen and heat', 'Outer non-luminous zone', 'Middle zone', 'Carbon monoxide',
      'Move away and alert an adult']) {
      await choose(page, answer);
    }
    await expect(page.getByText('You solved the mystery of the dancing flame')).toBeVisible();
    console.log('combustion lab budget per scene', JSON.stringify(measured));
    // The chapter can be closed.
    const finish = page.getByRole('button', { name: 'Finish chapter' });
    await finish.focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/simulations#chapter-cbse-c8-combustion-and-flame$/);
    await expect(page.locator('#chapter-cbse-c8-combustion-and-flame')).toContainText('Combustion and Flame');
  });
});

/** Fuel token centre as a fraction of the canvas in the triangle framing at 1280 x 800 (CAM_S2 focus). */
const FUEL_TOKEN = { x: 0.57, y: 0.62 };
