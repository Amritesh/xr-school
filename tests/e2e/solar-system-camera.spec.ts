import { expect, test, type Page } from '@playwright/test';
import { STOPS } from '../../apps/web/lib/solar/launch';
import { placeOf, sizeOf, type WorldId } from '../../apps/web/lib/solar/solarSpace';

/** The child looks round every world and zooms right in, but never falls into one; and Earth is sent with the mouse alone. */
type V = { x: number; y: number; z: number; clone(): V; set(x: number, y: number, z: number): V; project(c: unknown): V; toArray(): number[] };
type Lesson = { solarTest: { camera: { position: V }; freeView: { moved: boolean }; settled(): boolean; jump(stage: string): void; put(s: unknown): void; state(): { progress: Record<string, number>; reached: string[]; settled: boolean }; tool(id: string): { screen: number[] } | null; plays(on: boolean): void; world(): { root: { getObjectByName(n: string): { localToWorld(v: V): V } } } } };
const pose = (page: Page) => page.evaluate(() => (window as never as Lesson).solarTest.camera.position.toArray());
const still = (page: Page) => expect.poll(() => page.evaluate(() => (window as never as Lesson).solarTest.settled()), { timeout: 9000 }).toBe(true);
const apart = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);
async function open(page: Page) {
  await page.goto('/simulations/c8-10-science-solar-system');
  await expect(page.getByTestId('solar-lesson')).toHaveAttribute('data-ready', 'true', { timeout: 60_000 });
  await page.getByRole('button', { name: /browser/i }).first().click();
}
const show = async (page: Page, stage: string, step: number, beat = 0) => {
  await page.evaluate(([to, at, part]) => { const t = (window as never as Lesson).solarTest; t.jump(to as string); const now = t.state(); t.put({ ...now, beat: part, progress: { ...now.progress, [to as string]: at } }); }, [stage, step, beat] as const);
  await page.waitForTimeout(300);
  await still(page);
};
test.describe.configure({ mode: 'parallel' });

test('drag goes round a world, the wheel goes close but never inside, and Reset view comes back', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await open(page);
  for (const [world, step, beat] of [['mercury', 0, 2], ['jupiter', 1, 0], ['sun', 0, 0]] as const) {
    await show(page, 'explain', step, beat);
    const [middle, size] = [placeOf(world as WorldId), sizeOf(world as WorldId)];
    const start = await pose(page);
    expect(apart(start, middle), `${world} is near and large`).toBeLessThan(size * 4.2);
    await page.mouse.move(900, 600);
    await page.mouse.down();
    await page.mouse.move(1150, 600, { steps: 6 });
    await page.mouse.up();
    await still(page);
    expect(apart(await pose(page), start)).toBeGreaterThan(size);
    await page.mouse.move(700, 640);
    for (let i = 0; i < 12; i += 1) await page.mouse.wheel(0, -240);
    await still(page);
    const near = apart(await pose(page), middle);
    expect(near, `outside ${world}`).toBeGreaterThan(size * 1.15);
    expect(near, `close to ${world}`).toBeLessThan(size * 1.4);
    for (let i = 0; i < 30; i += 1) await page.mouse.wheel(0, 240);
    await still(page);
    expect(apart(await pose(page), middle)).toBeGreaterThan(size * 2.5);
    await page.getByRole('button', { name: 'Reset view' }).click();
    await still(page);
    expect(apart(await pose(page), start)).toBeLessThan(0.1);
  }
});

test('the camera flies from world to world and never through the Sun', async ({ page }) => {
  test.setTimeout(90_000);
  await open(page);
  await page.evaluate(() => (window as never as Lesson).solarTest.plays(false));
  await show(page, 'explain', 0, 0);
  const near = await page.evaluate(async () => {
    const t = (window as never as Lesson).solarTest;
    let least = Infinity;
    for (const [step, beats] of [[0, 10], [1, 8], [2, 2]] as const) for (let beat = 0; beat < beats; beat += 1) {
      t.put({ ...t.state(), beat, progress: { ...t.state().progress, explain: step } });
      for (let i = 0; i < 12 || (!t.settled() && i < 400); i += 1) { await new Promise(requestAnimationFrame); const { x, y, z } = t.camera.position; least = Math.min(least, Math.hypot(x, y, z)); }
    }
    return least;
  });
  expect(near).toBeGreaterThan(90 * 1.15);
});

