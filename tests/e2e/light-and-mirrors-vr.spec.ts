import { mkdirSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import * as THREE from 'three';
import { LIGHT_STAGES, LIGHT_STEPS } from '../../apps/web/lib/lightLesson';
import { SHAFT, SPOTS } from '../../apps/web/lib/lightPlaces';
import { doByHand, v, wear, type Child, type Style } from './lightHands';

/** Set LIGHT_SHOTS to a folder to keep pictures of what each eye sees. */
const SHOTS = process.env.LIGHT_SHOTS;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const CHILDREN: Record<string, Style> = {
  'a tall child, right hand, reaching, trigger': { eye: 1.55, room: [0, 0], look: 0, side: 'right', button: 'select', far: false },
  'a small child off centre, left hand, pointing, grip': { eye: 1.15, room: [0.6, -0.5], look: 130, side: 'left', button: 'squeeze', far: true },
};

async function finish(child: Child, page: import('@playwright/test').Page, stage: (typeof LIGHT_STAGES)[number], style: Style, only?: string) {
  for (const step of LIGHT_STEPS[stage]) {
    await expect(child.lesson).toHaveAttribute('data-step', step.id, { timeout: 8000 });
    await page.waitForTimeout(520);
    // Wherever the child looked to press the card, the work is in front of them.
    if (stage !== 'rainbow' || step.phase === 'why' || step.phase === 'use') {
      const spot = SPOTS[stage === 'ambulance' && step.id === 'touch-word' ? 'word' : stage];
      // A busy computer may be slow to draw the child looking back from the card.
      await expect.poll(async () => {
        const [, , , x, , z] = await child.eyeNow();
        return Math.abs((THREE.MathUtils.radToDeg(Math.atan2(x!, -z!)) - spot.facing + 900) % 360 - 180);
      }, { message: `${step.id} is in front`, timeout: 3000 }).toBeLessThan(3);
    }
    // Only what the eyes see, without the web page that a headset never shows.
    const picture = (name: string) => (SHOTS ? page.screenshot({
      path: `${SHOTS}/${stage}-${style.eye}-${LIGHT_STEPS[stage].indexOf(step) + 1}-${name}.jpg`, type: 'jpeg', quality: 80,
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
    for (const stage of LIGHT_STAGES) {
      test(`${stage}: ${who}`, async ({ page }) => {
        test.setTimeout(100_000);
        const child = await wear(page, style);
        await child.enter(stage);
        await finish(child, page, stage, style);
        await expect(child.lesson).toHaveAttribute('data-step', '');
        console.log(`${stage} ${style.side}: longest reach ${child.reach.far.toFixed(2)} m (${child.reach.at}), wrist ${child.wrist.bend.toFixed(0)} deg (${child.wrist.at})`);
        expect(child.wrist.bend, child.wrist.at).toBeLessThan(50);
        if (stage !== 'mission') {
          await page.waitForTimeout(520);
          await child.card('nav:next');
          await expect(child.lesson).toHaveAttribute('data-stage', LIGHT_STAGES[LIGHT_STAGES.indexOf(stage) + 1]!);
        }
        expect(child.problems).toEqual([]);
      });
    }
  }

  const TALL = Object.values(CHILDREN)[0]!;
  const sheets = async (child: Child) => { await child.enter('flower'); await expect(child.lesson).toHaveAttribute('data-step', 'cast-shadows'); await child.fake('place', 'right', await child.toRoom(await child.rest('right'))); };
  const away = async (child: Child, id: string) => { const { position } = await child.tool(id); return position; };
  const rig = (page: import('@playwright/test').Page) => page.evaluate(() => {
    const { rig: now, camera } = (window as never as { lightTest: { rig: { rotation: { y: number } }; camera: { matrixWorld: { elements: number[] } } } }).lightTest;
    return { turn: now.rotation.y, eye: [camera.matrixWorld.elements[12]!, camera.matrixWorld.elements[14]!] };
  });

  test('draws at most 120 things in both eyes at every step, wherever the child looks', async ({ page }) => {
    test.setTimeout(90_000);
    const child = await wear(page, TALL);
    await child.enter('flower');
    const over: string[] = [];
    let most = 0;
    for (const stage of LIGHT_STAGES) for (const [i, step] of LIGHT_STEPS[stage].entries()) {
      await child.turnHead(0);
      await page.evaluate(([name, at, before]) => {
        const lesson = (window as never as { lightTest: { jump(stage: string): void; put(state: unknown): void; state(): { progress: object; performed: string[] } } }).lightTest;
        lesson.jump(name as string);
        const now = lesson.state();
        lesson.put({ ...now, progress: { ...now.progress, [name as string]: at }, performed: [...now.performed, ...before as string[]] });
      }, [stage, i, LIGHT_STEPS[stage].slice(0, i).map(({ id }) => id)] as const);
      await page.waitForTimeout(700);
      for (const look of [0, -60, 60]) {
        await child.turnHead(look);
        await page.waitForTimeout(120);
        const { calls } = await page.evaluate(() => (window as never as { lightTest: { info(): { calls: number } } }).lightTest.info());
        most = Math.max(most, calls);
        if (calls > 120) over.push(`${step.id} looking ${look}: ${calls}`);
      }
    }
    console.log('headset draws at most', most);
    expect(over).toEqual([]);
    expect(child.problems).toEqual([]);
  });

  test('the words keep up: an empty hand, a hung mirror, the mission table, sitting down, and Show me without turning', async ({ page }) => {
    test.setTimeout(60_000);
    const child = await wear(page, TALL);
    await child.enter('flower');
    type Test = { jump(stage: string): void; put(state: unknown): void; state(): { progress: object; performed: string[] }; doing(): { id: string; act: string; side?: string } | null; note(): number[] };
    const doing = () => page.evaluate(() => { const now = (window as never as { lightTest: Test }).lightTest.doing(); return now && `${now.id} ${now.act}`; });
    const put = (stage: (typeof LIGHT_STAGES)[number], id: string, more = {}) => page.evaluate(([name, at, before, extra]) => {
      const lesson = (window as never as { lightTest: Test }).lightTest;
      lesson.jump(name as string);
      const now = lesson.state();
      lesson.put({ ...now, progress: { ...now.progress, [name as string]: at }, performed: [...now.performed, ...before as string[]], ...extra as object });
    }, [stage, LIGHT_STEPS[stage].findIndex(step => step.id === id), LIGHT_STEPS[stage].slice(0, LIGHT_STEPS[stage].findIndex(step => step.id === id)).map(step => step.id), more] as const);
    // Let go in the ring before the end: it is to be taken again.
    await put('cooker', 'find-focus');
    await page.waitForTimeout(900);
    await child.take('card');
    const card = await child.tool('card');
    const ring = await page.evaluate(() => (window as never as { lightTest: { world(): { ring(): number[] } } }).lightTest.world().ring());
    await child.go(card.handFor({ position: v(ring).add(new THREE.Vector3(0, -0.17, 0)), quaternion: card.quaternion }), 400);
    await expect.poll(doing).toBe('card aim');
    await child.letGo();
    await expect.poll(doing).toBe('card take');
    // The mirror is hung: now the wheel.
    await put('bend', 'use-flat', { reached: ['hung'] });
    await expect.poll(doing).toBe('wheel take');
    // The wheel is straight ahead, so there is nothing to look round for.
    const side = () => page.evaluate(() => (window as never as { lightTest: Test }).lightTest.doing()?.side ?? null);
    expect(await side()).toBeNull();
    await put('rainbow', 'mix-colours');
    await expect.poll(doing).toMatch(/take$/);
    await page.waitForTimeout(900);
    expect(await side()).toBeNull();
    // The arrow is over the tools, not over the empty place.
    await put('mission', 'lamp-far');
    await expect.poll(doing).toBe('tool take');
    // It visits all three, so it never says which one to choose.
    const visited = new Set<string>();
    await expect.poll(async () => { const spot = await page.evaluate(() => { const on = (window as never as { lightTest: { world(): { pointing(): { x: number; z: number } | null } } }).lightTest.world().pointing(); return on && `${on.x.toFixed(1)} ${on.z.toFixed(1)}`; }); if (spot) visited.add(spot); return visited.size; }, { timeout: 8000, intervals: [200] }).toBeGreaterThan(2);
    // Sitting down brings the pop-up down too.
    const high = async () => (await page.evaluate(() => (window as never as { lightTest: Test }).lightTest.note()))[1]! - (await child.eyeNow())[1]!;
    const before = await high();
    await child.sit(1);
    await page.waitForTimeout(1300);
    expect(await high()).toBeLessThan(before + 0.15);
    await child.sit(TALL.eye);
    // Show me at the rainbow, without turning round: the next part is still in front.
    await put('rainbow', 'paint-bow', { helpOffered: true });
    await page.waitForTimeout(900);
    await child.card('nav:help');
    await expect(child.lesson).toHaveAttribute('data-settled', 'true', { timeout: 9000 });
    await page.waitForTimeout(500);
    await child.card('nav:next');
    await expect(child.lesson).toHaveAttribute('data-step', 'why-colours');
    await page.waitForTimeout(700);
    const [, , , x, , z] = await child.eyeNow();
    expect(Math.abs(THREE.MathUtils.radToDeg(Math.atan2(x!, -z!)) - SPOTS.rainbow.facing), 'the drop is in front').toBeLessThan(5);
    expect(child.problems).toEqual([]);
  });

  test('a quick triple press on the card does one thing', async ({ page }) => {
    const child = await wear(page, TALL);
    await child.enter('bend');
    const put = (stage: string, step: number) => page.evaluate(([name, at]) => {
      const lesson = (window as never as { lightTest: { jump(stage: string): void; put(state: unknown): void; state(): { progress: object; performed: string[] } } }).lightTest;
      lesson.jump(name as string);
      const now = lesson.state();
      lesson.put({ ...now, progress: { ...now.progress, [name as string]: at }, performed: [...now.performed, 'use-flat', 'use-curved'] });
    }, [stage, step] as const);
    await put('bend', 2);
    await expect(child.lesson).toHaveAttribute('data-step', 'notice-size');
    await page.waitForTimeout(800);
    await child.card('answer:small-wide', 3);
    await expect(child.lesson).toHaveAttribute('data-step', 'notice-size');
    await expect(child.lesson).toHaveAttribute('data-settled', 'true');
    await page.waitForTimeout(500);
    await child.card('nav:next', 3);
    await expect(child.lesson).toHaveAttribute('data-step', 'why-wide');
    await child.card('nav:back', 3);
    await page.waitForTimeout(500);
    // One step back, not two.
    expect(await child.lesson.getAttribute('data-step')).toBe('notice-size');
  });

  test('restart and leaving VR ask first, and VR can be entered again', async ({ page }) => {
    const child = await wear(page, TALL);
    await child.enter('bend');
    await child.card('nav:restart');
    await page.waitForTimeout(500);
    await child.card('no');
    expect(await child.lesson.getAttribute('data-stage')).toBe('bend');
    await page.waitForTimeout(500);
    await child.card('nav:exit');
    await page.waitForTimeout(500);
    expect((await child.fake('status')).ended).toBe(false);
    await child.card('yes');
    await expect.poll(async () => (await child.fake('status')).ends).toBe(1);
    expect(await child.lesson.getAttribute('data-stage')).toBe('bend');
    await page.getByRole('button', { name: 'Enter VR' }).click();
    await page.waitForTimeout(900);
    await expect(child.lesson).toHaveAttribute('data-step', 'use-flat');
    await page.waitForTimeout(500);
    await child.card('nav:restart');
    await page.waitForTimeout(500);
    await child.card('yes');
    await expect(child.lesson).toHaveAttribute('data-stage', 'flower');
    await expect(child.lesson).toHaveAttribute('data-step', 'cast-shadows');
    expect(child.problems).toEqual([]);
  });

  test('a controller that sleeps or is lost never keeps, drops or throws what it held', async ({ page }) => {
    const child = await wear(page, TALL);
    await sheets(child);
    await child.take('leaf');
    await child.fake('lose', 'right', true);
    await page.waitForTimeout(200);
    const before = await away(child, 'leaf');
    await child.fake('place', 'right', { p: [3, 0, 3], q: [0, 0, 0, 1] });
    await page.waitForTimeout(300);
    expect((await away(child, 'leaf')).distanceTo(before)).toBeLessThan(0.01);
    await child.fake('place', 'right', await child.toRoom(await child.rest('right')));
    await child.fake('lose', 'right', false);
    await page.waitForTimeout(200);
    expect(await child.holding()).toBe('leaf');
    await child.fake('unplug', 'right');
    await page.waitForTimeout(200);
    expect(await child.holding()).toBeNull();
    await child.fake('plug', 'right');
    await page.waitForTimeout(300);
    await child.take('leaf');
    expect((await child.fake('status')).pulses.right).toBeGreaterThan(1);
  });

  test('a thing passes from hand to hand, and the first hand cannot drop it', async ({ page }) => {
    const child = await wear(page, TALL);
    await sheets(child);
    await child.take('umbrella', { side: 'right' });
    const { grip } = await child.tool('umbrella');
    await child.go({ position: grip, quaternion: (await child.rest('left')).quaternion }, 250, 'left');
    await child.press('squeeze', 'left', true);
    await page.waitForTimeout(100);
    await child.press('select', 'right', false);
    await page.waitForTimeout(100);
    expect(await child.holding()).toBe('umbrella');
    const before = await away(child, 'umbrella');
    await child.go(await child.rest('right'), 200, 'right');
    expect((await away(child, 'umbrella')).distanceTo(before)).toBeLessThan(0.02);
    await child.press('squeeze', 'left', false);
    await page.waitForTimeout(60);
    expect(await child.holding()).toBeNull();
  });

  test('things let go out of reach, or left about when another is taken, go back to the table', async ({ page }) => {
    const child = await wear(page, TALL);
    await sheets(child);
    const home = { leaf: await away(child, 'leaf'), clear: await away(child, 'clear') };
    await child.take('leaf');
    const eye = await child.eye();
    await child.go({ position: eye.clone().setY(eye.y - 1.3).setX(eye.x + 0.5), quaternion: (await child.rest()).quaternion }, 300);
    await child.letGo();
    await page.waitForTimeout(700);
    expect((await away(child, 'leaf')).distanceTo(home.leaf)).toBeLessThan(0.01);
    await child.take('clear');
    await child.go({ position: eye.clone().setY(eye.y - 0.4), quaternion: (await child.rest()).quaternion }, 300);
    await child.letGo();
    await page.waitForTimeout(500);
    expect((await away(child, 'clear')).distanceTo(home.clear)).toBeGreaterThan(0.1);
    await child.take('leaf');
    await page.waitForTimeout(500);
    expect((await away(child, 'clear')).distanceTo(home.clear)).toBeLessThan(0.01);
  });

  test('turning is about the head, brings what is held along, and the card follows', async ({ page }) => {
    const child = await wear(page, { ...TALL, room: [0.7, 0.6] });
    await sheets(child);
    const first = await rig(page);
    const flick = async () => { await child.fake('stick', 'right', 1, 0); await page.waitForTimeout(180); await child.fake('stick', 'right', 0, 0); await page.waitForTimeout(180); };
    await flick();
    const turned = await rig(page);
    expect(Math.abs(turned.turn - first.turn)).toBeGreaterThan(0.3);
    expect(Math.hypot(turned.eye[0]! - first.eye[0]!, turned.eye[1]! - first.eye[1]!)).toBeLessThan(0.02);
    await child.take('leaf');
    await flick();
    expect(Math.abs((await rig(page)).turn - turned.turn)).toBeGreaterThan(0.3);
    expect(await child.holding()).toBe('leaf');
    // However often the child walks and turns, they stay by the work.
    for (let i = 0; i < 6; i += 1) { await child.fake('stick', 'left', 0, -1); await page.waitForTimeout(500); await child.fake('stick', 'left', 0, 0); await child.letGo(); await flick(); }
    const walked = await rig(page);
    expect(Math.hypot(walked.eye[0]! - first.eye[0]!, walked.eye[1]! - first.eye[1]!)).toBeLessThan(1);
    await child.turnHead(170);
    await page.waitForTimeout(1300);
    const seen = await page.evaluate(() => {
      const { camera, boards } = (window as never as { lightTest: { camera: { matrixWorld: { elements: number[] } }; boards(): number[][] } }).lightTest;
      const [m, [one, two]] = [camera.matrixWorld.elements, boards()];
      // The middle between the two boards.
      const to = [0, 1, 2].map(i => (one![i]! + two![i]!) / 2 - m[12 + i]!);
      return -(to[0]! * m[8]! + to[1]! * m[9]! + to[2]! * m[10]!) / Math.hypot(...to);
    });
    expect(seen).toBeGreaterThan(0.6);
    // Holding the headset's own button puts the child back in front of the work.
    await child.fake('recentre');
    await page.waitForTimeout(600);
    const again = await rig(page);
    expect(Math.hypot(again.eye[0]! - first.eye[0]!, again.eye[1]! - first.eye[1]!)).toBeLessThan(0.02);
  });

  const SEATED: Style = { ...TALL, eye: 1.0 };
  for (const stage of LIGHT_STAGES) {
    test(`${stage}: a child on a low seat, right hand, pointing`, async ({ page }) => {
      test.setTimeout(100_000);
      const style = { ...SEATED, far: true };
      const child = await wear(page, style);
      await child.enter(stage);
      await finish(child, page, stage, style);
      await expect(child.lesson).toHaveAttribute('data-step', '');
      expect(child.wrist.bend, child.wrist.at).toBeLessThan(50);
      expect(child.problems).toEqual([]);
    });
  }

  test('a child who sits down after coming to the leaf can still do it', async ({ page }) => {
    const style = { ...TALL };
    const child = await wear(page, style);
    await child.enter('dewdrop');
    await expect(child.lesson).toHaveAttribute('data-step', 'drop-near');
    await child.sit(1.1);
    // The leaf comes down after a moment of sitting still, which is longer on a busy computer.
    await page.waitForTimeout(3000);
    await doByHand(child, page, 'drop-near', style);
    await expect(child.lesson).toHaveAttribute('data-settled', 'true');
  });

  test('looking at the card before every stop never turns the room', async ({ page }) => {
    test.setTimeout(60_000);
    const child = await wear(page, TALL);
    await child.enter('flower');
    for (const stage of LIGHT_STAGES.slice(1)) {
      await child.turnHead(55);
      await page.evaluate(to => (window as never as { lightTest: { jump(stage: string): void } }).lightTest.jump(to), stage);
      await page.waitForTimeout(400);
      await child.turnHead(0);
      await page.waitForTimeout(500);
      const spot = SPOTS[stage === 'ambulance' ? 'word' : stage === 'rainbow' ? 'side' : stage];
      await expect.poll(async () => {
        const [, , , x, , z] = await child.eyeNow();
        return Math.abs((THREE.MathUtils.radToDeg(Math.atan2(x!, -z!)) - spot.facing + 900) % 360 - 180);
      }, { message: stage, timeout: 3000 }).toBeLessThan(3);
    }
  });

  test('the other hand can press every button of the card while something is held', async ({ page }) => {
    const child = await wear(page, TALL);
    await child.enter('cooker');
    await expect(child.lesson).toHaveAttribute('data-step', 'aim-dish');
    await page.waitForTimeout(500);
    await doByHand(child, page, 'aim-dish', TALL);
    await expect(child.lesson).toHaveAttribute('data-settled', 'true');
    await page.waitForTimeout(500);
    await child.card('nav:next');
    await expect(child.lesson).toHaveAttribute('data-step', 'find-focus');
    await page.waitForTimeout(500);
    await child.take('card');
    await child.go(await child.rest('right'), 200, 'right');
    for (const button of ['nav:exit', 'nav:restart']) {
      await child.card(button, 1, 'left');
      expect(await child.holding()).toBe('card');
      await page.waitForTimeout(500);
      await child.card('no', 1, 'left');
      expect(await child.holding()).toBe('card');
      await page.waitForTimeout(500);
    }
    await child.card('nav:back', 1, 'left');
    await expect(child.lesson).toHaveAttribute('data-step', 'aim-dish');
  });

  test('a thing put down behind the child comes back', async ({ page }) => {
    const child = await wear(page, TALL);
    await sheets(child);
    const home = await away(child, 'leaf');
    await child.take('leaf');
    const [x, y, z, dx, , dz] = await child.eyeNow();
    await child.go({ position: new THREE.Vector3(x! - dx! * 0.45, y! - 0.3, z! - dz! * 0.45), quaternion: (await child.rest()).quaternion }, 300);
    await child.letGo();
    await page.waitForTimeout(3000);
    expect((await away(child, 'leaf')).distanceTo(home)).toBeLessThan(0.02);
  });

  test('the bottle comes round with a child who turns by stick after putting it down', async ({ page }) => {
    const child = await wear(page, TALL);
    await child.enter('rainbow');
    await expect(child.lesson).toHaveAttribute('data-step', 'spray-side');
    await page.waitForTimeout(500);
    await doByHand(child, page, 'spray-side', TALL);
    await page.waitForTimeout(500);
    await child.card('nav:next');
    await expect(child.lesson).toHaveAttribute('data-step', 'paint-bow');
    for (let i = 0; i < 3; i += 1) { await child.fake('stick', 'right', -1, 0); await page.waitForTimeout(150); await child.fake('stick', 'right', 0, 0); await page.waitForTimeout(150); }
    await page.waitForTimeout(1400);
    const [x, , z, dx, , dz] = await child.eyeNow();
    const at = await away(child, 'spray-bottle');
    const to = new THREE.Vector3(at.x - x!, 0, at.z - z!);
    expect(to.length()).toBeLessThan(0.75);
    expect(to.normalize().dot(new THREE.Vector3(dx!, 0, dz!).normalize())).toBeGreaterThan(0.6);
  });

  test('a wrong tool or board gets a hint, never a mark against the child', async ({ page }) => {
    const child = await wear(page, TALL);
    await child.enter('mission');
    await expect(child.lesson).toHaveAttribute('data-step', 'lamp-far');
    await page.waitForTimeout(500);
    await child.take('mission-drop');
    const drop = await child.tool('mission-drop');
    await child.go(drop.handFor({ quaternion: drop.quaternion, position: v(SHAFT).add(v([0, -0.22, 0])) }), 400);
    await expect(page.getByTestId('lesson-glass')).toContainText('splits light into colours');
    await child.letGo();
    await doByHand(child, page, 'lamp-far', TALL);
    await expect(child.lesson).toHaveAttribute('data-settled', 'true');
    await page.waitForTimeout(500);
    await child.card('nav:next');
    await expect(child.lesson).toHaveAttribute('data-step', 'lamp-hot');
  });
});
