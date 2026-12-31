/** Part 4. A garden board with four pictures from the chapter. One comes up with each line to remember. */
import * as THREE from 'three';
import { at, paint, quiet, rod } from '../../light-stops/parts';
import type { PollenTools, Stop } from '../parts';
import { beside, GROUND, NOTE_CARDS } from '../pollenPlaces';

/** Pictures of the chapter's own scenes, made by `scripts/make-pollination-notes.mjs`. */
const CARDS = [['pollination', 'Pollination'], ['fertilisation', 'Fertilisation'], ['fruit', 'Fruit with seeds'], ['plants', 'New plants']] as const;
const [WIDE, HIGH] = [0.56, 0.42];
const INK = '#160A33';

function createCard(file: string, words: string, place: number) {
  const canvas = typeof document === 'undefined' ? null : document.createElement('canvas');
  if (canvas) [canvas.width, canvas.height] = [768, 576];
  const texture = canvas ? new THREE.CanvasTexture(canvas) : null;
  if (texture) { texture.colorSpace = THREE.SRGBColorSpace; texture.anisotropy = 4; }
  const material = new THREE.MeshBasicMaterial({ map: texture, transparent: true });
  const object = new THREE.Mesh(new THREE.PlaneGeometry(WIDE, HIGH), material);
  const picture = canvas ? new Image() : null;
  let newest = false;
  const draw = () => {
    const pen = canvas?.getContext('2d');
    if (!pen || !texture) return;
    pen.clearRect(0, 0, 768, 576);
    pen.fillStyle = newest ? '#FFC300' : '#FFFFFF';
    pen.beginPath(); pen.roundRect(0, 0, 768, 576, 44); pen.fill();
    pen.save();
    pen.beginPath(); pen.roundRect(18, 18, 732, 440, 30); pen.clip();
    pen.fillStyle = '#7FC4E8'; pen.fillRect(0, 0, 768, 576);
    if (picture?.complete && picture.naturalWidth > 0) pen.drawImage(picture, 18, 18, 732, 440);
    pen.restore();
    pen.fillStyle = INK;
    pen.textAlign = 'center'; pen.textBaseline = 'middle';
    pen.font = '900 66px Nunito, "Trebuchet MS", sans-serif';
    pen.fillText(`${place + 1}. ${words}`, 384, 516, 720);
    texture.needsUpdate = true;
  };
  if (picture) { picture.onload = draw; picture.src = `/models/plant-pollination/note-${file}.jpg`; }
  draw();
  return { object, mark(on: boolean) { if (on !== newest) { newest = on; draw(); } }, dispose() { if (picture) picture.onload = null; texture?.dispose(); material.dispose(); } };
}

export function createNotesStop(tools: PollenTools): Stop {
  const group = new THREE.Group();
  const [middle, wood] = [at(beside('notes', NOTE_CARDS)), paint(0xb9793f)];
  const board = new THREE.Mesh(new THREE.BoxGeometry(2 * WIDE + 0.16, 2 * HIGH + 0.16, 0.03), paint(0x1f5a3c));
  board.position.copy(middle).z -= 0.025;
  const legs = [-1, 1].map(side => { const x = middle.x + side * (WIDE + 0.02); return rod(new THREE.Vector3(x, GROUND, middle.z - 0.06), new THREE.Vector3(x, middle.y + HIGH + 0.12, middle.z - 0.06), 0.026, wood); });
  const cards = CARDS.map(([file, words], i) => {
    const card = createCard(file, words, i);
    card.object.position.copy(middle).add(new THREE.Vector3((i % 2 ? 1 : -1) * (WIDE / 2 + 0.02), (i < 2 ? 1 : -1) * (HIGH / 2 + 0.02), 0.002));
    return card;
  });
  group.add(board, ...legs, ...cards.map(({ object }) => object));
  quiet(group);
  return {
    group,
    enter(view) { for (const { object } of cards) object.scale.setScalar(view.step === '' ? 1 : 0.001); },
    frame(view) {
      const now = view.step === '' ? CARDS.length : view.beat;
      cards.forEach((card, i) => {
        const goal = i <= now ? 1 : 0.001;
        card.object.visible = i <= now;
        card.object.scale.setScalar(tools.reducedMotion ? goal : THREE.MathUtils.lerp(card.object.scale.x, goal, 1 - Math.exp(-view.dt * 6)));
        card.mark(i === now);
      });
      return {};
    },
    dispose() { for (const card of cards) card.dispose(); },
  };
}
