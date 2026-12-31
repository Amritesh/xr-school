import { expect, type Page } from '@playwright/test';
import * as THREE from 'three';
import type { PollenStage } from '../../apps/web/lib/pollen/pollenLesson';
import { CUT_AT, PLACES, TUBE } from '../../apps/web/lib/pollen/pollenPlaces';
import { addFakeHeadset, type HandPose, type Side } from './fakeHeadset';

/** Plays the Plant Pollination chapter with two hands, the way a child in a headset does: reach or point, take, move, turn the wrist. */
export interface Pose { readonly position: THREE.Vector3; readonly quaternion: THREE.Quaternion }
export interface Style {
  readonly eye: number;
  /** Where the child really stands in their room, and which way they look there, in degrees. */
  readonly room: readonly [number, number]; readonly look: number;
  readonly side: Side; readonly button: 'select' | 'squeeze'; readonly far: boolean;
}
export const v = (a: readonly number[]) => new THREE.Vector3(a[0], a[1], a[2]);
const UP = new THREE.Vector3(0, 1, 0);
/** The hand's bend from relaxed: pointing ahead of the child's body and 25 degrees down. */
const bendOf = (hand: THREE.Quaternion, front: number) => THREE.MathUtils.radToDeg(
  new THREE.Vector3(0, 0, -1).applyQuaternion(hand).angleTo(new THREE.Vector3(0, 0, -1).applyEuler(new THREE.Euler(THREE.MathUtils.degToRad(-25), front, 0, 'YXZ'))));
const aimed = (from: THREE.Vector3, to: THREE.Vector3) => new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(from, to, UP));

interface ToolNow { p: number[]; q: number[]; grip: number[]; size: number; inHand: { p: number[]; q: number[] } | null }

