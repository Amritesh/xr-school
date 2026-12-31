import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PIECES } from '../../apps/web/lib/pollen/pollenScene';

const GROUP = resolve(process.cwd(), 'apps/web/public/models/plant-pollination');
const file = readFileSync(resolve(GROUP, 'pollination-garden.glb'));
const json = JSON.parse(file.subarray(20, 20 + file.readUInt32LE(12)).toString('utf8')) as {
  nodes: { name?: string; mesh?: number }[];
  meshes: { primitives: { attributes: Record<string, number>; indices: number }[] }[];
  accessors: { count: number }[];
  images?: unknown[];
};
const mesh = (name: string) => json.meshes[json.nodes.find(node => node.name === name)?.mesh ?? -1];
const triangles = (name: string) => mesh(name)!.primitives.reduce((sum, p) => sum + json.accessors[p.indices]!.count / 3, 0);
const GARDEN = ['Garden_East', 'Garden_Far', 'Garden_Middle', 'Garden_West'];

describe('kitchen garden model', () => {
  it('has every part the scene asks for, by its exact name', () => {
    for (const name of [...GARDEN, 'Ground', ...Object.keys(PIECES)]) expect(mesh(name)?.primitives, name).toHaveLength(1);
    for (const name of [...GARDEN, ...Object.keys(PIECES)]) expect(mesh(name)!.primitives[0]!.attributes, name).toHaveProperty('COLOR_0');
    expect(json.images, 'only the ground has a picture').toHaveLength(1);
  });

  it('leaves room in the headset budget for what the stops add', () => {
    expect([...GARDEN, 'Ground', 'NetFlowers'].reduce((sum, name) => sum + triangles(name), 0)).toBeLessThanOrEqual(175_000);
    expect(file.length).toBeLessThan(3_000_000);
  });

  it('and the pictures for the notes match their licence record', () => {
    const entries = JSON.parse(readFileSync(resolve(GROUP, 'SOURCES.json'), 'utf8')) as { file: string; license: string; bytes: number; sha256: string }[];
    expect(entries.map(entry => entry.file).sort()).toEqual(readdirSync(GROUP).filter(name => name !== 'SOURCES.json').sort());
    for (const entry of entries) {
      const bytes = readFileSync(resolve(GROUP, entry.file));
      expect(entry, entry.file).toMatchObject({ license: 'XR-School-original', bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') });
    }
  });
});
