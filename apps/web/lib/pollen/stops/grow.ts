/** The growth cycle, once in the welcome and again at the end of the explanation, in a box of soil: a seed gets water, a plant grows, it flowers and fruits, and there are new seeds. */
import * as THREE from 'three';
import { approach, at, nameTags, paint, quiet, rod, UP } from '../../light-stops/parts';
import { around, createDust, createTrail, createVisitor, type PollenTools, type Stop } from '../parts';
import { beside } from '../pollenPlaces';

const TOP = 0.62;
const here = (x: number, y: number, ahead = 0.62) => at(beside('grow', [x, y, ahead]));
const HOLE = here(0, TOP + 0.015);
const FLOWER = here(0.2, TOP + 0.3, 0.55);
const FRUIT = here(0.23, TOP, 0.55);
const POUR = here(0.225, TOP + 0.3);
const STEM = new THREE.CatmullRomCurve3([here(0, TOP), here(-0.04, TOP + 0.16), here(0.02, TOP + 0.33), here(-0.01, TOP + 0.5)]);
const BRANCH = new THREE.CatmullRomCurve3([STEM.getPoint(0.4), here(0.1, TOP + 0.26, 0.6), FLOWER.clone().add(new THREE.Vector3(0, -0.045, -0.03))]);
/** Where each leaf grows on the stem, which way it turns, how big it is, and when it comes out. */
const LEAVES = [[0.06, -1.1, 0.7, 0.2], [0.12, 1.5, 0.66, 0.32], [0.42, -1.5, 0.72, 0.45], [0.7, 1.7, 0.62, 0.58], [0.82, -1.0, 0.62, 0.7], [1, 0.3, 0.55, 0.8]] as const;
const CYCLE = { seed: here(-0.36, TOP + 0.16), plant: here(-0.3, TOP + 0.62), flower: here(0.32, TOP + 0.62), fruit: here(0.44, TOP + 0.22) };
const NAME = here(0.02, TOP + 0.76);
const LOOP = new THREE.CatmullRomCurve3([CYCLE.seed, CYCLE.plant, CYCLE.flower, CYCLE.fruit, here(0.05, TOP + 0.02, 0.36)], true);
/** The bee comes in from the right. */
const VISIT = new THREE.CatmullRomCurve3([here(0.95, 1.5, 0.9), here(0.55, 1.2, 0.7), FLOWER.clone().add(new THREE.Vector3(0.015, 0.045, 0.03))]);

const seedShape = (long: number) => new THREE.SphereGeometry(long / 2, 14, 10).scale(0.62, 1, 0.3);
/** Half a pumpkin with its cut side to the front, full of seeds. */
function createHalf(size: number) {
  const object = new THREE.Group();
  const [skin, flesh, middle] = [0xf28a1c, 0xffb84a, 0xd9791a].map(colour => paint(colour, { side: THREE.DoubleSide }));
  const shell = new THREE.Mesh(new THREE.SphereGeometry(size, 28, 18, 0, Math.PI).rotateY(Math.PI).scale(1, 0.84, 0.9), skin);
  const disc = (r: number, z: number, material: THREE.Material) => { const one = new THREE.Mesh(new THREE.CircleGeometry(r, 36).scale(1, 0.84, 1), material); one.position.z = z; return one; };
  const seeds = new THREE.InstancedMesh(seedShape(size * 0.24), paint(0xfff3cf, { emissive: 0x6b5a34, emissiveIntensity: 0.35 }), 19);
  const matrix = new THREE.Matrix4();
  for (let i = 0; i < 19; i += 1) {
    const [r, a] = [size * (i === 0 ? 0 : i < 7 ? 0.24 : 0.46), i === 0 ? 0 : i < 7 ? (i * Math.PI) / 3 : (i * Math.PI) / 6];
    seeds.setMatrixAt(i, matrix.makeRotationZ(a - Math.PI / 2).setPosition(r * Math.cos(a), r * Math.sin(a) * 0.84, 0.012));
  }
  object.add(shell, disc(size * 0.97, 0.001, flesh), disc(size * 0.64, 0.004, middle), seeds, rod(new THREE.Vector3(0, size * 0.8, -0.01), new THREE.Vector3(size * 0.1, size * 1.08, -0.01), size * 0.09, paint(0x4f8a34)));
  return object;
}
/** A water can; the spout points to the left. */
function createCan() {
  const object = new THREE.Group();
  const [blue, dark] = [paint(0x1f7fe0), paint(0x1656a8)];
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.062, 0.11, 22), blue);
  const loop = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.008, 8, 22, Math.PI), dark);
  loop.position.set(0.01, 0.055, 0);
  const rose = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.012, 0.022, 16).rotateZ(0.9), dark);
  rose.position.set(-0.142, 0.062, 0);
  object.add(body, loop, rose, rod(new THREE.Vector3(-0.045, -0.03, 0), new THREE.Vector3(-0.135, 0.055, 0), 0.011, blue));
  return { object, mouth: new THREE.Vector3(-0.15, 0.065, 0) };
}

