/** Small working parts for the stops of the garden: the brush, loose pollen, visitors and leaves. */
import * as THREE from 'three';
import type { Hands, Pose, Tool } from '../hands/handTools';
import { approach, at, loose, paint, quiet, rod, UP, type Guide, type LightStop, type View } from '../light-stops/parts';
import type { Vec3 } from '../optics/rays';
import { GROUND, type LeafPlace, VISITORS } from './pollenPlaces';

/** One place of the chapter. Where Pixi only explains there is nothing to take, and `show` is what the arrow points at. */
export type Stop = Pick<LightStop, 'group' | 'frame' | 'dispose'> & Partial<Pick<LightStop, 'tools' | 'guide' | 'press' | 'solve'>> & {
  enter(view: View): void;
  show?(view: View): THREE.Vector3 | null;
};
export interface PollenTools {
  readonly hands: Hands;
  readonly reducedMotion: boolean;
  /** A fresh copy of a named model, lit by the scene. */
  piece(name: string): THREE.Group;
  /** The same, but it stays simple also when the child is near: for small things. */
  plainPiece(name: string): THREE.Group;
  /** Leafy twigs for a small plant; nothing where pictures cannot be loaded. */
  sprays?(places: readonly (readonly [THREE.Vector3, THREE.Vector3, number])[]): THREE.Object3D;
  /** A bee is in the air at this moment. */
  hum?(): void;
}
export const YELLOW = 0xffc21a;
export const GOLD = 0xff8a00;
export const turnOf = (forward: THREE.Vector3, up = UP): THREE.Quaternion => {
  const x = forward.clone().normalize();
  const z = new THREE.Vector3().crossVectors(x, up).normalize();
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, new THREE.Vector3().crossVectors(z, x), z));
};

/** A thin post with a small cup, where a tool waits for the child. */
export function createStand(place: Vec3): THREE.Group {
  const group = new THREE.Group();
  const top = at(place);
  group.add(rod(top.clone().setY(GROUND), top, 0.011, paint(0xf6f1e6)), new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.026, 0.05, 14).translate(...place), paint(0x22357a)));
  quiet(group);
  return group;
}

/** Runs a tool through some places by itself, for the page buttons and for Show me. Taking the tool stops it. */
export function createErrand(hands: Hands) {
  let left: { tool: Tool; pose: () => Pose; wait: number }[] = [];
  let resting = 0;
  let going = false;
  return {
    get busy() { return left.length > 0; },
    stop() { left = []; going = false; },
    run(next: readonly { tool: Tool; pose: () => Pose; wait: number }[]) { left = [...next]; going = false; },
    update(dt: number) {
      const now = left[0];
      if (!now) return;
      if (hands.held) { left = []; going = false; return; }
      if (!going) { going = true; resting = now.wait; hands.glide(now.tool, now.pose(), 0.55); return; }
      if (hands.gliding()) return;
      resting -= dt;
      if (resting <= 0) { left.shift(); going = false; }
    },
  };
}

