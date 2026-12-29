import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Tool } from '../hands/handTools';
import { BOARD, BOARD_SIZE, FLOWER, GROUND, SHAFT, SHAFT_RADIUS, SUN } from '../lightPlaces';
import { createLightRays, type RayPath } from '../optics/lightRays';
import type { Vec3 } from '../optics/rays';
import { createSunShaft } from '../optics/sunShaft';
import { createHandMirror, MIRROR_MIDDLE } from './handMirror';
import {
  approach, at, centred, COLOURS, facing, flat, frontOf, handle, loose, middleOf, paint, poseAt, put, quiet, reachable, rod, table, UP,
  type LightStop, type StopTools, type View,
} from './parts';

const TABLE = 0.82;
/** Each thing's size across the light, and the light it lets through. */
const SHEETS = {
  clear: { size: 0.19, middle: 0.3, home: [-0.32, TABLE + 0.09, 0.5], tint: 0xf4faff },
  leaf: { size: 0.2, middle: 0.31, home: [-0.74, TABLE + 0.09, 0.5], tint: 0x2f7a1c },
  umbrella: { size: 0.17, middle: 0.34, home: [-0.52, TABLE + 0.09, 0.72], tint: 0x000000 },
} as const;
/** The umbrella leans back over the shoulder, towards the sun, as anyone holds one. In its own directions. */
const LEAN = at(SUN).applyQuaternion(poseAt('flower', [0, 0, 0]).quaternion.invert());
type SheetId = keyof typeof SHEETS;
const IDS = Object.keys(SHEETS) as SheetId[];

function createSunflower() {
  const group = new THREE.Group();
  const [green, gold, brown] = [paint(COLOURS.green, { side: THREE.DoubleSide }), flat(0xffc300), paint(0x5a3318)];
  const head = at(FLOWER);
  const towards = at(SHAFT).sub(head).setY(0.25).normalize();
  const side = new THREE.Vector3().crossVectors(towards, UP).normalize();
  const top = new THREE.Vector3().crossVectors(side, towards);
  const foot = head.clone().setY(GROUND);
  const stalk = new THREE.CatmullRomCurve3([foot, foot.clone().lerp(head, 0.55).addScaledVector(towards, -0.06), head.clone().addScaledVector(towards, -0.05)]);
  const leafAt = (s: number) => new THREE.SphereGeometry(1, 10, 6).scale(0.2, 0.015, 0.09)
    .applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1, 0, 0), side.clone().multiplyScalar(s).addScaledVector(UP, 0.35).normalize()))
    .translate(...foot.clone().lerp(head, 0.45).addScaledVector(side, s * 0.18).toArray());
  const plant = new THREE.Mesh(mergeGeometries([new THREE.TubeGeometry(stalk, 14, 0.02, 8), leafAt(1), leafAt(-1)])!, green);
  const eye = new THREE.Mesh(new THREE.SphereGeometry(0.13, 18, 10).scale(1, 0.35, 1), brown);
  eye.position.copy(head);
  eye.quaternion.setFromUnitVectors(UP, towards);
  const petals = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 12, 8).scale(0.12, 0.045, 0.012), gold, 16);
  petals.frustumCulled = false;
  group.add(plant, eye, petals);
  return {
    group,
    /** 0 hangs its head in the shade; 1 is wide open and bright. */
    bloom(amount: number) {
      gold.color.set(0x8a6a12).lerp(new THREE.Color(0xffc300), amount);
      for (let i = 0; i < 16; i += 1) {
        const a = (i / 16) * Math.PI * 2;
        const out = side.clone().multiplyScalar(Math.cos(a)).addScaledVector(top, Math.sin(a));
        const along = out.clone().addScaledVector(towards, 0.9 * (1 - amount)).addScaledVector(UP, -0.5 * (1 - amount)).normalize();
        const face = towards.clone().addScaledVector(along, -towards.dot(along)).normalize();
        petals.setMatrixAt(i, new THREE.Matrix4().makeBasis(along, new THREE.Vector3().crossVectors(face, along), face).setPosition(head.clone().addScaledVector(along, 0.2)));
      }
      petals.instanceMatrix.needsUpdate = true;
    },
  };
}

