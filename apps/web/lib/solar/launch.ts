/** Earth's flight round the real Sun of the scene, and the small desk the child sends it from. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Hands, Tool } from '../hands/handTools';
import { fly, launch, PUSHES, START, UNIT, type Flight, type Push } from './orbitPhysics';

const quiet = <T extends THREE.Object3D>(object: T): T => { object.traverse(node => { node.raycast = () => undefined; }); return object; };
export const COLOURS = { pull: 0xff2e93, speed: 0xffffff, dark: 0x160a33, slow: 0xff8a3d, medium: 0x6dff9a, fast: 0x5fe0ff, demo: 0xffe27a } as const;

/** Thick arrows with a dark edge, one metre long along +y until they are stretched. */
export function createArrows(colour: number, count: number) {
  const shape = (more: number) => mergeGeometries([
    new THREE.CylinderGeometry(0.3 + more, 0.3 + more, 0.66 + more * 0.1, 14).translate(0, 0.33, 0),
    new THREE.ConeGeometry(0.85 + more * 1.9, 0.36 + more * 0.16, 18).translate(0, 0.82, 0),
  ])!;
  const inside = new THREE.InstancedMesh(shape(0), new THREE.MeshBasicMaterial({ color: colour }), count);
  const edge = new THREE.InstancedMesh(shape(0.2), new THREE.MeshBasicMaterial({ color: COLOURS.dark, side: THREE.BackSide }), count);
  const object = quiet(new THREE.Group().add(edge, inside));
  for (const mesh of [inside, edge]) mesh.frustumCulled = false;
  const [matrix, turn, up] = [new THREE.Matrix4(), new THREE.Quaternion(), new THREE.Vector3(0, 1, 0)];
  return {
    object,
    /** The arrows on show now: from where, which way, how long and how thick. */
    set(list: readonly { from: THREE.Vector3; way: THREE.Vector3; long: number; thick: number }[]) {
      object.visible = list.length > 0;
      inside.count = edge.count = list.length;
      list.forEach(({ from, way, long, thick }, i) => {
        matrix.compose(from, turn.setFromUnitVectors(up, way), new THREE.Vector3(thick, Math.max(long, 0.01), thick));
        for (const mesh of [inside, edge]) mesh.setMatrixAt(i, matrix);
      });
      inside.instanceMatrix.needsUpdate = edge.instanceMatrix.needsUpdate = true;
    },
    dispose() { for (const mesh of [inside, edge]) { mesh.geometry.dispose(); (mesh.material as THREE.Material).dispose(); mesh.dispose(); } },
  };
}

/** A way Earth can be sent: one of the child's three pushes, or what is shown while gravity is explained. */
export type Sending = Push | 'still' | 'straight';
/** Seconds to look at what came of it, before Earth is set out again. */
const LOOK = 1.7;
const DOTS = 260;
/** Metres between two dots of a path. */
const GAP = 15;

