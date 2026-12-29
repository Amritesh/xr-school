import * as THREE from 'three';
import type { RayPath } from '../optics/lightRays';
import { createWhyCard, flatPoint, type Flat } from './whyCard';

const GLASS = 0.27;
const PLATE = -0.17;
const CHILD: Flat = [0, 0.03];
const ENDS = [[-0.36, '#FF2A2A', 'A'], [0.36, '#2F8BFF', 'E']] as const;
/** Where the ray from a place on the plate meets the mirror on its way to the eye. */
export const swapHit = (x: number): Flat => [(x * (GLASS - CHILD[1])) / (GLASS - CHILD[1] + GLASS - PLATE), GLASS];

/** The child between the mirror and the ambulance, from above, and the word as it looks each way. */
export function createSwapCard() {
  const card = createWhyCard(1.12, 0.86);
  const { add } = card;
  add(new THREE.PlaneGeometry(0.86, 0.022).translate(0, GLASS + 0.013, 0), 0xbfe9ff, 42);
  add(new THREE.PlaneGeometry(0.86, 0.012).translate(0, GLASS + 0.03, 0), 0x16998c, 42);
  // The van's nose, and the word on it, seen from above.
  add(new THREE.PlaneGeometry(0.92, 0.05).translate(0, PLATE - 0.045, 0), 0xf6f1e6, 42);
  add(new THREE.PlaneGeometry(0.92, 0.012).translate(0, PLATE - 0.015, 0), 0xe0262f, 43);
  for (const [x, ink, letter] of ENDS) card.print(letter, 0.075, 0.075, { ink }, 52).position.set(x, PLATE, 0);
  const child = card.group();
  add(new THREE.CircleGeometry(0.056, 30).scale(1.35, 0.72, 1), 0x7a2cff, 53, child);
  add(new THREE.CircleGeometry(0.04, 28), 0xffd9a8, 54, child);
  add(new THREE.CircleGeometry(0.041, 28, 0.2 + Math.PI, Math.PI - 0.4), 0x3a2417, 55, child);
  add(new THREE.CircleGeometry(0.013, 3, Math.PI / 2).translate(0, 0.045, 0), 0xffd9a8, 54, child);
  child.position.set(CHILD[0], CHILD[1] - 0.02, 0);
  const words = { direct: card.print('AMBULANCE', 0.6, 0.095, { flip: true, ink: '#E0262F' }), mirror: card.print('AMBULANCE', 0.6, 0.095, { ink: '#E0262F' }) };
  for (const word of Object.values(words)) word.position.set(0, -0.335, 0);
  const rays = card.rays(6, 0.0055, 0.13);
  return {
    object: card.object,
    show(beat: number, time: number, still: boolean) {
      // In the last part the child turns to the van and back, and the word is shown as it looks each way.
      const toVan = beat >= 2 && !still && Math.floor(time / 2.6) % 2 === 0;
      const aim = toVan ? Math.PI : 0;
      child.rotation.z += (aim - child.rotation.z) * (still ? 1 : 0.14);
      words.direct.visible = beat >= 2 && toVan;
      words.mirror.visible = beat >= 2 && !toVan;
      rays.setPaths(ENDS.map(([x, colour]): RayPath => ({
        points: toVan ? [[x, PLATE + 0.03], [x * 0.09, CHILD[1] - 0.05]].map(([a, b]) => flatPoint([a!, b!])) : ([[x, PLATE + 0.03], swapHit(x), [x * 0.06, CHILD[1] + 0.035]] as Flat[]).map(flatPoint),
        reach: beat === 0 ? 1 : 2, colour,
      })));
      rays.update(time, still);
    },
    dispose() { rays.dispose(); card.dispose(); },
  };
}
