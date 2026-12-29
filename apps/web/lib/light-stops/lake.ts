import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Tool } from '../hands/handTools';
import { FLAG, GROUND, PIXI_EYE, PIXI_LOW } from '../lightPlaces';
import { createLightRays, type RayPath } from '../optics/lightRays';
import { bounce, bouncePoint, type Vec3 } from '../optics/rays';
import { ANGLE_IN, ANGLE_OUT, createWorldTag } from '../optics/worldTag';
import { PLACE_WORDS, PLACES, pixiIsLow, wholeDegrees, type PlaceId } from './lakeView';
import { at, between, COLOURS, flat, handle, loose, paint, poseAt, put, quiet, rod, table, UP, type LightStop, type StopTools, type View } from './parts';

const FAN = 1.25;
const IDS = Object.keys(PLACES) as PlaceId[];
const mix = (a: Vec3, b: Vec3, share: number): Vec3 => [a[0] + (b[0] - a[0]) * share, a[1] + (b[1] - a[1]) * share, a[2] + (b[2] - a[2]) * share];
const TIP = new THREE.Vector3(0, 0.34, -0.85);

/** One filled angle with a dark edge, from the normal to the light, in the upright sheet the light travels in. */
function createFan(colour: string) {
  const group = new THREE.Group();
  const fill = new THREE.Mesh(new THREE.BufferGeometry(), flat(new THREE.Color(colour).getHex(), { transparent: true, opacity: 0.9, depthWrite: false }));
  const edge = new THREE.Mesh(new THREE.BufferGeometry(), flat(0x160a33));
  fill.renderOrder = 3;
  edge.renderOrder = 3;
  group.add(fill, edge);
  return {
    group,
    open(from: number, size: number) {
      fill.geometry.dispose();
      edge.geometry.dispose();
      fill.geometry = new THREE.CircleGeometry(FAN, 24, from, size);
      edge.geometry = new THREE.RingGeometry(FAN, FAN + 0.035, 24, 1, from, size);
    },
  };
}

/** What Pixi sees in the water, drawn as a picture with no words. */
function createBubble() {
  const canvas = typeof document === 'undefined' ? null : document.createElement('canvas');
  if (canvas) canvas.width = canvas.height = 256;
  const texture = canvas && new THREE.CanvasTexture(canvas);
  if (texture) texture.colorSpace = THREE.SRGBColorSpace;
  const object = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false }));
  object.renderOrder = 19;
  object.scale.setScalar(1.7);
  let drawn: boolean | null = null;
  return {
    object,
    show(flag: boolean) {
      if (flag === drawn) return;
      drawn = flag;
      const pen = canvas?.getContext('2d');
      if (!pen || !texture) return;
      pen.clearRect(0, 0, 256, 256);
      const circle = (r: number, fill: string) => { pen.fillStyle = fill; pen.beginPath(); pen.arc(128, 116, r, 0, 7); pen.fill(); };
      circle(24, '#160A33');
      pen.fillStyle = '#160A33';
      pen.beginPath(); pen.moveTo(100, 215); pen.lineTo(128, 255); pen.lineTo(156, 215); pen.fill();
      circle(114, '#160A33');
      circle(104, flag ? '#FFC300' : '#FFFFFF');
      pen.save();
      pen.beginPath(); pen.arc(128, 116, 95, 0, 7); pen.clip();
      pen.fillStyle = '#1C86A8'; pen.fillRect(0, 0, 256, 256);
      pen.fillStyle = '#8FD4EE'; pen.fillRect(0, 0, 256, 62);
      pen.strokeStyle = '#BFEAF5'; pen.lineWidth = 6; pen.lineCap = 'round';
      for (const [x, y] of [[52, 92], [170, 86], [44, 178], [186, 172], [150, 198]]) { pen.beginPath(); pen.moveTo(x!, y!); pen.lineTo(x! + 26, y!); pen.stroke(); }
      if (flag) {
        // Upside down: the pole starts at the water's edge and the flag is at the bottom.
        pen.strokeStyle = '#FFF4D6'; pen.lineWidth = 9;
        pen.beginPath(); pen.moveTo(112, 66); pen.lineTo(112, 186); pen.stroke();
        pen.fillStyle = '#E0262F'; pen.beginPath(); pen.moveTo(116, 178); pen.lineTo(116, 126); pen.lineTo(180, 152); pen.fill();
      }
      pen.restore();
      texture.needsUpdate = true;
    },
    dispose() { texture?.dispose(); object.material.dispose(); },
  };
}

