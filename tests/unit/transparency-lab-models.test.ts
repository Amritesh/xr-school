import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const GROUP = resolve(process.cwd(), 'apps/web/public/models/transparency-lab');
const ALLOWED_LICENCES = ['CC0-1.0', 'CC-BY-4.0', 'XR-School-original'];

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

interface GltfNode {
  name?: string;
  extras?: Record<string, unknown>;
}

const entries = JSON.parse(readFileSync(resolve(GROUP, 'SOURCES.json'), 'utf8')) as SourceEntry[];

/** The JSON chunk of a GLB: 12-byte header, then a chunk whose length is at byte 12. */
function gltfJson(file: string) {
  const bytes = readFileSync(resolve(GROUP, file));
  const length = bytes.readUInt32LE(12);
  return JSON.parse(bytes.subarray(20, 20 + length).toString('utf8')) as { nodes: GltfNode[] };
}

describe('transparency lab model register', () => {
  it('has one record per shipped file', () => {
    const onDisk = readdirSync(GROUP).filter(file => /\.(glb|jpg)$/.test(file)).sort();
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

  it('stays inside the Quest triangle budget with the toy car placed three times', () => {
    const triangles = Object.fromEntries(entries.map(entry => [entry.file, entry.triangles]));
    const total = triangles['room.glb']! + triangles['props.glb']! + triangles['torch.glb']! + 3 * triangles['toy-car.glb']!;
    expect(total).toBeLessThanOrEqual(120_000);
  });

  it('keeps every lesson object as a named node carrying its optical property', () => {
    const nodes = gltfJson('props.glb').nodes;
    const byName = new Map(nodes.map(node => [node.name, node]));
    const expected: Record<string, string> = {
      SM_SheetClear: 'transparent',
      SM_SheetFrosted: 'translucent',
      SM_SheetRed: 'opaque',
      SM_WaterGlass: 'transparent',
      SM_Water: 'transparent',
      SM_FrostedMug: 'translucent',
      SM_CubeBlue: 'opaque',
      SM_CubeWood: 'opaque',
      SM_AcrylicSheet: 'transparent',
    };
    for (const [name, property] of Object.entries(expected)) {
      expect(byName.get(name)?.extras?.optical_property, name).toBe(property);
    }
    for (const marker of ['SM_ToyCar_BehindClear', 'SM_ToyCar_BehindFrosted', 'SM_ToyCar_BehindRed', 'TorchHome',
      'SM_StandClear', 'SM_StandFrosted', 'SM_StandRed']) {
      expect(byName.has(marker), marker).toBe(true);
    }
  });
});
