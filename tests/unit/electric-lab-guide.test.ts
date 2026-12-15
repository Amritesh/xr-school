import { describe, expect, it } from 'vitest';
import {
  ELECTRIC_SCENES,
  createElectricState,
  reduceElectric,
  showMeScript,
  type ElectricAction,
  type ElectricSceneId,
  type ElectricState,
} from '../../apps/web/lib/electricLabLesson';
import { ELECTRIC_CHAPTER_HREF, ELECTRIC_LAB_HREF, STATION_NAMES, buildCoach, coachHint, guideFor, sentence, torchCoach } from '../../apps/web/lib/electricLabGuide';

const apply = (state: ElectricState, ...actions: ElectricAction[]) => actions.reduce(reduceElectric, state);
function at(scene: ElectricSceneId) {
  let state = createElectricState();
  while (state.scene !== scene) state = apply(state, ...showMeScript(state), { type: 'continue' });
  return state;
}

describe('electric lab guide', () => {
  it('names the lab page, the chapter and every station', () => {
    expect(ELECTRIC_LAB_HREF).toBe('/simulations/c6-ch12-a01-electricity-and-circuits');
    expect(ELECTRIC_CHAPTER_HREF).toBe('/simulations#chapter-cbse-c6-electricity-and-circuits');
    expect(Object.keys(STATION_NAMES)).toEqual([...ELECTRIC_SCENES]);
  });

  it('step labels per station', () => {
    const counts: Record<ElectricSceneId, number> = { current: 3, build: 3, materials: 4, torch: 3, uses: 2, safety: 4, quiz: 5 };
    for (const scene of ELECTRIC_SCENES) {
      const guide = guideFor(at(scene));
      expect(guide.steps, scene).toHaveLength(counts[scene]);
      for (const step of guide.steps) expect(step.label.length, scene).toBeGreaterThan(5);
      expect(guide.stepIndex).toBe(0);
      expect(guide.station).toBe(ELECTRIC_SCENES.indexOf(scene) + 1);
    }
  });

  it('the arrow points at the next unmet target', () => {
    expect(guideFor(createElectricState()).arrow).toEqual(['big-cell']);
    const traced = apply(createElectricState(), { type: 'toggle-big-cell' }, { type: 'trace', target: 'cell' });
    expect(guideFor(traced).arrow).toEqual(['big-lamp']);

    const build = at('build');
    expect(guideFor(build).arrow).toEqual(['part-battery', 'slot-battery']);
    const placed = apply(build, { type: 'place', part: 'battery' }, { type: 'place', part: 'switch' }, { type: 'place', part: 'bulb' });
    expect(guideFor(placed).arrow).toEqual(['wire-A-0', 'terminal-battery+']);
    const halfWired = apply(placed, { type: 'connect', wire: 'A', end: 0, terminal: 'battery+' });
    expect(guideFor(halfWired).arrow).toEqual(['wire-A-1', 'terminal-switchA']);

    const materials = at('materials');
    expect(guideFor(materials).arrow).toEqual(['tester']);
    expect(guideFor(apply(materials, { type: 'test-sample', sample: null })).arrow).toEqual(['sample-copper']);

    expect(guideFor(at('uses')).arrow).toEqual(['exhibit-lamp']);
  });

  it('a pending HUD question points at no target', () => {
    const finding = apply(at('torch'), { type: 'press-torch' });
    expect(guideFor(finding).next.kind).toBe('choose');
    expect(guideFor(finding).arrow).toBeNull();
    expect(guideFor(at('quiz')).arrow).toBeNull();
  });

  it('a finished station says continue, the finished chapter says finish', () => {
    const done = apply(at('build'), ...showMeScript(at('build')));
    expect(guideFor(done).next.kind).toBe('continue');
    expect(guideFor(done).stepIndex).toBe(3);
    let quiz = at('quiz');
    quiz = apply(quiz, ...[0, 1, 2, 0, 1].map(option => ({ type: 'answer', option }) as ElectricAction));
    expect(quiz.finished).toBe(true);
    expect(guideFor(quiz).next.kind).toBe('finish');
  });

  it('the headset hint line joins step and reason without a double full stop', () => {
    expect(coachHint({ say: 'Which part stopped the current? Tap it.', why: 'Look where the beads stop.' }))
      .toBe('Now: Which part stopped the current? Tap it. Look where the beads stop.');
    expect(coachHint({ say: 'Press the torch button', why: 'Watch the beads.' })).toBe('Now: Press the torch button. Watch the beads.');
  });

  it('a sentence gets a full stop only when it has none', () => {
    expect(sentence('Question 1 of 5: What is electric current?')).toBe('Question 1 of 5: What is electric current?');
    expect(sentence('Press Next')).toBe('Press Next.');
  });

  it('the quiz panel shows the question itself, not only its number', () => {
    expect(guideFor(at('quiz')).next.label).toBe('Question 1 of 5: What is electric current?');
  });

  it('offerShowMe mirrors the state', () => {
    const wrong: ElectricAction = { type: 'sort-sample', sample: 'copper', tray: 'insulator' };
    const state = apply(at('materials'), wrong, wrong);
    expect(state.offerShowMe).toBe(true);
    expect(guideFor(state).offerShowMe).toBe(true);
    expect(guideFor(at('materials')).offerShowMe).toBe(false);
  });
});