export function createFlight() {
  const object = new THREE.Group();
  const paths = Object.fromEntries((['slow', 'medium', 'fast', 'demo'] as const).map(id => {
    const geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(DOTS * 3), 3));
    geometry.setDrawRange(0, 0);
    const points = new THREE.Points(geometry, new THREE.PointsMaterial({ color: COLOURS[id], size: 5, sizeAttenuation: false }));
    points.frustumCulled = false;
    object.add(points);
    return [id, points];
  })) as unknown as Record<Push | 'demo', THREE.Points>;
  quiet(object);
  const place = new THREE.Vector3(START * UNIT, 0, 0);
  const last = new THREE.Vector3();
  let now: Flight | null = null;
  let sending: Sending | null = null;
  let again = false;
  let rested = 0;
  const pathOf = (what: Sending) => paths[what === 'still' || what === 'straight' ? 'demo' : what];
  const where = ({ x, y }: Flight) => place.set(x * UNIT, 0, -y * UNIT);
  const dot = (path: THREE.Points) => {
    const { geometry } = path;
    const at = geometry.drawRange.count;
    if (at >= DOTS) return;
    geometry.getAttribute('position').setXYZ(at, place.x, 0, place.z);
    geometry.getAttribute('position').needsUpdate = true;
    geometry.setDrawRange(0, at + 1);
    last.copy(place);
  };
  const clear = (path: THREE.Points) => path.geometry.setDrawRange(0, 0);
  const wait = () => { now = null; sending = null; rested = 0; place.set(START * UNIT, 0, 0); };
  const send = (what: Sending, repeat = false) => {
    sending = what;
    again = repeat;
    rested = 0;
    now = launch(what === 'still' ? 0 : what === 'straight' ? 1 : PUSHES[what], what !== 'straight');
    where(now);
    clear(pathOf(what));
    dot(pathOf(what));
  };
  return {
    object, place,
    get flight() { return now; },
    get sending() { return sending; },
    send,
    /** Back to the start, and still. */
    wait,
    /** Round and round at the right speed, as if it had always been so. */
    keepRound() { if (sending !== 'medium' || !now?.gravity || now.end) send('medium'); },
    gravityOff() { if (now) { now.gravity = false; clear(paths.demo); dot(paths.demo); } },
    /** Nothing but Earth is left. */
    clean() { for (const path of Object.values(paths)) clear(path); },
    /** Which way Earth moves, and how fast: 1 is the speed of a round orbit. */
    motion(out: THREE.Vector3) { const f = now; if (!f) { out.set(0, 0, -1); return 0; } const speed = Math.hypot(f.vx, f.vy); if (speed > 1e-4) out.set(f.vx / speed, 0, -f.vy / speed); return speed * Math.sqrt(START); },
    /** Moves on. Says when Earth has just met the Sun, left, or been round once. */
    update(dt: number): 'in' | 'away' | 'round' | 'reset' | null {
      if (!now || !sending) return null;
      if (now.end) {
        // Out of sight inside the Sun, or beyond the last world.
        if (now.end === 'in') place.multiplyScalar(Math.exp(-dt * 6));
        rested += dt;
        if (rested < LOOK) return null;
        if (again) send(sending); else wait();
        return 'reset';
      }
      const before = now.turned;
      fly(now, dt);
      where(now);
      if (now.turned < Math.PI * 2 && place.distanceTo(last) > GAP) dot(now.gravity || sending === 'straight' ? pathOf(sending) : paths.demo);
      if (!now.gravity && sending !== 'straight' && place.distanceTo(last) > GAP) dot(paths.demo);
      return now.end ?? (before < Math.PI * 2 && now.turned >= Math.PI * 2 ? 'round' : null);
    },
    dispose() { for (const path of Object.values(paths)) { path.geometry.dispose(); (path.material as THREE.Material).dispose(); } },
  };
}

// ---------------------------------------------------------------------------------------------------- the desk
/** Across the desk, in metres from its middle: where the handle rests, and where each push is. */
export const STOPS = { rest: -0.215, slow: -0.115, medium: -0.01, fast: 0.095 } as const;
const SWITCH_AT = 0.2;
/** Half the width and height of the desk. */
export const DESK = { wide: 0.27, high: 0.095 } as const;
const TRACK_UP = 0.018;
const ORDER = ['slow', 'medium', 'fast'] as const satisfies readonly Push[];

