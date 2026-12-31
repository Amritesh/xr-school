/** The welcome, with the chapter's name on a sign. Then two pumpkin plants: the pumpkins, the plant under the net, and the bee that cannot get in. */
import * as THREE from 'three';
import { at, quiet } from '../../light-stops/parts';
import { createWorldTag } from '../../optics/worldTag';
import { createLeaves, createVisitor, type PollenTools, type Stop } from '../parts';
import { LEAVES, PLACES } from '../pollenPlaces';

/** The bee tries the net, turns back, and tries again. */
const PATH = new THREE.CatmullRomCurve3(([
  [0.25, 1.35, -1.9], [-0.35, 1.05, -2.05], [-0.62, 0.8, -2.36], [-0.42, 0.95, -2.15], [-0.72, 0.98, -2.34], [-0.4, 1.12, -2.1], [0.1, 1.3, -1.9],
] as const).map(place => new THREE.Vector3(...place)), true);

export function createVineStop(tools: PollenTools): Stop {
  const group = new THREE.Group();
  const { group: plants, leaves } = createLeaves(tools, LEAVES);
  const bee = createVisitor(tools, 'bee');
  const tag = createWorldTag('#FFFFFF');
  tag.setText('Bee, shown bigger');
  const sign = createWorldTag('#FFC300');
  sign.setText('Plant Pollination');
  sign.object.position.set(0.1, 1.62, -3.3);
  group.add(plants, bee.object, tag.object, sign.object);
  quiet(group);
  let since = 0;
  return {
    group,
    show: view => (view.step !== 'plants' ? null : view.beat === 0 ? at(PLACES.pumpkin1).setY(0.62) : view.beat === 1 ? new THREE.Vector3(-1.5, 1.2, -2.6) : null),
    enter() { since = 0; for (const leaf of leaves) leaf.set(false); },
    frame(view) {
      // The leaves over the pumpkins are held up while Pixi talks about them.
      for (const leaf of leaves) leaf.update(view.dt, view.step === 'plants' && view.beat === 0);
      sign.object.visible = view.step === 'hello' && view.beat === 1;
      sign.face(view.eye, 0.16);
      const flying = view.step === 'plants' && view.beat === 2;
      bee.object.visible = tag.object.visible = flying;
      since = flying ? since + view.dt : 0;
      if (!flying) return {};
      bee.fly(PATH, tools.reducedMotion ? 0.27 : (since / 7) % 1, 9);
      bee.beat(view.time, true, tools.reducedMotion);
      tag.object.position.copy(bee.object.position).y += 0.2;
      tag.face(view.eye, 0.035);
      return {};
    },
    dispose() { tag.dispose(); sign.dispose(); },
  };
}
