import { mkdirSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import * as THREE from 'three';
import { leadOf } from '../../apps/web/lib/lesson-layout/lessonLayout';
import { POLLEN_STAGES, POLLEN_STEPS, RULES } from '../../apps/web/lib/pollen/pollenLesson';
import { SPOTS } from '../../apps/web/lib/pollen/pollenPlaces';
import { spotIdFor } from '../../apps/web/lib/pollen/pollenScene';
import { doByHand, v, wear, type Child, type Style } from './pollenHands';

/** Set LESSON_SHOTS to a folder to keep pictures of what each eye sees. */
const SHOTS = process.env.LESSON_SHOTS;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const CHILDREN: Record<string, Style> = {
  'a tall child, right hand, reaching, trigger': { eye: 1.55, room: [0, 0], look: 0, side: 'right', button: 'select', far: false },
  'a small child off centre, left hand, pointing, grip': { eye: 1.15, room: [0.6, -0.5], look: 130, side: 'left', button: 'squeeze', far: true },
};

async function finish(child: Child, page: import('@playwright/test').Page, stage: (typeof POLLEN_STAGES)[number], style: Style, only?: string) {
  for (const step of POLLEN_STEPS[stage]) {
    await expect(child.lesson).toHaveAttribute('data-step', step.id, { timeout: 8000 });
    await page.waitForTimeout(520);
    // Wherever the child looked to press the card, the work is in front of them.
    const blank = RULES.create();
    const spot = SPOTS[spotIdFor({ ...blank, stage, progress: { ...blank.progress, [stage]: POLLEN_STEPS[stage].indexOf(step) } }, true)];
    // A busy computer may be slow to draw the child looking back from the card.
    await expect.poll(async () => {
      const [, , , x, , z] = await child.eyeNow();
      return Math.abs((THREE.MathUtils.radToDeg(Math.atan2(x!, -z!)) - spot.facing + 900) % 360 - 180);
    }, { message: `${step.id} is in front`, timeout: 3000 }).toBeLessThan(3);
    // Only what the eyes see, without the web page that a headset never shows.
    const picture = (name: string) => (SHOTS ? page.screenshot({
      path: `${SHOTS}/${stage}-${style.eye}-${POLLEN_STEPS[stage].indexOf(step) + 1}-${name}.jpg`, type: 'jpeg', quality: 80,
      style: 'body * { visibility: hidden !important } canvas { visibility: visible !important }',
    }) : undefined);
    await picture(step.id);
    if (step.id === only) return;
    if (step.kind === 'choice') {
      await child.card(`answer:${step.options.find(({ id }) => id !== step.correct)!.id}`);
      await expect(child.lesson).toHaveAttribute('data-tone', 'error');
      expect(await child.step()).toBe(step.id);
      await page.waitForTimeout(200);
      await child.card(`answer:${step.correct}`);
      await page.waitForTimeout(500);
      if (await child.settled()) { await picture(`${step.id}-done`); await child.card('nav:next'); }
    } else if (step.kind === 'watch') {
      for (let beat = 0; beat < step.beats.length; beat += 1) {
        await page.waitForTimeout(500);
        if (beat > 0) await picture(`${step.id}-${beat + 1}`);
        await child.card('nav:next');
      }
    } else {
      await doByHand(child, page, step.id, style);
      await page.waitForTimeout(500);
      await picture(`${step.id}-done`);
      if (await child.settled()) await child.card('nav:next');
    }
  }
}

test.describe('in a stand-in headset', () => {
  test.describe.configure({ mode: 'parallel' });
  for (const [who, style] of Object.entries(CHILDREN)) {
    for (const stage of POLLEN_STAGES) {
      test(`${stage}: ${who}`, async ({ page }) => {
        test.setTimeout(120_000);
        const child = await wear(page, style);
        await child.enter(stage);
        await finish(child, page, stage, style);
        console.log(`${stage} ${style.side}: longest reach ${child.reach.far.toFixed(2)} m (${child.reach.at}), wrist ${child.wrist.bend.toFixed(0)} deg (${child.wrist.at})`);
        expect(child.wrist.bend, child.wrist.at).toBeLessThan(50);
        if (stage === 'notes') await expect(child.lesson).toHaveAttribute('data-step', '');
        else await expect(child.lesson).toHaveAttribute('data-stage', POLLEN_STAGES[POLLEN_STAGES.indexOf(stage) + 1]!);
        expect(child.problems).toEqual([]);
      });
    }
  }

  const TALL = Object.values(CHILDREN)[0]!;
  test('draws at most 120 things in both eyes at every step, wherever the child looks', async ({ page }) => {
    test.setTimeout(90_000);
    const child = await wear(page, TALL);
    await child.enter('intro');
    const over: string[] = [];
    let most = 0;
    for (const stage of POLLEN_STAGES) for (const [i, step] of POLLEN_STEPS[stage].entries()) {
      await child.turnHead(0);
      await page.evaluate(([name, at, before]) => {
        const lesson = (window as never as { pollenTest: { jump(stage: string): void; put(state: unknown): void; state(): { progress: object; performed: string[] } } }).pollenTest;
        lesson.jump(name as string);
        const now = lesson.state();
        lesson.put({ ...now, progress: { ...now.progress, [name as string]: at }, performed: [...now.performed, ...before as string[]] });
      }, [stage, i, POLLEN_STEPS[stage].slice(0, i).map(({ id }) => id)] as const);
      await page.waitForTimeout(700);
      // The same one thing leads as on the page.
      const leads = await page.evaluate(() => (window as never as { pollenTest: { lead(): string | null } }).pollenTest.lead());
      const wanted = leadOf({ kind: step.kind, settled: false, next: { label: 'Go on', on: false } }, false);
      if (leads !== wanted) over.push(`${step.id}: ${leads} leads, not ${wanted}`);
      for (const look of [0, -60, 60]) {
        await child.turnHead(look);
        await page.waitForTimeout(120);
        const { calls } = await page.evaluate(() => (window as never as { pollenTest: { info(): { calls: number } } }).pollenTest.info());
        most = Math.max(most, calls);
        if (calls > 120) over.push(`${step.id} looking ${look}: ${calls}`);
      }
    }
    console.log('headset draws at most', most);
    expect(over).toEqual([]);
    expect(child.problems).toEqual([]);
  });

  test('a small child, or one who sits down, stands on a step and looks down on the big flower', async ({ page }) => {
    const style: Style = { ...CHILDREN['a small child off centre, left hand, pointing, grip']!, look: 0 };
    const child = await wear(page, style);
    await child.enter('explain');
    const high = async () => (await child.eyeNow())[1]!;
    await expect.poll(high).toBeGreaterThan(1.5);
    await child.sit(1);
    await page.waitForTimeout(300); // the headset has seen it
    await expect.poll(high, { timeout: 5000 }).toBeGreaterThan(1.5);
    await child.sit(1.6);
    await page.waitForTimeout(300); // the headset has seen it
    // Tall enough now: the step is gone and the feet are on the grass.
    await expect.poll(high, { timeout: 5000 }).toBeLessThan(1.65);
    await child.sit(1.1);
    await page.waitForTimeout(300); // the headset has seen it
    await expect.poll(high, { timeout: 5000 }).toBeGreaterThan(1.5);
    await child.card('nav:exit');
    await page.waitForTimeout(500);
    await child.card('yes');
    await expect.poll(async () => (await child.fake('status')).ends).toBe(1);
    await expect.poll(() => page.evaluate(() => (window as never as { pollenTest: { rig: { position: { y: number } } } }).pollenTest.rig.position.y)).toBe(0);
    expect(child.problems).toEqual([]);
  });

  test('restart and leaving VR ask first, and VR can be entered again', async ({ page }) => {
    const child = await wear(page, TALL);
    await child.enter('explain');
    await child.card('nav:restart');
    await page.waitForTimeout(500);
    await child.card('no');
    expect(await child.lesson.getAttribute('data-stage')).toBe('explain');
    await page.waitForTimeout(500);
    await child.card('nav:exit');
    await page.waitForTimeout(500);
    expect((await child.fake('status')).ended).toBe(false);
    await child.card('yes');
    await expect.poll(async () => (await child.fake('status')).ends).toBe(1);
    expect(await child.lesson.getAttribute('data-stage')).toBe('explain');
    await page.getByRole('button', { name: 'Enter VR' }).click();
    await page.waitForTimeout(900);
    await expect(child.lesson).toHaveAttribute('data-step', 'parts');
    await page.waitForTimeout(500);
    await child.card('nav:restart');
    await page.waitForTimeout(500);
    await child.card('yes');
    await expect(child.lesson).toHaveAttribute('data-stage', 'intro');
    await expect(child.lesson).toHaveAttribute('data-step', 'hello');
    expect(child.problems).toEqual([]);
  });
});
