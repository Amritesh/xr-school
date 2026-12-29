import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Pose } from '../hands/handTools';
import { beside, GROUND, LEAF_TIP } from '../lightPlaces';
import type { Optic } from '../optics/images';
import { createOpticWindow, seenAt } from '../optics/opticWindow';
import type { Vec3 } from '../optics/rays';
import { createLensCard } from './lensCard';
import { at, cardAt, centred, nameTags, COLOURS, facing, flat, frontOf, handle, loose, middleOf, paint, poseAt, put, quiet, reachable, rod, table, UP, type LightStop, type StopTools, type View } from './parts';

export const LENS_FOCAL = 0.22;
const RADIUS = 0.068;
/** Along the leaf from its tip, and out of its face. */
const ALONG = new THREE.Vector3(-0.76872, 0.40674, -0.49359);
const OUT = new THREE.Vector3(0.34226, 0.91355, 0.21976);
/** Where Pixi waits with the flag: far off, in plain view. */
export const FAR_PIXI: Vec3 = beside('dewdrop', [0.42, 1.5, 1.9]);

/** An ant about as long as a thumbnail, facing up the leaf. */
function createAnt() {
  const ball = (x: number, y: number, r: number, long = 1) => new THREE.SphereGeometry(r, 12, 8).scale(long, 1, 1).translate(x, y, 0);
  const legs = [-0.005, 0, 0.005].flatMap(x => [-1, 1].map(s => new THREE.CylinderGeometry(0.0006, 0.0006, 0.013, 4).rotateX(s * 1.05).rotateY(x * 60).translate(x, 0.0025, s * 0.006)));
  const feelers = [-1, 1].map(s => new THREE.CylinderGeometry(0.0005, 0.0005, 0.009, 4).rotateZ(-0.9).rotateY(s * 0.5).translate(0.018, 0.009, s * 0.003));
  const ant = new THREE.Group();
  ant.add(new THREE.Mesh(mergeGeometries([ball(-0.011, 0.006, 0.0055, 1.35), ball(0, 0.0055, 0.0035, 1.2), ball(0.01, 0.0065, 0.0045), ...legs, ...feelers])!, paint(0x7a1d12)));
  return ant;
}
export const createFlag = () => {
  const flag = new THREE.Group();
  flag.add(rod(new THREE.Vector3(0, -0.24, 0), new THREE.Vector3(0, 0.36, 0), 0.009, paint(COLOURS.white)), new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape([new THREE.Vector2(0, 0.36), new THREE.Vector2(0.26, 0.275), new THREE.Vector2(0, 0.19)])), flat(COLOURS.red)));
  return flag;
};

