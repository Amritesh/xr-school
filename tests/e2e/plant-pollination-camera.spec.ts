import { expect, test, type Page } from '@playwright/test';

/** The child moves the camera of a flat screen as they like, and each new activity brings it to the right place. */
interface Camera { position: { toArray(): number[] }; rotation: { x: number; y: number } }
type Lesson = { pollenTest: { camera: Camera; freeView: { moved: boolean }; settled(): boolean; jump(stage: string): void; hands: { held: { id: string } | null }; tool(id: string): { screen: number[] } | null } };
const pose = (page: Page) => page.evaluate(() => { const { camera } = (window as never as Lesson).pollenTest; return [...camera.position.toArray(), camera.rotation.x, camera.rotation.y]; });
const still = (page: Page) => expect.poll(() => page.evaluate(() => (window as never as Lesson).pollenTest.settled()), { timeout: 8000 }).toBe(true);
const apart = (a: number[], b: number[]) => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);
async function open(page: Page, stage?: string) {
  await page.goto('/labs/plant-pollination');
  await expect(page.getByTestId('pollen-lesson')).toHaveAttribute('data-ready', 'true', { timeout: 60_000 });
  await page.getByRole('button', { name: /browser/i }).first().click();
  if (stage) await page.evaluate(to => (window as never as Lesson).pollenTest.jump(to), stage);
  await page.waitForTimeout(300);
  await still(page);
}
test.describe.configure({ mode: 'parallel' });

test('drag goes round, the wheel zooms, keys walk, and Reset view comes back', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 860 });
  await open(page, 'explain');
  const start = await pose(page);
  await page.mouse.move(620, 640);
  await page.mouse.down();
  await page.mouse.move(920, 640, { steps: 8 });
  await page.mouse.up();
  await still(page);
  const round = await pose(page);
  expect(Math.abs(round[4]! - start[4]!)).toBeGreaterThan(1);
  expect(apart(start, round)).toBeGreaterThan(0.8);
  // All the way round, with no stop.
  for (let i = 0; i < 4; i += 1) { await page.mouse.move(420, 640); await page.mouse.down(); await page.mouse.move(1000, 640, { steps: 6 }); await page.mouse.up(); }
  await page.getByRole('button', { name: 'Reset view' }).click();
  await still(page);
  expect(apart(await pose(page), start)).toBeLessThan(0.02);
  await expect(page.getByRole('button', { name: 'Reset view' })).toHaveCount(0);

  await page.mouse.move(620, 640);
  await page.mouse.wheel(0, -500);
  await still(page);
  const near = await pose(page);
  expect(apart(near, start)).toBeGreaterThan(0.4);
  expect(near[4]).toBeCloseTo(start[4]!, 2);
  for (let i = 0; i < 6; i += 1) await page.mouse.wheel(0, 240);
  await still(page);
  expect(apart(await pose(page), near)).toBeGreaterThan(1);
  await page.getByRole('button', { name: 'Reset view' }).click();
  await still(page);
  await page.getByRole('button', { name: 'Zoom in' }).click();
  await still(page);
  expect(apart(await pose(page), start)).toBeGreaterThan(0.2);
  await page.getByRole('button', { name: 'Reset view' }).click();
  await still(page);

  await page.keyboard.down('ArrowRight');
  await page.waitForTimeout(700);
  await page.keyboard.up('ArrowRight');
  await still(page);
  expect((await pose(page))[0]! - start[0]!).toBeGreaterThan(0.5);
  // The camera never leaves the garden or goes under the ground.
  await page.mouse.move(620, 300);
  for (let i = 0; i < 6; i += 1) { await page.mouse.down({ button: 'right' }); await page.mouse.move(620, 800, { steps: 3 }); await page.mouse.up({ button: 'right' }); await page.mouse.move(620, 300); await page.mouse.wheel(0, 900); }
  for (let i = 0; i < 6; i += 1) { await page.mouse.down({ button: 'right' }); await page.mouse.move(620, 20, { steps: 3 }); await page.mouse.up({ button: 'right' }); await page.mouse.move(620, 800); await page.mouse.down({ button: 'right' }); await page.mouse.move(620, 300, { steps: 3 }); await page.mouse.up({ button: 'right' }); }
  await still(page);
  const [x, y, z] = await pose(page);
  expect(y).toBeGreaterThanOrEqual(0.25);
  expect(y).toBeLessThanOrEqual(6);
  expect(Math.abs(x!)).toBeLessThanOrEqual(10);
  expect(z).toBeGreaterThanOrEqual(-11);
});

test('the next activity takes the camera to its own place, and a thing in the hand never turns the view', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 860 });
  await open(page);
  // Each part of what Pixi explains has its own view.
  const hello = await pose(page);
  while ((await page.getByTestId('pollen-lesson').getAttribute('data-step')) === 'hello') { await page.getByRole('button', { name: /^(Next|Go on)$/ }).click(); await page.waitForTimeout(150); }
  await page.waitForTimeout(300);
  await still(page);
  expect(apart(await pose(page), hello)).toBeGreaterThan(1);
  await page.evaluate(() => (window as never as Lesson).pollenTest.jump('activity'));
  await page.waitForTimeout(600);
  await page.getByRole('button', { name: 'Go on', exact: true }).click();
  await expect(page.getByTestId('pollen-lesson')).toHaveAttribute('data-step', 'carry');
  await page.waitForTimeout(300);
  await still(page);
  const first = await pose(page);
  await page.mouse.move(700, 600);
  await page.mouse.wheel(0, -300);
  await still(page);
  await page.getByRole('button', { name: 'Reset view' }).click();
  await still(page);
  const { screen } = (await page.evaluate(() => (window as never as Lesson).pollenTest.tool('brush')))!;
  await page.mouse.move(screen[0]! * 1440, screen[1]! * 860);
  await page.mouse.down();
  expect(await page.evaluate(() => (window as never as Lesson).pollenTest.hands.held?.id)).toBe('brush');
  await page.mouse.move(screen[0]! * 1440 + 60, screen[1]! * 860 - 40, { steps: 4 });
  expect(apart(await pose(page), first)).toBeLessThan(0.02);
  await page.mouse.up();
  // A new part, even after the child has wandered off.
  await page.mouse.move(700, 600);
  await page.mouse.wheel(0, 900);
  await page.evaluate(() => (window as never as Lesson).pollenTest.jump('explain'));
  await page.waitForTimeout(300);
  await still(page);
  expect((await pose(page))[0]).toBeLessThan(-3);
  await expect(page.getByRole('button', { name: 'Reset view' })).toHaveCount(0);
});

test.describe('on a phone', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });
  test('one finger goes round and two fingers zoom', async ({ page }) => {
    await open(page, 'explain');
    const start = await pose(page);
    const touch = await page.context().newCDPSession(page);
    const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', ...points: [number, number][]) => touch.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) });
    await send('touchStart', [60, 480]);
    for (let i = 1; i <= 6; i += 1) await send('touchMove', [60 + i * 20, 480]);
    await send('touchEnd');
    await still(page);
    const round = await pose(page);
    expect(Math.abs(round[4]! - start[4]!)).toBeGreaterThan(0.3);
    await page.getByRole('button', { name: 'Reset view' }).click();
    await still(page);
    await send('touchStart', [60, 480]);
    await send('touchStart', [60, 480], [120, 480]);
    for (let i = 1; i <= 6; i += 1) await send('touchMove', [60 - i * 5, 480], [120 + i * 15, 480]);
    await send('touchEnd');
    await still(page);
    expect(apart(await pose(page), start)).toBeGreaterThan(0.3);
  });
});
