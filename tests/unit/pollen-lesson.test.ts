import { existsSync, readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { clipsOf } from '../../apps/web/lib/narrationScript';
import { createAutoplay, readingSeconds } from '../../apps/web/lib/lesson/autoplay';
import type { LessonAction } from '../../apps/web/lib/lesson/lessonRules';
import { evidenceWords, POLLEN_STAGES, POLLEN_STEPS, POLLEN_TITLES, pollenPrompt, RULES, SCIENCE_WORDS, WELL_DONE, type PollenStage, type PollenState } from '../../apps/web/lib/pollen/pollenLesson';
import { linesAfter, linesNow, pollenScript } from '../../apps/web/lib/pollen/pollenNarration';
import { AIMS, DOING, GOAL_NOTES, HEADINGS, LOOKING, pollenGuide, pollenView } from '../../apps/web/lib/pollen/pollenView';

const { create, current, reduce, complete, canShowMe } = RULES;
const run = (state: PollenState, ...actions: LessonAction[]) => actions.reduce(reduce, state);
const reachAll = (state: PollenState): PollenState => { const step = current(state)!; return step.kind === 'do' ? run(state, ...step.goals.map(({ id }) => ({ type: 'reach', step: step.id, goal: id }) as const)) : state; };
const goOn = (state: PollenState) => (state.settled ? run(state, { type: 'next-beat' }) : state);
function solve(state: PollenState): PollenState {
  const step = current(state)!;
  if (step.kind === 'choice') return goOn(run(state, { type: 'choose', option: step.correct }));
  if (step.kind === 'watch') return run(state, ...step.beats.map(() => ({ type: 'next-beat' }) as const));
  return goOn(reachAll(state));
}
const solveStage = (state: PollenState): PollenState => { let next = state; while (current(next) && next.stage === state.stage) next = solve(next); return next; };
function at(stage: PollenStage, step = 0): PollenState {
  let state = create();
  while (state.stage !== stage) state = solveStage(state);
  for (let i = 0; i < step; i += 1) state = solve(state);
  return state;
}
const every = POLLEN_STAGES.flatMap(stage => POLLEN_STEPS[stage].map((step, index) => ({ stage, step, index, id: step.id })));

describe('plant pollination lesson', () => {
  it('can be finished from start to end, in order', () => {
    let state = create();
    // One part leads straight into the next.
    for (const stage of POLLEN_STAGES) {
      expect(state.stage).toBe(stage);
      state = solveStage(state);
    }
    expect(complete(state)).toBe(true);
    expect(state.evidence).toEqual(every.flatMap(({ step }) => step.evidence ?? []));
    for (const stage of POLLEN_STAGES) expect(evidenceWords(POLLEN_STEPS[stage].flatMap(({ evidence }) => evidence ?? [])).length, `${stage} leaves something found`).toBeGreaterThan(0);
  });

  it('has four parts: a welcome that plays by itself, the explanation, one job by hand with three questions, and quick notes', () => {
    expect(POLLEN_STAGES).toEqual(['intro', 'explain', 'activity', 'notes']);
    const kinds = (stage: PollenStage) => POLLEN_STEPS[stage].map(({ kind }) => kind);
    // Nothing is asked before it has been shown.
    for (const stage of ['intro', 'explain', 'notes'] as const) expect(new Set(kinds(stage)), stage).toEqual(new Set(['watch']));
    const job = kinds('activity');
    expect(job.filter(kind => kind === 'do')).toHaveLength(2);
    expect(job.slice(-3)).toEqual(['choice', 'choice', 'choice']);
    expect(job.slice(0, -3)).not.toContain('choice');
    const [notes] = POLLEN_STEPS.notes;
    expect(notes!.kind === 'watch' && notes!.beats.length).toBe(4);
  });

  it('opens with a minute that plays by itself: the name, the cycle, and what the child will do', () => {
    const told: string[] = [];
    let state = create();
    let time = 0;
    const autoplay = createAutoplay();
    // With the sound off every line stays long enough to be read, and nothing has to be pressed.
    while (state.stage === 'intro') {
      const now = RULES.playing(state)!;
      expect(now, current(state)!.id).not.toBeNull();
      if (told.at(-1) !== now.words) told.push(now.words);
      time += 0.1;
      if (autoplay.update(0.1, { ...now, talking: false, silent: true })) state = run(state, { type: 'next-beat' });
      expect(time).toBeLessThan(90);
    }
    expect(time).toBeGreaterThan(40);
    expect(told.join(' ')).toMatch(/how a flower becomes a fruit.*Seeds grow.*new seeds again.*You will be the bee/);
  });

  it('waits for the voice, for a pause, and for the child at the end of each explanation', () => {
    const autoplay = createAutoplay();
    const part = { key: 'a', words: 'One two three four.', hold: 0 };
    const seconds = (count: number, talking: boolean) => { let went = 0; for (let i = 0; i < count * 10; i += 1) if (autoplay.update(0.1, { ...part, talking, silent: false })) went += 1; return went; };
    expect(seconds(3, true)).toBe(0);
    expect(seconds(1, false)).toBe(1);
    expect(autoplay.update(9, null), 'paused').toBe(false);
    expect(seconds(readingSeconds(part.words) * 1.25 + 2.2, true), 'a voice that never ends').toBe(1);
    for (const [index, step] of POLLEN_STEPS.explain.entries()) {
      let state = at('explain', index);
      if (step.kind !== 'watch') continue;
      for (let beat = 1; beat < step.beats.length; beat += 1) { expect(RULES.playing(state), step.id).not.toBeNull(); state = run(state, { type: 'next-beat' }); }
      expect(RULES.playing(state), `${step.id} ends with the child`).toBeNull();
      expect(pollenView(state).next?.label).toBe('Go on');
    }
    const first = pollenView(create());
    expect([first.plays, first.choices.map(({ label }) => label)]).toEqual([true, ['Pause']]);
    expect(pollenView(create(), false, null, true)).toMatchObject({ plays: false, choices: [{ label: 'Play' }] });
  });

  it('teaches pollen transfer, pollination, fertilisation, seeds and fruit, and the growth cycle', () => {
    const told = POLLEN_STEPS.explain.flatMap(step => (step.kind === 'watch' ? step.beats : [])).join(' ');
    for (const word of ['from the anther to the stigma', 'called pollination', 'called fertilisation', 'becomes a seed', 'becomes a fruit', 'This is self-pollination', 'This is cross-pollination', 'a root grows down', 'a small shoot grows up', 'a new plant', 'new seeds again']) expect(told).toContain(word);
  });

  it('says at most 410 words on the way a child normally takes, and at most six science words', () => {
    let state = create();
    const said = linesNow(state);
    const go = (action: LessonAction) => { const next = run(state, action); said.push(...linesAfter(state, next)); state = next; };
    while (!complete(state)) {
      const step = current(state)!;
      if (step.kind === 'watch' || state.settled) go({ type: 'next-beat' });
      else if (step.kind === 'choice') go({ type: 'choose', option: step.correct });
      else for (const { id } of step.goals) go({ type: 'reach', step: step.id, goal: id });
    }
    expect(said.at(-1)).toBe(WELL_DONE);
    expect(said.join(' ').split(/\s+/).length).toBeLessThanOrEqual(410);
    expect(SCIENCE_WORDS.length).toBeLessThanOrEqual(6);
    const script = pollenScript().join(' ').toLowerCase();
    const explained = POLLEN_STEPS.explain.flatMap(step => (step.kind === 'watch' ? step.beats : [])).join(' ').toLowerCase();
    for (const word of SCIENCE_WORDS) expect(explained, 'every science word is explained').toContain(word);
    expect(script, 'and no other ones are used').not.toMatch(/ovule|nectar|stamen|pistil|\bstyle\b|filament|gamete|zygote|embryo|\bmale\b|female|maize|tassel/);
  });

  it.each(every)('$id: only its own goals or answers count', ({ stage, step, index }) => {
    const state = at(stage, index);
    expect(current(state)).toBe(step);
    expect(run(state, { type: 'reach', step: 'elsewhere', goal: 'x' })).toBe(state);
    expect(run(state, { type: 'reach', step: step.id, goal: 'nonsense' })).toBe(state);
    expect(run(state, { type: 'choose', option: 'nonsense' })).toBe(state);
    if (step.kind === 'choice') {
      expect(step.options.map(({ id }) => id)).toContain(step.correct);
      for (const { id, reply } of step.options.filter(option => option.id !== step.correct)) {
        const wrong = run(state, { type: 'choose', option: id });
        expect(current(wrong)).toBe(step);
        expect(wrong.notice).toEqual({ text: reply, tone: 'error' });
        expect(wrong.evidence).toEqual(state.evidence);
      }
      const answered = run(state, { type: 'choose', option: step.correct });
      expect(answered.settled, 'the answer waits to be read').toBe(true);
      expect(pollenView(answered).choices.map(choice => choice.state).filter(Boolean)).toEqual(['good']);
    }
    if (step.kind === 'do') {
      for (const hint of Object.keys(step.hints)) expect(run(state, { type: 'hint', hint }).notice?.tone, 'advice is never a mistake').toBe('info');
      const shown = reachAll(state);
      expect(shown.settled && shown.notice?.tone).toBe('success');
      expect(run(shown, { type: 'hint', hint: null }, { type: 'offer-help' }, { type: 'show-me' }), 'nothing disturbs the result').toBe(shown);
      expect(pollenView(shown).next).toEqual({ label: 'Go on', on: true });
      expect(current(goOn(shown))).toBe(POLLEN_STEPS[stage][index + 1]);
    }
  });

  it('offers Show me only after a long try or two wrong answers', () => {
    const state = at('activity', 1);
    expect(canShowMe(state)).toBe(false);
    expect(run(state, { type: 'show-me' })).toBe(state);
    const shown = run(state, { type: 'offer-help' }, { type: 'show-me' });
    expect([shown.settled, shown.helped]).toEqual([true, ['activity']]);
    expect(canShowMe(run(at('activity', 4), { type: 'choose', option: 'leaf' }, { type: 'choose', option: 'leaf' }))).toBe(true);
  });

  it('goes back one step, shows the notes again, and restarts', () => {
    for (const stage of POLLEN_STAGES) for (let index = 1; index < POLLEN_STEPS[stage].length; index += 1) {
      const back = run(at(stage, index), { type: 'back' });
      expect(current(back)).toBe(POLLEN_STEPS[stage][index - 1]);
      expect(back.performed).not.toContain(POLLEN_STEPS[stage][index - 1]!.id);
    }
    // From the start of a part, back goes to the last step of the part before.
    const back = run(at('activity'), { type: 'back' });
    expect([back.stage, current(back)]).toEqual(['explain', POLLEN_STEPS.explain.at(-1)]);
    expect(solve(back)).toMatchObject({ stage: 'activity' });
    expect(run(create(), { type: 'back' })).toEqual(create());
    const end = solveStage(at('notes'));
    expect(current(run(end, { type: 'play-again' }))).toBe(POLLEN_STEPS.notes[0]);
    expect(run(at('activity', 1), { type: 'restart' })).toEqual(create());
  });
});

describe('the words', () => {
  it('are short enough for children, buttons and the headset boards', () => {
    for (const { step } of every) {
      const labels = step.kind === 'choice' ? step.options.map(({ label }) => label) : step.kind === 'do' ? step.buttons.map(({ label }) => label) : [];
      for (const label of labels) expect(label.length, label).toBeLessThanOrEqual(28);
      expect(labels.length).toBeLessThanOrEqual(4);
    }
    for (const text of pollenScript()) {
      expect(text.length, text).toBeLessThanOrEqual(80);
      expect(text, 'plain punctuation').not.toMatch(/[—–]/);
      for (const sentence of text.split(/(?<=[.?!])\s+/)) expect(sentence.split(' ').length, sentence).toBeLessThanOrEqual(10);
    }
  });

  it('fill the shared layout at every step, with a pop-up at every moment', () => {
    for (const { stage, step, index } of every) {
      const state = at(stage, index);
      const view = pollenView(state);
      expect(view.question).toBe(POLLEN_TITLES[stage]);
      expect(HEADINGS[step.id], step.id).toBeDefined();
      expect(view.turn.length, view.turn).toBeLessThanOrEqual(26);
      expect(view.phases[view.phase], step.id).toBeTruthy();
      expect(view.next?.on, `${step.id} next`).toBe(step.kind === 'watch');
      for (const inVr of [false, true]) {
        const { now, how } = pollenGuide(state, inVr, null);
        expect(now.length, step.id).toBeGreaterThan(5);
        expect(now.length, now).toBeLessThanOrEqual(40);
        expect(how!.length, how).toBeLessThanOrEqual(46);
      }
      if (step.kind === 'do') expect(Object.keys(DOING).some(key => key.startsWith(`${step.id}:`)), step.id).toBe(true);
      else if (step.kind === 'choice') expect(LOOKING[step.id], step.id).toBeDefined();
    }
    for (const words of Object.values(DOING)) for (const one of Object.values(words).flat()) expect(one.length, one).toBeLessThanOrEqual(40);
    expect(pollenView(solveStage(at('notes')))).toMatchObject({ kind: 'end', next: undefined });
    expect(pollenPrompt(solveStage(at('notes')))).toBe(WELL_DONE);
  });

  it('note what each try showed, and only once there is something to note', () => {
    expect(pollenView(create()).notes).toBeNull();
    for (const key of Object.keys(GOAL_NOTES)) {
      const [step, goal] = key.split(':');
      const found = every.find(({ id }) => id === step)!.step;
      expect(found.kind === 'do' && found.goals.some(({ id }) => id === goal), key).toBe(true);
    }
    for (const { stage, step, index } of every.filter(({ step: { kind } }) => kind === 'do')) {
      const wanted = step.kind === 'do' ? step.goals.flatMap(({ id }) => GOAL_NOTES[`${step.id}:${id}`] ?? []) : [];
      if (wanted.length > 0) expect(pollenView(reachAll(at(stage, index))).notes?.rows.flatMap(({ label, values }) => [label, ...values]), step.id).toEqual(expect.arrayContaining([...wanted]));
    }
  });

  it('that Pixi says are all in the script and in the subtitle file of this chapter', () => {
    const script = pollenScript();
    const said = new Set<string>();
    let state = create();
    const note = (next: PollenState) => { for (const line of linesAfter(state, next)) said.add(line); state = next; };
    for (const line of linesNow(state)) said.add(line);
    while (!complete(state)) {
      const step = current(state)!;
      if (step.kind === 'watch' || state.settled) note(run(state, { type: 'next-beat' }));
      else if (step.kind === 'choice') for (const { id } of [...step.options].sort((a, b) => Number(a.id === step.correct) - Number(b.id === step.correct))) note(run(state, { type: 'choose', option: id }));
      else {
        for (const hint of Object.keys(step.hints)) note(run(state, { type: 'hint', hint }));
        for (const { id } of step.goals) note(run(state, { type: 'reach', step: step.id, goal: id }));
      }
    }
    expect([...said].filter(line => !script.includes(line))).toEqual([]);
    const srt = readFileSync(resolve(process.cwd(), 'narration/plant-pollination.srt'), 'utf8').replace(/\r/g, '');
    const written = srt.trim().split(/\n\n+/).map(block => block.split('\n').slice(2).join(' '));
    expect(script.filter(line => !written.includes(line))).toEqual([]);
  });
});

it('every step by hand asks a short question of its own, and never repeats what to do', () => {
  const steps = POLLEN_STAGES.flatMap(stage => POLLEN_STEPS[stage]).filter(({ kind }) => kind === 'do');
  expect(Object.keys(AIMS).sort()).toEqual(steps.map(({ id }) => id).sort());
  for (const aim of Object.values(AIMS)) { expect(aim).toMatch(/\?$/); expect(aim.length, aim).toBeLessThanOrEqual(44); expect(aim).not.toMatch(/drag|hold|pick up/i); }
});

describe('one voice', () => {
  it('has a clip in the school voice for every line, so no computer voice ever steps in', () => {
    for (const [key, line] of clipsOf(pollenScript())) {
      const path = `apps/web/public/narration/${key}.mp3`;
      expect(existsSync(path), line).toBe(true);
      expect(statSync(path).size, line).toBeGreaterThan(4000);
    }
  });
});