function deskPicture(): THREE.Texture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [1080, 380];
  const pen = canvas.getContext('2d');
  if (!pen) return null;
  const x = (metres: number) => 540 + metres * 2000;
  const box = (left: number, top: number, wide: number, high: number, round: number, fill: string) => { pen.fillStyle = fill; pen.beginPath(); pen.roundRect(left, top, wide, high, round); pen.fill(); };
  box(0, 0, 1080, 380, 54, '#FFFFFF');
  box(9, 9, 1062, 362, 46, '#0B1A42');
  box(x(STOPS.rest) - 22, 136, x(STOPS.fast) - x(STOPS.rest) + 44, 36, 18, '#0B0424');
  pen.textAlign = 'center';
  pen.textBaseline = 'middle';
  for (const id of ORDER) {
    box(x(STOPS[id]) - 92, 218, 184, 92, 24, `#${COLOURS[id].toString(16).padStart(6, '0')}`);
    box(x(STOPS[id]) - 7, 176, 14, 42, 4, `#${COLOURS[id].toString(16).padStart(6, '0')}`);
    pen.fillStyle = '#08122E';
    pen.font = '900 50px Nunito, "Trebuchet MS", sans-serif';
    pen.fillText(id[0]!.toUpperCase() + id.slice(1), x(STOPS[id]), 266, 170);
  }
  pen.fillStyle = '#FFFFFF';
  pen.font = '900 46px Nunito, "Trebuchet MS", sans-serif';
  pen.fillText('Gravity', x(SWITCH_AT), 318, 200);
  pen.font = '900 42px Nunito, "Trebuchet MS", sans-serif';
  pen.fillText('Push', x(STOPS.rest) + 46, 66, 160);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