describe('station 2 build coach: one step at a time, with a reason', () => {
  const placed = () => apply(at('build'), { type: 'place', part: 'battery' }, { type: 'place', part: 'switch' }, { type: 'place', part: 'bulb' });

  it('starts with the parts, one by one, and says why each matters', () => {
    const coach = buildCoach(at('build'), null)!;
    expect(coach).toMatchObject({ say: 'Put the battery on the board', target: 'part-battery', action: { type: 'place', part: 'battery' } });
    expect(coach.why).toMatch(/push/);
  });

  it('then names a wire by colour and end number, and the post by its label', () => {
    const pick = buildCoach(placed(), null)!;
    expect(pick).toMatchObject({ say: 'Pick up the red wire at end 1', target: 'wire-A-0', pick: { wire: 'A', end: 0 } });
    const join = buildCoach(placed(), { wire: 'A', end: 0 })!;
    expect(join).toMatchObject({ say: 'Join it to the + post on the battery', target: 'terminal-battery+' });
    expect(join.action).toEqual({ type: 'connect', wire: 'A', end: 0, terminal: 'battery+' });
    expect(join.why.length).toBeGreaterThan(10);
  });

  it('a wire end picked out of order still goes to its own post', () => {
    expect(buildCoach(placed(), { wire: 'C', end: 1 })).toMatchObject({ target: 'terminal-battery-', say: 'Join it to the − post on the battery' });
  });

  it('a correct loop wired another way goes straight to the switch; closing, then opening', () => {
    const swapped = apply(placed(),
      { type: 'connect', wire: 'A', end: 0, terminal: 'switchA' }, { type: 'connect', wire: 'A', end: 1, terminal: 'battery+' },
      { type: 'connect', wire: 'B', end: 0, terminal: 'switchB' }, { type: 'connect', wire: 'B', end: 1, terminal: 'bulbA' },
      { type: 'connect', wire: 'C', end: 0, terminal: 'bulbB' }, { type: 'connect', wire: 'C', end: 1, terminal: 'battery-' });
    expect(buildCoach(swapped, null)).toMatchObject({ say: 'Close the switch', target: 'switch-lever', action: { type: 'toggle-switch' } });
    const lit = apply(swapped, { type: 'toggle-switch' });
    expect(buildCoach(lit, null)).toMatchObject({ say: 'Now open the switch', target: 'switch-lever' });
    expect(buildCoach(apply(lit, { type: 'toggle-switch' }), null)).toBeNull();
  });

  it('a short points at the wire end that skips the bulb', () => {
    const short = apply(placed(), { type: 'connect', wire: 'A', end: 0, terminal: 'battery+' }, { type: 'connect', wire: 'A', end: 1, terminal: 'battery-' });
    const coach = buildCoach(short, null)!;
    expect(coach.target).toBe('wire-A-1');
    expect(coach.why).toMatch(/skips the bulb/);
  });

  it('is only for station 2', () => {
    expect(buildCoach(createElectricState(), null)).toBeNull();
  });
});

