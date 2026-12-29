import * as THREE from 'three';
import type { HandKind, Pose, Tool } from '../hands/handTools';
import { beside, boardPlace, boardTurn, GROUND, SCOOTER_MIRROR, WORD } from '../lightPlaces';
import type { Optic } from '../optics/images';
import { createOpticWindow, crossing } from '../optics/opticWindow';
import { mirrorBetween, type Vec3 } from '../optics/rays';
import { createSwapCard } from './swapCard';
import { at, cardAt, centred, COLOURS, facing, frontOf, inRelaxedHand, loose, middleOf, off, paint, poseAt, put, quiet, rod, table, UP, type LightStop, type StopTools, type View } from './parts';

const [WIDTH, TALL] = [0.42, 0.24];
const BOARDS = ['board-1', 'board-2', 'board-3'] as const;
type BoardId = (typeof BOARDS)[number];
/** How each board is painted: the plain way, tumbled over, or flipped for a mirror. */
const PAINTED: Record<BoardId, 'plain' | 'tumbled' | 'flipped'> = { 'board-1': 'plain', 'board-2': 'tumbled', 'board-3': 'flipped' };

function signTexture(how: 'plain' | 'tumbled' | 'flipped') {
  const canvas = typeof document === 'undefined' ? null : document.createElement('canvas');
  if (!canvas) return null;
  [canvas.width, canvas.height] = [512, 176];
  const pen = canvas.getContext('2d')!;
  pen.fillStyle = '#FFC300';
  pen.fillRect(0, 0, 512, 176);
  pen.strokeStyle = '#160A33';
  pen.lineWidth = 14;
  pen.strokeRect(10, 10, 492, 156);
  pen.translate(256, 92);
  if (how === 'flipped') pen.scale(-1, 1);
  if (how === 'tumbled') pen.rotate(Math.PI);
  pen.fillStyle = '#160A33';
  pen.font = '900 112px Nunito, "Trebuchet MS", sans-serif';
  pen.textAlign = 'center';
  pen.textBaseline = 'middle';
  pen.fillText('SCHOOL', 0, 4, 450);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export function createAmbulanceStop({ surroundings, part, hands, reducedMotion }: StopTools): LightStop {
  const group = new THREE.Group();
  const [ambulance, scooter] = [part('Ambulance'), part('Scooter')];
  const teal = paint(0x16998c);
  const mirror = new THREE.Group();
  mirror.position.set(...SCOOTER_MIRROR);
  const glass = createOpticWindow({ surroundings, shape: new THREE.PlaneGeometry(WIDTH, TALL), rim: 9 });
  mirror.add(glass.glass, new THREE.Mesh(new THREE.BoxGeometry(WIDTH + 0.035, TALL + 0.035, 0.03).translate(0, 0, -0.018), teal));
  const stem = rod(at(SCOOTER_MIRROR).add(new THREE.Vector3(0.02, -0.02, -0.03)), at(beside('ambulance', [0.3, 0.98, 0.72])), 0.01, paint(0x9aa4b2));

  const card = createSwapCard();
  const bench = table('ambulance', [-0.38, 0.86, 0.5], 0.5, 0.42);

  const middle = new THREE.Vector3(0, 0.12, 0);
  const textures: (THREE.Texture | null)[] = [];
  const objects = Object.fromEntries(BOARDS.map(id => {
    const board = new THREE.Group();
    const map = signTexture(PAINTED[id]);
    textures.push(map);
    board.add(
      new THREE.Mesh(new THREE.PlaneGeometry(0.29, 0.1).translate(0, 0.12, 0.006), new THREE.MeshBasicMaterial({ map })),
      new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.11, 0.01).translate(0, 0.12, 0), paint(COLOURS.ink)),
      new THREE.Mesh(new THREE.CapsuleGeometry(0.014, 0.1, 4, 10).translate(0, 0.01, 0), paint(COLOURS.orange)),
    );
    return [id, board];
  })) as Record<BoardId, THREE.Group>;
  const holder = new THREE.Group();
  holder.add(...BOARDS.map(id => objects[id]));
  const home = (id: BoardId) => poseAt('ambulance', [-0.38 + (BOARDS.indexOf(id) - 1) * 0.02, 0.95 + (2 - BOARDS.indexOf(id)) * 0.115, 0.42 + (2 - BOARDS.indexOf(id)) * 0.075], 24, -14);
  /** Held up under the line from this child's eye to the mirror, so it never covers the glass. */
  let holdAt: Vec3 = [0.06, 1.24, 0.36];
  let turned = 180;
  const held = () => poseAt('ambulance', holdAt, turned, 8);
  const showing = (): Pose => centred(held(), middle);
  const boards = Object.fromEntries(BOARDS.map(id => [id, loose({
    id, object: objects[id], home: home(id), middle, size: 0.13,
    // In the hand the painted side faces away from the child, towards the mirror.
    inHand: inRelaxedHand(180),
    sheet: held,
  })])) as Record<BoardId, Tool>;
  group.add(mirror, stem, glass.copies, card.object, bench, holder);
  if (ambulance) group.add(ambulance);
  glass.look([...(ambulance ? [{ thing: ambulance, middle: WORD }] : []), ...BOARDS.map(id => ({ thing: objects[id], middle: [0, 0.12, 0] as Vec3 }))]);

  /** The way the mirror faces, as degrees to the right and up from the way that shows the word to this eye. */
  const aim = { right: 15, up: 12 };
  let best = new THREE.Vector3(0, 0, 1);
  const front = () => {
    const across = new THREE.Vector3().crossVectors(UP, best).normalize();
    return best.clone().applyAxisAngle(UP, THREE.MathUtils.degToRad(-aim.right)).applyAxisAngle(across, THREE.MathUtils.degToRad(-aim.up)).normalize();
  };
  const read = (normal: THREE.Vector3) => {
    const { right, up } = off(best, normal);
    aim.right = THREE.MathUtils.clamp(right, -26, 26);
    aim.up = THREE.MathUtils.clamp(up, -22, 22);
  };
  const start = { up: 0, quaternion: new THREE.Quaternion(), normal: new THREE.Vector3(), ray: new THREE.Vector3() };
  const mirrorTool: Tool = {
    id: 'scooter-mirror', object: mirror, grip: new THREE.Vector3(0, -TALL / 2, 0), size: 0.16, mark: 0.05, click: () => Math.floor(aim.right / 5) + 100 * Math.floor(aim.up / 5),
    fixed: {
      start(hand, ray) { start.quaternion.copy(hand.quaternion).invert(); start.normal.copy(front()); start.ray.copy(ray.direction); start.up = aim.up; },
      move(hand, ray, kind: HandKind) {
        const turn = kind === 'screen' ? new THREE.Quaternion().slerp(new THREE.Quaternion().setFromUnitVectors(start.ray, ray.direction), 0.9)
          : hand.quaternion.clone().multiply(start.quaternion);
        read(start.normal.clone().applyQuaternion(turn));
        // The mirror faces the child, so on a screen it would tip against the pointer. Up is up, as in the words and on the buttons.
        if (kind === 'screen') aim.up = THREE.MathUtils.clamp(2 * start.up - aim.up, -22, 22);
        // A mouse has no wrist to feel with, so close is good enough.
        if (kind === 'screen' && Math.hypot(aim.right, aim.up) < 3.5) aim.right = aim.up = 0;
      },
    },
  };
  /** The painted word: touching it shows that it has been looked at. */
  const word = new THREE.Object3D();
  word.position.set(WORD[0], WORD[1] + 0.95, WORD[2]);
  group.add(word);
  let touched = false;
  const wordTool: Tool = { id: 'word', object: word, grip: new THREE.Vector3(0, -0.95, 0), size: 0.86, mark: 0.45, taken: () => { touched = true; }, fixed: { start: () => undefined, move: () => undefined } };
  /** Boards already looked at in the mirror. */
  const seen = new Set<BoardId>();
  quiet(group);

  const optic = (): Optic => ({ kind: 'mirror', centre: SCOOTER_MIRROR, towards: frontOf(mirror).toArray(), power: 0 });
  /** Is this place inside the glass for this eye? */
  function inGlass(eye: THREE.Vector3, place: Vec3, edge = 0): boolean {
    const hit = crossing(optic(), eye.toArray(), place);
    if (!hit) return false;
    const local = at(hit).sub(mirror.position).applyQuaternion(mirror.quaternion.clone().invert());
    return Math.abs(local.x) < WIDTH / 2 - edge && Math.abs(local.y) < TALL / 2 - edge;
  }
  const facingWord = (eye: THREE.Vector3) => at(mirrorBetween(eye.clone().sub(at(SCOOTER_MIRROR)).toArray(), at(WORD).sub(at(SCOOTER_MIRROR)).toArray()));

  return {
    group,
    tools: ({ step }) => (step === 'touch-word' ? [wordTool] : step === 'aim-scooter-mirror' ? [mirrorTool] : step === 'pick-board' ? BOARDS.map(id => boards[id]) : []),
    guide({ step }) {
      if (step === 'touch-word') return { id: 'word', thing: word };
      if (step === 'aim-scooter-mirror') return { id: 'mirror', thing: mirror };
      if (step !== 'pick-board') return null;
      const up = BOARDS.find(id => boards[id] === hands.held) ?? BOARDS.find(id => middleOf(objects[id], middle).distanceTo(showing().position) < 0.15);
      // Points at a board not looked at yet, so it never gives the answer away.
      const id = up && !seen.has(up) ? up : BOARDS.find(one => !seen.has(one)) ?? 'board-3';
      return { id: 'board', thing: objects[id], at: middleOf(objects[id], middle), to: showing().position, size: 0.1, near: 0.12 };
    },
    enter({ step, eye, done, screen }) {
      holdAt = screen ? [0.06, 1.24, 0.36] : boardPlace(eye.y - GROUND);
      turned = screen ? 180 : boardTurn(eye.y - GROUND);
      cardAt(card.object, 'ambulance', screen ? [-0.24, 1.24, 1.05] : [-0.12, 1.2, 1.05], eye, screen);
      card.object.scale.setScalar(screen ? 0.58 : 1);
      if (step === 'aim-scooter-mirror') { best = facingWord(eye); aim.right = 15; aim.up = 12; }
      touched = false;
      seen.clear();
      if (step === 'pick-board') for (const id of BOARDS) put(objects[id], home(id));
      if (done('pick-board')) for (const id of BOARDS) hands.glide(boards[id], home(id));
    },
    frame(view: View) {
      const { step, eye, time, beat, dt, done } = view;
      const riding = done('touch-word');
      if (scooter) scooter.visible = riding;
      mirror.visible = stem.visible = glass.copies.visible = riding;
      const choosing = step === 'pick-board';
      // The place to hold a board follows a child who sits down or stands up.
      if (choosing && !view.screen && !hands.held) { holdAt = boardPlace(eye.y - GROUND); turned = boardTurn(eye.y - GROUND); }
      holder.visible = bench.visible = choosing;
      card.object.visible = step === 'why-swapped';
      if (!riding) return touched ? { goal: 'touched', hold: 0.1 } : {};
      let live = {};
      if (step === 'aim-scooter-mirror') put(mirror, facing(mirror.position, front()));
      else {
        // The mirror turns by itself to show the board being held up.
        const shown = BOARDS.find(id => boards[id] === hands.held) ?? BOARDS.find(id => middleOf(objects[id], middle).distanceTo(showing().position) < 0.2);
        const target = choosing && shown ? at(mirrorBetween(eye.clone().sub(mirror.position).toArray(), middleOf(objects[shown], middle).sub(mirror.position).toArray())) : facingWord(eye);
        const now = frontOf(mirror).lerp(target, reducedMotion ? 1 : 1 - Math.exp(-7 * dt)).normalize();
        put(mirror, facing(mirror.position, now));
        if (step === 'pick-board' && shown) {
          const object = objects[shown];
          const [towards, upright] = [frontOf(object).dot(mirror.position.clone().sub(object.position).normalize()), UP.clone().applyQuaternion(object.quaternion).y];
          if (towards < 0.4 || !inGlass(eye, middleOf(object, middle).toArray())) live = { hint: 'show' };
          else if (upright < 0.6 && upright > -0.6) live = { hint: 'show' };
          else {
            // Turned over in the hand, the plain board is tumbled for the mirror, and so is the flipped one.
            // The tumbled board turned over reads the plain way, so in the mirror it is backwards.
            const how = PAINTED[shown];
            const reads = how === 'flipped' && upright > 0 ? 'right' : (how === 'plain' && upright > 0) || (how === 'tumbled' && upright < 0) ? 'backwards' : 'tumbled';
            live = reads === 'right' ? { goal: 'right-board', hold: 1 } : { hint: reads };
            if (reads !== 'right' && hands.held !== boards[shown]) seen.add(shown);
          }
        } else if (step === 'pick-board') live = {};
      }
      if (step === 'aim-scooter-mirror') {
        const ends = [-0.88, 0.88].map(x => inGlass(eye, [WORD[0] + x, WORD[1], WORD[2]], 0.012));
        live = ends[0] && ends[1] ? { goal: 'read', hold: 0.6 } : { hint: Math.abs(aim.right) >= Math.abs(aim.up) ? (aim.right > 0 ? 'left' : 'right') : aim.up > 0 ? 'down' : 'up' };
      }
      if (card.object.visible) card.show(beat, time, reducedMotion);
      glass.update(optic());
      return live;
    },
    press(button, { step }) {
      if (step === 'touch-word') touched = true;
      if (step === 'aim-scooter-mirror') {
        if (button === 'left') aim.right -= 3;
        if (button === 'right') aim.right += 3;
        if (button === 'up') aim.up += 3;
        if (button === 'down') aim.up -= 3;
        aim.right = THREE.MathUtils.clamp(aim.right, -26, 26);
        aim.up = THREE.MathUtils.clamp(aim.up, -22, 22);
      } else if (step === 'pick-board') for (const id of BOARDS) hands.glide(boards[id], id === button ? showing() : home(id));
    },
    solve({ step }) {
      if (step === 'touch-word') touched = true;
      if (step === 'aim-scooter-mirror') aim.right = aim.up = 0;
      if (step === 'pick-board') hands.glide(boards['board-3'], showing());
    },
    dispose() { glass.dispose(); card.dispose(); for (const map of textures) map?.dispose(); },
  };
}
