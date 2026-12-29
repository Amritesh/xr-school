import { expect, type Page } from '@playwright/test';
import * as THREE from 'three';
import {
  beside, boardPlace, boardTurn, DISH_CENTRE, FLAG, FLOWER, FOCUS, GROUND, LEAF_TIP, PIXI_EYE, PIXI_LOW, radians, SCOOTER_MIRROR, SHAFT, SPOTS, spotYaw, SUN, SUNLIGHT, WORD,
  type SpotId,
} from '../../apps/web/lib/lightPlaces';
import type { LightStage } from '../../apps/web/lib/lightLesson';
import { bouncePoint, mirrorBetween, type Vec3 } from '../../apps/web/lib/optics/rays';
import { WHEEL_TILT } from '../../apps/web/lib/lightHandles';
import { addFakeHeadset, type HandPose, type Side } from './fakeHeadset';

/** Plays the Light chapter with two hands, the way a child in a headset does: reach or point, take, move, turn the wrist. */
export interface Pose { readonly position: THREE.Vector3; readonly quaternion: THREE.Quaternion }
export interface Style {
  readonly eye: number;
  /** Where the child really stands in their room, and which way they look there, in degrees. */
  readonly room: readonly [number, number]; readonly look: number;
  readonly side: Side; readonly button: 'select' | 'squeeze'; readonly far: boolean;
}
export const v = (a: readonly number[]) => new THREE.Vector3(a[0], a[1], a[2]);
const UP = new THREE.Vector3(0, 1, 0);
const facing = (position: THREE.Vector3, normal: THREE.Vector3): Pose => {
  const z = normal.clone().normalize();
  const x = new THREE.Vector3().crossVectors(UP, z).normalize();
  return { position, quaternion: new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, new THREE.Vector3().crossVectors(z, x), z)) };
};
/** The pose that puts a point of the thing, not its origin, at the place. */
const centred = ({ position, quaternion }: Pose, middle: Vec3): Pose => ({ quaternion, position: position.clone().sub(v(middle).applyQuaternion(quaternion)) });
/** The hand's bend from relaxed: pointing ahead of the child's body and 25 degrees down. */
const bendOf = (hand: THREE.Quaternion, front: number) => THREE.MathUtils.radToDeg(
  new THREE.Vector3(0, 0, -1).applyQuaternion(hand).angleTo(new THREE.Vector3(0, 0, -1).applyEuler(new THREE.Euler(radians(-25), front, 0, 'YXZ'))));
const upright = (spot: SpotId, yaw = 0, pitch = 0) => new THREE.Quaternion().setFromEuler(new THREE.Euler(radians(pitch), spotYaw(SPOTS[spot]) + radians(yaw), 0, 'YXZ'));
const aimed = (from: THREE.Vector3, to: THREE.Vector3) => new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(from, to, UP));

interface ToolNow { p: number[]; q: number[]; grip: number[]; size: number; inHand: { p: number[]; q: number[] } | null }

