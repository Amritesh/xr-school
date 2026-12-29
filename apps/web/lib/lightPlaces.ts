/**
 * Where everything stands at the hill lake, and what light does there. Pure numbers and rules, so the picture and the
 * lesson can never disagree. Metres, y up, still water at y = 0. Values match scripts/blender/build_light_world.py.
 */
import { angleBetween, bounce, type Vec3 } from './optics/rays';

export const radians = (degrees: number) => (degrees * Math.PI) / 180;
export const move = (a: Vec3, b: Vec3, k = 1): Vec3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];

/** Height of the ground at every stop above the water. */
export const GROUND = 1.2;
const [HEIGHT, ROUND] = [radians(26), radians(10)];
/** Towards the one sun: 26 degrees up, behind the opening view. */
export const SUN: Vec3 = [-Math.sin(ROUND) * Math.cos(HEIGHT), Math.sin(HEIGHT), Math.cos(ROUND) * Math.cos(HEIGHT)];
/** The way sunlight travels. */
export const SUNLIGHT: Vec3 = [-SUN[0], -SUN[1], -SUN[2]];

// ---------------------------------------------------------------------------------------------- where the child stands
export interface Spot {
  readonly floor: Vec3;
  /** Degrees clockwise from north (-z). */
  readonly facing: number;
  /** A flat screen shows less than a headset, so its camera steps back. Metres to the right, up from the floor, and ahead. */
  readonly screen: { readonly from: Vec3; readonly to: Vec3; readonly wide?: number;
    /** How far it may step back again in a narrow window, in metres, where nothing is behind it. */
    readonly back?: number };
}
export const SPOTS = {
  opening: { floor: [0.6, GROUND, 13], facing: 2.1, screen: { from: [0, 3.1, 0], to: [0, 3.8, 43] } },
  /** Sunlight crosses in front of the child here, from the left to the right, so its straight path can be seen. */
  flower: { floor: [-12.97, GROUND, 1.1], facing: -38, screen: { from: [-0.05, 1.62, -0.95], to: [0.08, 1.06, 1.2], back: 0.6 } },
  lake: { floor: [-0.9, GROUND, -8.4], facing: -1.5, screen: { from: [0, 1.6, -2.4], to: [2.3, 0.1, 11.5] } },
  bend: { floor: [11.2, GROUND, 11.2], facing: 7, screen: { from: [0, 1.6, -1.6], to: [0.05, 1.78, 4] } },
  word: { floor: [13.1, GROUND, 20.12], facing: 171, screen: { from: [0, 1.5, 0], to: [0, 1.1, 3.9] } },
  ambulance: { floor: [13.1, GROUND, 20.12], facing: 8, screen: { from: [0, 1.5, -0.12], to: [0.08, 1.33, 1], back: 0.4 } },
  cooker: { floor: [-2.9, GROUND, 3.4], facing: 290, screen: { from: [0.1, 1.72, -0.9], to: [0.12, 1.12, 0.7], back: 0.5 } },
  dewdrop: { floor: [-2.5, GROUND, -2.68], facing: -10, screen: { from: [0, 1.55, -0.45], to: [0.05, 1.42, 0.8], back: 0.5 } },
  /** The sun is at the child's side here; the same place, turned, has the sun behind. */
  side: { floor: [2, GROUND, -3], facing: 100, screen: { from: [0, 1.6, -0.55], to: [0, 1.5, 3], wide: 68 } },
  rainbow: { floor: [2, GROUND, -3], facing: 10, screen: { from: [0, 1.6, -0.55], to: [0, 1.74, 3], wide: 68, back: 0.5 } },
  mission: { floor: [-12.97, GROUND, 1.1], facing: -38, screen: { from: [-0.05, 1.62, -0.95], to: [0.0, 1.14, 1.2], back: 0.6 } },
} as const satisfies Record<string, Spot>;
export type SpotId = keyof typeof SPOTS;
/** Rotation about y that turns the default view (towards -z) to this spot's view. */
export const spotYaw = ({ facing }: Spot) => -radians(facing);
/** A place by the child: metres to the right, up from the floor, and ahead. */
export function beside(spot: SpotId, [right, up, ahead]: Vec3): Vec3 {
  const { floor, facing } = SPOTS[spot];
  const [s, c] = [Math.sin(radians(facing)), Math.cos(radians(facing))];
  return [floor[0] + right * c + ahead * s, floor[1] + up, floor[2] + right * s - ahead * c];
}

