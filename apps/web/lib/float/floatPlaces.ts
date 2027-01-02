/**
 * Where everything stands at the village pond. Metres, y up, the pond is towards -z. The same numbers as scripts/blender/build_float_pond.py,
 * where y and z change places, so the picture and the lesson never disagree.
 */
import type { Spot } from '../lightPlaces';
import type { Vec3 } from '../optics/rays';

export const GROUND = 0;
/** Towards the morning sun, high behind the child's left shoulder. */
export const SUN: Vec3 = [-0.55, 0.62, 0.62];
/** The pond's water. */
export const POND = { middle: [0, -11.3] as const, wide: 15.4, deep: 9.3, level: -0.45 } as const;
/** From here on everything is one picture all round, as it is seen from `eye`. */
export const ROUND = { eye: [0, 1.5, -2] as Vec3, radius: 18.6, low: -9, high: 42 } as const;

/** The top of the stone tables. */
export const TABLE = 0.74;
const FILL = 0.44;
/** The glass tank: its middle, its size, its water level and its sand. */
export const TANK = { x: -0.2, z: -1.62, wide: 1.3, deep: 0.56, high: 0.56, surface: TABLE + 0.012 + FILL, floor: TABLE + 0.044, rim: TABLE + 0.56 } as const;
/** The balance stands on a table of its own. */
export const BALANCE = { x: -2.75, z: -1.75, post: 0.74, arm: 0.36, hang: 0.44 } as const;
export const BLOCK = 0.13;
export const LOG = { x: 5, z: -10.4, yaw: 0.2 } as const;

/** Where the things wait, on the table to the right of the tank. */
export const WAITING = {
  melon: [0.74, TABLE + 0.104, -1.74], clay: [0.97, TABLE + 0.054, -1.84], bangle: [0.84, TABLE + 0.006, -1.37], pencil: [1.05, TABLE + 0.0068, -1.32], brick: [1.1, TABLE + 0.038, -1.58],
  key: [0.84, TABLE + 0.007, -1.4],
} as const satisfies Record<string, Vec3>;
/** Where the clay is pressed: right in front of the child. */
export const CLAY_AT: Vec3 = [0.74, TABLE + 0.054, -1.42];

/** One place by the tank serves for looking and for testing, so that a child in a headset stays where they are. */
const BY_TANK: Vec3 = [0.2, GROUND, -0.92];
/** Floor, facing (degrees clockwise from north), and how a flat screen looks: right, up and ahead of the child. */
export const SPOTS = {
  opening: { floor: BY_TANK, facing: 0, screen: { from: [0.35, 1.95, -2.3], to: [0.35, 0.1, 5.1], wide: 49, back: 1 } },
  tank: { floor: BY_TANK, facing: 0, screen: { from: [-0.4, 1.27, -0.84], to: [-0.4, 1.02, 0.7], wide: 34, back: 1.6 } },
  table: { floor: BY_TANK, facing: 0, screen: { from: [0.06, 1.56, -1.0], to: [0.08, 0.98, 0.7], wide: 31, back: 1.8 } },
  pond: { floor: [3.5, GROUND, -2.1], facing: 0, screen: { from: [0.7, 1.15, 3.1], to: [1.5, -0.25, 8.3], wide: 31, back: 1.5 } },
  balance: { floor: [BALANCE.x, GROUND, -0.95], facing: 0, screen: { from: [0.02, 1.5, -1], to: [0.02, 1.2, 0.8], wide: 33, back: 1.8 } },
} as const satisfies Record<string, Spot>;
export type SpotId = keyof typeof SPOTS;

const radians = (degrees: number) => (degrees * Math.PI) / 180;
/** Rotation about y that turns the default view (towards -z) to this spot's view. */
export const spotYaw = ({ facing }: Spot) => -radians(facing);
/** A place by the child: metres to the right, up from the floor, and ahead. */
export function beside(spot: SpotId, [right, up, ahead]: Vec3): Vec3 {
  const { floor, facing } = SPOTS[spot];
  const [s, c] = [Math.sin(radians(facing)), Math.cos(radians(facing))];
  return [floor[0] + right * c + ahead * s, floor[1] + up, floor[2] + right * s - ahead * c];
}
/** Is this place over the water of the tank? */
export const overTank = (x: number, z: number, past = 0.05) => Math.abs(x - TANK.x) < TANK.wide / 2 + past && Math.abs(z - TANK.z) < TANK.deep / 2 + past;
