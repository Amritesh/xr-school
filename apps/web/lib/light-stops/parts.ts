import * as THREE from 'three';
import type { Hands, Pose, Tool } from '../hands/handTools';
import { beside, GROUND, SPOTS, spotYaw, type SpotId } from '../lightPlaces';
import type { Vec3 } from '../optics/rays';
import { createWorldTag, type WorldTag } from '../optics/worldTag';

export const at = (v: Vec3) => new THREE.Vector3(...v);
export const UP = new THREE.Vector3(0, 1, 0);

/** What a stop is told each frame. */
export interface View {
  /** The step in hand, or '' when the stop is finished. */
  readonly step: string;
  readonly reached: readonly string[];
  readonly beat: number;
  /** The step in hand is done, and is only being looked at. */
  readonly settled: boolean;
  readonly answers: Readonly<Record<string, string>>;
  readonly done: (id: string) => boolean;
  readonly eye: THREE.Vector3;
  /** Level direction the child looks in, in degrees clockwise from north. */
  readonly heading: number;
  readonly screen: boolean;
  /** Is this place in the picture of a screen now? */
  readonly inView?: (place: THREE.Vector3) => boolean;
  readonly dt: number;
  readonly time: number;
}
/** What to do this moment. The scene turns it into the arrow and the rings, and the page into its short pop-up. */
export interface Guide {
  /** Which thing the words are about. */
  readonly id: string;
  /** What is in the hand has been tried, so another thing is to be taken. */
  readonly swap?: boolean;
  /** What to take, or to look for, while the hands are empty. */
  readonly thing: THREE.Object3D | null;
  /** Where to find what to take, when the choice of thing is the child's. */
  readonly from?: THREE.Vector3;
  /** What the words "look to your left" are about, when the arrow goes from thing to thing. */
  readonly look?: THREE.Vector3;
  /** The middle of the thing now, and the place to bring it to. */
  readonly at?: THREE.Vector3;
  readonly to?: THREE.Vector3;
  /** How big the ring at that place is, and how near counts as there. */
  readonly size?: number;
  readonly near?: number;
  /** What to aim at, once the thing is in place. */
  readonly aim?: THREE.Vector3;
}
/** `take` it, `bring` it to its place, then `aim` or watch. */
export type Act = 'take' | 'bring' | 'aim';
/** A hand trembles, so leaving the place takes a little more than coming to it. With a mouse, a thing left in its place stays at work; in a headset it hangs there until it is taken again. */
export function actOf({ at, to, near = 0.12, swap }: Guide, inHand: boolean, screen: boolean, was?: Act): Act {
  if (swap) return 'take';
  if (at && to && at.distanceTo(to) < near * (was === 'aim' ? 1.25 : 1)) return inHand || screen ? 'aim' : 'take';
  return !inHand ? 'take' : to ? 'bring' : 'aim';
}

/** What light is doing now. A goal counts once it has stayed true for a moment. */
export interface Live { readonly goal?: string; readonly hold?: number; readonly reading?: number; readonly hint?: string }

export interface LightStop {
  readonly group: THREE.Group;
  /** The things that can be held now. */
  tools(view: View): readonly Tool[];
  /** Always there for a step done by hand, from its first moment. */
  guide(view: View): Guide | null;
  /** Sets things out for a new step. `arrived` is true when the child has just come here. */
  enter(view: View, arrived: boolean): void;
  /** Every frame while the child is here. */
  frame(view: View): Live;
  /** A button or arrow key. */
  press(button: string, view: View): void;
  /** Pixi does the step in hand. */
  solve(view: View): void;
  dispose?(): void;
}

export interface StopTools {
  /** The shared all-round picture for shiny things. */
  readonly surroundings: THREE.CubeTexture;
  readonly reducedMotion: boolean;
  readonly hands: Hands;
  /** A named piece of the exported world, or undefined if it did not load. */
  part(name: string): THREE.Object3D | undefined;
  readonly pixi: THREE.Object3D;
  /** Turns the child's view by some degrees, for buttons. */
  turn(degrees: number): void;
}

export const paint = (color: number, extra: THREE.MeshLambertMaterialParameters = {}) => new THREE.MeshLambertMaterial({ color, ...extra });
export const flat = (color: number, extra: THREE.MeshBasicMaterialParameters = {}) => new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, ...extra });
export const COLOURS = { orange: 0xf07a1c, ink: 0x22357a, white: 0xf6f1e6, wood: 0xa8703a, red: 0xe0262f, green: 0x3e9a3a } as const;

