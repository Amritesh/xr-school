/** Part 3. The child does the work of the bee under the net: pollen from one flower to the next, the tube down to the egg, and a pumpkin grows. */
import * as THREE from 'three';
import { approach, at, nameTags, paint, quiet, rod, type View } from '../../light-stops/parts';
import { around, createBrush, createErrand, createGrains, createLeaves, createVisitor, GOLD, type PollenTools, type Stop } from '../parts';
import { ANTHER, beside, CUT_AT, GROWN_LEAF, GROWN, PLACES, STIGMA } from '../pollenPlaces';
import { createCut, createTip } from './inside';

const WHERE = { take: at(ANTHER), dab: at(STIGMA) };
const REACH = 0.05;
/** Out in the open at first, then in through the open front to the flowers. */
const VISIT = new THREE.CatmullRomCurve3([[-0.75, 1.3, -1.95], [-1.2, 1.05, -2.3], [-1.6, 0.85, -2.6], [-2.1, 0.95, -2.75], [-1.9, 1.15, -2.3], [-1.2, 1.35, -2.0]].map(([x, y, z]) => new THREE.Vector3(x, y, z)), true);

/** A flower that gives pollen: no tiny pumpkin under it, only a stalk, and its anther in the middle. */
function createGiver(tools: PollenTools) {
  const object = new THREE.Group();
  const flower = tools.piece('FemaleFlower');
  flower.traverse(node => {
    const mesh = node as THREE.Mesh;
    if (!mesh.isMesh) return;
    // The same petals, without what is under them.
    const own = (mesh.geometry = mesh.geometry.clone());
    const [places, index] = [own.getAttribute('position'), own.getIndex()];
    if (!index) return;
    mesh.updateMatrix();
    const low = (i: number) => new THREE.Vector3().fromBufferAttribute(places, i).applyMatrix4(mesh.matrix).y < -0.046;
    own.setIndex(Array.from({ length: index.count / 3 }, (_, i) => [0, 1, 2].map(k => index.getX(i * 3 + k))).filter(three => !three.some(low)).flat());
  });
  object.add(flower, rod(new THREE.Vector3(0, -0.05, 0), new THREE.Vector3(0, 0.012, 0), 0.011, paint(GOLD)));
  object.position.copy(WHERE.take);
  object.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0.05, 0.8, 0.6).normalize());
  object.scale.setScalar(1.25);
  const foot = WHERE.take.clone().add(new THREE.Vector3(0.02, -0.75, -0.12));
  const stalk = rod(foot, WHERE.take.clone().add(new THREE.Vector3(0, -0.045, -0.035)), 0.007, paint(0x4d9a3a));
  return { object, stalk };
}