export function createFlowerStop(tools: StopTools): LightStop {
  const { hands, reducedMotion } = tools;
  const group = new THREE.Group();
  // Square to the sun from side to side, so the shadow on it keeps the true shape of the thing.
  const board = { ...facing(at(BOARD), at(SUN).setY(0.16)), size: BOARD_SIZE };
  const shaft = createSunShaft({ through: SHAFT, sun: SUN, ground: GROUND, radius: SHAFT_RADIUS, board });
  const easel = new THREE.Group();
  put(easel, board);
  const half = BOARD_SIZE / 2;
  easel.add(
    new THREE.Mesh(mergeGeometries([[0, half + 0.02, BOARD_SIZE + 0.08, 0.04], [0, -half - 0.02, BOARD_SIZE + 0.08, 0.04], [half + 0.02, 0, 0.04, BOARD_SIZE], [-half - 0.02, 0, 0.04, BOARD_SIZE]].map(([x, y, w, h]) => new THREE.BoxGeometry(w, h, 0.04).translate(x!, y!, 0)))!, paint(COLOURS.orange)),
    new THREE.Mesh(new THREE.PlaneGeometry(BOARD_SIZE, BOARD_SIZE).rotateY(Math.PI).translate(0, 0, -0.012), paint(COLOURS.wood)),
  );
  const legs = [-1, 1].map(s => { const top = new THREE.Vector3(s * half * 0.8, -half, -0.02).applyQuaternion(board.quaternion).add(board.position); return rod(top.clone().setY(GROUND), top, 0.018, paint(COLOURS.ink)); });
  const rays = createLightRays({ pieces: 18, radius: 0.007 });
  const patch = new THREE.Mesh(new THREE.CircleGeometry(0.16, 28).rotateX(-Math.PI / 2), flat(0xfff2a8, { transparent: true, opacity: 0.95 }));
  patch.renderOrder = 3;
  const flower = createSunflower();
  const bench = table('flower', [-0.5, TABLE, 0.62], 0.95, 0.5);

  const clear = new THREE.Group();
  clear.add(
    new THREE.Mesh(new THREE.CircleGeometry(0.19, 40).translate(0, 0.3, 0), flat(0xd8f2ff, { transparent: true, opacity: 0.28, depthWrite: false })),
    new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.01, 8, 40).translate(0, 0.3, 0), paint(COLOURS.white)), handle(0.11),
  );
  const leaf = new THREE.Group();
  const outline = new THREE.Shape();
  outline.moveTo(0, 0.08);
  outline.bezierCurveTo(0.28, 0.16, 0.24, 0.44, 0, 0.56);
  outline.bezierCurveTo(-0.24, 0.44, -0.28, 0.16, 0, 0.08);
  leaf.add(
    new THREE.Mesh(new THREE.ShapeGeometry(outline, 14), paint(0x4fae35, { side: THREE.DoubleSide })),
    new THREE.Mesh(mergeGeometries([new THREE.BoxGeometry(0.012, 0.46, 0.008).translate(0, 0.31, 0),
      ...[-1, 1].flatMap(s => [0.2, 0.3, 0.4].map(y => new THREE.BoxGeometry(0.13, 0.007, 0.007).rotateZ(s * 0.6).translate(s * 0.06, y, 0)))])!, paint(0xc9ec8a)),
    handle(0.08, COLOURS.green),
  );
  const umbrella = new THREE.Group();
  const leaning = new THREE.Quaternion().setFromUnitVectors(UP, LEAN);
  const canopy = new THREE.LatheGeometry([[0, 0.075], [0.055, 0.07], [0.105, 0.055], [0.15, 0.03], [0.175, 0]].map(([r, h]) => new THREE.Vector2(r!, h! + 0.34)), 8).applyQuaternion(leaning);
  umbrella.add(new THREE.Mesh(canopy, paint(COLOURS.red, { side: THREE.DoubleSide, flatShading: true })), rod(new THREE.Vector3(), LEAN.clone().multiplyScalar(0.43), 0.007, paint(COLOURS.ink)), new THREE.Mesh(new THREE.CapsuleGeometry(0.016, 0.1, 4, 10).applyQuaternion(leaning), paint(COLOURS.orange)));
  const objects = { clear, leaf, umbrella };
  const middles = Object.fromEntries(IDS.map(id => [id, id === 'umbrella' ? LEAN.clone().multiplyScalar(SHEETS[id].middle) : new THREE.Vector3(0, SHEETS[id].middle, 0)])) as Record<SheetId, THREE.Vector3>;
  const inLight = (id: SheetId) => centred({ ...poseAt('flower', [0, 0, 0]), position: at(SHAFT) }, middles[id]);
  const sheets = Object.fromEntries(IDS.map(id => [id, loose({
    id, object: objects[id], home: poseAt('flower', SHEETS[id].home as unknown as Vec3, id === 'umbrella' ? -132 : 0), middle: middles[id], size: id === 'umbrella' ? 0.17 : SHEETS[id].size * 0.8, sheet: () => ({ ...poseAt('flower', [0, 0, 0]), position: at(SHAFT) }),
  })])) as Record<SheetId, Tool>;
  const mirror = createHandMirror(tools, poseAt('flower', [-0.32, TABLE + 0.09, 0.5]), FLOWER, shaft);
  group.add(easel, ...legs, shaft.object, rays.object, patch, flower.group, bench, clear, leaf, umbrella, mirror.object);
  quiet(group);

  const setTable = reachable('flower', bench, [...IDS.map(id => sheets[id]), mirror.tool], [0.14, -0.14, -0.12]);
  const home = (id: SheetId) => sheets[id].loose!.home;

  let open = 0;
  let last: SheetId | null = null;
  let showing: SheetId | null = null;
  /** The sheet that covers the beam best now. */
  function inTheWay(): { id: SheetId; gap: number } | null {
    let best: { id: SheetId; gap: number } | null = null;
    for (const id of IDS) {
      const gap = shaft.off(middleOf(objects[id], middles[id]));
      if (objects[id].visible && gap < SHAFT_RADIUS + SHEETS[id].size && (!best || gap < best.gap)) best = { id, gap };
    }
    return best;
  }
  function cover(id: SheetId | null) {
    if (!id) { shaft.hold(null); return; }
    // Held edge on to the sun, a flat sheet covers less.
    const turned = id === 'umbrella' ? Math.max(0.5, LEAN.clone().applyQuaternion(objects[id].quaternion).dot(at(SUN))) : Math.max(0.12, Math.abs(frontOf(objects[id]).dot(at(SUN))));
    shaft.hold(middleOf(objects[id], middles[id]), SHEETS[id].size * turned, SHEETS[id].tint);
  }
  /** Five rays side by side, so what is stopped and what is not can be counted. */
  function shadowRays(by: SheetId | null): RayPath[] {
    // One above another, so all five are seen apart from the side.
    const across = new THREE.Vector3().crossVectors(new THREE.Vector3().crossVectors(at(SUN), UP), at(SUN)).normalize();
    return [-0.2, -0.1, 0, 0.1, 0.2].flatMap((x): RayPath[] => {
      const stop = at(SHAFT).addScaledVector(across, x);
      const face = new THREE.Vector3(0, 0, 1).applyQuaternion(board.quaternion);
      const landing = stop.clone().addScaledVector(at(SUN), face.dot(board.position.clone().sub(stop)) / face.dot(at(SUN)));
      const start = stop.clone().addScaledVector(at(SUN), 0.78).toArray();
      // The umbrella is as wide as the three middle rays; the two outside pass its edge.
      if (by === 'umbrella' && Math.abs(x) < 0.15) return [{ points: [start, stop.clone().addScaledVector(at(SUN), 0.075 - 2.4 * x * x).toArray()] }];
      // Through a leaf only a thin, green part of the light goes on.
      if (by === 'leaf') return [{ points: [start, stop.toArray()] }, { points: [stop.toArray(), landing.toArray()], colour: '#4FAE35', width: 0.4 }];
      return [{ points: [start, landing.toArray()] }];
    });
  }

  return {
    group,
    tools: ({ step }) => (step === 'cast-shadows' ? IDS.map(id => sheets[id]) : step === 'light-flower' ? [mirror.tool] : []),
    guide({ step, reached, screen }) {
      if (step === 'cast-shadows') {
        const now = (IDS.find(id => sheets[id] === hands.held) ?? inTheWay()?.id) as SheetId | undefined;
        const id = now && !reached.includes(now) ? now : IDS.find(one => !reached.includes(one)) ?? 'clear';
        return { id, swap: now !== undefined && now !== id, thing: objects[id], at: middleOf(objects[id], middles[id]), to: at(SHAFT), size: 0.17, near: 0.15 };
      }
      // With a mouse the mirror waits in the beam and its light goes where the pointer is, so there is no ring to bring it to.
      if (step === 'light-flower' && screen) return { id: 'mirror', thing: mirror.object, aim: at(FLOWER) };
      return step === 'light-flower' ? { id: 'mirror', thing: mirror.object, at: middleOf(mirror.object, MIRROR_MIDDLE), to: at(SHAFT), size: 0.15, near: 0.2, aim: at(FLOWER) } : null;
    },
    enter({ step, done, screen, eye }) {
      setTable(screen, eye);
      const shadows = !done('why-shadow');
      for (const id of IDS) {
        objects[id].visible = shadows;
        if (step === 'cast-shadows') put(objects[id], home(id));
        else if (step === 'why-shadow') hands.glide(sheets[id], home(id));
      }
      mirror.object.visible = !shadows;
      if (step === 'light-flower') put(mirror.object, mirror.tool.loose!.home);
      else if (done('light-flower')) mirror.solve();
      last = showing = null;
    },
    frame(view: View) {
      const { step, dt, time, done } = view;
      let live = {};
      let glow = 0;
      patch.visible = false;
      rays.object.visible = false;
      if (step === 'why-shadow') {
        // The last part shows all three again, one after another.
        const by = view.beat === 0 ? null : view.beat === 1 ? 'umbrella' : IDS[Math.floor(time / 2.6) % 3]!;
        if (by !== showing) { showing = by; for (const id of IDS) hands.glide(sheets[id], id === by ? inLight(id) : home(id), 0.3); }
        const there = by && shaft.off(middleOf(objects[by], middles[by])) < 0.05 ? by : null;
        cover(there);
        rays.object.visible = true;
        rays.setPaths(shadowRays(there));
      } else if (mirror.object.visible) {
        mirror.shade();
        const light = mirror.light();
        if (light.lit) {
          rays.object.visible = true;
          rays.setPaths([{ points: light.path, width: 1.6 }]);
          patch.visible = light.onGround;
          patch.position.copy(light.end);
          glow = 1 - THREE.MathUtils.smoothstep(light.wrong, 3.5, 14) * 0.999;
          if (light.wrong > 14) glow = 0;
        }
        live = light.lit && light.hit ? { goal: 'lit', hold: 0.6 } : { hint: light.hint };
      } else {
        const near = inTheWay();
        last = near?.id ?? null;
        cover(last);
        if (step === 'cast-shadows') live = near && near.gap < 0.16 ? { goal: near.id, hold: 0.9 } : { hint: hands.held ? 'outside' : undefined };
      }
      if (done('light-flower')) glow = 1;
      const next = reducedMotion ? glow : approach(open, glow, dt / 0.8);
      if (next !== open || open === 0) flower.bloom(open = next);
      rays.update(time, reducedMotion);
      return live;
    },
    press(button, { step }) {
      if (step === 'cast-shadows' && button in sheets) {
        for (const id of IDS) hands.glide(sheets[id], id === button ? inLight(id) : home(id));
      } else if (step === 'light-flower') mirror.nudge(button);
    },
    solve({ step }) {
      if (step === 'light-flower') mirror.solve();
    },
    dispose() { shaft.dispose(); rays.dispose(); },
  };
}
