/** Inside a flower, much bigger than life: the pollen lands, a tube grows down to the egg, they join, and the fruit swells. */
import * as THREE from 'three';
import type { Tool } from '../../hands/handTools';
import { approach, at, nameTags, paint, quiet, type View } from '../../light-stops/parts';
import type { PollenTools, Stop } from '../parts';
import { PLACES, TUBE } from '../pollenPlaces';

const PIECES = 72;
/** The flower cut in half. It was made to stand on the table; `shift` puts it elsewhere. */
export function createCut(tools: PollenTools, shift = new THREE.Vector3()) {
  const curve = new THREE.CatmullRomCurve3(TUBE.map(place => at(place).add(shift)));
  const heart = at(PLACES.cut_ovary).add(shift);
  const object = new THREE.Group();
  const [petals, stigma, ovary, ovules, green] = ['Cut_Petals', 'Cut_Stigma', 'Cut_Ovary', 'Cut_Ovules', 'Cut_Green'].map(tools.piece) as [THREE.Group, THREE.Group, THREE.Group, THREE.Group, THREE.Group];
  const swell = new THREE.Group();
  swell.position.copy(heart);
  for (const one of [petals, stigma, green]) one.position.add(shift);
  for (const one of [ovary, ovules]) { one.position.sub(at(PLACES.cut_ovary)); swell.add(one); }
  const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, PIECES, 0.0046, 8), paint(0x21c45a, { emissive: 0x0f7a34, emissiveIntensity: 0.4 }));
  const grain = new THREE.Mesh(new THREE.SphereGeometry(0.012, 18, 12), paint(0xffc21a));
  const tip = new THREE.Mesh(new THREE.SphereGeometry(0.0085, 14, 10), paint(0x37e070, { emissive: 0x1a9a48, emissiveIntensity: 0.5 }));
  const flash = new THREE.Mesh(new THREE.SphereGeometry(0.02, 16, 12), new THREE.MeshBasicMaterial({ color: 0xfff2a0, transparent: true, opacity: 0.8, depthTest: false }));
  flash.position.copy(curve.getPoint(1));
  flash.renderOrder = 30;
  object.add(petals, stigma, swell, green, tube, grain, tip, flash);
  return {
    object, curve, heart, tip, flash, swell,
    /** `grown` is how far the tube has come; `falls` how high the pollen still is. `ripe`: only the fruit is left. */
    draw({ grown, falls = 0, joined, ripe = false }: { grown: number; falls?: number; joined: boolean; ripe?: boolean }, time: number) {
      tube.visible = grown > 0.01 && !ripe;
      tube.geometry.setDrawRange(0, Math.floor(grown * PIECES) * 8 * 6);
      tip.position.copy(curve.getPoint(grown));
      tip.visible = grain.visible = petals.visible = stigma.visible = !ripe;
      grain.position.copy(curve.getPoint(0)).y += falls;
      flash.visible = joined && !ripe;
      flash.scale.setScalar(tools.reducedMotion ? 1 : 1 + 0.25 * Math.sin(time * 5));
    },
  };
}
export type Cut = ReturnType<typeof createCut>;

/** The green tip, which the child pulls down. It follows the hand along the tube a little at a time, so it cannot jump to the end. */
export function createTip(tools: PollenTools, cut: Cut) {
  let [grown, aim] = [0, 0];
  const follow = (gap: (place: THREE.Vector3) => number) => {
    let [best, least] = [grown, gap(cut.curve.getPoint(grown))];
    for (let t = grown; t <= Math.min(1, grown + 0.16); t += 0.01) { const now = gap(cut.curve.getPoint(t)); if (now < least) [best, least] = [t, now]; }
    grown = aim = Math.max(grown, best > 0.985 ? 1 : best);
  };
  const tool: Tool = {
    id: 'tip', object: cut.tip, grip: new THREE.Vector3(), size: 0.035, mark: 0.03,
    fixed: { start: () => undefined, move: (hand, ray, kind) => follow(place => (kind === 'near' ? place.distanceTo(hand.position) : ray.distanceToPoint(place))) },
    click: () => Math.floor(grown * 12),
  };
  return {
    tool,
    get grown() { return grown; },
    /** Let go half way: the child may need a word. */
    get waits() { return grown > 0.2 && grown < 1 && tools.hands.held !== tool && aim === grown; },
    set(to: number) { grown = aim = to; },
    further() { aim = Math.min(1, Math.ceil((grown + 0.26) * 4) / 4); },
    toEnd() { aim = 1; },
    update(dt: number) { if (aim > grown) grown = tools.reducedMotion ? aim : approach(grown, aim, dt * 0.45); },
  };
}

export function createInsideStop(tools: PollenTools): Stop {
  const group = new THREE.Group();
  const cut = createCut(tools);
  // What the ovary becomes in the end.
  const whole = tools.piece('Pumpkin');
  whole.position.copy(cut.heart).add(new THREE.Vector3(0.3, -0.09, 0));
  const names = nameTags({ pollen: 'Pollen', egg: 'Tiny egg', join: 'Fertilisation', seeds: 'Seeds', fruit: 'Fruit' });
  group.add(cut.object, whole, names.object);
  quiet(group);
  let [beat, since] = [0, 0];
  const still = tools.reducedMotion;
  const by = (place: THREE.Vector3, x: number, y: number, z = 0) => place.clone().add(new THREE.Vector3(x, y, z));
  return {
    group,
    show: view => (view.beat === 0 ? by(cut.curve.getPoint(0), 0, 0.03) : view.beat === 2 ? cut.curve.getPoint(1) : null),
    enter() { since = 0; },
    frame(view: View) {
      if (view.beat !== beat) { beat = view.beat; since = 0; }
      since += view.dt;
      const ripe = beat === 3;
      cut.draw({ grown: beat === 0 ? 0 : beat === 1 && !still ? Math.min(1, since / 3.2) : 1, falls: beat === 0 && !still ? 0.16 * Math.max(0, 1 - since / 1.6) : 0, joined: beat === 2, ripe }, view.time);
      const big = ripe ? 1.45 : 1;
      cut.swell.scale.setScalar(still || !ripe ? big : approach(cut.swell.scale.x, big, view.dt * 0.6));
      const orange = ripe ? (still ? 1 : THREE.MathUtils.smoothstep(since, 1.2, 2.8)) : 0;
      whole.visible = orange > 0.01;
      whole.scale.setScalar(Math.max(0.001, 0.62 * orange));
      names.show('pollen', beat === 0 ? by(cut.curve.getPoint(0), 0.13, 0.05) : null, view.eye);
      names.show('egg', beat === 1 ? by(cut.curve.getPoint(1), 0.18, -0.02) : null, view.eye);
      names.show('join', beat === 2 ? by(cut.flash.position, 0.17, 0) : null, view.eye);
      names.show('seeds', ripe ? by(cut.heart, -0.21, 0.02, 0.1) : null, view.eye);
      names.show('fruit', orange > 0.9 ? by(whole.position, 0, 0.27) : null, view.eye);
      return {};
    },
    dispose() { names.dispose(); },
  };
}
