import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createFlameField, createFlameGeometry, flameProfile } from '../../apps/web/lib/combustionFlame';

/** Largest distance from the Y axis among vertices at each ring height, bottom to top. */
function ringRadii(geometry: THREE.BufferGeometry): number[] {
  const position = geometry.getAttribute('position');
  const rings = new Map<string, number>();
  for (let i = 0; i < position.count; i += 1) {
    const key = position.getY(i).toFixed(6);
    rings.set(key, Math.max(rings.get(key) ?? 0, Math.hypot(position.getX(i), position.getZ(i))));
  }
  return [...rings.entries()].sort((a, b) => Number(a[0]) - Number(b[0])).map(([, r]) => r);
}

describe('combustion flame', () => {
  it('flameProfile matches the Blender script', () => {
    expect(flameProfile(0)).toBe(0);
    expect(flameProfile(1)).toBe(0);
    // Values computed with flame_profile() from scripts/blender/build_combustion_lab.py.
    expect(flameProfile(0.2, 0.38, 0.55)).toBeCloseTo(0.8386599465996597, 6);
    expect(flameProfile(0.6, 0.38, 0.55)).toBeCloseTo(0.6509428198195586, 6);
    let best = 0;
    let bestT = 0;
    for (let i = 0; i <= 1000; i += 1) {
      const value = flameProfile(i / 1000, 0.38, 0.55);
      if (value > best) { best = value; bestT = i / 1000; }
    }
    expect(bestT).toBeGreaterThanOrEqual(0.25);
    expect(bestT).toBeLessThanOrEqual(0.45);
  });

  it('geometry is a tapered teardrop, not a cone', () => {
    const radii = ringRadii(createFlameGeometry(0.1, 0.02, 0, 0.38, 0.55, 24, 26));
    const max = Math.max(...radii);
    expect(max).toBeCloseTo(0.02, 4);
    // Rounded base: the first ring above the base is far narrower than the widest ring.
    expect(radii[1]! * 1.3).toBeLessThan(max);
    // Tapering tip.
    expect(radii[Math.round(radii.length * 0.9)]!).toBeLessThan(0.5 * max);
  });

  it('intensity fades over the given time and settles exactly', () => {
    const field = createFlameField();
    const flame = field.add('candle', new THREE.Vector3());
    expect(flame.intensity()).toBe(1);
    flame.setIntensity(0, 0.6);
    field.update(0.3);
    expect(flame.intensity()).toBeGreaterThan(0.3);
    expect(flame.intensity()).toBeLessThan(0.7);
    field.update(0.4);
    expect(flame.intensity()).toBe(0);
  });

  it('flame settles to reducer state after interrupted fades', () => {
    const field = createFlameField();
    const flame = field.add('candle', new THREE.Vector3());
    flame.setIntensity(0, 0.6);
    field.update(0.2);
    flame.setIntensity(1, 0.6);
    field.update(1);
    expect(flame.intensity()).toBe(1);
    flame.setIntensity(0, 0.6);
    flame.setIntensity(0, 0.6);
    field.update(1);
    expect(flame.intensity()).toBe(0);
  });

  it('writes each flame intensity into every zone mesh of its variant', () => {
    const field = createFlameField();
    field.add('candle', new THREE.Vector3());
    const flame = field.add('candle', new THREE.Vector3(1, 0, 0));
    flame.setIntensity(0, 0);
    field.update(0.01);
    const meshes = field.object.children as THREE.InstancedMesh[];
    expect(meshes).toHaveLength(3);
    for (const mesh of meshes) {
      expect(mesh.count).toBe(2);
      const attribute = mesh.geometry.getAttribute('aIntensity') as THREE.InstancedBufferAttribute;
      expect(attribute.getX(0)).toBe(1);
      expect(attribute.getX(1)).toBe(0);
    }
  });

  it('fourteen gas flames cost two draw calls', () => {
    const field = createFlameField();
    for (let i = 0; i < 14; i += 1) field.add('gas', new THREE.Vector3(i * 0.01, 0, 0), 0.35);
    expect(field.object.children).toHaveLength(2);
    for (const mesh of field.object.children as THREE.InstancedMesh[]) expect(mesh.count).toBe(14);
  });

  it('reduced motion lowers sway', () => {
    const field = createFlameField();
    field.add('sooty', new THREE.Vector3());
    const mesh = field.object.children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
    const normal = mesh.material.uniforms.uSway!.value as number;
    field.setReducedMotion(true);
    expect(mesh.material.uniforms.uSway!.value).toBeCloseTo(normal * 0.3, 6);
    const reduced = createFlameField({ reducedMotion: true });
    reduced.add('sooty', new THREE.Vector3());
    const reducedMesh = reduced.object.children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
    expect(reducedMesh.material.uniforms.uSway!.value).toBeCloseTo(normal * 0.3, 6);
  });
});
