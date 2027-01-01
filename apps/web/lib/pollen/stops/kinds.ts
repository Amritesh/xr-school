/** Two plants in pots: pollen stays on the same plant, and then a bee takes it to another plant. */
import * as THREE from 'three';
import { at, nameTags, paint, quiet, rod } from '../../light-stops/parts';
import { arch, around, createGrains, createTrail, createVisitor, type PollenTools, type Stop } from '../parts';
import { beside, PLACES } from '../pollenPlaces';

const TABLE = 0.62;
const here = (x: number, y: number, ahead = 0.62) => at(beside('kinds', [x, y, ahead]));
/** The big red flower of the explanation, made small: every plant here has the same kind of flower. */
const SMALL = 0.36;
const LEAN = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 0.5);
const BIG = at(PLACES.big_petal).setX(PLACES.big_stigma[0]).setZ(PLACES.big_stigma[2]);
const part = (flower: THREE.Vector3, place: keyof typeof PLACES) => at(PLACES[place]).sub(BIG).multiplyScalar(SMALL).applyQuaternion(LEAN).add(flower);
const [FIRST, SECOND, OTHER] = [here(-0.36, 1.08), here(-0.1, 0.96), here(0.34, 1.05)];

/** The same shape with far fewer corners, for a small copy: corners in the same small cube become one. */
export function lighter(shape: THREE.BufferGeometry, cubes: number): THREE.BufferGeometry {
  const [place, colour] = [shape.getAttribute('position'), shape.getAttribute('color')];
  shape.computeBoundingBox();
  const side = Math.max(...shape.boundingBox!.getSize(new THREE.Vector3()).toArray()) / cubes || 1;
  const [found, as, at, tint, index] = [new Map<string, number>(), [] as number[], [] as number[], [] as number[], [] as number[]];
  for (let i = 0; i < place.count; i += 1) {
    const p = [place.getX(i), place.getY(i), place.getZ(i)];
    const key = p.map(n => Math.round(n / side)).join(' ');
    let one = found.get(key);
    if (one === undefined) {
      found.set(key, one = found.size);
      at.push(...p);
      if (colour) tint.push(colour.getX(i), colour.getY(i), colour.getZ(i));
    }
    as.push(one);
  }
  const count = shape.index?.count ?? place.count;
  for (let i = 0; i < count; i += 3) {
    const [a, b, c] = [0, 1, 2].map(k => as[shape.index ? shape.index.getX(i + k) : i + k]!) as [number, number, number];
    if (a !== b && b !== c && c !== a) index.push(a, b, c);
  }
  const light = new THREE.BufferGeometry();
  light.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  if (colour) light.setAttribute('color', new THREE.Float32BufferAttribute(tint, 3));
  light.setIndex(index);
  light.computeVertexNormals();
  return light;
}

