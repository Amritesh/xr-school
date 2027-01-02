import { existsSync, readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { clipsOf } from '../../apps/web/lib/narrationScript';
import { createAutoplay, readingSeconds } from '../../apps/web/lib/lesson/autoplay';
import type { LessonAction } from '../../apps/web/lib/lesson/lessonRules';
import { evidenceWords, isTested, LOOK, playingNow, spotIdFor, TESTED, FLOAT_STAGES, FLOAT_STEPS, FLOAT_TITLES, floatPrompt, PAUSE, RULES, SCIENCE_WORDS, WELL_DONE, type FloatStage, type FloatState } from '../../apps/web/lib/float/floatLesson';
import { linesAfter, linesNow, floatScript } from '../../apps/web/lib/float/floatNarration';
import { AIMS, DOING, GOAL_NOTES, HEADINGS, LOOKING, floatGuide, floatView } from '../../apps/web/lib/float/floatView';

const { create, current, reduce, complete, canShowMe } = RULES;
const run = (state: FloatState, ...actions: LessonAction[]) => actions.reduce(reduce, state);
const reachAll = (state: FloatState): FloatState => { const step = current(state)!; return step.kind === 'do' ? run(state, ...step.goals.map(({ id }) => ({ type: 'reach', step: step.id, goal: id }) as const)) : state; };
const goOn = (state: FloatState) => (state.settled ? run(state, { type: 'next-beat' }) : state);
function solve(state: FloatState): FloatState {
  const step = current(state)!;
  if (step.kind === 'choice') return goOn(run(state, { type: 'choose', option: step.correct }));
  if (step.kind === 'watch') return run(state, ...step.beats.map(() => ({ type: 'next-beat' }) as const));
  return goOn(reachAll(state));
}
const solveStage = (state: FloatState): FloatState => { let next = state; while (current(next) && next.stage === state.stage) next = solve(next); return next; };
function at(stage: FloatStage, step = 0): FloatState {
  let state = create();
  while (state.stage !== stage) state = solveStage(state);
  for (let i = 0; i < step; i += 1) state = solve(state);
  return state;
}
const every = FLOAT_STAGES.flatMap(stage => FLOAT_STEPS[stage].map((step, index) => ({ stage, step, index, id: step.id })));

describe('float or sink lesson', () => {
  it('can be finished from start to end, in order', () => {
    let state = create();
    // One part leads straight into the next.
    for (const stage of FLOAT_STAGES) {
      expect(state.stage).toBe(stage);
      state = solveStage(state);
    }
    expect(complete(state)).toBe(true);
    expect(state.evidence).toEqual(every.flatMap(({ step }) => step.evidence ?? []));
    for (const stage of FLOAT_STAGES) expect(evidenceWords(FLOAT_STEPS[stage].flatMap(({ evidence }) => evidence ?? [])).length, `${stage} leaves something found`).toBeGreaterThan(0);
  });

  it('has four parts: a welcome that plays by itself, the explanation, things to test by hand, three questions, and quick notes', () => {
    expect(FLOAT_STAGES).toEqual(['intro', 'explain', 'activity', 'notes']);
    const kinds = (stage: FloatStage) => FLOAT_STEPS[stage].map(({ kind }) => kind);
    // Nothing is asked before it has been shown.
    for (const stage of ['intro', 'explain', 'notes'] as const) expect(new Set(kinds(stage)), stage).toEqual(new Set(['watch']));
    const job = kinds('activity');
    expect(job.filter(kind => kind === 'do')).toHaveLength(5);
    expect(job.slice(-3)).toEqual(['choice', 'choice', 'choice']);
    expect(job.slice(0, -3)).not.toContain('choice');
    const [notes] = FLOAT_STEPS.notes;
    expect(notes!.kind === 'watch' && notes!.beats.length).toBe(4);
  });

  it('opens with a minute that plays by itself: what floating and sinking are, a heavy log, and what comes next', () => {
    const told: string[] = [];
    let state = create();
    let time = 0;
    const autoplay = createAutoplay(PAUSE);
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
    expect(told.join(' ')).toMatch(/We say they float.*We say they sink.*heavy things always sink.*it floats!.*it sinks.*test things yourself/);
  });

  it('waits for the voice and for a pause, and never stops before there is something to do', () => {
    const autoplay = createAutoplay();
    const part = { key: 'a', words: 'One two three four.', hold: 0 };
    const seconds = (count: number, talking: boolean) => { let went = 0; for (let i = 0; i < count * 10; i += 1) if (autoplay.update(0.1, { ...part, talking, silent: false })) went += 1; return went; };
    expect(seconds(3, true)).toBe(0);
    expect(seconds(1, false)).toBe(1);
    expect(autoplay.update(9, null), 'paused').toBe(false);
    expect(seconds(readingSeconds(part.words) * 1.25 + 2.2, true), 'a voice that never ends').toBe(1);
    let state = create();
    while (current(state)!.kind === 'watch') { expect(RULES.playing(state), `${current(state)!.id} ${state.beat}`).not.toBeNull(); state = run(state, { type: 'next-beat' }); }
    expect(current(state)!.id, 'the first time it waits for the child').toBe('melon');
  });

  it('leaves the same pause after every line, long or short', () => {
    const pauses = new Set<string>();
    for (const { step } of every) if (step.kind === 'watch') for (const [beat, words] of step.beats.entries()) {
      expect(step.holds, `${step.id}: a fixed time would make the pause uneven`).toBeUndefined();
      const spoken = statSync(`apps/web/public/narration/${[...clipsOf([words]).keys()][0]}.mp3`).size / 8000;
      const autoplay = createAutoplay(PAUSE);
      let time = 0;
      while (!autoplay.update(0.05, { key: `${step.id} ${beat}`, words, hold: 0, talking: time < spoken, silent: false })) time += 0.05;
      expect(time - spoken, words).toBeLessThan(PAUSE + 0.2);
      expect(time - spoken, words).toBeGreaterThan(PAUSE - 0.1);
      pauses.add((Math.round((time - spoken) * 5) / 5).toFixed(1));
    }
    expect(pauses.size).toBeLessThanOrEqual(2);
  });

  it('opens with Pause, and Play once paused', () => {
    const first = floatView(create());
    expect([first.plays, first.choices.map(({ label }) => label)]).toEqual([true, ['Pause']]);
    expect(floatView(create(), false, null, true)).toMatchObject({ plays: false, choices: [{ label: 'Play' }] });
  });

  it('gives the reason before any test: the same size of water, the push, and the air inside', () => {
    const told = FLOAT_STEPS.explain.flatMap(step => (step.kind === 'watch' ? step.beats : [])).join(' ');
    for (const word of ['lighter than the same size of water', 'heavier than the same size of water', 'Water pushes up', 'There is air inside']) expect(told).toContain(word);
  });

  it('asks for a guess before every test, takes either guess, and never calls one wrong', () => {
    const tests = Object.keys(TESTED);
    expect(Object.values(TESTED).filter(end => end === 'float')).toHaveLength(2);
    for (const id of tests) {
      const state = at('activity', FLOAT_STEPS.activity.findIndex(step => step.id === id));
      expect(floatView(state).choices.map(({ label }) => label)).toEqual(['Float', 'Sink']);
      const guessed = run(state, { type: 'reach', step: id, goal: 'guess' });
      expect([guessed.settled, guessed.notice?.tone !== 'error']).toEqual([false, true]);
      expect(floatView(guessed).choices.map(({ label }) => label)).toEqual(['Drop it']);
      for (const guess of ['float', 'sink'] as const) {
        const shown = floatView(reachAll(state), false, null, false, { [id]: guess });
        expect(shown.choices.some(choice => choice.state === 'bad')).toBe(false);
        expect(shown.choices.find(choice => choice.note)?.id).toBe(guess);
        expect(shown.guide.now, 'the guess stays on show').toMatch(new RegExp(`Your guess: ${guess}$`));
        expect(shown.choices.find(choice => choice.state === 'good')?.id).toBe(TESTED[id as keyof typeof TESTED]);
      }
    }
    expect([isTested('melon'), isTested('clay')]).toEqual([true, false]);
  });

  it('moves on by itself after a result has been heard and looked at', () => {
    const shown = reachAll(at('activity', 1));
    expect(playingNow(shown)).toMatchObject({ hold: LOOK, words: shown.notice!.text });
    expect(playingNow(at('activity', 1)), 'but waits while the child works').toBeNull();
  });

  it('takes the child to one place for each part', () => {
    expect(spotIdFor(create(), false)).toBe('opening');
    for (const { stage, index, step } of every) {
      const spot = spotIdFor(at(stage, index), true);
      if (step.kind === 'do') expect(spot, step.id).toBe('table');
      if (step.id === 'wood' || step.id === 'iron') expect(spot).toBe('balance');
    }
  });

  it('talks for at most six minutes on the way a child normally takes, and uses at most six science words', () => {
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
    expect(said.join(' ').split(/\s+/).length).toBeLessThanOrEqual(780);
    const clips = said.map(line => statSync(`apps/web/public/narration/${[...clipsOf([line]).keys()][0]}.mp3`).size / 8000);
    expect(clips.reduce((sum, seconds) => sum + seconds + PAUSE, 0), 'seconds of talking').toBeLessThanOrEqual(360);
    expect(SCIENCE_WORDS.length).toBeLessThanOrEqual(6);
    const script = floatScript().join(' ').toLowerCase();
    const explained = [...FLOAT_STEPS.intro, ...FLOAT_STEPS.explain, ...FLOAT_STEPS.activity].flatMap(step => (step.kind === 'watch' ? step.beats : [])).join(' ').toLowerCase();
    for (const word of SCIENCE_WORDS) expect(explained, 'every science word is explained').toContain(word);
    expect(script, 'and no other ones are used').not.toMatch(/density|dense|buoyan|upthrust|volume|displace|archimedes|gravity|mass|material|pixi/);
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
      expect(floatView(answered).choices.map(choice => choice.state).filter(Boolean)).toEqual(['good']);
    }
    if (step.kind === 'do') {
      for (const hint of Object.keys(step.hints)) expect(run(state, { type: 'hint', hint }).notice?.tone, 'advice is never a mistake').toBe('info');
      const shown = reachAll(state);
      expect(shown.settled && shown.notice?.tone).toBe('success');
      expect(run(shown, { type: 'hint', hint: null }, { type: 'offer-help' }, { type: 'show-me' }), 'nothing disturbs the result').toBe(shown);
      expect(floatView(shown).next).toEqual({ label: 'Go on', on: true });
      expect(current(goOn(shown))).toBe(FLOAT_STEPS[stage][index + 1]);
    }
  });

  it('offers Show me only after a long try or two wrong answers', () => {
    const state = at('activity', 1);
    expect(canShowMe(state)).toBe(false);
    expect(run(state, { type: 'show-me' })).toBe(state);
    const shown = run(state, { type: 'offer-help' }, { type: 'show-me' });
    expect([shown.settled, shown.helped]).toEqual([true, ['activity']]);
    expect(canShowMe(run(at('activity', 7), { type: 'choose', option: 'yes' }, { type: 'choose', option: 'yes' }))).toBe(true);
  });

  it('goes back one step, shows the notes again, and restarts', () => {
    for (const stage of FLOAT_STAGES) for (let index = 1; index < FLOAT_STEPS[stage].length; index += 1) {
      const back = run(at(stage, index), { type: 'back' });
      expect(current(back)).toBe(FLOAT_STEPS[stage][index - 1]);
      expect(back.performed).not.toContain(FLOAT_STEPS[stage][index - 1]!.id);
    }
    // From the start of a part, back goes to the last step of the part before.
    const back = run(at('activity'), { type: 'back' });
    expect([back.stage, current(back)]).toEqual(['explain', FLOAT_STEPS.explain.at(-1)]);
    expect(solve(back)).toMatchObject({ stage: 'activity' });
    expect(run(create(), { type: 'back' })).toEqual(create());
    const end = solveStage(at('notes'));
    expect(current(run(end, { type: 'play-again' }))).toBe(FLOAT_STEPS.notes[0]);
    expect(run(at('activity', 1), { type: 'restart' })).toEqual(create());
  });
});

