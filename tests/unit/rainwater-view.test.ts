import { describe, expect, it } from 'vitest';
import { createRainwaterState, reduceRainwater } from '../../apps/web/lib/rainwaterLesson';
import { rainwaterGuideTarget } from '../../apps/web/lib/rainwaterGuide';
import { rainwaterView } from '../../apps/web/lib/rainwaterView';
import { at, moments, pick, place, RAINWATER_STAGES, run, type Played } from '../e2e/rainwaterMoments';

const after = (played: Played) => played.reduce(reduceRainwater, createRainwaterState());
const view = (played: Played, more = {}) => rainwaterView({ state: after(played), storm: null, lost: 0, line: 'Pixi speaks.', ...more });

describe('rainwaterView', () => {
  it('says what to do now, short enough for the pop-up, at every moment', () => {
    for (const stage of RAINWATER_STAGES) for (const { name, state, storm } of moments(stage)) for (const vr of [false, true]) {
      const layout = view(state, { storm: storm ?? null, vr });
      const where = `${stage} ${name}`;
      expect(layout.guide.now.length, `${where}: ${layout.guide.now}`).toBeLessThanOrEqual(42);
      expect(layout.choices.length, where).toBeLessThanOrEqual(6);
      expect(new Set(layout.choices.map(({ id }) => id)).size, where).toBe(layout.choices.length);
      expect(layout.instruction, where).not.toBe('');
      if (vr) expect(layout.guide.how ?? '', where).not.toMatch(/\btap\b|press [1B]\b/i);
    }
  });

  it('starts with something to do, not with a question to answer', () => {
    const layout = view([]);
    expect(layout.kind).toBe('do');
    expect(rainwaterGuideTarget(after([]), null)).toBe('raindrop');
    expect(layout.back).toBe(false);
    expect(layout.next?.on).toBe(false);
  });

  it('counts the lost rain, then the saved rain with the ground kept apart', () => {
    expect(view([{ type: 'observe' }], { lost: 4300 }).meter).toMatchObject({ value: '4,300 L lost', detail: 'Water saved: 0 L' });
    const { meter } = view(at('storm'));
    expect(meter?.value).toBe('6,500/10,000 L');
    expect(meter?.parts.map(({ share }) => share)).toEqual([0.5, 0.15]);
  });

  it('keeps every build button in its place while pieces are taken and placed', () => {
    const names = (played: Played) => view(played).choices.map(({ label }) => label);
    const start = run(at('filter'), { type: 'open-first-flush' });
    expect(names(start)).toEqual(['Charcoal', 'Sand', 'Stones', 'Bottom', 'Middle', 'Top']);
    expect(names(run(start, pick('charcoal')))).toEqual(names(start));
    expect(names(run(start, pick('charcoal'), place('filter-bottom')))).toEqual(names(start));
  });

  it('marks the wrong plan and lets the child try again', () => {
    const { choices, host, next } = view(run(at('drought'), { type: 'choose', option: 'road' }));
    expect(choices.map(({ state }) => state)).toEqual([undefined, 'bad', undefined]);
    expect(choices.every(({ disabled }) => !disabled)).toBe(true);
    expect(host).toMatchObject({ tone: 'bad', said: true });
    expect(next?.on).toBe(false);
  });

  it('never calls the water safe to drink', () => {
    expect(view(at('school')).stops[3]!.found.join(' ')).toContain('not safe to drink');
    expect(view(run(at('summer'), { type: 'try-drinking' })).host.words).toMatch(/not|never/i);
  });
});