export async function wear(page: Page, style: Style) {
  const fake = await addFakeHeadset(page);
  const lesson = page.getByTestId('pollen-lesson');
  const problems: string[] = [];
  page.on('console', message => { if (message.type() === 'error' && !/favicon|404/.test(message.text())) problems.push(message.text()); });
  page.on('pageerror', error => problems.push(String(error)));
  /** How far the hand had to go from the shoulder, at most. */
  const reach = { far: 0, at: '' };
  /** The most any goal bent the wrist, in degrees. */
  const wrist = { bend: 0, at: '' };
  /** Which way the head looks in the room, in degrees to the right. */
  let looks = style.look;

  const eyeNow = () => page.evaluate(() => {
    const m = (window as never as { pollenTest: { camera: { matrixWorld: { elements: number[] } } } }).pollenTest.camera.matrixWorld.elements;
    return [m[12]!, m[13]!, m[14]!, -m[8]!, -m[9]!, -m[10]!];
  });
  const eye = async () => v(await eyeNow());
  const toRoom = async (pose: Pose): Promise<HandPose> => {
    const [x, y, z, turn] = await page.evaluate(() => {
      const { rig } = (window as never as { pollenTest: { rig: { position: { x: number; y: number; z: number }; rotation: { y: number } } } }).pollenTest;
      return [rig.position.x, rig.position.y, rig.position.z, rig.rotation.y] as const;
    });
    const back = new THREE.Quaternion().setFromAxisAngle(UP, -turn);
    return { p: pose.position.clone().sub(new THREE.Vector3(x, y, z)).applyQuaternion(back).toArray(), q: back.multiply(pose.quaternion.clone()).toArray() };
  };
  const tool = async (id: string) => {
    const found = await page.evaluate(name => {
      type V = { toArray(): number[] };
      const one = (window as never as { pollenTest: { world(): { tools(): { id: string; size: number; grip: V; object: { position: V; quaternion: V }; loose?: { inHand: { position: V; quaternion: V } } }[] } } })
        .pollenTest.world().tools().find(candidate => candidate.id === name);
      return one && {
        p: one.object.position.toArray(), q: one.object.quaternion.toArray(), grip: one.grip.toArray(), size: one.size,
        inHand: one.loose ? { p: one.loose.inHand.position.toArray(), q: one.loose.inHand.quaternion.toArray() } : null,
      } satisfies ToolNow;
    }, id);
    if (!found) throw new Error(`${id} cannot be taken now`);
    const quaternion = new THREE.Quaternion(...(found.q as [number, number, number, number]));
    const position = v(found.p);
    return {
      position, quaternion, grip: v(found.grip).applyQuaternion(quaternion).add(position), size: found.size,
      /** Where the hand must be for a loose thing to be at a pose. */
      handFor(pose: Pose): Pose {
        const turn = pose.quaternion.clone().multiply(new THREE.Quaternion(...(found.inHand!.q as [number, number, number, number])).invert());
        return { quaternion: turn, position: pose.position.clone().sub(v(found.inHand!.p).applyQuaternion(turn)) };
      },
    };
  };
  const settled = async () => (await lesson.getAttribute('data-settled')) === 'true';
  const step = async () => (await lesson.getAttribute('data-step')) ?? '';
  const reached = async () => ((await lesson.getAttribute('data-reached')) ?? '').split(' ').filter(Boolean);
  const holding = () => page.evaluate(() => (window as never as { pollenTest: { hands: { held: { id: string } | null } } }).pollenTest.hands.held?.id ?? null);

  async function measure(pose: Pose, what: string) {
    const now = await eyeNow();
    const right = new THREE.Vector3(-now[5]!, 0, now[3]!).normalize();
    // Things wait on both sides, and either hand may take them.
    const shoulders = [0.17, -0.17].map(aside => v(now).addScaledVector(right, aside).add(new THREE.Vector3(0, -0.22, 0)));
    // A child leans in or takes a small step, which the stand-in does not.
    const far = Math.min(...shoulders.map(shoulder => shoulder.distanceTo(pose.position)));
    if (far > reach.far) Object.assign(reach, { far, at: what });
  }
  const go = async (poses: Pose | readonly Pose[], ms = 350, side = style.side, what = '') => {
    const all = Array.isArray(poses) ? poses as readonly Pose[] : [poses as Pose];
    if (what) await measure(all[all.length - 1]!, what);
    await fake('travel', side, await Promise.all(all.map(toRoom)), ms);
    await page.waitForTimeout(40);
  };
  const press = (button: 'select' | 'squeeze', side: Side, on: boolean) => fake('send', `${button}${on ? 'start' : 'end'}`, side);
  /** Hand at rest by the hip, pointing ahead. */
  const rest = async (side: Side = style.side): Promise<Pose> => {
    const now = await eyeNow();
    const ahead = new THREE.Vector3(now[3], 0, now[5]).normalize();
    const right = new THREE.Vector3(-ahead.z, 0, ahead.x);
    const position = v(now).addScaledVector(right, side === 'right' ? 0.24 : -0.24).addScaledVector(ahead, 0.02).add(new THREE.Vector3(0, -0.42, 0));
    return { position, quaternion: aimed(position, position.clone().add(ahead)) };
  };

  return {
    fake, problems, reach, wrist, eyeNow, tool, step, settled, reached, holding, eye, go, rest, press, toRoom, lesson,
    async enter(stage: PollenStage) {
      await page.goto('/labs/plant-pollination');
      await expect(lesson).toHaveAttribute('data-ready', 'true', { timeout: 60_000 });
      await fake('head', [style.room[0], style.eye, style.room[1]], THREE.MathUtils.degToRad(-style.look));
      await page.getByRole('button', { name: /VR/ }).first().click();
      await page.waitForTimeout(700);
      if (stage !== 'intro') await page.evaluate(to => (window as never as { pollenTest: { jump(stage: string): void } }).pollenTest.jump(to), stage);
      await page.waitForTimeout(800);
    },
    /** Takes a thing by reaching for its handle, or by pointing at it from where the hand is. */
    async take(id: string, { far = style.far, side = style.side, button = style.button } = {}) {
      await go(await rest(side), 120, side);
      const { grip } = await tool(id);
      const from = await rest(side);
      if (far) await go({ position: from.position, quaternion: aimed(from.position, grip) }, 200, side);
      else await go({ position: grip.clone().add(new THREE.Vector3(0, 0.03, 0)), quaternion: from.quaternion }, 260, side, `take ${id}`);
      await press(button, side, true);
      await page.waitForTimeout(60);
      expect(await holding(), `${id} is in the hand`).toBe(id);
      await page.waitForTimeout(200);
    },
    letGo: (side = style.side, button = style.button) => press(button, side, false),
    /** Points at a button of the card and presses the trigger, `times` times. */
    async card(id: string, times = 1, side: Side = style.side) {
      const at = await page.evaluate(name => (window as never as { pollenTest: { button(id: string): number[] | null } }).pollenTest.button(name), id);
      if (!at) throw new Error(`the card has no button ${id} at ${await step()}`);
      const from = await rest(side);
      // A child looks at the card to press it.
      const [ex, , ez, dx, , dz] = await eyeNow();
      const aside = THREE.MathUtils.radToDeg(Math.atan2(at[0]! - ex!, -(at[2]! - ez!)) - Math.atan2(dx!, -dz!));
      const before = looks;
      const look = (degrees: number) => fake('head', [style.room[0], style.eye, style.room[1]], THREE.MathUtils.degToRad(-degrees));
      await look(before + ((aside + 540) % 360) - 180);
      await page.waitForTimeout(60);
      await go({ position: from.position, quaternion: aimed(from.position, v(at)) }, 160, side);
      for (let i = 0; i < times; i += 1) { await press('select', side, true); await page.waitForTimeout(25); await press('select', side, false); await page.waitForTimeout(25); }
      // The new place is set while the child still looks at the card.
      await page.waitForTimeout(120);
      await look(before);
      await page.waitForTimeout(60);
    },
    /** Gives an answer, reads the reply and goes on. */
    async answer(id: string) {
      await this.card(`answer:${id}`);
      await page.waitForTimeout(500);
      if (await settled()) await this.card('nav:next');
    },
    async until(goal: string | null, was: string, seconds = 6) {
      await expect.poll(async () => (await step()) !== was || (await lesson.getAttribute('data-settled')) === 'true' || (goal !== null && (await reached()).includes(goal)), { timeout: seconds * 1000, intervals: [60], message: `${was} ${goal ?? ''} is done` }).toBe(true);
    },
    /** Sits down or stands up. */
    sit: (eye: number) => { (style as { eye: number }).eye = eye; return fake('head', [style.room[0], eye, style.room[1]], THREE.MathUtils.degToRad(-looks)); },
    turnHead: (yaw: number) => { looks = yaw; return fake('head', [style.room[0], style.eye, style.room[1]], THREE.MathUtils.degToRad(-yaw)); },
    note(hand: THREE.Quaternion, front: number, what: string) { const bend = bendOf(hand, front); if (bend > wrist.bend) Object.assign(wrist, { bend, at: what }); },
  };
}
export type Child = Awaited<ReturnType<typeof wear>>;

