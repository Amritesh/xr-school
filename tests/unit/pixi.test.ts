import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { PIXI_MODEL_URL, createPixi, type PixiFace } from '../../apps/web/lib/pixi/pixi';
import type { GlbAssetLoader } from '../../apps/web/lib/world-builder/glbAssets';

const FACES: readonly PixiFace[] = ['happy', 'curious', 'careful'];

/** What pixi.glb holds: a body and three face meshes that share one glow material. */
function stubModel(): THREE.Group {
  const group = new THREE.Group();
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.15), new THREE.MeshStandardMaterial({ name: 'MAT_VC_Matte' }));
  body.name = 'Pixi_Body';
  group.add(body);
  const glow = new THREE.MeshStandardMaterial({ name: 'MAT_VC_Glow' });
  for (const face of FACES) {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.1, 0.1), glow);
    mesh.name = `Face_${face}`;
    mesh.position.z = 0.03;
    group.add(mesh);
  }
  return group;
}

const urls: string[] = [];
const loader: GlbAssetLoader = {
  load: url => { urls.push(url); return Promise.resolve(stubModel()); },
  loadOrFallback: url => { urls.push(url); return Promise.resolve(stubModel()); },
  dispose: () => undefined,
};

function spot(x: number, y: number, z: number, face?: string): THREE.Object3D {
  const object = new THREE.Object3D();
  object.position.set(x, y, z);
  if (face) object.userData.face = face;
  object.updateMatrixWorld(true);
  return object;
}

async function setup(reducedMotion = false) {
  const parent = new THREE.Group();
  const pixi = await createPixi(parent, loader, { reducedMotion });
  const run = (seconds: number, viewer = new THREE.Vector3(0, 1.6, 3)) => {
    for (let t = 0; t < seconds - 1e-9; t += 0.05) pixi.update(0.05, viewer);
  };
  const visibleFaces = () => FACES.filter(face => pixi.root.getObjectByName(`Face_${face}`)!.visible);
  return { parent, pixi, run, visibleFaces };
}

const worldPosition = (object: THREE.Object3D) => object.getWorldPosition(new THREE.Vector3());

describe('pixi runtime', () => {
  it('loads pixi.glb into the parent and swaps the glow for an unlit vertex-colour material', async () => {
    const { parent, pixi } = await setup();
    expect(urls).toContain(PIXI_MODEL_URL);
    expect(pixi.root.parent).toBe(parent);
    const face = pixi.root.getObjectByName('Face_happy') as THREE.Mesh;
    expect(face.material).toBeInstanceOf(THREE.MeshBasicMaterial);
    expect((face.material as THREE.MeshBasicMaterial).vertexColors).toBe(true);
  });

  it('exactly one face is visible after setFace', async () => {
    const { pixi, visibleFaces } = await setup();
    for (const face of FACES) {
      pixi.setFace(face);
      expect(visibleFaces()).toEqual([face]);
    }
  });

  it("placeAt uses the spot's userData.face", async () => {
    const { pixi, visibleFaces } = await setup();
    pixi.placeAt(spot(1, 0, 0, 'careful'));
    expect(visibleFaces()).toEqual(['careful']);
    pixi.placeAt(spot(1, 0, 0, 'curious'), 'happy');
    expect(visibleFaces()).toEqual(['happy']);
    pixi.placeAt(spot(1, 0, 0));
    expect(visibleFaces()).toEqual(['happy']);
  });

  it('the first placeAt snaps, later ones ease over 0.6 s', async () => {
    const { pixi, run } = await setup();
    pixi.placeAt(spot(1, 1, 0));
    expect(worldPosition(pixi.root).distanceTo(new THREE.Vector3(1, 1, 0))).toBeLessThan(1e-6);
    pixi.placeAt(spot(3, 1, 0));
    run(0.3);
    const x = worldPosition(pixi.root).x;
    expect(x).toBeGreaterThan(1.05);
    expect(x).toBeLessThan(2.95);
    run(0.35);
    expect(worldPosition(pixi.root).distanceTo(new THREE.Vector3(3, 1, 0))).toBeLessThan(1e-6);
  });

  it('update keeps pitch and roll at zero while facing the viewer', async () => {
    const { pixi } = await setup();
    pixi.placeAt(spot(0, 1, 0));
    const viewer = new THREE.Vector3(2, 1.7, 2);
    pixi.update(0.05, viewer);
    expect(pixi.root.rotation.x).toBeCloseTo(0, 9);
    expect(pixi.root.rotation.z).toBeCloseTo(0, 9);
    const forward = pixi.root.getWorldDirection(new THREE.Vector3());
    expect(forward.y).toBeCloseTo(0, 9);
    expect(forward.x).toBeCloseTo(Math.SQRT1_2, 6);
    expect(forward.z).toBeCloseTo(Math.SQRT1_2, 6);
  });

  it('bobs 15 mm over 2.4 s when motion is allowed', async () => {
    const { pixi, run } = await setup();
    pixi.placeAt(spot(0, 1, 0));
    let low = Infinity;
    let high = -Infinity;
    for (let i = 0; i < 48; i += 1) {
      run(0.05);
      const y = worldPosition(pixi.root.children[0]!).y;
      low = Math.min(low, y);
      high = Math.max(high, y);
    }
    expect(high - low).toBeGreaterThan(0.025);
    expect(high - low).toBeLessThanOrEqual(0.0301);
  });

  it('reduced motion: no bob, placeAt snaps after the cross-fade', async () => {
    const { pixi, run } = await setup(true);
    pixi.placeAt(spot(1, 1, 0));
    const inner = pixi.root.children[0]!;
    run(1);
    expect(inner.position.y).toBe(0);
    pixi.placeAt(spot(3, 1, 0));
    run(0.1);
    expect(worldPosition(pixi.root).x).toBeCloseTo(1, 6);
    run(0.25);
    expect(worldPosition(pixi.root).x).toBeCloseTo(3, 6);
    expect(inner.position.y).toBe(0);
  });

  it('speaking pulses the face between 1 and 1.06 of its size', async () => {
    const { pixi, run } = await setup();
    pixi.placeAt(spot(0, 1, 0, 'happy'));
    const face = pixi.root.getObjectByName('Face_happy')!;
    const base = face.scale.x;
    pixi.setSpeaking(true);
    let high = 0;
    for (let i = 0; i < 10; i += 1) {
      run(0.025);
      high = Math.max(high, face.scale.x / base);
    }
    expect(high).toBeGreaterThan(1.03);
    expect(high).toBeLessThanOrEqual(1.0601);
    pixi.setSpeaking(false);
    run(0.05);
    expect(face.scale.x / base).toBeCloseTo(1, 9);
  });

  it('dispose removes the root and disposes geometries and materials', async () => {
    const { parent, pixi } = await setup();
    const spies: ReturnType<typeof vi.spyOn>[] = [];
    pixi.root.traverse(object => {
      const mesh = object as THREE.Mesh;
      if (!mesh.isMesh) return;
      spies.push(vi.spyOn(mesh.geometry, 'dispose'));
      spies.push(vi.spyOn(mesh.material as THREE.Material, 'dispose'));
    });
    expect(spies.length).toBeGreaterThan(0);
    pixi.dispose();
    expect(pixi.root.parent).toBeNull();
    expect(parent.children).not.toContain(pixi.root);
    for (const spy of spies) expect(spy).toHaveBeenCalled();
  });
});
