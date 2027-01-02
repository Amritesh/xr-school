import { expect, test, type Page } from '@playwright/test';
import { SPOTS, TABLE, TANK } from '../../apps/web/lib/float/floatPlaces';

/** The child looks round the tank and zooms in, but never into the glass or under the ground; and things are dropped with the mouse alone. */
type V = { x: number; y: number; z: number; clone(): V; set(x: number, y: number, z: number): V; project(c: unknown): V; toArray(): number[] };
type Lesson = { floatTest: { camera: { position: V }; settled(): boolean; jump(stage: string): void; put(s: unknown): void; state(): { progress: Record<string, number>; reached: string[]; settled: boolean }; tool(id: string): { screen: number[] } | null; plays(on: boolean): void; world(): { ring(): number[] } } };
const pose = (page: Page) => page.evaluate(() => (window as never as Lesson).floatTest.camera.position.toArray());
const still = (page: Page) => expect.poll(() => page.evaluate(() => (window as never as Lesson).floatTest.settled()), { timeout: 9000 }).toBe(true);
const apart = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);
async function open(page: Page) {
  await page.goto('/simulations/c5-ch07-a01-a-concept-about-what-floats-what-sinks');
  await expect(page.getByTestId('float-lesson')).toHaveAttribute('data-ready', 'true', { timeout: 60_000 });
  await page.getByRole('button', { name: /browser/i }).first().click();
}
const show = async (page: Page, stage: string, step: number, beat = 0) => {
  await page.evaluate(([to, at, part]) => { const t = (window as never as Lesson).floatTest; t.jump(to as string); const now = t.state(); t.put({ ...now, beat: part, progress: { ...now.progress, [to as string]: at } }); }, [stage, step, beat] as const);
  await page.waitForTimeout(300);
  await still(page);
};
test.describe.configure({ mode: 'parallel' });

const INSIDE = ([x, y, z]: readonly number[]) => Math.abs(x! - TANK.x) < TANK.wide / 2 && Math.abs(z! - TANK.z) < TANK.deep / 2 && y! > TABLE && y! < TANK.rim;
for (const [name, stage, step] of [['the tank', 'explain', 2], ['the table', 'activity', 1], ['the balance', 'explain', 0]] as const) test(`drag goes round ${name}, the wheel goes close but never inside, and Reset view comes back`, async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await open(page);
  await show(page, stage, step);
  const start = await pose(page);
  const fine = (at: readonly number[], what: string) => { expect(INSIDE(at), `${what}: outside the glass`).toBe(false); expect(at[1]!, `${what}: above the ground`).toBeGreaterThan(0.3); };
  for (const [across, down] of [[300, 0], [-600, 60], [200, -300]] as const) {
    await page.mouse.move(800, 640);
    await page.mouse.down();
    await page.mouse.move(800 + across / 2, 640 + down / 2, { steps: 6 });
    await page.mouse.up();
    await still(page);
    fine(await pose(page), `turned ${across}`);
    for (let i = 0; i < 12; i += 1) await page.mouse.wheel(0, -240);
    await still(page);
    fine(await pose(page), `close, turned ${across}`);
    for (let i = 0; i < 24; i += 1) await page.mouse.wheel(0, 240);
    await still(page);
    fine(await pose(page), `far, turned ${across}`);
  }
  expect(apart(await pose(page), start)).toBeGreaterThan(0.3);
  await page.getByRole('button', { name: 'Reset view' }).click();
  await still(page);
  expect(apart(await pose(page), start)).toBeLessThan(0.05);
});

test('the camera flies from place to place and never through the tank', async ({ page }) => {
  test.setTimeout(60_000);
  await open(page);
  await page.evaluate(() => (window as never as Lesson).floatTest.plays(false));
  const path = await page.evaluate(async () => {
    const t = (window as never as Lesson).floatTest;
    const places: number[][] = [];
    for (const [stage, step, beat] of [['intro', 2, 0], ['intro', 2, 1], ['intro', 2, 2], ['intro', 3, 0], ['explain', 0, 0], ['explain', 2, 0], ['activity', 0, 0], ['notes', 0, 0]] as const) {
      t.jump(stage);
      t.put({ ...t.state(), beat, progress: { ...t.state().progress, [stage]: step } });
      for (let i = 0; i < 12 || (!t.settled() && i < 400); i += 1) { await new Promise(requestAnimationFrame); places.push(t.camera.position.toArray()); }
    }
    return places;
  });
  expect(path.filter(INSIDE)).toEqual([]);
  expect(Math.min(...path.map(at => at[1]!))).toBeGreaterThan(0.3);
  expect(Object.keys(SPOTS).length).toBe(5);
});

for (const [width, height] of [[1280, 720], [390, 844], [844, 390]] as const) test(`everything is dropped with the mouse alone at ${width}x${height}`, async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width, height });
  await open(page);
  const glass = page.getByTestId('lesson-glass');
  const screen = async (id: string) => { await expect.poll(() => page.evaluate(name => (window as never as Lesson).floatTest.tool(name) !== null, id), { timeout: 5000, message: id }).toBe(true); return (await page.evaluate(name => (window as never as Lesson).floatTest.tool(name), id))!.screen; };
  for (const [step, id] of [[1, 'melon'], [2, 'bangle'], [3, 'pencil'], [4, 'brick'], [6, 'clay']] as const) {
    await show(page, 'activity', step);
    if (id === 'clay') {
      for (let i = 0; i < 3; i += 1) { const [x, y] = await screen('press'); await page.mouse.click(x! * width, y! * height); await page.waitForTimeout(500); }
      await expect.poll(() => page.evaluate(() => (window as never as Lesson).floatTest.state().reached.includes('shape'))).toBe(true);
    } else await glass.getByRole('button', { name: 'Float', exact: true }).click();
    const from = await screen(id);
    await page.mouse.move(from[0]! * width, from[1]! * height);
    await page.mouse.down();
    await page.mouse.move(from[0]! * width - 8, from[1]! * height - 30, { steps: 3 });
    await page.waitForTimeout(150);
    const to = await page.evaluate(() => { const t = (window as never as Lesson).floatTest; const [x, y, z] = t.world().ring(); const v = t.camera.position.clone().set(x!, y! + 0.25, z!).project(t.camera); return [(v.x + 1) / 2, (1 - v.y) / 2]; });
    await page.mouse.move(to[0]! * width, to[1]! * height, { steps: 8 });
    await page.waitForTimeout(150);
    await page.mouse.up();
    await expect(page.getByTestId('float-lesson'), `${id} was dropped`).toHaveAttribute('data-settled', 'true', { timeout: 9000 });
  }
});

test('Pixi stays in view and never hops while the child looks round, zooms and flies on', async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1280, height: 720 });
  await open(page);
  await page.evaluate(() => (window as never as Lesson).floatTest.plays(false));
  await show(page, 'explain', 0, 0);
  const watch = async (name: string, act: () => Promise<unknown>) => {
    const seen = page.evaluate(async () => {
      const t = (window as never as { floatTest: { pixi(): number[] | null } }).floatTest;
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
  for (const [step, beat] of [[1, 0], [2, 0], [3, 0]] as const) await watch(`flying to ${step}.${beat}`, () => page.evaluate(([to, part]) => { const t = (window as never as Lesson).floatTest; const now = t.state(); t.put({ ...now, beat: part, progress: { ...now.progress, explain: to } }); }, [step, beat] as const));
});
