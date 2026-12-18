import { expect, test, type Page } from '@playwright/test';

const ROUTE = '/simulations/c5-ch06-a01-the-storage-of-rainwater';
const BUDGET = { drawCalls: 120, triangles: 250_000 };

// Fixed camera and 1280x800 viewport.
const GUTTER_ON_SCREEN = { x: 448, y: 498 };
const ROOF_EDGE_1_ON_SCREEN = { x: 509, y: 266 };
const VALVE_ON_SCREEN = { x: 848, y: 310 };
const CHARCOAL_ON_SCREEN = { x: 506, y: 515 };
const BOTTOM_SOCKET_ON_SCREEN = { x: 906, y: 341 };

const mission = (page: Page) => page.getByTestId('rainwater-mission');
const prompt = (page: Page) => page.getByTestId('stage-cue');
const feedback = (page: Page) => page.getByTestId('feedback');
const continueButton = (page: Page) => page.getByRole('button', { name: 'Continue', exact: true });
const SCREENS = 'tmp/rainwater-fix-screens';

async function start(page: Page) {
  await page.goto(ROUTE);
  await page.getByRole('button', { name: 'Explore in browser' }).click();
  await expect(mission(page)).toHaveAttribute('data-ready', 'true', { timeout: 30_000 });
}

async function toRooftop(page: Page) {
  await page.getByRole('button', { name: 'Follow the raindrop' }).click();
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('button', { name: 'Collect and store it' }).click();
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(mission(page)).toHaveAttribute('data-stage', 'rooftop');
}

async function placeGutter(page: Page, number: number) {
  await page.getByRole('button', { name: `Pick up gutter ${number}` }).click();
  await page.getByRole('button', { name: `Place on roof edge ${number}` }).click();
}

async function expectInsideBudget(page: Page) {
  const root = mission(page);
  await expect(root).toHaveAttribute('data-render-draw-calls', /^[1-9]\d*$/, { timeout: 15_000 });
  await page.waitForTimeout(1_200);
  const drawCalls = Number(await root.getAttribute('data-render-draw-calls'));
  const triangles = Number(await root.getAttribute('data-render-triangles'));
  expect(drawCalls).toBeLessThanOrEqual(BUDGET.drawCalls);
  expect(triangles).toBeLessThanOrEqual(BUDGET.triangles);
}

