import type { RainwaterAction, RainwaterStageId } from '../../apps/web/lib/rainwaterLesson';
import { createStorm, STORM, type StormState } from '../../apps/web/lib/rainwaterStorm';

export const RAINWATER_STAGES: readonly RainwaterStageId[] = ['rainy-day', 'drought', 'rooftop', 'filter', 'school', 'recharge', 'storm', 'summer', 'finale'];
/** What the child did from the start. The page plays it with the real rules, so no test can show a state that cannot happen. */
export type Played = readonly RainwaterAction[];
/** Every different thing the Rainwater panels can show. */
export interface Moment { readonly name: string; readonly state: Played; readonly storm?: StormState; readonly picture?: boolean }

export const run = (played: Played, ...actions: RainwaterAction[]): Played => [...played, ...actions];
export const pick = (pieceId: string): RainwaterAction => ({ type: 'assembly', action: { kind: 'pick', pieceId } });
export const place = (socketId: string): RainwaterAction => ({ type: 'assembly', action: { kind: 'place', socketId } });
const go: RainwaterAction = { type: 'continue' };
/** Each piece and where it goes, in an order that works. */
export const BUILDS = {
  rooftop: [1, 2, 3, 4].map(n => [`gutter-${n}`, `gutter-socket-${n}`] as const),
  filter: [['charcoal', 'filter-bottom'], ['sand', 'filter-middle'], ['stones', 'filter-top']],
  school: [['school-gutter', 'school-gutter-socket'], ['school-pipe', 'school-pipe-socket'], ['school-tank', 'school-tank-socket']],
  recharge: [['large-stones', 'pit-bottom'], ['small-stones', 'pit-middle'], ['pit-sand', 'pit-top']],
} as const;
const put = (pairs: readonly (readonly [string, string])[]) => pairs.flatMap(([piece, socket]) => [pick(piece), place(socket)]);

const FINISH: Record<RainwaterStageId, readonly RainwaterAction[]> = {
  'rainy-day': [{ type: 'observe' }],
  drought: [{ type: 'choose', option: 'collect' }],
  rooftop: put(BUILDS.rooftop),
  filter: [{ type: 'open-first-flush' }, ...put(BUILDS.filter)],
  school: put(BUILDS.school),
  recharge: put(BUILDS.recharge),
  storm: [{ type: 'storm-finished', routedLitres: 2747 }],
  summer: Array.from({ length: 5 }, () => (['garden', 'animals', 'cleaning'] as const).map(target => ({ type: 'allocate', target }) as const)).flat(),
  finale: [],
};
/** The start of a step, with everything before it done. */
export const at = (stage: RainwaterStageId): Played =>
  RAINWATER_STAGES.slice(0, RAINWATER_STAGES.indexOf(stage)).flatMap(id => [...FINISH[id], go]);

export function moments(stage: RainwaterStageId): Moment[] {
  const start = at(stage);
  const done: Moment = { name: 'done', state: run(start, ...FINISH[stage]), picture: true };
  const first: Moment = { name: 'start', state: start, picture: true };
  switch (stage) {
    case 'rainy-day': return [first, done];
    case 'drought': return [first, ...(['drain', 'road'] as const).map(option => ({ name: `not ${option}`, state: run(start, { type: 'choose', option }) })), done];
    case 'rooftop':
    case 'school': {
      const [[piece, socket], ...rest] = BUILDS[stage] as readonly (readonly [string, string])[] as [readonly [string, string], ...(readonly [string, string])[]];
      const held = run(start, pick(piece));
      return [first, { name: 'held', state: held, picture: true }, ...(stage === 'school' ? [{ name: 'refused', state: run(held, place('school-pipe-socket')), picture: true }] : []),
        { name: 'one', state: run(held, place(socket)) }, { name: 'last held', state: run(held, place(socket), ...put(rest).slice(0, -1)) }, done];
    }
    case 'filter':
    case 'recharge': {
      const open = stage === 'filter' ? run(start, { type: 'open-first-flush' }) : start;
      const pairs = BUILDS[stage];
      const wrong = run(open, ...put([[pairs[2][0], pairs[0][1]], [pairs[1][0], pairs[1][1]], [pairs[0][0], pairs[2][1]]]));
      return [first, ...(stage === 'filter' ? [{ name: 'open', state: open, picture: true }] : []), { name: 'held', state: run(open, pick(pairs[0][0])), picture: true },
        { name: 'too high', state: run(open, pick(pairs[0][0]), place(pairs[2][1])) }, { name: 'one', state: run(open, ...put([pairs[0]])) },
        { name: 'wrong order', state: wrong, picture: true }, { name: 'stuck layer', state: run(wrong, { type: 'assembly', action: { kind: 'remove', socketId: pairs[0][1] } }) }, done];
    }
    case 'storm': {
      const storm = { ...createStorm({ seed: 7, pace: 1 }), paused: true };
      const busy: StormState = { ...storm, elapsed: 9, levels: { ...storm.levels, houseTank: STORM.capacities.houseTank, schoolTank: 500 }, active: 'schoolTank', routed: 1250, flooded: 130 };
      return [first, { name: 'on', state: start, storm, picture: true }, { name: 'leaves', state: start, storm: { ...busy, blocked: true }, picture: true },
        { name: 'full', state: start, storm: { ...busy, active: 'houseTank' } },
        { ...done, storm: { ...busy, elapsed: STORM.durationSeconds, paused: false, levels: { ...STORM.capacities }, routed: 2747, flooded: 753 } }];
    }
    case 'summer': return [first, { name: 'shared', state: run(start, { type: 'allocate', target: 'garden' }), picture: true }, { name: 'drink', state: run(start, { type: 'try-drinking' }), picture: true },
      { name: 'enough', state: run(start, ...Array.from({ length: 6 }, () => ({ type: 'allocate', target: 'garden' }) as const)) }, done];
    case 'finale': return [first];
  }
}
