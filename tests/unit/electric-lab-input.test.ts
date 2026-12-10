import { describe, expect, it } from 'vitest';
import {
  ELECTRIC_SCENES,
  QUIZ,
  SAFETY_SCENARIOS,
  createElectricState,
  reduceElectric,
  showMeScript,
  stageComplete,
  type ElectricAction,
  type ElectricSceneId,
  type ElectricState,
} from '../../apps/web/lib/electricLabLesson';
import { actionForTarget, choicesFor, dropResult, hudChoicesFor, keyboardOrder } from '../../apps/web/lib/electricLabInput';
import { SNAP_RADIUS, targetsFor, type ElectricTargetId } from '../../apps/web/lib/electricLabScene';

const apply = (state: ElectricState, ...actions: ElectricAction[]) => actions.reduce(reduceElectric, state);
function at(scene: ElectricSceneId) {
  let state = createElectricState();
  while (state.scene !== scene) state = apply(state, ...showMeScript(state), { type: 'continue' });
  return state;
}

/** The viewer's select paths: they all end in actionForTarget with the picked id. */
const PATHS = {
  mouse: (id: ElectricTargetId, state: ElectricState) => actionForTarget(id, state),
  touch: (id: ElectricTargetId, state: ElectricState) => actionForTarget(id, state),
  keyboard: (id: ElectricTargetId, state: ElectricState) => (keyboardOrder(state).includes(id) ? actionForTarget(id, state) : null),
  quest: (id: ElectricTargetId, state: ElectricState) => actionForTarget(id, state),
};

const ANSWER_TYPES = new Set(['answer', 'safety-choice', 'answer-length', 'predict-dimmest', 'match-effect']);

