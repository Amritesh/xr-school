import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  createElectricState,
  reduceElectric,
  showMeScript,
  type ElectricAction,
  type ElectricSceneId,
  type ElectricState,
} from '../../apps/web/lib/electricLabLesson';
import { MAX_GAIN, SOUND_IDS, TONES, soundsFor } from '../../apps/web/lib/electricLabSounds';

const apply = (state: ElectricState, ...actions: ElectricAction[]) => actions.reduce(reduceElectric, state);
function at(scene: ElectricSceneId) {
  let state = createElectricState();
  while (state.scene !== scene) state = apply(state, ...showMeScript(state), { type: 'continue' });
  return state;
}
const WIRED: ElectricAction[] = [
  { type: 'place', part: 'battery' }, { type: 'place', part: 'switch' }, { type: 'place', part: 'bulb' },
  { type: 'connect', wire: 'A', end: 0, terminal: 'battery+' }, { type: 'connect', wire: 'A', end: 1, terminal: 'switchA' },
  { type: 'connect', wire: 'B', end: 0, terminal: 'switchB' }, { type: 'connect', wire: 'B', end: 1, terminal: 'bulbA' },
  { type: 'connect', wire: 'C', end: 0, terminal: 'bulbB' }, { type: 'connect', wire: 'C', end: 1, terminal: 'battery-' },
];
const step = (state: ElectricState, action: ElectricAction) => soundsFor(state, reduceElectric(state, action));

describe('electric lab sounds', () => {
  it('closing a complete build gives switch + bulb-on', () => {
    expect(step(apply(at('build'), ...WIRED), { type: 'toggle-switch' })).toEqual(['switch', 'bulb-on']);
  });

  it('opening gives switch + bulb-off', () => {
    expect(step(apply(at('build'), ...WIRED, { type: 'toggle-switch' }), { type: 'toggle-switch' })).toEqual(['switch', 'bulb-off']);
  });

  it('closing an incomplete loop gives the switch click and a soft try-again', () => {
    expect(step(apply(at('build'), ...WIRED.slice(0, 5)), { type: 'toggle-switch' })).toEqual(['switch', 'try-again']);
  });

  it('a wire end snapping onto a post clicks', () => {
    expect(step(apply(at('build'), ...WIRED.slice(0, 3)), WIRED[3]!)).toEqual(['snap']);
  });

  it('a short gives safety-alert, never anything louder', () => {
    const placed = apply(at('build'), ...WIRED.slice(0, 4));
    const sounds = step(placed, { type: 'connect', wire: 'A', end: 1, terminal: 'battery-' });
    expect(sounds).toContain('safety-alert');
    const loudest = (ids: readonly string[]) => Math.max(...ids.flatMap(id => TONES[id as keyof typeof TONES].map(t => t.volume)));
    expect(loudest(sounds)).toBeLessThanOrEqual(loudest(['safety-alert']));
    expect(loudest(['safety-alert'])).toBeLessThanOrEqual(MAX_GAIN);
  });

  it('the exhibits give whoosh/chime/hum/ding', () => {
    const uses = at('uses');
    expect(step(uses, { type: 'toggle-exhibit', exhibit: 'fan' })).toEqual(['whoosh']);
    expect(step(uses, { type: 'toggle-exhibit', exhibit: 'lamp' })).toEqual(['chime']);
    expect(step(uses, { type: 'toggle-exhibit', exhibit: 'kettle' })).toEqual(['hum']);
    expect(step(uses, { type: 'toggle-exhibit', exhibit: 'magnet' })).toEqual(['ding']);
  });

  it('station cues: sample tick, safe and unsafe choices', () => {
    expect(step(at('materials'), { type: 'test-sample', sample: 'rubber' })).toEqual(['tick']);
    expect(step(at('materials'), { type: 'sort-sample', sample: 'glass', tray: 'insulator' })).toEqual(['correct']);
    expect(step(at('materials'), { type: 'sort-sample', sample: 'glass', tray: 'conductor' })).toEqual(['try-again']);
    expect(step(at('safety'), { type: 'safety-choice', scenario: 0, option: 0 })).toEqual(['safety-alert']);
    expect(step(at('safety'), { type: 'safety-choice', scenario: 0, option: 1 })).toEqual(['correct']);
    expect(step(at('build'), { type: 'continue' })).toEqual([]);
    expect(soundsFor(at('build'), at('materials'))).toEqual(['stage']);
  });

  it("there is no 'spark' or 'shock' sound id", () => {
    for (const id of SOUND_IDS) expect(id).not.toMatch(/spark|shock|zap|arc/);
    const source = readFileSync(resolve(process.cwd(), 'apps/web/lib/electricLabSounds.ts'), 'utf8');
    expect(source).not.toMatch(/'(spark|shock|zap)'/);
  });

  it('every tone stays at or below the gain limit', () => {
    expect(MAX_GAIN).toBeLessThanOrEqual(0.25);
    for (const id of SOUND_IDS) for (const tone of TONES[id]) expect(tone.volume, id).toBeLessThanOrEqual(MAX_GAIN);
  });
});

describe('torch sounds', () => {
  it('each torch step has its cue', () => {
    const press = at('torch');
    const find = apply(press, { type: 'press-torch' });
    const fix = apply(find, { type: 'inspect-part', part: 'cells' });
    const retest = apply(fix, { type: 'fix-torch' });
    const lit = apply(retest, { type: 'press-torch' });
    expect(step(press, { type: 'press-torch' })).toEqual(['switch']);
    expect(step(find, { type: 'inspect-part', part: 'bulb' })).toEqual(['try-again']);
    expect(step(find, { type: 'inspect-part', part: 'cells' })).toEqual(['select']);
    expect(step(fix, { type: 'fix-torch' })).toEqual(['snap']);
    expect(step(retest, { type: 'press-torch' })).toEqual(['switch', 'bulb-on', 'correct']);
    expect(step(lit, { type: 'next-torch' })).toEqual(['tick']);
    expect(SOUND_IDS).not.toContain('slider');
  });
});