export function createGrowStop(tools: PollenTools): Stop {
  const group = new THREE.Group();
  const still = tools.reducedMotion;
  // ---- the box of soil
  const box = new THREE.Mesh(new THREE.BoxGeometry(0.92, TOP - 0.03, 0.42), paint(0xb9793f));
  box.position.copy(here(0, (TOP - 0.03) / 2));
  const rim = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.05, 0.48), paint(0x8f5a2c));
  rim.position.copy(here(0, TOP - 0.045));
  const soil = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.03, 0.38), paint(0x4a2d18));
  soil.position.copy(here(0, TOP - 0.013));
  // ---- the plant
  const plant = new THREE.Group();
  const green = paint(0x4d9a3a);
  const [stem, branch] = [new THREE.Mesh(new THREE.TubeGeometry(STEM, 40, 0.0085, 8), green), new THREE.Mesh(new THREE.TubeGeometry(BRANCH, 20, 0.006, 8), green)];
  const leaves = LEAVES.map(([along, turn, size, from]) => {
    const leaf = tools.piece('Leaf');
    leaf.position.copy(STEM.getPoint(along));
    leaf.rotation.set(0.35, turn, 0, 'YXZ');
    plant.add(leaf);
    return { leaf, size, from };
  });
  const flower = tools.piece('FemaleFlower');
  flower.position.copy(FLOWER);
  flower.quaternion.setFromUnitVectors(UP, new THREE.Vector3(0.05, 0.69, 0.72).normalize());
  const fruit = tools.piece('Pumpkin');
  plant.add(stem, branch, flower, fruit);
  const half = createHalf(0.135);
  half.position.copy(here(-0.24, TOP + 0.115, 0.52));
  half.rotation.x = -0.12;
  // ---- the seed that is put in, and the water
  const seed = new THREE.Mesh(seedShape(0.062), paint(0xfff3cf, { emissive: 0x6b5a34, emissiveIntensity: 0.35 }));
  const { object: can, mouth } = createCan();
  can.position.copy(POUR);
  const drops = createDust(90, 0.006, 0x4db8ff);
  const trail = createTrail(26, 0.0085);
  const bee = createVisitor(tools, 'bee');
  const names = nameTags({ seed: 'Seed', plant: 'Plant', flower: 'Flower', fruit: 'Fruit', cycle: 'Growth cycle' });
  group.add(box, rim, soil, plant, half, seed, can, drops.object, trail.object, bee.object, names.object);
  quiet(group);

  let [beat, since, rain] = [0, 0, 0];
  const smooth = (from: number, to: number) => THREE.MathUtils.smoothstep(still ? Infinity : since, from, to);
  return {
    group,
    show: view => (view.step === 'round' && view.beat === 0 && !still && since < 3 ? HOLE.clone() : null),
    enter() { drops.clear(); [beat, since] = [-1, 0]; can.rotation.z = 0; },
    frame(view) {
      // The last part, and the second time, show the whole round.
      const part = view.step === 'round' ? view.beat : 2;
      if (part !== beat) { beat = part; since = part === 2 ? 9 : 0; }
      since += view.dt;
      drops.update(view.dt);
      // First the seed, the water and the plant; then the bee, the pumpkin and the whole round.
      const again = beat > 0;
      const grown = again ? 1 : smooth(3, 6.2);
      const ripe = again ? smooth(2, 4) : 0;
      const finished = again && (still || since > 3.6);
      seed.visible = !again && grown < 0.5;
      const falls = still ? 0 : 0.22 * Math.max(0, 1 - since / 1.1);
      seed.position.set(HOLE.x, HOLE.y + falls - (falls > 0 ? 0 : 0.012), HOLE.z);
      can.visible = !again && !still && since > 1.2 && since < 3.8;
      can.rotation.z = can.visible ? approach(can.rotation.z, since < 3.4 ? 0.35 : 0, view.dt * 1.5) : 0;
      if (can.visible && can.rotation.z > 0.2 && (rain += view.dt) > 0.05) {
        rain = 0;
        for (const [i, place] of around(mouth.clone().applyQuaternion(can.quaternion).add(can.position), 0.012, 2, 3 + Math.floor(since * 50) % 90).entries()) drops.emit(place, new THREE.Vector3(-0.12 - i * 0.03, -0.1, 0), 0.75, 1.5);
      }
      plant.visible = grown > 0.02;
      stem.geometry.setDrawRange(0, Math.floor(Math.min(1, grown / 0.85) * 40) * 8 * 6);
      for (const { leaf, size, from } of leaves) {
        const out = THREE.MathUtils.smoothstep(grown, from - 0.1, from + 0.16);
        leaf.visible = out > 0.01;
        leaf.scale.setScalar(Math.max(0.001, size * out));
      }
      const bloom = THREE.MathUtils.smoothstep(grown, 0.84, 1) * (1 - THREE.MathUtils.smoothstep(ripe, 0, 0.25));
      branch.visible = grown > 0.75;
      flower.visible = bloom > 0.01;
      flower.scale.setScalar(Math.max(0.001, 1.25 * bloom));
      fruit.visible = ripe > 0.12;
      fruit.position.copy(FLOWER).lerp(FRUIT, THREE.MathUtils.smoothstep(ripe, 0.1, 0.85));
      fruit.scale.setScalar(0.06 + 0.52 * THREE.MathUtils.smoothstep(ripe, 0.1, 1));
      half.visible = finished;
      bee.object.visible = again && !still && since < 2.4;
      if (bee.object.visible) { const share = since / 1.7; bee.fly(VISIT, share, 3); bee.beat(view.time, share < 1, still); bee.pollen(true); }
      trail.show(finished ? LOOP : null, view.time, still);
      for (const id of ['seed', 'plant', 'flower', 'fruit'] as const) names.show(id, finished ? CYCLE[id].clone().add(new THREE.Vector3(0, 0.05, 0.02)) : null, view.eye);
      names.show('cycle', finished ? NAME : null, view.eye);
      return {};
    },
    dispose() { names.dispose(); },
  };
}
