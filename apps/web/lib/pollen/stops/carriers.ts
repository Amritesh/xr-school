/** Who carries pollen: a bee goes from one pumpkin flower to the next; then a butterfly, a bird and the wind, all in one view. */
import * as THREE from 'three';
import { at, nameTags, paint, quiet, rod } from '../../light-stops/parts';
import { around, createChance, createDust, createGrains, createVisitor, GOLD, type PollenTools, type Stop } from '../parts';
import { GRASS, GROUND, PLACES } from '../pollenPlaces';

const [MALE, FEMALE] = [at(PLACES.male), at(PLACES.female)];
const ON_MALE = MALE.clone().add(new THREE.Vector3(0.02, 0.035, 0.02));
/** The bee comes in from the right, and then goes over to the next flower. */
const IN = new THREE.CatmullRomCurve3([new THREE.Vector3(2.0, 1.1, -2.3), new THREE.Vector3(1.7, 0.85, -2.45), ON_MALE]);
const ACROSS = new THREE.CatmullRomCurve3([ON_MALE, new THREE.Vector3(1.22, 0.72, -2.52), new THREE.Vector3(1.05, 0.72, -2.55), FEMALE.clone().add(new THREE.Vector3(0.01, 0.035, 0.02))]);
const BUTTERFLY = at(PLACES.potMarigold).add(new THREE.Vector3(0.006, 0.05, 0));

/** A stem of tall grass, whose hanging anthers give their pollen to the wind. */
function createGrass(): THREE.Group {
  const group = new THREE.Group();
  const [green, gold] = [paint(0x6fa83a), paint(GOLD)];
  const top = at(GRASS);
  group.add(rod(top.clone().setY(GROUND), top, 0.006, green));
  for (let i = 0; i < 9; i += 1) {
    const from = top.clone().add(new THREE.Vector3(0, -0.02 - i * 0.026, 0));
    const to = from.clone().add(new THREE.Vector3((i % 2 ? 1 : -1) * (0.03 + i * 0.006), -0.012, 0.012));
    group.add(rod(from, to, 0.004, green), rod(to, to.clone().add(new THREE.Vector3(0.004, -0.024, 0)), 0.0055, gold));
  }
  for (const [x, up] of [[-0.2, 0.42], [0.22, 0.55]] as const) group.add(rod(new THREE.Vector3(top.x, up - 0.2, top.z), new THREE.Vector3(top.x + x, up + 0.12, top.z + 0.05), 0.007, green));
  return group;
}

export function createCarriersStop(tools: PollenTools): Stop {
  const group = new THREE.Group();
  const [bee, butterfly, bird] = [createVisitor(tools, 'bee'), createVisitor(tools, 'butterfly'), createVisitor(tools, 'bird')];
  const [rubbed, dust] = [createGrains(24), createDust(160, 0.0065)];
  const grass = createGrass();
  const names = nameTags({ bee: 'Bee', stigma: 'Stigma', butterfly: 'Butterfly', bird: 'Bird', wind: 'Wind' });
  const chance = createChance(3);
  group.add(bee.object, butterfly.object, bird.object, grass, rubbed.object, dust.object, names.object);
  quiet(group);
  let [beat, since, blown] = [0, 0, 0];
  return {
    group,
    enter() { since = 0; rubbed.clear(); dust.clear(); },
    frame(view) {
      if (view.beat !== beat) { beat = view.beat; since = 0; }
      since += view.dt;
      dust.update(view.dt);
      const still = tools.reducedMotion;
      const visiting = view.step === 'bee';
      const share = still ? 1 : since / 2.7;
      bee.object.visible = visiting;
      butterfly.object.visible = bird.object.visible = grass.visible = !visiting;
      const landed = share >= 1;
      if (visiting) {
        bee.fly(beat === 1 ? ACROSS : IN, share, 2.6);
        bee.pollen(beat === 1 || share > 1.2);
        bee.beat(view.time, !landed, still);
        if (beat === 1 && landed && rubbed.object.count === 0) rubbed.add(around(FEMALE, 0.013, 16), 0.0028);
      } else {
        butterfly.rest(1.7);
        butterfly.object.position.copy(BUTTERFLY);
        butterfly.beat(view.time, false, still);
        bird.rest(1.15);
        bird.beat(view.time, false, still);
        blown += view.dt;
        if (blown > 0.03 && !still) {
          blown = 0;
          dust.emit(at(GRASS).add(new THREE.Vector3(chance() * 0.06, -0.24 * chance(), 0.02)), new THREE.Vector3(0.28 + 0.12 * chance(), 0.03 + 0.05 * chance(), 0.06 * (chance() - 0.4)), 2.2, 0.03);
        }
      }
      names.show('bee', visiting && beat === 0 && landed ? MALE.clone().add(new THREE.Vector3(0.02, 0.16, 0)) : null, view.eye);
      names.show('stigma', visiting && beat === 1 && landed ? FEMALE.clone().add(new THREE.Vector3(-0.05, 0.15, 0)) : null, view.eye);
      names.show('butterfly', visiting ? null : BUTTERFLY.clone().add(new THREE.Vector3(0, 0.12, 0)), view.eye);
      names.show('bird', visiting ? null : bird.home.position.clone().add(new THREE.Vector3(-0.02, 0.2, 0.04)), view.eye);
      names.show('wind', visiting ? null : at(GRASS).add(new THREE.Vector3(0.08, 0.1, 0.02)), view.eye);
      return {};
    },
    dispose() { names.dispose(); },
  };
}
