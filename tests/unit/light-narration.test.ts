import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { narrationKey } from '../../apps/web/components/simulations/narrationAudio';
import {
  canContinue, canShowMe, createLightState, currentStep, isDone, LIGHT_GUIDES, LIGHT_STAGES, lessonComplete, reduceLight, type LightAction, type LightState,
} from '../../apps/web/lib/lightLesson';
import { everyLightLine, linesAfter, linesNow } from '../../apps/web/lib/lightNarration';

const lines = everyLightLine();
const known = new Set(lines);
const act = (state: LightState, ...actions: LightAction[]) => actions.reduce(reduceLight, state);

/** The same "random" child every time. */
function dice(seed: number) {
  let at = seed;
  return () => { at = (Math.imul(at, 1664525) + 1013904223) >>> 0; return at / 2 ** 32; };
}

describe('Light narration', () => {
  it('has a whole recorded clip for every line', () => {
    const missing = lines.filter(line => {
      try {
        const clip = readFileSync(resolve(process.cwd(), `apps/web/public/narration/${narrationKey(line)}.mp3`));
        // 48 kbit/s is 6,000 bytes a second; nobody says five words in under a second.
        return clip.length < Math.max(4000, line.split(/\s+/).length * 1000) || clip[0] !== 0xff;
      } catch { return true; }
    });
    expect(missing).toEqual([]);
  });

  it('gives every line its own clip', () => {
    expect(new Set(lines.map(narrationKey)).size).toBe(lines.length);
  });

  it('says only recorded lines, whatever a child does', () => {
    const finished = new Set<string>();
    for (let seed = 1; seed <= 40; seed += 1) {
      const roll = dice(seed);
      const pick = <T,>(list: readonly T[]) => list[Math.floor(roll() * list.length)]!;
      let state = createLightState();
      for (let turn = 0; turn < 6000 && !lessonComplete(state); turn += 1) {
        const step = currentStep(state);
        const action: LightAction = roll() < 0.01 ? { type: 'back' }
          : canContinue(state) ? { type: 'continue' }
          : canShowMe(state) && roll() < 0.3 ? { type: 'show-me' }
          : step?.kind === 'choice' ? { type: 'choose', option: pick(step.options).id }
          : step?.kind === 'carry' ? { type: 'put', item: pick(step.items).id, spot: pick(step.spots).id }
          : step?.kind === 'handle' && roll() < 0.6 ? { type: 'move', value: step.range[0] + roll() * (step.range[1] - step.range[0]) } : { type: 'let-go' };
        const next = reduceLight(state, action);
        for (const line of [...linesAfter(state, next), ...linesNow(next)]) expect(known.has(line), line).toBe(true);
        if (action.type === 'move') expect(linesAfter(state, next)).toEqual([]);
        state = next;
        for (const stage of LIGHT_STAGES) if (isDone(state, stage)) finished.add(stage);
      }
    }
    expect([...finished].sort()).toEqual([...LIGHT_STAGES].sort());
  });

  it('asks the question first, then replies and says what to do next', () => {
    const start = createLightState();
    expect(linesNow(start)).toEqual([LIGHT_GUIDES.travel.question, currentStep(start)!.ask]);
    const guessed = act(start, { type: 'choose', option: 'stops' });
    expect(linesAfter(start, guessed)).toEqual(['You guessed it will stop. The torch is on now. Test it!', currentStep(guessed)!.ask]);
    // Starting again says the first question again.
    expect(linesAfter(guessed, createLightState())).toEqual(linesNow(start));
    expect(linesAfter({ ...guessed, notice: null }, createLightState())).toEqual(linesNow(start));
  });

  it('never reads out a changing number or the name of a button', () => {
    for (const line of lines) {
      expect(line).not.toMatch(/^(Light comes in at|The shadow is) \d/);
      expect(line).not.toMatch(/Press (Continue|Next)/);
      expect(line.trim()).toBe(line);
    }
  });
});
