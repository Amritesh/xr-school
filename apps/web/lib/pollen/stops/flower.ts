/** One hibiscus five times life size: Pixi shows its four parts, and pollen going from the anther to the stigma. */
import * as THREE from 'three';
import { at, nameTags, quiet } from '../../light-stops/parts';
import { arch, createDust, createGrains, createTrail, createVisitor, onSurface, turnOf, type PollenTools, type Stop } from '../parts';
import { PLACES } from '../pollenPlaces';

const PARTS = ['petals', 'anther', 'stigma', 'ovary'] as const;
const WHERE = { petals: at(PLACES.big_petal), anther: at(PLACES.big_anther), stigma: at(PLACES.big_stigma), ovary: at(PLACES.big_ovary) };
const beside = (part: keyof typeof WHERE, x: number, y: number, z = 0) => WHERE[part].clone().add(new THREE.Vector3(x, y, z));
const NAMED = { petals: beside('petals', 0, -0.13, 0.04), anther: beside('anther', -0.18, 0), stigma: beside('stigma', -0.17, 0.05), ovary: beside('ovary', -0.2, -0.03) };
const PATH = arch(beside('anther', 0.03, 0, 0.035), WHERE.stigma, 0.05);

export function createFlowerStop(tools: PollenTools): Stop {
  const group = new THREE.Group();
  const stigma = tools.piece('Big_Stigma');
  group.add(stigma, ...['Big_Petals', 'Big_Anthers', 'Big_Ovary', 'Big_Stand'].map(tools.piece));
  const [stuck, dust, trail] = [createGrains(30), createDust(60, 0.0055), createTrail(12, 0.007)];
  const bee = createVisitor(tools, 'bee');
  const names = nameTags({ petals: 'Petals', anther: 'Anther', stigma: 'Stigma', ovary: 'Ovary', done: 'Pollination' });
  group.add(stuck.object, dust.object, trail.object, bee.object, names.object);
  quiet(group);
  let [puff, since] = [0, 0];
  return {
    group,
    show: view => (view.step === 'parts' && view.beat > 0 ? WHERE[PARTS[view.beat - 1]!].clone() : null),
    enter() { stuck.clear(); dust.clear(); since = 0; },
    frame(view) {
      dust.update(view.dt);
      const still = tools.reducedMotion;
      const riding = view.step === 'pollination';
      const part = riding ? undefined : PARTS[view.beat - 1];
      since = riding ? since + view.dt : 0;
      // The pollen goes over first; then the whole thing gets its name.
      const landed = riding && (still || since > 3.5);
      for (const id of PARTS) names.show(id, part === id || (riding && (id === 'anther' || (id === 'stigma' && !landed))) ? NAMED[id] : null, view.eye);
      names.show('done', landed ? NAMED.stigma : null, view.eye);
      trail.show(riding ? PATH : null, view.time, still);
      if ((part === 'stigma' || landed) && stuck.object.count === 0) stuck.add(onSurface(stigma, WHERE.stigma, 0.09, 26), 0.0052);
      if (part === 'anther' && !still && (puff += view.dt) > 0.12) {
        puff = 0;
        const a = view.time * 7;
        dust.emit(beside('anther', 0.03 + Math.sin(a) * 0.05, 0.03 * Math.cos(a * 1.7), 0.035 + Math.cos(a) * 0.05), new THREE.Vector3(Math.sin(a) * 0.06, 0.08, Math.cos(a) * 0.06), 1.5, 0.16);
      }
      bee.object.visible = part === 'petals';
      if (part === 'petals') {
        bee.object.position.copy(beside('petals', 0.06 + (still ? 0 : 0.02 * Math.sin(view.time * 1.3)), 0.16 + (still ? 0 : 0.012 * Math.sin(view.time * 3)), 0.05));
        bee.object.quaternion.copy(turnOf(new THREE.Vector3(-1, 0.1, -0.35)));
        bee.object.scale.setScalar(6);
        bee.beat(view.time, true, still);
        bee.pollen(false);
      }
      return {};
    },
    dispose() { names.dispose(); },
  };
}