export function createActivityStop(tools: PollenTools): Stop {
  const group = new THREE.Group();
  const brush = createBrush(tools, beside('activity', [0.36, 0.9, 0.3]));
  const errand = createErrand(tools.hands);
  const giver = createGiver(tools);
  const [grains, dabbed] = [createGrains(24), createGrains(20)];
  grains.add(around(WHERE.take, 0.016, 22), 0.0036);
  const cut = createCut(tools, at(CUT_AT).sub(at(PLACES.cut_ovary)));
  const tip = createTip(tools, cut);
  const { group: plants, leaves: [leaf] } = createLeaves(tools, [GROWN_LEAF]);
  const pumpkin = tools.piece('Pumpkin');
  pumpkin.position.copy(at(GROWN));
  const bee = createVisitor(tools, 'bee');
  const names = nameTags({ take: 'Anther', dab: 'Stigma', egg: 'Tiny egg', one: 'Pollination', two: 'Fertilisation' });
  group.add(brush.object, brush.stand, giver.object, giver.stalk, grains.object, dabbed.object, cut.object, plants, pumpkin, bee.object, names.object);
  quiet(group);
  const still = tools.reducedMotion;
  /** The brush has pollen once taking it has counted, so a quick swipe past the anther cannot leave the child stuck. */
  let loaded = false;
  let ripe = 0;
  const go = (ids: readonly (keyof typeof WHERE)[]) => errand.run(ids.map(id => ({ tool: brush.tool, pose: () => brush.to(WHERE[id]), wait: 0.8 })));
  const next = (view: View): keyof typeof WHERE => (view.reached.includes('take') ? 'dab' : 'take');
  const by = (place: THREE.Vector3, x: number, y: number, z = 0) => place.clone().add(new THREE.Vector3(x, y, z));
  return {
    group,
    tools: view => (view.settled ? [] : view.step === 'carry' ? [brush.tool] : view.step === 'tube' ? [tip.tool] : []),
    guide(view) {
      if (view.step === 'carry') return brush.guide(next(view), WHERE[next(view)], 0.055, REACH);
      return view.step === 'tube' ? { id: 'tip', thing: cut.tip, at: cut.tip.position, to: cut.curve.getPoint(1), size: 0.024, near: 0.004 } : null;
    },
    show: view => (view.step === 'plan' ? by(WHERE.dab, 0, 0.04) : view.step === 'grown' && ripe >= 1 ? by(at(GROWN), 0, 0.34) : null),
    enter(view) {
      errand.stop();
      tools.hands.glide(brush.tool, brush.tool.loose!.home, 0);
      loaded = false;
      dabbed.clear();
      tip.set(view.done('tube') ? 1 : 0);
      ripe = view.done('grown') ? 1 : 0;
      leaf!.set(ripe === 1);
    },
    frame(view) {
      errand.update(view.dt);
      tip.update(view.dt);
      const { step } = view;
      const [carrying, pulling] = [step === 'carry', step === 'tube'];
      const later = !carrying && !pulling && step !== 'plan';
      brush.object.visible = brush.stand.visible = carrying || step === 'plan';
      giver.object.visible = giver.stalk.visible = grains.object.visible = !later && !pulling;
      brush.load(loaded || view.settled);
      dabbed.object.visible = carrying;
      cut.object.visible = pulling;
      if (pulling) cut.draw({ grown: tip.grown, joined: tip.grown >= 1 }, view.time);
      names.show('take', carrying ? by(WHERE.take, 0.03, 0.15) : null, view.eye);
      names.show('dab', carrying && !view.settled ? by(WHERE.dab, -0.04, 0.15) : null, view.eye);
      names.show('one', carrying && view.settled ? by(WHERE.dab, -0.04, 0.15) : null, view.eye);
      names.show('egg', pulling && !view.settled ? by(cut.curve.getPoint(1), 0.18, -0.02) : null, view.eye);
      names.show('two', pulling && view.settled ? by(cut.flash.position, 0.17, 0) : null, view.eye);
      // ---- the pumpkin grows, and its leaf lifts to show it
      ripe = !later ? 0 : still ? 1 : approach(ripe, 1, view.dt / 3.5);
      plants.visible = pumpkin.visible = later;
      leaf!.update(view.dt, later);
      pumpkin.scale.setScalar(0.12 + 0.82 * THREE.MathUtils.smoothstep(ripe, 0, 1));
      bee.object.visible = later;
      if (later) { bee.fly(VISIT, still ? 0.4 : (view.time * 0.11) % 1, 3); bee.beat(view.time, true, still); }
      if (view.settled) return {};
      if (pulling) return tip.grown >= 1 ? { goal: 'joined', hold: 0.4 } : tip.waits ? { hint: 'stop' } : {};
      if (!carrying) return {};
      brush.slideAt(WHERE[next(view)]);
      loaded = view.reached.includes('take');
      const on = (['take', 'dab'] as const).find(id => brush.tip.distanceTo(WHERE[id]) < REACH);
      if (on === 'dab' && loaded && dabbed.object.count === 0) dabbed.add(around(WHERE.dab, 0.012, 14), 0.003);
      return !on ? {} : on === 'take' || loaded ? { goal: on, hold: 0.35 } : { hint: 'empty' };
    },
    press(button, view) {
      if (button === 'down') tip.further();
      else if (view.step === 'carry') go(button === 'dab' && !loaded ? ['take', 'dab'] : [button as keyof typeof WHERE]);
    },
    solve(view) { if (view.step === 'carry') go(loaded ? ['dab'] : ['take', 'dab']); else tip.toEnd(); },
    dispose() { names.dispose(); },
  };
}