describe('questions say what they are about', () => {
  it('a safety card question reads out the card and points at it', () => {
    const guide = guideFor(at('safety'));
    expect(guide.next.kind).toBe('choose');
    expect(guide.next.label).toBe('Card 1: Your hands are wet and you want to switch on a lamp. What is the safe thing to do?');
    expect(guide.arrow).toEqual(['safety-card-0']);
  });

  it('the next safety card is named once the first is answered', () => {
    const state = reduceElectric(at('safety'), { type: 'safety-choice', scenario: 0, option: 1 });
    const guide = guideFor(state);
    expect(guide.next.label).toMatch(/^Card 2: A cable is frayed/);
    expect(guide.arrow).toEqual(['safety-card-1']);
  });

  it('an exhibit question names the exhibit and points at it', () => {
    const state = reduceElectric(at('uses'), { type: 'toggle-exhibit', exhibit: 'fan' });
    const guide = guideFor(state);
    expect(guide.next.label).toBe('What does the current make the fan do? Pick one.');
    expect(guide.arrow).toEqual(['exhibit-fan']);
  });
});

describe('station 4 torch coach: one step at a time, with a reason', () => {
  it('station 4 is called Fix the torch', () => {
    expect(STATION_NAMES.torch).toBe('Fix the torch');
    expect(guideFor(at('torch')).steps.map(step => step.label)).toEqual([
      'Torch 1: find and fix the fault', 'Torch 2: find and fix the fault', 'Torch 3: find and fix the fault',
    ]);
  });

  it('the torch coach walks one round', () => {
    let state = at('torch');
    expect(torchCoach(state)).toEqual({
      say: 'Press the torch button', why: 'This torch will not light. Watch the beads when you press it.',
      target: 'torch-button', action: { type: 'press-torch' },
    });
    state = apply(state, { type: 'press-torch' });
    expect(torchCoach(state)).toEqual({
      say: 'Which part stopped the current? Tap it.', why: 'No beads move at all. Which part gives the push?', target: null, action: null,
    });
    state = apply(state, { type: 'inspect-part', part: 'cells' });
    expect(torchCoach(state)).toEqual({
      say: 'Put in a fresh cell', why: 'A flat cell has no push left, so no charge moves anywhere.',
      target: 'torch-cells', action: { type: 'fix-torch' },
    });
    state = apply(state, { type: 'fix-torch' });
    expect(torchCoach(state)).toEqual({
      say: 'Press the button again', why: 'Is the path complete now?', target: 'torch-button', action: { type: 'press-torch' },
    });
    state = apply(state, { type: 'press-torch' });
    expect(torchCoach(state)).toEqual({
      say: 'Next torch', why: 'The fresh cell pushes the charge round, so the bulb lights.', target: null, action: { type: 'next-torch' },
    });
    state = apply(state, { type: 'next-torch' });
    expect(torchCoach(state)?.why).toBe('Here is another torch that will not light.');
    state = apply(state, { type: 'press-torch' });
    expect(torchCoach(state)?.why).toBe('Look where the beads stop.');
    state = apply(state, { type: 'inspect-part', part: 'strip' });
    expect(torchCoach(state)).toMatchObject({
      say: 'Press the strip back', why: 'A gap breaks the path. Current needs a complete path, with no gaps.', target: 'torch-strip',
    });
  });

  it('round 3 fixes the bulb, and the coach is gone once the station is done', () => {
    let state = apply(at('torch'), ...showMeScript(at('torch')).slice(0, 10), { type: 'press-torch' }, { type: 'inspect-part', part: 'bulb' });
    expect(torchCoach(state)).toMatchObject({
      say: 'Fit a new bulb', why: 'The thin wire inside the bulb is broken, so the path breaks inside the bulb.', target: 'torch-bulb',
    });
    state = apply(state, { type: 'fix-torch' }, { type: 'press-torch' });
    expect(torchCoach(state)).toBeNull();
    expect(torchCoach(at('build'))).toBeNull();
  });

  it('two misses point the arrow at the faulty part', () => {
    let state = apply(at('torch'), ...showMeScript(at('torch')).slice(0, 5), { type: 'press-torch' });
    expect(guideFor(state).arrow).toBeNull();
    state = apply(state, { type: 'inspect-part', part: 'bulb' }, { type: 'inspect-part', part: 'cells' });
    expect(torchCoach(state)?.target).toBe('torch-strip');
    expect(guideFor(state).arrow).toEqual(['torch-strip']);
    expect(guideFor(state).next).toEqual({ kind: 'choose', label: 'Which part stopped the current? Tap it.' });
  });

  it('the arrow follows the coach outside the find step', () => {
    expect(guideFor(at('torch')).arrow).toEqual(['torch-button']);
    const lit = apply(at('torch'), ...showMeScript(at('torch')).slice(0, 4));
    expect(guideFor(lit).next).toEqual({ kind: 'choose', label: 'Next torch' });
    expect(guideFor(lit).arrow).toBeNull();
  });
});
