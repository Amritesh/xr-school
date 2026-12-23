import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PROP_NAMES } from '../../apps/web/lib/light-lab/props';

const GROUP = resolve(process.cwd(), 'apps/web/public/models/light-and-mirrors');
const file = readFileSync(resolve(GROUP, 'light-room.glb'));
const json = JSON.parse(file.subarray(20, 20 + file.readUInt32LE(12)).toString('utf8')) as {
  nodes: { name?: string; mesh?: number }[]; meshes: { primitives: { indices: number }[] }[]; accessors: { count: number }[]; images: unknown[];
};

describe('light classroom model', () => {
  it('is two baked meshes, light enough for a headset', () => {
    expect(json.nodes.filter(({ mesh }) => mesh !== undefined).map(({ name }) => name).sort()).toEqual(['Benches', 'Room']);
    expect(json.meshes.flatMap(({ primitives }) => primitives)).toHaveLength(2);
    expect(json.images).toHaveLength(2);
    const triangles = json.meshes.flatMap(({ primitives }) => primitives).reduce((sum, { indices }) => sum + json.accessors[indices]!.count / 3, 0);
    expect(triangles).toBeLessThan(40_000);
    expect(file.length).toBeLessThan(2_000_000);
  });

  it('has every piece of equipment the app asks for, painted from one picture', () => {
    const props = readFileSync(resolve(GROUP, 'light-props.glb'));
    const parts = JSON.parse(props.subarray(20, 20 + props.readUInt32LE(12)).toString('utf8')) as typeof json;
    const names = parts.nodes.map(({ name }) => name);
    for (const name of PROP_NAMES) expect(names).toContain(name);
    expect(parts.images).toHaveLength(1);
    expect(props.length).toBeLessThan(1_250_000);
  });

  it('matches its licence record', () => {
    const records = JSON.parse(readFileSync(resolve(GROUP, 'SOURCES.json'), 'utf8')) as { file: string; sha256: string; license: string }[];
    expect(records.map(item => item.file)).toEqual(['light-props.glb', 'light-room.glb']);
    for (const entry of records) {
      expect(entry.license).toContain('CC0-1.0');
      expect(entry.sha256).toBe(createHash('sha256').update(readFileSync(resolve(GROUP, entry.file))).digest('hex'));
    }
  });
});
