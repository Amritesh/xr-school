import { expect, test, type Page } from '@playwright/test';
import { checkMoment, SIZES } from './lessonLayoutChecks';
import { createLightState, currentStep, LIGHT_STAGES, LIGHT_STEPS, reduceLight, type LightAction, type LightStage, type LightState } from '../../apps/web/lib/lightLesson';

/** Measures the lesson layout at every moment of every stop, at each size. Set LIGHT_SHOTS to a folder to keep a picture of each step. */
const run = (state: LightState, ...actions: LightAction[]) => actions.reduce(reduceLight, state);

/** Every different thing the panels can show at this stop, as the real rules make it. */
function moments(stage: LightStage): { name: string; state: LightState; picture: boolean }[] {
  const before = LIGHT_STAGES.slice(0, LIGHT_STAGES.indexOf(stage));
  const done = before.flatMap(id => LIGHT_STEPS[id]);
  const blank = createLightState();
  let state: LightState = {
    ...blank, stage, performed: done.map(({ id }) => id), evidence: done.flatMap(({ evidence }) => evidence ?? []),
    progress: { ...blank.progress, ...Object.fromEntries(before.map(id => [id, LIGHT_STEPS[id].length])) },
  };
  const all: { name: string; state: LightState; picture: boolean }[] = [];
  const add = (name: string, next: LightState, picture = false) => { all.push({ name, state: next, picture }); return next; };
  for (const step of LIGHT_STEPS[stage]) {
    add(step.id, state, true);
    if (step.kind === 'choice') {
      const wrong = step.options.filter(({ id }) => id !== step.correct);
      for (const { id } of wrong) add(`${step.id}, not ${id}`, run(state, { type: 'choose', option: id }));
      if (wrong.length > 1) add(`${step.id}, help`, run(state, ...wrong.map(({ id }) => ({ type: 'choose', option: id }) as const)));
      state = add(`${step.id}, answered`, run(state, { type: 'choose', option: step.correct }));
    } else if (step.kind === 'watch') {
      for (let beat = 1; beat < step.beats.length; beat += 1) state = add(`${step.id}, part ${beat + 1}`, run(state, { type: 'next-beat' }), true);
      state = run(state, { type: 'next-beat' });
    } else {
      for (const hint of Object.keys(step.hints)) add(`${step.id}, hint ${hint}`, run(state, { type: 'hint', hint }));
      add(`${step.id}, help`, run(state, { type: 'offer-help' }));
      for (const { id } of step.goals) state = add(`${step.id}, ${id}`, run(state, { type: 'reach', step: step.id, goal: id }), id === step.goals.at(-1)!.id);
    }
    if (state.settled) state = run(state, { type: 'next-beat' });
  }
  expect(currentStep(state)).toBeNull();
  return all;
}

async function open(page: Page) {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/labs/light-and-mirrors');
  await expect(page.getByTestId('light-lesson')).toHaveAttribute('data-ready', 'true', { timeout: 60_000 });
  await page.getByRole('button', { name: /browser/i }).first().click();
  await expect(page.getByTestId('lesson-glass')).toBeVisible();
}
const show = (page: Page, state: LightState) => page.evaluate(async next => {
  const lesson = (window as never as { lightTest: { put(state: unknown): void; settled(): boolean } }).lightTest;
  lesson.put(next);
  // Until the camera is there and the scene has faded in, so what is measured is what a child sees.
  for (let i = 0; i < 4 || (!lesson.settled() && i < 200); i += 1) await new Promise(requestAnimationFrame);
}, state);

test.describe.configure({ mode: 'parallel' });
for (const stage of LIGHT_STAGES) {
  test(`${stage}: the middle stays clear and every word fits, at every size`, async ({ page }) => {
    test.setTimeout(150_000);
    const problems: string[] = [];
    let most = { covered: 0, at: '' };
    await open(page);
    for (const [width, height] of SIZES) {
      await page.setViewportSize({ width, height });
      for (const { name, state, picture } of moments(stage)) {
        await show(page, state);
        // From the very first moment, the arrow points at what to do. Only the turn to the shadow has its own on the grass.
        if (name === currentStep(state)?.id && currentStep(state)!.kind === 'do' && name !== 'paint-bow') {
          await expect.poll(() => page.evaluate(() => (window as never as { lessonTest: { arrow(): unknown } }).lessonTest.arrow() !== null), { message: `the arrow at ${name}`, timeout: 2000 }).toBe(true);
        }
        // Whoever is asked to compare notes can see them, also on a small window and after a wrong answer.
        if (width < 1100 && !state.settled && ['compare-shadows', 'notice-angles', 'notice-size'].includes(currentStep(state)?.id ?? '')) {
          await expect(page.getByTestId('lesson-glass'), `the notes at ${name}, ${width}x${height}`).toContainText(stage === 'flower' ? 'Leaf: dim and green.' : stage === 'lake' ? /in \d+°, out \d+°/ : 'Flat mirror: a little of the road.');
        }
        const { problems: wrong, most: covered } = await checkMoment(page, name, { stage, deep: picture, detailed: state.settled || state.beat > 0 });
        problems.push(...wrong);
        if (covered > most.covered) most = { covered, at: `${width}x${height} ${name}` };
      }
    }
    console.log(`${stage}: panels cover at most ${(most.covered * 100).toFixed(1)}% (${most.at})`);
    expect(problems).toEqual([]);
  });
}

