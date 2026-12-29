import { expect, test, type Page } from '@playwright/test';
import { checkMoment, SIZES } from './lessonLayoutChecks';
import { at, moments, RAINWATER_STAGES, run, type Moment } from './rainwaterMoments';

/** Measures the lesson layout at every moment of every step, at each size. Set LESSON_SHOTS to a folder to keep a picture of each. */
const ROUTE = '/simulations/c5-ch06-a01-the-storage-of-rainwater';
const mission = (page: Page) => page.getByTestId('rainwater-mission');

async function open(page: Page, still = true) {
  await page.emulateMedia({ reducedMotion: still ? 'reduce' : 'no-preference' });
  await page.goto(ROUTE);
  await page.getByTestId('simulation-launch').click();
  await expect(mission(page)).toHaveAttribute('data-ready', 'true', { timeout: 60_000 });
}
const show = (page: Page, { state, storm }: Pick<Moment, 'state' | 'storm'>) => page.evaluate(async ([next, playing]) => {
  const lesson = (window as never as { rainwaterTest: { play(actions: unknown, storm: unknown): void; settled(): boolean } }).rainwaterTest;
  lesson.play(next, playing);
  // Until the camera is there, so what is measured is what a child sees.
  for (let i = 0; i < 6 || (!lesson.settled() && i < 200); i += 1) await new Promise(requestAnimationFrame);
}, [state, storm ?? null] as const);
const guide = (page: Page) => mission(page).getAttribute('data-guide');
const on = (page: Page, id: string) => page.evaluate(name => (window as never as { rainwaterTest: { at(id: string): number[] | null } }).rainwaterTest.at(name), id);

test.describe.configure({ mode: 'parallel' });
for (const stage of RAINWATER_STAGES) {
  test(`${stage}: the middle stays clear and every word fits, at every size`, async ({ page }) => {
    test.setTimeout(150_000);
    const problems: string[] = [];
    let most = { covered: 0, at: '' };
    await open(page);
    for (const [width, height] of SIZES) {
      await page.setViewportSize({ width, height });
      for (const moment of moments(stage)) {
        await show(page, moment);
        // Whatever the lesson points at has the arrow over it, in view.
        const target = await guide(page);
        if (target) expect(await page.evaluate(() => (window as never as { lessonTest: { arrow(): unknown } }).lessonTest.arrow()), `the arrow at ${stage} ${moment.name}`).not.toBeNull();
        // Every button is big enough for a thumb, and its tick, cross or level is clear of its words.
        problems.push(...(await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('[data-testid=lesson-glass] [data-panel] button[data-state], [data-testid=lesson-glass] [data-panel] button:has(small), [data-testid=lesson-glass] [data-panel] button:has(i)')].flatMap(button => {
          const range = document.createRange();
          const words = button.querySelector('span');
          if (!words) return [];
          range.selectNodeContents(words);
          const over = [...button.querySelectorAll(':scope > svg, :scope > i')].some(mark => {
            const box = mark.getBoundingClientRect();
            return [...range.getClientRects()].some(line => box.width > 0 && line.width > 0 && Math.min(box.right, line.right) - Math.max(box.left, line.left) > 1 && Math.min(box.bottom, line.bottom) - Math.max(box.top, line.top) > 1.5);
          });
          return [...(over ? [`a mark lies over "${words.textContent}"`] : []), ...(button.offsetHeight < 43.5 ? [`"${words.textContent}" is only ${button.offsetHeight} px high`] : [])];
        }))).map(words => `${width}x${height} ${moment.name}: ${words}`));
        const { problems: wrong, most: covered } = await checkMoment(page, moment.name, { stage, deep: moment.picture ?? false, detailed: moment.name === 'done' });
        problems.push(...wrong);
        if (covered > most.covered) most = { covered, at: `${width}x${height} ${moment.name}` };
      }
    }
    console.log(`${stage}: panels cover at most ${(most.covered * 100).toFixed(1)}% (${most.at})`);
    expect(problems).toEqual([]);
  });
}

test('pieces are taken and put where they are seen, at every size', async ({ page }) => {
  test.setTimeout(150_000);
  await open(page);
  for (const [width, height] of SIZES) {
    await page.setViewportSize({ width, height });
    for (const stage of ['rooftop', 'filter', 'school', 'recharge'] as const) {
      const start = stage === 'filter' ? run(at(stage), { type: 'open-first-flush' }) : at(stage);
      await show(page, { state: start });
      const piece = (await guide(page))!;
      const from = (await on(page, piece))!;
      await page.mouse.click(from[0]!, from[1]!);
      await expect(mission(page), `${piece} is taken at ${width}x${height}`).not.toHaveAttribute('data-guide', piece);
      const socket = (await guide(page))!;
      const to = (await on(page, socket))!;
      await page.mouse.move(to[0]!, to[1]!, { steps: 3 });
      await page.mouse.click(to[0]!, to[1]!);
      await expect(mission(page), `${piece} is placed at ${width}x${height}`).not.toHaveAttribute('data-guide', socket);
    }
  }
});

test('the scene glides to the next step, follows the window, and comes back after looking round', async ({ page }) => {
  test.setTimeout(90_000);
  await open(page, false);
  await page.setViewportSize({ width: 1280, height: 720 });
  await show(page, { state: [] });
  const drop = (await on(page, 'raindrop'))!;
  await page.mouse.click(drop[0]!, drop[1]!);
  await expect(page.getByTestId('lesson-guide')).toContainText('Watch where the rain goes');
  await show(page, { state: at('rooftop') });
  const before = (await on(page, 'gutter-1'))!;
  await page.mouse.move(640, 640);
  await page.mouse.down();
  await page.mouse.move(760, 640, { steps: 4 });
  await page.mouse.up();
  await expect.poll(async () => Math.abs((await on(page, 'gutter-1'))![0]! - before[0]!)).toBeGreaterThan(40);
  await show(page, { state: at('filter') });
  await show(page, { state: at('rooftop') });
  await expect.poll(async () => Math.abs((await on(page, 'gutter-1'))![0]! - before[0]!)).toBeLessThan(3);
  // A new window size is taken over at once.
  await page.setViewportSize({ width: 858, height: 877 });
  await expect.poll(async () => { const [x, y] = (await on(page, 'gutter-1'))!; return x! > 8 && x! < 850 && y! > 80 && y! < 709; }).toBe(true);
});
