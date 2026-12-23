import { describe, expect, it } from 'vitest';
import { benchOf, CARRYING, dotsFelt, chalked, knobAt, movable, pictureAt, placeOf, pointedAt, pointedPlace, railOf, resultsOf, shownStep } from '../../apps/web/lib/light-lab/lessonView';
import {
  canContinue, canShowMe, carryButtons, carryHeading, createLightState, currentStep, evidenceWords, isMastered, lessonComplete, LIGHT_GUIDES, LIGHT_STAGES, LIGHT_STEPS, lightPrompt,
  phasesOf, reduceLight, type CarryStep, type LightAction, type LightStage, type LightState,
} from '../../apps/web/lib/lightLesson';

const run = (state: LightState, ...actions: LightAction[]) => actions.reduce(reduceLight, state);

/** Does the step in hand properly. */
function solve(state: LightState): LightState {
  const step = currentStep(state)!;
  if (step.kind === 'choice') return run(state, { type: 'choose', option: step.correct ?? step.options[0]!.id });
  if (step.kind === 'carry') return run(state, ...step.items.map(({ id, belongs }) => ({ type: 'put', item: id, spot: belongs ?? step.spots[0]!.id }) as const));
  const stops = step.visit?.map(({ from, to }) => (Math.max(from, step.range[0]) + Math.min(to, step.range[1])) / 2) ?? [step.right];
  return run(state, ...stops.map(value => ({ type: 'move', value }) as const), { type: 'let-go' });
}
/** The next step along, or an error where the lesson is stuck, so that no test can run for ever. */
function forward(state: LightState): LightState {
  const next = currentStep(state) ? solve(state) : run(state, { type: 'continue' });
  if (next === state || (currentStep(state) && currentStep(next) === currentStep(state))) throw new Error(`Stuck at ${currentStep(state)?.id ?? state.stage}`);
  return next;
}
function reach(stage: LightStage, before?: string): LightState {
  let state = createLightState();
  if (!LIGHT_STAGES.includes(stage)) throw new Error(`No activity called ${stage}`);
  while (state.stage !== stage) state = forward(state);
  while (before && currentStep(state)?.id !== before) state = forward(state);
  return state;
}
const finished = (stage: LightStage) => { let state = reach(stage); while (currentStep(state)) state = forward(state); return state; };
const all = LIGHT_STAGES.flatMap(stage => LIGHT_STEPS[stage].map(step => ({ stage, step })));