/** Where a thing's handle is on the page, in pixels. */
const handle = (page: Page, id: string) => page.evaluate(name => {
  type Place = { clone(): Place; applyQuaternion(q: unknown): Place; add(p: unknown): Place; project(camera: unknown): { x: number; y: number } };
  const { world, camera, hands } = (window as never as { lightTest: { world(): { tools(): { id: string; grip: Place; object: { quaternion: unknown; position: unknown } }[] }; camera: unknown; hands: { held: { id: string } | null } } }).lightTest;
  const { grip, object } = world().tools().find(tool => tool.id === name)!;
  const on = grip.clone().applyQuaternion(object.quaternion).add(object.position).project(camera);
  return { x: ((on.x + 1) / 2) * innerWidth, y: ((1 - on.y) / 2) * innerHeight, held: hands.held?.id ?? null };
}, id);
const toolsNow = (page: Page) => page.evaluate(() => (window as never as { lightTest: { world(): { tools(): { id: string; loose?: object; drag?: unknown }[] } } }).lightTest.world().tools().map(({ id, loose, drag }) => ({ id, free: loose !== undefined && !drag })));

test('everything can be taken where it is seen, and follows the pointer, at every size', async ({ page }) => {
  test.setTimeout(150_000);
  await open(page);
  const seen = new Set<string>();
  for (const [width, height] of [[1440, 860], [858, 877], [390, 844], [844, 390]] as const) {
    await page.setViewportSize({ width, height });
    for (const stage of LIGHT_STAGES) for (const { name, state } of moments(stage).filter(moment => currentStep(moment.state)?.id === moment.name && currentStep(moment.state)!.kind === 'do')) {
      await show(page, state);
      for (const { id, free } of await toolsNow(page)) {
        const what = `${id} at ${name}, ${width}x${height}`;
        // Everything back in its place first.
        await show(page, createLightState());
        await show(page, state);
        const from = await handle(page, id);
        await page.mouse.move(from.x, from.y);
        await page.mouse.down();
        expect((await handle(page, id)).held, `${what} is taken`).toBe(id);
        // Some things are guided, such as a sheet that keeps to the sunbeam. The others go exactly where they are pulled.
        if (free) {
          const to = [from.x + (from.x < width / 2 ? 40 : -40), from.y - 40] as const;
          await page.mouse.move(...to, { steps: 3 });
          await page.waitForTimeout(80);
          const now = await handle(page, id);
          expect(Math.hypot(now.x - to[0], now.y - to[1]), `${what} follows the pointer`).toBeLessThan(30);
        }
        await page.mouse.up();
        seen.add(id);
      }
    }
  }
  expect(seen.size).toBeGreaterThan(15);
});

