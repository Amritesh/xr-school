import { expect, test, type Page } from '@playwright/test';

const ROUTE = '/simulations/c5-ch06-a01-the-storage-of-rainwater';
const BUDGET = { drawCalls: 120, triangles: 250_000 };

const mission = (page: Page) => page.getByTestId('rainwater-mission');
const prompt = (page: Page) => page.getByTestId('stage-cue');
const feedback = (page: Page) => page.getByTestId('feedback');
const host = (page: Page) => page.locator('[data-tone][data-spot=host]');
const continueButton = (page: Page) => page.getByRole('button', { name: 'Go on', exact: true });
/** Go on is always there, so that no button moves; it works once the step is done. */
const cannotGoOn = (page: Page) => expect(continueButton(page)).toBeDisabled();
/** Where a thing is on the screen now. */
const seen = async (page: Page, id: string) => {
  const at = await page.evaluate(name => (window as never as { rainwaterTest: { at(id: string): number[] | null } }).rainwaterTest.at(name), id);
  expect(at, `${id} is in view`).not.toBeNull();
  return at as [number, number];
};
const settled = (page: Page) => expect.poll(() => page.evaluate(() => (window as never as { rainwaterTest: { settled(): boolean } }).rainwaterTest.settled())).toBe(true);
const SCREENS = 'tmp/rainwater-fix-screens';

async function start(page: Page) {
  await page.goto(ROUTE);
  await page.getByRole('button', { name: 'Explore in browser' }).click();
  await expect(mission(page)).toHaveAttribute('data-ready', 'true', { timeout: 30_000 });
}

async function toRooftop(page: Page) {
  await page.getByRole('button', { name: 'Follow the raindrop' }).click();
  await page.getByRole('button', { name: 'Go on', exact: true }).click();
  await page.getByRole('button', { name: 'Collect and store it' }).click();
  await page.getByRole('button', { name: 'Go on', exact: true }).click();
  await expect(mission(page)).toHaveAttribute('data-stage', 'rooftop');
}

