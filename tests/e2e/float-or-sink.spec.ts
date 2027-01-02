import { mkdirSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import type { LessonStep } from '../../apps/web/lib/lesson/lessonRules';
import { FLOAT_STAGES, FLOAT_STEPS } from '../../apps/web/lib/float/floatLesson';

/** Set LESSON_SHOTS to a folder to keep a picture of every step. */
const SHOTS = process.env.LESSON_SHOTS;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
let shot = 0;
const picture = async (page: Page, name: string) => {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${String((shot += 1)).padStart(2, '0')}-${name}.jpg`, type: 'jpeg', quality: 82 });
};
const lesson = (page: Page) => page.getByTestId('float-lesson');
const glass = (page: Page) => page.getByTestId('lesson-glass');
const press = (page: Page, name: string) => glass(page).getByRole('button', { name, exact: true }).click();
const at = (page: Page, step: string) => expect(lesson(page)).toHaveAttribute('data-step', step, { timeout: 15_000 });
const reached = async (page: Page) => ((await lesson(page).getAttribute('data-reached')) ?? '').split(' ').filter(Boolean);
const label = (step: LessonStep & { kind: 'do' }, id: string) => step.buttons.find(button => button.id === id)!.label;

async function open(page: Page) {
  await page.goto('/simulations/c5-ch07-a01-a-concept-about-what-floats-what-sinks');
  await expect(lesson(page)).toHaveAttribute('data-ready', 'true', { timeout: 60_000 });
  await page.getByRole('button', { name: /browser/i }).first().click();
  await page.waitForTimeout(900);
}

async function finishStep(page: Page, step: LessonStep) {
  await at(page, step.id);
  await page.waitForTimeout(700);
  // For work by hand a short pop-up says what to do. A question has none beside it.
  if (step.kind === 'do') await expect(glass(page).getByTestId('lesson-guide')).toHaveText(/\w/);
  else await expect(glass(page).getByTestId('lesson-guide')).toHaveCount(0);
  await expect(glass(page).locator('[data-lead]')).toHaveCount(1);
  if (step.kind === 'choice') {
    await picture(page, step.id);
    await press(page, step.options.find(({ id }) => id !== step.correct)!.label);
    await expect(lesson(page)).toHaveAttribute('data-tone', 'error');
    await page.waitForTimeout(100);
    await press(page, step.options.find(({ id }) => id === step.correct)!.label);
    await page.waitForTimeout(500);
    // The answer waits to be read.
    if ((await lesson(page).getAttribute('data-settled')) === 'true') await press(page, 'Go on');
  } else if (step.kind === 'watch') {
    for (let beat = 0; beat < step.beats.length; beat += 1) {
      await page.waitForTimeout(900);
      await picture(page, `${step.id}-${beat + 1}`);
      await press(page, beat + 1 < step.beats.length ? 'Next' : 'Go on');
    }
  } else {
    await picture(page, step.id);
    const done = async () => (await lesson(page).getAttribute('data-step')) !== step.id || (await lesson(page).getAttribute('data-settled')) === 'true';
    for (let round = 0; round < 30 && !(await done()); round += 1) {
      for (const { id } of step.buttons) {
        if (await done()) break;
        const button = glass(page).getByRole('button', { name: label(step, id), exact: true });
        if (!(await button.count()) || (await button.isDisabled())) continue;
        const before = (await reached(page)).length;
        await button.click({ timeout: 3000 }).catch(() => undefined);
        // Things that travel need time to arrive and to be seen.
        for (let i = 0; i < 64; i += 1) {
          await page.waitForTimeout(220);
          if (i === 4) await picture(page, `${step.id}-${id}`);
          // The clay takes three presses.
          if (id === 'press' && i > 2) break;
          if ((await done()) || (await reached(page)).length > before) break;
        }
      }
    }
    await page.waitForTimeout(350);
    await page.waitForTimeout(500);
    await picture(page, `${step.id}-done`);
    // The result waits for the child.
    if ((await lesson(page).getAttribute('data-settled')) === 'true') await press(page, 'Go on');
  }
}
const hook = 'floatTest' as never;
test.describe('with the page buttons', () => {
  test.describe.configure({ mode: 'parallel' });
  for (const stage of FLOAT_STAGES) {
    test(`${stage} can be played to the end`, async ({ page }) => {
      test.setTimeout(120_000);
      const problems: string[] = [];
      page.on('console', message => { if (message.type() === 'error') problems.push(message.text()); });
      page.on('pageerror', error => problems.push(String(error)));
      shot = FLOAT_STAGES.indexOf(stage) * 40;
      await open(page);
      if (stage === 'intro') await picture(page, 'start');
      else await page.evaluate(([name, to]) => (window as never as Record<string, { jump(stage: string): void }>)[name!]!.jump(to!), [hook, stage] as const);
      let [calls, triangles] = [0, 0];
      for (const step of FLOAT_STEPS[stage]) {
        await finishStep(page, step);
        const info = await page.evaluate(name => (window as never as Record<string, { info(): { calls: number; triangles: number } }>)[name]!.info(), hook as string);
        [calls, triangles] = [Math.max(calls, info.calls), Math.max(triangles, info.triangles)];
      }
      console.log(stage, 'most drawn', calls, triangles);
      expect(calls).toBeLessThanOrEqual(120);
      expect(triangles).toBeLessThanOrEqual(250_000);
      if (stage === 'notes') await expect(glass(page).getByRole('heading', { name: 'You did it!' })).toBeVisible();
      else await expect(lesson(page)).toHaveAttribute('data-stage', FLOAT_STAGES[FLOAT_STAGES.indexOf(stage) + 1]!);
      expect(problems.filter(text => !/favicon|404/.test(text))).toEqual([]);
    });
  }
});

test('plays on by itself: through the explanations, after a guess was tested, and on to the next thing', async ({ page }) => {
  test.setTimeout(90_000);
  await open(page);
  const from = (stage: string, step: number, beat: number) => page.evaluate(([name, to, part]) => {
    const t = (window as never as { floatTest: { jump(s: string): void; state(): { progress: object }; put(s: unknown): void; plays(on: boolean): void } }).floatTest;
    t.jump(name as string);
    const now = t.state();
    t.put({ ...now, beat: part, progress: { ...now.progress, [name as string]: to } });
    t.plays(true);
  }, [stage, step, beat] as const);
  await from('explain', 3, 2);
  await at(page, 'plan');
  await at(page, 'melon');
  // A press right after a change is not counted, so a double click never answers the next question.
  await page.waitForTimeout(700);
  await press(page, 'Sink');
  await press(page, 'Drop it');
  await expect(lesson(page)).toHaveAttribute('data-settled', 'true', { timeout: 9000 });
  // The guess stays on show, and is not called wrong.
  await expect(glass(page).getByText('It floats! Your guess: sink')).toBeVisible();
  await expect(lesson(page)).not.toHaveAttribute('data-tone', 'error');
  await at(page, 'bangle');
});

test('both links open this chapter', async ({ page }) => {
  await page.goto('/simulations/experiments-with-water-float-or-sink');
  await expect(lesson(page)).toHaveAttribute('data-ready', 'true', { timeout: 60_000 });
  expect(page.url()).toContain('c5-ch07-a01-a-concept-about-what-floats-what-sinks');
});
