/**
 * Each card is seen only from outside its crown, which halves the work for a headset.
 * The leaves of the trees and of the hibiscus bushes: painted sprays of leaves on small bent cards, all in one draw. Close
 * up a child sees single leaves with veins; far away they are a full, leafy crown.
 */
import * as THREE from 'three';
import type { Vec3 } from '../optics/rays';
import anchors from './gardenAnchors.json';
import { createChance } from './parts';
import { SUN } from './pollenPlaces';

export const SPRAYS_URL = '/models/plant-pollination/leaf-sprays.webp';
/** The round parts of each tree, as place and size, and the bushes. gardenAnchors.json has them from the model. */
const TREES = anchors.trees as unknown as readonly (readonly (readonly [number, number, number, number])[])[];
const BUSHES = anchors.bushes as unknown as readonly { readonly at: Vec3; readonly wide: number; readonly high: number }[];
/** What must stay free of leaves: the flowers of the bushes, and the bird's place. */
const CLEAR: readonly (readonly [Vec3, number])[] = [[anchors.places.redA as unknown as Vec3, 0.13], [anchors.places.redB as unknown as Vec3, 0.2], [anchors.places.pink as unknown as Vec3, 0.13]];

const sunny = new THREE.Vector3(...SUN).normalize();
const [UP, X] = [new THREE.Vector3(0, 1, 0), new THREE.Vector3(1, 0, 0)];

interface Kind { readonly left: number; readonly dark: THREE.Color; readonly light: THREE.Color; readonly bend: number; /** The stem is at the card's edge, not in its middle. */ readonly stem: boolean }
const TREE: Kind = { left: 0, dark: new THREE.Color(0x0a3012), light: new THREE.Color(0x8fce3a), bend: 0.16, stem: false };
const BUSH: Kind = { left: 0.5, dark: new THREE.Color(0x0a2c12), light: new THREE.Color(0x6fae34), bend: 0.2, stem: true };

/** Collects cards into one shape. `out` is away from the middle of the crown, and `deep` how far inside it is, where less light comes. */
function createCards(chance: () => number) {
  const [at, uv, colour, index]: [number[], number[], number[], number[]] = [[], [], [], []];
  const spread = () => chance() + chance() + chance() - 1.5;
  const tint = new THREE.Color();
  const card = (place: THREE.Vector3, out: THREE.Vector3, size: number, deep: number, kind: Kind) => {
    const face = out.clone().add(new THREE.Vector3(spread(), spread() + 0.25, spread()).multiplyScalar(0.55)).normalize();
    const along = new THREE.Vector3().crossVectors(face, Math.abs(face.y) > 0.9 ? X : UP).normalize();
    const turn = kind.stem ? Math.PI / 2 + 0.9 * spread() : chance() * Math.PI * 2;
    along.applyAxisAngle(face, turn);
    const across = new THREE.Vector3().crossVectors(face, along);
    const bright = THREE.MathUtils.clamp(0.44 + 0.42 * out.dot(sunny) + 0.14 * out.y + 0.34 * spread() - 0.5 * deep, 0.06, 1);
    const first = at.length / 3;
    for (let i = 0; i < 3; i += 1) for (const v of [0, 1]) {
      const u = i / 2;
      const p = place.clone().addScaledVector(along, (kind.stem ? u - 0.15 : u - 0.5) * size).addScaledVector(across, (v - 0.5) * size).addScaledVector(face, -kind.bend * size * (kind.stem ? u * u : (u - 0.5) ** 2 * 2));
      at.push(p.x, p.y, p.z);
      uv.push(kind.left + 0.004 + u * 0.492, v);
      tint.copy(kind.dark).lerp(kind.light, THREE.MathUtils.clamp(bright + (v - 0.5) * 0.06, 0, 1));
      colour.push(tint.r, tint.g, tint.b);
    }
    index.push(first, first + 2, first + 1, first + 2, first + 3, first + 1, first + 2, first + 4, first + 3, first + 4, first + 5, first + 3);
  };
  return {
    card, spread,
    shape() {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
      geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      geometry.setAttribute('color', new THREE.Float32BufferAttribute(colour, 3));
      geometry.setIndex(index);
      return geometry;
    },
  };
}
/** Sprays of bush leaves on a small plant: where each starts, and which way it looks. */
export function createSprays(places: readonly (readonly [THREE.Vector3, THREE.Vector3, number])[], material: THREE.Material): THREE.Mesh {
  const { card, shape } = createCards(createChance(5));
  for (const [place, out, size] of places) card(place, out, size, 0, BUSH);
  return new THREE.Mesh(shape(), material);
}