/** A pose beside the child. Angles in degrees; with none, the thing's front (+z) faces the child. */
export function poseAt(spot: SpotId, place: Vec3, yaw = 0, pitch = 0): Pose {
  return {
    position: at(beside(spot, place)),
    quaternion: new THREE.Quaternion().setFromEuler(new THREE.Euler(THREE.MathUtils.degToRad(pitch), spotYaw(SPOTS[spot]) + THREE.MathUtils.degToRad(yaw), 0, 'YXZ')),
  };
}
/** The pose with the front facing along `normal`, as upright as it can be. */
export function facing(position: THREE.Vector3, normal: THREE.Vector3): Pose {
  const z = normal.clone().normalize();
  const x = new THREE.Vector3().crossVectors(UP, z).normalize();
  return { position, quaternion: new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, new THREE.Vector3().crossVectors(z, x), z)) };
}
/** Moves a pose so that a point of the thing, not its origin, is at the place. */
export const centred = (pose: Pose, middle: THREE.Vector3): Pose => ({
  quaternion: pose.quaternion, position: pose.position.clone().sub(middle.clone().applyQuaternion(pose.quaternion)),
});
export const put = (object: THREE.Object3D, { position, quaternion }: Pose) => { object.position.copy(position); object.quaternion.copy(quaternion); };
export const frontOf = (object: THREE.Object3D) => new THREE.Vector3(0, 0, 1).applyQuaternion(object.quaternion);
export const middleOf = (object: THREE.Object3D, middle: THREE.Vector3) => middle.clone().applyQuaternion(object.quaternion).add(object.position);

/** Where a pointing line meets the upright sheet through a place, square to the line of sight. */
export function onSheet(ray: THREE.Ray, through: THREE.Vector3, normal = new THREE.Vector3(ray.direction.x, 0, ray.direction.z).normalize()): THREE.Vector3 | null {
  return ray.intersectPlane(new THREE.Plane().setFromNormalAndCoplanarPoint(normal, through), new THREE.Vector3());
}

/** A relaxed hand points a controller ahead and this far down, in degrees. */
export const RELAXED = -25;
/** How a thing sits in the hand so that it is upright, turned by `yaw` degrees, when the hand is relaxed. */
export const inRelaxedHand = (yaw = 0): Pose => ({
  position: new THREE.Vector3(0, 0, -0.03),
  quaternion: new THREE.Quaternion().setFromEuler(new THREE.Euler(THREE.MathUtils.degToRad(-RELAXED), 0, 0)).multiply(new THREE.Quaternion().setFromAxisAngle(UP, THREE.MathUtils.degToRad(yaw))),
});
/** How a thing sits in the hand so that a goal is reached with the hand turned only `aside` degrees from relaxed (+ to the left). */
export const inHandFor = (spot: SpotId, goal: THREE.Quaternion, aside: number): Pose => ({
  position: new THREE.Vector3(0, 0, -0.03), quaternion: poseAt(spot, [0, 0, 0], aside, RELAXED).quaternion.invert().multiply(goal),
});
const HELD = inRelaxedHand();
export interface LooseOptions {
  readonly id: string; readonly object: THREE.Object3D; readonly home: Pose;
  /** The part that matters: the glass, the sheet, the kettle's body. */
  readonly middle?: THREE.Vector3;
  readonly grip?: THREE.Vector3; readonly size?: number; readonly inHand?: Pose;
  readonly adjust?: NonNullable<Tool['loose']>['adjust'];
  /** On a screen the thing slides on an upright sheet through this place, with its front turned this way. */
  readonly sheet?: () => Pose;
  readonly drag?: (ray: THREE.Ray) => void;
}
/** A thing with a handle at its origin. */
export function loose({ id, object, home, middle = new THREE.Vector3(), grip = middle.clone().multiplyScalar(0.5), size = 0.14, inHand = HELD, adjust, sheet, drag }: LooseOptions): Tool {
  put(object, home);
  object.traverse(node => { node.raycast = () => undefined; });
  return {
    id, object, grip, size, loose: { inHand, home, adjust },
    drag: drag ?? (sheet && (ray => {
      const { position, quaternion } = sheet();
      const place = onSheet(ray, position);
      if (place) put(object, centred({ position: place, quaternion }, middle));
    })),
  };
}