// ---------------------------------------------------------------------------------------------- 1 flower, and the last mission
/** A gap in the leaves lets one shaft of sunlight through, within easy reach of the right hand. */
export const SHAFT: Vec3 = beside('flower', [0.02, 1.22, 0.6]);
/** The board that catches the light and the shadow, and the way it faces. */
export const BOARD: Vec3 = beside('flower', [0.68, 0.8, 1.19]);
export const BOARD_SIZE = 0.8;
export const SHAFT_RADIUS = 0.24;
export const FLOWER: Vec3 = beside('flower', [-1.22, 0.95, 1.95]);

// ---------------------------------------------------------------------------------------------- 2 lake
export const FLAG: Vec3 = [-4.3, 3, -16.6];
export const PIXI_EYE: Vec3 = [2.9, 1.7, -13.6];
export const PIXI_LOW: Vec3 = [2.9, 0.62, -13.6];
/** How far above or below Pixi the light passes, in metres. */
export const lakeMiss = (share: number, eye: Vec3 = PIXI_EYE) => bounce(FLAG, eye, share).miss;

// ---------------------------------------------------------------------------------------------- 3 bend
export const ROAD_MIRROR: Vec3 = [12, 3.55, 4.8];
/** `curvature` is the radius of the ball the bulging mirror is cut from. */
export const ROAD_CAP = { curvature: 4.2, radius: 1.0, tilt: 0.1 } as const;
/** Middle of the bus's front, round the corner. */
export const BUS_FRONT: Vec3 = [24.9, 2.7, 3.1];

// ---------------------------------------------------------------------------------------------- 4 ambulance
export const SCOOTER_MIRROR: Vec3 = [13.38, 2.55, 19.56];
/**
 * Where a school board is held, beside the child: how high above the floor the middle of a school board is held for an eye this high: just under the line from the eye
 * to the mirror, or left of it for a small child, so neither the board nor its stick covers the glass.
 */
export function boardPlace(eyeHeight: number): Vec3 {
  const line = eyeHeight + (SCOOTER_MIRROR[1] - GROUND - eyeHeight) * 0.44;
  return eyeHeight >= 1.3 ? [0.06, line - 0.17, 0.26] : [-0.14, Math.max(eyeHeight + 0.04, 1.1), 0.28];
}
/** Which way its painted side is turned, in degrees: from the left it turns a little towards the mirror. */
export const boardTurn = (eyeHeight: number) => (eyeHeight >= 1.3 ? 180 : 160);
/** Middle of the word on the ambulance behind the child. */
export const WORD: Vec3 = [13.7, 2.41, 24.08];

// ---------------------------------------------------------------------------------------------- 5 cooker
export const DISH_CENTRE: Vec3 = beside('cooker', [0.28, 1.0, 0.64]);
export const DISH_FOCAL = 0.36;
export const DISH_RADIUS = 0.44;
/** Where sunlight meets when the dish faces the sun: the focus. */
export const FOCUS: Vec3 = move(DISH_CENTRE, SUN, DISH_FOCAL);

// ---------------------------------------------------------------------------------------------- 6 dewdrop
/** The leaf's tip, where the ant walks. The leaf runs up and away from the child. */
export const LEAF_TIP: Vec3 = [-2.6, GROUND + 1.25, -3.2];

// ---------------------------------------------------------------------------------------------- 7 rainbow
export const BOW_INSIDE = 40.6;
export const BOW_OUTSIDE = 42.4;
/** Violet bends most and red least. */
export const SPECTRUM = ['#8B3DFF', '#3D3DFF', '#1F8BFF', '#2FD15B', '#FFE11F', '#FF8A1F', '#FF2A2A'] as const;
export const dropIndex = (colour: number) => 1.331 + (0.039 * (6 - colour)) / 6;
/** Does spray in this direction from the eye send any rainbow colour back? */
export function sprayShowsColour(direction: Vec3): boolean {
  const angle = angleBetween(direction, SUNLIGHT) * (180 / Math.PI);
  return angle >= BOW_INSIDE && angle <= BOW_OUTSIDE;
}
