import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { turnBetween, WHEEL_TILT, wheelAngleAt, wheelAngleFromRay } from '../lightHandles';
import { beside, BUS_FRONT, GROUND, radians, ROAD_CAP, ROAD_MIRROR } from '../lightPlaces';
import type { Tool } from '../hands/handTools';
import type { Optic } from '../optics/images';
import { convexCap } from '../optics/mirrorEffects';
import { createOpticWindow, seenAt } from '../optics/opticWindow';
import { mirrorNormal, mirrorTiltFor, mirrorYawFor, type Vec3 } from '../optics/rays';
import { createBendMap } from './bendMap';
import { approach, at, between, cardAt, COLOURS, handle, loose, middleOf, paint, poseAt, put, quiet, reachable, rod, table, type LightStop, type StopTools, type View } from './parts';

const WHEEL = beside('bend', [0.02, 0.98, 0.52]);
/** The wheel turns three times as far as the road mirror, so small hand movements stay precise. */
const RATIO = 3;
const RANGE = [-48, 24] as const;
/** The wheel starts a little before its end, so turning it either way does something. */
const START = -40;
const HOOK: Vec3 = [-0.3, 1.24, 0.6];
const DISC = 0.095;
const BUS_SPOT: Vec3 = [28.6, 0, 2.9];
/** The road the bus takes, past the child and away. */
const ROUTE = [[28.6, 2.9], [21, 3], [16.4, 4.6], [14.3, 8.5], [14, 16], [14, 31]] as const;
type Shape = 'flat' | 'curved';

