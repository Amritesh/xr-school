import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

/** Text baked into the lab models must follow the brief's verified wording. */
const BUILD = readFileSync(resolve(process.cwd(), 'scripts/blender/build_combustion_lab.py'), 'utf8');

describe('combustion lab baked text', () => {
  it('display signs do not answer the complete-versus-incomplete check', () => {
    expect(BUILD).not.toMatch(/"(Incomplete|Complete) Combustion", True\)|\(-1\.75, "Gas", "Complete Combustion"/);
    expect(BUILD).not.toContain('"Complete Combustion"');
    expect(BUILD).not.toContain('"Incomplete Combustion"');
  });

  it('zone labels use the brief: more oxygen, generally the hottest', () => {
    expect(BUILD).not.toContain('most oxygen');
    expect(BUILD).toContain('more oxygen');
    expect(BUILD).toContain('generally hottest');
  });

  it('the incomplete card says carbon monoxide and/or soot', () => {
    expect(BUILD).not.toContain('CO + soot (C)');
    expect(BUILD).toContain('CO and/or soot');
  });
});