// ---------------------------------------------------------------------------------------------- pollen
const grain = () => new THREE.IcosahedronGeometry(1, 1);
/** Grains that stay where they landed. */
export function createGrains(most: number, colour = YELLOW) {
  const object = new THREE.InstancedMesh(grain(), paint(colour, { emissive: colour, emissiveIntensity: 0.25 }), most);
  object.frustumCulled = false;
  object.raycast = () => undefined;
  object.count = 0;
  const matrix = new THREE.Matrix4();
  return {
    object,
    clear() { object.count = 0; },
    add(places: readonly THREE.Vector3[], size: number) {
      for (const place of places) {
        if (object.count >= most) return;
        object.setMatrixAt(object.count, matrix.makeScale(size, size, size).setPosition(place));
        object.count += 1;
      }
      object.instanceMatrix.needsUpdate = true;
    },
  };
}
/** The same scatter every time, so pictures can be compared. */
export function createChance(seed = 7) {
  let now = seed;
  return () => { now = (now * 16807) % 2147483647; return (now % 10000) / 10000; };
}
/** Points on the surface of a model near a place, for grains to sit on. */
export function onSurface(model: THREE.Object3D, near: THREE.Vector3, reach: number, count: number): THREE.Vector3[] {
  const found: THREE.Vector3[] = [];
  model.updateWorldMatrix(true, true);
  model.traverse(node => {
    const mesh = node as THREE.Mesh;
    const all = mesh.isMesh ? mesh.geometry.getAttribute('position') : null;
    for (let i = 0; all && i < all.count; i += 1) {
      const place = new THREE.Vector3().fromBufferAttribute(all, i).applyMatrix4(mesh.matrixWorld);
      if (place.distanceTo(near) < reach) found.push(place);
    }
  });
  const chance = createChance(11);
  return Array.from({ length: Math.min(count, found.length) }, () => found[Math.floor(chance() * found.length)]!);
}
export const around = (place: THREE.Vector3, reach: number, count: number, seed = 5): THREE.Vector3[] => {
  const chance = createChance(seed);
  return Array.from({ length: count }, () => place.clone().add(new THREE.Vector3(chance() - 0.5, chance() - 0.5, chance() - 0.5).multiplyScalar(reach * 2)));
};
/** Loose grains in the air: they drift with the wind and fall. */
export function createDust(most: number, size = 0.006, colour = YELLOW) {
  const object = new THREE.InstancedMesh(grain(), new THREE.MeshBasicMaterial({ color: colour }), most);
  object.frustumCulled = false;
  object.raycast = () => undefined;
  const grains = Array.from({ length: most }, () => ({ at: new THREE.Vector3(), way: new THREE.Vector3(), left: 0, fall: 0 }));
  const matrix = new THREE.Matrix4();
  let next = 0;
  return {
    object,
    /** `fall` is how fast it gathers speed downwards, in metres a second each second. */
    emit(from: THREE.Vector3, way: THREE.Vector3, seconds: number, fall: number) {
      const one = grains[next]!;
      next = (next + 1) % most;
      one.at.copy(from); one.way.copy(way); one.left = seconds; one.fall = fall;
    },
    clear() { for (const one of grains) one.left = 0; },
    update(dt: number) {
      let shown = 0;
      for (const one of grains) {
        if (one.left <= 0) continue;
        one.left -= dt;
        one.way.y -= one.fall * dt;
        one.at.addScaledVector(one.way, dt);
        if (one.at.y < 0.02) { one.at.y = 0.02; one.way.set(0, 0, 0); one.fall = 0; }
        const s = size * Math.min(1, one.left * 3);
        object.setMatrixAt(shown, matrix.makeScale(s, s, s).setPosition(one.at));
        shown += 1;
      }
      object.count = shown;
      object.instanceMatrix.needsUpdate = true;
    },
  };
}
/** Dots that run along a curved path, to show which way pollen went. */
export function createTrail(count = 16, size = 0.008, colour = 0xffd400) {
  const object = new THREE.InstancedMesh(grain(), new THREE.MeshBasicMaterial({ color: colour, depthTest: false, transparent: true }), count);
  object.frustumCulled = false;
  object.raycast = () => undefined;
  object.renderOrder = 40;
  object.visible = false;
  const matrix = new THREE.Matrix4();
  return {
    object,
    show(path: THREE.Curve<THREE.Vector3> | null, time: number, still: boolean) {
      object.visible = path !== null;
      if (!path) return;
      for (let i = 0; i < count; i += 1) {
        const t = (i / count + (still ? 0 : time * 0.12)) % 1;
        object.setMatrixAt(i, matrix.makeScale(size, size, size).setPosition(path.getPoint(t)));
      }
      object.instanceMatrix.needsUpdate = true;
    },
  };
}
export function arch(from: THREE.Vector3, to: THREE.Vector3, up: number) {
  return new THREE.QuadraticBezierCurve3(from, from.clone().lerp(to, 0.5).add(new THREE.Vector3(0, up * 2, 0)), to);
}

/** The dashed ring goes only well inside the place that counts: `actOf` lets go a quarter later, and between the two a child would see nothing to aim at. */
const SURE = 0.75;

// ---------------------------------------------------------------------------------------------- brush
/** On a screen the handle comes up to the right, so it never hides what is touched. */
export const BRUSH_WAY = new THREE.Quaternion().setFromUnitVectors(UP, new THREE.Vector3(0.74, 0.46, 0.5).normalize());
const BRUSH_IN_HAND: Pose = { position: new THREE.Vector3(0, 0.012, -0.16), quaternion: new THREE.Quaternion().setFromUnitVectors(UP, new THREE.Vector3(0, 0.12, 1).normalize()) };
export function createBrush(tools: PollenTools, home: Vec3, size = 1.25) {
  const object = new THREE.Group();
  const [body, pollen] = [tools.piece('Brush'), tools.piece('Brush_Pollen')];
  body.scale.setScalar(size);
  pollen.scale.setScalar(size * 1.06);
  object.add(body, pollen);
  let through = at(home);
  const tool = loose({
    id: 'brush', object, home: { position: at(home), quaternion: new THREE.Quaternion() }, grip: new THREE.Vector3(0, 0.12 * size, 0), size: 0.05, inHand: BRUSH_IN_HAND,
    sheet: () => ({ position: through, quaternion: BRUSH_WAY }),
  });
  const stand = createStand([home[0], home[1] - 0.005, home[2]]);
  return {
    object, tool, stand,
    /** The very end of the hairs. */
    get tip() { return object.position; },
    load(on: boolean) { pollen.visible = on; },
    /** On a screen the brush slides on a sheet through this place. */
    slideAt(place: THREE.Vector3) { through = place; },
    to: (place: THREE.Vector3): Pose => ({ position: place.clone(), quaternion: BRUSH_WAY }),
    guide: (id: string, to: THREE.Vector3, size = 0.055, near = 0.05): Guide => ({ id, thing: object, at: object.position.clone(), to, size, near: near * SURE, aim: to }),
  };
}

