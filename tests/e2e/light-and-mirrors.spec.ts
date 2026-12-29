import { mkdirSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { LIGHT_GUIDES, LIGHT_STAGES, LIGHT_STEPS, type LightStep } from '../../apps/web/lib/lightLesson';
import { narrationKey } from '../../apps/web/lib/narrationKey';

/** Set LIGHT_SHOTS to a folder to keep a picture of every step. */
const SHOTS = process.env.LIGHT_SHOTS;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
let shot = 0;
const picture = async (page: Page, name: string) => {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${String((shot += 1)).padStart(2, '0')}-${name}.jpg`, type: 'jpeg', quality: 82 });
};
const lesson = (page: Page) => page.getByTestId('light-lesson');
const glass = (page: Page) => page.getByTestId('lesson-glass');
const press = (page: Page, name: string) => glass(page).getByRole('button', { name, exact: true }).click();
const at = (page: Page, step: string) => expect(lesson(page)).toHaveAttribute('data-step', step, { timeout: 15_000 });
const reached = async (page: Page) => ((await lesson(page).getAttribute('data-reached')) ?? '').split(' ').filter(Boolean);
const label = (step: LightStep & { kind: 'do' }, id: string) => step.buttons.find(button => button.id === id)!.label;

async function open(page: Page) {
  await page.goto('/labs/light-and-mirrors');
  await expect(lesson(page)).toHaveAttribute('data-ready', 'true', { timeout: 60_000 });
  await page.getByRole('button', { name: /browser/i }).first().click();
  await page.waitForTimeout(900);
}

/** Buttons to press, in order, until the step is done. */
const RECIPE: Record<string, readonly string[]> = {
  'touch-word': ['touch'], 'cast-shadows': ['clear', 'leaf', 'umbrella'], 'explore-float': ['left', 'right', 'right'], 'use-flat': ['hang', 'right'], 'use-curved': ['hang'],
  'pick-board': ['board-1', 'board-2', 'board-3'], 'aim-dish': ['down'], 'find-focus': ['right'], 'boil-kettle': ['place'], 'both-sides': ['inside', 'outside'],
  'drop-near': ['hold'], 'drop-far': ['hold'], 'thin-lens': ['hold'], 'spray-side': ['spray'], 'mix-colours': ['spin'],
  'lamp-far': ['drop', 'flat'], 'lamp-hot': ['flat', 'dish'], 'lamp-colour': ['flat', 'drop'],
};

async function finishStep(page: Page, step: LightStep) {
  await at(page, step.id);
  await page.waitForTimeout(700);
  // At every moment a short pop-up says what to do.
  await expect(glass(page).getByTestId('lesson-guide')).toHaveText(/\w/);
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
      await page.waitForTimeout(1300);
      await picture(page, `${step.id}-${beat + 1}`);
      await press(page, beat + 1 < step.beats.length ? 'Next part' : 'Go on');
    }
  } else {
    await picture(page, step.id);
    const done = async () => (await lesson(page).getAttribute('data-step')) !== step.id || (await lesson(page).getAttribute('data-settled')) === 'true';
    for (let round = 0; round < 30 && !(await done()); round += 1) {
      const ids = RECIPE[step.id] ?? (await advice(page, step));
      for (const id of ids) {
        if (await done()) break;
        const button = glass(page).getByRole('button', { name: label(step, id), exact: true });
        if (!(await button.count()) || (await button.isDisabled())) continue;
        const before = (await reached(page)).length;
        await button.click({ timeout: 3000 }).catch(() => undefined);
        // Things that travel need time to arrive and to be seen; a nudge does not.
        const nudge = ['left', 'right', 'up', 'down', 'spin'].includes(id) && step.id !== 'explore-float';
        for (let i = 0; i < (nudge ? 4 : 16); i += 1) {
          await page.waitForTimeout(nudge ? 200 : 220);
          if (!nudge && i === (step.id === 'paint-bow' ? 12 : 4)) await picture(page, `${step.id}-${id}`);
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
/** Follows what the screen says, as a child would. */
async function advice(page: Page, step: LightStep & { kind: 'do' }): Promise<string[]> {
  const words = await glass(page).innerText();
  const hint = Object.entries(step.hints).find(([, text]) => words.includes(text))?.[0];
  if (step.id === 'light-flower') return hint === 'left' ? ['right'] : hint === 'right' ? ['left'] : hint === 'high' ? ['down'] : hint === 'low' ? ['up'] : ['left'];
  if (step.id === 'aim-scooter-mirror') return ['left', 'down'];
  if (step.id === 'use-flat') return ['right'];
  if (step.id === 'paint-bow') return hint === 'turn' || words.includes('Turn until your shadow is ahead') ? ['left'] : ['spray'];
  return hint === 'low' ? ['left'] : ['right'];
}

const hook = 'lightTest' as never;
test.describe('with the page buttons', () => {
  test.describe.configure({ mode: 'parallel' });
  for (const stage of LIGHT_STAGES) {
    test(`${stage} can be played to the end`, async ({ page }) => {
      test.setTimeout(100_000);
      const problems: string[] = [];
      page.on('console', message => { if (message.type() === 'error') problems.push(message.text()); });
      page.on('pageerror', error => problems.push(String(error)));
      shot = LIGHT_STAGES.indexOf(stage) * 40;
      await open(page);
      if (stage === 'flower') await picture(page, 'start');
      else await page.evaluate(([name, to]) => (window as never as Record<string, { jump(stage: string): void }>)[name!]!.jump(to!), [hook, stage] as const);
      let [calls, triangles] = [0, 0];
      for (const step of LIGHT_STEPS[stage]) {
        await finishStep(page, step);
        const info = await page.evaluate(name => (window as never as Record<string, { info(): { calls: number; triangles: number } }>)[name]!.info(), hook as string);
        [calls, triangles] = [Math.max(calls, info.calls), Math.max(triangles, info.triangles)];
      }
      console.log(stage, 'most drawn', calls, triangles);
      expect(calls).toBeLessThanOrEqual(120);
      expect(triangles).toBeLessThanOrEqual(250_000);
      if (stage === 'mission') await expect(glass(page).getByRole('heading', { name: 'You lit all three lamps!' })).toBeVisible();
      else {
        await page.waitForTimeout(500);
        await press(page, 'Go on');
        await expect(lesson(page)).toHaveAttribute('data-stage', LIGHT_STAGES[LIGHT_STAGES.indexOf(stage) + 1]!);
      }
      expect(problems.filter(text => !/favicon|404/.test(text))).toEqual([]);
    });
  }
});

test('Pixi says what is on the screen, says advice once, and says it again on Repeat', async ({ page }) => {
  await open(page);
  const said = () => page.evaluate(() => (window as unknown as { lightTest: { said(): string[] } }).lightTest.said());
  const first = LIGHT_STEPS.flower[0] as LightStep & { kind: 'do' };
  expect(await said()).toEqual([LIGHT_GUIDES.flower.question, first.ask]);
  await press(page, label(first, 'leaf'));
  await expect.poll(said).toContain(first.goals.find(({ id }) => id === 'leaf')!.reply!);
  const before = (await said()).length;
  await page.getByTestId('narration-replay').click({ timeout: 2000 }).catch(async () => {
    await glass(page).getByRole('button', { name: /^(More|Show more)$/ }).first().click();
    await glass(page).getByRole('button', { name: 'Repeat', exact: true }).click();
  });
  expect((await said()).slice(before)).toContain(first.ask);
  for (const line of new Set(await said())) {
    const clip = await page.request.get(`/narration/${narrationKey(line)}.mp3`);
    expect(clip.status(), line).toBe(200);
  }
});
