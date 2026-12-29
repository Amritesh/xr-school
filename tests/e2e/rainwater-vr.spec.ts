import { mkdirSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import * as THREE from 'three';
import { addFakeHeadset } from './fakeHeadset';
import { BUILDS, moments, RAINWATER_STAGES, type Moment } from './rainwaterMoments';

/** Runs the real headset code with a stand-in headset. It finds broken code, not discomfort. Set LESSON_SHOTS to a folder to keep pictures. */
const SHOTS = process.env.LESSON_SHOTS;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
interface Hooks {
  play(state: unknown, storm: unknown): void;
  place(id: string): number[] | null;
  button(id: string): number[] | null;
  boards(): { visible: boolean; matrix: number[]; half: number[] }[];
  eye(): number[];
  rig(): { at: number[] };
  workInWorld(): number[][];
  arrowInWorld(): number[] | null;
  info(): { calls: number };
}
const ask = <K extends keyof Hooks>(page: Page, what: K, ...given: Parameters<Hooks[K]>) => page.evaluate(
  ([name, values]) => (window as never as { rainwaterTest: Record<string, (...a: unknown[]) => unknown> }).rainwaterTest[name as string]!(...(values as unknown[])), [what, given] as const) as Promise<ReturnType<Hooks[K]>>;
const v = (at: readonly number[]) => new THREE.Vector3(...(at as [number, number, number]));

async function wear(page: Page, eye: number) {
  const problems: string[] = [];
  page.on('pageerror', error => problems.push(error.message));
  const fake = await addFakeHeadset(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/simulations/c5-ch06-a01-the-storage-of-rainwater');
  await page.getByTestId('simulation-launch').click();
  const mission = page.getByTestId('rainwater-mission');
  await expect(mission).toHaveAttribute('data-ready', 'true', { timeout: 60_000 });
  await page.getByRole('button', { name: 'Enter VR' }).click();
  await fake('head', [0, eye, 0], 0);
  await expect.poll(async () => (await ask(page, 'boards'))[0]!.visible).toBe(true);
  await page.waitForTimeout(400);
  /** The hand is where it was put after a few frames, however busy the computer is. */
  const frames = () => page.evaluate(async () => { for (let i = 0; i < 6; i += 1) await new Promise(requestAnimationFrame); });
  /** Points the right hand at a place in the village and pulls the trigger. */
  const point = async (target: readonly number[]) => {
    const rig = v((await ask(page, 'rig')).at);
    const hand = new THREE.Vector3(0.2, eye - 0.35, -0.25);
    const turn = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(hand, v(target).sub(rig), new THREE.Vector3(0, 1, 0)));
    await fake('place', 'right', { p: hand.toArray(), q: turn.toArray() });
    await frames();
    for (const event of ['selectstart', 'select', 'selectend']) await fake('send', event, 'right');
    await frames();
  };
  const button = async (id: string) => {
    await expect.poll(() => ask(page, 'button', id), { message: `the board has ${id}` }).not.toBeNull();
    await point((await ask(page, 'button', id))!);
  };
  const thing = async (id: string) => {
    await expect.poll(() => ask(page, 'place', id), { message: `${id} is there` }).not.toBeNull();
    await point((await ask(page, 'place', id))!);
  };
  return { fake, mission, point, button, thing, problems };
}
const show = async (page: Page, { state, storm }: Pick<Moment, 'state' | 'storm'>) => {
  await ask(page, 'play', state, storm ?? null);
  await page.waitForTimeout(storm ? 700 : 250);
};

test.describe.configure({ mode: 'parallel' });
for (const eye of [1.15, 1.55]) {
  test(`the boards stand beside the work at every step, for eyes at ${eye} m`, async ({ page }) => {
    test.setTimeout(90_000);
    const { problems } = await wear(page, eye);
    const wrong: string[] = [];
    let most = 0;
    for (const stage of RAINWATER_STAGES) for (const moment of moments(stage)) {
      await show(page, moment);
      const [from, boards, work, arrow] = await Promise.all([ask(page, 'eye'), ask(page, 'boards'), ask(page, 'workInWorld'), ask(page, 'arrowInWorld')]);
      const name = `${stage} ${moment.name}`;
      const at = v(from);
      const places = [...work.map(place => ['the work', place] as const), ...(arrow ? [['the arrow', arrow] as const] : [])];
      ['left', 'right', 'note'].forEach((which, i) => {
        const { visible, matrix, half } = boards[i]!;
        if (!visible) { wrong.push(`${name}: the ${which} board is hidden`); return; }
        const inverse = new THREE.Matrix4().fromArray(matrix).invert();
        const near = at.clone().applyMatrix4(inverse);
        for (const [what, place] of places) {
          const far = v(place).applyMatrix4(inverse);
          const t = near.z / (near.z - far.z);
          if (!(t > 0 && t < 1)) continue;
          const x = near.x + (far.x - near.x) * t;
          const y = near.y + (far.y - near.y) * t;
          if (Math.abs(x) < half[0]! && Math.abs(y) < half[1]!) wrong.push(`${name}: the ${which} board hides ${what} at ${place.map(n => n.toFixed(1)).join(', ')} (${(half[0]! - Math.abs(x)).toFixed(2)} m in)`);
        }
      });
      const { calls } = await ask(page, 'info');
      most = Math.max(most, calls);
      if (calls > 120) wrong.push(`${name}: draws ${calls} things`);
      if (SHOTS && moment.picture) await page.screenshot({ path: `${SHOTS}/vr${eye}-${stage}-${moment.name.replace(/\W+/g, '-')}.jpg`, type: 'jpeg', quality: 80, style: 'body * { visibility: hidden !important } canvas { visibility: visible !important }' });
    }
    console.log(`eyes at ${eye} m: draws at most ${most} things`);
    expect(wrong).toEqual([]);
    expect(problems).toEqual([]);
  });
}

test('a child in a headset finishes all nine steps by pointing', async ({ page }) => {
  test.setTimeout(120_000);
  const { fake, mission, button, thing, problems } = await wear(page, 1.3);
  const next = async (stage: string) => { await button('nav:next'); await expect(mission).toHaveAttribute('data-stage', stage); await page.waitForTimeout(500); };
  await thing('raindrop');
  await expect(mission).toHaveAttribute('data-lost-litres', '10000', { timeout: 30_000 });
  await next('drought');
  await button('answer:choose:road');
  await expect(mission).toHaveAttribute('data-feedback-tone', 'error');
  await button('answer:choose:collect');
  await next('rooftop');
  const build = async (stage: keyof typeof BUILDS) => {
    // The four gutters are the same and lie side by side, so the child takes what the arrow points at.
    for (let i = 0; i < BUILDS[stage].length; i += 1) {
      const piece = (await mission.getAttribute('data-guide'))!;
      await thing(piece);
      await expect(mission).toHaveAttribute('data-guide', /socket|bottom|middle|top/);
      const socket = (await mission.getAttribute('data-guide'))!;
      await thing(socket);
      await expect(mission).not.toHaveAttribute('data-guide', socket);
    }
  };
  await build('rooftop');
  await next('filter');
  await thing('first-flush-valve');
  await build('filter');
  await expect(mission).toHaveAttribute('data-water-clear', 'true');
  await next('school');
  await build('school');
  await next('recharge');
  await build('recharge');
  await next('storm');
  await button('answer:storm:1');
  await button('answer:route:pond');
  await expect(mission).toHaveAttribute('data-storm-active', 'pond');
  await thing('valve-schoolTank');
  await expect(mission).toHaveAttribute('data-storm-active', 'schoolTank');
  await expect(mission).toHaveAttribute('data-storm-blocked', 'true', { timeout: 20_000 });
  await button('answer:leaves');
  await expect(mission).toHaveAttribute('data-storm-blocked', 'false');
  await expect.poll(() => ask(page, 'button', 'nav:next'), { timeout: 40_000 }).not.toBeNull();
  await expect(mission).toHaveAttribute('data-storm-elapsed', '18.00', { timeout: 40_000 });
  await page.waitForTimeout(700);
  await next('summer');
  for (let i = 0; i < 5; i += 1) for (const target of ['garden', 'animals', 'cleaning']) if (await ask(page, 'button', `answer:allocate:${target}`)) await button(`answer:allocate:${target}`);
  await next('finale');
  // Starting again asks first.
  await button('nav:restart');
  await button('no');
  await expect(mission).toHaveAttribute('data-stage', 'finale');
  await button('nav:restart');
  await button('yes');
  await expect(mission).toHaveAttribute('data-stage', 'rainy-day');
  await page.waitForTimeout(400);
  await button('nav:exit');
  await button('yes');
  await expect.poll(async () => (await fake('status')).ended).toBe(true);
  await expect(page.getByTestId('lesson-guide')).toBeVisible();
  expect(problems).toEqual([]);
});

test('the boards come along when the child turns round or sits down', async ({ page }) => {
  const { fake, button, mission } = await wear(page, 1.5);
  const at = async () => new THREE.Vector3().setFromMatrixPosition(new THREE.Matrix4().fromArray((await ask(page, 'boards'))[1]!.matrix));
  const first = await at();
  await fake('head', [0, 1.5, 0], 0.4);
  await page.waitForTimeout(1300);
  expect((await at()).distanceTo(first), 'a glance leaves them alone').toBeLessThan(0.01);
  await fake('head', [0, 1.5, 0], Math.PI);
  await expect.poll(async () => (await at()).distanceTo(first)).toBeGreaterThan(1);
  await fake('head', [0, 1.0, 0], Math.PI);
  await expect.poll(async () => (await at()).y - first.y).toBeLessThan(-0.3);
  await button('answer:observe');
  await expect(mission).toHaveAttribute('data-guide', '');
});

test('a running storm waits for questions and menus, and no single press throws it away', async ({ page }) => {
  const { fake, mission, button, problems } = await wear(page, 1.5);
  const storm = moments('storm').find(({ name }) => name === 'on')!;
  const press = async (side: 'left' | 'right', index: number) => {
    await fake('button', side, index, true);
    await page.waitForTimeout(250);
    await fake('button', side, index, false);
    await page.waitForTimeout(250);
  };
  // Even with a best score from before, so that Go on would work otherwise.
  await ask(page, 'play', [...storm.state, { type: 'storm-finished', routedLitres: 900 }], { ...storm.storm!, paused: false });
  for (const [side, index] of [['right', 4], ['right', 5], ['right', 3], ['left', 5]] as const) await press(side, index);
  await expect(mission).toHaveAttribute('data-stage', 'storm');
  await expect(mission).toHaveAttribute('data-storm-paused', 'false');
  expect((await fake('status')).ended).toBe(false);
  await button('nav:exit');
  await expect(mission).toHaveAttribute('data-storm-paused', 'true');
  await button('no');
  await expect(mission).toHaveAttribute('data-storm-paused', 'false');
  // A pause the child chose stays, and then the step may be left.
  await button('answer:pause');
  await expect(mission).toHaveAttribute('data-storm-paused', 'true');
  await button('nav:exit');
  await button('no');
  await expect(mission).toHaveAttribute('data-storm-paused', 'true');
  await button('nav:back');
  await expect(mission).toHaveAttribute('data-stage', 'recharge');
  expect(problems).toEqual([]);
});

test('the boards go back beside the work when the child does', async ({ page }) => {
  const { fake } = await wear(page, 1.5);
  await show(page, { state: moments('rooftop')[0]!.state });
  const at = async () => new THREE.Vector3().setFromMatrixPosition(new THREE.Matrix4().fromArray((await ask(page, 'boards'))[1]!.matrix));
  await page.waitForTimeout(300);
  const home = await at();
  await fake('head', [0, 1.5, 0], 1.75);
  await expect.poll(async () => (await at()).distanceTo(home)).toBeGreaterThan(1);
  await fake('head', [0, 1.5, 0], 0.3);
  await expect.poll(async () => (await at()).distanceTo(home)).toBeLessThan(0.1);
});
