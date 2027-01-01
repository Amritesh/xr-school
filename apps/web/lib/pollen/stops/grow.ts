/** The growth cycle, once in the welcome and again at the end of the explanation, in a box of soil: a seed gets water, a plant grows, it flowers and fruits, and there are new seeds. */
import * as THREE from 'three';
import { approach, at, nameTags, paint, quiet, rod, UP } from '../../light-stops/parts';
import { around, createChance, createDust, createTrail, createVisitor, type PollenTools, type Stop } from '../parts';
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

/** Three glass-fronted places in one block of soil: a seed, a seed with its root, and a small plant with its shoot and first two leaves. */
function createTank() {
  const object = new THREE.Group();
  const [low, high, front] = [TOP, TOP + 0.27, 0.53];
  const [soil, cream, green, stone] = [paint(0x4a2b17), paint(0xfff0c8, { emissive: 0x6b5a34, emissiveIntensity: 0.35 }), paint(0x5fb53c), paint(0x8a6a4c)];
  const block = new THREE.Mesh(new THREE.BoxGeometry(0.9, high - low, 0.14), soil);
  block.position.copy(here(0, (low + high) / 2, front + 0.07));
  object.add(block);
  const chance = createChance(13);
  const stones = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), stone, 46);
  const matrix = new THREE.Matrix4();
  for (let i = 0; i < 46; i += 1) { const r = 0.003 + 0.006 * chance(); stones.setMatrixAt(i, matrix.makeScale(r, r * 0.8, 0.003).setPosition(here((chance() - 0.5) * 0.86, low + 0.015 + chance() * (high - low - 0.03), front))); }
  object.add(stones);
  const frame = paint(0xdff3ff);
  for (const [x, y, w, h] of [[0, low, 0.93, 0.016], [-0.457, (low + high) / 2, 0.016, high - low], [0.457, (low + high) / 2, 0.016, high - low], [-0.15, (low + high) / 2, 0.006, high - low], [0.15, (low + high) / 2, 0.006, high - low]] as const) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.02), frame);
    bar.position.copy(here(x, y, front - 0.004));
    object.add(bar);
  }
  const plants = [-0.3, 0, 0.3].map((x, stage) => {
    const from = here(x, high - 0.075, front - 0.012);
    const go = (dx: number, dy: number) => from.clone().add(new THREE.Vector3(dx, dy, 0));
    const seed = new THREE.Mesh(seedShape(0.05), cream);
    seed.position.copy(from);
    seed.rotation.z = 0.35;
    object.add(seed);
    const grow = (points: THREE.Vector3[], r: number, material: THREE.Material) => {
      const mesh = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 30, r, 7), material);
      object.add(mesh);
      return { to(share: number) { mesh.visible = share > 0.02; mesh.geometry.setDrawRange(0, Math.floor(Math.min(1, share) * 30) * 7 * 6); } };
    };
    const roots = stage === 0 ? [] : [
      grow([go(0, -0.018), go(0.006, -0.06), go(-0.008, -0.11), go(0.002, -0.17)], 0.0048, cream),
      ...[[-1, -0.05], [1, -0.075], [-1, -0.1], [1, -0.125]].map(([side, y]) => grow([go(0, y!), go(side! * 0.03, y! - 0.014), go(side! * 0.055, y! - 0.035)], 0.0024, cream)),
    ];
    const stem = stage < 2 ? null : grow([go(0, 0.014), go(-0.012, 0.07), go(0.004, 0.15), go(0, 0.24)], 0.0062, green);
    const leaves = stage < 2 ? [] : [-1, 1].map(side => {
      const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.045, 18, 10).scale(1, 0.16, 0.58).translate(side * 0.045, 0, 0), green);
      leaf.position.copy(go(0, 0.24));
      leaf.rotation.set(0.5, 0, side * 0.42);
      object.add(leaf);
      return leaf;
    });
    return { from, roots, stem, leaves };
  });
  return {
    object,
    over: (stage: number, up: number) => plants[stage]!.from.clone().add(new THREE.Vector3(0, up + 0.02, 0.02)),
    /** How far the roots have come down and the shoot has come up, 0 to 1. */
    draw(down: number, up: number) {
      for (const { roots, stem, leaves } of plants) {
        const mine = stem ? Math.min(down, up > 0 ? 1 : 0) : down;
        roots.forEach((root, i) => root.to(i === 0 ? mine * 1.4 : (mine - 0.45) * 2.2));
        stem?.to(up * 1.3);
        for (const leaf of leaves) { const out = THREE.MathUtils.smoothstep(up, 0.6, 1); leaf.visible = out > 0.02; leaf.scale.setScalar(Math.max(0.001, out)); }
      }
    },
  };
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
  // ---- a seed that sprouts, seen through glass
  const tank = createTank();
  const names = nameTags({ first: '1. Seed', root: '2. Root', shoot: '3. Shoot', seed: 'Seed', plant: 'Plant', flower: 'Flower', fruit: 'Fruit', cycle: 'Growth cycle' });
  group.add(box, rim, soil, plant, half, seed, can, drops.object, trail.object, bee.object, tank.object, names.object);
  quiet(group);

  let [beat, since, rain] = [0, 0, 0];
  const smooth = (from: number, to: number) => THREE.MathUtils.smoothstep(still ? Infinity : since, from, to);
  return {
    group,
    show: view => (view.step === 'round' && view.beat === 0 && !still && since < 3 ? HOLE.clone() : null),
    enter() { drops.clear(); [beat, since] = [-1, 0]; can.rotation.z = 0; },
    frame(view) {
      // The last part, and the second time, show the whole round.
      const sprouting = view.step === 'cycle' && view.beat < 2;
      const part = view.step === 'round' ? view.beat : sprouting ? 3 + view.beat : 2;
      if (part !== beat) { beat = part; since = part === 2 ? 9 : 0; }
      since += view.dt;
      tank.object.visible = sprouting;
      if (sprouting) {
        for (const one of [plant, half, seed, can, bee.object]) one.visible = false;
        trail.show(null, view.time, still);
        drops.update(view.dt);
        const [down, up] = part === 3 ? [smooth(1.6, 4.6), 0] : [1, smooth(0.6, 3.8)];
        tank.draw(down, up);
        for (const id of ['seed', 'plant', 'flower', 'fruit', 'cycle'] as const) names.show(id, null, view.eye);
        names.show('first', tank.over(0, 0.11), view.eye);
        names.show('root', down > 0.2 ? tank.over(1, 0.11) : null, view.eye);
        names.show('shoot', up > 0.5 ? tank.over(2, 0.33) : null, view.eye);
        return {};
      }
      for (const id of ['first', 'root', 'shoot'] as const) names.show(id, null, view.eye);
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