for (const [width, height] of [[1280, 720], [390, 844]] as const) test(`Earth is sent with the mouse alone at ${width}x${height}`, async ({ page }) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width, height });
  await open(page);
  await show(page, 'activity', 1);
  for (const push of ['slow', 'fast', 'medium'] as const) {
    await page.waitForTimeout(200);
    const from = (await page.evaluate(() => (window as never as Lesson).solarTest.tool('handle')))!.screen;
    const to = await page.evaluate(across => { const t = (window as never as Lesson).solarTest; const v = t.world().root.getObjectByName('launch-desk').localToWorld(t.camera.position.clone().set(across, 0.018, 0.034)).project(t.camera); return [(v.x + 1) / 2, (1 - v.y) / 2]; }, STOPS[push]);
    await page.mouse.move(from[0]! * width, from[1]! * height);
    await page.mouse.down();
    await page.mouse.move(to[0]! * width, to[1]! * height, { steps: 6 });
    await page.waitForTimeout(150);
    await page.mouse.up();
    await expect.poll(() => page.evaluate(id => { const now = (window as never as Lesson).solarTest.state(); return now.settled || now.reached.includes(id); }, push), { timeout: 15_000, message: push }).toBe(true);
    await page.waitForTimeout(2000);
  }
  await expect(page.getByTestId('solar-lesson')).toHaveAttribute('data-settled', 'true');
});

test('after the end the child may fly to every world', async ({ page }) => {
  await open(page);
  await show(page, 'notes', 1);
  for (const name of ['the Sun', 'Mercury', 'Venus']) { await page.getByRole('button', { name: `Fly to ${name}` }).click(); await page.waitForTimeout(600); await still(page); }
  expect(apart(await pose(page), placeOf('venus'))).toBeLessThan(60);
  await page.getByRole('button', { name: 'See the notes again' }).click();
  await expect(page.getByTestId('solar-lesson')).toHaveAttribute('data-step', 'remember');
});

/** Pixi once stood at a place in space: they slid off the page and hopped about while the camera moved. */
test('Pixi stays in view and never hops while the child looks round, zooms and flies on', async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1280, height: 720 });
  await open(page);
  await page.evaluate(() => (window as never as Lesson).solarTest.plays(false));
  await show(page, 'explain', 0, 2);
  const watch = async (name: string, act: () => Promise<unknown>) => {
    const seen = page.evaluate(async () => {
      const t = (window as never as { solarTest: { pixi(): number[] | null } }).solarTest;
      const places: (readonly [number, number] | null)[] = [];
      for (let i = 0; i < 130; i += 1) {
        await new Promise(requestAnimationFrame);
        const at = t.pixi();
        places.push(at && at[0]! >= 0 && at[1]! >= 0 && at[2]! <= innerWidth && at[3]! <= innerHeight ? [(at[0]! + at[2]!) / 2, (at[1]! + at[3]!) / 2] : null);
      }
      const hops = places.slice(1).map((at, i) => (at && places[i] ? Math.hypot(at[0] - places[i]![0], at[1] - places[i]![1]) : 999));
      return { lost: places.filter(at => !at).length, hop: Math.max(...hops) };
    });
    await act();
    const { lost, hop } = await seen;
    expect(lost, `${name}: always in view`).toBe(0);
    expect(hop, `${name}: the longest hop in one picture`).toBeLessThan(40);
  };
  await watch('turning', async () => { await page.mouse.move(800, 600); await page.mouse.down(); await page.mouse.move(1150, 560, { steps: 20 }); await page.mouse.up(); });
  await watch('zooming', async () => { for (let i = 0; i < 6; i += 1) { await page.mouse.wheel(0, -200); await page.waitForTimeout(60); } });
  for (const [step, beat] of [[0, 6], [1, 0], [3, 0]] as const) await watch(`flying to ${step}.${beat}`, () => page.evaluate(([to, part]) => { const t = (window as never as Lesson).solarTest; const now = t.state(); t.put({ ...now, beat: part, progress: { ...now.progress, explain: to } }); }, [step, beat] as const));
});
