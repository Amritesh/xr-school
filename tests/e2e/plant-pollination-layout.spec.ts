import { expect, test, type Page } from '@playwright/test';
import type { LessonAction } from '../../apps/web/lib/lesson/lessonRules';
import { POLLEN_STAGES, POLLEN_STEPS, RULES, type PollenStage, type PollenState } from '../../apps/web/lib/pollen/pollenLesson';
import { leadOf } from '../../apps/web/lib/lesson-layout/lessonLayout';
import { pollenView } from '../../apps/web/lib/pollen/pollenView';
import { checkMoment, SIZES } from './lessonLayoutChecks';

/** Also the owner's window: wide, but very short. */
const WINDOWS = [...SIZES, [1671, 467]] as const;

/** Measures the lesson layout at every moment of every stop, at each size. Set LESSON_SHOTS to a folder to keep a picture of each step. */
const run = (state: PollenState, ...actions: LessonAction[]) => actions.reduce(RULES.reduce, state);

/** Every different thing the panels can show at this stop, as the real rules make it. */
function moments(stage: PollenStage): { name: string; state: PollenState; picture: boolean }[] {
  const before = POLLEN_STAGES.slice(0, POLLEN_STAGES.indexOf(stage));
  const done = before.flatMap(id => POLLEN_STEPS[id]);
  const blank = RULES.create();
  let state: PollenState = {
    ...blank, stage, performed: done.map(({ id }) => id), evidence: done.flatMap(({ evidence }) => evidence ?? []),
    progress: { ...blank.progress, ...Object.fromEntries(before.map(id => [id, POLLEN_STEPS[id].length])) },
  };
  const all: { name: string; state: PollenState; picture: boolean }[] = [];
  const add = (name: string, next: PollenState, picture = false) => { all.push({ name, state: next, picture }); return next; };
  for (const step of POLLEN_STEPS[stage]) {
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
  if (stage === POLLEN_STAGES.at(-1)) { expect(RULES.current(state)).toBeNull(); add('the end', state, true); }
  return all;
}

async function open(page: Page) {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/labs/plant-pollination');
  await expect(page.getByTestId('pollen-lesson')).toHaveAttribute('data-ready', 'true', { timeout: 60_000 });
  await page.getByRole('button', { name: /browser/i }).first().click();
  await expect(page.getByTestId('lesson-glass')).toBeVisible();
}
const show = (page: Page, state: PollenState) => page.evaluate(async next => {
  const lesson = (window as never as { pollenTest: { put(state: unknown): void; settled(): boolean } }).pollenTest;
  lesson.put(next);
  // Until the camera is there and the scene has faded in, so what is measured is what a child sees.
  for (let i = 0; i < 4 || (!lesson.settled() && i < 200); i += 1) await new Promise(requestAnimationFrame);
}, state);

test.describe.configure({ mode: 'parallel' });
for (const [width, height] of WINDOWS) for (const stage of POLLEN_STAGES) {
  test(`${stage} at ${width}x${height}: the middle stays clear and every word fits`, async ({ page }) => {
    test.setTimeout(90_000);
    const problems: string[] = [];
    let most = { covered: 0, at: '' };
    await page.setViewportSize({ width, height });
    await open(page);
    for (const { name, state, picture } of moments(stage)) {
      await show(page, state);
      // From the very first moment, the arrow points at what to do.
      if (name === RULES.current(state)?.id && RULES.current(state)!.kind === 'do') {
        await expect.poll(() => page.evaluate(() => (window as never as { lessonTest: { arrow(): unknown } }).lessonTest.arrow() !== null), { message: `the arrow at ${name}`, timeout: 2000 }).toBe(true);
      }
      // What leads is what the rules say, on the page as in a headset.
      const leads = await page.getByTestId('lesson-glass').getAttribute('data-leads');
      if (leads !== leadOf(pollenView(state), false)) problems.push(`${width}x${height} ${name}: ${leads} leads`);
      if (RULES.current(state)?.kind === 'choice' && await page.evaluate(() => (window as never as { lessonTest: { arrow(): unknown } }).lessonTest.arrow() !== null)) problems.push(`${width}x${height} ${name}: an arrow beside a question`);
      const { problems: wrong, most: covered } = await checkMoment(page, name, { stage, deep: picture, detailed: state.settled || state.beat > 0 });
      problems.push(...wrong);
      if (covered > most.covered) most = { covered, at: name };
    }
    console.log(`${stage} ${width}x${height}: panels cover at most ${(most.covered * 100).toFixed(1)}% (${most.at})`);
    expect(problems).toEqual([]);
  });
}

test('a reason leads until it could be read, then Go on does, and the glow beats again after a while', async ({ page }) => {
  await open(page);
  const glass = page.getByTestId('lesson-glass');
  const reason = moments('explain').find(({ name }) => name === 'pollination')!;
  await show(page, reason.state);
  await expect(glass).toHaveAttribute('data-leads', 'card');
  await expect(glass).toHaveAttribute('data-leads', 'next', { timeout: 8000 });
  await expect(glass.locator('[data-lead]')).toHaveCount(1);
  await expect(glass.locator('[data-lead]')).toHaveText(/Go on/);
  const pulse = await glass.getAttribute('data-pulse');
  await expect.poll(() => glass.getAttribute('data-pulse'), { timeout: 12_000 }).not.toBe(pulse);
  // With reduced motion the border is there, and still.
  expect(await glass.locator('[data-lead]').evaluate(node => getComputedStyle(node).animationName)).toBe('none');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  expect(await glass.locator('[data-lead]').evaluate(node => { const { animationName, animationDuration, animationIterationCount } = getComputedStyle(node); return [animationName.includes('lead'), animationDuration, animationIterationCount]; })).toEqual([true, '1.5s', '3']);
});

/** Where a thing's handle is on the page, in pixels. */
const handle = (page: Page, id: string) => page.evaluate(name => {
  type Place = { clone(): Place; applyQuaternion(q: unknown): Place; add(p: unknown): Place; project(camera: unknown): { x: number; y: number } };
  const { world, camera, hands } = (window as never as { pollenTest: { world(): { tools(): { id: string; grip: Place; object: { quaternion: unknown; position: unknown } }[] }; camera: unknown; hands: { held: { id: string } | null } } }).pollenTest;
  const { grip, object } = world().tools().find(tool => tool.id === name)!;
  const on = grip.clone().applyQuaternion(object.quaternion).add(object.position).project(camera);
  return { x: ((on.x + 1) / 2) * innerWidth, y: ((1 - on.y) / 2) * innerHeight, held: hands.held?.id ?? null };
}, id);
const toolsNow = (page: Page) => page.evaluate(() => (window as never as { pollenTest: { world(): { tools(): { id: string; loose?: object; drag?: unknown }[] } } }).pollenTest.world().tools().map(({ id, loose, drag }) => ({ id, free: loose !== undefined && !drag })));

test('everything can be taken where it is seen, and follows the pointer, at every size', async ({ page }) => {
  test.setTimeout(150_000);
  await open(page);
  const seen = new Set<string>();
  for (const [width, height] of [[1440, 860], [858, 877], [390, 844], [844, 390], [1671, 467]] as const) {
    await page.setViewportSize({ width, height });
    for (const stage of POLLEN_STAGES) for (const { name, state } of moments(stage).filter(moment => RULES.current(moment.state)?.id === moment.name && RULES.current(moment.state)!.kind === 'do')) {
      await show(page, state);
      for (const { id, free } of await toolsNow(page)) {
        const what = `${id} at ${name}, ${width}x${height}`;
        // Everything back in its place first.
        await show(page, RULES.create());
        await show(page, state);
        const from = await handle(page, id);
        await page.mouse.move(from.x, from.y);
        await page.mouse.down();
        expect((await handle(page, id)).held, `${what} is taken`).toBe(id);
        // The tip of the tube keeps to its path. The others go exactly where they are pulled.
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
  expect([...seen].sort()).toEqual(['brush', 'tip']);
});

/** Where to bring the thing in hand, and where the part of it that must get there is now, in pixels. */
const aim = (page: Page, id: string) => page.evaluate(name => {
  type Place = { clone(): Place; set(x: number, y: number, z: number): Place; applyQuaternion(q: unknown): Place; add(p: unknown): Place; project(camera: unknown): { x: number; y: number } };
  const { world, camera } = (window as never as { pollenTest: { camera: unknown; world(): { ring(): number[] | null; tools(): { id: string; grip: Place; object: { quaternion: unknown; position: Place } }[] } } }).pollenTest;
  const tool = world().tools().find(one => one.id === name);
  const ring = world().ring();
  if (!tool || !ring) return null;
  const px = (p: Place) => { const on = p.project(camera); return [((on.x + 1) / 2) * innerWidth, ((1 - on.y) / 2) * innerHeight] as const; };
  const middle = tool.grip.clone().set(0, 0, 0).applyQuaternion(tool.object.quaternion).add(tool.object.position);
  return { ring: px(tool.grip.clone().set(ring[0]!, ring[1]!, ring[2]!)), now: px(middle) };
}, id);

test.describe('with the mouse alone', () => {
  for (const [width, height] of [[1440, 860], [390, 844]] as const) test(`everything done by hand can be done at ${width}x${height}`, async ({ page }) => {
    test.setTimeout(150_000);
    await page.setViewportSize({ width, height });
    await page.goto('/labs/plant-pollination');
    const lesson = page.getByTestId('pollen-lesson');
    await expect(lesson).toHaveAttribute('data-ready', 'true', { timeout: 60_000 });
    await page.getByRole('button', { name: /browser/i }).first().click();
    const settled = async () => (await lesson.getAttribute('data-settled')) === 'true';
    for (const stage of POLLEN_STAGES) for (const { name, state } of moments(stage).filter(moment => RULES.current(moment.state)?.id === moment.name && RULES.current(moment.state)!.kind === 'do')) {
      await show(page, state);
      await page.waitForTimeout(400);
      const settle = () => expect.poll(() => page.evaluate(() => (window as never as { pollenTest: { settled(): boolean } }).pollenTest.settled()), { timeout: 6000 }).toBe(true);
      const drag = async (id: string, path: (from: { x: number; y: number }) => Promise<void>) => {
        await settle(); // the camera may be on its way
        const from = await handle(page, id);
        await page.mouse.move(from.x, from.y);
        await page.mouse.down();
        expect((await handle(page, id)).held, `${id} is taken at ${name}`).toBe(id);
        await path(from);
        await page.mouse.up();
      };
      for (let round = 0; round < 24 && !(await settled()); round += 1) {
        const [id] = (await toolsNow(page)).map(tool => tool.id);
        if (!id) break;
        if (id === 'brush') {
          await drag(id, async from => {
            let [x, y] = [from.x, from.y];
            for (let i = 0; i < 60 && !(await settled()) && (await toolsNow(page)).some(tool => tool.id === id); i += 1) {
              const to = await aim(page, id);
              if (!to) break;
              x += to.ring[0] - to.now[0];
              y += to.ring[1] - to.now[1];
              await page.mouse.move(x, y, { steps: 3 });
              await page.waitForTimeout(160);
            }
          });
        } else {
          await drag(id, async from => {
            const to = (await aim(page, id))!.ring;
            // Along the tube, roughly: down the middle first, then over to the egg.
            for (let i = 0; i < 40 && !(await settled()); i += 1) {
              const s = Math.min(1, i / 24);
              await page.mouse.move(from.x + (to[0] - from.x) * s ** 2, from.y + (to[1] - from.y) * s);
              await page.waitForTimeout(70);
            }
          });
        }
        await page.waitForTimeout(150);
      }
      expect(await settled(), `${name} is done by hand`).toBe(true);
    }
  });
});
