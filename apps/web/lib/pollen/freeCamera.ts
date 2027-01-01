import * as THREE from 'three';

/**
 * Lets the child move a flat screen's camera themselves, on top of the view the lesson chose: round what they look at,
 * nearer or farther, and anywhere in the garden. It also carries the camera from one activity's view to the next.
 */
type Range = readonly [low: number, high: number];
/** The garden, and how low and high the camera may go, in metres. */
const GARDEN: { readonly x: Range; readonly y: Range; readonly z: Range } = { x: [-10, 9.5], y: [0.25, 6], z: [-11, 6] };
/** Metres from what is looked at. */
const NEAREST = 0.32;
const FARTHEST = 9;
/** Down and up, in radians. */
const TILT: Range = [-1.45, 0.6];
const WALK = 1.7;

/** How far the child may go. A chapter that is not a garden gives its own, and may change it with every place. */
export interface CameraLimits {
  readonly room: { readonly x: Range; readonly y: Range; readonly z: Range };
  readonly nearest: number; readonly farthest: number;
  /** Metres a second. */
  readonly walk: number;
  /** For a trip of some metres: how high the camera rises on the way, and how many seconds it takes. */
  trip(metres: number): { readonly high: number; readonly seconds: number };
  /** Last word on where the camera may be. */
  keepOut?(at: THREE.Vector3): void;
}
const IN_THE_GARDEN: CameraLimits = {
  room: GARDEN, nearest: NEAREST, farthest: FARTHEST, walk: WALK,
  trip: metres => ({ high: Math.min(0.9, metres * 0.1), seconds: THREE.MathUtils.clamp(0.7 + metres * 0.16, 0.7, 2) }),
};

interface Shot { readonly at: THREE.Vector3; readonly turn: THREE.Quaternion; readonly scale: number; readonly x: number; readonly y: number }

