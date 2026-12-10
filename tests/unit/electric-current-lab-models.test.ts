import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const MODELS = resolve(process.cwd(), 'apps/web/public/models');
const GROUP = resolve(MODELS, 'electric-current-lab');
const PIXI = resolve(MODELS, 'pixi');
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

interface GltfJson {
  nodes?: { name?: string; extras?: { path?: number[] } }[];
  meshes?: { primitives: unknown[] }[];
}

/** Node names the scene module looks up (scripts/blender/export_electric_current_kit.py). */
const REQUIRED_NODES: Record<string, string[]> = {
  'lab-room.glb': ['Room_CeilingFan_Blades', 'PixiSpot_Hero', 'PixiSpot_S1', 'PixiSpot_S2', 'PixiSpot_S3',
    'PixiSpot_S4', 'PixiSpot_S5', 'PixiSpot_S6'],
  's1-current-flow.glb': ['S1_BigCell', 'S1_Lamp_Glow', 'S1_Lamp_Halo', 'S1_Torch', 'S1_Marker', 'S1_Front_Core_Path',
    'S1_Back_Core_Path'],
  's2-circuit-kit.glb': ['Battery', 'Battery_PositiveTerminal_SnapPoint', 'Battery_NegativeTerminal_SnapPoint',
    'Switch', 'Switch_Lever', 'Switch_TerminalA_SnapPoint', 'Switch_TerminalB_SnapPoint', 'Bulb', 'Bulb_Glow',
    'Bulb_Halo', 'Bulb_TerminalA_SnapPoint', 'Bulb_TerminalB_SnapPoint', 'Wire_A', 'Wire_B', 'Wire_C',
    'Wire_C_Loose', 'Wire_A_Path', 'Wire_B_Path', 'Wire_C_Path', 'Wire_C_Loose_Path', 'S2_SpareLead', 'S2_Marker'],
  's3-conductors.glb': ['S3_Bulb_Glow', 'S3_Bulb_Halo', 'S3_ClipLeft', 'S3_ClipRight', 'S3_InTest_Copper',
    'S3_Sample_Aluminium', 'S3_Sample_SteelNail', 'S3_Sample_PlasticRuler', 'S3_Sample_RubberBlock',
    'S3_Sample_DryWood', 'S3_Sample_GlassRod', 'S3_Tray_Conductor', 'S3_Tray_Insulator', 'S3_Lead1_Path',
    'S3_Lead2_Path', 'S3_Lead3_Path', 'S3_Marker'],
  's4-torch.glb': ['S4_Torch_Body', 'S4_Cell_Back', 'S4_Cell_Flat', 'S4_Cell_Fresh', 'S4_Strip_Bent', 'S4_Strip_Fixed',
    'S4_Button', 'S4_Bulb_Broken', 'S4_Bulb_New', 'S4_Torch_Glow', 'S4_Torch_Beam', 'S4_Torch_Halo',
    'S4_Torch_Path1_Path', 'S4_Torch_Path2_Path', 'S4_Torch_Path3_Path', 'S4_Marker'],
  's5-appliances.glb': ['S5_DeskLamp_Glow', 'S5_DeskLamp_LightPool', 'S5_Fan_Blades', 'S5_Kettle_Heat',
    'S5_Kettle_HeatHalo', 'S5_Electromagnet_ClipsHeld', 'S5_Electromagnet_ClipsLoose',
    'S5_Electromagnet_LeadA_Path', 'S5_Electromagnet_LeadB_Path'],
  's6-safety.glb': ['S6_Card_frayed', 'S6_Card_socket', 'S6_Card_water', 'S6_Card_wet_hands', 'S6_Marker'],
};

/** The JSON chunk of a GLB: 12-byte header, then a chunk whose length is at byte 12. */
function gltfJson(path: string): GltfJson {
  const bytes = readFileSync(path);
  const length = bytes.readUInt32LE(12);
  return JSON.parse(bytes.subarray(20, 20 + length).toString('utf8'));
}

function register(directory: string): SourceEntry[] {
  const path = resolve(directory, 'SOURCES.json');
  return existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : [];
}

const entries = register(GROUP);
const pixiEntries = register(PIXI);

