import { describe, expect, it } from 'vitest';
import {
  RAINWATER_GOAL_LITRES,
  RAINWATER_STAGES,
  SUMMER_NEEDS,
  createRainwaterState,
  rainwaterCanContinue,
  rainwaterNotice,
  rainwaterPrompt,
  rechargedLitres,
  savedSplit,
  summerShares,
  reduceRainwater,
  savedLitres,
  spillingSockets,
  storedLitres,
  summerShortage,
  waterIsClear,
  type RainwaterAction,
  type RainwaterState,
} from '../../apps/web/lib/rainwaterLesson';

const apply = (state: RainwaterState, ...actions: RainwaterAction[]) =>
  actions.reduce(reduceRainwater, state);
const put = (piece: string, socket: string): RainwaterAction[] => [
  { type: 'assembly', action: { kind: 'pick', pieceId: piece } },
  { type: 'assembly', action: { kind: 'place', socketId: socket } },
];
const go: RainwaterAction = { type: 'continue' };

const atRooftop = () =>
  apply(
    createRainwaterState(),
    { type: 'observe' },
    go,
    { type: 'choose', option: 'collect' },
    go,
  );
const rooftopDone = () =>
  apply(
    atRooftop(),
    ...put('gutter-1', 'gutter-socket-1'),
    ...put('gutter-2', 'gutter-socket-2'),
    ...put('gutter-3', 'gutter-socket-3'),
    ...put('gutter-4', 'gutter-socket-4'),
  );
const filterDone = () =>
  apply(
    rooftopDone(),
    go,
    { type: 'open-first-flush' },
    ...put('charcoal', 'filter-bottom'),
    ...put('sand', 'filter-middle'),
    ...put('stones', 'filter-top'),
  );
const schoolDone = () =>
  apply(
    filterDone(),
    go,
    ...put('school-gutter', 'school-gutter-socket'),
    ...put('school-pipe', 'school-pipe-socket'),
    ...put('school-tank', 'school-tank-socket'),
  );
const rechargeDone = () =>
  apply(
    schoolDone(),
    go,
    ...put('large-stones', 'pit-bottom'),
    ...put('small-stones', 'pit-middle'),
    ...put('pit-sand', 'pit-top'),
  );
const atSummer = (routed: number) =>
  apply(rechargeDone(), go, { type: 'storm-finished', routedLitres: routed }, go);