export function createBendStop({ surroundings, part, hands, reducedMotion }: StopTools): LightStop {
  const group = new THREE.Group();
  const [orange, white, ink] = [paint(COLOURS.orange), paint(COLOURS.white), paint(COLOURS.ink)];
  const R = ROAD_CAP.radius;
  const mirror = new THREE.Group();
  mirror.name = 'road-mirror';
  mirror.position.set(...ROAD_MIRROR);
  mirror.rotation.order = 'YXZ';
  mirror.rotation.x = ROAD_CAP.tilt;
  // An empty ring on the pole, until the child sends a mirror up into it.
  const back = new THREE.Mesh(new THREE.CylinderGeometry(R, R, 0.05, 32).rotateX(Math.PI / 2).translate(0, 0, -0.16), orange);
  mirror.add(new THREE.Mesh(new THREE.TorusGeometry(R + 0.02, 0.06, 8, 44).translate(0, 0, -0.06), orange), back);
  const windows = {
    flat: createOpticWindow({ surroundings, shape: new THREE.CircleGeometry(R, 44), rim: R }),
    curved: createOpticWindow({ surroundings, shape: convexCap(ROAD_CAP), rim: R }),
  };
  // The bus turns about its own middle as it drives.
  const busNode = part('Bus');
  const bus = new THREE.Group();
  bus.position.set(...BUS_SPOT);
  if (busNode) { busNode.position.sub(bus.position); bus.add(busNode); }
  const road = part('Road');
  const seen = [bus, road].filter(node => node !== undefined).map(thing => ({ thing, middle: thing === bus ? [0, 2.5, 0] as Vec3 : [21, GROUND, 3] as Vec3 }));
  for (const glass of Object.values(windows)) { mirror.add(glass.glass); group.add(glass.copies); glass.look(seen); }
  if (road) road.visible = true;

  const lean = new THREE.Group();
  lean.position.set(...WHEEL);
  lean.rotation.x = WHEEL_TILT;
  const wheel = new THREE.Group();
  wheel.name = 'wheel';
  const spokes = [0, 1, 2].map(i => new THREE.CylinderGeometry(0.011, 0.011, 0.17, 6).rotateX(Math.PI / 2).translate(0, 0, 0.085).rotateY((i * Math.PI * 2) / 3));
  wheel.add(
    new THREE.Mesh(mergeGeometries([new THREE.TorusGeometry(0.17, 0.019, 8, 36).rotateX(Math.PI / 2), ...spokes])!, orange),
    new THREE.Mesh(new THREE.SphereGeometry(0.036, 12, 8).translate(0, 0.045, 0.17), white),
  );
  lean.add(wheel);
  const post = rod(at(WHEEL).setY(GROUND), at(WHEEL), 0.03, ink);
  const hookAt = poseAt('bend', HOOK);
  const hookPost = rod(hookAt.position.clone().setY(GROUND), hookAt.position.clone().add(new THREE.Vector3(0, DISC + 0.05, 0)), 0.014, ink);
  const hook = new THREE.Mesh(new THREE.TorusGeometry(DISC + 0.018, 0.009, 8, 32), orange);
  put(hook, hookAt);
  const bench = table('bend', [0.46, 0.9, 0.56], 0.44);

  /** Hand-sized models of the two mirrors: hanging one up changes the big one. */
  const model = (shape: Shape) => {
    const object = new THREE.Group();
    const face = shape === 'flat' ? new THREE.CircleGeometry(DISC, 32) : new THREE.SphereGeometry(DISC, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI / 2).scale(1, 1, 0.45);
    object.add(
      new THREE.Mesh(face.translate(0, 0.16, 0.004), new THREE.MeshBasicMaterial({ envMap: surroundings, color: 0xeef4ff })),
      new THREE.Mesh(new THREE.TorusGeometry(DISC, 0.009, 8, 32).translate(0, 0.16, 0), shape === 'flat' ? white : orange),
      new THREE.Mesh(new THREE.CircleGeometry(DISC, 28).rotateY(Math.PI).translate(0, 0.16, -0.004), ink), handle(0.06, shape === 'flat' ? COLOURS.white : COLOURS.orange),
    );
    return object;
  };
  const models = { flat: model('flat'), curved: model('curved') };
  const middle = new THREE.Vector3(0, 0.16, 0);
  const homes = { flat: poseAt('bend', [0.34, 0.98, 0.56], -48), curved: poseAt('bend', [0.58, 0.98, 0.56], -48) };
  /** Moves a mirror onto the hook, once: while something glides, nothing is pointed at. */
  const settle = (id: 'flat' | 'curved') => { if (models[id].position.distanceTo(hung.position) > 0.005 && !hands.gliding()) hands.glide(discs[id], hung, 0.15); };
  const hung = { position: hookAt.position.clone().sub(middle), quaternion: hookAt.quaternion };
  const discs = {
    flat: loose({ id: 'flat', object: models.flat, home: homes.flat, middle, size: 0.11, sheet: () => hookAt }),
    curved: loose({ id: 'curved', object: models.curved, home: homes.curved, middle, size: 0.11, sheet: () => hookAt }),
  };
  const setTable = reachable('bend', bench, [discs.flat, discs.curved], [0, 0, 0]);
  /** The middle of the wheel, low enough for this child to see its face. */
  let wheelAt: Vec3 = WHEEL;
  const map = createBendMap();
  /** How far each mirror is on its way from the hook to the ring on the pole, where it is as big as the ring. */
  const up = { flat: 0, curved: 0 };
  const flyers = { flat: model('flat'), curved: model('curved') };
  for (const flyer of Object.values(flyers)) { flyer.children.at(-1)!.visible = false; flyer.visible = false; group.add(flyer); }
  const fly = (id: Shape, dt: number) => {
    up[id] = reducedMotion ? Number(shape === id) : approach(up[id], shape === id ? 1 : 0, dt / 0.8);
    const [flyer, t] = [flyers[id], THREE.MathUtils.smoothstep(up[id], 0, 1)];
    models[id].visible = up[id] === 0;
    flyer.visible = up[id] > 0 && up[id] < 1;
    flyer.quaternion.slerpQuaternions(models[id].quaternion, mirror.quaternion, t);
    flyer.scale.setScalar(THREE.MathUtils.lerp(1, R / DISC, t));
    flyer.position.lerpVectors(middleOf(models[id], middle), mirror.position, t).sub(middle.clone().multiplyScalar(flyer.scale.x).applyQuaternion(flyer.quaternion));
  };
  group.add(mirror, bus, lean, post, hookPost, hook, bench, models.flat, models.curved, map.object);

  let turn: number = START;
  let shape: Shape | null = null;
  let drive = -1;
  let best = 0;
  let from: number | null = null;
  const wheelTool: Tool = {
    id: 'wheel', object: lean, grip: new THREE.Vector3(0, 0, 0), size: 0.2, click: () => Math.floor((turn * RATIO) / 15),
    fixed: {
      start(hand, ray, kind) { from = kind === 'near' ? wheelAngleAt(hand.position, wheelAt) : wheelAngleFromRay(ray, wheelAt); },
      move(hand, ray, kind) {
        const now = kind === 'near' ? wheelAngleAt(hand.position, wheelAt) : wheelAngleFromRay(ray, wheelAt);
        if (now !== null && from !== null) turn = THREE.MathUtils.clamp(turn + THREE.MathUtils.radToDeg(turnBetween(from, now)) / RATIO, ...RANGE);
        from = now ?? from;
      },
    },
  };
  quiet(group);
  const optic = (which: Shape): Optic => ({ kind: 'mirror', centre: ROAD_MIRROR, towards: mirrorNormal(best + radians(turn), mirror.rotation.x), power: which === 'flat' ? 0 : -2 / ROAD_CAP.curvature });
  const wanted = (step: string): Shape | null => (step === 'use-flat' ? 'flat' : step === 'use-curved' ? 'curved' : null);

  return {
    group,
    tools: ({ step, reached }) => {
      const need = wanted(step);
      if (!need) return [];
      return reached.includes('hung') ? [wheelTool] : [discs[need]];
    },
    guide({ step, reached }) {
      const need = wanted(step);
      if (!need) return null;
      return reached.includes('hung') ? { id: 'wheel', thing: wheel } : { id: need, thing: models[need], at: middleOf(models[need], middle), to: hookAt.position.clone(), size: 0.15, near: 0.1 };
    },
    enter({ step, done, eye, screen }, arrived) {
      cardAt(map.object, 'bend', screen ? [0.86, 1.67, 1.5] : [0.72, 0, 1.5], eye, screen, -24);
      map.object.scale.setScalar(screen ? 1.16 : 1);
      setTable(screen, eye);
      if (arrived) {
        wheelAt = [WHEEL[0], WHEEL[1] + (screen ? 0 : THREE.MathUtils.clamp((eye.y - GROUND - 1.5) * 0.7, -0.36, 0.12)), WHEEL[2]];
        lean.position.set(...wheelAt);
        between(post, at(wheelAt).setY(GROUND), at(wheelAt));
        best = mirrorYawFor(eye.toArray(), ROAD_MIRROR, BUS_FRONT);
        // Tipped for this child's height, as if someone had set it for them.
        const usual = eye.clone().setY(GROUND + 1.5);
        mirror.rotation.x = ROAD_CAP.tilt + mirrorTiltFor(eye.toArray(), ROAD_MIRROR, BUS_FRONT) - mirrorTiltFor(usual.toArray(), ROAD_MIRROR, BUS_FRONT);
        turn = done('use-flat') ? 0 : START;
        drive = -1;
      }
      shape = done('use-curved') ? 'curved' : done('use-flat') ? 'flat' : null;
      for (const id of ['flat', 'curved'] as const) hands.glide(discs[id], shape === id ? hung : discs[id].loose!.home, arrived ? 0 : 0.3);
      if (arrived) for (const id of ['flat', 'curved'] as const) up[id] = Number(shape === id);
      if (done('cross-or-wait') && drive < 0 && !arrived) drive = 0;
    },
    frame(view: View) {
      const { step, reached, dt, time, eye, beat } = view;
      const need = wanted(step);
      let live = {};
      if (need && !reached.includes('hung')) {
        const near = middleOf(models[need], middle).distanceTo(hookAt.position) < 0.13;
        if (near) {
          settle(need);
          // Done only when the mirror has reached the pole and can be looked into.
          shape = need;
          live = up[need] === 1 ? { goal: 'hung', hold: need === 'curved' ? 0.8 : 0.15 } : {};
        } else {
          shape = need === 'curved' ? 'flat' : null;
          live = { hint: hands.held ? 'hang' : undefined };
        }
      } else if (need) {
        shape = need;
        if (hands.held !== discs[need]) settle(need);
      }
      if (step === 'why-wide') shape = beat === 0 ? 'flat' : 'curved';
      mirror.rotation.y = best + radians(turn);
      wheel.rotation.y = radians(turn * RATIO);
      for (const id of ['flat', 'curved'] as const) {
        fly(id, dt);
        const on = up[id] === 1;
        windows[id].glass.visible = windows[id].copies.visible = on;
        if (on) windows[id].update(optic(id));
      }
      back.visible = up.flat === 1 || up.curved === 1;
      if (step === 'use-flat' && reached.includes('hung') && up.flat === 1) {
        const off = seenAt(optic('flat'), eye.toArray(), BUS_FRONT);
        live = off !== null && off < R * 0.62 ? { goal: 'seen', hold: 0.5 } : { hint: turn <= RANGE[0] + 0.5 || turn >= RANGE[1] - 0.5 ? 'end' : off !== null && off < R * 1.5 ? 'near' : 'search' };
      }
      map.object.visible = step === 'why-wide';
      if (map.object.visible) map.show(beat > 0 ? 'curved' : 'flat', time, reducedMotion);
      if (drive >= 0 && drive < 1) {
        drive = reducedMotion ? 1 : approach(drive, 1, dt / 7);
        const place = drive * (ROUTE.length - 1);
        const i = Math.min(ROUTE.length - 2, Math.floor(place));
        const curve = new THREE.CatmullRomCurve3(ROUTE.map(([x, z]) => new THREE.Vector3(x, 0, z)));
        bus.position.copy(curve.getPoint(drive));
        const way = curve.getTangent(drive);
        bus.rotation.y = Math.atan2(way.z, -way.x);
        bus.visible = i < ROUTE.length - 2 || place - i < 0.95;
      } else if (drive < 0) { bus.position.set(...BUS_SPOT); bus.rotation.y = 0; bus.visible = true; }
      return live;
    },
    press(button, { step, reached }) {
      const need = wanted(step);
      if (button === 'hang' && need) hands.glide(discs[need], hung);
      else if (reached.includes('hung') && (button === 'left' || button === 'right')) turn = THREE.MathUtils.clamp(turn + (button === 'right' ? 5 : -5), ...RANGE);
    },
    solve({ step }) {
      const need = wanted(step);
      if (need) { hands.glide(discs[need], hung); turn = 0; }
    },
    dispose() { map.dispose(); for (const glass of Object.values(windows)) glass.dispose(); },
  };
}