export async function wear(page: Page, style: Style) {
  const fake = await addFakeHeadset(page);
  const lesson = page.getByTestId('light-lesson');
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
    const m = (window as never as { lightTest: { camera: { matrixWorld: { elements: number[] } } } }).lightTest.camera.matrixWorld.elements;
    return [m[12]!, m[13]!, m[14]!, -m[8]!, -m[9]!, -m[10]!];
  });
  const eye = async () => v(await eyeNow());
  const toRoom = async (pose: Pose): Promise<HandPose> => {
    const [x, y, z, turn] = await page.evaluate(() => {
      const { rig } = (window as never as { lightTest: { rig: { position: { x: number; y: number; z: number }; rotation: { y: number } } } }).lightTest;
      return [rig.position.x, rig.position.y, rig.position.z, rig.rotation.y] as const;
    });
    const back = new THREE.Quaternion().setFromAxisAngle(UP, -turn);
    return { p: pose.position.clone().sub(new THREE.Vector3(x, y, z)).applyQuaternion(back).toArray(), q: back.multiply(pose.quaternion.clone()).toArray() };
  };
  const tool = async (id: string) => {
    const found = await page.evaluate(name => {
      type V = { toArray(): number[] };
      const one = (window as never as { lightTest: { world(): { tools(): { id: string; size: number; grip: V; object: { position: V; quaternion: V }; loose?: { inHand: { position: V; quaternion: V } } }[] } } })
        .lightTest.world().tools().find(candidate => candidate.id === name);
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
  const holding = () => page.evaluate(() => (window as never as { lightTest: { hands: { held: { id: string } | null } } }).lightTest.hands.held?.id ?? null);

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
    async enter(stage: LightStage) {
      await page.goto('/labs/light-and-mirrors');
      await expect(lesson).toHaveAttribute('data-ready', 'true', { timeout: 60_000 });
      await fake('head', [style.room[0], style.eye, style.room[1]], radians(-style.look));
      await page.getByRole('button', { name: /VR/ }).first().click();
      await page.waitForTimeout(700);
      if (stage !== 'flower') await page.evaluate(to => (window as never as { lightTest: { jump(stage: string): void } }).lightTest.jump(to), stage);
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
      const at = await page.evaluate(name => (window as never as { lightTest: { button(id: string): number[] | null } }).lightTest.button(name), id);
      if (!at) throw new Error(`the card has no button ${id} at ${await step()}`);
      const from = await rest(side);
      // A child looks at the card to press it.
      const [ex, , ez, dx, , dz] = await eyeNow();
      const aside = THREE.MathUtils.radToDeg(Math.atan2(at[0]! - ex!, -(at[2]! - ez!)) - Math.atan2(dx!, -dz!));
      const before = looks;
      const look = (degrees: number) => fake('head', [style.room[0], style.eye, style.room[1]], radians(-degrees));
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
    sit: (eye: number) => { (style as { eye: number }).eye = eye; return fake('head', [style.room[0], eye, style.room[1]], radians(-looks)); },
    turnHead: (yaw: number) => { looks = yaw; return fake('head', [style.room[0], style.eye, style.room[1]], radians(-yaw)); },
    note(hand: THREE.Quaternion, front: number, what: string) { const bend = bendOf(hand, front); if (bend > wrist.bend) Object.assign(wrist, { bend, at: what }); },
  };
}
export type Child = Awaited<ReturnType<typeof wear>>;

// ------------------------------------------------------------------------------------------------ how each step is done by hand
const SHEET = { clear: 0.3, leaf: 0.31, umbrella: 0.34 } as const;
const mix = (a: Vec3, b: Vec3, s: number) => new THREE.Vector3(a[0] + (b[0] - a[0]) * s, 0, a[2] + (b[2] - a[2]) * s);
const inBeam = (target: Vec3) => centred(facing(v(SHAFT), v(mirrorBetween(SUN, v(target).sub(v(SHAFT)).toArray()))), [0, 0.2, 0]);
const FAR_LAMP = beside('mission', [-1.45, 1.15, 2.7]);
const WICK = v(SHAFT).addScaledVector(v(SUN), 0.08);

/** Holds a loose thing at a pose until something is done, then lets go. */
async function hold(child: Child, id: string, pose: Pose, goal: string | null, was: string, opts: { keep?: boolean; button?: 'select' | 'squeeze' } = {}) {
  const thing = await child.tool(id);
  const now = await child.eyeNow();
  child.note(thing.handFor(pose).quaternion, Math.atan2(-now[3]!, -now[5]!), `hold ${id}`);
  await child.go(thing.handFor(pose), 450, undefined, `hold ${id}`);
  await child.until(goal, was);
  if (!opts.keep) await child.letGo();
}
/** Points the rod at a place on the water. */
async function cast(child: Child, share: number, goal: string, was: string, end: Vec3 = PIXI_EYE) {
  const now = await child.rest();
  now.position.y += 0.12;
  const target = mix(FLAG, end, share);
  await child.go({ position: now.position, quaternion: aimed(now.position, target) }, 400);
  await child.until(goal, was);
}
/** Turns a wheel by the angle, with the hand on its rim or pointing at it. */
async function turnRound(child: Child, centre: THREE.Vector3, plane: THREE.Quaternion, radius: number, from: number, by: number, ms: number, far: boolean) {
  const count = Math.max(2, Math.ceil(Math.abs(by) / 0.25));
  const start = await child.rest();
  const poses = Array.from({ length: count + 1 }, (_, i): Pose => {
    const a = from + (by * i) / count;
    const rim = new THREE.Vector3(Math.cos(a) * radius, Math.sin(a) * radius, 0).applyQuaternion(plane).add(centre);
    return far ? { position: start.position, quaternion: aimed(start.position, rim) } : { position: rim, quaternion: start.quaternion };
  });
  await child.go(poses, ms, undefined, far ? '' : 'turn a wheel');
}

export async function doByHand(child: Child, page: Page, id: string, style: Style) {
  const { take, letGo, until } = child;
  const lean = v(SUN).applyQuaternion(upright('flower').invert()).multiplyScalar(SHEET.umbrella).toArray() as Vec3;
  const was = id;
  switch (id) {
    case 'touch-word': await take('word', { far: true }); await until('touched', was); return letGo();
    case 'cast-shadows':
      for (const sheet of ['clear', 'leaf', 'umbrella'] as const) {
        await take(sheet);
        await hold(child, sheet, centred({ position: v(SHAFT), quaternion: upright('flower') }, sheet === 'umbrella' ? lean : [0, SHEET[sheet], 0]), sheet, was);
      }
      return;
    case 'light-flower': await take('hand-mirror'); return hold(child, 'hand-mirror', inBeam(FLOWER), 'lit', was);
    case 'explore-float':
      await take('fishing-rod');
      for (const [place, share] of [['near', 0.3], ['middle', 0.5], ['far', 0.8]] as const) await cast(child, share, place, was);
      return letGo();
    case 'reach-pixi': await take('fishing-rod'); await cast(child, bouncePoint(FLAG, PIXI_EYE), 'reached', was); return letGo();
    case 'reach-low-pixi': await take('fishing-rod'); await cast(child, bouncePoint(FLAG, PIXI_LOW), 'reached', was); return letGo();
    case 'use-flat': case 'use-curved': {
      const disc = id === 'use-flat' ? 'flat' : 'curved';
      await take(disc);
      await hold(child, disc, centred({ position: v(beside('bend', [-0.3, 1.24, 0.6])), quaternion: upright('bend') }, [0, 0.16, 0]), 'hung', was);
      if (id === 'use-curved') return;
      await page.waitForTimeout(300);
      await take('wheel');
      const { grip } = await child.tool('wheel');
      // Its face looks up and towards the child.
      const plane = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), WHEEL_TILT - Math.PI / 2);
      // Round one way, looking in the mirror now and then, until the bus is there.
      await turnRound(child, grip, plane, 0.17, -Math.PI / 2, 1.5, 1300, style.far);
      for (let a = 1.5; a < 3.4 && (await child.step()) === was && !(await child.settled()); a += 0.22) {
        await turnRound(child, grip, plane, 0.17, a - Math.PI / 2, 0.22, 150, style.far);
        await page.waitForTimeout(560);
      }
      await until('seen', was, 1);
      return letGo();
    }
    case 'aim-scooter-mirror': {
      await take('scooter-mirror');
      const mirror = await child.tool('scooter-mirror');
      const at = v(SCOOTER_MIRROR);
      const want = v(mirrorBetween((await child.eye()).sub(at).toArray(), v(WORD).sub(at).toArray()));
      const turn = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1).applyQuaternion(mirror.quaternion), want);
      const start = await child.rest();
      const from = style.far ? { position: start.position, quaternion: aimed(start.position, mirror.grip) } : { position: mirror.grip.clone().add(new THREE.Vector3(0, 0.03, 0)), quaternion: start.quaternion };
      await child.go({ position: from.position, quaternion: turn.multiply(from.quaternion) }, 600);
      await until('read', was);
      return letGo();
    }
    case 'pick-board':
      await take('board-3');
      return hold(child, 'board-3', centred({ position: v(beside('ambulance', boardPlace((await child.eye()).y - GROUND))), quaternion: upright('ambulance', boardTurn((await child.eye()).y - GROUND), 8) }, [0, 0.12, 0]), 'right-board', was);
    case 'aim-dish': {
      await take('dish');
      const dish = await child.tool('dish');
      const turn = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1).applyQuaternion(dish.quaternion), v(SUN));
      const start = await child.rest();
      const poses = Array.from({ length: 9 }, (_, i): Pose => {
        const place = dish.grip.clone().sub(v(DISH_CENTRE)).applyQuaternion(new THREE.Quaternion().slerp(turn, i / 8)).add(v(DISH_CENTRE));
        return style.far ? { position: start.position, quaternion: aimed(start.position, place) } : { position: place, quaternion: start.quaternion };
      });
      await child.go(poses, 900, undefined, style.far ? '' : 'swing the dish');
      await until('gathered', was);
      return letGo();
    }
    case 'find-focus': await take('card'); return hold(child, 'card', centred({ position: v(FOCUS), quaternion: upright('cooker', 38) }, [0, 0.17, 0]), 'smallest', was);
    case 'boil-kettle': {
      await take('kettle');
      const kettle = await child.tool('kettle');
      await child.go(kettle.handFor(centred({ position: v(FOCUS), quaternion: upright('cooker') }, [0, -0.12, 0])), 500, undefined, 'kettle to the focus');
      await letGo();
      return until('boiled', was, 8);
    }
    case 'both-sides': {
      await take('ladle');
      const eye = await child.eye();
      const place = v(beside('cooker', [0, eye.y - GROUND - 0.06, 0.42]));
      const pixi = v(beside('cooker', [-0.42, eye.y - GROUND + 0.18, -0.62]));
      const normal = v(mirrorBetween(eye.clone().sub(place).toArray(), pixi.sub(place).toArray()));
      await hold(child, 'ladle', centred(facing(place, normal), [0, 0.24, 0]), 'inside', was, { keep: true });
      // A twist of the wrist rolls it over; then the hand comes back.
      const thing = await child.tool('ladle');
      const straight = thing.handFor(centred(facing(place, normal), [0, 0.24, 0]));
      // The right hand swings it like a door; the left hand turns like a key.
      const twisted = { position: straight.position, quaternion: style.side === 'right' ? new THREE.Quaternion().setFromAxisAngle(UP, radians(48)).multiply(straight.quaternion)
        : straight.quaternion.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), radians(70))) };
      await child.go([straight, twisted], 450, undefined, 'twist the ladle');
      await page.waitForTimeout(200);
      await child.go([twisted, straight], 450);
      await until('outside', was);
      return letGo();
    }
    case 'drop-near': {
      const eye = await child.eye();
      const hang = new THREE.Vector3(0, Math.min(0, eye.y - 0.3 - (LEAF_TIP[1] + 0.17 * 0.40674 + 0.026 * 0.91355)), 0);
      const ant = v(LEAF_TIP).add(hang).addScaledVector(new THREE.Vector3(-0.76872, 0.40674, -0.49359), 0.17).addScaledVector(new THREE.Vector3(0.34226, 0.91355, 0.21976), 0.032);
      const back = eye.sub(ant).normalize();
      await take('drop');
      return hold(child, 'drop', centred(facing(ant.clone().addScaledVector(back, 0.1), back), [0, 0.16, 0]), 'big', was);
    }
    case 'drop-far': case 'thin-lens': {
      const eye = await child.eye();
      const back = eye.clone().sub(v(beside('dewdrop', [0.42, 1.5, 1.9]))).normalize();
      const lens = id === 'drop-far' ? 'drop' : 'thin';
      await take(lens);
      return hold(child, lens, centred(facing(eye.addScaledVector(back, -0.46), back), [0, 0.16, 0]), id === 'drop-far' ? 'flipped' : 'small', was);
    }
    case 'spray-side': case 'paint-bow': {
      if (id === 'paint-bow') {
        for (let i = 0; i < 3; i += 1) { await child.fake('stick', 'right', -1, 0); await page.waitForTimeout(150); await child.fake('stick', 'right', 0, 0); await page.waitForTimeout(150); }
      }
      // The stand comes round with the child first.
      if (id === 'paint-bow') await page.waitForTimeout(1300);
      await take('spray-bottle');
      // Held by the grip, the trigger sprays. Held by the trigger, it sprays straight away.
      if (style.button === 'squeeze') await child.press('select', style.side, true);
      const at = (await child.rest()).position.add(new THREE.Vector3(0, 0.15, 0));
      const eye = await child.eye();
      const point = (way: THREE.Vector3): Pose => ({ position: at, quaternion: aimed(at, eye.clone().addScaledVector(way.normalize(), 1.9)) });
      if (id === 'spray-side') await child.go(point(v(beside('side', [0, 1.5, 2])).sub(v(beside('side', [0, 1.5, 0])))), 300);
      else {
        const side = new THREE.Vector3().crossVectors(v(SUNLIGHT), UP).normalize();
        const top = new THREE.Vector3().crossVectors(side, v(SUNLIGHT)).normalize();
        const ring = radians(41.5);
        const poses = Array.from({ length: 13 }, (_, i) => {
          const a = radians(20 + (140 * i) / 12);
          return point(v(SUNLIGHT).multiplyScalar(Math.cos(ring)).addScaledVector(side, Math.cos(a) * Math.sin(ring)).addScaledVector(top, Math.sin(a) * Math.sin(ring)));
        });
        await child.go(poses, 3000);
      }
      await until(id === 'spray-side' ? 'mist' : 'bow', was);
      if (style.button === 'squeeze') await child.press('select', style.side, false);
      return letGo();
    }
    case 'mix-colours': {
      await take('colour-wheel');
      const wheel = await child.tool('colour-wheel');
      await turnRound(child, wheel.grip, wheel.quaternion, 0.13, 0, Math.PI * 2 * 5, 3200, style.far);
      await letGo();
      return until('mixed', was);
    }
    case 'lamp-far': await take('mission-mirror'); return hold(child, 'mission-mirror', inBeam(FAR_LAMP), 'lit', was);
    case 'lamp-hot': await take('mission-dish'); return hold(child, 'mission-dish', centred(facing(WICK.clone().addScaledVector(v(SUN), -0.26), v(SUN)), [0, 0.22, 0]), 'lit', was);
    case 'lamp-colour': await take('mission-drop'); return hold(child, 'mission-drop', centred({ position: v(SHAFT), quaternion: upright('mission') }, [0, 0.22, 0]), 'lit', was);
    default: throw new Error(`no way to do ${id} by hand`);
  }
}
