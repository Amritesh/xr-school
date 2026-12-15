import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ELECTRIC_NARRATIONS, ELECTRIC_SCENES } from '../../apps/web/lib/electricLabLesson';

const BRIEF = readFileSync(resolve(process.cwd(), 'docs/superpowers/specs/2026-12-08-electric-current-brief.md'), 'utf8')
  .replace(/\s+/g, ' ')
  .replace(/[“”]/g, '"');

const sentences = (line: string) => line.split(/[.!?]+(?=\s|$)/).filter(part => part.trim() !== '').length;

describe('electric lab narration', () => {
  it('has an opening and a done line for every scene', () => {
    expect(ELECTRIC_SCENES).toHaveLength(7);
    expect(ELECTRIC_NARRATIONS).toHaveLength(14);
  });

  it('brief lines are verbatim', () => {
    // The six station openings (current … safety) are the brief's scene 1–6 narration, word for word.
    for (let scene = 0; scene < 6; scene += 1) {
      // Station 4 (scene 3) is the torch, which replaced the brief's resistance scene: its lines are our own.
      if (scene === 3) continue;
      expect(BRIEF, `scene ${scene}`).toContain(`Narration: "${ELECTRIC_NARRATIONS[scene * 2]!}"`);
    }
  });

  it('the current done line pictures charge and says electrons drift the other way', () => {
    const line = ELECTRIC_NARRATIONS[1]!;
    expect(line).toMatch(/picture/i);
    expect(line).toMatch(/electrons/i);
    expect(line).toMatch(/other way|opposite/i);
  });

  it('every line we wrote is two sentences or fewer', () => {
    ELECTRIC_NARRATIONS.forEach((line, index) => {
      const briefOpening = index % 2 === 0 && index < 12 && index !== 6;
      if (briefOpening || index === 1) return;
      expect(sentences(line), line).toBeLessThanOrEqual(2);
    });
  });
});