/** Every card of every tree and bush in one shape. */
export function foliageGeometry(): THREE.BufferGeometry {
  const chance = createChance(29);
  const { card, spread, shape } = createCards(chance);
  const way = () => new THREE.Vector3(spread(), spread(), spread()).normalize();
  for (const blobs of TREES) for (const [x, y, z, r] of blobs) {
    const count = Math.round(28 * r * r);
    for (let i = 0; i < count; i += 1) {
      // Evenly round the crown, so that it has no holes.
      const y0 = 1 - (2 * (i + 0.5)) / count;
      const turn = i * 2.39996;
      const out = new THREE.Vector3(Math.cos(turn) * Math.sqrt(1 - y0 * y0), y0, Math.sin(turn) * Math.sqrt(1 - y0 * y0)).addScaledVector(way(), 0.16).normalize();
      const k = 0.76 + 0.3 * Math.sqrt(chance());
      const place = new THREE.Vector3(x, y, z).addScaledVector(out, r * k);
      // Inside the next round part nobody would see it.
      if (blobs.some(([bx, by, bz, br]) => place.distanceTo(new THREE.Vector3(bx, by, bz)) < br * 0.55)) continue;
      card(place, out, r * (0.62 + 0.28 * chance()), 1.5 * (1.06 - k), TREE);
    }
  }
  for (const { at: [x, y, z], wide, high } of BUSHES) for (let i = 0; i < 330; i += 1) {
    const out = way();
    const k = 0.45 + 0.5 * Math.sqrt(chance());
    const place = new THREE.Vector3(x + out.x * wide * k, y + high * (0.56 + 0.44 * out.y * k), z + out.z * wide * k);
    if (place.y < 0.16 || CLEAR.some(([free, gap]) => place.distanceTo(new THREE.Vector3(...free)) < gap)) continue;
    card(place, out, 0.3 + 0.1 * chance(), 1.5 * (0.95 - k), BUSH);
  }
  return shape();
}

/** One material for every leaf of this kind in the chapter. */
export function foliageMaterial(): THREE.MeshBasicMaterial {
  const map = new THREE.TextureLoader().load(SPRAYS_URL);
  map.anisotropy = 4;
  // The soft edge must not make the picture itself see-through, or the white page shows as dots round the leaves.
  const solid = { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.ZeroFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor } as const;
  const material = new THREE.MeshBasicMaterial({ ...solid, map, vertexColors: true, alphaTest: 0.45, alphaToCoverage: true, name: 'Foliage' });
  // The picture keeps how light a leaf is in red and where there is a leaf in green, so its edges never turn dark or white.
  material.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `
      vec4 spray = texture2D(map, vMapUv);
      vec2 wide = fwidth(vMapUv * vec2(1024.0, 512.0));
      diffuseColor.a = min(1.0, spray.g * (1.0 + 0.22 * max(0.0, log2(max(wide.x, wide.y)))));
      float light = spray.r / max(spray.g, 0.05);
      diffuseColor.rgb *= 0.35 + 1.45 * light * light + vec3(0.10, 0.06, 0.0) * light;`);
  };
  return material;
}

export function createFoliage(material: THREE.Material): THREE.Mesh {
  const mesh = new THREE.Mesh(foliageGeometry(), material);
  mesh.name = 'Foliage';
  // Last of the solid things: what hides behind a wall, a crown or a flower then costs nothing.
  mesh.renderOrder = 1;
  mesh.raycast = () => undefined;
  // The dark inside of each bush, seen between its leaves.
  const inside = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 16, 10), new THREE.MeshBasicMaterial({ color: 0x143f1a, name: 'BushInside' }), BUSHES.length);
  BUSHES.forEach(({ at: [x, y, z], wide, high }, i) => inside.setMatrixAt(i, new THREE.Matrix4().makeScale(wide * 0.6, high * 0.3, wide * 0.6).setPosition(x, y + high * 0.52, z)));
  inside.raycast = () => undefined;
  mesh.add(inside);
  return mesh;
}
