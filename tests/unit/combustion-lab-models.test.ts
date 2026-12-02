import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const GROUP = resolve(process.cwd(), 'apps/web/public/models/combustion-lab');
const ALLOWED_LICENCES = ['CC0-1.0', 'XR-School-original'];

interface SourceEntry {
  file: string;
  source: string;
  author: string;
  license: string;
  modifications: string;
  bytes: number;
  sha256: string;
  triangles: number;
}

/** Node names the scene module looks up (docs/superpowers/plans/2026-12-02-combustion-flame-fx-xr.md, Task 4). */
const REQUIRED_NODES: Record<string, string[]> = {
  'lab-room.glb': [],
  's1-bench.glb': ['S1_Wax', 'S1_AirVents', 'S1_FlameAnchor', 'S1_TubeFlameAnchor0', 'S1_TubeFlameAnchor1',
    'S1_TubeFlameAnchor2', 'S1_SpiritFlameAnchor'],
  's2-triangle.glb': ['S2_Token_Heat', 'S2_Token_Oxygen', 'S2_Token_Fuel', 'S2_TokenTray', 'S2_CentreFlameAnchor',
    'S2_ResetButton'],
  's3-zones.glb': ['S3_Zone_Outer', 'S3_Zone_Luminous', 'S3_Zone_InnerDark', 'S3_Label0', 'S3_Label1', 'S3_Label2'],
  's4-types.glb': ['S4_Display0', 'S4_Display1', 'S4_FlameAnchor0', 'S4_FlameAnchor1', 'S4_Card0', 'S4_Card1',
    'S4_COWarning', 'S4_SootBounds'],
  's5-uses.glb': ['S5_Cooking', 'S5_Transport', 'S5_Heating', 'S5_Electricity', 'S5_StoveFlameAnchor',
    'S5_BoilerFlameAnchor', 'S5_SteamAnchor0', 'S5_SteamAnchor1', 'S5_Arrow_Cooking', 'S5_Arrow_Transport',
    'S5_Arrow_Heating', 'S5_Arrow_Electricity'],
  's6-safety.glb': ['S6_Choice0', 'S6_Choice1', 'S6_Choice2', 'S6_TrainingFlameAnchor', 'S6_AlarmBeacon', 'S6_ExitSign'],
};

/** The JSON chunk of a GLB: 12-byte header, then a chunk whose length is at byte 12. */
function gltfJson(file: string): { nodes?: { name?: string }[] } {
  const bytes = readFileSync(resolve(GROUP, file));
  const length = bytes.readUInt32LE(12);
  return JSON.parse(bytes.subarray(20, 20 + length).toString('utf8'));
}

const entries: SourceEntry[] = existsSync(resolve(GROUP, 'SOURCES.json'))
  ? JSON.parse(readFileSync(resolve(GROUP, 'SOURCES.json'), 'utf8'))
  : [];

describe('combustion lab model kit', () => {
  it('ships every station file with one licence record each', () => {
    const onDisk = existsSync(GROUP) ? readdirSync(GROUP).filter(file => file.endsWith('.glb')).sort() : [];
    expect(onDisk).toEqual(Object.keys(REQUIRED_NODES).sort());
    expect(entries.map(entry => entry.file).sort()).toEqual(onDisk);
  });

  it.each(entries.map(entry => [entry.file, entry] as const))(
    '%s has full provenance, an allowed licence and a matching hash',
    (_file, entry) => {
      for (const field of ['source', 'author', 'modifications'] as const) {
        expect(entry[field].trim(), field).not.toBe('');
      }
      expect(ALLOWED_LICENCES).toContain(entry.license);
      const path = resolve(GROUP, entry.file);
      expect(statSync(path).size).toBe(entry.bytes);
      expect(createHash('sha256').update(readFileSync(path)).digest('hex')).toBe(entry.sha256);
    },
  );

  it('keeps the whole lab inside 150,000 triangles', () => {
    const total = entries.reduce((sum, entry) => sum + entry.triangles, 0);
    expect(total).toBeGreaterThan(0);
    expect(total).toBeLessThanOrEqual(150_000);
  });

  it('required nodes exist', () => {
    for (const [file, names] of Object.entries(REQUIRED_NODES)) {
      const present = new Set((gltfJson(file).nodes ?? []).map(node => node.name));
      for (const name of names) expect(present.has(name), `${file}: ${name}`).toBe(true);
    }
  });
});