// ------------------------------------------------------------------------------------------------ how each step is done by hand
const ringNow = (page: Page) => page.evaluate(() => (window as never as { pollenTest: { world(): { ring(): number[] | null } } }).pollenTest.world().ring());
export async function doByHand(child: Child, page: Page, was: string, style: Style) {
  const { take, letGo } = child;
  const over = async () => (await child.step()) !== was || (await child.settled());
  if (was === 'carry') {
    await take('brush');
    for (let i = 0; i < 40 && !(await over()); i += 1) {
      const ring = await ringNow(page);
      if (ring) {
        // The wrist stays as it is; only the hand moves.
        const thing = await child.tool('brush');
        const { quaternion } = await child.rest();
        const straight = thing.handFor({ position: v(ring), quaternion: thing.quaternion });
        const turn = quaternion.clone().multiply(straight.quaternion.clone().invert());
        await child.go(thing.handFor({ position: v(ring), quaternion: turn.multiply(thing.quaternion) }), 260, undefined, was);
      }
      await page.waitForTimeout(150);
    }
    await letGo();
  } else if (was === 'tube') {
    await take('tip');
    /** With the hand on it, or pointing at it from the hip. */
    const at = async (place: THREE.Vector3): Promise<Pose> => { const start = await child.rest(); return style.far ? { position: start.position, quaternion: aimed(start.position, place) } : { position: place, quaternion: start.quaternion }; };
    const shift = v(CUT_AT).sub(v(PLACES.cut_ovary));
    const line = new THREE.CatmullRomCurve3(TUBE.map(place => v(place).add(shift)));
    await child.go(await Promise.all(Array.from({ length: 13 }, (_, i) => at(line.getPoint(i / 12)))), 1800, undefined, style.far ? '' : was);
    await child.until('joined', was);
    await letGo();
  } else throw new Error(`no way to do ${was} by hand`);
  await expect.poll(over, { message: `${was} is done by hand`, timeout: 4000 }).toBe(true);
}