describe('rainwater lesson', () => {
  it('keeps the learning order in nine stages', () => {
    expect(RAINWATER_STAGES).toEqual([
      'rainy-day',
      'drought',
      'rooftop',
      'filter',
      'school',
      'recharge',
      'storm',
      'summer',
      'finale',
    ]);
    expect(RAINWATER_GOAL_LITRES).toBe(10_000);
  });

  it('starts at rainy-day with 0 saved', () => {
    const state = createRainwaterState();
    expect(state.stage).toBe('rainy-day');
    expect(savedLitres(state)).toBe(0);
  });

  it('blocks continue until the stage is done', () => {
    const state = createRainwaterState();
    expect(rainwaterCanContinue(state)).toBe(false);
    const blocked = reduceRainwater(state, go);
    expect(blocked.stage).toBe('rainy-day');
    expect(blocked.feedback).toBeTruthy();
    expect(rainwaterCanContinue(reduceRainwater(state, { type: 'observe' }))).toBe(true);
  });

  it('explains wrong drought choices and accepts only collect', () => {
    const atDrought = apply(createRainwaterState(), { type: 'observe' }, go);
    const wrong = reduceRainwater(atDrought, { type: 'choose', option: 'drain' });
    expect(rainwaterCanContinue(wrong)).toBe(false);
    expect(wrong.feedback).toMatch(/drain/i);
    expect(
      rainwaterCanContinue(reduceRainwater(wrong, { type: 'choose', option: 'collect' })),
    ).toBe(true);
  });

  it('earns rooftop litres only when all 4 gutters are placed', () => {
    const three = apply(
      atRooftop(),
      ...put('gutter-1', 'gutter-socket-1'),
      ...put('gutter-2', 'gutter-socket-2'),
      ...put('gutter-3', 'gutter-socket-3'),
    );
    expect(savedLitres(three)).toBe(0);
    expect(spillingSockets(three)).toEqual(['gutter-socket-4']);
    expect(rainwaterCanContinue(three)).toBe(false);
    expect(savedLitres(rooftopDone())).toBe(1250);
    expect(spillingSockets(rooftopDone())).toEqual([]);
  });

  it('points out that unfiltered roof water is dirty', () => {
    expect(rainwaterPrompt(rooftopDone())).toMatch(/dirty/i);
  });

  it('keeps the filter cloudy with first flush closed or a wrong order, then allows a retry', () => {
    const closed = apply(
      rooftopDone(),
      go,
      ...put('charcoal', 'filter-bottom'),
      ...put('sand', 'filter-middle'),
      ...put('stones', 'filter-top'),
    );
    expect(waterIsClear(closed)).toBe(false);
    expect(savedLitres(closed)).toBe(1250);

    const wrongOrder = apply(
      rooftopDone(),
      go,
      { type: 'open-first-flush' },
      ...put('charcoal', 'filter-bottom'),
      ...put('stones', 'filter-middle'),
      ...put('sand', 'filter-top'),
    );
    expect(waterIsClear(wrongOrder)).toBe(false);
    expect(rainwaterCanContinue(wrongOrder)).toBe(false);

    const fixed = apply(
      wrongOrder,
      { type: 'assembly', action: { kind: 'remove', socketId: 'filter-top' } },
      { type: 'assembly', action: { kind: 'remove', socketId: 'filter-middle' } },
      ...put('sand', 'filter-middle'),
      ...put('stones', 'filter-top'),
    );
    expect(waterIsClear(fixed)).toBe(true);
    expect(savedLitres(fixed)).toBe(2500);
  });

  it('builds the recharge pit from large stones, small stones, then sand', () => {
    const wrong = apply(
      schoolDone(),
      go,
      ...put('pit-sand', 'pit-bottom'),
      ...put('small-stones', 'pit-middle'),
      ...put('large-stones', 'pit-top'),
    );
    expect(savedLitres(wrong)).toBe(5000);
    expect(rainwaterPrompt(wrong)).toMatch(/large stones/i);
    expect(savedLitres(rechargeDone())).toBe(6500);
  });

  it('adds routed storm litres and keeps the best after a retry', () => {
    const first = atSummer(2000);
    expect(savedLitres(first)).toBe(8500);
    const retried = apply(first, { type: 'retry-storm' });
    expect(retried.stage).toBe('storm');
    expect(savedLitres(retried)).toBe(8500);
    const worse = reduceRainwater(retried, { type: 'storm-finished', routedLitres: 1000 });
    expect(savedLitres(worse)).toBe(8500);
  });

  it('caps storm litres and ignores invalid values', () => {
    const atStorm = apply(rechargeDone(), go);
    expect(
      savedLitres(reduceRainwater(atStorm, { type: 'storm-finished', routedLitres: 99_999 })),
    ).toBe(10_000);
    const invalid = reduceRainwater(atStorm, {
      type: 'storm-finished',
      routedLitres: Number.NaN,
    });
    expect(savedLitres(invalid)).toBe(6500);
    expect(rainwaterCanContinue(invalid)).toBe(false);
  });

  it('counts recharge as saved but not as stored in tanks', () => {
    const none = atSummer(0);
    expect(savedLitres(none)).toBe(6500);
    expect(storedLitres(none)).toBe(5000);
    const full = atSummer(3500);
    expect(savedLitres(full)).toBe(10_000);
    expect(storedLitres(full)).toBe(8500);
  });

  it('cannot allocate past stored water in summer, showing the shortage', () => {
    const needed = Object.values(SUMMER_NEEDS).reduce((a, b) => a + b, 0);
    expect(needed).toBe(6000);
    let state = atSummer(0);
    expect(summerShortage(state)).toBe(1000);
    for (let i = 0; i < 20; i += 1) {
      for (const target of ['garden', 'animals', 'cleaning'] as const) {
        state = reduceRainwater(state, { type: 'allocate', target });
      }
    }
    const spent = Object.values(state.allocated).reduce((a, b) => a + b, 0);
    expect(spent).toBe(5000);
    expect(state.allocated.garden).toBeLessThanOrEqual(SUMMER_NEEDS.garden);
    expect(rainwaterCanContinue(state)).toBe(true);
    expect(summerShortage(atSummer(3500))).toBe(0);
  });

  it('shows what has been shared so far in summer', () => {
    const state = reduceRainwater(atSummer(1000), { type: 'allocate', target: 'garden' });
    expect(summerShares(state)).toContain('Garden 500 of 2,500 L');
    expect(rainwaterPrompt(state)).toMatch(/left to share/);
    expect(summerShares(state)).toContain('animals 0 of 2,000 L');
    expect(summerShares(state)).toContain('cleaning 0 of 1,500 L');
  });

  it('does not say the tanks are empty while water remains', () => {
    let state = atSummer(235);
    for (let i = 0; i < 20; i += 1) {
      for (const target of ['garden', 'animals', 'cleaning'] as const) {
        state = reduceRainwater(state, { type: 'allocate', target });
      }
    }
    const left = storedLitres(state) - Object.values(state.allocated).reduce((a, b) => a + b, 0);
    expect(left).toBe(235);
    const blocked = reduceRainwater(state, { type: 'allocate', target: 'garden' });
    if (blocked.feedback) expect(blocked.feedback).not.toMatch(/empty/i);
    const animals = reduceRainwater(state, { type: 'allocate', target: 'animals' });
    expect(animals.feedback).toContain('235');
  });

  it('says best, not last, after a lower storm replay', () => {
    const replayed = reduceRainwater(
      apply(rechargeDone(), go, { type: 'storm-finished', routedLitres: 2000 }, { type: 'retry-storm' }),
      { type: 'storm-finished', routedLitres: 1000 },
    );
    expect(rainwaterPrompt(replayed)).toMatch(/best .*2,000/i);
  });

  it('tells the child how to fix a wrong order in VR as well as the browser', () => {
    const wrong = apply(
      schoolDone(),
      go,
      ...put('pit-sand', 'pit-bottom'),
      ...put('small-stones', 'pit-middle'),
      ...put('large-stones', 'pit-top'),
    );
    expect(rainwaterNotice(wrong)).toEqual({
      text: expect.stringMatching(/take the layers off from the top/i),
      tone: 'error',
    });
    const filter = apply(
      rooftopDone(),
      go,
      { type: 'open-first-flush' },
      ...put('charcoal', 'filter-bottom'),
      ...put('stones', 'filter-middle'),
      ...put('sand', 'filter-top'),
    );
    expect(rainwaterNotice(filter)?.text).toMatch(/still cloudy.*take the layers off from the top/i);
    expect(rainwaterNotice(filter)?.tone).toBe('error');
  });

  it('says the dirty water was emptied before the clean water fills the tank', () => {
    const done = apply(
      rooftopDone(),
      go,
      { type: 'open-first-flush' },
      ...put('charcoal', 'filter-bottom'),
      ...put('sand', 'filter-middle'),
      ...put('stones', 'filter-top'),
    );
    expect(rainwaterPrompt(done)).toMatch(/emptied/i);
  });

  it('spends nothing on drinking and explains why', () => {
    const state = reduceRainwater(atSummer(1000), { type: 'try-drinking' });
    expect(Object.values(state.allocated).reduce((a, b) => a + b, 0)).toBe(0);
    expect(state.feedback).toContain('treatment and testing');
  });

  it('does not double count repeated actions', () => {
    const done = rooftopDone();
    const again = apply(done, ...put('gutter-1', 'gutter-socket-1'));
    expect(savedLitres(again)).toBe(1250);
    const once = apply(rechargeDone(), go, { type: 'storm-finished', routedLitres: 1000 });
    const twice = reduceRainwater(once, { type: 'storm-finished', routedLitres: 1000 });
    expect(savedLitres(twice)).toBe(savedLitres(once));
    const observed = apply(createRainwaterState(), { type: 'observe' }, { type: 'observe' });
    expect(savedLitres(observed)).toBe(0);
  });

  it('keeps progress when going back and returning', () => {
    const back = apply(rooftopDone(), go, { type: 'back' });
    expect(back.stage).toBe('rooftop');
    expect(savedLitres(back)).toBe(1250);
    expect(apply(back, go).stage).toBe('filter');
    expect(reduceRainwater(createRainwaterState(), { type: 'back' }).stage).toBe('rainy-day');
  });

  it('ignores assembly actions outside assembly stages', () => {
    const state = createRainwaterState();
    expect(savedLitres(apply(state, ...put('gutter-1', 'gutter-socket-1')))).toBe(0);
  });

  it('tells the truth in the finale below the target', () => {
    const shareAll = (summer: RainwaterState) => {
      let current = summer;
      for (let i = 0; i < 20; i += 1) {
        for (const target of ['garden', 'animals', 'cleaning'] as const) {
          current = reduceRainwater(current, { type: 'allocate', target });
        }
      }
      return reduceRainwater(current, go);
    };
    const state = shareAll(atSummer(0));
    expect(state.stage).toBe('finale');
    const prompt = rainwaterPrompt(state);
    expect(prompt).toContain('6,500');
    expect(prompt).not.toMatch(/every drop/i);
    expect(prompt).not.toMatch(/saved (all )?10,000/i);
    expect(prompt).toMatch(/storm/i);
    expect(rainwaterPrompt(shareAll(atSummer(3500)))).toMatch(/saved all 10,000/i);
  });

  it('keeps the non-drinking safety message on the filter stage', () => {
    expect(rainwaterPrompt(apply(rooftopDone(), go))).toContain('treatment and testing');
  });

  describe('learner-test fixes', () => {
    it('refuses a school piece on the wrong part and keeps it in hand, in red', () => {
      const atSchool = apply(filterDone(), go);
      const swapped = apply(atSchool, ...put('school-pipe', 'school-gutter-socket'));
      expect(swapped.assemblies.school.placed['school-gutter-socket']).toBeUndefined();
      expect(swapped.assemblies.school.picked).toBe('school-pipe');
      expect(rainwaterNotice(swapped)).toEqual({
        text: expect.stringMatching(/pipe does not fit on the roof edge/i),
        tone: 'error',
      });
      const fixed = reduceRainwater(swapped, {
        type: 'assembly',
        action: { kind: 'place', socketId: 'school-pipe-socket' },
      });
      expect(fixed.assemblies.school.placed['school-pipe-socket']).toBe('school-pipe');
      expect(rainwaterNotice(fixed)).toBeNull();
    });

    it('never leaves a layer floating over a gap in the filter or the pit', () => {
      const atRecharge = apply(schoolDone(), go);
      const floating = apply(atRecharge, ...put('pit-sand', 'pit-top'));
      expect(floating.assemblies.recharge.placed['pit-top']).toBeUndefined();
      expect(rainwaterNotice(floating)?.text).toMatch(/bottom of the pit first/i);
      expect(rainwaterNotice(floating)?.tone).toBe('error');

      const built = rechargeDone();
      const pulled = reduceRainwater(built, {
        type: 'assembly',
        action: { kind: 'remove', socketId: 'pit-bottom' },
      });
      expect(pulled.assemblies.recharge.placed['pit-bottom']).toBe('large-stones');
      expect(rainwaterNotice(pulled)?.text).toMatch(/top layer first/i);

      const atFilter = apply(rooftopDone(), go);
      expect(apply(atFilter, ...put('stones', 'filter-top')).assemblies.filter.placed['filter-top'])
        .toBeUndefined();
    });

    it('shows mistakes as errors and neutral notes as info', () => {
      const atDrought = apply(createRainwaterState(), { type: 'observe' }, go);
      expect(rainwaterNotice(reduceRainwater(atDrought, { type: 'choose', option: 'road' }))?.tone)
        .toBe('error');
      expect(rainwaterNotice(reduceRainwater(createRainwaterState(), go))?.tone).toBe('error');
      const summer = atSummer(3500);
      expect(rainwaterNotice(reduceRainwater(summer, { type: 'try-drinking' }))?.tone).toBe('error');
      let full = summer;
      for (let i = 0; i < 5; i += 1) full = reduceRainwater(full, { type: 'allocate', target: 'garden' });
      const enough = reduceRainwater(full, { type: 'allocate', target: 'garden' });
      expect(rainwaterNotice(enough)).toEqual({ text: expect.stringMatching(/enough/), tone: 'info' });
      expect(rainwaterNotice(reduceRainwater(enough, { type: 'allocate', target: 'animals' }))).toBeNull();
    });

    it('explains how saved, stored and recharged water add up in Step 8', () => {
      const summer = atSummer(2199);
      expect(savedLitres(summer)).toBe(8699);
      expect(storedLitres(summer)).toBe(7199);
      expect(rechargedLitres(summer)).toBe(1500);
      expect(savedSplit(summer)).toBe(
        'You saved 8,699 litres. 1,500 litres soaked into the ground through the recharge pit to refill the wells, so 7,199 litres are in the tanks and pond.',
      );
      expect(rainwaterPrompt(summer)).toContain(savedSplit(summer));
      expect(rainwaterPrompt(summer)).toMatch(/7,199 litres are left to share/);
    });

    it('restarts from Step 1 with nothing built, from any step', () => {
      const finale = apply(atSummer(3500), ...Array.from({ length: 12 }, () => ({
        type: 'allocate', target: 'garden',
      }) as RainwaterAction));
      const restarted = reduceRainwater({ ...finale, stage: 'finale' }, { type: 'restart' });
      expect(restarted).toEqual(createRainwaterState());
      expect(reduceRainwater(rechargeDone(), { type: 'restart' }).stage).toBe('rainy-day');
    });
  });
});
