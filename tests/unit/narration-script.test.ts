import { readFileSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { lightScript, linesAfter, linesNow } from '../../apps/web/lib/lightNarration';
import { createLightState, currentStep, LIGHT_GUIDES, LIGHT_STAGES, LIGHT_STEPS, lessonComplete, reduceLight, type LightAction } from '../../apps/web/lib/lightLesson';
import { clipsOf, fromSrt, toSrt } from '../../apps/web/lib/narrationScript';

describe('narration scripts', () => {
  it('writes numbered, timed lines and reads the same words back', () => {
    const lines = ['Look at the shadow.', 'It is dark.'];
    expect(toSrt(lines)).toBe('1\n00:00:00,000 --> 00:00:01,818\nLook at the shadow.\n\n2\n00:00:02,418 --> 00:00:03,918\nIt is dark.\n');
    expect(fromSrt(toSrt(lines))).toEqual(lines);
  });
  it('reads files saved by other programs', () => {
    expect(fromSrt('\uFEFF1\r\n00:00:00,000 --> 00:00:02,000\r\nLook at\r\nthe shadow.\r\n\r\n')).toEqual(['Look at the shadow.']);
    expect(() => fromSrt('Look at the shadow.')).toThrow('Line 1');
  });
  it('keeps the Light script the same as the lesson', () => {
    // If this fails, the lesson's words have changed: npm run narration:scripts
    expect(readFileSync('narration/light-and-mirrors.srt', 'utf8').replace(/\r\n/g, '\n')).toBe(toSrt(lightScript()));
  });
  it('leaves out nothing Pixi can say in the Light lesson', () => {
    const lines = lightScript();
    for (const stage of LIGHT_STAGES) {
      expect(lines).toContain(LIGHT_GUIDES[stage].question);
      for (const step of LIGHT_STEPS[stage]) {
        expect(lines).toContain(step.ask);
        const more = step.kind === 'watch' ? step.beats : step.kind === 'choice' ? step.options.map(({ reply }) => reply)
          : [step.done, ...Object.values(step.hints), ...(step.goals.length > 1 ? step.goals.flatMap(({ reply }) => reply ?? []) : [])];
        for (const line of more) expect(lines).toContain(line);
      }
    }
    expect(clipsOf(lines).size).toBe(lines.length);
  });
  it('has a recorded clip for every line of the Light script', () => {
    for (const [key, line] of clipsOf(lightScript())) {
      const clip = readFileSync(`apps/web/public/narration/${key}.mp3`);
      expect(clip[0] === 0xff && (clip[1]! & 0xe0) === 0xe0, line).toBe(true);
      expect(statSync(`apps/web/public/narration/${key}.mp3`).size, line).toBeGreaterThan(4000);
    }
  });
  it('says only lines of the script, from the first word to the last', () => {
    const script = lightScript();
    let state = createLightState();
    const said = linesNow(state);
    expect(said).toEqual([LIGHT_GUIDES.flower.question, LIGHT_STEPS.flower[0]!.ask]);
    const act = (action: LightAction) => {
      const next = reduceLight(state, action);
      if (next === state) return;
      const lines = linesAfter(state, next);
      if (action.type !== 'hint' || action.hint !== null) expect(lines.length, JSON.stringify(action)).toBeGreaterThan(0);
      state = next;
      said.push(...lines, ...linesNow(state));
    };
    for (let turns = 0; !lessonComplete(state) && turns < 500; turns += 1) {
      const step = currentStep(state);
      if (!step) { act({ type: 'continue' }); continue; }
      if (step.kind === 'choice') for (const { id } of [...step.options].sort((a, b) => Number(a.id === step.correct) - Number(b.id === step.correct))) act({ type: 'choose', option: id });
      if (step.kind === 'do') {
        for (const hint of Object.keys(step.hints)) { act({ type: 'hint', hint }); act({ type: 'hint', hint: null }); }
        for (const { id } of step.goals) act({ type: 'reach', step: step.id, goal: id });
      }
      act({ type: 'next-beat' });
    }
    expect(lessonComplete(state)).toBe(true);
    for (const line of said) expect(script).toContain(line);
  });
});