describe('light lesson', () => {
  it('can be finished in order without help, and is then mastered', () => {
    let state = createLightState();
    expect(run(state, { type: 'continue' })).toBe(state);
    while (!lessonComplete(state)) state = forward(state);
    expect(isMastered(state)).toBe(true);
    expect(state.evidence).toEqual(all.flatMap(({ step }) => step.evidence ?? []));
    expect(evidenceWords(state).length).toBeGreaterThan(12);
    expect(run(state, { type: 'restart' })).toEqual(createLightState());
  });

  it('teaches every activity in the same order: ask, try, compare, why, then use the idea', () => {
    expect(new Set(all.map(({ step }) => step.id)).size).toBe(all.length);
    for (const stage of LIGHT_STAGES.filter(item => item !== 'mission')) {
      const parts = phasesOf(stage).map(({ id }) => id);
      expect(parts, stage).toEqual(['question', 'try', 'compare', 'why', 'use']);
      const order = LIGHT_STEPS[stage].map(({ phase }) => parts.indexOf(phase));
      expect(order, stage).toEqual([...order].sort((a, b) => a - b));
      expect(LIGHT_GUIDES[stage].found, stage).toMatch(/^You found/);
    }
  });

  it('keeps the light off, the results hidden and the board blank until the child has guessed and compared', () => {
    for (const stage of LIGHT_STAGES.filter(item => item !== 'mission')) {
      const state = reach(stage);
      const picture = pictureAt(state, stage);
      expect(picture.on || picture.beams.length > 0, stage).toBe(false);
      expect(picture.tree?.picture ?? null).toBeNull();
      expect(resultsOf(state)).toBeNull();
      expect(chalked(state, stage)).toBe(false);
      expect(chalked(finished(stage), stage)).toBe(true);
    }
  });

  const puzzles = all.flatMap(({ stage, step }) => (step.kind === 'handle' && !step.visit ? [{ stage, step }] : []));
  it.each(puzzles)('$step.id starts unfinished, says what to do, and can be done with the buttons alone', ({ stage, step }) => {
    let state = reach(stage, step.id);
    const early = run(state, { type: 'let-go' });
    expect(early.notice?.tone).toBe(step.follow ? 'info' : 'error');
    expect(early.evidence).toEqual(state.evidence);
    const way = Math.sign(step.right - step.start);
    let presses = 0;
    while (currentStep(state) === step && presses < 14) {
      state = run(state, { type: 'move', value: state.settings[step.id]! + way * step.nudge }, { type: 'let-go' });
      presses += 1;
    }
    expect(state.evidence).toContain(step.evidence);
    expect(presses).toBeGreaterThan(1);
    // The success stays on the bench, set exactly right.
    expect(state.settings[step.id]).toBeCloseTo(step.right, 6);
    const [low, high] = step.range.map(step.miss);
    if (low && high) expect(low).not.toBe(high);
  });

  const tours = all.flatMap(({ stage, step }) => (step.kind === 'handle' && step.visit ? [{ stage, step }] : []));
  it.each(tours)('$step.id: the two buttons alone reach every place to try', ({ stage, step }) => {
    let state = reach(stage, step.id);
    for (const way of [-1, 1]) for (let press = 0; press < 16 && currentStep(state) === step; press += 1) {
      state = run(state, { type: 'move', value: state.settings[step.id]! + way * step.nudge }, { type: 'let-go' });
    }
    expect(state.evidence).toContain(step.evidence);
  });

  const carries = all.flatMap(({ stage, step }) => (step.kind === 'carry' ? [{ stage, step }] : []));
  it.each(carries)('$step.id can be done with at most three buttons at a time, and everything has a place to stand', ({ stage, step }) => {
    let state = reach(stage, step.id);
    const { homes, spots, models } = CARRYING[step.id]!;
    expect(Object.keys(homes)).toEqual(step.items.map(({ id }) => id));
    expect(Object.keys(models).sort()).toEqual(Object.keys(homes).sort());
    expect(Object.keys(spots)).toEqual(step.spots.map(({ id }) => id));
    let presses = 0;
    while (currentStep(state) === step && presses < 9) {
      const buttons = carryButtons(state, step);
      expect(buttons.length).toBeGreaterThan(0);
      expect(buttons.length).toBeLessThanOrEqual(3);
      expect(carryHeading(state, step).length).toBeGreaterThan(5);
      // Where places are filled in order, the arrow shows the place and never the answer.
      const place = pointedPlace(state);
      expect(Boolean(step.fill), step.id).toBe(place !== null);
      const waiting = step.fill ? step.items.find(({ belongs }) => belongs === place)!.id : pointedAt(state)!;
      const right = buttons.find(({ item, spot }) => item === waiting && spot === (step.items.find(({ id }) => id === item)!.belongs ?? spot))!;
      state = run(state, { type: 'put', item: right.item, spot: right.spot });
      presses += 1;
    }
    expect(presses).toBe(step.items.length);
    expect(state.evidence).toContain(step.evidence);
    // Nothing ends up standing inside anything else.
    const placed = step.items.filter(({ belongs }) => belongs).map(({ id }) => placeOf(state, step, id).at.join());
    expect(new Set(placed).size).toBe(placed.length);
  });

  it('explains a thing put in the wrong tray, leaves it to try again, and offers help after two misses', () => {
    let state = reach('sheets', 'sort-sheets');
    const step = currentStep(state) as CarryStep;
    state = run(state, { type: 'put', item: 'card', spot: 'transparent' });
    expect(state.notice).toMatchObject({ tone: 'error', text: expect.stringContaining('cardboard') });
    expect(movable(state, step)).toContain('card');
    expect(placeOf(state, step, 'card').at).toEqual(CARRYING['sort-sheets']!.homes.card!.at);
    // Any thing can go first, not only the one the buttons offer.
    state = run(state, { type: 'put', item: 'card', spot: 'opaque' });
    expect(movable(state, step)).toEqual(['clear', 'frosted', 'wood']);
    expect(run(state, { type: 'put', item: 'card', spot: 'transparent' })).toBe(state);
    for (const [item, spot] of [['ghost', 'opaque'], ['wood', 'nowhere']] as const) expect(run(state, { type: 'put', item, spot })).toBe(state);
    state = run(state, { type: 'put', item: 'wood', spot: 'translucent' }, { type: 'put', item: 'wood', spot: 'transparent' });
    expect(canShowMe(state)).toBe(true);
    state = run(state, { type: 'show-me' });
    expect(state.evidence).toContain('sheets-sorted');
    expect(state.helped).toEqual(['sheets']);
    for (const { id, belongs } of step.items) expect(state.placed[`sort-sheets:${id}`]).toBe(belongs);
  });

  it('fills the results board only with what the child tried', () => {
    let state = reach('sheets', 'try-sheets');
    expect(resultsOf(state)!.rows.map(({ cells }) => cells[0])).toEqual([null, null, null]);
    state = run(state, { type: 'put', item: 'wood', spot: 'holder' });
    expect(resultsOf(state)!.rows.map(({ cells }) => cells)).toEqual([[null, null], [null, null], ['Hidden', 'Is blocked']]);
    expect(state.notice?.text).toBe('You cannot see the toy at all. Now try: clear sheet, frosted sheet.');
    const shadows = resultsOf(reach('shadow', 'notice-shadow'))!.rows.map(({ cells }) => Number.parseInt(cells[0]!, 10));
    expect(shadows).toEqual([...shadows].sort((a, b) => b - a));
    expect(new Set(shadows).size).toBe(3);
    const cards = resultsOf(reach('travel', 'notice-line'))!.rows;
    expect(cards.map(({ good }) => good)).toEqual([false, true, false]);
    expect(new Set(resultsOf(reach('reflect', 'notice-turn'))!.rows.map(({ cells }) => cells[0])).size).toBe(3);
  });

  it('builds the camera piece by piece: the picture comes only when both are in', () => {
    let state = reach('pinhole', 'build-camera');
    state = run(state, { type: 'put', item: 'paper', spot: 'inside' });
    expect(pictureAt(state, 'pinhole').tree!.picture).toBeNull();
    state = run(state, { type: 'put', item: 'plate', spot: 'front' });
    expect(pictureAt(state, 'pinhole').tree!.picture).toBeGreaterThan(0);
  });

  it('accepts any guess but only the right answer, and leaves a success in view', () => {
    expect(run(createLightState(), { type: 'choose', option: 'bends' }).notice?.tone).toBe('info');
    const ask = reach('travel', 'notice-line');
    const wrong = run(ask, { type: 'choose', option: 'always' });
    expect(wrong.notice?.tone).toBe('error');
    expect(currentStep(wrong)).toBe(currentStep(ask));
    expect(run(ask, { type: 'choose', option: 'fly' })).toBe(ask);
    const done = finished('shadow');
    expect(canContinue(done)).toBe(true);
    expect(shownStep(done, 'shadow')).toBe('fit-shadow');
  });

  it('ignores broken numbers and wrong kinds of action, keeps knobs on their rails, and keeps finished activities', () => {
    const state = reach('shadow', 'move-torch');
    expect(run(state, { type: 'move', value: Number.NaN })).toBe(state);
    expect(run(state, { type: 'choose', option: 'screen' })).toBe(state);
    expect(run(state, { type: 'put', item: 'clear', spot: 'holder' })).toBe(state);
    expect(run(state, { type: 'move', value: 99 }).settings['move-torch']).toBe(0.65);
    const start = createLightState();
    for (const action of [{ type: 'move', value: 1 }, { type: 'let-go' }, { type: 'back' }] as const) expect(run(start, action)).toBe(start);
    expect(canContinue(run(state, { type: 'back' }))).toBe(true);
    for (const { step } of all) if (step.kind === 'handle') {
      expect(knobAt(step.id, step.range[0])).toEqual(railOf(step.id).from);
      expect(knobAt(step.id, step.range[1])[0]).toBeCloseTo(railOf(step.id).to[0], 9);
    }
  });

  it('keeps every part of the mission as the child left it, with light getting further each time', () => {
    let state = reach('mission');
    expect(pictureAt(state, 'mission').beams).toHaveLength(0);
    const reached: number[] = [];
    while (currentStep(state)?.id !== 'mission-colour') {
      state = forward(state);
      const { beams } = pictureAt(state, 'mission');
      reached.push(beams[0]!.points.length + beams.length);
    }
    expect(reached).toEqual([...reached].sort((a, b) => a - b));
    expect(new Set(reached).size).toBeGreaterThanOrEqual(4);
    expect(pictureAt(state, 'mission').bands!.hits).toHaveLength(7);
    while (currentStep(state)) { state = forward(state); expect(pictureAt(state, 'mission').bands!.hits).toHaveLength(7); }
    expect(lessonComplete(state)).toBe(true);
  });

  it('uses the same six benches twice, one after another', () => {
    const benches = LIGHT_STAGES.map(stage => benchOf({ ...createLightState(), stage }));
    expect(benches).toEqual([1, 2, 3, 4, 5, 6, 1, 2, 3, 4, 5, 6]);
  });

  it('reads the new results truly: equal angles, more pictures, one good prism turn, a smaller pupil', () => {
    const rows = (stage: LightStage, before: string) => resultsOf(reach(stage, before))!.rows.map(({ cells }) => cells);
    for (const [into, out] of rows('law', 'notice-law')) expect(into).toBe(out);
    expect(rows('many', 'notice-many')).toEqual([['2'], ['3'], ['5']]);
    expect(rows('colours', 'notice-colours')[1]).toEqual(['Seven colours']);
    const pupils = rows('eye', 'notice-pupil').map(([cell]) => Number.parseInt(cell!, 10));
    expect(pupils).toEqual([...pupils].sort((a, b) => b - a));
    expect(new Set(pupils).size).toBe(3);
    expect(rows('surfaces', 'notice-surface')).toHaveLength(3);
  });

  it('feels one more column of dots as a finger moves along, and starts before the first', () => {
    const felt = [0, 25, 50, 75, 100].map(dotsFelt);
    expect(felt[0]).toBe(0);
    expect(felt).toEqual([...felt].sort((a, b) => a - b));
    expect(new Set(felt).size).toBe(5);
  });

  it('names the button that is on the screen', () => {
    expect(lightPrompt(finished('travel'), 'Continue')).toContain('Press Continue');
    expect(lightPrompt(finished('travel'), 'Next')).toContain('Press Next');
  });
});