export function createDewdropStop({ surroundings, reducedMotion, part, pixi, hands }: StopTools): LightStop {
  const group = new THREE.Group();
  const leaf = part('HeroLeaf');
  if (leaf) group.add(leaf);
  const antAt = at(LEAF_TIP).addScaledVector(ALONG, 0.17).addScaledVector(OUT, 0.026);
  const ant = createAnt();
  const across = new THREE.Vector3().crossVectors(ALONG, OUT).normalize();
  // A patch of the leaf round the ant: near enough to stay on one side of the lens's focus.
  const patch = new THREE.Group();
  patch.add(
    new THREE.Mesh(new THREE.CircleGeometry(0.1, 32).rotateX(-Math.PI / 2), paint(0x6cc044, { side: THREE.DoubleSide })),
    new THREE.Mesh(mergeGeometries([new THREE.BoxGeometry(0.15, 0.001, 0.002), ...[-0.045, -0.015, 0.015, 0.045].flatMap(x => [-1, 1].map(s => new THREE.BoxGeometry(0.06, 0.001, 0.0012).rotateY(s * 0.75).translate(x, 0.0003, s * 0.02)))])!, paint(0xc9ec8a)),
  );
  const onLeaf = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(ALONG, OUT, across));
  const leafHome = leaf?.position.y ?? 0;
  const antHome = antAt.y;
  /** The leaf hangs a little below this child's eyes, so its top is seen. */
  const hang = (eyeHeight: number) => {
    const drop = Math.min(0, eyeHeight - 0.3 - (antHome - GROUND));
    if (leaf) leaf.position.y = leafHome + drop;
    antAt.y = antHome + drop;
    for (const [thing, lift] of [[ant, 0.002], [patch, 0]] as const) { thing.position.copy(antAt).addScaledVector(OUT, lift); thing.quaternion.copy(onLeaf); }
  };
  hang(1.55);
  const flag = createFlag();

  const middle = new THREE.Vector3(0, 0.16, 0);
  const lens = (thick: boolean) => {
    const object = new THREE.Group();
    const glass = createOpticWindow({ surroundings, shape: new THREE.CircleGeometry(RADIUS, 44), rim: RADIUS });
    glass.glass.position.copy(middle);
    const shine = new THREE.Mesh(new THREE.TorusGeometry(RADIUS * 0.8, 0.0025, 6, 18, 0.9).rotateZ(1.9).translate(0, 0.16, 0.006), flat(0xffffff, { transparent: true, opacity: 0.8 }));
    shine.renderOrder = 30;
    // The body of the lens: fat in the middle, or thin in the middle with a wide rim.
    const half = Array.from({ length: 11 }, (_, i) => { const r = (RADIUS * i) / 10; const s = (r / RADIUS) ** 2; return [r, thick ? 0.026 * (1 - s) : 0.004 + 0.018 * s] as const; });
    const outline = [...half.map(([r, z]) => new THREE.Vector2(r, z)), ...[...half].reverse().map(([r, z]) => new THREE.Vector2(r, -z))];
    const body = new THREE.Mesh(new THREE.LatheGeometry(outline, 40).rotateX(Math.PI / 2).translate(0, 0.16, 0), new THREE.MeshPhongMaterial({ color: 0x9fe3ff, transparent: true, opacity: 0.2, shininess: 120, specular: 0xffffff, depthWrite: false }));
    body.renderOrder = 29;
    object.add(
      glass.glass, body, shine, handle(0.075, thick ? COLOURS.orange : COLOURS.ink),
      // Seen from the side the thick one bulges, and the thin one has a wide rim.
      new THREE.Mesh(thick ? new THREE.TorusGeometry(RADIUS + 0.004, 0.005, 8, 44).translate(0, 0.16, 0) : new THREE.CylinderGeometry(RADIUS + 0.003, RADIUS + 0.003, 0.044, 44, 1, true).rotateX(Math.PI / 2).translate(0, 0.16, 0), paint(thick ? COLOURS.orange : COLOURS.ink, { side: THREE.DoubleSide })),
    );
    return { object, glass, power: (thick ? 1 : -1) / LENS_FOCAL };
  };
  const [drop, thin] = [lens(true), lens(false)];
  const bench = table('dewdrop', [0.3, 0.92, 0.5], 0.42);
  const homes = { drop: poseAt('dewdrop', [0.2, 1.0, 0.48], -48), thin: poseAt('dewdrop', [0.4, 1.0, 0.48], -48) };
  let looking = new THREE.Vector3();
  let step = '';
  /** The eye height the leaf and table are set for, and how long the eyes have been elsewhere. */
  let setFor = 0;
  let moved = 0;
  /** Held on the line from the eye to the thing, at the distance that shows it best. */
  const view = (): Pose => {
    const target = step === 'drop-near' ? antAt.clone().addScaledVector(OUT, 0.006) : at(FAR_PIXI);
    const back = looking.clone().sub(target).normalize();
    const place = step === 'drop-near' ? target.clone().addScaledVector(back, 0.095) : looking.clone().addScaledVector(back, -0.46);
    return centred(facing(place, back), middle);
  };
  const sheet = () => { const { position, quaternion } = view(); return { quaternion, position: middle.clone().applyQuaternion(quaternion).add(position) }; };
  const tools = {
    drop: loose({ id: 'drop', object: drop.object, home: homes.drop, middle, size: 0.11, sheet }),
    thin: loose({ id: 'thin', object: thin.object, home: homes.thin, middle, size: 0.11, sheet }),
  };

  const setTable = reachable('dewdrop', bench, [tools.drop, tools.thin], [0, 0, 0]);
  const card = createLensCard();
  const names = nameTags({ drop: 'THICK', thin: 'THIN' });
  group.add(ant, patch, flag, bench, drop.object, thin.object, drop.glass.copies, thin.glass.copies, card.object, names.object);
  quiet(group);
  const far = [{ thing: pixi }, { thing: flag }];

  return {
    group,
    tools: ({ step: now }) => (now === 'drop-near' || now === 'drop-far' ? [tools.drop] : now === 'thin-lens' ? [tools.thin] : []),
    guide({ step: now }) {
      if (now !== 'drop-near' && now !== 'drop-far' && now !== 'thin-lens') return null;
      const one = now === 'thin-lens' ? thin : drop;
      const { position, quaternion } = view();
      return { id: now === 'thin-lens' ? 'thin' : 'drop', thing: one.object, at: middleOf(one.object, middle), to: middle.clone().applyQuaternion(quaternion).add(position), size: now === 'drop-near' ? 0.12 : 0.075, near: 0.1 };
    },
    enter({ step: now, done, eye, screen }, arrived) {
      step = now;
      if (arrived) hang(eye.y - GROUND);
      setTable(screen, eye);
      if (arrived) { setFor = eye.y; moved = 0; }
      cardAt(card.object, 'dewdrop', [0, screen ? 1.36 : 0, 1.05], eye, screen);
      card.object.scale.setScalar(screen ? 0.88 : 1);
      looking = eye.clone();
      thin.object.visible = done('drop-far');
      if (arrived || now === 'why-flip' || now === 'thin-lens') { put(drop.object, tools.drop.loose!.home); put(thin.object, tools.thin.loose!.home); }
      drop.glass.look(done('drop-near') ? far : [{ thing: ant }, { thing: patch }]);
      thin.glass.look(far);
    },
    frame(now: View) {
      const { eye, time, beat } = now;
      looking = eye.clone();
      // A child who sits down or stands up gets the leaf and the table at the new height, once nothing is held.
      moved = !now.screen && !hands.held && Math.abs(eye.y - setFor) > 0.2 ? moved + now.dt : 0;
      if (moved > 0.8) {
        moved = 0;
        setFor = eye.y;
        hang(eye.y - GROUND);
        setTable(now.screen, eye);
        for (const tool of [tools.drop, tools.thin]) hands.glide(tool, tool.loose!.home);
      }
      // Pixi holds the flag, a little to one side.
      flag.position.copy(pixi.position).add(new THREE.Vector3(0.2, 0, 0).applyAxisAngle(UP, Math.PI + 0.17).negate());
      flag.rotation.y = 0.17;
      card.object.visible = step === 'why-flip';
      let live = {};
      for (const { object, glass, power } of [drop, thin]) {
        // The drawing explains the light now, so the lenses on the table rest.
        glass.copies.visible = object.visible && step !== 'why-flip';
        if (!object.visible) continue;
        const centre = middleOf(object, middle);
        const front = frontOf(object);
        const towards = eye.clone().sub(centre).dot(front) > 0 ? front.negate() : front;
        const optic: Optic = { kind: 'lens', centre: centre.toArray(), towards: towards.toArray(), power };
        glass.update(optic);
        const active = step === 'thin-lens' ? object === thin.object : object === drop.object;
        if (!active || !['drop-near', 'drop-far', 'thin-lens'].includes(step)) continue;
        const near = step === 'drop-near';
        const target = near ? ant.position : pixi.position;
        const away = seenAt(optic, eye.toArray(), target.toArray());
        const gap = target.clone().sub(centre).dot(towards);
        // Beyond the focus the picture forms in the air in front of the lens, so the eye must stand back from it.
        const room = centre.distanceTo(eye) > (step === 'drop-far' ? 0.3 : 0.12);
        // From under the leaf there is no ant to see.
        const above = !near || eye.clone().sub(ant.position).dot(OUT) > 0.08;
        const good = above && away !== null && away < RADIUS * 0.75 && room;
        if (near) live = good && gap < 0.15 ? { goal: 'big', hold: 1 } : { hint: hands.held ? (good ? 'far' : 'find') : undefined };
        else live = good ? { goal: step === 'drop-far' ? 'flipped' : 'small', hold: 1.1 } : { hint: hands.held ? 'find' : undefined };
      }
      for (const [id, { object }] of [['drop', drop], ['thin', thin]] as const) names.show(id, object.visible && step === 'thin-lens' && !now.settled && hands.held?.object !== object ? middleOf(object, middle).add(new THREE.Vector3(0, -0.14, 0.03)) : null, eye);
      if (card.object.visible) card.show(beat, time, reducedMotion);
      return live;
    },
    press() { hands.glide(step === 'thin-lens' ? tools.thin : tools.drop, view()); },
    solve() { hands.glide(step === 'thin-lens' ? tools.thin : tools.drop, view()); },
    dispose() { drop.glass.dispose(); thin.glass.dispose(); card.dispose(); names.dispose(); },
  };
}
