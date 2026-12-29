import { describe, expect, it } from 'vitest';
import { FLUSH_VALVE_ID, rainwaterGuideTarget } from '../../apps/web/lib/rainwaterGuide';
import {
  createRainwaterState,
  reduceRainwater,
  type RainwaterAction,
  type RainwaterState,
} from '../../apps/web/lib/rainwaterLesson';
import { clearBlock, createStorm } from '../../apps/web/lib/rainwaterStorm';

const go: RainwaterAction = { type: 'continue' };
const apply = (state: RainwaterState, ...actions: RainwaterAction[]) => actions.reduce(reduceRainwater, state);
const pick = (pieceId: string): RainwaterAction => ({ type: 'assembly', action: { kind: 'pick', pieceId } });
const place = (socketId: string): RainwaterAction => ({ type: 'assembly', action: { kind: 'place', socketId } });
const put = (piece: string, socket: string) => [pick(piece), place(socket)];

const atRooftop = () =>
  apply(createRainwaterState(), { type: 'observe' }, go, { type: 'choose', option: 'collect' }, go);
const atFilter = () =>
  apply(
    atRooftop(),
    ...put('gutter-1', 'gutter-socket-1'),
    ...put('gutter-2', 'gutter-socket-2'),
    ...put('gutter-3', 'gutter-socket-3'),
    ...put('gutter-4', 'gutter-socket-4'),
    go,
  );
const target = (state: RainwaterState) => rainwaterGuideTarget(state, null);

describe('rainwater guide arrow', () => {
  it('starts on the raindrop, then on the dry field until a plan is chosen', () => {
    expect(target(createRainwaterState())).toBe('raindrop');
    expect(target(apply(createRainwaterState(), { type: 'observe' }, go))).toBe('dry-field');
    expect(target(apply(createRainwaterState(), { type: 'observe' }, go, { type: 'choose', option: 'collect' }))).toBeNull();
  });

  it('points at the next gutter, then the roof edge it goes on', () => {
    expect(target(atRooftop())).toBe('gutter-1');
    expect(target(apply(atRooftop(), pick('gutter-1')))).toBe('gutter-socket-1');
    expect(target(apply(atRooftop(), ...put('gutter-1', 'gutter-socket-1')))).toBe('gutter-2');
  });

  it('points at the first-flush valve before the filter layers', () => {
    expect(target(atFilter())).toBe(FLUSH_VALVE_ID);
  });

  it('builds the filter from the bottom: charcoal first, into the bottom slot', () => {
    const open = apply(atFilter(), { type: 'open-first-flush' });
    expect(target(open)).toBe('charcoal');
    expect(target(apply(open, pick('charcoal')))).toBe('filter-bottom');
    expect(target(apply(open, ...put('charcoal', 'filter-bottom')))).toBe('sand');
    const built = apply(open, ...put('charcoal', 'filter-bottom'), ...put('sand', 'filter-middle'), ...put('stones', 'filter-top'));
    expect(target(built)).toBeNull();
  });

  it('points at the top layer to take off when a wrong layer is in the stack', () => {
    const open = apply(atFilter(), { type: 'open-first-flush' });
    const wrong = apply(open, ...put('stones', 'filter-bottom'), ...put('sand', 'filter-middle'));
    expect(target(wrong)).toBe('sand');
  });

  it('points at the leaves only while they block the storm', () => {
    let storm = createStorm({ seed: 1, pace: 1 });
    const atStorm = { ...createRainwaterState(), stage: 'storm' as const };
    expect(rainwaterGuideTarget(atStorm, storm)).toBeNull();
    storm = { ...storm, blocked: true };
    expect(rainwaterGuideTarget(atStorm, storm)).toBe('leaf-block');
    expect(rainwaterGuideTarget(atStorm, clearBlock(storm))).toBeNull();
  });
});
