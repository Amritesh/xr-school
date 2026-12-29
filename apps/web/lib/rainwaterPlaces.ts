import type { BoardPlace } from './vr/lessonBoards';
import type { RainwaterStageId } from './rainwaterLesson';

/** Where the work of each step is, so the camera and the headset boards can keep it clear. */
export type Place = readonly [x: number, y: number, z: number];
type Box = readonly [from: Place, to: Place];

/** The yellow arrow stands this far above what it points at. */
const ARROW = 0.85;
const over = ([from, to]: Box): Box => [from, [to[0], to[1] + ARROW, to[2]]];

const WORK: Record<RainwaterStageId, readonly Box[]> = {
  'rainy-day': [over([[-1.8, 2.3, 2.4], [-1.1, 2.9, 2.8]]), [[-1.6, 0, 4.8], [1.8, 0.4, 5.5]]],
  drought: [over([[4.2, 0, -0.2], [6.6, 0.8, 2.6]]), [[-0.6, 0, 2.6], [0.6, 1.8, 2.6]]],
  rooftop: [over([[-2.2, 2.45, 2.35], [2.2, 2.75, 2.6]]), over([[-0.95, 0.7, 3.2], [0.35, 0.95, 4.6]]), [[2.5, 0.4, 1.95], [3.6, 1.9, 3.0]]],
  filter: [over([[2.2, 0.4, 2.0], [3.6, 1.9, 2.95]]), over([[0.25, 0.7, 3.2], [1.55, 0.95, 4.6]])],
  school: [over([[-14.05, 3.1, 2.0], [-5.95, 3.4, 2.3]]), [[-14, 0, 2.75], [-6, 0.3, 3.05]], over([[-8.05, 0.7, 3.7], [-6.1, 1.5, 5.1]]), over([[-5.45, 0, 1.1], [-3.4, 1.15, 3.1]])],
  recharge: [over([[5.55, 0.7, 2.9], [6.85, 1.0, 4.3]]), over([[6.9, 0, 2.2], [10.1, 1.6, 3.45]])],
  storm: [[[-1.4, 0, 6.0], [1.4, 1.6, 9.4]], [[-5.55, 0, 1.2], [-3.25, 2.4, 3.1]], [[-7.15, 0, 5.9], [-3.85, 1.7, 9.1]], [[1.9, 0.4, 1.95], [4.2, 3.1, 3.0]], [[6.9, 0, 2.2], [10.1, 3.1, 3.45]]],
  summer: [[[-4.1, 0, 2.9], [-1.6, 0.8, 4.5]], [[1.9, 0, 3.8], [2.4, 0.4, 4.2]], [[4.2, 0, -0.2], [6.6, 0.8, 2.8]], [[2.5, 0.4, 1.95], [3.6, 1.4, 3.0]]],
  finale: [[[-0.4, 0.9, 4.2], [0.9, 2.2, 4.6]], [[2.5, 0.4, 1.95], [3.6, 1.9, 3.0]]],
};
/** The path of the lost rain: from the roof edge to the grate. */
const RUNOFF: readonly Box[] = [[[-1.8, 2.3, 2.4], [-1.1, 3.0, 2.8]], [[-1.7, 0, 4.8], [4.6, 0.4, 5.75]]];

const corners = ([[a, b, c], [d, e, f]]: Box): Place[] => [a, d].flatMap(x => [b, e].flatMap(y => [c, f].map((z): Place => [x, y, z])));
const PLACES = Object.fromEntries(Object.entries(WORK).map(([stage, boxes]) => [stage, boxes.flatMap(corners)])) as Record<RainwaterStageId, Place[]>;
const RUNOFF_PLACES = RUNOFF.flatMap(corners);

/** The corners of everything the child looks at or handles in this step. */
export const workOf = (stage: RainwaterStageId, observedRunoff = false): readonly Place[] =>
  stage === 'rainy-day' && observedRunoff ? RUNOFF_PLACES : PLACES[stage];

/** On a flat screen the drying pond is in the picture too; in a headset the child looks round for it. */
const POND = corners([[-7.15, 0, 5.9], [-3.85, 0.3, 9.1]]);
const DROUGHT_VIEW = [...PLACES.drought, ...POND];
export const viewOf = (stage: RainwaterStageId, observedRunoff = false): readonly Place[] =>
  stage === 'drought' ? DROUGHT_VIEW : workOf(stage, observedRunoff);

/** Half the room Pixi takes, bobbing included. */
const PIXI = [0.55, 0.62, 0.5] as const;
export const pixiBox = ([x, y, z]: Place): Place[] => corners([[x - PIXI[0], y - PIXI[1], z - PIXI[2]], [x + PIXI[0], y + PIXI[1], z + PIXI[2]]]);

/** Which way the boards stand in a headset, seen from where the child stands at each step. */
export const BOARDS: Record<RainwaterStageId, BoardPlace> = {
  'rainy-day': { left: 53, right: 70, far: 1.4, note: { up: 30 } },
  drought: { left: 48, right: 50, far: 1.4, note: { up: 24 } },
  rooftop: { left: 48, right: 62, far: 1.4, note: { up: 32 } },
  filter: { left: 44, right: 48, far: 1.4, note: { up: 28 } },
  school: { left: 74, right: 48, far: 1.5, note: { up: 36 } },
  recharge: { left: 50, right: 58, far: 1.4, note: { up: 28 } },
  storm: { left: 75, right: 71, far: 1.5, note: { up: 24 } },
  summer: { left: 52, right: 57, far: 1.4, note: { up: 26 } },
  finale: { left: 44, right: 56, far: 1.4, note: { up: 26 } },
};
