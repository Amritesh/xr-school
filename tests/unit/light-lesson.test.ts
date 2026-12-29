import { describe, expect, it } from 'vitest';
import {
  canContinue, canShowMe, createLightState, currentStep, evidenceWords, isMastered, lessonComplete, LIGHT_GUIDES, LIGHT_STAGES, LIGHT_STEPS,
  lightPrompt, PHASES, reduceLight, type LightAction, type LightStage, type LightState,
} from '../../apps/web/lib/lightLesson';
import { DOING, GOAL_NOTES, HEADINGS, lightGuide, lightView, LOOKING } from '../../apps/web/lib/lightView';

const run = (state: LightState, ...actions: LightAction[]) => actions.reduce(reduceLight, state);
/** Does the step in hand properly. */
function solve(state: LightState): LightState {
  const step = currentStep(state)!;
  if (step.kind === 'choice') return goOn(run(state, { type: 'choose', option: step.correct }));
  if (step.kind === 'watch') return run(state, ...step.beats.map(() => ({ type: 'next-beat' }) as const));
  return goOn(reachAll(state));
}
const reachAll = (state: LightState): LightState => { const step = currentStep(state)!; return step.kind === 'do' ? run(state, ...step.goals.map(({ id }) => ({ type: 'reach', step: step.id, goal: id }) as const)) : state; };
/** A result stays in view until the child goes on. */
const goOn = (state: LightState) => (state.settled ? run(state, { type: 'next-beat' }) : state);
const solveStage = (state: LightState): LightState => { let next = state; while (currentStep(next)) next = solve(next); return next; };
function at(stage: LightStage, step = 0): LightState {
  let state = createLightState();
  while (state.stage !== stage) state = run(solveStage(state), { type: 'continue' });
  for (let i = 0; i < step; i += 1) state = solve(state);
  return state;
}
const every = LIGHT_STAGES.flatMap(stage => LIGHT_STEPS[stage].map((step, index) => ({ stage, step, index, id: step.id })));

