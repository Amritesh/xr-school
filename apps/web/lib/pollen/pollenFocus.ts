/** What the child looks at or handles on a screen, for each place and step. No panel may cover it. World metres. */
import type { Vec3 } from '../optics/rays';
import { ANTHER, beside, CUT_AT, GRASS, GROWN, NOTE_CARDS, PLACES, STIGMA, type SpotId } from './pollenPlaces';

type Span = readonly [from: number, to: number];
const box = (spot: SpotId, right: Span, up: Span, ahead: Span): Vec3[] => right.flatMap(x => up.flatMap(y => ahead.map(z => beside(spot, [x, y, z]))));
const round = ([x, y, z]: Vec3, r: number): Vec3[] => [[x - r, y, z], [x + r, y, z], [x, y - r, z], [x, y + r, z]];
const all = (places: readonly Vec3[], r: number) => places.flatMap(place => round(place, r));
const up = ([x, y, z]: Vec3, by: number): Vec3 => [x, y + by, z];

export function focusOf(spot: SpotId, step: string): readonly Vec3[] {
  switch (spot) {
    case 'vine':
      return all([[-1.9, 0.6, -2.9], [2.1, 0.45, -2.9]], 0.6);
    case 'flower':
      return round(up(PLACES.big, 0.2), 0.32);
    case 'pair':
      return all([PLACES.male, PLACES.female], 0.16);
    case 'others':
      return all([PLACES.redB, PLACES.potMarigold, GRASS], 0.16);
    case 'table':
      return round([PLACES.cut_ovary[0], 1.27, PLACES.cut_ovary[2]], 0.24);
    case 'grow':
      return box('grow', [-0.52, 0.56], [0.62, 1.2], [0.62, 0.62]);
    case 'kinds':
      return box('kinds', [-0.5, 0.5], [0.66, 1.32], [0.62, 0.62]);
    case 'activity':
      if (step === 'tube') return round(up(CUT_AT, 0.13), 0.24);
      if (step === 'plan' || step === 'carry') return [...all([ANTHER, STIGMA], 0.12), ...box('activity', [0.32, 0.42], [0.9, 1.2], [0.3, 0.3])];
      return round(up(GROWN, 0.28), 0.32);
    case 'notes':
      return box('notes', [-0.62, 0.62], [NOTE_CARDS[1] - 0.48, NOTE_CARDS[1] + 0.48], [NOTE_CARDS[2], NOTE_CARDS[2]]);
    default:
      return [];
  }
}
