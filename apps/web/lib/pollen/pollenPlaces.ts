/**
 * Where everything stands in the kitchen garden. Metres, y up, north is -z. The places of plants and animals come from
 * gardenAnchors.json, which scripts/blender/export_pollination_kit.py writes together with the model.
 */
import anchors from './gardenAnchors.json';
import type { Spot } from '../lightPlaces';
import type { Vec3 } from '../optics/rays';

export const GROUND = 0;
export const PLACES = anchors.places as unknown as Readonly<Record<keyof typeof anchors.places, Vec3>>;
export const TUBE = anchors.tube as unknown as readonly Vec3[];
export const VISITORS = anchors.visitors as unknown as Readonly<Record<keyof typeof anchors.visitors, { at: Vec3; turn: readonly [number, number, number, number]; size: number }>>;
/** Towards the morning sun, low behind the child's left shoulder. */
export const SUN: Vec3 = [-0.603, 0.544, 0.583];

const [BIG, TABLE] = [PLACES.big, PLACES.table];
/** Floor, facing (degrees clockwise from north), and how a flat screen looks: right, up and ahead of the child. */
export const SPOTS = {
  opening: { floor: [0.1, GROUND, 1.4], facing: 0, screen: { from: [0, 2.35, -2.2], to: [0.05, 0.95, 7.9], wide: 47 } },
  vine: { floor: [0, GROUND, 0.1], facing: 0, screen: { from: [-0.1, 1.65, -0.65], to: [-0.1, 0.62, 3.5], wide: 49, back: 4.2 } },
  flower: { floor: [BIG[0], GROUND, BIG[2] + 0.62], facing: 0, screen: { from: [0.14, 1.52, -1], to: [0.06, 1.36, 0.62], wide: 32, back: 0.8 } },
  others: { floor: [-3.65, GROUND, -6.56], facing: 0, screen: { from: [0.1, 1.62, -1.35], to: [0.02, 1.1, 0.6], wide: 40, back: 1.1 } },
  pair: { floor: [1.14, GROUND, -1.86], facing: 0, screen: { from: [0, 1.15, -0.35], to: [0, 0.5, 0.82], wide: 34, back: 0.8 } },
  table: { floor: [TABLE[0] + 0.07, GROUND, TABLE[2] + 0.58], facing: 0, screen: { from: [0.05, 1.52, -1.2], to: [0.06, 1.17, 0.58], wide: 36, back: 1 } },
  /** A wooden box of soil on the path, where a seed is grown. */
  grow: { floor: [0.1, GROUND, 0.75], facing: 0, screen: { from: [0.05, 1.5, -1.05], to: [0.02, 0.86, 0.62], wide: 38, back: 1 } },
  /** The same path: two plants in pots, to see where pollen can go. */
  kinds: { floor: [0.1, GROUND, 0.75], facing: 0, screen: { from: [0.02, 1.45, -0.95], to: [0.02, 1.0, 0.62], wide: 38, back: 1 } },
  activity: { floor: [-1.85, GROUND, -2.2], facing: 0, screen: { from: [0.1, 1.35, -0.65], to: [0.1, 0.84, 0.55], wide: 36, back: 1 } },
  /** A board with four pictures, on the same path. */
  notes: { floor: [0.1, GROUND, 0.75], facing: 0, screen: { from: [0, 1.4, -0.9], to: [0, 1.3, 1.45], wide: 38, back: 1 } },
} as const satisfies Record<string, Spot>;
export type SpotId = keyof typeof SPOTS;
/** Where the work is high up: how high a child's eyes must be to look down on it. Smaller children stand on a wooden step. */
export const EYES: Partial<Record<SpotId, number>> = { flower: 1.52 };

const radians = (degrees: number) => (degrees * Math.PI) / 180;
/** Rotation about y that turns the default view (towards -z) to this spot's view. */
export const spotYaw = ({ facing }: Spot) => -radians(facing);
/** A place by the child: metres to the right, up from the floor, and ahead. */
export function beside(spot: SpotId, [right, up, ahead]: Vec3): Vec3 {
  const { floor, facing } = SPOTS[spot];
  const [s, c] = [Math.sin(radians(facing)), Math.cos(radians(facing))];
  return [floor[0] + right * c + ahead * s, floor[1] + up, floor[2] + right * s - ahead * c];
}

/** Leaves that lift: where the stalk comes out of the soil, and how big the leaf is. */
export interface LeafPlace { readonly foot: Vec3; readonly size: number }
const over = (at: Vec3, size: number): LeafPlace => ({ foot: [at[0], 0.1, at[2] + 0.25 * (size / 1.7)], size });
/** Over the two pumpkins of the open plant. */
export const LEAVES: readonly LeafPlace[] = [over(PLACES.pumpkin1, 1.75), over(PLACES.pumpkin2, 1.65)];

// ---- Be the bee, at the plant under the net
/** The flower that gives pollen, and the stigma of the one next to it. */
export const ANTHER: Vec3 = [-1.6, 0.87, -2.68];
export const STIGMA: Vec3 = PLACES.dab2;
/** The middle of the ovary, when that flower is shown big and cut in half. */
export const CUT_AT: Vec3 = [-1.85, 1.13, -2.72];
/** Some weeks later: the pumpkin of that flower, and the leaf over it. */
export const GROWN: Vec3 = [PLACES.dab2[0], 0.1, -2.8];
export const GROWN_LEAF: LeafPlace = over(GROWN, 1.35);
/** The stem of grass that gives its pollen to the wind: its top. */
export const GRASS: Vec3 = [-3.22, 1.22, -6.95];
/** The middle of the board with the notes: right, up and ahead of the child. */
export const NOTE_CARDS: Vec3 = [0, 1.3, 1.45];
