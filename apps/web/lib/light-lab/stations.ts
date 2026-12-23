import type { Vec3 } from '../optics/bench';

/** The benches, as placed by scripts/blender/build_light_lab.py and export_light_room.py: middle of the floor under each, and which way it is turned. */
export const BENCHES = {
  1: { floor: [-2.7, 0, 0.35], turn: 1.0780 }, 2: { floor: [2.7, 0, 0.35], turn: -1.0780 }, 3: { floor: [-4.6, 0, 2.8], turn: 1.7849 },
  4: { floor: [4.5, 0, 2.6], turn: -1.7467 }, 5: { floor: [0, 0, -1.45], turn: 0 }, 6: { floor: [-1, 0, 4], turn: Math.PI },
} as const satisfies Record<number, { floor: Vec3; turn: number }>;
export type BenchId = keyof typeof BENCHES;

export const EYE_HEIGHT = 1.5;
/** How far in front of the bench's middle the child stands. */
export const STAND_BACK = 0.9;
/** Top of the dark mat on every bench. */
export const DESK = 0.926;
/** Light runs this far above the mat, through the middle of the torch and every hole. */
export const BEAM = 0.16;

/** From a bench's own metres (right, up, towards the child) to the room. */
export function inRoom(bench: BenchId, [x, y, z]: Vec3): Vec3 {
  const { floor, turn } = BENCHES[bench];
  return [floor[0] + x * Math.cos(turn) + z * Math.sin(turn), floor[1] + y, floor[2] - x * Math.sin(turn) + z * Math.cos(turn)];
}
/** Where the child's feet are at a bench. */
export const standAt = (bench: BenchId): Vec3 => inRoom(bench, [0, 0, STAND_BACK]);

/**
 * How an experiment is laid across its bench. Its own metres are: along the light, up from the mat, and across the light
 * towards the child. Light runs away from the child at a slant, so the child sees the faces it lands on.
 */
export interface Layout { readonly at: readonly [number, number]; /** Degrees the light is turned away from the child. */ readonly slant: number }
export const LAYOUTS = {
  plain: { at: [0, 0], slant: 0 },
  travel: { at: [0, 0], slant: 22 },
  sheets: { at: [0, 0.02], slant: 60 },
  shadow: { at: [0.02, -0.02], slant: 24 },
  pinhole: { at: [0.1, -0.03], slant: 28 },
  upright: { at: [0, 0.04], slant: 0 },
  colours: { at: [-0.02, -0.04], slant: 26 },
  eye: { at: [0.16, -0.12], slant: 32 },
} as const satisfies Record<string, Layout>;
export type LayoutId = keyof typeof LAYOUTS;

/** From an experiment's own metres to its bench's. */
export function onBench(layout: LayoutId, [x, y, z]: Vec3): Vec3 {
  const { at, slant } = LAYOUTS[layout];
  const [c, s] = [Math.cos((slant * Math.PI) / 180), Math.sin((slant * Math.PI) / 180)];
  return [at[0] + x * c + z * s, DESK + y, at[1] - x * s + z * c];
}