export function createLakeStop({ hands, reducedMotion }: StopTools): LightStop {
  const group = new THREE.Group();
  const line = flat(0xffffff);
  const float = new THREE.Group();
  const bob = new THREE.Group();
  bob.add(new THREE.Mesh(new THREE.SphereGeometry(0.15, 16, 10).translate(0, 0.05, 0), paint(COLOURS.orange)), new THREE.Mesh(new THREE.SphereGeometry(0.11, 14, 8).translate(0, 0.16, 0), paint(COLOURS.white)));
  float.add(bob, new THREE.Mesh(mergeGeometries([0.3, 0.5].map(r => new THREE.TorusGeometry(r, 0.012, 5, 32).rotateX(Math.PI / 2).translate(0, 0.012, 0)))!, line));
  const rays = createLightRays({ pieces: 16, radius: 0.03, arrows: 26, gap: 1.5 });
  const normal = new THREE.Mesh(mergeGeometries(Array.from({ length: 7 }, (_, i) => new THREE.CylinderGeometry(0.02, 0.02, 0.15, 6).translate(0, 0.12 + i * 0.26, 0)))!, line);
  const [fanIn, fanOut, fold] = [createFan(ANGLE_IN), createFan(ANGLE_OUT), createFan(ANGLE_IN)];
  const [tagIn, tagOut, tagFlag, tagNormal] = [createWorldTag(ANGLE_IN), createWorldTag(ANGLE_OUT), createWorldTag('#FFFFFF'), createWorldTag('#FFFFFF')];
  tagFlag.setText('FLAG');
  tagNormal.setText('NORMAL');
  const bubble = createBubble();
  const rings = IDS.map(id => {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.05, 6, 32).rotateX(Math.PI / 2).translate(0, 0.03, 0), flat(0xffffff));
    ring.position.set(...mix([FLAG[0], 0, FLAG[2]], [PIXI_EYE[0], 0, PIXI_EYE[2]], PLACES[id]));
    const tag = createWorldTag('#FFFFFF');
    tag.setText(PLACE_WORDS[id]);
    // The last name stands beside its ring, clear of the results board on a screen.
    tag.object.position.copy(ring.position).add(id === 'far' ? new THREE.Vector3(1.35, 0.1, 0.1) : new THREE.Vector3(0, -0.1, 1.1));
    group.add(ring, tag.object);
    return { id, ring, tag };
  });

  // The rod: point it at the water and the float follows.
  const fishing = new THREE.Group();
  fishing.add(rod(new THREE.Vector3(0, 0, 0), TIP, 0.009, paint(COLOURS.wood)), handle(0.02));
  const string = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 1, 5), line);
  const rubber = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.12, 10, 28).rotateX(Math.PI / 2), paint(COLOURS.red));
  rubber.position.set(PIXI_LOW[0], 0.08, PIXI_LOW[2]);
  const bench = table('lake', [0.46, 0.85, 0.42], 0.4);
  const homes = { headset: poseAt('lake', [0.46, 0.93, 0.42], 0, 12), screen: poseAt('lake', [0.62, 1.12, -1.45], -6, 4) };
  group.add(float, rays.object, normal, fanIn.group, fanOut.group, fold.group, tagIn.object, tagOut.object, tagFlag.object, tagNormal.object, bubble.object, fishing, string, rubber, bench);

  let share = 0.42;
  /** The angles show once the child has moved the float, so the first look is a calm one. */
  let begun = false;
  let goal = 0.42;
  let eye: Vec3 = PIXI_EYE;
  const from = (ray: THREE.Ray) => {
    if (ray.direction.y > -0.02) return null;
    const far = -ray.origin.y / ray.direction.y;
    const [x, z] = [ray.origin.x + ray.direction.x * far, ray.origin.z + ray.direction.z * far];
    const [dx, dz] = [PIXI_EYE[0] - FLAG[0], PIXI_EYE[2] - FLAG[2]];
    return THREE.MathUtils.clamp(((x - FLAG[0]) * dx + (z - FLAG[2]) * dz) / (dx * dx + dz * dz), 0.2, 0.92);
  };
  const point = (ray: THREE.Ray) => { goal = from(ray) ?? goal; };
  const rodTool = loose({
    id: 'fishing-rod', object: fishing, home: homes.headset, middle: new THREE.Vector3(0, 0, 0), grip: new THREE.Vector3(0, 0.08, -0.2), size: 0.16,
    // The rod points where the hand points.
    inHand: { position: new THREE.Vector3(0, 0, -0.03), quaternion: new THREE.Quaternion() },
    drag: point,
  });
  // The float itself can be pointed at and pulled along too.
  const floatTool: Tool = { id: 'float', object: float, grip: new THREE.Vector3(0, 0.1, 0), size: 0.35, fixed: { start: () => undefined, move: (_hand, ray) => point(ray) } };
  quiet(group);

  const right = () => bouncePoint(FLAG, eye);
  const nextRing = (reached: readonly string[]) => IDS.find(id => !reached.includes(id)) ?? 'middle';
  function draw(view: View) {
    const { step, beat, done } = view;
    const light = bounce(FLAG, eye, share);
    const follow = step === 'follow-light' ? beat : -1;
    const reaches = Math.abs(light.miss) < 0.05;
    const end = mix(light.hit, light.end, reaches ? 1 : 1.12);
    float.position.set(...light.hit);
    float.visible = true;
    const paths: RayPath[] = [];
    if (follow === 0) {
      // Sunlight on the flag leaves it every way.
      paths.push({ points: [[FLAG[0] - 1.1, FLAG[1] + 1.6, FLAG[2] + 2.6], FLAG], width: 1 });
      for (const way of [[1, 0.5, 0.3], [0.9, -0.1, 0.6], [-0.9, 0.3, 0.4], [-0.8, -0.35, 0.6], [0.1, 1, 0.4]] as const) {
        paths.push({ points: [FLAG, [FLAG[0] + way[0] * 1.5, FLAG[1] + way[1] * 1.5, FLAG[2] + way[2] * 1.5]], width: 0.6 });
      }
      paths.push({ points: [FLAG, mix(FLAG, light.hit, 0.45)], width: 1 });
    } else paths.push({ points: follow === 1 ? [FLAG, light.hit] : [FLAG, light.hit, end] });
    rays.setPaths(paths);
    const [showIn, showOut] = [follow !== 0 && (begun || step !== 'explore-float'), (follow < 0 && (begun || step !== 'explore-float')) || follow >= 2];
    normal.visible = tagNormal.object.visible = showIn;
    tagNormal.object.visible = showIn && done('notice-angles');
    fanIn.group.visible = tagIn.object.visible = showIn;
    fanOut.group.visible = tagOut.object.visible = showOut;
    normal.position.set(...light.hit);
    tagNormal.object.position.set(light.hit[0], 2.25, light.hit[2]);
    const heading = -Math.atan2(eye[2] - FLAG[2], eye[0] - FLAG[0]);
    for (const { group: fan } of [fanIn, fanOut, fold]) { fan.position.set(...light.hit); fan.rotation.y = heading; }
    fanIn.open(Math.PI / 2, light.angleIn);
    fanOut.open(Math.PI / 2 - light.angleOut, light.angleOut);
    // The yellow angle folds over the normal and lands exactly on the blue one.
    fold.group.visible = follow === 2 && !reducedMotion;
    if (fold.group.visible) {
      fold.open(Math.PI / 2, light.angleIn);
      fold.group.rotation.y = heading + Math.PI * THREE.MathUtils.smoothstep((view.time * 0.35) % 1, 0.1, 0.7);
    }
    const along = new THREE.Vector3(eye[0] - FLAG[0], 0, eye[2] - FLAG[2]).normalize();
    const beside = (angle: number, side: number) => at(light.hit).addScaledVector(along, Math.sin(angle * 0.62) * (FAN + 0.95) * side).addScaledVector(UP, Math.cos(angle * 0.62) * (FAN + 0.3));
    tagIn.object.position.copy(beside(light.angleIn, -1));
    tagOut.object.position.copy(beside(light.angleOut, 1));
    tagIn.setText(`IN ${wholeDegrees(light.angleIn)}°`);
    tagOut.setText(`OUT ${wholeDegrees(light.angleOut)}°`);
    const looking = done('follow-light');
    bubble.object.visible = looking;
    bubble.object.position.set(eye[0] + 0.1, eye[1] + 1.38, eye[2]);
    bubble.show(Math.abs(light.miss) <= 0.2);
    return light;
  }

  return {
    group,
    tools: ({ step }) => (['explore-float', 'reach-pixi', 'reach-low-pixi'].includes(step) ? [rodTool, floatTool] : []),
    guide({ step, screen, reached }) {
      // On a screen the float itself is pulled along; in a headset the rod points it.
      const thing = screen ? float : fishing;
      if (step === 'reach-pixi' || step === 'reach-low-pixi') return { id: 'float', thing };
      if (step !== 'explore-float') return null;
      return { id: 'ring', thing, at: float.position.clone(), to: rings.find(({ id }) => id === nextRing(reached))!.ring.position.clone(), size: 0, near: 0.3 };
    },
    enter({ step, done, screen, eye: viewer }, arrived) {
      // Below the eyes of a child on a low seat, so that nothing hides the water.
      const lower = THREE.MathUtils.clamp((viewer.y - GROUND - 1.5) * 0.85, -0.45, 0.12);
      bench.scale.y = (0.85 + lower) / 0.85;
      eye = pixiIsLow(step, done) ? PIXI_LOW : PIXI_EYE;
      rodTool.loose!.home = screen ? homes.screen : { quaternion: homes.headset.quaternion, position: homes.headset.position.clone().add(new THREE.Vector3(0, lower, 0)) };
      bench.visible = !screen;
      if (arrived) put(fishing, rodTool.loose!.home);
      if (step === 'explore-float' && arrived) { goal = share = 0.42; begun = false; }
      if (step === 'follow-light') goal = 0.42;
      if (step === 'reach-pixi') goal = 0.42;
      if (!step) goal = right();
    },
    frame(view) {
      const { step, dt, time, reached, eye: viewer } = view;
      const held = hands.held;
      if (held === rodTool && hands.heldKind !== 'screen') point(new THREE.Ray(fishing.position, new THREE.Vector3(0, 0, -1).applyQuaternion(fishing.quaternion)));
      const seeking = step === 'reach-pixi' || step === 'reach-low-pixi';
      // Close enough settles on the exact place, so the picture that stays is the true one.
      const settled = seeking && Math.abs(goal - right()) < 0.045 ? right() : goal;
      share = reducedMotion ? settled : share + (settled - share) * (1 - Math.exp(-14 * dt));
      if (Math.abs(settled - share) < 0.0005) share = settled;
      if (!reducedMotion) bob.position.y = Math.sin(time * 2) * 0.02;
      const light = draw(view);
      string.visible = float.visible;
      between(string, TIP.clone().applyQuaternion(fishing.quaternion).add(fishing.position), float.position.clone().setY(0.2));
      rubber.visible = eye === PIXI_LOW;
      const exploring = step === 'explore-float';
      for (const { id, ring, tag } of rings) {
        ring.visible = tag.object.visible = exploring;
        // Green when done, yellow for the one to go to next.
        (ring.material as THREE.MeshBasicMaterial).color.set(reached.includes(id) ? 0x2fd15b : id === nextRing(reached) ? 0xffc300 : 0xffffff);
        if (exploring) tag.face(viewer, 0.046);
      }
      tagFlag.object.visible = step === 'explore-float' || (step === 'follow-light' && view.beat === 0);
      tagFlag.object.position.set(FLAG[0] + 0.55, FLAG[1] + 0.95, FLAG[2]);
      for (const tag of [tagIn, tagOut, tagFlag, tagNormal]) if (tag.object.visible) tag.face(viewer, 0.06);
      rays.update(time, reducedMotion);
      begun ||= held !== null || goal !== 0.42;
      if (step === 'explore-float') {
        const place = IDS.find(id => Math.abs(PLACES[id] - goal) < 0.055 && !reached.includes(id));
        return place ? { goal: place, hold: 0.5, reading: PLACES[place] } : {};
      }
      if (seeking) return Math.abs(goal - right()) < 0.045 ? { goal: 'reached', hold: 0.6, reading: right() } : { hint: light.miss > 0 ? 'high' : 'low' };
      return {};
    },
    press(button, { step, reached }) {
      const way = button === 'right' ? 1 : -1;
      // While exploring, one press goes to the next ring, so no ring can be skipped by accident.
      if (step === 'explore-float') {
        const ahead = IDS.filter(id => (PLACES[id] - goal) * way > 0.01);
        const next = way > 0 ? ahead[0] : ahead[ahead.length - 1];
        goal = next ? PLACES[next] : goal;
        if (!next && reached.length < 3) goal = PLACES[way > 0 ? 'far' : 'near'];
      } else goal = THREE.MathUtils.clamp(goal + way * 0.06, 0.2, 0.92);
    },
    solve: () => { goal = right(); },
    dispose() {
      rays.dispose();
      bubble.dispose();
      for (const tag of [tagIn, tagOut, tagFlag, tagNormal, ...rings.map(({ tag: own }) => own)]) tag.dispose();
    },
  };
}