/** Stretches a rod of height 1 between two places. */
export function between(mesh: THREE.Object3D, from: THREE.Vector3, to: THREE.Vector3) {
  const along = to.clone().sub(from);
  mesh.position.copy(from).addScaledVector(along, 0.5);
  mesh.scale.y = along.length();
  mesh.quaternion.setFromUnitVectors(UP, along.normalize());
}
export function rod(from: THREE.Vector3, to: THREE.Vector3, radius: number, material: THREE.Material): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, 1, 10), material);
  between(mesh, from, to);
  return mesh;
}
/** A handle to hold, from just below the thing down past the hand. */
export const handle = (top: number, colour: number = COLOURS.orange) =>
  new THREE.Mesh(new THREE.CapsuleGeometry(0.016, top + 0.07, 4, 10).translate(0, (top - 0.07) / 2, 0), paint(colour));

/** A small wooden table by the child. */
export function table(spot: SpotId, [right, up, ahead]: Vec3, width: number, deep = 0.26): THREE.Group {
  const group = new THREE.Group();
  put(group, poseAt(spot, [right, 0, ahead]));
  const wood = paint(COLOURS.wood);
  group.add(new THREE.Mesh(new THREE.BoxGeometry(width, 0.035, deep).translate(0, up - 0.018, 0), wood));
  for (const side of [-1, 1]) group.add(new THREE.Mesh(new THREE.BoxGeometry(0.04, up, deep * 0.8).translate(side * (width / 2 - 0.06), up / 2 - 0.02, 0), paint(COLOURS.ink)));
  group.userData.top = up;
  return group;
}

/**
 * A table and the things waiting on it. A screen shows them from a step back, so there they are spread out; in a headset
 * they stand closer, within an arm's reach, and at a height that suits the child.
 */
export function reachable(spot: SpotId, bench: THREE.Object3D, tools: readonly Tool[], closer: Vec3) {
  const shift = at(beside(spot, closer)).sub(at(beside(spot, [0, 0, 0])));
  const from = bench.position.clone();
  const homes = tools.map(({ loose: held }) => held!.home);
  return (screen: boolean, eye: THREE.Vector3) => {
    const top = bench.userData.top as number;
    const move = screen ? new THREE.Vector3() : shift.clone().setY(shift.y + THREE.MathUtils.clamp((eye.y - GROUND - 1.5) * 0.6, -0.3, 0.2));
    bench.position.copy(from).add(move).setY(from.y);
    bench.scale.y = (top + move.y) / top;
    tools.forEach((tool, i) => { tool.loose!.home = { quaternion: homes[i]!.quaternion, position: homes[i]!.position.clone().add(move) }; });
  };
}

/** Stands a drawing card at a comfortable height for this child. */
export function cardAt(card: THREE.Object3D, spot: SpotId, [right, up, ahead]: Vec3, eye: THREE.Vector3, screen: boolean, yaw = 0) {
  put(card, poseAt(spot, [right, screen ? up : eye.y - GROUND - 0.06, ahead], yaw));
}

/** Small names over things to choose from, which a page button would name on a screen. */
export function nameTags<Id extends string>(names: Readonly<Record<Id, string>>) {
  const object = new THREE.Group();
  const tags = Object.fromEntries(Object.entries<string>(names).map(([id, name]) => {
    const tag = createWorldTag('#FFFFFF');
    tag.setText(name);
    object.add(tag.object);
    return [id, tag];
  })) as Record<Id, WorldTag>;
  return {
    object,
    show(id: Id, place: THREE.Vector3 | null, eye: THREE.Vector3) {
      const tag = tags[id];
      tag.object.visible = place !== null;
      if (place) { tag.object.position.copy(place); tag.face(eye, 0.05); }
    },
    dispose() { for (const tag of Object.values<WorldTag>(tags)) tag.dispose(); },
  };
}

/** Moves a number towards its goal at an even pace. */
export const approach = (now: number, goal: number, step: number) => (Math.abs(goal - now) <= step ? goal : now + Math.sign(goal - now) * step);
export const degrees = (radians: number) => THREE.MathUtils.radToDeg(radians);
/** Degrees from one direction to another, seen from above (+ is clockwise, to the right) and up. */
export function off(from: THREE.Vector3, to: THREE.Vector3) {
  const round = (v: THREE.Vector3) => Math.atan2(v.x, -v.z);
  const right = degrees(round(to) - round(from));
  return { right: ((right + 540) % 360) - 180, up: degrees(Math.asin(to.y / to.length()) - Math.asin(from.y / from.length())) };
}
/** Nothing in the group can be hit by a pointer; hands find tools by their place. */
export const quiet = (group: THREE.Object3D) => group.traverse(node => { node.raycast = () => undefined; });