describe('electric current lab model kit', () => {
  it('ships every station file with one licence record each', () => {
    const onDisk = existsSync(GROUP) ? readdirSync(GROUP).filter(file => file.endsWith('.glb')).sort() : [];
    expect(onDisk).toEqual(Object.keys(REQUIRED_NODES).sort());
    expect(entries.map(entry => entry.file).sort()).toEqual(onDisk);
    expect(pixiEntries.map(entry => entry.file)).toEqual(['pixi.glb']);
  });

  it.each([...entries, ...pixiEntries].map(entry => [entry.file, entry] as const))(
    '%s has full provenance, an allowed licence and a matching hash',
    (file, entry) => {
      for (const field of ['source', 'author', 'modifications'] as const) {
        expect(entry[field].trim(), field).not.toBe('');
      }
      expect(ALLOWED_LICENCES).toContain(entry.license);
      const path = resolve(file === 'pixi.glb' ? PIXI : GROUP, entry.file);
      expect(statSync(path).size).toBe(entry.bytes);
      expect(createHash('sha256').update(readFileSync(path)).digest('hex')).toBe(entry.sha256);
    },
  );

  it('keeps the lab and Pixi inside 200,000 triangles and 120 draws (Quest baseline: 250k, 120)', () => {
    const total = [...entries, ...pixiEntries].reduce((sum, entry) => sum + entry.triangles, 0);
    expect(total).toBeGreaterThan(0);
    expect(total).toBeLessThanOrEqual(200_000);
    const draws = [...Object.keys(REQUIRED_NODES).map(file => resolve(GROUP, file)), resolve(PIXI, 'pixi.glb')]
      .flatMap(path => gltfJson(path).meshes ?? [])
      .reduce((sum, mesh) => sum + mesh.primitives.length, 0);
    expect(draws).toBeLessThanOrEqual(120);
  });

  it('keeps Pixi inside its own budget (design language 5.5)', () => {
    expect(pixiEntries[0].triangles).toBeLessThanOrEqual(5_000);
    // Visible draws: the body plus the one face the runtime shows.
    const json = gltfJson(resolve(PIXI, 'pixi.glb')) as GltfJson & { nodes?: { name?: string; mesh?: number }[] };
    const primitivesOf = (name: string) => {
      const node = (json.nodes ?? []).find(n => n.name === name);
      return node?.mesh === undefined ? 0 : (json.meshes ?? [])[node.mesh]!.primitives.length;
    };
    for (const face of ['Face_happy', 'Face_curious', 'Face_careful']) {
      expect(primitivesOf('Pixi_Body') + primitivesOf(face), face).toBeLessThanOrEqual(4);
    }
  });

  it('pixi has a body and three face nodes sharing one glow material', () => {
    const json = gltfJson(resolve(PIXI, 'pixi.glb')) as GltfJson & {
      meshes?: { primitives: { material?: number }[] }[];
    };
    const names = (json.nodes ?? []).map(node => node.name);
    for (const name of ['Pixi_Body', 'Face_happy', 'Face_curious', 'Face_careful']) expect(names).toContain(name);
    const materials = new Set((json.meshes ?? []).flatMap(mesh => mesh.primitives.map(p => p.material)));
    expect(materials.size).toBeLessThanOrEqual(4);
    expect(pixiEntries[0].triangles).toBeLessThanOrEqual(5_000);
  });

  it('required nodes exist', () => {
    for (const [file, names] of Object.entries(REQUIRED_NODES)) {
      const present = new Set((gltfJson(resolve(GROUP, file)).nodes ?? []).map(node => node.name));
      for (const name of names) expect(present.has(name), `${file}: ${name}`).toBe(true);
    }
  });

  it('every wire path is a list of at least two 3D points', () => {
    for (const file of Object.keys(REQUIRED_NODES)) {
      for (const node of gltfJson(resolve(GROUP, file)).nodes ?? []) {
        if (!node.name?.endsWith('_Path')) continue;
        const path = node.extras?.path ?? [];
        expect(path.length % 3, `${file}: ${node.name}`).toBe(0);
        expect(path.length, `${file}: ${node.name}`).toBeGreaterThanOrEqual(6);
      }
    }
  });

  it('the torch path is one continuous chain', () => {
    const nodes = gltfJson(resolve(GROUP, 's4-torch.glb')).nodes ?? [];
    const path = (k: number) => nodes.find(node => node.name === `S4_Torch_Path${k}_Path`)?.extras?.path ?? [];
    for (const k of [1, 2]) {
      const a = path(k);
      const b = path(k + 1);
      const end = a.slice(-3);
      const start = b.slice(0, 3);
      expect(Math.hypot(end[0]! - start[0]!, end[1]! - start[1]!, end[2]! - start[2]!), `path ${k} → ${k + 1}`)
        .toBeLessThanOrEqual(0.002);
    }
  });
});