describe('the words', () => {
  it('are short enough for children, buttons and the headset boards', () => {
    for (const { step } of every) {
      const labels = step.kind === 'choice' ? step.options.map(({ label }) => label) : step.kind === 'do' ? step.buttons.map(({ label }) => label) : [];
      for (const label of labels) expect(label.length, label).toBeLessThanOrEqual(28);
      expect(labels.length).toBeLessThanOrEqual(3);
    }
    for (const text of floatScript()) {
      expect(text.length, text).toBeLessThanOrEqual(90);
      expect(text, 'plain punctuation').not.toMatch(/[—–]/);
      for (const sentence of text.split(/(?<=[.?!])\s+/)) expect(sentence.split(' ').length, sentence).toBeLessThanOrEqual(15);
    }
  });

  it('fill the shared layout at every step, with a pop-up at every moment', () => {
    for (const { stage, step, index } of every) {
      const state = at(stage, index);
      const view = floatView(state);
      expect(view.question).toBe(FLOAT_TITLES[stage]);
      expect(HEADINGS[step.id], step.id).toBeDefined();
      expect(view.turn.length, view.turn).toBeLessThanOrEqual(26);
      expect(view.phases[view.phase], step.id).toBeTruthy();
      expect(view.next?.on, `${step.id} next`).toBe(step.kind === 'watch');
      for (const inVr of [false, true]) {
        const { now, how } = floatGuide(state, inVr, null);
        expect(now.length, step.id).toBeGreaterThan(5);
        expect(now.length, now).toBeLessThanOrEqual(40);
        expect(how!.length, how).toBeLessThanOrEqual(46);
      }
      if (step.kind === 'do') expect(Object.keys(DOING).some(key => key.startsWith(`${step.id}:`)), step.id).toBe(true);
      else if (step.kind === 'choice') expect(LOOKING[step.id], step.id).toBeDefined();
    }
    for (const words of Object.values(DOING)) for (const one of Object.values(words).flat()) expect(one.length, one).toBeLessThanOrEqual(40);
    expect(floatView(solveStage(at('notes')))).toMatchObject({ kind: 'end', next: undefined });
    expect(floatPrompt(solveStage(at('notes')))).toBe(WELL_DONE);
  });

  it('note what each try showed, and only once there is something to note', () => {
    expect(floatView(create()).notes).toBeNull();
    for (const key of Object.keys(GOAL_NOTES)) expect(every.find(({ id }) => id === key)?.step.kind, key).toBe('do');
    for (const { stage, step, index } of every.filter(({ step: { kind } }) => kind === 'do')) {
      const wanted = GOAL_NOTES[step.id] ?? [];
      if (wanted.length > 0) expect(floatView(reachAll(at(stage, index))).notes?.rows.flatMap(({ label, values }) => [label, ...values]), step.id).toEqual(expect.arrayContaining([...wanted]));
    }
  });

  it('that are said are all in the script and in the subtitle file of this chapter', () => {
    const script = floatScript();
    const said = new Set<string>();
    let state = create();
    const note = (next: FloatState) => { for (const line of linesAfter(state, next)) said.add(line); state = next; };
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
    const srt = readFileSync(resolve(process.cwd(), 'narration/float-or-sink.srt'), 'utf8').replace(/\r/g, '');
    const written = srt.trim().split(/\n\n+/).map(block => block.split('\n').slice(2).join(' '));
    expect(script.filter(line => !written.includes(line))).toEqual([]);
  });
});

it('every step by hand asks a short question of its own, and never repeats what to do', () => {
  const steps = FLOAT_STAGES.flatMap(stage => FLOAT_STEPS[stage]).filter(({ kind }) => kind === 'do');
  expect(Object.keys(AIMS).sort()).toEqual(steps.map(({ id }) => id).sort());
  for (const aim of Object.values(AIMS)) { expect(aim).toMatch(/\?$/); expect(aim.length, aim).toBeLessThanOrEqual(44); expect(aim).not.toMatch(/drag|hold|pick up/i); }
});

describe('one voice', () => {
  it('tells every part as a whole idea, not in single words', () => {
    for (const { step } of every) if (step.kind === 'watch') for (const beat of step.beats) expect(beat.split(' ').length, beat).toBeGreaterThanOrEqual(11);
  });
  it('has a clip in the school voice for every line, so no computer voice ever steps in', () => {
    for (const [key, line] of clipsOf(floatScript())) {
      const path = `apps/web/public/narration/${key}.mp3`;
      expect(existsSync(path), line).toBe(true);
      expect(statSync(path).size, line).toBeGreaterThan(4000);
    }
  });
});
