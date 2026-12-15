import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { IMPLEMENTED_SIMULATIONS, TRANSPARENCY_LAB_SIMULATION } from '@xr-school/simulation-content';
import { resolveCanonicalSimulationRoute } from '../../apps/web/components/simulations/shared/SimulationRoutePage';

const SLUG = 'c6-ch11-a01-transparency-translucency-and-opacity';
const root = (path: string) => resolve(process.cwd(), path);
const read = (path: string) => readFileSync(root(path), 'utf8');

describe('transparency lab release', () => {
  it('is released at its Class 6, chapter 11, activity 1 catalogue slug', () => {
    const record = IMPLEMENTED_SIMULATIONS.find(item => item.module.slug === SLUG);
    expect(record?.module.publicationStatus).toBe('released');
    expect(record?.module.id).toBe('sim-c06-ch11-a01-transparency-translucency-and-opacity');
    expect(resolveCanonicalSimulationRoute(SLUG)).toEqual({
      definition: TRANSPARENCY_LAB_SIMULATION,
      viewerKey: 'guided-transparency-lab',
    });
    expect(read(`apps/web/app/simulations/${SLUG}/page.tsx`)).toContain(`slug="${SLUG}"`);
  });

  it('narrates each stage with a line the viewer actually plays, backed by a packaged clip', () => {
    const viewer = read('apps/web/components/simulations/TransparencyLabViewer.tsx');
    for (const cue of TRANSPARENCY_LAB_SIMULATION.narration.cues) {
      expect(viewer, cue.id).toContain(JSON.stringify(cue.text));
      expect(cue.audioUrl, cue.id).toMatch(/^\/narration\/[0-9a-z]+\.mp3$/);
      expect(existsSync(root(`apps/web/public${cue.audioUrl}`)), cue.audioUrl).toBe(true);
    }
  });

  it('sends the old preview link to the chapter route', () => {
    expect(read('apps/web/app/labs/transparency-lab/page.tsx')).toContain(`redirect('/simulations/${SLUG}')`);
  });
});
