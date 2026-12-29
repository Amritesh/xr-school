import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { lightScript } from '../../apps/web/lib/lightNarration';
import { LIGHT_GUIDES, LIGHT_STAGES, LIGHT_STEPS } from '../../apps/web/lib/lightLesson';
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
});