export interface DeskPlace { readonly position: THREE.Vector3; readonly quaternion: THREE.Quaternion; readonly scale: number }
export function createDesk(hands: Hands, { onTaken, onPress }: { onTaken(): void; onPress(): void }) {
  const object = new THREE.Group();
  object.name = 'launch-desk';
  const picture = deskPicture();
  const face = new THREE.Mesh(new THREE.PlaneGeometry(DESK.wide * 2, DESK.high * 2), new THREE.MeshBasicMaterial(picture ? { map: picture, transparent: true } : { color: 0x0b1a42 }));
  const knob = new THREE.Group();
  const [stem, ball, rim] = [
    new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.011, 0.03, 12).rotateX(Math.PI / 2).translate(0, 0, 0.015), new THREE.MeshLambertMaterial({ color: 0xc9cbe0 })),
    new THREE.Mesh(new THREE.SphereGeometry(0.023, 24, 16).translate(0, 0, 0.034), new THREE.MeshLambertMaterial({ color: 0xffc300, emissive: 0x5a3c00 })),
    new THREE.Mesh(new THREE.SphereGeometry(0.0265, 24, 16).translate(0, 0, 0.034), new THREE.MeshBasicMaterial({ color: COLOURS.dark, side: THREE.BackSide })),
  ];
  knob.add(rim, stem, ball);
  const toggle = new THREE.Group();
  const lamp = new THREE.MeshLambertMaterial({ color: COLOURS.pull, emissive: 0x6a0f3a });
  toggle.add(
    new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.036, 0.012, 32).rotateX(Math.PI / 2).translate(0, 0, 0.006), new THREE.MeshLambertMaterial({ color: 0xffffff })),
    new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.016, 32).rotateX(Math.PI / 2).translate(0, 0, 0.018), lamp),
  );
  toggle.position.set(SWITCH_AT, TRACK_UP - 0.002, 0);
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.03, 1, 14).translate(0, -0.5, -0.03), new THREE.MeshLambertMaterial({ color: 0x24407e }));
  object.add(face, knob, toggle, post);
  quiet(object);
  for (const mesh of [face, knob, toggle].flatMap(one => { const all: THREE.Mesh[] = []; one.traverse(node => { if ((node as THREE.Mesh).isMesh) all.push(node as THREE.Mesh); }); return all; })) mesh.renderOrder = 30;
  /** What the hands hold is an empty point in the world, and the knob follows it. */
  const [held, pressed] = [new THREE.Object3D(), new THREE.Object3D()];
  let pulled: number = STOPS.rest;
  let [offset, screenwards] = [0, false];
  let off = false;
  /** A push made with a page button: the knob moves by itself. */
  let own: { to: Push; t: number } | null = null;
  const local = new THREE.Vector3();
  const acrossOf = (hand: THREE.Vector3, ray: THREE.Ray, screen: boolean): number => {
    if (!screen) return object.worldToLocal(local.copy(hand)).x;
    const through = object.localToWorld(new THREE.Vector3(0, 0, 0.034));
    const on = ray.intersectPlane(new THREE.Plane().setFromNormalAndCoplanarPoint(new THREE.Vector3(0, 0, 1).applyQuaternion(object.quaternion), through), local);
    return on ? object.worldToLocal(on).x : pulled;
  };
  const nearest = (across: number): Push | null => (across < (STOPS.rest + STOPS.slow) / 2 ? null : ORDER.reduce((best, id) => (Math.abs(STOPS[id] - across) < Math.abs(STOPS[best] - across) ? id : best)));
  const handle: Tool = {
    id: 'handle', object: held, grip: new THREE.Vector3(), get size() { return 0.034 * object.scale.x; }, get mark() { return 0.036 * object.scale.x; },
    taken: () => { own = null; onTaken(); },
    click: () => ORDER.indexOf(nearest(pulled) as Push),
    fixed: {
      start: (hand, ray, kind) => { screenwards = kind === 'screen'; offset = pulled - acrossOf(hand.position, ray, screenwards); },
      move: (hand, ray) => {
        const across = THREE.MathUtils.clamp(acrossOf(hand.position, ray, screenwards) + offset, STOPS.rest, STOPS.fast + 0.01);
        const stop = nearest(across);
        // It falls into each stop, so a trembling hand still makes a clear choice.
        pulled = stop && Math.abs(STOPS[stop] - across) < 0.026 ? STOPS[stop] : across;
      },
    },
  };
  const button: Tool = { id: 'switch', object: pressed, grip: new THREE.Vector3(), get size() { return 0.034 * object.scale.x; }, get mark() { return 0.045 * object.scale.x; }, taken: onPress, fixed: { start: () => undefined, move: () => undefined } };
  return {
    object,
    place({ position, quaternion, scale }: DeskPlace, standing: number) {
      object.position.copy(position);
      object.quaternion.copy(quaternion);
      object.scale.setScalar(scale);
      knob.position.set(pulled, TRACK_UP, 0);
      post.visible = standing > 0;
      post.scale.y = Math.max(standing, 0.01);
      object.updateMatrixWorld(true);
      held.position.copy(object.localToWorld(local.set(pulled, TRACK_UP, 0.034)));
      pressed.position.copy(object.localToWorld(local.set(SWITCH_AT, TRACK_UP, 0.02)));
    },
    tools: (which: 'handle' | 'switch' | null): readonly Tool[] => (which === 'handle' ? [handle] : which === 'switch' && !off ? [button] : []),
    /** The world place of a stop, for the ring that shows where to pull to. */
    stop: (id: Push) => object.localToWorld(new THREE.Vector3(STOPS[id], TRACK_UP, 0.034)),
    knob: held, switch: pressed,
    corners: () => [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, y]) => object.localToWorld(new THREE.Vector3(x! * DESK.wide, y! * DESK.high, 0))),
    get choice() { return nearest(pulled); },
    /** 0 at rest, 1 at the fastest push. */
    get pull() { return THREE.MathUtils.clamp((pulled - STOPS.rest) / (STOPS.fast - STOPS.rest), 0, 1); },
    press(to: Push) { own = { to, t: 0 }; },
    get busy() { return own !== null; },
    setOff(on: boolean) { off = on; lamp.color.set(on ? 0x6b6f8a : COLOURS.pull); lamp.emissive.set(on ? 0x000000 : 0x6a0f3a); toggle.children[1]!.position.z = on ? -0.009 : 0; },
    /** Moves the knob. Tells which push has just been let go. */
    update(dt: number): Push | null {
      if (own) {
        own.t += dt;
        pulled = THREE.MathUtils.lerp(STOPS.rest, STOPS[own.to], THREE.MathUtils.smoothstep(own.t, 0, 0.6));
        if (own.t < 0.85) return null;
        const { to } = own;
        own = null;
        return to;
      }
      if (hands.held?.id !== 'handle') pulled = THREE.MathUtils.lerp(pulled, STOPS.rest, 1 - Math.exp(-dt * 16));
      return null;
    },
    dispose() { picture?.dispose(); object.traverse(node => { const mesh = node as THREE.Mesh; mesh.geometry?.dispose?.(); (mesh.material as THREE.Material | undefined)?.dispose?.(); }); },
  };
}