export function createKindsStop(tools: PollenTools): Stop {
  const group = new THREE.Group();
  const [wood, clay, rim, soil, green] = [paint(0xb9793f), paint(0xc8643a), paint(0xa94f2b), paint(0x4a2d18), paint(0x5c8f38)];
  const bench = new THREE.Mesh(new THREE.BoxGeometry(1.06, TABLE, 0.36), wood);
  bench.position.copy(here(0, TABLE / 2));
  group.add(bench);
  const light = new Map<THREE.BufferGeometry, THREE.BufferGeometry>();
  const leaves: [THREE.Vector3, THREE.Vector3, number][] = [];
  const plant = (x: number, flowers: readonly THREE.Vector3[]) => {
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.062, 0.13, 22), clay);
    pot.position.copy(here(x, TABLE + 0.065));
    const edge = new THREE.Mesh(new THREE.CylinderGeometry(0.094, 0.094, 0.026, 22), rim);
    edge.position.copy(here(x, TABLE + 0.125));
    const earth = new THREE.Mesh(new THREE.CylinderGeometry(0.084, 0.084, 0.006, 22), soil);
    earth.position.copy(here(x, TABLE + 0.139));
    const fork = here(x, TABLE + 0.24);
    group.add(pot, edge, earth, rod(here(x, TABLE + 0.12), fork, 0.009, green));
    for (const flower of flowers) {
      const object = new THREE.Group();
      object.position.copy(flower);
      object.quaternion.copy(LEAN);
      object.scale.setScalar(SMALL);
      for (const name of ['Big_Petals', 'Big_Anthers', 'Big_Stigma']) { 
        const one = tools.plainPiece(name);
        one.traverse(node => {
          const mesh = node as THREE.Mesh;
          if (!mesh.isMesh) return;
          if (!light.has(mesh.geometry)) light.set(mesh.geometry, lighter(mesh.geometry, name === 'Big_Petals' ? 44 : 60));
          mesh.geometry = light.get(mesh.geometry)!;
        });
        one.position.sub(BIG);
        object.add(one);
      }
      group.add(object, rod(fork, flower.clone().add(new THREE.Vector3(0, -0.03, -0.015)), 0.0065, green));
    }
    for (let i = 0; i < 9; i += 1) {
      const a = i * 2.4;
      const out = new THREE.Vector3(Math.cos(a), 0.35, Math.sin(a)).normalize();
      leaves.push([fork.clone().add(new THREE.Vector3(Math.cos(a) * 0.03, -0.06 + 0.02 * i, Math.sin(a) * 0.03 - 0.02)), out, 0.17]);
    }
  };
  plant(-0.24, [FIRST, SECOND]);
  plant(0.34, [OTHER]);
  const sprays = tools.sprays?.(leaves);
  if (sprays) group.add(sprays);

  // On the same plant, and over to the other one.
  const same = arch(part(FIRST, 'big_anther'), part(SECOND, 'big_stigma'), 0.09);
  const over = new THREE.CatmullRomCurve3([part(SECOND, 'big_stigma'), here(0.03, 1.22, 0.56), here(0.2, 1.24, 0.56), part(OTHER, 'big_stigma')]);
  const trail = createTrail(16, 0.0065);
  const [stuck, carried] = [createGrains(18), createGrains(18)];
  const bee = createVisitor(tools, 'bee');
  const names = nameTags({ self: 'Self-pollination', cross: 'Cross-pollination', same: 'Same plant', one: 'One plant', other: 'Another plant' });
  group.add(trail.object, stuck.object, carried.object, bee.object, names.object);
  quiet(group);
  let [beat, since] = [-1, 0];
  return {
    group,
    enter() { [beat, since] = [-1, 0]; },
    frame(view) {
      if (view.beat !== beat) { beat = view.beat; since = 0; stuck.clear(); carried.clear(); }
      since += view.dt;
      const still = tools.reducedMotion;
      const crossing = beat === 1;
      trail.show(crossing ? over : same, view.time, still);
      if (!crossing && (still || since > 2) && stuck.object.count === 0) stuck.add(around(part(SECOND, 'big_stigma'), 0.011, 16), 0.0028);
      bee.object.visible = crossing;
      if (crossing) {
        const share = still ? 1 : (since - 0.6) / 3;
        bee.fly(over, share, 5);
        bee.pollen(true);
        bee.beat(view.time, share < 1, still);
        if (share >= 1 && carried.object.count === 0) carried.add(around(part(OTHER, 'big_stigma'), 0.011, 16), 0.0028);
      }
      names.show('self', crossing ? null : here(-0.23, 1.3), view.eye);
      names.show('cross', crossing ? here(0.06, 1.33) : null, view.eye);
      names.show('same', crossing ? null : here(-0.24, TABLE + 0.06, 0.5), view.eye);
      names.show('one', crossing ? here(-0.24, TABLE + 0.06, 0.5) : null, view.eye);
      names.show('other', crossing ? here(0.34, TABLE + 0.06, 0.5) : null, view.eye);
      return {};
    },
    dispose() { names.dispose(); for (const shape of light.values()) shape.dispose(); },
  };
}
