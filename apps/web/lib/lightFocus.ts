/**
 * What the child looks at or handles on a screen, for each stop and step. No panel may cover it, so the camera zooms out
 * and slides until all of it is in the clear part of the window. World metres.
 */
import { beside, FLAG, PIXI_EYE, ROAD_MIRROR, SCOOTER_MIRROR, SHAFT, type SpotId, WORD } from './lightPlaces';
import type { Vec3 } from './optics/rays';

type Span = readonly [from: number, to: number];
/** The corners of a box beside the child: from left to right, from low to high, from near to far. */
const box = (spot: SpotId, right: Span, up: Span, ahead: Span): Vec3[] => right.flatMap(x => up.flatMap(y => ahead.map(z => beside(spot, [x, y, z]))));
const round = ([x, y, z]: Vec3, r: number): Vec3[] => [[x - r, y, z], [x + r, y, z], [x, y - r, z], [x, y + r, z], [x, y, z - r], [x, y, z + r]];

const LAKE = [...round(FLAG, 0.9), ...round(PIXI_EYE, 0.6), ...round([PIXI_EYE[0] + 0.1, PIXI_EYE[1] + 1.38, PIXI_EYE[2]], 0.85), [0, -0.1, -13.2] as Vec3];
const TABLE_CARD = box('cooker', [-1, -0.52], [0.87, 1.25], [0.2, 0.36]);
const PIXI_OVER = beside('ambulance', [-0.5, 2.05, 2.3]);
const PIXI_BEHIND = beside('cooker', [-0.75, 1.85, 1.9]);

export function focusOf(spot: SpotId, step: string): readonly Vec3[] {
  switch (spot) {
    case 'flower':
      if (step === 'light-flower' || step === '') return [...box('flower', [-1.54, -0.9], [0.5, 1.16], [1.95, 1.95]), ...round(SHAFT, 0.28), ...box('flower', [-0.48, -0.16], [0.82, 1.3], [0.5, 0.5])];
      return [...box('flower', [0.31, 1.05], [0.4, 1.24], [0.95, 1.4]), ...round(SHAFT, 0.26), beside('flower', [-0.42, 1.5, 0.2]), ...box('flower', [-0.95, -0.12], [0.82, 1.47], [0.5, 0.5])];
    case 'mission':
      return [...box('mission', [-1.76, -1.14], [0.8, 1.46], [2.7, 2.7]), ...box('mission', [0.8, 1.2], [0.8, 1.32], [2.4, 2.4]), ...round(SHAFT, 0.28), ...box('mission', [-0.92, -0.01], [0.82, 1.41], [0.5, 0.56])];
    case 'lake':
      return LAKE;
    case 'bend':
      if (step === 'why-wide') return [...round(ROAD_MIRROR, 1.1), ...box('bend', [0.2, 1.54], [1.17, 2.17], [1.2, 1.8])];
      return [...round(ROAD_MIRROR, 1.1), ...box('bend', [-0.42, 0.68], [0.8, 1.38], [0.45, 0.6])];
    case 'word':
      return [...round(WORD, 1.1), [WORD[0], WORD[1] + 1.2, WORD[2]]];
    case 'ambulance':
      // Pixi hovers just over the handlebars.
      if (step === 'why-swapped') return [...box('ambulance', [-0.58, 0.1], [0.97, 1.51], [1.05, 1.05]), ...box('ambulance', [-0.02, 0.44], [1.2, 1.5], [0.61, 0.61]), PIXI_OVER];
      if (step === 'pick-board') return [...box('ambulance', [-0.1, 0.22], [1.12, 1.36], [0.36, 0.36]), ...box('ambulance', [-0.02, 0.44], [1.2, 1.5], [0.61, 0.61]), ...box('ambulance', [-0.57, -0.23], [0.9, 1.4], [0.45, 0.6]), PIXI_OVER];
      return [...round(SCOOTER_MIRROR, 0.26), PIXI_OVER];
    case 'cooker':
      if (step === 'both-sides' || step === '') return [...box('cooker', [-0.16, 0.12], [1.36, 1.64], [-0.32, -0.32]), ...box('cooker', [-0.9, -0.66], [0.9, 1.38], [0.26, 0.26]), ...box('cooker', [-0.05, 0.56], [0.7, 1.45], [0.5, 0.8]), ...round(PIXI_BEHIND, 0.2)];
      return [...box('cooker', [-0.27, 0.72], [0.66, 1.5], [0.4, 0.9]), ...TABLE_CARD, PIXI_BEHIND];
    case 'dewdrop':
      if (step === 'why-flip') return box('dewdrop', [-0.57, 0.57], [1.01, 1.71], [1.05, 1.05]);
      return [...box('dewdrop', [-0.49, 0.08], [1.15, 1.42], [0.45, 0.95]), ...box('dewdrop', [0.13, 0.47], [0.93, 1.32], [0.47, 0.47]), ...box('dewdrop', [0.2, 0.88], [1.28, 1.86], [1.9, 1.9])];
    case 'side':
      return [...box('side', [0.28, 0.4], [0.87, 1.22], [0.47, 0.47]), ...box('side', [-0.7, 0.7], [1.1, 2.1], [2.4, 2.4])];
    case 'rainbow':
      if (step === 'why-colours') return box('rainbow', [-0.76, 0.76], [0.79, 2.01], [1.6, 1.6]);
      if (step === 'mix-colours') return box('rainbow', [-0.21, 0.21], [1, 1.45], [0.62, 0.62]);
      return [...box('rainbow', [0.28, 0.4], [0.87, 1.22], [0.47, 0.47]), ...box('rainbow', [-1.6, 1.6], [0.95, 2.7], [2.4, 2.4])];
    default:
      return [];
  }
}
