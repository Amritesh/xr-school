import { mkdirSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import type { LessonStep } from '../../apps/web/lib/lesson/lessonRules';
import { SOLAR_STAGES, SOLAR_STEPS } from '../../apps/web/lib/solar/solarLesson';

/** Set LESSON_SHOTS to a folder to keep a picture of every step. */
const SHOTS = process.env.LESSON_SHOTS;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
let shot = 0;
const picture = async (page: Page, name: string) => {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${String((shot += 1)).padStart(2, '0')}-${name}.jpg`, type: 'jpeg', quality: 82 });
};
const lesson = (page: Page) => page.getByTestId('solar-lesson');
const glass = (page: Page) => page.getByTestId('lesson-glass');
const press = (page: Page, name: string) => glass(page).getByRole('button', { name, exact: true }).click();
const at = (page: Page, step: string) => expect(lesson(page)).toHaveAttribute('data-step', step, { timeout: 15_000 });
const reached = async (page: Page) => ((await lesson(page).getAttribute('data-reached')) ?? '').split(' ').filter(Boolean);
const label = (step: LessonStep & { kind: 'do' }, id: string) => step.buttons.find(button => button.id === id)!.label;

async function open(page: Page) {
  await page.goto('/simulations/c8-10-science-solar-system');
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
const hook = 'solarTest' as never;
test.describe('with the page buttons', () => {
  test.describe.configure({ mode: 'parallel' });
  for (const stage of SOLAR_STAGES) {
    test(`${stage} can be played to the end`, async ({ page }) => {
      test.setTimeout(120_000);
      const problems: string[] = [];
      page.on('console', message => { if (message.type() === 'error') problems.push(message.text()); });
      page.on('pageerror', error => problems.push(String(error)));
      shot = SOLAR_STAGES.indexOf(stage) * 40;
      await open(page);
      if (stage === 'intro') await picture(page, 'start');
      else await page.evaluate(([name, to]) => (window as never as Record<string, { jump(stage: string): void }>)[name!]!.jump(to!), [hook, stage] as const);
      let [calls, triangles] = [0, 0];
      for (const step of SOLAR_STEPS[stage]) {
        await finishStep(page, step);
        const info = await page.evaluate(name => (window as never as Record<string, { info(): { calls: number; triangles: number } }>)[name]!.info(), hook as string);
        [calls, triangles] = [Math.max(calls, info.calls), Math.max(triangles, info.triangles)];
      }
      console.log(stage, 'most drawn', calls, triangles);
      expect(calls).toBeLessThanOrEqual(120);
      expect(triangles).toBeLessThanOrEqual(250_000);
      if (stage === 'notes') await expect(glass(page).getByRole('heading', { name: 'You did it!' })).toBeVisible();
      else await expect(lesson(page)).toHaveAttribute('data-stage', SOLAR_STAGES[SOLAR_STAGES.indexOf(stage) + 1]!);
      expect(problems.filter(text => !/favicon|404/.test(text))).toEqual([]);
    });
  }
});

/** It once stopped at Mars until the child pressed Go on. */
test('plays on by itself from Mars to Jupiter, and from the last explanation to the child’s own turn', async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto('/simulations/c8-10-science-solar-system');
  const lesson = page.getByTestId('solar-lesson');
  await expect(lesson).toHaveAttribute('data-ready', 'true', { timeout: 60_000 });
  await page.getByRole('button', { name: /browser/i }).first().click();
  const from = (step: number, beat: number) => page.evaluate(([to, part]) => {
    const t = (window as never as { solarTest: { jump(s: string): void; state(): { progress: object }; put(s: unknown): void; plays(on: boolean): void } }).solarTest;
    t.jump('explain');
    const now = t.state();
    t.put({ ...now, beat: part, progress: { ...now.progress, explain: to } });
    t.plays(true);
  }, [step, beat] as const);
  await from(0, 9);
  await expect(page.getByText('This is Jupiter').first()).toBeVisible({ timeout: 20_000 });
  await from(5, 1);
  await expect(page.getByText('Drag the handle to Slow').first()).toBeVisible({ timeout: 35_000 });
});