describe('electric lab input', () => {
  it('mouse, touch, keyboard and Quest select produce the same action for every target', () => {
    for (const scene of ELECTRIC_SCENES) {
      const state = at(scene);
      for (const id of targetsFor(scene)) {
        const action = PATHS.mouse(id, state);
        if (action === null) continue;
        for (const [name, path] of Object.entries(PATHS)) expect(path(id, state), `${scene} ${id} ${name}`).toEqual(action);
      }
    }
  });

  it('maps targets to the lesson action they stand for', () => {
    expect(actionForTarget('big-cell', createElectricState())).toEqual({ type: 'toggle-big-cell' });
    const build = at('build');
    expect(actionForTarget('part-switch', build)).toEqual({ type: 'place', part: 'switch' });
    expect(actionForTarget('slot-bulb', build)).toEqual({ type: 'place', part: 'bulb' });
    expect(actionForTarget('switch-lever', apply(build, { type: 'place', part: 'switch' }))).toEqual({ type: 'toggle-switch' });
    expect(actionForTarget('sample-rubber', at('materials'))).toEqual({ type: 'test-sample', sample: 'rubber' });
    expect(actionForTarget('tester', at('materials'))).toEqual({ type: 'test-sample', sample: null });
    expect(actionForTarget('torch-button', at('torch'))).toEqual({ type: 'press-torch' });
    expect(actionForTarget('exhibit-fan', at('uses'))).toEqual({ type: 'toggle-exhibit', exhibit: 'fan' });
    expect(actionForTarget('safety-card-3', at('safety'))).toEqual({ type: 'open-card', scenario: 3 });
    // Targets of other stations do nothing.
    expect(actionForTarget('exhibit-fan', build)).toBeNull();
  });

  it('station 1: the cell switches on first, then the same cell and the lamp trace the loop', () => {
    let state = createElectricState();
    state = apply(state, actionForTarget('big-cell', state)!);
    expect(state.evidence).toContain('current-observed');
    for (const id of ['big-cell', 'big-lamp', 'big-cell'] as const) state = apply(state, actionForTarget(id, state)!);
    expect(state.evidence).toContain('path-traced');
    expect(state.current.on).toBe(true);
  });

  it('a tray takes the sample that is in the tester', () => {
    const state = apply(at('materials'), { type: 'test-sample', sample: 'steel' });
    expect(actionForTarget('tray-conductor', state)).toEqual({ type: 'sort-sample', sample: 'steel', tray: 'conductor' });
    expect(actionForTarget('tray-conductor', apply(state, { type: 'test-sample', sample: null }))).toBeNull();
  });

  it('drop beyond the radius returns \'return\'', () => {
    expect(dropResult('part', null, 'battery')).toBe('return');
    expect(dropResult('part', { id: 'slot-battery', distance: SNAP_RADIUS.part * 0.5 }, 'battery')).toEqual({ type: 'place', part: 'battery' });
    // A part only goes into its own slot.
    expect(dropResult('part', { id: 'slot-switch', distance: 0.01 }, 'battery')).toBe('return');
    expect(dropResult('part', { id: 'slot-switch', distance: SNAP_RADIUS.part + 0.01 }, 'switch')).toBe('return');
    expect(dropResult('wireEnd', { id: 'terminal-bulbA', distance: 0.02 }, { wire: 'B', end: 1 }))
      .toEqual({ type: 'connect', wire: 'B', end: 1, terminal: 'bulbA' });
    // A wire end let go away from any post comes off and lies loose.
    expect(dropResult('wireEnd', null, { wire: 'B', end: 1 })).toEqual({ type: 'connect', wire: 'B', end: 1, terminal: null });
    expect(dropResult('wireEnd', { id: 'terminal-bulbA', distance: SNAP_RADIUS.wireEnd + 0.01 }, { wire: 'B', end: 1 }))
      .toEqual({ type: 'connect', wire: 'B', end: 1, terminal: null });
    expect(dropResult('wireEnd', null)).toBe('return');
  });

  it('torch taps act only in their phase', () => {
    const press = at('torch');
    const find = apply(press, { type: 'press-torch' });
    const fix = apply(find, { type: 'inspect-part', part: 'cells' });
    const retest = apply(fix, { type: 'fix-torch' });
    const lit = apply(retest, { type: 'press-torch' });
    const table: [ElectricState, ElectricTargetId, ElectricAction | null][] = [
      [press, 'torch-button', { type: 'press-torch' }], [press, 'torch-cells', null], [press, 'torch-bulb', null],
      [find, 'torch-button', { type: 'inspect-part', part: 'button' }], [find, 'torch-cells', { type: 'inspect-part', part: 'cells' }],
      [find, 'torch-strip', { type: 'inspect-part', part: 'strip' }], [find, 'torch-bulb', { type: 'inspect-part', part: 'bulb' }],
      [fix, 'torch-cells', { type: 'fix-torch' }], [fix, 'torch-strip', null], [fix, 'torch-button', null],
      [retest, 'torch-button', { type: 'press-torch' }], [retest, 'torch-cells', null],
      [lit, 'torch-button', null], [lit, 'torch-cells', null],
    ];
    for (const [state, id, action] of table) expect(actionForTarget(id, state), `${state.torch.phase} ${id}`).toEqual(action);
  });

  it('find offers four look buttons; a lit torch offers the next one (the VR HUD has no other way on)', () => {
    const find = apply(at('torch'), { type: 'press-torch' });
    expect(choicesFor(find).map(c => [c.id, c.label, c.icon])).toEqual([
      ['look-cells', 'Look at the cells', 'torch-cells'], ['look-strip', 'Look at the strip', 'torch-strip'],
      ['look-button', 'Look at the button', 'torch-button'], ['look-bulb', 'Look at the bulb', 'torch-bulb'],
    ]);
    expect(choicesFor(find)[0]!.action).toEqual({ type: 'inspect-part', part: 'cells' });
    expect(choicesFor(at('torch'))).toEqual([]);
    expect(choicesFor(apply(find, { type: 'inspect-part', part: 'cells' }))).toEqual([]);
    const lit = apply(find, { type: 'inspect-part', part: 'cells' }, { type: 'fix-torch' }, { type: 'press-torch' });
    expect(choicesFor(lit)).toEqual([{ id: 'next-torch', label: 'Next torch', icon: 'arrow-next', action: { type: 'next-torch' } }]);
  });

  it('keyboardOrder never includes socket or cable', () => {
    for (const scene of ELECTRIC_SCENES) {
      for (const id of keyboardOrder(at(scene))) expect(id).not.toMatch(/socket|cable|frayed/);
    }
  });

  it('keyboard order skips terminals of parts still in the tray', () => {
    const build = at('build');
    expect(keyboardOrder(build)).not.toContain('terminal-battery+');
    expect(keyboardOrder(apply(build, { type: 'place', part: 'battery' }))).toContain('terminal-battery+');
  });

  it('no controller shortcut answers a question', () => {
    for (const scene of ELECTRIC_SCENES) {
      const state = at(scene);
      for (const id of targetsFor(scene)) {
        const action = actionForTarget(id, state);
        if (action) expect(ANSWER_TYPES.has(action.type), `${scene} ${id}`).toBe(false);
      }
    }
  });

  it('every station can be finished with targets, drops and the HUD choices alone', () => {
    /** One Show me step, done the way a learner would: a target, a drop or a HUD choice. */
    const viaInput = (state: ElectricState, step: ElectricAction): ElectricState => {
      if (step.type === 'connect') {
        const snap = step.terminal ? { id: `terminal-${step.terminal}` as ElectricTargetId, distance: 0 } : null;
        return apply(state, dropResult('wireEnd', snap, { wire: step.wire, end: step.end }) as ElectricAction);
      }
      if (step.type === 'sort-sample') {
        // Click the sample (it goes into the tester), then click the tray.
        const tested = apply(state, actionForTarget(`sample-${step.sample}`, state)!);
        return apply(tested, actionForTarget(`tray-${step.tray}`, tested)!);
      }
      const choice = choicesFor(state).find(c => JSON.stringify(c.action) === JSON.stringify(step));
      if (choice) return apply(state, choice.action);
      const target = targetsFor(state.scene).find(id => JSON.stringify(actionForTarget(id, state)) === JSON.stringify(step));
      expect(target, `${state.scene}: no input path for ${JSON.stringify(step)}`).toBeDefined();
      return apply(state, actionForTarget(target!, state)!);
    };
    let state = createElectricState();
    for (const scene of ELECTRIC_SCENES) {
      expect(state.scene).toBe(scene);
      if (scene === 'quiz') {
        while (!state.quiz.complete) state = apply(state, choicesFor(state)[QUIZ[state.quiz.current]!.correct]!.action);
        break;
      }
      for (const step of showMeScript(state)) state = viaInput(state, step);
      expect(stageComplete(state), scene).toBe(true);
      state = apply(state, { type: 'continue' });
    }
    expect(state.finished).toBe(true);
  });

  it('choices carry an icon and a label', () => {
    const uses = apply(at('uses'), { type: 'toggle-exhibit', exhibit: 'kettle' });
    const choices = choicesFor(uses);
    expect(choices.length).toBe(3);
    for (const choice of choices) {
      expect(choice.label).not.toBe('');
      expect(choice.icon).toBeTruthy();
    }
    expect(choices.some(c => JSON.stringify(c.action) === JSON.stringify({ type: 'match-effect', exhibit: 'kettle', effect: 'heat' }))).toBe(true);
  });
});

