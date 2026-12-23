import * as THREE from 'three';
import type { Vec3 } from '../optics/bench';
import { createLightBeam } from '../optics/lightBeam';
import type { LightStage } from '../lightLesson';
import { drawChalk } from './chalk';
import { createExtras } from './extras';
import type { Picture, Rail, Thing } from './lessonView';
import { TREE_TURN } from './setups';
import { SHEET, shadowMatrix, treeShape, type Props } from './props';
import { BEAM, DESK, LAYOUTS } from './stations';

export const YELLOW = 0xffc300;
const rad = THREE.MathUtils.degToRad;
/** The screen's face with no light on it, so that light on it shows. */
const UNLIT = 0x8c94aa;
const SHADE = 0x343b52;
const silent = <T extends THREE.Object3D>(object: T): T => { object.traverse(node => { node.raycast = () => undefined; }); return object; };

/** Shapes and paints that every bench shares. */
export function createShared(props: Props) {
  const soft = new THREE.DataTexture(new Uint8Array(64 * 64 * 4), 64, 64);
  for (let i = 0; i < 64 * 64; i += 1) {
    const r = Math.hypot((i % 64) - 31.5, Math.floor(i / 64) - 31.5) / 31.5;
    soft.image.data.set([255, 255, 255, Math.round(255 * THREE.MathUtils.smoothstep(1 - r, 0, 1))], i * 4);
  }
  soft.magFilter = soft.minFilter = THREE.LinearFilter;
  soft.needsUpdate = true;
  const basic = (color: number, extra: THREE.MeshBasicMaterialParameters = {}) => new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, ...extra });
  const inGlass = { stencilWrite: true, stencilRef: 1, stencilFunc: THREE.EqualStencilFunc } as const;
  const paper = new THREE.PlaneGeometry(1, 1).rotateY(-Math.PI / 2); // faces the torch
  const pane = new THREE.BoxGeometry(SHEET.thick, SHEET.tall, SHEET.wide).translate(0, SHEET.middle, 0);
  const mirrorPaint = props.paint.clone();
  Object.assign(mirrorPaint, inGlass);
  return {
    props,
    shape: {
      paper, pane, edges: new THREE.EdgesGeometry(pane), tree: treeShape(),
      disc: new THREE.CircleGeometry(1, 40).rotateY(-Math.PI / 2), lens: new THREE.CircleGeometry(0.0305, 28).rotateY(Math.PI / 2),
      ring: new THREE.RingGeometry(0.82, 1, 40).rotateX(-Math.PI / 2), halo: new THREE.RingGeometry(0.05, 0.062, 40),
      glass: new THREE.PlaneGeometry(0.39, 0.29).translate(0, 0.175, 0.0065), box: new THREE.BoxGeometry(1, 1, 1), name: new THREE.PlaneGeometry(0.31, 0.055),
      spark: new THREE.SphereGeometry(0.0125, 14, 10), knob: new THREE.CylinderGeometry(0.024, 0.029, 0.034, 24).translate(0, 0.02, 0), area: new THREE.SphereGeometry(0.07, 12, 8),
    },
    paint: {
      ink: new THREE.MeshLambertMaterial({ color: 0x10172e }), frame: new THREE.MeshLambertMaterial({ color: 0xc98a4b }), rail: new THREE.MeshLambertMaterial({ color: 0x8fa2e8 }),
      unlit: basic(UNLIT), light: basic(0xfff6dc), soft: basic(0xfff1c9, { map: soft, transparent: true, depthWrite: false, opacity: 0.8 }), shade: basic(SHADE),
      lamp: basic(0xfffbe8), bulb: basic(0xffe680), yellow: basic(YELLOW), tree: basic(0xffffff, { vertexColors: true }), picture: basic(0xd9d9d9, { vertexColors: true }),
      clear: new THREE.MeshPhongMaterial({ color: 0xc9f0fb, transparent: true, opacity: 0.2, depthWrite: false, shininess: 90 }), edge: new THREE.LineBasicMaterial({ color: 0x9fe6f7 }),
      frosted: new THREE.MeshLambertMaterial({ color: 0xf4f7fb, transparent: true, opacity: 0.6, depthWrite: false }),
      ghost: basic(0xff8a3a, { transparent: true, opacity: 0.12, depthWrite: false, side: THREE.FrontSide }),
      glass: new THREE.MeshBasicMaterial({ color: 0xb9cbe0, depthWrite: false, stencilWrite: true, stencilRef: 1, stencilZPass: THREE.ReplaceStencilOp }),
      // Behind the glass there is room for a whole mirror world: forget what stood there.
      deep: new THREE.ShaderMaterial({
        vertexShader: 'void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: 'void main() { gl_FragDepth = 1.0; gl_FragColor = vec4(0.0); }',
        colorWrite: false, depthFunc: THREE.AlwaysDepth, ...inGlass,
      }),
      mirrored: mirrorPaint, mirrorDesk: basic(0x222c4c, inGlass),
      knob: new THREE.MeshLambertMaterial({ color: YELLOW, emissive: 0x6b4a00 }), spark: new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: false, transparent: true }),
      hidden: new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }), spot: basic(YELLOW, { transparent: true, opacity: 0.9 }),
    },
    dispose() {
      soft.dispose();
      for (const item of [...Object.values(this.shape), ...Object.values(this.paint)]) item.dispose();
      props.dispose();
    },
  };
}
export type Shared = ReturnType<typeof createShared>;

