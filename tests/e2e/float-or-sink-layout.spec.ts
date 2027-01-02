import { expect, test, type Page } from '@playwright/test';
import type { LessonAction } from '../../apps/web/lib/lesson/lessonRules';
import { FLOAT_STAGES, FLOAT_STEPS, RULES, type FloatStage, type FloatState } from '../../apps/web/lib/float/floatLesson';
import { leadOf } from '../../apps/web/lib/lesson-layout/lessonLayout';
import { floatView } from '../../apps/web/lib/float/floatView';
import { checkMoment, SIZES } from './lessonLayoutChecks';

/** Also the owner's window: wide, but very short. */
const WINDOWS = [...SIZES, [1671, 467]] as const;

/** Measures the lesson layout at every moment of every stop, at each size. Set LESSON_SHOTS to a folder to keep a picture of each step. */
const run = (state: FloatState, ...actions: LessonAction[]) => actions.reduce(RULES.reduce, state);

/** Every different thing the panels can show at this stop, as the real rules make it. */
function moments(stage: FloatStage): { name: string; state: FloatState; picture: boolean }[] {
  const before = FLOAT_STAGES.slice(0, FLOAT_STAGES.indexOf(stage));
  const done = before.flatMap(id => FLOAT_STEPS[id]);
  const blank = RULES.create();
  let state: FloatState = {
    ...blank, stage, performed: done.map(({ id }) => id), evidence: done.flatMap(({ evidence }) => evidence ?? []),
    progress: { ...blank.progress, ...Object.fromEntries(before.map(id => [id, FLOAT_STEPS[id].length])) },
  };
  const all: { name: string; state: FloatState; picture: boolean }[] = [];
  const add = (name: string, next: FloatState, picture = false) => { all.push({ name, state: next, picture }); return next; };
  for (const step of FLOAT_STEPS[stage]) {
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
  if (stage === FLOAT_STAGES.at(-1)) { expect(RULES.current(state)).toBeNull(); add('the end', state, true); }
  return all;
}

async function open(page: Page) {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/simulations/c5-ch07-a01-a-concept-about-what-floats-what-sinks');
  await expect(page.getByTestId('float-lesson')).toHaveAttribute('data-ready', 'true', { timeout: 60_000 });
  await page.getByRole('button', { name: /browser/i }).first().click();
  await expect(page.getByTestId('lesson-glass')).toBeVisible();
}
const show = (page: Page, state: FloatState) => page.evaluate(async next => {
  const lesson = (window as never as { floatTest: { put(state: unknown): void; settled(): boolean } }).floatTest;
  lesson.put(next);
  // Until the camera is there and the scene has faded in, so what is measured is what a child sees.
  for (let i = 0; i < 4 || (!lesson.settled() && i < 200); i += 1) await new Promise(requestAnimationFrame);
}, state);

test.describe.configure({ mode: 'parallel' });
for (const [width, height] of WINDOWS) for (const stage of FLOAT_STAGES) {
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
      if (leads !== leadOf(floatView(state), false)) problems.push(`${width}x${height} ${name}: ${leads} leads`);
      if (RULES.current(state)?.kind === 'choice' && await page.evaluate(() => (window as never as { lessonTest: { arrow(): unknown } }).lessonTest.arrow() !== null)) problems.push(`${width}x${height} ${name}: an arrow beside a question`);
      const { problems: wrong, most: covered } = await checkMoment(page, name, { stage, deep: picture, detailed: state.settled || state.beat > 0 });
      problems.push(...wrong);
      if (covered > most.covered) most = { covered, at: name };
    }
    console.log(`${stage} ${width}x${height}: panels cover at most ${(most.covered * 100).toFixed(1)}% (${most.at})`);
    expect(problems).toEqual([]);
  });
}

test('after an answer Go on leads, alone, and the glow beats again after a while', async ({ page }) => {
  await open(page);
  const glass = page.getByTestId('lesson-glass');
  const reason = moments('activity').find(({ name }) => name === 'quiz-heavy, answered')!;
  await show(page, reason.state);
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
  const { world, camera, hands } = (window as never as { floatTest: { world(): { tools(): { id: string; grip: Place; object: { quaternion: unknown; position: unknown } }[] }; camera: unknown; hands: { held: { id: string } | null } } }).floatTest;
  const { grip, object } = world().tools().find(tool => tool.id === name)!;
  const on = grip.clone().applyQuaternion(object.quaternion).add(object.position).project(camera);
  return { x: ((on.x + 1) / 2) * innerWidth, y: ((1 - on.y) / 2) * innerHeight, held: hands.held?.id ?? null };
}, id);
const toolsNow = (page: Page) => page.evaluate(() => (window as never as { floatTest: { world(): { tools(): { id: string; loose?: object }[] } } }).floatTest.world().tools().map(({ id, loose }) => ({ id, free: loose !== undefined })));

test('everything can be taken where it is seen, and follows the pointer, at every size', async ({ page }) => {
  test.setTimeout(150_000);
  await open(page);
  const seen = new Set<string>();
  for (const [width, height] of [[1440, 860], [858, 877], [390, 844], [844, 390], [1671, 467]] as const) {
    await page.setViewportSize({ width, height });
    for (const stage of FLOAT_STAGES) for (const { name, state } of moments(stage).filter(moment => RULES.current(moment.state)?.kind === 'do' && !moment.state.settled && /, guess$|, shape$|^clay$/.test(moment.name))) {
      await show(page, state);
      // A fresh start, and the clay needs a second to come out of the water.
      await show(page, RULES.create());
      await show(page, state);
      if (name === 'clay') await page.waitForTimeout(1300);
      for (const { id, free } of await toolsNow(page)) {
        const what = `${id} at ${name}, ${width}x${height}`;
        // Everything back in its place first.
        await show(page, RULES.create());
        await show(page, state);
        if (name === 'clay') await page.waitForTimeout(1300);
        const from = await handle(page, id);
        await page.mouse.move(from.x, from.y);
        await page.mouse.down();
        expect((await handle(page, id)).held, `${what} is taken`).toBe(id);
        if (free) {
          // Away from the tank, where it has to go up and over the edge.
          const to = [Math.min(from.x + 25, width - 6), from.y - 40] as const;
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
  expect([...seen].sort()).toEqual(['bangle', 'brick', 'clay', 'melon', 'pencil', 'press']);
});