describe('VR HUD choices (final review fix)', () => {
  it('never drops an answer: the correct safety and match answers stay on the HUD after feedback', () => {
    let state = createElectricState();
    while (state.scene !== 'safety') state = [...showMeScript(state), { type: 'continue' } as ElectricAction].reduce(reduceElectric, state);
    state = reduceElectric(state, { type: 'safety-choice', scenario: 0, option: 1 });
    state = reduceElectric(state, { type: 'safety-choice', scenario: 1, option: 0 });
    expect(state.feedback).not.toBeNull();
    const labels = hudChoicesFor(state).map(choice => (typeof choice === 'string' ? choice : choice.label));
    expect(labels).toContain(SAFETY_SCENARIOS[2]!.options[SAFETY_SCENARIOS[2]!.correct]);
  });

  it('the torch fault is always reachable on the VR HUD: in find it never shows a trimmed list of parts', () => {
    let state = apply(at('torch'), { type: 'press-torch' });
    const parts = ['cells', 'strip', 'bulb'] as const;
    for (const [round, faultPart] of parts.entries()) {
      expect(state.torch.round).toBe(round);
      const hud = hudChoicesFor(state);
      const looks = hud.filter(choice => typeof choice !== 'string' && choice.action.type === 'inspect-part');
      // Either every part is offered, or none is and the child points at the part in the room.
      expect(looks.length === 0 || looks.some(c => typeof c !== 'string' && c.action.type === 'inspect-part' && c.action.part === faultPart), `round ${round}`).toBe(true);
      expect(looks.length === 0 || looks.length === 4, `round ${round}`).toBe(true);
      state = apply(state, { type: 'inspect-part', part: faultPart }, { type: 'fix-torch' }, { type: 'press-torch' });
      if (round < 2) state = apply(state, { type: 'next-torch' }, { type: 'press-torch' });
    }
  });

  it('with no pending answers the HUD offers Show me, Hint and Reset', () => {
    const labels = hudChoicesFor(createElectricState()).map(choice => (typeof choice === 'string' ? choice : choice.label));
    expect(labels).toEqual(['show-me', 'hint', 'Reset']);
  });
});