describe('light and mirrors lesson', () => {
  it('can be finished from start to end, in order, and is then mastered', () => {
    let state = createLightState();
    for (const stage of LIGHT_STAGES) {
      expect(state.stage).toBe(stage);
      expect(run(state, { type: 'continue' }), 'nothing can be skipped').toBe(state);
      state = solveStage(state);
      if (stage !== 'mission') state = run(state, { type: 'continue' });
    }
    expect(lessonComplete(state) && isMastered(state)).toBe(true);
    const wanted = every.flatMap(({ step }) => step.evidence ?? []);
    expect(state.evidence).toEqual(wanted);
    expect(evidenceWords(state), 'each piece of evidence has words').toHaveLength(wanted.length);
  });

  it('starts every stop with something to do, then goes in the order try, compare, why, use', () => {
    const order = PHASES.map(({ id }) => id);
    for (const stage of LIGHT_STAGES) {
      const phases = LIGHT_STEPS[stage].map(({ phase }) => order.indexOf(phase));
      expect(LIGHT_STEPS[stage][0]!.kind, `${stage} starts by hand, never with a quiz`).toBe('do');
      expect(phases, stage).toEqual([...phases].sort((a, b) => a - b));
      expect(phases.at(-1), stage).toBe(4);
      if (stage !== 'mission') expect(LIGHT_STEPS[stage].some(({ kind }) => kind === 'watch'), `${stage} shows why`).toBe(true);
    }
  });

  it.each(every)('$id: only its own goals or answers count', ({ stage, step, index }) => {
    const state = at(stage, index);
    expect(currentStep(state)).toBe(step);
    expect(run(state, { type: 'reach', step: 'elsewhere', goal: 'lit' })).toBe(state);
    expect(run(state, { type: 'reach', step: step.id, goal: 'nonsense' })).toBe(state);
    expect(run(state, { type: 'choose', option: 'nonsense' })).toBe(state);
    if (step.kind === 'choice') {
      for (const { id, reply } of step.options.filter(option => option.id !== step.correct)) {
        const wrong = run(state, { type: 'choose', option: id });
        expect(currentStep(wrong)).toBe(step);
        expect(wrong.notice).toEqual({ text: reply, tone: 'error' });
        expect(wrong.evidence).toEqual(state.evidence);
      }
    }
    if (step.kind === 'do') {
      // What the light is doing is said plainly, never as a mistake.
      for (const hint of Object.keys(step.hints)) expect(run(state, { type: 'hint', hint }).notice?.tone).not.toBe('error');
      expect(run(state, { type: 'hint', hint: null }).misses).toBe(0);
      const [first, ...rest] = step.goals;
      const begun = run(state, { type: 'reach', step: step.id, goal: first!.id });
      if (rest.length > 0) expect(currentStep(begun)).toBe(step);
      expect(run(begun, { type: 'reach', step: step.id, goal: first!.id }).evidence.length).toBeLessThanOrEqual(state.evidence.length + 1);
    }
  });

  it('offers Show me only after a long try or two wrong answers, and counts the stop as helped', () => {
    let state = at('flower');
    expect(canShowMe(state)).toBe(false);
    expect(run(state, { type: 'show-me' })).toBe(state);
    state = run(state, { type: 'offer-help' });
    expect(canShowMe(state)).toBe(true);
    state = run(state, { type: 'show-me' });
    expect(state.evidence).toContain('shadows-compared');
    expect(state.helped).toEqual(['flower']);
    state = goOn(state);
    const asked = run(at('lake', 1), { type: 'choose', option: 'in' }, { type: 'choose', option: 'out' });
    expect(canShowMe(asked)).toBe(true);
    while (!lessonComplete(state)) state = currentStep(state) ? solve(state) : run(state, { type: 'continue' });
    expect(isMastered(state)).toBe(false);
  });

  it('keeps every result in view until the child goes on', () => {
    for (const { stage, step, index } of every.filter(({ step: { kind } }) => kind === 'do')) {
      const shown = reachAll(at(stage, index));
      expect(shown.settled, step.id).toBe(true);
      expect(currentStep(shown)).toBe(step);
      expect(shown.notice?.tone).toBe('success');
      expect(run(shown, { type: 'hint', hint: null }, { type: 'offer-help' }, { type: 'show-me' }), 'nothing disturbs it').toBe(shown);
      expect(lightView(shown).next).toEqual({ label: 'Go on', on: true });
      expect(lightPrompt(shown)).toContain('press Go on');
      expect(currentStep(goOn(shown))).toBe(LIGHT_STEPS[stage][index + 1] ?? null);
    }
  });

  it('goes back one step inside a stop, to do it again', () => {
    for (const stage of LIGHT_STAGES) for (let index = 1; index < LIGHT_STEPS[stage].length; index += 1) {
      const back = run(at(stage, index), { type: 'back' });
      const [again, later] = [LIGHT_STEPS[stage][index - 1]!, LIGHT_STEPS[stage].slice(index - 1).map(({ id }) => id)];
      expect(currentStep(back)).toBe(again);
      expect(back.settled).toBe(false);
      expect(back.performed.filter(id => later.includes(id))).toEqual([]);
      expect(currentStep(solveStage(back))).toBeNull();
    }
  });

  it('keeps finished stops when going back, plays one again, and restarts everything', () => {
    const back = run(at('lake'), { type: 'back' });
    expect(back.stage).toBe('flower');
    expect(canContinue(back)).toBe(true);
    const again = run(back, { type: 'play-again' });
    expect([again.evidence, again.performed, canContinue(again)]).toEqual([[], [], false]);
    expect(run(solveStage(again), { type: 'continue' }).stage).toBe('lake');
    expect(run(at('rainbow', 1), { type: 'restart' })).toEqual(createLightState());
    expect(run(createLightState(), { type: 'back' })).toEqual(createLightState());
  });

  it('keeps words short enough for children, buttons and the headset boards', () => {
    for (const { step } of every) {
      const labels = step.kind === 'choice' ? step.options.map(({ label }) => label) : step.kind === 'do' ? step.buttons.map(({ label }) => label) : [];
      for (const label of labels) expect(label.length, label).toBeLessThanOrEqual(28);
      if (step.kind === 'choice') expect(step.options.length).toBeLessThanOrEqual(3);
      const said = [step.ask, ...(step.kind === 'watch' ? step.beats : step.kind === 'do' ? [step.done, ...Object.values(step.hints)] : step.options.map(({ reply }) => reply))];
      for (const text of said) {
        expect(text.length, text).toBeLessThanOrEqual(190);
        for (const sentence of text.split(/(?<=[.?!])\s+/)) expect(sentence.split(' ').length, sentence).toBeLessThanOrEqual(22);
      }
    }
    const done = solveStage(createLightState());
    expect(lightPrompt(done)).toBe(LIGHT_GUIDES.flower.found);
  });

  it('keeps the answer in view until the child goes on', () => {
    for (const { stage, step, index } of every) {
      if (step.kind !== 'choice') continue;
      const answered = run(at(stage, index), { type: 'choose', option: step.correct });
      expect(answered.settled, step.id).toBe(true);
      expect(run(answered, { type: 'choose', option: step.options.at(-1)!.id }), 'one answer is enough').toBe(answered);
      const view = lightView(answered);
      expect(view.choices.map(({ state }) => state).filter(Boolean)).toEqual(['good']);
      expect(view.host.said).toBe(true);
      expect(currentStep(goOn(answered))).toBe(LIGHT_STEPS[stage][index + 1] ?? null);
    }
  });

  it('gives the shared layout everything for every step', () => {
    for (const { stage, step, index } of every) {
      const view = lightView(at(stage, index));
      expect(view.question).toBe(LIGHT_GUIDES[stage].question);
      expect(view.instruction.length).toBeGreaterThan(10);
      expect(HEADINGS[step.id], step.id).toBeDefined();
      expect(view.turn.length, view.turn).toBeLessThanOrEqual(26);
      expect(view.choices.map(({ label }) => label)).toEqual(step.kind === 'choice' ? step.options.map(({ label }) => label) : step.kind === 'do' ? step.buttons.map(({ label }) => label) : []);
      expect(view.next?.on, `${step.id} next`).toBe(step.kind === 'watch');
    }
    expect(lightView(solveStage(at('mission')))).toMatchObject({ kind: 'end', next: undefined });
  });

  it('notes what each try showed, and only once there is something to note', () => {
    expect(lightView(createLightState()).notes).toBeNull();
    const sheets = at('flower');
    expect(lightView(sheets).notes).toBeNull();
    const one = lightView(run(sheets, { type: 'reach', step: 'cast-shadows', goal: 'leaf' })).notes!;
    expect(one.rows.map(({ values }) => values.length)).toEqual([0, 1, 0]);
    for (const { stage, step, index } of every) {
      if (step.kind !== 'do') continue;
      const { notes } = lightView(reachAll(at(stage, index)));
      if (stage === 'lake') expect(notes?.columns?.map(({ name }) => name)).toEqual(['In', 'Out']);
      else {
        const wanted = step.goals.flatMap(({ id }) => GOAL_NOTES[`${step.id}:${id}`] ?? []);
        expect(wanted.length, step.id).toBeGreaterThan(0);
        expect(notes?.rows.flatMap(({ label, values }) => [label, ...values]), step.id).toEqual(expect.arrayContaining([...wanted]));
      }
    }
    const angles = lightView(at('lake', 1)).notes!;
    expect(angles.rows).toHaveLength(3);
    for (const { values } of angles.rows) expect(values[0], 'in and out are the same').toBe(values[1]);
  });
});