test('with normal motion the pop-up and the arrow move on, and nothing is lost', async ({ page }) => {
  test.setTimeout(90_000);
  await open(page);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.reload();
  await expect(page.getByTestId('light-lesson')).toHaveAttribute('data-ready', 'true', { timeout: 60_000 });
  await page.getByRole('button', { name: /browser/i }).first().click();
  const guide = page.getByTestId('lesson-guide');
  const arrow = () => page.evaluate(() => (window as never as { lessonTest: { arrow(): number[] | null } }).lessonTest.arrow());
  const at = (stage: LightStage, name: string) => moments(stage).find(moment => moment.name === name)!.state;
  const press = (name: string) => page.getByRole('button', { name, exact: true }).click();
  /** The arrow is over the thing, on the page and clear of the panels. */
  const pointsAt = async (id: string) => {
    await expect.poll(async () => { const [now, thing] = [await arrow(), await handle(page, id)]; return now ? Math.abs(now[0]! - thing.x) : 999; }, { message: `the arrow is over ${id}` }).toBeLessThan(90);
    // Things may still be on their way, but not for long.
    const { width, height } = page.viewportSize()!;
    await expect.poll(async () => {
      const [thing, now] = [await handle(page, id), await arrow()];
      return now !== null && [[thing.x, thing.y], now].every(([x, y]) => x! > 0 && x! < width && y! > 0 && y! < height);
    }, { message: `${id} and its arrow are on the page`, timeout: 3000 }).toBe(true);
    const covered = await page.evaluate(([x, y]) => [...document.querySelectorAll('[data-panel]')].some(panel => { const box = panel.getBoundingClientRect(); return x! > box.left && x! < box.right && y! > box.top && y! < box.bottom; }), await arrow() as number[]);
    expect(covered, `the arrow over ${id} is clear`).toBe(false);
  };
  for (const [width, height] of [[1440, 860], [390, 844]] as const) {
    await page.setViewportSize({ width, height });
    // The mirror is hung: now the wheel.
    await show(page, at('bend', 'use-flat'));
    await expect(guide).toContainText('flat mirror');
    await page.waitForTimeout(500); // the lesson takes no press this soon after a change; `show` goes round that
    await press('Hang the flat mirror');
    // Pixi's reply says it first, then the pop-up is back.
    await expect(page.getByText('Now turn the orange wheel').first()).toBeVisible();
    await expect(guide).toContainText('orange wheel', { timeout: 12_000 });
    await pointsAt('wheel');
    // Turned to the shadow: the bottle has come along.
    await show(page, at('rainbow', 'paint-bow'));
    await expect(guide).toContainText('Turn until your shadow is ahead');
    await press('Turn left');
    await page.waitForTimeout(500);
    await press('Turn left');
    await expect(guide).toContainText('bottle');
    await pointsAt('spray-bottle');
    const bottle = await handle(page, 'spray-bottle');
    await page.mouse.move(bottle.x, bottle.y);
    await page.mouse.down();
    expect((await handle(page, 'spray-bottle')).held, 'the bottle is taken').toBe('spray-bottle');
    // Every part of the arch that this window shows is painted by hand, and that is enough.
    const settled = async () => (await page.getByTestId('light-lesson').getAttribute('data-settled')) === 'true';
    for (let round = 0; round < 6 && !(await settled()); round += 1) for (let i = 0; i <= 24 && !(await settled()); i += 1) {
      const along = Math.PI * (i / 24);
      await page.mouse.move(width / 2 - Math.cos(along) * width * 0.46, height * (0.5 - Math.sin(along) * (0.12 + 0.05 * round)));
      await page.waitForTimeout(50);
    }
    await page.mouse.up();
    await expect(page.getByTestId('light-lesson'), `the bow can be painted by hand at ${width}x${height}`).toHaveAttribute('data-settled', 'true');
    // The scooter mirror tips the way the words say.
    await show(page, at('ambulance', 'aim-scooter-mirror'));
    const scooter = await handle(page, 'scooter-mirror');
    const across = async () => page.evaluate(() => (window as never as { lightTest: { world(): { tools(): { id: string; click(): number }[] } } }).lightTest.world().tools().find(tool => tool.id === 'scooter-mirror')!.click());
    const before = await across();
    await page.mouse.move(scooter.x, scooter.y);
    await page.mouse.down();
    await page.mouse.move(scooter.x, scooter.y - 90, { steps: 6 });
    await page.waitForTimeout(200);
    // `click` counts a hundred for every five degrees up.
    expect(await across(), 'dragging up tips it up').toBeGreaterThan(before + 60);
    await page.mouse.up();
    // The wheel turned the wrong way says so.
    await show(page, { ...at('bend', 'use-flat'), reached: ['hung'] });
    for (let i = 0; i < 4; i += 1) await press('Turn wheel left');
    await expect(page.getByText('Turn it the other way').first()).toBeVisible();
    // A sheet left at the edge, or under a panel, comes back to the table.
    await show(page, at('flower', 'cast-shadows'));
    const home = await handle(page, 'clear');
    // On a phone there is no card at the side, so only the bar hides things.
    for (const [x, y] of [width > 700 ? [width - 40, 200] as const : [width / 2, height - 30] as const]) {
      await page.mouse.move(home.x, home.y);
      await page.mouse.down();
      await page.mouse.move(x, y, { steps: 6 });
      await page.mouse.up();
      await expect.poll(async () => { const now = await handle(page, 'clear'); return Math.hypot(now.x - home.x, now.y - home.y); }, { message: `the sheet left at ${x}, ${y} comes back` }).toBeLessThan(12);
    }
    // The light of the mirror follows the pointer to the flower.
    await show(page, at('flower', 'light-flower'));
    const mirror = await handle(page, 'hand-mirror');
    await page.mouse.move(mirror.x, mirror.y);
    await page.mouse.down();
    await page.waitForTimeout(300);
    const flower = (await arrow())!;
    await page.mouse.move(flower[0]!, flower[1]! + 12, { steps: 10 });
    await expect(page.getByTestId('light-lesson')).toHaveAttribute('data-settled', 'true');
    await page.mouse.up();
  }
});
