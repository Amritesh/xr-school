import * as THREE from 'three';
import { GROUND, SHAFT, SUN, SUNLIGHT, type SpotId } from '../lightPlaces';
import { mirrorBetween, reflect, type Vec3 } from '../optics/rays';
import type { SunShaft } from '../optics/sunShaft';
import type { Pose, Tool } from '../hands/handTools';
import { at, centred, COLOURS, facing, flat, frontOf, handle, inHandFor, loose, middleOf, off, onSheet, paint, UP, type StopTools } from './parts';

export const MIRROR_MIDDLE = new THREE.Vector3(0, 0.2, 0);
const RADIUS = 0.11;
/** Turned this close to right, the mirror eases onto the target, so a shaky hand can still hold it there. */
const EASE_FROM = 6;
export const HIT_WITHIN = 3.5;

/** A mirror with a handle. The light it sends comes from where it really is and which way it really faces. */
export function createHandMirror({ surroundings, hands }: StopTools, home: Pose, target: Vec3, shaft: SunShaft, id = 'hand-mirror', spot: SpotId = 'flower') {
  const object = new THREE.Group();
  object.name = id;
  const head = new THREE.Group();
  head.position.copy(MIRROR_MIDDLE);
  const glow = new THREE.Mesh(new THREE.CircleGeometry(RADIUS * 0.8, 28).translate(0, 0, 0.004), flat(0xfffbea, { transparent: true, opacity: 0.85 }));
  head.add(
    new THREE.Mesh(new THREE.CircleGeometry(RADIUS, 36), new THREE.MeshBasicMaterial({ envMap: surroundings, color: 0xeef4ff })),
    new THREE.Mesh(new THREE.TorusGeometry(RADIUS + 0.006, 0.011, 8, 36), paint(COLOURS.orange)),
    new THREE.Mesh(new THREE.CircleGeometry(RADIUS, 28).rotateY(Math.PI).translate(0, 0, -0.008), paint(COLOURS.orange)), glow,
  );
  object.add(head, handle(MIRROR_MIDDLE.y - RADIUS));
  const goal = at(target);
  const right = (from: THREE.Vector3) => at(mirrorBetween(SUN, goal.clone().sub(from).toArray()));
  const inBeam = (turn = 0): Pose => {
    const place = at(SHAFT);
    return centred(facing(place, right(place).applyAxisAngle(UP, THREE.MathUtils.degToRad(turn))), MIRROR_MIDDLE);
  };
  const tool: Tool = loose({
    id, object, home, middle: MIRROR_MIDDLE, size: 0.13,
    // It is lit by a relaxed hand, but not aimed: the last turn of the wrist is the child's.
    inHand: inHandFor(spot, inBeam().quaternion, 18),
    // With a mouse there is no wrist: the mirror waits in the beam and its light goes where the pointer is.
    drag: ray => {
      const place = onSheet(ray, goal);
      if (!place) return;
      const from = at(SHAFT);
      const { position, quaternion } = centred(facing(from, at(mirrorBetween(SUN, place.sub(from).toArray()))), MIRROR_MIDDLE);
      object.position.copy(position);
      object.quaternion.copy(quaternion);
    },
  });
  return {
    tool, object, inBeam,
    /** The light the mirror takes out of the beam. */
    shade() {
      const from = middleOf(object, MIRROR_MIDDLE);
      if (shaft.off(from) < 0.35) shaft.hold(from, RADIUS * Math.max(0.2, Math.abs(frontOf(object).dot(at(SUN)))), 0x000000);
      else shaft.hold(null);
    },
    /** The light's path now, how far it is from the target in degrees of the mirror's turn, and what to say about it. */
    light() {
      head.quaternion.identity();
      const from = middleOf(object, MIRROR_MIDDLE);
      const front = frontOf(object);
      const [inside, faces] = [shaft.off(from) < 0.2, front.dot(at(SUN)) > 0.06];
      glow.visible = inside && faces;
      if (!inside || !faces) return { lit: false as const, hint: inside ? 'away' : 'outside', wrong: 90 };
      const best = right(from);
      const wrong = THREE.MathUtils.radToDeg(front.angleTo(best));
      const aim = off(goal.clone().sub(from), at(reflect(SUNLIGHT, front.toArray())));
      const normal = front.clone();
      if (wrong < EASE_FROM) {
        normal.lerp(best, THREE.MathUtils.smoothstep(EASE_FROM - wrong, 0, EASE_FROM - HIT_WITHIN)).normalize();
        head.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal.clone().applyQuaternion(object.quaternion.clone().invert()));
      }
      const way = at(reflect(SUNLIGHT, normal.toArray()));
      const hit = wrong <= HIT_WITHIN;
      const drop = way.y < 0 ? (GROUND + 0.02 - from.y) / way.y : Infinity;
      const far = hit ? goal.distanceTo(from) : Math.min(7, drop);
      const end = from.clone().addScaledVector(way, far);
      const hint = hit ? undefined : Math.abs(aim.right) >= Math.abs(aim.up) * 1.2 ? (aim.right < 0 ? 'left' : 'right') : aim.up > 0 ? 'high' : 'low';
      return { lit: true as const, hit, wrong, hint, end, normal, from, onGround: !hit && drop <= 7, path: [from.clone().addScaledVector(at(SUN), 0.85).toArray(), from.toArray(), end.toArray()] as Vec3[] };
    },
    /** One press of a button turns it a little; the first press puts it in the light. */
    nudge(button: string) {
      if (shaft.off(middleOf(object, MIRROR_MIDDLE)) > 0.2) { hands.glide(tool, inBeam(18)); return; }
      const axis = button === 'left' || button === 'right' ? UP : new THREE.Vector3(1, 0, 0).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, -1), goal.clone().sub(at(SHAFT)).setY(0).normalize()));
      const turn = THREE.MathUtils.degToRad(button === 'left' || button === 'up' ? 3 : -3);
      const front = frontOf(object).applyAxisAngle(axis, turn);
      hands.glide(tool, centred(facing(middleOf(object, MIRROR_MIDDLE), front), MIRROR_MIDDLE), 0.12);
    },
    solve() { hands.glide(tool, inBeam()); },
  };
}
export type HandMirror = ReturnType<typeof createHandMirror>;