export function createFreeCamera(camera: THREE.PerspectiveCamera, base: THREE.Euler, { reducedMotion = false, limits = () => IN_THE_GARDEN }: { readonly reducedMotion?: boolean; readonly limits?: () => CameraLimits } = {}) {
  const pivot = new THREE.Vector3();
  const still = () => ({ move: new THREE.Vector3(), round: 0, tilt: 0, zoom: 1 });
  let [want, now] = [still(), still()];
  let moved = false;
  /** The lesson's own view, as it was before the child's changes. */
  let own: Shot | null = null;
  let trip: { readonly from: Shot; readonly high: number; readonly seconds: number; t: number } | null = null;
  const [far, scratch, side] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const up = new THREE.Vector3(0, 1, 0);
  const clamp = THREE.MathUtils.clamp;

  const read = (): Shot => ({ at: camera.position.clone(), turn: camera.quaternion.clone(), scale: 1 / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)), x: camera.view?.offsetX ?? 0, y: camera.view?.offsetY ?? 0 });
  const write = ({ at, turn, scale, x, y }: Shot) => {
    camera.position.copy(at);
    camera.quaternion.copy(turn);
    camera.fov = 2 * THREE.MathUtils.radToDeg(Math.atan(1 / scale));
    if (camera.view) Object.assign(camera.view, { offsetX: x, offsetY: y });
    camera.updateProjectionMatrix();
  };
  const reach = () => scratch.copy(own?.at ?? camera.position).sub(pivot).length();
  const touched = () => { moved = true; };

  return {
    /** The child has moved the camera away from the lesson's view. */
    get moved() { return moved; },
    /** On its way to the next activity, or still easing after a drag. */
    get busy() { return trip !== null || Math.abs(want.round - now.round) + Math.abs(want.tilt - now.tilt) + Math.abs(want.zoom - now.zoom) + want.move.distanceTo(now.move) > 0.004; },
    get travelling() { return trip !== null; },
    /** Puts back the lesson's own view, so that the lesson's camera can go on from it. Call at the start of every frame. */
    lift() { if (own) write(own); },
    /** Call once the lesson's camera stands at a new view; `before` is what was on show. */
    travel(before: Shot | null, at: THREE.Vector3) {
      pivot.copy(at);
      want = still();
      now = still();
      moved = false;
      own = read();
      own.turn.setFromEuler(base);
      const way = before?.at.distanceTo(own.at) ?? 0;
      trip = before && !reducedMotion ? { from: before, t: 0, ...limits().trip(way) } : null;
    },
    shot: read,
    /** Forgets everything, as when a headset takes over. */
    forget() { own = null; trip = null; want = still(); now = still(); moved = false; },
    /** Back to the lesson's view. */
    home() { want = still(); want.round = 0; moved = false; },
    /** Round what is looked at, in radians. */
    orbit(right: number, down: number) {
      want.round = want.round - right;
      want.tilt = clamp(want.tilt + down, base.x - TILT[1], base.x - TILT[0]);
      touched();
    },
    /** More than 1 goes farther away, less than 1 comes nearer. */
    zoom(by: number) {
      const metres = Math.max(reach(), 0.01);
      const { nearest, farthest } = limits();
      want.zoom = clamp(want.zoom * by, Math.min(nearest / metres, 1), Math.max(farthest / metres, 1));
      touched();
    },
    /** Slides the picture by pixels, as if the garden were held by the hand. */
    slide(x: number, y: number, height: number) {
      const metres = (2 * reach() * want.zoom * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))) / height;
      side.set(1, 0, 0).applyQuaternion(camera.quaternion);
      want.move.addScaledVector(side, -x * metres);
      side.set(0, 1, 0).applyQuaternion(camera.quaternion);
      want.move.addScaledVector(side, y * metres);
      touched();
    },
    /** Walks over the ground: right and ahead, each from -1 to 1. */
    walk(right: number, ahead: number, dt: number) {
      const facing = base.y + want.round;
      want.move.x += (Math.cos(facing) * right - Math.sin(facing) * ahead) * limits().walk * dt;
      want.move.z += (-Math.sin(facing) * right - Math.cos(facing) * ahead) * limits().walk * dt;
      touched();
    },
    /** Call after the lesson's camera has been worked out. */
    update(dt: number) {
      camera.rotation.copy(base);
      own = read();
      const { room, keepOut } = limits();
      // What is looked at stays in the garden.
      for (const axis of ['x', 'y', 'z'] as const) want.move[axis] = clamp(want.move[axis], room[axis][0] - pivot[axis], room[axis][1] - pivot[axis]);
      const share = reducedMotion ? 1 : 1 - Math.exp(-dt * 13);
      now.move.lerp(want.move, share);
      for (const key of ['round', 'tilt', 'zoom'] as const) now[key] += (want[key] - now[key]) * share;
      if (now.round || now.tilt || now.zoom !== 1 || now.move.lengthSq() > 0) {
        side.set(1, 0, 0).applyAxisAngle(up, base.y);
        far.copy(own.at).sub(pivot).multiplyScalar(now.zoom).applyAxisAngle(side, -now.tilt).applyAxisAngle(up, now.round);
        camera.position.copy(pivot).add(now.move).add(far);
        for (const axis of ['x', 'y', 'z'] as const) camera.position[axis] = clamp(camera.position[axis], ...room[axis]);
        keepOut?.(camera.position);
        camera.rotation.set(base.x - now.tilt, base.y + now.round, 0, 'YXZ');
      }
      if (!trip) return;
      trip.t = Math.min(1, trip.t + dt / trip.seconds);
      const s = THREE.MathUtils.smootherstep(trip.t, 0, 1);
      const [a, b] = [trip.from, read()];
      const at = a.at.clone().lerp(b.at, s);
      at.y += trip.high * Math.sin(Math.PI * s);
      if (s < 1) keepOut?.(at);
      write({ at, turn: a.turn.clone().slerp(b.turn, s), scale: THREE.MathUtils.lerp(a.scale, b.scale, s), x: THREE.MathUtils.lerp(a.x, b.x, s), y: THREE.MathUtils.lerp(a.y, b.y, s) });
      if (trip.t === 1) trip = null;
    },
  };
}
export type FreeCamera = ReturnType<typeof createFreeCamera>;
