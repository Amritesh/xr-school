import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { COMBUSTION_NARRATIONS, COMBUSTION_SCENES } from '../../apps/web/lib/combustionLabLesson';
import { narrationKey } from '../../apps/web/components/simulations/narrationAudio';

const BRIEF = readFileSync(resolve(process.cwd(), 'docs/superpowers/specs/2026-12-02-combustion-and-flame-brief.md'), 'utf8')
  .replace(/\s+/g, ' ')
  .replace(/[“”]/g, '"');

describe('combustion lab narration', () => {
  it('has an opening and a done line for every scene', () => {
    expect(COMBUSTION_NARRATIONS).toHaveLength(COMBUSTION_SCENES.length * 2);
  });

  it('brief lines are verbatim', () => {
    // The six scene openings (intro … safety) are the brief's narration text, word for word.
    for (let scene = 0; scene < 6; scene += 1) {
      const line = COMBUSTION_NARRATIONS[scene * 2]!;
      expect(BRIEF, `scene ${scene}`).toContain(`Narration: "${line}"`);
    }
  });

  it('every line has an audio file', () => {
    for (const line of COMBUSTION_NARRATIONS) {
      const file = resolve(process.cwd(), 'apps/web/public/narration', `${narrationKey(line)}.mp3`);
      expect(existsSync(file), line.slice(0, 40)).toBe(true);
    }
  });
});
