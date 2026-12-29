import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const GROUP = resolve(process.cwd(), 'apps/web/public/models/light-and-mirrors');
const file = readFileSync(resolve(GROUP, 'light-world.glb'));
const json = JSON.parse(file.subarray(20, 20 + file.readUInt32LE(12)).toString('utf8')) as {
  nodes: { name?: string; mesh?: number }[];
  meshes: { primitives: { attributes: Record<string, number>; indices: number }[] }[];
  accessors: { count: number }[];
  textures?: unknown[];
};
const mesh = (name: string) => json.meshes[json.nodes.find(node => node.name === name)!.mesh!]!;
const triangles = (name: string) => mesh(name).primitives.reduce((sum, p) => sum + json.accessors[p.indices]!.count / 3, 0);

describe('hill lake model', () => {
  it('has one baked, texture-free mesh for each part the scene looks up', () => {
    for (const name of ['World_Near', 'World_Far', 'LakeProps', 'Bus', 'Ambulance', 'Scooter', 'HeroLeaf']) {
      expect(mesh(name).primitives, name).toHaveLength(1);
      expect(mesh(name).primitives[0]!.attributes, name).toHaveProperty('COLOR_0');
    }
    expect(json.textures ?? []).toHaveLength(0);
  });

  it('leaves room in the Quest budget, counting the reflected parts twice', () => {
    const total = triangles('World_Near') + triangles('Bus') + triangles('Scooter') + triangles('HeroLeaf')
      + 2 * (triangles('World_Far') + triangles('LakeProps') + triangles('Ambulance'));
    expect(total).toBeLessThanOrEqual(200_000);
  });

  it('matches its licence record', () => {
    const [entry] = JSON.parse(readFileSync(resolve(GROUP, 'SOURCES.json'), 'utf8'));
    expect(entry).toMatchObject({ file: 'light-world.glb', license: 'XR-School-original', bytes: file.length });
    expect(entry.sha256).toBe(createHash('sha256').update(file).digest('hex'));
  });
});