test.describe('rainwater mission', () => {
  test.setTimeout(120_000);

  test('rooftop earns water only when every gutter is placed', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    await start(page);
    await toRooftop(page);
    const root = mission(page);

    await placeGutter(page, 1);
    await placeGutter(page, 2);
    await placeGutter(page, 3);
    await expect(root).toHaveAttribute('data-saved-litres', '0');
    await expect(root).toHaveAttribute('data-spilling', '1');
    await expect(continueButton(page)).toHaveCount(0);

    await placeGutter(page, 4);
    await expect(root).toHaveAttribute('data-saved-litres', '1250');
    await expect(root).toHaveAttribute('data-spilling', '0');
    await expect(page.getByText('1,250 / 10,000 L')).toBeVisible();
    await expect(continueButton(page)).toBeEnabled();
    await expectInsideBudget(page);
    expect(errors).toEqual([]);
  });

  test('carries a gutter from the table to the roof with the pointer', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await start(page);
    await toRooftop(page);
    const root = mission(page);
    await expect(root).toHaveAttribute('data-spilling', '4');
    await page.waitForTimeout(1_400);
    // Fixed camera and viewport: the nearest gutter on the table, then roof edge 1.
    await page.mouse.move(GUTTER_ON_SCREEN.x, GUTTER_ON_SCREEN.y);
    await page.mouse.down();
    await page.mouse.up();
    await expect(page.getByRole('button', { name: 'Place on roof edge 1' })).toBeEnabled();
    await page.mouse.move(ROOF_EDGE_1_ON_SCREEN.x, ROOF_EDGE_1_ON_SCREEN.y, { steps: 8 });
    await page.waitForTimeout(400);
    await page.mouse.down();
    await page.mouse.up();
    await expect(root).toHaveAttribute('data-spilling', '3');
    await expect(page.getByRole('button', { name: /Remove from roof edge 1/ })).toBeVisible();
  });

  test.describe('filter stage', () => {
    async function toFilter(page: Page) {
      await toRooftop(page);
      for (const number of [1, 2, 3, 4]) await placeGutter(page, number);
      await page.getByRole('button', { name: 'Continue' }).click();
      await expect(mission(page)).toHaveAttribute('data-stage', 'filter');
    }
    const placeLayer = async (page: Page, layer: string, socket: string) => {
      await page.getByRole('button', { name: `Pick up ${layer}` }).click();
      await page.getByRole('button', { name: `Place on ${socket} of filter` }).click();
    };

    test('stays dirty until the valve is open and the layers are right', async ({ page }) => {
      await start(page);
      await toFilter(page);
      const root = mission(page);
      await placeLayer(page, 'charcoal', 'bottom');
      await placeLayer(page, 'stones', 'middle');
      await placeLayer(page, 'sand', 'top');
      await expect(root).toHaveAttribute('data-water-clear', 'false');
      await expect(root).toHaveAttribute('data-saved-litres', '1250');
      await expect(continueButton(page)).toHaveCount(0);

      await page.getByRole('button', { name: 'Open the first-flush valve' }).click();
      await expect(feedback(page)).toHaveAttribute('data-tone', 'error');
      await expect(feedback(page)).toContainText('still cloudy');
      await page.getByRole('button', { name: 'Remove from top of filter' }).click();
      await page.getByRole('button', { name: 'Remove from middle of filter' }).click();
      await placeLayer(page, 'sand', 'middle');
      await placeLayer(page, 'stones', 'top');
      await expect(root).toHaveAttribute('data-water-clear', 'true');
      await expect(root).toHaveAttribute('data-saved-litres', '2500');
      await expect(continueButton(page)).toBeEnabled();
      await expectInsideBudget(page);
    });

    test('opens the valve and places a layer with the pointer', async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 800 });
      await start(page);
      await toFilter(page);
      await page.waitForTimeout(1_400);
      const root = mission(page);
      await page.mouse.click(VALVE_ON_SCREEN.x, VALVE_ON_SCREEN.y);
      await expect(root).toHaveAttribute('data-first-flush', 'true');
      await page.mouse.click(CHARCOAL_ON_SCREEN.x, CHARCOAL_ON_SCREEN.y);
      await expect(page.getByRole('button', { name: 'Place on bottom of filter' })).toBeEnabled();
      await page.mouse.move(BOTTOM_SOCKET_ON_SCREEN.x, BOTTOM_SOCKET_ON_SCREEN.y, { steps: 8 });
      await page.waitForTimeout(400);
      await page.mouse.click(BOTTOM_SOCKET_ON_SCREEN.x, BOTTOM_SOCKET_ON_SCREEN.y);
      await expect(page.getByRole('button', { name: 'Remove from bottom of filter' })).toBeVisible();
    });
  });

  async function pressPieces(page: Page, pairs: [string, string][]) {
    for (const [piece, socket] of pairs) {
      await page.getByRole('button', { name: `Pick up ${piece}`, exact: true }).click();
      await page.getByRole('button', { name: `Place on ${socket}`, exact: true }).click();
    }
  }
  async function toStage(page: Page, stage: 'school' | 'recharge' | 'storm') {
    await toRooftop(page);
    const root = mission(page);
    const next = () => page.getByRole('button', { name: 'Continue' }).click();
    await pressPieces(page, [1, 2, 3, 4].map(n => [`gutter ${n}`, `roof edge ${n}`]));
    await next();
    await page.getByRole('button', { name: 'Open the first-flush valve' }).click();
    await pressPieces(page, [
      ['charcoal', 'bottom of filter'],
      ['sand', 'middle of filter'],
      ['stones', 'top of filter'],
    ]);
    await next();
    await expect(root).toHaveAttribute('data-stage', 'school');
    if (stage === 'school') return;
    await pressPieces(page, [
      ['school gutter', 'school roof edge'],
      ['school pipe', 'pipe run'],
      ['tank cover', 'big tank'],
    ]);
    await next();
    await expect(root).toHaveAttribute('data-stage', 'recharge');
    if (stage === 'recharge') return;
    await pressPieces(page, [
      ['large stones', 'bottom of pit'],
      ['small stones', 'middle of pit'],
      ['sand', 'top of pit'],
    ]);
    await next();
    await expect(root).toHaveAttribute('data-stage', 'storm');
  }

  test('school refuses swapped parts in red and reaches 5,000 L', async ({ page }) => {
    await start(page);
    await toStage(page, 'school');
    const root = mission(page);
    await pressPieces(page, [['school pipe', 'school roof edge']]);
    // The pipe cannot sit on the roof edge, so it never sticks up into the sky.
    await expect(page.getByRole('button', { name: 'Place on school roof edge' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Holding school pipe' })).toBeVisible();
    await expect(feedback(page)).toHaveAttribute('data-tone', 'error');
    await expect(feedback(page)).toContainText('pipe does not fit on the roof edge');
    const colour = await feedback(page).evaluate(element => getComputedStyle(element).color);
    expect(colour).toBe('rgb(255, 179, 186)');
    await page.getByRole('button', { name: 'Place on pipe run', exact: true }).click();
    await pressPieces(page, [
      ['school gutter', 'school roof edge'],
      ['tank cover', 'big tank'],
    ]);
    await expect(root).toHaveAttribute('data-saved-litres', '5000');
    await expectInsideBudget(page);
  });

  test('recharge explains a wrong order and reaches 6,500 L', async ({ page }) => {
    await start(page);
    await toStage(page, 'recharge');
    const root = mission(page);
    await pressPieces(page, [
      ['sand', 'bottom of pit'],
      ['small stones', 'middle of pit'],
      ['large stones', 'top of pit'],
    ]);
    await expect(root).toHaveAttribute('data-saved-litres', '5000');
    await expect(feedback(page)).toContainText('large stones at the bottom');
    // A lower layer cannot be pulled out from under the others.
    await page.getByRole('button', { name: 'Remove from bottom of pit' }).click();
    await expect(feedback(page)).toContainText('top layer first');
    await expect(page.getByRole('button', { name: 'Remove from bottom of pit' })).toBeVisible();
    await page.getByRole('button', { name: 'Remove from top of pit' }).click();
    await page.getByRole('button', { name: 'Remove from middle of pit' }).click();
    await page.getByRole('button', { name: 'Remove from bottom of pit' }).click();
    await pressPieces(page, [
      ['large stones', 'bottom of pit'],
      ['small stones', 'middle of pit'],
      ['sand', 'top of pit'],
    ]);
    await expect(root).toHaveAttribute('data-saved-litres', '6500');
    await expectInsideBudget(page);
  });

  test.describe('storm', () => {
    test('routes by keyboard and pauses without losing time when hidden', async ({ page }) => {
      await start(page);
      await toStage(page, 'storm');
      const root = mission(page);
      await expect(page.getByRole('button', { name: /Start the storm/ })).toBeVisible();
      await expect(continueButton(page)).toHaveCount(0);
      await page.getByRole('button', { name: /Start the storm/ }).click();
      await expect(root).toHaveAttribute('data-storm-active', 'houseTank');
      await page.keyboard.press('2');
      await expect(root).toHaveAttribute('data-storm-active', 'schoolTank');
      await page.getByRole('button', { name: /Village pond/ }).click();
      await expect(root).toHaveAttribute('data-storm-active', 'pond');
      await expectInsideBudget(page);

      const setHidden = (hidden: boolean) =>
        page.evaluate(value => {
          Object.defineProperty(document, 'hidden', { configurable: true, get: () => value });
          document.dispatchEvent(new Event('visibilitychange'));
        }, hidden);
      await setHidden(true);
      await expect(root).toHaveAttribute('data-storm-paused', 'true');
      const held = await root.getAttribute('data-storm-elapsed');
      await page.waitForTimeout(1_200);
      await expect(root).toHaveAttribute('data-storm-elapsed', held!);
      await setHidden(false);
      await expect(root).toHaveAttribute('data-storm-paused', 'false');
      await expect
        .poll(async () => Number(await root.getAttribute('data-storm-elapsed')))
        .toBeGreaterThan(Number(held));
      const after = Number(await root.getAttribute('data-storm-elapsed'));
      expect(after).toBeLessThan(Number(held) + 10);
    });

    test('finishes with the real routed litres and offers a replay', async ({ page }) => {
      test.setTimeout(400_000);
      await start(page);
      await toStage(page, 'storm');
      await page.getByRole('button', { name: /Start the storm/ }).click();
      const again = page.getByRole('button', { name: 'Play the storm again' });
      await expect(again).toBeVisible({ timeout: 300_000 });
      const saved = Number(await mission(page).getAttribute('data-saved-litres'));
      expect(saved).toBeGreaterThan(6500);
      expect(saved).toBeLessThanOrEqual(7300);
      await expect(continueButton(page)).toBeEnabled();
      await expect(prompt(page)).not.toContainText('every drop');
    });
  });

  test.describe('story stages', () => {
    test('counts the lost rain up to 10,000 L while saved stays at 0', async ({ page }) => {
      await start(page);
      await page.getByRole('button', { name: 'Follow the raindrop' }).click();
      await expect(mission(page)).toHaveAttribute('data-lost-litres', '10000', { timeout: 30_000 });
      await expect(mission(page)).toHaveAttribute('data-saved-litres', '0');
      await expect(page.getByText('Lost to the drain')).toBeVisible();
    });
  });

  test('can be finished with only a keyboard and reduced motion', async ({ page }) => {
    test.setTimeout(560_000);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(ROUTE);
    const press = async (name: string | RegExp) => {
      const button = page.getByRole('button', { name, exact: typeof name === 'string' });
      await button.focus();
      await page.keyboard.press('Enter');
    };
    const root = mission(page);
    const caption = async () => {
      await expect(prompt(page)).not.toBeEmpty();
      await expect(page.locator('.simulation-experience__caption')).not.toBeEmpty();
    };
    const put = async (pairs: [string, string][]) => {
      for (const [piece, socket] of pairs) {
        await press(`Pick up ${piece}`);
        await press(`Place on ${socket}`);
      }
    };
    await press('Explore in browser');
    await expect(root).toHaveAttribute('data-ready', 'true', { timeout: 30_000 });
    await caption();
    await page.waitForTimeout(1_200);
    await page.screenshot({ path: `${SCREENS}/pixi-01-rainy.png` });
    await press('Follow the raindrop');
    await expect(root).toHaveAttribute('data-lost-litres', '10000');
    await press('Continue');
    await caption();
    await page.waitForTimeout(1_200);
    await page.screenshot({ path: `${SCREENS}/pixi-02-drought.png` });
    await press('Collect and store it');
    await press('Continue');
    await caption();
    await page.waitForTimeout(1_200);
    await page.screenshot({ path: `${SCREENS}/pixi-03-rooftop.png` });
    await put([1, 2, 3, 4].map(n => [`gutter ${n}`, `roof edge ${n}`] as [string, string]));
    await press('Continue');
    await caption();
    await page.waitForTimeout(1_200);
    await page.screenshot({ path: `${SCREENS}/pixi-04-filter.png` });
    await press('Open the first-flush valve');
    await put([
      ['charcoal', 'bottom of filter'],
      ['sand', 'middle of filter'],
      ['stones', 'top of filter'],
    ]);
    await press('Continue');
    await caption();
    await page.waitForTimeout(1_200);
    await page.screenshot({ path: `${SCREENS}/pixi-05-school.png` });
    await put([
      ['school gutter', 'school roof edge'],
      ['school pipe', 'pipe run'],
      ['tank cover', 'big tank'],
    ]);
    await press('Continue');
    await caption();
    await page.waitForTimeout(1_200);
    await page.screenshot({ path: `${SCREENS}/pixi-06-recharge.png` });
    await put([
      ['large stones', 'bottom of pit'],
      ['small stones', 'middle of pit'],
      ['sand', 'top of pit'],
    ]);
    await press('Continue');
    await caption();
    await page.waitForTimeout(1_200);
    await page.screenshot({ path: `${SCREENS}/pixi-08-summer.png` });
    await press('Start at a slower pace');
    await page.waitForTimeout(2_000);
    await page.screenshot({ path: `${SCREENS}/pixi-07-storm.png` });
    const again = page.getByRole('button', { name: 'Play the storm again' });
    const keys = ['1', '2', '3', '4'];
    let turn = 0;
    while (!(await again.isVisible())) {
      if ((await root.getAttribute('data-storm-blocked')) === 'true') await page.keyboard.press('b');
      await page.keyboard.press(keys[Math.floor(turn / 8) % 4]!);
      turn += 1;
      await page.waitForTimeout(1_000);
    }
    expect(Number(await root.getAttribute('data-saved-litres'))).toBeGreaterThan(6500);
    await press('Continue');
    await caption();
    await expect(root).toHaveAttribute('data-stage', 'summer');
    // Step 8: the saved total and the tank water agree, and the split is explained.
    const saved = Number(await root.getAttribute('data-saved-litres'));
    const stored = Number(await root.getAttribute('data-stored-litres'));
    expect(Number(await root.getAttribute('data-recharged-litres'))).toBe(1500);
    expect(saved - stored).toBe(1500);
    await expect(page.getByTestId('saved-split')).toContainText('1,500 L into the ground');
    await expect(prompt(page)).toContainText(`You saved ${saved.toLocaleString('en-US')} litres`);
    await expect(prompt(page)).toContainText('soaked into the ground');
    await press('Drink it');
    await expect(feedback(page)).toContainText('treatment and testing');
    await expect(feedback(page)).toHaveAttribute('data-tone', 'error');
    const targets = [/Water the garden/, /Water the animals/, /Use for cleaning/];
    const next = page.getByRole('button', { name: 'Continue' });
    await page.screenshot({ path: `${SCREENS}/shell-08-summer.png` });
    for (let i = 0; i < 40 && !(await next.isVisible()); i += 1) await press(targets[i % 3]!);
    await press('Continue');
    // The completion box replaces the lesson panel here; the caption still shows Pixi's line.
    await expect(page.locator('.simulation-experience__caption')).not.toBeEmpty();
    await expect(root).toHaveAttribute('data-stage', 'finale');
    // The shared completion box, which can be cleared to look at the finished village.
    await expect(page.getByTestId('completion')).toContainText('Rainwater Guardian');
    await expect(page.getByTestId('completion')).toContainText('soaked into the ground');
    await page.screenshot({ path: `${SCREENS}/shell-09-finale.png` });
    await press('Look at your village');
    await expect(page.getByTestId('completion')).toHaveCount(0);
    await expect(root).toHaveAttribute('data-stage', 'finale');
    await page.screenshot({ path: `${SCREENS}/shell-09b-village.png` });
    await press('Continue');
    await expect(page.getByTestId('completion')).toBeVisible();
    await expect(page.getByRole('button', { name: /Replay the storm/ })).toBeVisible();
    await press('↻ Play again from Step 1');
    await expect(root).toHaveAttribute('data-stage', 'rainy-day');
    await expect(root).toHaveAttribute('data-saved-litres', '0');
    await expect(page.getByRole('button', { name: 'Follow the raindrop' })).toBeEnabled();
  });

  test('no button completes the rooftop without placing the pieces', async ({ page }) => {
    await start(page);
    await toRooftop(page);
    const labels = await page.getByRole('button').allInnerTexts();
    for (const label of labels) {
      expect(label).not.toMatch(/install|complete|finish|skip/i);
    }
    await page.getByRole('button', { name: 'Continue' }).click({ force: true, timeout: 2_000 }).catch(() => undefined);
    await expect(mission(page)).toHaveAttribute('data-stage', 'rooftop');
  });

  test('stays playable when the models cannot load', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/models/rainwater/*.glb', route => route.abort());
    await start(page);
    await toRooftop(page);
    for (const number of [1, 2, 3, 4]) await placeGutter(page, number);
    await expect(mission(page)).toHaveAttribute('data-saved-litres', '1250');
    expect(errors).toEqual([]);
  });

  test('explains a wrong drought choice', async ({ page }) => {
    await start(page);
    await page.getByRole('button', { name: 'Follow the raindrop' }).click();
    await page.getByRole('button', { name: 'Continue' }).click();
    await page.getByRole('button', { name: 'Let it enter the drains' }).click();
    await expect(feedback(page)).toContainText('drain');
    await expect(feedback(page)).toHaveAttribute('data-tone', 'error');
    await expect(continueButton(page)).toHaveCount(0);
  });

  test('shows Pixi\'s words as captions, with mute, volume and captions controls', async ({ page }) => {
    await start(page);
    const caption = page.locator('.simulation-experience__caption');
    await expect(caption).toContainText('Hi, I am Pixi');
    await expect(caption).toContainText('Follow a raindrop');
    await page.getByRole('button', { name: 'Follow the raindrop' }).click();
    await expect(caption).toContainText('Off the roof, down the road');

    await page.getByRole('button', { name: /Mute/ }).click();
    await expect(page.getByRole('button', { name: /Turn sound on/ })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('slider', { name: 'Volume' })).toHaveValue('0');
    await page.getByRole('slider', { name: 'Volume' }).focus();
    await page.keyboard.press('ArrowRight', { delay: 20 });
    for (let step = 1; step < 8; step += 1) await page.keyboard.press('ArrowRight');
    await expect(page.getByRole('slider', { name: 'Volume' })).toHaveValue('40');
    await expect(page.getByRole('button', { name: /Sound on/ })).toBeVisible();
    await page.getByRole('button', { name: /Hide captions/ }).click();
    await expect(caption).toHaveCount(0);
    const stored = await page.evaluate(() => localStorage.getItem('xr-school:lesson-audio'));
    expect(JSON.parse(stored!)).toEqual({ volume: 0.4, muted: false, captions: false });
    await page.getByRole('button', { name: /Show captions/ }).click();
    await expect(caption).toBeVisible();
  });

  test('keeps every button in place while gutters go on and pieces are placed', async ({ page }) => {
    await start(page);
    await toRooftop(page);
    const boxes = () =>
      page.locator('.simulation-experience__mission-dock button, .rainwater-action-tray button').evaluateAll(buttons =>
        buttons.map(button => {
          const { x, y, width, height } = button.getBoundingClientRect();
          return [Math.round(x), Math.round(y), Math.round(width), Math.round(height)].join(',');
        }),
      );
    const before = await boxes();
    await placeGutter(page, 1);
    await page.getByRole('button', { name: 'Pick up gutter 3' }).click();
    expect(await boxes()).toEqual(before);
    await page.getByRole('button', { name: 'Place on roof edge 3' }).click();
    expect(await boxes()).toEqual(before);
  });

  test('restarts from Step 1 after asking, from any step', async ({ page }) => {
    await start(page);
    await toRooftop(page);
    await placeGutter(page, 1);
    await page.getByRole('button', { name: 'Restart', exact: true }).click();
    await page.getByRole('button', { name: 'Cancel' }).click();
    await expect(mission(page)).toHaveAttribute('data-stage', 'rooftop');
    await page.getByRole('button', { name: 'Restart', exact: true }).click();
    await page.getByRole('button', { name: 'Yes, start again' }).click();
    await expect(mission(page)).toHaveAttribute('data-stage', 'rainy-day');
    await expect(page.getByRole('button', { name: 'Follow the raindrop' })).toBeEnabled();
    await toRooftop(page);
    await expect(page.getByRole('button', { name: 'Pick up gutter 1' })).toBeEnabled();
    await expect(mission(page)).toHaveAttribute('data-spilling', '4');
  });

  test('starts from the shared launch screen and points the yellow arrow at the next piece', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(ROUTE);
    await expect(page.getByTestId('simulation-launch')).toBeVisible();
    await page.getByTestId('simulation-launch').click();
    await expect(mission(page)).toHaveAttribute('data-ready', 'true', { timeout: 30_000 });
    await toRooftop(page);
    const root = mission(page);
    await expect(root).toHaveAttribute('data-guide', 'gutter-1');
    await expect(page.getByText('Look for the yellow arrow')).toBeVisible();
    await page.waitForTimeout(1_400);
    await page.screenshot({ path: `${SCREENS}/shell-03-rooftop-arrow.png` });
    await page.getByRole('button', { name: 'Pick up gutter 1' }).click();
    await expect(root).toHaveAttribute('data-guide', 'gutter-socket-1');
    await page.getByRole('button', { name: 'Place on roof edge 1' }).click();
    await expect(root).toHaveAttribute('data-guide', 'gutter-2');
  });
});