describe('what Pixi says fits what is on the page', () => {
  const at = (stage: LightState['stage'], progress: number, more: Partial<LightState> = {}): LightState => ({ ...createLightState(), stage, progress: { ...createLightState().progress, [stage]: progress }, ...more });
  it('has a pop-up at every moment: what to do, then how to go on', () => {
    for (const stage of LIGHT_STAGES) LIGHT_STEPS[stage].forEach((step, i) => {
      const [page, headset] = [false, true].map(inVr => lightGuide(at(stage, i), inVr, null));
      for (const { now, how } of [page!, headset!]) {
        expect(now.length, step.id).toBeGreaterThan(5);
        expect(now.length, now).toBeLessThanOrEqual(40);
        expect(how!.length, how).toBeLessThanOrEqual(46);
      }
      if (step.kind === 'watch') step.beats.forEach((_, beat) => { const { guide, next } = lightView(at(stage, i, { beat })); expect(guide.how, `${step.id} ${beat}`).toBe(`Then press ${next!.label}`); });
      else {
        const done = lightView(at(stage, i, { settled: true }));
        expect(done.guide.now, step.id).toContain(`Press ${done.next!.label}`);
        expect(done.guide.how, step.id).toMatch(/^Next: |^That was the last/);
      }
      if (step.kind !== 'do') expect(LOOKING[step.id], step.id).toBeDefined();
      else expect(Object.keys(DOING).some(key => key.startsWith(`${step.id}:`)), step.id).toBe(true);
    });
    expect(lightView(at('flower', LIGHT_STEPS.flower.length)).guide).toEqual({ now: 'Stop finished! Press Go on', how: 'Next: Bounce Light Off the Lake' });
  });
  it('says take, then bring, then what to look for, in words for a page and for a headset', () => {
    const start = at('flower', 0);
    const say = (act: 'take' | 'bring' | 'aim', inVr = false) => lightGuide(start, inVr, { step: 'cast-shadows', id: 'clear', act }).now;
    expect([say('take'), say('bring'), say('aim'), say('take', true)]).toEqual(['Drag the clear sheet into the ring', 'Hold it in the ring', 'Look at the shadow on the board', 'Pick up the clear sheet']);
    expect(lightGuide(start, false, null).how).toBe('1 of 3. Or use the buttons');
    for (const words of Object.values(DOING)) for (const one of Object.values(words).flat()) expect(one.length, one).toBeLessThanOrEqual(40);
  });
  it('counts the lamps of the mission instead of five parts', () => {
    const lamp = lightView(at('mission', 1));
    expect([lamp.phases.length, lamp.phase]).toEqual([3, 1]);
  });
});