async function placeGutter(page: Page, number: number) {
  await page.getByRole('button', { name: /^Gutter/ }).click();
  await page.getByRole('button', { name: `Edge ${number}`, exact: true }).click();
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
    await cannotGoOn(page);

    await placeGutter(page, 4);
    await expect(root).toHaveAttribute('data-saved-litres', '1250');
    await expect(root).toHaveAttribute('data-spilling', '0');
    await expect(page.getByText('1,250/10,000 L')).toBeVisible();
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
    await settled(page);
    await page.mouse.click(...await seen(page, 'gutter-1'));
    await expect(root).toHaveAttribute('data-guide', 'gutter-socket-1');
    await page.mouse.move(...await seen(page, 'gutter-socket-1'), { steps: 8 });
    await page.waitForTimeout(400);
    await page.mouse.click(...await seen(page, 'gutter-socket-1'));
    await expect(root).toHaveAttribute('data-spilling', '3');
    await expect(page.getByRole('button', { name: /^Edge 1/ })).toHaveAttribute('data-state', 'done');
  });

  test.describe('filter stage', () => {
    async function toFilter(page: Page) {
      await toRooftop(page);
      for (const number of [1, 2, 3, 4]) await placeGutter(page, number);
      await page.getByRole('button', { name: 'Go on', exact: true }).click();
      await expect(mission(page)).toHaveAttribute('data-stage', 'filter');
    }
    const placeLayer = async (page: Page, layer: string, socket: string) => {
      await page.getByRole('button', { name: new RegExp(`^${layer}`, 'i') }).first().click();
      await page.getByRole('button', { name: new RegExp(`^${socket}`, 'i') }).click();
    };

    test('stays dirty until the valve is open and the layers are right', async ({ page }) => {
      await start(page);
      await toFilter(page);
      const root = mission(page);
      // One thing at a time: the layers come after the valve.
      await expect(page.getByRole('button', { name: /^Charcoal/ })).toHaveCount(0);
      await page.getByRole('button', { name: 'Open the valve' }).click();
      await placeLayer(page, 'charcoal', 'bottom');
      await placeLayer(page, 'stones', 'middle');
      await placeLayer(page, 'sand', 'top');
      await expect(root).toHaveAttribute('data-water-clear', 'false');
      await expect(root).toHaveAttribute('data-saved-litres', '1250');
      await cannotGoOn(page);

      await expect(host(page)).toHaveAttribute('data-tone', 'bad');
      await expect(feedback(page)).toContainText('Still cloudy');
      await page.getByRole('button', { name: /^Top/ }).click();
      await page.getByRole('button', { name: /^Middle/ }).click();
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
      await settled(page);
      const root = mission(page);
      await page.mouse.click(...await seen(page, 'first-flush-valve'));
      await expect(root).toHaveAttribute('data-first-flush', 'true');
      await page.mouse.click(...await seen(page, 'charcoal'));
      await expect(root).toHaveAttribute('data-guide', 'filter-bottom');
      await page.mouse.move(...await seen(page, 'filter-bottom'), { steps: 8 });
      await page.waitForTimeout(400);
      await page.mouse.click(...await seen(page, 'filter-bottom'));
      await expect(page.getByRole('button', { name: /^Bottom/ })).toContainText('charcoal');
    });
  });

  async function pressPieces(page: Page, pairs: [string, string][]) {
    for (const [piece, socket] of pairs) {
      await page.getByRole('button', { name: new RegExp(`^${piece}`) }).click();
      await page.getByRole('button', { name: new RegExp(`^${socket}`) }).click();
    }
  }
  async function toStage(page: Page, stage: 'school' | 'recharge' | 'storm') {
    await toRooftop(page);
    const root = mission(page);
    const next = () => page.getByRole('button', { name: 'Go on', exact: true }).click();
    await pressPieces(page, [1, 2, 3, 4].map(n => ['Gutter', `Edge ${n}`]));
    await next();
    await page.getByRole('button', { name: 'Open the valve' }).click();
    await pressPieces(page, [
      ['Charcoal', 'Bottom'],
      ['Sand', 'Middle'],
      ['Stones', 'Top'],
    ]);
    await next();
    await expect(root).toHaveAttribute('data-stage', 'school');
    if (stage === 'school') return;
    await pressPieces(page, [
      ['Gutter', 'Roof edge'],
      ['Pipe', 'Wall'],
      ['Cover', 'Big tank'],
    ]);
    await next();
    await expect(root).toHaveAttribute('data-stage', 'recharge');
    if (stage === 'recharge') return;
    await pressPieces(page, [
      ['Large stones', 'Bottom'],
      ['Small stones', 'Middle'],
      ['Sand', 'Top'],
    ]);
    await next();
    await expect(root).toHaveAttribute('data-stage', 'storm');
  }

  test('school refuses swapped parts in red and reaches 5,000 L', async ({ page }) => {
    await start(page);
    await toStage(page, 'school');
    const root = mission(page);
    await pressPieces(page, [['Pipe', 'Roof edge']]);
    // The pipe cannot sit on the roof edge, so it never sticks up into the sky.
    await expect(page.getByRole('button', { name: /^Pipe/ })).toHaveAttribute('data-state', 'held');
    await expect(host(page)).toHaveAttribute('data-tone', 'bad');
    await expect(feedback(page)).toContainText('pipe does not fit on the roof edge');
    await page.getByRole('button', { name: /^Wall/ }).click();
    await pressPieces(page, [
      ['Gutter', 'Roof edge'],
      ['Cover', 'Big tank'],
    ]);
    await expect(root).toHaveAttribute('data-saved-litres', '5000');
    await expectInsideBudget(page);
  });

  test('recharge explains a wrong order and reaches 6,500 L', async ({ page }) => {
    await start(page);
    await toStage(page, 'recharge');
    const root = mission(page);
    await pressPieces(page, [
      ['Sand', 'Bottom'],
      ['Small stones', 'Middle'],
      ['Large stones', 'Top'],
    ]);
    await expect(root).toHaveAttribute('data-saved-litres', '5000');
    await expect(feedback(page)).toContainText('cannot soak in');
    await expect(prompt(page)).toContainText('large stones, small stones, then sand');
    // A lower layer cannot be pulled out from under the others.
    await page.getByRole('button', { name: /^Bottom/ }).click();
    await expect(feedback(page)).toContainText('top layer first');
    await expect(page.getByRole('button', { name: /^Bottom/ })).toContainText('sand');
    await page.getByRole('button', { name: /^Top/ }).click();
    await page.getByRole('button', { name: /^Middle/ }).click();
    await page.getByRole('button', { name: /^Bottom/ }).click();
    await pressPieces(page, [
      ['Large stones', 'Bottom'],
      ['Small stones', 'Middle'],
      ['Sand', 'Top'],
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
      await cannotGoOn(page);
      await page.getByRole('button', { name: /Start the storm/ }).click();
      await expect(root).toHaveAttribute('data-storm-active', 'houseTank');
      await page.keyboard.press('2');
      await expect(root).toHaveAttribute('data-storm-active', 'schoolTank');
      await page.getByRole('button', { name: /Pond/ }).click();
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
      await expect(page.getByText('Down the drain', { exact: true })).toBeVisible();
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
      await expect(feedback(page)).not.toBeEmpty();
    };
    const put = async (pairs: [string, string][]) => {
      for (const [piece, socket] of pairs) {
        await press(new RegExp(`^${piece}`));
        await press(new RegExp(`^${socket}`));
      }
    };
    await press('Explore in browser');
    await expect(root).toHaveAttribute('data-ready', 'true', { timeout: 30_000 });
    await caption();
    await page.waitForTimeout(1_200);
    await page.screenshot({ path: `${SCREENS}/pixi-01-rainy.png` });
    await press('Follow the raindrop');
    await expect(root).toHaveAttribute('data-lost-litres', '10000');
    await press('Go on');
    await caption();
    await page.waitForTimeout(1_200);
    await page.screenshot({ path: `${SCREENS}/pixi-02-drought.png` });
    await press('Collect and store it');
    await press('Go on');
    await caption();
    await page.waitForTimeout(1_200);
    await page.screenshot({ path: `${SCREENS}/pixi-03-rooftop.png` });
    await put([1, 2, 3, 4].map(n => ['Gutter', `Edge ${n}`] as [string, string]));
    await press('Go on');
    await caption();
    await page.waitForTimeout(1_200);
    await page.screenshot({ path: `${SCREENS}/pixi-04-filter.png` });
    await press('Open the valve');
    await put([
      ['Charcoal', 'Bottom'],
      ['Sand', 'Middle'],
      ['Stones', 'Top'],
    ]);
    await press('Go on');
    await caption();
    await page.waitForTimeout(1_200);
    await page.screenshot({ path: `${SCREENS}/pixi-05-school.png` });
    await put([
      ['Gutter', 'Roof edge'],
      ['Pipe', 'Wall'],
      ['Cover', 'Big tank'],
    ]);
    await press('Go on');
    await caption();
    await page.waitForTimeout(1_200);
    await page.screenshot({ path: `${SCREENS}/pixi-06-recharge.png` });
    await put([
      ['Large stones', 'Bottom'],
      ['Small stones', 'Middle'],
      ['Sand', 'Top'],
    ]);
    await press('Go on');
    await caption();
    await page.waitForTimeout(1_200);
    await page.screenshot({ path: `${SCREENS}/pixi-08-summer.png` });
    await press('Start slowly');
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
    await press('Go on');
    await caption();
    await expect(root).toHaveAttribute('data-stage', 'summer');
    // Step 8: the saved total and the tank water agree, and the split is explained.
    const saved = Number(await root.getAttribute('data-saved-litres'));
    const stored = Number(await root.getAttribute('data-stored-litres'));
    expect(Number(await root.getAttribute('data-recharged-litres'))).toBe(1500);
    expect(saved - stored).toBe(1500);
    await expect(page.getByTestId('lesson-meter')).toContainText('1,500 L in the ground');
    await expect(prompt(page)).toContainText(`${stored.toLocaleString('en-US')} litres are in the tanks and pond`);
    await press('Drink it');
    await expect(feedback(page)).toContainText('treatment and testing');
    const targets = [/^Garden/, /^Animals/, /^Cleaning/];
    const next = page.getByRole('button', { name: 'Go on', exact: true });
    await page.screenshot({ path: `${SCREENS}/shell-08-summer.png` });
    for (let i = 0; i < 40 && (await next.isDisabled()); i += 1) await press(targets[i % 3]!);
    await press('Go on');
    await expect(root).toHaveAttribute('data-stage', 'finale');
    // The end is told on the cards, so the finished village stays in view.
    await expect(page.getByTestId('completion')).toHaveCount(0);
    await expect(prompt(page)).toContainText(`You saved ${saved.toLocaleString('en-US')} litres`);
    await expect(prompt(page)).toContainText('in the ground');
    await page.screenshot({ path: `${SCREENS}/shell-09-finale.png` });
    await expect(page.getByRole('button', { name: 'Replay the storm' })).toBeVisible();
    await press('Play again from Step 1');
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
    await page.getByRole('button', { name: 'Go on', exact: true }).click({ force: true, timeout: 2_000 }).catch(() => undefined);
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
    await page.getByRole('button', { name: 'Go on', exact: true }).click();
    await page.getByRole('button', { name: 'Let it enter the drains' }).click();
    await expect(feedback(page)).toContainText('drain');
    await expect(host(page)).toHaveAttribute('data-tone', 'bad');
    await cannotGoOn(page);
  });

  test('shows Pixi\'s words, and turns the sound off and on', async ({ page }) => {
    await start(page);
    await expect(feedback(page)).toContainText('Hi, I am Pixi');
    await expect(feedback(page)).toContainText('Follow a raindrop');
    await page.getByRole('button', { name: 'Follow the raindrop' }).click();
    await expect(feedback(page)).toContainText('Off the roof, down the road');
    await expect(page.getByText(/namaste/i)).toHaveCount(0);
    // The left card folds itself away while there is something to do in the village.
    await page.getByRole('button', { name: 'Show more' }).first().click();
    const muted = () => page.evaluate(() => JSON.parse(localStorage.getItem('xr-school:lesson-audio')!).muted);
    await page.getByRole('button', { name: 'Sound on' }).click();
    expect(await muted()).toBe(true);
    await page.getByRole('button', { name: 'Sound off' }).click();
    expect(await muted()).toBe(false);
  });

  test('keeps every button in place while gutters go on and pieces are placed', async ({ page }) => {
    await start(page);
    await toRooftop(page);
    const boxes = () =>
      page.locator('[data-testid=lesson-glass] section:last-of-type button').evaluateAll(buttons =>
        buttons.map(button => {
          const { x, y, width, height } = button.getBoundingClientRect();
          return [Math.round(x), Math.round(y), Math.round(width), Math.round(height)].join(',');
        }),
      );
    const before = await boxes();
    await placeGutter(page, 1);
    await page.getByRole('button', { name: /^Gutter/ }).click();
    expect(await boxes()).toEqual(before);
    await page.getByRole('button', { name: 'Edge 3', exact: true }).click();
    expect(await boxes()).toEqual(before);
  });

  test('restarts from Step 1 after asking, from any step', async ({ page }) => {
    await start(page);
    await toRooftop(page);
    await placeGutter(page, 1);
    // The left card folds itself away while there is something to do in the village.
    await page.getByRole('button', { name: 'Show more' }).first().click();
    await page.getByRole('button', { name: 'Restart', exact: true }).click();
    await page.getByRole('button', { name: 'Cancel' }).click();
    await expect(mission(page)).toHaveAttribute('data-stage', 'rooftop');
    await page.getByRole('button', { name: 'Restart', exact: true }).click();
    await page.getByRole('button', { name: /^Yes/ }).click();
    await expect(mission(page)).toHaveAttribute('data-stage', 'rainy-day');
    await expect(page.getByRole('button', { name: 'Follow the raindrop' })).toBeEnabled();
    await toRooftop(page);
    await expect(page.getByRole('button', { name: /^Gutter/ })).toBeEnabled();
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
    await expect(page.getByTestId('lesson-guide')).toContainText('Pick up a gutter');
    await page.waitForTimeout(1_400);
    await page.screenshot({ path: `${SCREENS}/shell-03-rooftop-arrow.png` });
    await page.getByRole('button', { name: /^Gutter/ }).click();
    await expect(root).toHaveAttribute('data-guide', 'gutter-socket-1');
    await page.getByRole('button', { name: 'Edge 1', exact: true }).click();
    await expect(root).toHaveAttribute('data-guide', 'gutter-2');
  });
});