// ---------------------------------------------------------------------------------------------- visitors
/** The bee, the butterfly or the sunbird. In its own directions it looks along +x, with +y up. */
export function createVisitor(tools: PollenTools, kind: 'bee' | 'butterfly' | 'bird') {
  const object = new THREE.Group();
  const model = new THREE.Group();
  object.add(model);
  const pollen = kind === 'butterfly' ? null : tools.piece(kind === 'bee' ? 'Bee_Pollen' : 'Sunbird_Pollen');
  const wings: [THREE.Group, number][] = [];
  if (kind === 'bird') model.add(tools.piece('Sunbird'));
  else {
    const [name, side, up] = kind === 'bee' ? ['Bee', 0.0011, 0.00175] as const : ['Butterfly', 0.0012, 0.0018] as const;
    model.add(tools.piece(`${name}_Body`));
    for (const [end, s] of [['Left', 1], ['Right', -1]] as const) {
      const wing = tools.piece(`${name}_Wing${end}`);
      wing.position.set(0, up, -s * side);
      wings.push([wing, s]);
      model.add(wing);
    }
  }
  if (pollen) model.add(pollen);
  const { at: place, turn, size } = VISITORS[kind];
  const home: Pose = { position: at(place), quaternion: new THREE.Quaternion(...turn) };
  return {
    object, home,
    pollen(on: boolean) { if (pollen) pollen.visible = on; },
    /** On its flower, as in the approved pictures. */
    rest(bigger = 1) { object.position.copy(home.position); object.quaternion.copy(home.quaternion); object.scale.setScalar(size * bigger); },
    fly(path: THREE.Curve<THREE.Vector3>, share: number, bigger: number) {
      const t = THREE.MathUtils.clamp(share, 0, 1);
      object.position.copy(path.getPointAt(t));
      const way = path.getTangentAt(Math.min(t, 0.999)).setY(0);
      if (way.lengthSq() > 1e-6) object.quaternion.copy(turnOf(way));
      object.scale.setScalar(size * bigger);
    },
    beat(time: number, flying: boolean, still: boolean) {
      const open = kind === 'butterfly' ? 0.5 + (still ? 0 : 0.35 * Math.sin(time * 2.2)) : still ? 0.3 : flying ? 0.25 + 0.75 * Math.sin(time * 70) : 0.35 + 0.05 * Math.sin(time * 9);
      if (kind === 'bee' && flying && !still && object.visible) tools.hum?.();
      for (const [wing, s] of wings) wing.rotation.x = s * open;
      if (kind === 'bird' && !still) model.rotation.z = 0.035 * Math.max(0, Math.sin(time * 1.7)) ** 6;
    },
  };
}

// ---------------------------------------------------------------------------------------------- leaves that lift
/** Pumpkin leaves on long stalks, which rise to show what is under them. */
export function createLeaves(tools: PollenTools, places: readonly LeafPlace[]) {
  const group = new THREE.Group();
  const leaves = places.map((place, i) => {
    const leaf = tools.piece('Leaf');
    leaf.position.set(...place.foot);
    leaf.rotation.y = (i % 3 - 1) * 0.35;
    group.add(leaf);
    let lift = 0;
    const draw = () => { leaf.scale.set(place.size, place.size * (1 + 1.1 * lift), place.size); leaf.rotation.x = -0.3 * lift; };
    draw();
    return {
      set(up: boolean) { lift = up ? 1 : 0; draw(); },
      update(dt: number, up: boolean) { const goal = up ? 1 : 0; if (lift === goal) return; lift = tools.reducedMotion ? goal : approach(lift, goal, dt * 1.8); draw(); },
    };
  });
  return { group, leaves };
}