/** Words printed on a tray, or null where there is no page to draw on. */
function printed(shared: Shared, text: string) {
  const canvas = typeof document === 'undefined' ? null : document.createElement('canvas');
  const pen = canvas?.getContext('2d');
  let map: THREE.Texture | null = null;
  if (canvas && pen) {
    [canvas.width, canvas.height] = [512, 90];
    pen.fillStyle = '#FBF8F0';
    pen.fillRect(0, 0, 512, 90);
    pen.fillStyle = '#10172E';
    pen.font = '900 64px Nunito, "Trebuchet MS", sans-serif';
    pen.textAlign = 'center';
    pen.textBaseline = 'middle';
    pen.fillText(text, 256, 50, 490);
    map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 4;
  }
  return silent(new THREE.Mesh(shared.shape.name, new THREE.MeshBasicMaterial({ map })));
}

/** One bench: a dark mat with a dark board behind it, and whatever experiment it is told to show. */
export function createApparatus(shared: Shared, reducedMotion: boolean) {
  const { shape, paint, props } = shared;
  const group = new THREE.Group();
  const block = (size: Vec3, at: Vec3, material: THREE.Material) => {
    const mesh = new THREE.Mesh(shape.box, material);
    mesh.scale.set(...size);
    mesh.position.set(...at);
    return mesh;
  };
  const desk = silent(new THREE.Group());
  const board = { y: 1.19, z: -0.45, tall: 0.5, wide: 1.6 };
  desk.add(
    block([1.72, 0.006, 0.8], [0, DESK - 0.003, 0], paint.ink), block([board.wide, board.tall, 0.02], [0, board.y, board.z], paint.ink),
    block([board.wide + 0.05, 0.025, 0.035], [0, board.y + board.tall / 2 + 0.012, board.z], paint.frame),
    ...[-1, 1].map(side => block([0.025, board.tall + 0.02, 0.035], [side * (board.wide / 2 + 0.012), board.y, board.z], paint.frame)),
  );
  const chalk = drawChalk();
  chalk.mesh.position.set(-0.5, 1.12, board.z + 0.0115);
  desk.add(silent(chalk.mesh));
  group.add(desk);

  const stage = new THREE.Group(); // the experiment, turned to its slant
  group.add(stage);
  const things = new Map<string, THREE.Group>();
  const extras = createExtras(shared);
  stage.add(extras.group);
  const build = (thing: Thing): THREE.Group => {
    const { model } = thing;
    const object = new THREE.Group();
    object.userData.model = model;
    const special = extras.build(thing);
    if (special) return silent(object.add(special));
    if (model === 'SheetClear' || model === 'SheetFrosted') {
      const pane = new THREE.Mesh(shape.pane, model === 'SheetClear' ? paint.clear : paint.frosted);
      pane.renderOrder = 7;
      object.add(new THREE.Mesh(props.shapes.SheetFoot, props.paint), pane, new THREE.LineSegments(shape.edges, paint.edge));
    } else object.add(new THREE.Mesh(props.shapes[model], model === 'Bulb' ? paint.bulb : props.paint));
    if (model === 'Torch') {
      const lens = new THREE.Mesh(shape.lens, paint.lamp);
      lens.position.set(0.001, BEAM, 0);
      lens.name = 'lens';
      object.add(lens);
    }
    if (model === 'Target') {
      const halo = new THREE.Mesh(shape.halo, paint.yellow);
      halo.position.set(0, BEAM, 0.008);
      halo.name = 'halo';
      object.add(halo);
    }
    return silent(object);
  };

  const beam = createLightBeam();
  const faint = createLightBeam({ radius: 0.0016, halo: 0.006 });
  const sparks = new THREE.InstancedMesh(shape.spark, paint.spark, 14);
  sparks.renderOrder = 9;
  sparks.frustumCulled = false;

  // ---- light and shadow on the white screen
  const face = new THREE.Group();
  const unlit = new THREE.Mesh(shape.paper, paint.unlit);
  unlit.scale.set(1, 0.3, 0.36);
  unlit.position.set(-0.0012, 0.17, 0);
  const lit = new THREE.Mesh(shape.paper, paint.light);
  lit.scale.copy(unlit.scale);
  lit.position.set(-0.0022, 0.17, 0);
  const spots = [-0.075, 0, 0.075].map(z => {
    const spot = new THREE.Mesh(shape.disc, paint.light);
    spot.position.set(-0.0024, BEAM, z);
    spot.scale.setScalar(0.017);
    return spot;
  });
  const wash = new THREE.Mesh(shape.paper, paint.soft);
  wash.position.set(-0.0026, BEAM, 0);
  wash.scale.set(1, 0.3, 0.36);
  face.add(unlit, lit, ...spots, wash);
  const cast = new THREE.Matrix4();
  const shadows = (['Horse', 'Block'] as const).map(name => {
    const mesh = new THREE.Mesh(props.shapes[name], paint.shade);
    mesh.matrixAutoUpdate = false;
    mesh.frustumCulled = false;
    return { mesh, up: name === 'Horse' ? 0.11 : 0 };
  });

  // ---- yellow lines to fit something between
  const fits = [1, -1].map(() => new THREE.Mesh(shape.box, paint.yellow));
  // ---- the bright tree and its picture inside the camera
  const tree = new THREE.Mesh(shape.tree, paint.tree);
  tree.scale.set(1, 0.16, 0.16);
  tree.rotation.y = rad(TREE_TURN);
  const back = new THREE.Mesh(shape.paper, paint.unlit);
  back.scale.set(1, 0.194, 0.21);
  const picture = new THREE.Mesh(shape.tree, paint.picture);
  // ---- the toy behind a frosted sheet: many faint copies, each a little to one side
  const ghosts = new THREE.InstancedMesh(props.shapes.Horse, paint.ghost, 13);
  ghosts.frustumCulled = false;
  ghosts.renderOrder = 6;
  for (let i = 0; i < 13; i += 1) {
    const [turn, r] = [i * 2.4, 0.0165 * Math.sqrt(i / 12)];
    ghosts.setMatrixAt(i, new THREE.Matrix4().makeTranslation(0, Math.sin(turn) * r, Math.cos(turn) * r));
  }
  // ---- what the mirror shows
  const glass = new THREE.Group();
  const [pane, deep] = [new THREE.Mesh(shape.glass, paint.glass), new THREE.Mesh(shape.glass, paint.deep)];
  const image = new THREE.Group();
  image.scale.z = -1;
  const [twin, twinDesk] = [new THREE.Mesh(props.shapes.Horse, paint.mirrored), new THREE.Mesh(shape.box, paint.mirrorDesk)];
  twinDesk.scale.set(1.6, 0.002, 0.7);
  twinDesk.position.set(0, -0.001, 0.36);
  image.add(twin, twinDesk);
  for (const [node, order] of [[pane, 1], [deep, 2], [twinDesk, 3], [twin, 3]] as const) node.renderOrder = order;
  glass.add(pane, deep, image);

  stage.add(beam.object, faint.object, silent(sparks), silent(face), ...shadows.map(({ mesh }) => silent(mesh)), ...fits.map(silent), silent(tree), silent(back), silent(picture), silent(ghosts), silent(glass));

  // ---- the knob, its line, and the rings that show where carried things go
  const rail = new THREE.Mesh(shape.box, paint.rail);
  const grip = new THREE.Mesh(shape.knob, paint.knob);
  silent(rail);
  silent(grip);
  const area = new THREE.Mesh(shape.area, paint.hidden);
  area.name = 'grab-area';
  grip.add(area);
  const rings = [0, 1, 2].map(() => silent(new THREE.Mesh(shape.ring, paint.spot)));
  group.add(rail, grip, ...rings);
  const names = new Map<string, THREE.Mesh>();
  const [spot, a, b] = [new THREE.Matrix4(), new THREE.Vector3(), new THREE.Vector3()];

  function draw(now: Picture) {
    const { at, slant } = LAYOUTS[now.layout];
    stage.position.set(at[0], DESK, at[1]);
    stage.rotation.y = rad(slant);
    for (const object of things.values()) object.visible = false;
    for (const thing of now.things) {
      const { key, model, at: place, turn = 0, tilt = 0 } = thing;
      let object = things.get(key);
      if (object?.userData.model !== model) {
        object?.removeFromParent();
        object = build(thing);
        things.set(key, object);
        stage.add(object);
      }
      object!.visible = !(key === 'toy' && now.blurred);
      object!.position.set(...place);
      object!.rotation.set(0, rad(turn), rad(tilt));
      if (model === 'Torch') object!.getObjectByName('lens')!.visible = now.on;
      if (model === 'Target') object!.getObjectByName('halo')!.visible = now.lit?.includes(key) ?? false;
    }
    extras.draw(now);
    beam.setPaths(now.beams.filter(({ faint: weak }) => !weak));
    faint.setPaths(now.beams.filter(({ faint: weak }) => weak));
    beam.object.visible = now.beams.length > 0;
    faint.object.visible = now.beams.some(({ faint: weak }) => weak);
    const marks = now.sparks ?? [];
    marks.forEach((mark, i) => sparks.setMatrixAt(i, spot.makeTranslation(...(mark as [number, number, number]))));
    sparks.count = marks.length;
    sparks.instanceMatrix.needsUpdate = true;
    sparks.visible = marks.length > 0;

    const { patch, shadow, fit, tree: card, mirror } = now;
    face.visible = Boolean(patch);
    if (patch) {
      face.position.set(patch.x, 0, patch.z ?? 0);
      face.rotation.y = rad(patch.turn ?? 0);
      lit.visible = patch.kind === 'full';
      spots.forEach((mark, i) => { mark.visible = patch.kind === 'spot' ? i === 1 : patch.kind === 'three' && i !== 1; });
      wash.visible = patch.kind === 'soft';
    }
    for (const { mesh, up } of shadows) {
      mesh.visible = Boolean(shadow);
      if (shadow) mesh.matrix.copy(shadowMatrix([-shadow.torch, BEAM, 0], shadow.screen - 0.0032, cast)).multiply(spot.makeTranslation(0, up, 0));
    }
    fits.forEach((mark, i) => {
      mark.visible = Boolean(fit);
      if (!fit) return;
      mark.position.set(fit.x - 0.006, BEAM + ((i ? -1 : 1) * (fit.tall + 0.004)) / 2, 0);
      mark.scale.set(0.002, 0.004, fit.wide);
    });
    tree.visible = back.visible = Boolean(card);
    picture.visible = Boolean(card?.picture);
    if (card) {
      tree.position.set(-card.away, BEAM, 0);
      paint.tree.color.setScalar(card.bright ?? 1);
      back.visible = card.picture !== null;
      back.position.set(0.24 - 0.0028, BEAM, 0);
      picture.position.set(0.24 - 0.0045, BEAM, 0);
      // Light crosses at the hole: turned half round, so top and bottom swap, and so do the sides.
      picture.scale.set(1, card.picture ?? 1, (card.picture ?? 1) * Math.cos(rad(TREE_TURN)));
      picture.rotation.x = Math.PI;
    }
    ghosts.visible = Boolean(now.blurred);
    if (now.blurred) ghosts.position.set(...now.things.find(({ key }) => key === 'toy')!.at);
    const stand = now.things.find(({ key }) => key === 'mirror');
    glass.visible = Boolean(mirror && stand);
    if (mirror && stand) {
      glass.position.set(...stand.at);
      glass.rotation.y = rad(mirror.turn);
      image.visible = deep.visible = mirror.toy !== null;
      image.position.z = 0.013; // twice as far back as the glass stands in front of the turntable's middle
      twin.rotation.y = rad(now.things.find(({ key }) => key === 'toy')?.turn ?? 0);
      if (mirror.toy) twin.position.set(mirror.toy[0] - stand.at[0], mirror.toy[1], mirror.toy[2] - stand.at[2]);
    }
    for (const mesh of names.values()) mesh.visible = false;
    for (const { text, at: place } of now.names ?? []) {
      let mesh = names.get(text);
      if (!mesh) { mesh = printed(shared, text); names.set(text, mesh); stage.add(mesh); }
      mesh.visible = true;
      mesh.position.set(place[0], place[1] + 0.0335, place[2] + 0.1285);
      mesh.rotation.x = rad(-35);
    }
  }

  let time = 0;
  let ringSize = 0.075;
  return {
    group, grip, area, draw,
    /** The prop drawn for one key, so a carried thing can follow the hand. */
    thing: (key: string) => things.get(key) ?? null,
    stage,
    chalk(stageId: LightStage | null) { chalk.show(stageId); },
    extras: extras.group,
    setKnob(line: Rail | null, at: Vec3) {
      rail.visible = grip.visible = line !== null;
      if (!line) return;
      a.set(...line.from);
      b.set(...line.to);
      rail.position.lerpVectors(a, b, 0.5).setY(DESK + 0.002);
      rail.scale.set(a.distanceTo(b) + 0.03, 0.004, 0.011);
      rail.rotation.y = -Math.atan2(b.z - a.z, b.x - a.x);
      grip.position.set(...at);
    },
    setRings(places: readonly Vec3[], size = 0.075) {
      ringSize = size;
      rings.forEach((ring, i) => {
        ring.visible = i < places.length;
        if (places[i]) ring.position.set(places[i]![0], places[i]![1] + 0.013, places[i]![2]);
      });
    },
    update(dt: number) {
      time += dt;
      const beat = reducedMotion ? 1 : 1 + Math.sin(time * 4) * 0.08;
      for (const ring of rings) if (ring.visible) ring.scale.setScalar(ringSize * beat);
    },
    dispose() {
      beam.dispose();
      faint.dispose();
      sparks.dispose();
      ghosts.dispose();
      chalk.dispose();
      extras.dispose();
      for (const mesh of names.values()) { const material = mesh.material as THREE.MeshBasicMaterial; material.map?.dispose(); material.dispose(); }
    },
  };
}
export type Apparatus = ReturnType<typeof createApparatus>;
