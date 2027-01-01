/** Where a flat screen's camera goes for each activity. A step without a line here keeps the usual view of its place. */
import type { Vec3 } from '../optics/rays';
import { beside, CUT_AT, GRASS, GROWN, PLACES, type SpotId } from './pollenPlaces';

export interface Angle {
  readonly id: string;
  readonly from: Vec3;
  readonly to: Vec3;
  readonly wide: number;
  readonly back: number;
  /** What must stay clear of the cards. */
  readonly work: readonly Vec3[];
  /** The whole of what stands there, where that is more than `work`: Pixi keeps clear of it too. */
  readonly whole?: readonly Vec3[];
  /** Pixi, as the camera sees it: metres to the right, up and ahead. */
  readonly pixi: Vec3;
}
const radians = (degrees: number) => (degrees * Math.PI) / 180;
const ring = ([x, y, z]: Vec3, r: number): Vec3[] => [[x - r, y, z], [x + r, y, z], [x, y - r, z], [x, y + r, z]];
/** Looks at `to` from `far` metres away: `round` degrees to the right of straight on, and `high` degrees up. */
const angle = (id: string, to: Vec3, [round, high, far]: Vec3, wide: number, work: readonly Vec3[], pixi: Vec3, back = 1): Angle => {
  const [r, h] = [radians(round), radians(high)];
  return { id, to, wide, back, work, pixi, from: [to[0] + far * Math.sin(r) * Math.cos(h), to[1] + far * Math.sin(h), to[2] + far * Math.cos(r) * Math.cos(h)] };
};
/** Room for a name tag that stands beside something: `x` and `y` metres from it. */
const tag = ([px, py, pz]: Vec3, x: number, y: number, half = 0.07): Vec3[] => [[px + x - half, py + y, pz], [px + x + half, py + y, pz]];
const inside = (id: string, far: number, round: number, more: readonly Vec3[] = []) => angle(id, [5.88, 1.27, -3.28], [round, 6, far], 36, [...ring([PLACES.cut_ovary[0], 1.27, PLACES.cut_ovary[2]], 0.24), ...tag([PLACES.cut_ovary[0], 1.27, PLACES.cut_ovary[2]], 0.18, -0.12, 0.13), ...more], [-0.45, 0.24, 1.4]);
const net = angle('see-net', [-1.9, 0.55, -3.0], [-18, 20, 3.1], 44, ring([-1.9, 0.6, -2.9], 0.75), [1.1, 0.8, 3.4], 2.5);
const open = angle('see-open', [2.1, 0.45, -2.9], [18, 24, 2.7], 42, [PLACES.pumpkin1, PLACES.pumpkin2].flatMap(at => ring(at, 0.32)), [-0.95, 0.75, 3.0], 2.5);
const TANK = beside('grow', [0, 0.84, 0.6]);
const sprout = angle('sprout', TANK, [0, 10, 1.15], 38, [[TANK[0] - 0.44, 0.64, TANK[2]], [TANK[0] + 0.44, 0.64, TANK[2]], [TANK[0] - 0.44, 1.2, TANK[2]], [TANK[0] + 0.44, 1.2, TANK[2]]], [0.62, 0.3, 1.6]);
/** For a step, and for a part of it: what is to be done now, or which part of what Pixi explains. */
const ANGLES: Readonly<Record<string, Angle>> = {
  'plants 0': open,
  'plants 1': net,
  'plants 2': angle('see-bee', [-0.75, 0.9, -2.4], [24, 14, 2.0], 44, ring([-0.6, 0.95, -2.25], 0.35), [0.8, 0.35, 2.4]),
  'today 0': angle('a-flower', PLACES.male, [-28, 34, 0.95], 40, ring(PLACES.male, 0.24), [0.42, 0.36, 1.7]),
  'parts 1': angle('petals', [-3.98, 1.34, -6.5], [18, 30, 1.25], 38, [...ring(PLACES.big_petal, 0.14), ...tag(PLACES.big_petal, 0, -0.13), ...ring([PLACES.big_stigma[0], PLACES.big_petal[1], PLACES.big_stigma[2]], 0.2)], [0.5, 0.4, 1.7]),
  'parts 2': angle('anthers', [-3.98, 1.42, -6.5], [30, 14, 1.0], 38, [...ring(PLACES.big_anther, 0.16), ...tag(PLACES.big_anther, -0.18, 0)], [0.5, 0.36, 1.5]),
  'parts 3': angle('stigma', [-3.98, 1.48, -6.5], [-22, 18, 0.95], 38, [...ring(PLACES.big_stigma, 0.14), ...tag(PLACES.big_stigma, -0.17, 0.05)], [0.5, 0.36, 1.5]),
  'parts 4': angle('ovary', [-4.0, 1.2, -6.48], [-16, 2, 1.05], 38, [...ring(PLACES.big_ovary, 0.15), ...tag(PLACES.big_ovary, -0.2, -0.03)], [0.5, 0.36, 1.5]),
  pollination: angle('ride', [-4.02, 1.45, -6.5], [-30, 12, 0.9], 38, [...ring(PLACES.big_stigma, 0.1), ...ring(PLACES.big_anther, 0.12), ...tag(PLACES.big_stigma, -0.17, 0.05, 0.09)], [0.7, 0.75, 2.6]),
  'bee 0': angle('bee-comes', PLACES.male, [24, 28, 0.95], 38, ring(PLACES.male, 0.2), [0.3, 0.32, 1.5]),
  'bee 1': angle('visit', [1.14, 0.52, -2.68], [-32, 34, 1.25], 38, [PLACES.male, PLACES.female].flatMap(at => ring(at, 0.23)), [0.0, 0.42, 1.6]),
  others: angle('others', [-3.56, 1.16, -7.1], [2, 12, 1.5], 40, [PLACES.redB, PLACES.potMarigold, GRASS].flatMap(at => ring(at, 0.14)).concat(tag(GRASS, 0.08, 0.1, 0.1)), [0.55, 0.5, 2.0]),
  'inside 0': inside('lands', 1.0, 14), 'inside 1': inside('tube', 0.85, 8), 'inside 2': inside('joins', 0.8, 14), 'inside 3': inside('ripens', 1.1, -10, [...tag(PLACES.cut_ovary, 0.33, 0.18, 0.18), ...tag(PLACES.cut_ovary, -0.21, 0.02, 0.09)]),
  'cycle 0': sprout, 'cycle 1': sprout,
  tube: angle('pull', [CUT_AT[0], CUT_AT[1] + 0.13, CUT_AT[2]], [8, 6, 0.95], 36, [...ring([CUT_AT[0], CUT_AT[1] + 0.13, CUT_AT[2]], 0.24), ...tag(CUT_AT, 0.18, 0, 0.13)], [-0.45, 0.24, 1.4]),
};
/** Once the pumpkin has grown it stays in view, also for the questions. */
const GROWN_VIEW = angle('grown', [GROWN[0], 0.42, GROWN[2]], [-18, 26, 2.0], 40, ring([GROWN[0], 0.38, GROWN[2]], 0.32), [0.75, 0.55, 2.5], 2);
const FLOWER = ring([PLACES.big[0], PLACES.big[1] + 0.2, PLACES.big[2]], 0.38);
/** The camera's place for a step, and for the part of it in hand; null for the usual view. */
export const angleOf = (spot: SpotId, step: string, doing: string): Angle | null => (spot === 'opening' ? null : whole(ANGLES[`${step} ${doing}`] ?? ANGLES[step] ?? (step === 'grown' || step.startsWith('quiz') ? GROWN_VIEW : null)));
function whole(one: Angle | null): Angle | null { return one && CLOSE_UP.has(one.id) ? { ...one, whole: FLOWER } : one; }
/** So near the flower that Pixi has no room beside it on a narrow window. */
export const CLOSE_UP: ReadonlySet<string> = new Set(['petals', 'anthers', 'stigma', 'ovary', 'ride']);
